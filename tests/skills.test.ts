import { describe, expect, it } from 'vitest';
import type { InstallContext } from '../src/install.ts';
import { DISABLED_DIR, adoptSkill, readDescription, scanSkills, setSkillEnabled } from '../src/skills.ts';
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
    nowIso: () => '2026-12-02T00:30:00+08:00',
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

describe('扫描与启停', () => {
  it('readDescription 支持普通值、引号与折叠块', () => {
    expect(readDescription('---\nname: a\ndescription: Fill PDF forms.\n---')).toBe('Fill PDF forms.');
    expect(readDescription('---\ndescription: "quoted text"\n---')).toBe('quoted text');
    expect(readDescription('---\ndescription: >\n  two lines\n  joined\n---')).toBe('two lines joined');
    expect(readDescription('no frontmatter here')).toBe('');
  });

  it('只认含 SKILL.md 的目录；停用目录单独计数', async () => {
    const { ctx } = ctxWith({
      [`${ROOT}/pdf/SKILL.md`]: '---\nname: pdf\ndescription: PDF tools\n---',
      [`${ROOT}/pdf/scripts/run.py`]: 'print(1)',
      [`${ROOT}/docx/SKILL.md`]: '---\nname: docx\n---',
      [`${ROOT}/notaskill/readme.md`]: 'nothing',
      [`${ROOT}/${DISABLED_DIR}/old/SKILL.md`]: '---\nname: old\n---',
    });

    const scan = await scanSkills(ctx);
    expect(scan.items.map((item) => `${item.name}:${item.disabled ? 'off' : 'on'}`)).toEqual([
      'docx:on',
      'old:off',
      'pdf:on',
    ]);
    expect(scan.enabled).toBe(2);
    expect(scan.disabled).toBe(1);
    // 一个都没纳管
    expect(scan.unmanaged).toBe(3);
    const pdf = scan.items.find((item) => item.name === 'pdf')!;
    expect(pdf.files).toBe(2);
    expect(pdf.description).toBe('PDF tools');
  });

  it('清单里有、磁盘上没有的算残留', async () => {
    const { ctx } = ctxWith({
      [`${ROOT}/pdf/SKILL.md`]: '---\nname: pdf\n---',
      [`${DATA}/skillinstall-manifest.json`]: manifestOf([{ name: 'pdf' }, { name: 'gone' }]),
    });
    const scan = await scanSkills(ctx);
    expect(scan.missing).toEqual(['gone']);
    expect(scan.items.find((item) => item.name === 'pdf')!.managed).toBe(true);
  });

  it('停用把目录挪进 .disabled，启用挪回来，内容不丢', async () => {
    const { ctx, deps } = ctxWith({
      [`${ROOT}/pdf/SKILL.md`]: '# pdf',
      [`${DATA}/skillinstall-manifest.json`]: manifestOf([{ name: 'pdf' }]),
    });

    const off = await setSkillEnabled(ctx, 'pdf', false);
    expect(off).toMatchObject({ name: 'pdf', enabled: false, moved: true });
    expect(await deps.exists(norm(`${ROOT}/pdf/SKILL.md`))).toBe(false);
    expect(await deps.exists(norm(`${ROOT}/${DISABLED_DIR}/pdf/SKILL.md`))).toBe(true);

    const scan = await scanSkills(ctx);
    expect(scan.items[0]).toMatchObject({ name: 'pdf', disabled: true, managed: true });

    const on = await setSkillEnabled(ctx, 'pdf', true);
    expect(on).toMatchObject({ enabled: true, moved: true });
    expect(await deps.exists(norm(`${ROOT}/pdf/SKILL.md`))).toBe(true);
    expect(await deps.exists(norm(`${ROOT}/${DISABLED_DIR}/pdf/SKILL.md`))).toBe(false);
  });

  it('未纳管的技能不能启停，理由写清楚', async () => {
    const { ctx } = ctxWith({ [`${ROOT}/pdf/SKILL.md`]: '# pdf' });
    const result = await setSkillEnabled(ctx, 'pdf', false);
    expect(result.moved).toBe(false);
    expect(result.reason).toContain('先扫描并纳管');
  });

  it('目录丢失时不假装成功', async () => {
    const { ctx } = ctxWith({ [`${DATA}/skillinstall-manifest.json`]: manifestOf([{ name: 'ghost' }]) });
    const result = await setSkillEnabled(ctx, 'ghost', false);
    expect(result.moved).toBe(false);
    expect(result.reason).toContain('找不到');
  });

  it('非法名字直接被拒', async () => {
    const { ctx } = ctxWith({});
    await expect(setSkillEnabled(ctx, '../evil', true)).rejects.toThrow('不合法');
  });

  it('纳管写清单，保留停用状态，并数出文件', async () => {
    const { ctx, deps } = ctxWith({
      [`${ROOT}/${DISABLED_DIR}/old/SKILL.md`]: '---\nname: old\n---',
      [`${ROOT}/${DISABLED_DIR}/old/scripts/a.py`]: 'print(1)',
    });
    const result = await adoptSkill(ctx, 'old');
    expect('entry' in result).toBe(true);
    if (!('entry' in result)) return;
    expect(result.entry).toMatchObject({ name: 'old', disabled: true, targetDir: 'skills' });
    expect(result.files).toBe(2);
    expect(result.bytes).toBeGreaterThan(0);
    expect(result.entry.source.kind).toBe('local');

    const saved = JSON.parse(await deps.readFile(norm(`${DATA}/skillinstall-manifest.json`)));
    expect(saved.installed.old.disabled).toBe(true);
  });

  it('纳管重复与缺 SKILL.md 都报错', async () => {
    const { ctx } = ctxWith({
      [`${ROOT}/pdf/SKILL.md`]: '# pdf',
      [`${ROOT}/empty/readme.md`]: 'x',
      [`${DATA}/skillinstall-manifest.json`]: manifestOf([{ name: 'pdf' }]),
    });
    expect(await adoptSkill(ctx, 'pdf')).toMatchObject({ error: expect.stringContaining('已经在清单里') });
    expect(await adoptSkill(ctx, 'empty')).toMatchObject({ error: expect.stringContaining('没找到') });
  });
});
