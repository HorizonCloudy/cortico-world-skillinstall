import { describe, expect, it } from 'vitest';
import { MAX_BULK, normalizeBulkNames, runBulk, summarizeBulk } from '../src/bulk.ts';
import type { InstallContext } from '../src/install.ts';
import { DISABLED_DIR } from '../src/skills.ts';
import { createFakeInstallDeps, norm } from './helpers/fake-deps.ts';

const DATA = 'C:/data';
const BOT = 'C:/deploy';
const ROOT = 'C:/deploy/skills';

function ctxWith(files: Record<string, string> = {}): { ctx: InstallContext; deps: ReturnType<typeof createFakeInstallDeps> } {
  const deps = createFakeInstallDeps({ files });
  const ctx: InstallContext = {
    deps,
    dataDir: DATA,
    botDir: BOT,
    targetDir: 'skills',
    maxFiles: 64,
    maxBytes: 1048576,
    trashKeep: 20,
    nowIso: () => '2026-12-02T08:00:00+08:00',
  };
  return { ctx, deps };
}

function manifestOf(entries: Array<{ name: string; disabled?: boolean }>): string {
  const installed: Record<string, unknown> = {};
  for (const entry of entries) {
    installed[entry.name] = {
      name: entry.name,
      source: { kind: 'local', localPath: `${ROOT}/${entry.name}` },
      installedAt: '2026-12-01T00:00:00+08:00',
      files: ['SKILL.md'],
      bytes: 10,
      targetDir: 'skills',
      disabled: entry.disabled === true,
    };
  }
  return JSON.stringify({ version: 2, installed });
}

const threeSkills = (): Record<string, string> => ({
  [`${ROOT}/pdf/SKILL.md`]: '# pdf',
  [`${ROOT}/docx/SKILL.md`]: '# docx',
  [`${ROOT}/xlsx/SKILL.md`]: '# xlsx',
  [`${DATA}/skillinstall-manifest.json`]: manifestOf([{ name: 'pdf' }, { name: 'docx' }, { name: 'xlsx' }]),
});

describe('批量名字规整', () => {
  it('去空白、去重、保持顺序', () => {
    expect(normalizeBulkNames([' pdf ', 'docx', 'pdf', '', '  '])).toEqual({ names: ['pdf', 'docx'] });
  });

  it('夹带非法名字整批拒绝，并说出是哪个', () => {
    const result = normalizeBulkNames(['pdf', '../evil']);
    expect(result.names).toEqual([]);
    expect(result.error).toContain('../evil');
    expect(result.error).toContain('不合法');
  });

  it('非数组、空列表、超上限都拒', () => {
    expect(normalizeBulkNames('pdf').error).toContain('字符串数组');
    expect(normalizeBulkNames([]).error).toContain('没给');
    const tooMany = Array.from({ length: MAX_BULK + 1 }, (_v, i) => `s${i}`);
    expect(normalizeBulkNames(tooMany).error).toContain(`最多 ${MAX_BULK}`);
    const exactly = Array.from({ length: MAX_BULK }, (_v, i) => `s${i}`);
    expect(normalizeBulkNames(exactly).names).toHaveLength(MAX_BULK);
  });
});

describe('批量启停', () => {
  it('一次停用三个：目录都进 .disabled，清单都记上', async () => {
    const { ctx, deps } = ctxWith(threeSkills());
    const result = await runBulk(ctx, 'disable', ['pdf', 'docx', 'xlsx']);

    expect(result).toMatchObject({ action: 'disable', ok: 3, failed: 0 });
    for (const name of ['pdf', 'docx', 'xlsx']) {
      expect(await deps.exists(norm(`${ROOT}/${name}/SKILL.md`))).toBe(false);
      expect(await deps.exists(norm(`${ROOT}/${DISABLED_DIR}/${name}/SKILL.md`))).toBe(true);
    }
    const saved = JSON.parse(await deps.readFile(norm(`${DATA}/skillinstall-manifest.json`)));
    expect(Object.values(saved.installed).every((entry) => (entry as { disabled: boolean }).disabled)).toBe(true);
  });

  it('再启用回来，内容一字节没动', async () => {
    const { ctx, deps } = ctxWith(threeSkills());
    await runBulk(ctx, 'disable', ['pdf', 'docx']);
    const result = await runBulk(ctx, 'enable', ['pdf', 'docx']);

    expect(result).toMatchObject({ ok: 2, failed: 0 });
    expect(await deps.readFile(norm(`${ROOT}/pdf/SKILL.md`))).toBe('# pdf');
    expect(await deps.exists(norm(`${ROOT}/${DISABLED_DIR}/pdf/SKILL.md`))).toBe(false);
  });

  it('单条失败不中断整批：未纳管的报理由，其余照做', async () => {
    const { ctx } = ctxWith({
      ...threeSkills(),
      [`${ROOT}/stray/SKILL.md`]: '# stray',
    });
    const result = await runBulk(ctx, 'disable', ['pdf', 'stray', 'docx']);

    expect(result).toMatchObject({ ok: 2, failed: 1 });
    expect(result.items.map((item) => `${item.name}:${item.ok}`)).toEqual(['pdf:true', 'stray:false', 'docx:true']);
    const stray = result.items.find((item) => item.name === 'stray')!;
    expect(stray.detail).toContain('纳管');
  });

  it('已经是目标状态不算失败', async () => {
    const { ctx } = ctxWith({
      [`${ROOT}/pdf/SKILL.md`]: '# pdf',
      [`${DATA}/skillinstall-manifest.json`]: manifestOf([{ name: 'pdf', disabled: false }]),
    });
    const result = await runBulk(ctx, 'disable', ['pdf']);
    expect(result.items[0]).toMatchObject({ name: 'pdf', ok: true, detail: '已停用' });

    const again = await runBulk(ctx, 'disable', ['pdf']);
    expect(again.items[0]!.ok).toBe(true);
  });

  it('磁盘目录丢失的单条报失败，不伪造成功', async () => {
    const { ctx } = ctxWith({ [`${DATA}/skillinstall-manifest.json`]: manifestOf([{ name: 'ghost' }]) });
    const result = await runBulk(ctx, 'disable', ['ghost']);
    expect(result.items[0]).toMatchObject({ name: 'ghost', ok: false });
    expect(result.items[0]!.detail).toContain('找不到');
  });
});

describe('批量纳管与卸载', () => {
  it('纳管两个未记账的技能，清单里出现且文件数对得上', async () => {
    const { ctx, deps } = ctxWith({
      [`${ROOT}/pdf/SKILL.md`]: '# pdf',
      [`${ROOT}/pdf/a.py`]: 'print(1)',
      [`${ROOT}/docx/SKILL.md`]: '# docx',
      [`${DATA}/skillinstall-manifest.json`]: manifestOf([]),
    });
    const result = await runBulk(ctx, 'adopt', ['pdf', 'docx']);

    expect(result).toMatchObject({ ok: 2, failed: 0 });
    expect(result.items[0]!.detail).toContain('2 个文件');
    const saved = JSON.parse(await deps.readFile(norm(`${DATA}/skillinstall-manifest.json`)));
    expect(Object.keys(saved.installed).sort()).toEqual(['docx', 'pdf']);
  });

  it('重复纳管报错但不影响同批其他条目', async () => {
    const { ctx } = ctxWith({
      [`${ROOT}/pdf/SKILL.md`]: '# pdf',
      [`${ROOT}/docx/SKILL.md`]: '# docx',
      [`${DATA}/skillinstall-manifest.json`]: manifestOf([{ name: 'pdf' }]),
    });
    const result = await runBulk(ctx, 'adopt', ['pdf', 'docx']);
    expect(result).toMatchObject({ ok: 1, failed: 1 });
    expect(result.items.find((item) => item.name === 'pdf')!.detail).toContain('已经在清单里');
  });

  it('批量卸载：目录进回收站，清单清空', async () => {
    const { ctx, deps } = ctxWith(threeSkills());
    const result = await runBulk(ctx, 'remove', ['pdf', 'docx']);

    expect(result).toMatchObject({ action: 'remove', ok: 2, failed: 0 });
    expect(await deps.exists(norm(`${ROOT}/pdf/SKILL.md`))).toBe(false);
    expect(await deps.exists(norm(`${ROOT}/docx/SKILL.md`))).toBe(false);
    // 没被选中的那个原地不动
    expect(await deps.exists(norm(`${ROOT}/xlsx/SKILL.md`))).toBe(true);
    const saved = JSON.parse(await deps.readFile(norm(`${DATA}/skillinstall-manifest.json`)));
    expect(Object.keys(saved.installed)).toEqual(['xlsx']);

    const trashFiles = [...deps.files.keys()].filter((path) => path.includes('skillinstall-trash'));
    expect(trashFiles.some((path) => path.includes('pdf-'))).toBe(true);
    expect(trashFiles.some((path) => path.includes('docx-'))).toBe(true);
  });

  it('摘要一行说清成败', async () => {
    const { ctx } = ctxWith({ ...threeSkills(), [`${ROOT}/stray/SKILL.md`]: '# s' });
    const result = await runBulk(ctx, 'disable', ['pdf', 'stray']);
    expect(summarizeBulk(result).split('\n')[0]).toBe('批量停用：成功 1 个，失败 1 个。');
    expect(summarizeBulk(result)).toContain('stray：');
  });
});
