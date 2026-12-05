/**
 * 经验治理（v0.5.0）红阶段测试。
 *
 * 断言全部钉在 contract-approval.json 的裁决点上：
 * - 必改2 的两处有界性（active / superseded 各 100、corrupt 副本 5 份且带 skillinstall- 前缀）
 * - 去重键 = 规范化后 sha256 前 12 hex；超长文案含「超 500」
 * - organize 逐条回结果、单条失败不中断（bulk.ts 先例）
 * - IO 走 InstallDeps 接缝（内存假盘，不碰真实文件系统）
 *
 * 纯函数为主，IO 用 helpers/fake-deps；不起进程、不建临时目录（与 bulk.test.ts / skills.test.ts 同风格）。
 */
import { describe, expect, it } from 'vitest';
import {
  EXPERIENCE_FILE,
  KEEP_SUPERSEDED,
  MAX_CORRUPT_COPIES,
  MAX_EXPERIENCE,
  MAX_EXPERIENCE_TEXT,
  MAX_GENERATION,
  MAX_PROMOTE_PARENTS,
  MAX_SUPERSEDED,
  MIN_MEANINGFUL_CODEPOINTS,
  PROMOTE_MIN_OVERLAP,
  PRUNE_COOLDOWN_DAYS,
  PRUNE_LIMIT_DEFAULT,
  PRUNE_RULES,
  PRUNE_STALE_DAYS,
  anchorOverlap,
  auditExperience,
  experienceKey,
  experiencePath,
  loadExperience,
  parseExperience,
  planAdd,
  planOrganize,
  planPrune,
  planPromote,
  saveExperience,
  serializeExperience,
  type ExperienceEntry,
  type ExperienceFile,
  type PruneContext,
} from '../src/experience.ts';
import { createFakeInstallDeps, norm } from './helpers/fake-deps.ts';

const NOW = '2026-12-04T12:00:00+08:00';
const DATA = 'C:/data';
const MAIN = `${DATA}/${EXPERIENCE_FILE}`;

const CORRUPT_NAME = /skillinstall-experience\.corrupt-\d+\.json$/;

function entry(over: Partial<ExperienceEntry> & { id: string }): ExperienceEntry {
  return {
    kind: 'tip',
    text: `正文 ${over.id}`,
    createdAt: '2026-01-01T00:00:00+08:00',
    updatedAt: '2026-01-01T00:00:00+08:00',
    status: 'active',
    ...over,
  };
}

function file(entries: ExperienceEntry[]): ExperienceFile {
  return { version: 1, entries };
}

/** 造 n 个 active 条目，text 各不相同（避免撞去重键）。 */
function active(n: number, prefix = 'a'): ExperienceEntry[] {
  return Array.from({ length: n }, (_v, i) => entry({ id: `${prefix}${i}`, text: `${prefix} 正文 ${i}` }));
}

/** 造 n 个 superseded 条目，updatedAt 从旧到新（下标即新旧）。 */
function superseded(n: number, prefix = 's'): ExperienceEntry[] {
  return Array.from({ length: n }, (_v, i) =>
    entry({
      id: `${prefix}${i}`,
      text: `${prefix} 正文 ${i}`,
      status: 'superseded',
      updatedAt: `2026-01-01T00:${String(Math.floor(i / 60)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}+08:00`,
    }),
  );
}

function snapshot(f: ExperienceFile): string {
  return JSON.stringify(f);
}

const idsOf = (f: ExperienceFile): string[] => f.entries.map((e) => e.id);

function findEntry(f: ExperienceFile, id: string): ExperienceEntry {
  const found = f.entries.find((e) => e.id === id);
  if (!found) throw new Error(`条目不存在：${id}`);
  return found;
}

describe('experienceKey 规范化去重键', () => {
  it('大小写与连续空白差异撞同一个 key', () => {
    expect(experienceKey('  Foo   BAR ')).toBe(experienceKey('foo bar'));
  });

  it('制表符/换行也算空白，压成单空格后同 key', () => {
    expect(experienceKey('\tFoo\nBAR ')).toBe(experienceKey('foo bar'));
  });

  it('空白压掉后不同的文本不撞 key', () => {
    expect(experienceKey('foo bar')).not.toBe(experienceKey('foobar'));
  });

  it('输出是 12 位小写 hex', () => {
    expect(experienceKey('任何文本')).toMatch(/^[0-9a-f]{12}$/);
    expect(experienceKey('')).toMatch(/^[0-9a-f]{12}$/);
  });
});

describe('parseExperience 容错解析', () => {
  it('serialize → parse 原样往返', () => {
    const f = file([
      entry({ id: 'keep1', text: '合并后的正文', mergedFrom: ['gone1', 'gone2'], updatedAt: NOW }),
      entry({ id: 'gone1', text: '被并掉的', status: 'superseded', supersededBy: 'keep1', skill: 'pdf' }),
      entry({ id: 'tip1', text: '带 skill 的', skill: 'docx' }),
    ]);
    expect(parseExperience(serializeExperience(f))).toEqual(f);
  });

  it('坏 JSON 回空表，不抛', () => {
    expect(parseExperience('{ not json')).toEqual({ version: 1, entries: [] });
    expect(parseExperience('')).toEqual({ version: 1, entries: [] });
  });

  it('顶层形状不对也回空表', () => {
    expect(parseExperience('null')).toEqual({ version: 1, entries: [] });
    expect(parseExperience('[]')).toEqual({ version: 1, entries: [] });
    expect(parseExperience('{"version":2,"entries":[]}')).toEqual({ version: 1, entries: [] });
    expect(parseExperience('{"version":1,"entries":"nope"}')).toEqual({ version: 1, entries: [] });
  });

  it('条目级坏字段丢该条留其余', () => {
    const raw = JSON.stringify({
      version: 1,
      entries: [
        { id: 'good', kind: 'tip', text: '好的', createdAt: NOW, updatedAt: NOW, status: 'active' },
        { id: 'badkind', kind: 'nonsense', text: 'kind 非法', createdAt: NOW, updatedAt: NOW, status: 'active' },
        { id: 'notext', kind: 'tip', createdAt: NOW, updatedAt: NOW, status: 'active' },
        { id: 'badstatus', kind: 'tip', text: '状态非法', createdAt: NOW, updatedAt: NOW, status: 'wat' },
        { id: 'nofields' },
      ],
    });
    const parsed = parseExperience(raw);
    expect(idsOf(parsed)).toEqual(['good']);
    expect(parsed.entries[0]).toMatchObject({ id: 'good', kind: 'tip', text: '好的', status: 'active' });
  });

  it('合法条目的可选字段原样保留', () => {
    const parsed = parseExperience(
      JSON.stringify({
        version: 1,
        entries: [
          { id: 'k', kind: 'failure', text: 't', skill: 'pdf', createdAt: NOW, updatedAt: NOW, status: 'superseded', supersededBy: 'x', mergedFrom: ['y'] },
        ],
      }),
    );
    expect(parsed.entries[0]).toEqual({
      id: 'k',
      kind: 'failure',
      text: 't',
      skill: 'pdf',
      createdAt: NOW,
      updatedAt: NOW,
      status: 'superseded',
      supersededBy: 'x',
      mergedFrom: ['y'],
    });
  });
});

describe('planAdd 追加计划', () => {
  it('新条目是 active、两个时间戳都是 nowIso、id 非空', () => {
    const r = planAdd(file([]), { text: '装 pdf 要先开本机导入', kind: 'source' }, NOW);
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error(`不该失败：${r.error}`);
    expect(r.entry.status).toBe('active');
    expect(r.entry.createdAt).toBe(NOW);
    expect(r.entry.updatedAt).toBe(NOW);
    expect(r.entry.kind).toBe('source');
    expect(r.entry.id).not.toBe('');
    expect(idsOf(r.file)).toEqual([r.entry.id]);
  });

  it('skill 字段原样带上，缺省时不出现', () => {
    const withSkill = planAdd(file([]), { text: 'docx 的转换坑', kind: 'failure', skill: 'docx' }, NOW);
    if (!withSkill.ok) throw new Error(`不该失败：${withSkill.error}`);
    expect(withSkill.entry.skill).toBe('docx');

    const bare = planAdd(file([]), { text: 'url 来源要 https', kind: 'tip' }, NOW);
    if (!bare.ok) throw new Error(`不该失败：${bare.error}`);
    expect(bare.entry.skill).toBeUndefined();
  });

  it('正文超过 500 字拒写，文案含「超 500」', () => {
    const r = planAdd(file([]), { text: 'x'.repeat(MAX_EXPERIENCE_TEXT + 1), kind: 'tip' }, NOW);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('超长居然写进去了');
    expect(r.error).toContain('超 500');
  });

  it('正文正好 500 字放行', () => {
    const r = planAdd(file([]), { text: 'x'.repeat(MAX_EXPERIENCE_TEXT), kind: 'tip' }, NOW);
    expect(r.ok).toBe(true);
  });

  it('kind 非法拒写', () => {
    const r = planAdd(file([]), { text: '随便什么', kind: 'wisdom' as never }, NOW);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('非法 kind 居然写进去了');
    expect(r.error.length).toBeGreaterThan(0);
  });

  it('大小写/空白差异撞已有 active 条目：拒写并引导 organize', () => {
    const f = file([entry({ id: 'e1', text: 'foo bar' })]);
    const r = planAdd(f, { text: '  FOO   BAR ', kind: 'tip' }, NOW);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('重复条目居然写进去了');
    expect(r.error).toContain('重复');
    expect(r.error).toContain('organize');
  });

  it('撞 superseded 条目不算重复（同文本可重新活跃）', () => {
    const f = file([entry({ id: 'old', text: 'foo bar', status: 'superseded', supersededBy: 'other' })]);
    const r = planAdd(f, { text: 'foo bar', kind: 'tip' }, NOW);
    expect(r.ok).toBe(true);
  });

  it(`active 满 ${MAX_EXPERIENCE} 条拒写并引导 organize`, () => {
    const f = file(active(MAX_EXPERIENCE));
    const r = planAdd(f, { text: '再来一条', kind: 'tip' }, NOW);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('满了还能写');
    expect(r.error).toContain(String(MAX_EXPERIENCE));
    expect(r.error).toContain('organize');
  });

  it(`superseded 条目不占 active 名额：${MAX_EXPERIENCE} - 1 个 active 加一堆 superseded 仍可写`, () => {
    const f = file([...active(MAX_EXPERIENCE - 1, 'a'), ...superseded(50, 's')]);
    const r = planAdd(f, { text: '新的一条', kind: 'tip' }, NOW);
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error(`不该失败：${r.error}`);
    expect(r.file.entries.filter((e) => e.status === 'active')).toHaveLength(MAX_EXPERIENCE);
  });

  it(`操作后 superseded 超过 ${MAX_SUPERSEDED} 就按 updatedAt 淘汰最旧，active 一个不动`, () => {
    const f = file([...active(MAX_EXPERIENCE - 1, 'a'), ...superseded(MAX_SUPERSEDED + 5, 's')]);
    const r = planAdd(f, { text: '又一条新的', kind: 'tip' }, NOW);
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error(`不该失败：${r.error}`);

    const kept = r.file.entries.filter((e) => e.status === 'superseded');
    expect(kept).toHaveLength(MAX_SUPERSEDED);
    // 淘汰的是 updatedAt 最旧的 5 条（s0..s4），其余原样留着
    expect(idsOf(r.file).filter((id) => id.startsWith('s'))).toEqual(
      Array.from({ length: MAX_SUPERSEDED }, (_v, i) => `s${i + 5}`),
    );
    expect(r.file.entries.filter((e) => e.status === 'active')).toHaveLength(MAX_EXPERIENCE);
    expect(r.entry.status).toBe('active');
  });

  it('两次追加的 id 互不相同（同一 nowIso 也不能撞）', () => {
    const first = planAdd(file([]), { text: '第一条', kind: 'tip' }, NOW);
    if (!first.ok) throw new Error(`不该失败：${first.error}`);
    const second = planAdd(first.file, { text: '第二条', kind: 'tip' }, NOW);
    if (!second.ok) throw new Error(`不该失败：${second.error}`);
    expect(second.entry.id).not.toBe(first.entry.id);
    expect(new Set(idsOf(second.file)).size).toBe(2);
  });

  it('不修改入参 f', () => {
    const f = file([entry({ id: 'e1', text: 'foo bar' })]);
    const before = snapshot(f);
    planAdd(f, { text: '新经验', kind: 'tip' }, NOW);
    planAdd(f, { text: '  FOO   BAR ', kind: 'tip' }, NOW);
    planAdd(f, { text: 'x'.repeat(MAX_EXPERIENCE_TEXT + 1), kind: 'tip' }, NOW);
    expect(snapshot(f)).toBe(before);
  });
});

describe('planOrganize 整理计划', () => {
  const merged = (): ExperienceFile =>
    file([
      entry({ id: 'e1', text: '旧的说法', createdAt: '2026-02-01T00:00:00+08:00' }),
      entry({ id: 'e2', text: '新的说法', createdAt: '2026-02-02T00:00:00+08:00' }),
    ]);

  it('merge 两条：幸存条目换新正文并记 mergedFrom，被并条目转 superseded', () => {
    const r = planOrganize(merged(), [{ ids: ['e1', 'e2'], text: '合并后的说法' }], [], NOW);
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error(`不该失败：${r.error}`);

    const survivor = findEntry(r.file, 'e1');
    expect(survivor.text).toBe('合并后的说法');
    expect(survivor.mergedFrom).toContain('e2');
    expect(survivor.status).toBe('active');
    // 原 createdAt 保留，updatedAt 前进
    expect(survivor.createdAt).toBe('2026-02-01T00:00:00+08:00');
    expect(survivor.updatedAt).toBe(NOW);

    const gone = findEntry(r.file, 'e2');
    expect(gone.status).toBe('superseded');
    expect(gone.supersededBy).toBe('e1');

    expect(r.items.filter((i) => i.ok)).toHaveLength(1);
    expect(r.items[0]).toMatchObject({ op: 'merge', ok: true });
  });

  it('keepId 指定幸存条目，另一个方向被并', () => {
    const r = planOrganize(merged(), [{ ids: ['e1', 'e2'], text: '以 e2 为准', keepId: 'e2' }], [], NOW);
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error(`不该失败：${r.error}`);

    expect(findEntry(r.file, 'e2').mergedFrom).toContain('e1');
    expect(findEntry(r.file, 'e2').createdAt).toBe('2026-02-02T00:00:00+08:00');
    expect(findEntry(r.file, 'e1').status).toBe('superseded');
    expect(findEntry(r.file, 'e1').supersededBy).toBe('e2');
  });

  it('merge 三条时 mergedFrom 收齐所有被并 id', () => {
    const f = file([entry({ id: 'e1' }), entry({ id: 'e2' }), entry({ id: 'e3' })]);
    const r = planOrganize(f, [{ ids: ['e1', 'e2', 'e3'], text: '三合一' }], [], NOW);
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error(`不该失败：${r.error}`);
    expect(findEntry(r.file, 'e1').mergedFrom).toEqual(expect.arrayContaining(['e2', 'e3']));
    expect(findEntry(r.file, 'e2').supersededBy).toBe('e1');
    expect(findEntry(r.file, 'e3').supersededBy).toBe('e1');
  });

  it('ids 少于 2 个的单条失败，同批其余照做（bulk 先例）', () => {
    const f = file([entry({ id: 'e1' }), entry({ id: 'e2' }), entry({ id: 'e3' }), entry({ id: 'e4' })]);
    const r = planOrganize(
      f,
      [
        { ids: ['e1'], text: '单条不算合并' },
        { ids: ['e2', 'e3'], text: '这条能做' },
      ],
      [],
      NOW,
    );
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error(`不该失败：${r.error}`);

    expect(r.items.filter((i) => i.op === 'merge')).toHaveLength(2);
    expect(r.items.filter((i) => i.ok)).toHaveLength(1);
    const failed = r.items.find((i) => !i.ok)!;
    expect(failed.detail.length).toBeGreaterThan(0);
    // 失败那条不许动任何条目
    expect(findEntry(r.file, 'e4').status).toBe('active');
    expect(findEntry(r.file, 'e1').status).toBe('active');
  });

  it('未知 id 的单条失败，不中断整批', () => {
    const f = file([entry({ id: 'e1' }), entry({ id: 'e2' }), entry({ id: 'e3' }), entry({ id: 'e4' })]);
    const r = planOrganize(
      f,
      [
        { ids: ['ghost1', 'ghost2'], text: '都不存在' },
        { ids: ['e3', 'e4'], text: '这条能做' },
      ],
      [{ id: 'ghost3' }],
      NOW,
    );
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error(`不该失败：${r.error}`);

    expect(r.items.filter((i) => i.ok)).toHaveLength(1);
    expect(r.items.filter((i) => !i.ok)).toHaveLength(2);
    expect(findEntry(r.file, 'e3').status).toBe('active');
    expect(findEntry(r.file, 'e4').status).toBe('superseded');
  });

  it('keepId 不在 ids 里 → 该条失败', () => {
    const r = planOrganize(merged(), [{ ids: ['e1', 'e2'], text: '幸存者在外面', keepId: 'e9' }], [], NOW);
    if (r.ok) {
      expect(r.items.filter((i) => i.ok)).toHaveLength(0);
      expect(findEntry(r.file, 'e1').status).toBe('active');
      expect(findEntry(r.file, 'e2').status).toBe('active');
    }
    expect(r.ok).toBe(false);
  });

  it('合并后的新正文超过 500 字 → 该条失败且不动条目', () => {
    const r = planOrganize(merged(), [{ ids: ['e1', 'e2'], text: 'y'.repeat(MAX_EXPERIENCE_TEXT + 1) }], [], NOW);
    if (r.ok) {
      expect(r.items.filter((i) => i.ok)).toHaveLength(0);
      expect(findEntry(r.file, 'e1').text).toBe('旧的说法');
    }
    expect(r.ok).toBe(false);
  });

  it('retire 把条目转 superseded，reason 进 detail', () => {
    const f = file([entry({ id: 'e1', createdAt: '2026-03-01T00:00:00+08:00' }), entry({ id: 'e2' })]);
    const r = planOrganize(f, [], [{ id: 'e1', reason: '已被新版本推翻' }], NOW);
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error(`不该失败：${r.error}`);

    expect(findEntry(r.file, 'e1').status).toBe('superseded');
    expect(findEntry(r.file, 'e2').status).toBe('active');
    const item = r.items.find((i) => i.op === 'retire' && i.id === 'e1');
    expect(item).toBeDefined();
    expect(item!.ok).toBe(true);
    expect(item!.detail).toContain('已被新版本推翻');
  });

  it('retire 未知 id 单条失败不中断', () => {
    const f = file([entry({ id: 'e1' }), entry({ id: 'e2' })]);
    const r = planOrganize(f, [], [{ id: 'ghost' }, { id: 'e2' }], NOW);
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error(`不该失败：${r.error}`);
    expect(r.items.filter((i) => i.ok)).toHaveLength(1);
    expect(findEntry(r.file, 'e2').status).toBe('superseded');
  });

  it('全批失败时整单 ok:false 并给人话原因', () => {
    const f = file([entry({ id: 'e1' })]);
    const r = planOrganize(f, [{ ids: ['ghost1', 'ghost2'], text: '都不存在' }], [{ id: 'ghost3' }], NOW);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('全批失败却回了 ok:true');
    expect(r.error.length).toBeGreaterThan(0);
  });

  it(`organize 后 superseded 仍受 ${MAX_SUPERSEDED} 上限约束，active 不受牵连`, () => {
    const entries = [...active(MAX_EXPERIENCE - 2, 'a'), ...superseded(MAX_SUPERSEDED + 3, 's')];
    const f = file(entries);
    const r = planOrganize(f, [], [{ id: 'a0' }, { id: 'a1' }], NOW);
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error(`不该失败：${r.error}`);
    expect(r.file.entries.filter((e) => e.status === 'superseded')).toHaveLength(MAX_SUPERSEDED);
    // 98 个 active 里退休 2 个 → 96 个还活着，一个都不许多掉
    expect(r.file.entries.filter((e) => e.status === 'active')).toHaveLength(MAX_EXPERIENCE - 4);
  });

  it('不修改入参 f', () => {
    const f = merged();
    const before = snapshot(f);
    planOrganize(f, [{ ids: ['e1', 'e2'], text: '合并' }], [], NOW);
    planOrganize(f, [], [{ id: 'e1', reason: '退休' }], NOW);
    planOrganize(f, [{ ids: ['ghost'], text: '不存在' }], [{ id: 'ghost2' }], NOW);
    expect(snapshot(f)).toBe(before);
  });
});

describe('经验文件路径与读写', () => {
  it('experiencePath 落在 dataDir 下并带 skillinstall- 前缀', () => {
    expect(norm(experiencePath(DATA))).toBe(MAIN);
    expect(norm(experiencePath('C:/data/'))).toBe(MAIN);
  });

  it('save → load 等值', async () => {
    const deps = createFakeInstallDeps();
    const f = file([
      entry({ id: 'e1', text: '装 git 来源要带 path', kind: 'source', skill: 'pdf' }),
      entry({ id: 'e2', text: '被推翻的旧说法', status: 'superseded', supersededBy: 'e1' }),
    ]);
    await saveExperience(deps, DATA, f);
    expect(await deps.exists(norm(MAIN))).toBe(true);
    expect(await loadExperience(deps, DATA, NOW)).toEqual(f);
  });

  it('文件不存在时回空表，且不留 corrupt 副本', async () => {
    const deps = createFakeInstallDeps();
    expect(await loadExperience(deps, DATA, NOW)).toEqual({ version: 1, entries: [] });
    expect([...deps.files.keys()].filter((p) => CORRUPT_NAME.test(p))).toEqual([]);
  });

  it('坏 JSON 回空表并落一份 corrupt 副本（文件名带 skillinstall- 前缀）', async () => {
    const deps = createFakeInstallDeps({ files: { [MAIN]: '{"version": 1, "entries": [ 坏掉了' } });
    expect(await loadExperience(deps, DATA, NOW)).toEqual({ version: 1, entries: [] });

    const copies = [...deps.files.keys()].filter((p) => CORRUPT_NAME.test(p));
    expect(copies).toHaveLength(1);
    expect(copies[0]!.split('/').pop()).toMatch(/^skillinstall-/);
  });

  it('已有 5 份副本时第 6 次淘汰最旧，副本总数封顶', async () => {
    const preset: Record<string, string> = {};
    for (let i = 1; i <= MAX_CORRUPT_COPIES; i += 1) {
      preset[`${DATA}/skillinstall-experience.corrupt-${i}.json`] = `OLD-${i}`;
    }
    const deps = createFakeInstallDeps({ files: { ...preset, [MAIN]: '{{{ still broken' } });

    await loadExperience(deps, DATA, NOW);

    const copies = [...deps.files.keys()].filter((p) => CORRUPT_NAME.test(p));
    expect(copies.length).toBeLessThanOrEqual(MAX_CORRUPT_COPIES);
    expect(copies).toHaveLength(MAX_CORRUPT_COPIES);
    // 淘汰的是编号最小（最旧）的一份
    const contents = copies.map((p) => deps.files.get(p));
    expect(contents).not.toContain('OLD-1');
    expect(contents).toContain('OLD-5');
  });

  it('EXDEV 兜底也要把主文件写成功（install.ts 同款逐写路径）', async () => {
    const deps = createFakeInstallDeps({ exdev: true });
    const f = file([entry({ id: 'e1', text: '跨卷也要落盘' })]);
    await saveExperience(deps, DATA, f);
    expect(await loadExperience(deps, DATA, NOW)).toEqual(f);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// v0.6.0 自我净化 + 自我进化（红阶段：纯函数级；world 接线断言在 world.test.ts）
//
// 断言口径写死在这里，实现方照此转绿：
// 1. age = now − max(createdAt, updatedAt)；天 = 毫秒差 / 86 400 000。
// 2. 新增可选字段「JSON 里有才写、没有就不塞」（与 skill / supersededBy / mergedFrom 同款）：
//    parse 不物化 generation:0；「缺省按 0 读」由读点位 `?? 0` 承担——既有
//    「serialize → parse 原样往返」那条 toEqual 用例已经钉住了「无字段的条目读回来不变胖」。
// 3. 每条夹具只许命中一条规则：干净的 active 条目一律 generation ≥ 1 + 近期时间戳 + ≥8 码点正文，
//    这样 R2（90 天）、R1/R4（14 天防抖）、R7（正文长短）都不会误触发。
// 4. 候选集的**成员**是钉死的；候选集的**输出顺序**不钉（比较前一律 sort）。
// ═══════════════════════════════════════════════════════════════════════════════

const DAY_MS = 86_400_000;

/** 距 NOW 前 n 天的时间戳（n 可为小数，用来造「12 小时内的先例」）。 */
function daysAgo(n: number): string {
  return new Date(Date.parse(NOW) - n * DAY_MS).toISOString();
}

/** 一条「不触发任何规则」的 active 条目：近期 + generation 1 + 足够长的正文。 */
function clean(id: string, over: Partial<ExperienceEntry> = {}): ExperienceEntry {
  return entry({
    id,
    text: `${id} 这条正文足够长不会被当成空文本`,
    generation: 1,
    createdAt: daysAgo(2),
    updatedAt: daysAgo(2),
    ...over,
  });
}

/** 只该命中 R1 的孤儿条目：skill 不在 knownSkills、age 可调、generation≥1（避开 R2）。 */
function orphan(id: string, days: number, skill = 'ghost-skill'): ExperienceEntry {
  return entry({
    id,
    skill,
    text: `装 ${skill} 之前要先确认它的依赖与来源`,
    generation: 1,
    createdAt: daysAgo(days),
    updatedAt: daysAgo(days),
  });
}

const pctx = (known: string[] = [], over: Partial<PruneContext> = {}): PruneContext => ({
  knownSkills: new Set(known),
  ...over,
});

/** 候选 id 排序后比较（输出顺序不钉）。 */
const sortedCandIds = (audit: { candidates: { id: string }[] }): string[] =>
  audit.candidates.map((c) => c.id).sort();

/** 造 n 条 superseded，updatedAt 随下标变新（下标大 = 更新），正文够长不会被 R7 判空。 */
function oldSuperseded(n: number): ExperienceEntry[] {
  return Array.from({ length: n }, (_v, i) =>
    entry({
      id: `s${i}`,
      text: `s${i} 这条已退休的正文足够长，排位第 ${i}`,
      status: 'superseded',
      createdAt: daysAgo(500),
      updatedAt: daysAgo(400 - i),
    }),
  );
}

describe('auditExperience R1 orphan-skill（skill 不在 knownSkills）', () => {
  it(`active + skill 不在 knownSkills + age ≥ ${PRUNE_COOLDOWN_DAYS} 天 → 候选 archive`, () => {
    const audit = auditExperience(file([orphan('o1', PRUNE_COOLDOWN_DAYS + 6)]), pctx(['pdf']), NOW);

    expect(audit.candidates).toHaveLength(1);
    expect(audit.candidates[0]).toMatchObject({ id: 'o1', rule: 'orphan-skill', action: 'archive' });
    expect(audit.candidates[0]!.purgeBlockedBy).toBeUndefined();
    expect(audit.candidates[0]!.hint.length).toBeGreaterThan(0);
    expect(audit.healthy).toBe(0);
    expect(audit.skipped.cooling).toBe(0);
    expect(audit.overflow).toBe(0);
    expect(audit.scannedAt).toBe(NOW);
  });

  it('skill 在 knownSkills 里 → 不候选', () => {
    const audit = auditExperience(file([orphan('o2', PRUNE_COOLDOWN_DAYS + 6, 'pdf')]), pctx(['pdf']), NOW);
    expect(audit.candidates).toEqual([]);
    expect(audit.healthy).toBe(1);
  });

  it(`age < ${PRUNE_COOLDOWN_DAYS} 天 → 压下，并记进 skipped.cooling`, () => {
    const audit = auditExperience(file([orphan('o3', PRUNE_COOLDOWN_DAYS - 11)]), pctx(['pdf']), NOW);
    expect(audit.candidates).toEqual([]);
    expect(audit.skipped.cooling).toBe(1);
    expect(audit.healthy).toBe(1);
  });
});

describe(`auditExperience R2 stale-unreferenced（age ≥ ${PRUNE_STALE_DAYS} 天且无人引用）`, () => {
  it('active + generation 0 + 无 mergedFrom + 无 parents 指向 + 无 lastConfirmedAt → 候选 archive', () => {
    const stale = entry({
      id: 'stale',
      text: '这条经验放了很久也没人引用它',
      createdAt: daysAgo(PRUNE_STALE_DAYS + 30),
      updatedAt: daysAgo(PRUNE_STALE_DAYS + 30),
    });
    const audit = auditExperience(file([stale]), pctx(), NOW);

    expect(sortedCandIds(audit)).toEqual(['stale']);
    expect(audit.candidates[0]).toMatchObject({ rule: 'stale-unreferenced', action: 'archive' });
    expect(audit.healthy).toBe(0);
  });

  it('有 parents 指向它 → 不候选（即便它已经很老）', () => {
    const f = file([
      entry({
        id: 'stale',
        text: '这条经验虽然很老但被谱系引用着',
        createdAt: daysAgo(PRUNE_STALE_DAYS + 30),
        updatedAt: daysAgo(PRUNE_STALE_DAYS + 30),
      }),
      entry({
        id: 'child',
        text: '这条是已退休的下游条目正文',
        status: 'superseded',
        generation: 1,
        parents: ['stale'],
        createdAt: daysAgo(400),
        updatedAt: daysAgo(400),
      }),
    ]);
    const audit = auditExperience(f, pctx(), NOW);

    expect(audit.candidates).toEqual([]);
    expect(audit.healthy).toBe(2);
  });

  it('有 lastConfirmedAt → 不候选', () => {
    const f = file([
      entry({
        id: 'conf',
        text: '这条虽然很老但最近被确认过一次',
        createdAt: daysAgo(PRUNE_STALE_DAYS + 30),
        updatedAt: daysAgo(PRUNE_STALE_DAYS + 30),
        lastConfirmedAt: daysAgo(60),
      }),
    ]);
    expect(auditExperience(f, pctx(), NOW).candidates).toEqual([]);
  });
});

describe('auditExperience R3 merged-into（已被合并掉）', () => {
  it('active 且被另一 active 的 mergedFrom 含本 id → 候选 archive', () => {
    const f = file([
      entry({
        id: 'survivor',
        text: '合并后幸存的这条正文内容',
        mergedFrom: ['gone'],
        generation: 1,
        createdAt: daysAgo(2),
        updatedAt: daysAgo(2),
      }),
      entry({ id: 'gone', text: '被并掉的这条正文内容', generation: 1, createdAt: daysAgo(100), updatedAt: daysAgo(100) }),
    ]);
    const audit = auditExperience(f, pctx(), NOW);

    expect(sortedCandIds(audit)).toEqual(['gone']);
    expect(audit.candidates[0]).toMatchObject({ rule: 'merged-into', action: 'archive' });
  });

  it('mergedFrom 的持有者已退休 → 不候选', () => {
    const f = file([
      entry({
        id: 'survivor',
        text: '已退休的这条正文内容',
        status: 'superseded',
        mergedFrom: ['gone'],
        generation: 1,
        createdAt: daysAgo(2),
        updatedAt: daysAgo(2),
      }),
      entry({ id: 'gone', text: '被并掉的这条正文内容', generation: 1, createdAt: daysAgo(100), updatedAt: daysAgo(100) }),
    ]);
    expect(auditExperience(f, pctx(), NOW).candidates).toEqual([]);
  });
});

describe(`auditExperience R4 child-superseded-parent（age ≥ ${PRUNE_COOLDOWN_DAYS} 天 + 高代次 active 子条目）`, () => {
  it('被更高代次 active 子条目的 parents 指向 → archive，且 purgeBlockedBy=inbound-reference（永不 purge）', () => {
    const f = file([
      entry({
        id: 'par',
        text: '父条目这条正文足够长',
        generation: 1,
        createdAt: daysAgo(PRUNE_COOLDOWN_DAYS + 6),
        updatedAt: daysAgo(PRUNE_COOLDOWN_DAYS + 6),
      }),
      entry({ id: 'chi', text: '子条目这条正文足够长', generation: 2, parents: ['par'], createdAt: daysAgo(2), updatedAt: daysAgo(2) }),
    ]);
    const audit = auditExperience(f, pctx(), NOW);

    expect(sortedCandIds(audit)).toEqual(['par']);
    expect(audit.candidates[0]).toMatchObject({
      id: 'par',
      rule: 'child-superseded-parent',
      action: 'archive',
      purgeBlockedBy: 'inbound-reference',
    });
  });

  it(`age < ${PRUNE_COOLDOWN_DAYS} 天 → 不候选（防抖）`, () => {
    const f = file([
      entry({ id: 'par', text: '父条目这条正文足够长', generation: 1, createdAt: daysAgo(3), updatedAt: daysAgo(3) }),
      entry({ id: 'chi', text: '子条目这条正文足够长', generation: 2, parents: ['par'], createdAt: daysAgo(2), updatedAt: daysAgo(2) }),
    ]);
    expect(auditExperience(f, pctx(), NOW).candidates).toEqual([]);
  });

  it('子条目代次不高于父条目 → 不候选', () => {
    const f = file([
      entry({
        id: 'par',
        text: '父条目这条正文足够长',
        generation: 1,
        createdAt: daysAgo(PRUNE_COOLDOWN_DAYS + 6),
        updatedAt: daysAgo(PRUNE_COOLDOWN_DAYS + 6),
      }),
      entry({ id: 'chi', text: '子条目这条正文足够长', generation: 1, parents: ['par'], createdAt: daysAgo(2), updatedAt: daysAgo(2) }),
    ]);
    expect(auditExperience(f, pctx(), NOW).candidates).toEqual([]);
  });
});

describe('auditExperience R5 duplicate-key（同一个去重键）', () => {
  it('同 experienceKey 且对方 updatedAt 更新 → 旧的那条 archive（无 age 门槛）', () => {
    const f = file([
      entry({ id: 'dupOld', text: 'Install PDF first then check the source', generation: 1, createdAt: daysAgo(9), updatedAt: daysAgo(5) }),
      entry({
        id: 'dupNew',
        text: '  install  pdf FIRST then   check the source ',
        generation: 1,
        createdAt: daysAgo(9),
        updatedAt: daysAgo(2),
      }),
    ]);
    // 先确认两条确实撞同一个键，否则这条用例测的就不是 R5
    expect(experienceKey(f.entries[0]!.text)).toBe(experienceKey(f.entries[1]!.text));

    const audit = auditExperience(f, pctx(), NOW);
    expect(sortedCandIds(audit)).toEqual(['dupOld']);
    expect(audit.candidates[0]).toMatchObject({ rule: 'duplicate-key', action: 'archive' });
  });

  it('另一条同 key 的条目已退休 → 不候选（只跟 active 比）', () => {
    const f = file([
      entry({
        id: 'dupOld',
        text: 'Install PDF first then check the source',
        generation: 1,
        createdAt: daysAgo(9),
        updatedAt: daysAgo(5),
      }),
      entry({
        id: 'dupNew',
        text: 'Install PDF first then check the source',
        status: 'superseded',
        generation: 1,
        createdAt: daysAgo(9),
        updatedAt: daysAgo(2),
      }),
    ]);
    const audit = auditExperience(f, pctx(), NOW);
    expect(audit.candidates).toEqual([]);
    expect(audit.healthy).toBe(2);
  });
});

describe(`auditExperience R6 superseded-overflow（超 ${KEEP_SUPERSEDED} 条）`, () => {
  it(`superseded 超 ${KEEP_SUPERSEDED} 条时，按 updatedAt 最旧的溢出段 purge`, () => {
    const audit = auditExperience(file(oldSuperseded(KEEP_SUPERSEDED + 3)), pctx(), NOW);

    expect(audit.overflow).toBe(3);
    expect(sortedCandIds(audit)).toEqual(['s0', 's1', 's2']);
    for (const candidate of audit.candidates) {
      expect(candidate).toMatchObject({ rule: 'superseded-overflow', action: 'purge' });
      expect(candidate.purgeBlockedBy).toBeUndefined();
    }
    expect(audit.healthy).toBe(KEEP_SUPERSEDED);
  });

  it('有入边（被 mergedFrom 指向）→ purgeBlockedBy=inbound-reference 且降为 archive', () => {
    const f = file([
      ...oldSuperseded(KEEP_SUPERSEDED + 3),
      entry({
        id: 'holder',
        text: '幸存条目这条正文足够长',
        mergedFrom: ['s0'],
        generation: 1,
        createdAt: daysAgo(2),
        updatedAt: daysAgo(2),
      }),
    ]);
    const audit = auditExperience(f, pctx(), NOW);

    expect(audit.overflow).toBe(3);
    const blocked = audit.candidates.find((candidate) => candidate.id === 's0');
    expect(blocked).toMatchObject({
      rule: 'superseded-overflow',
      action: 'archive',
      purgeBlockedBy: 'inbound-reference',
    });
    const purged = audit.candidates.filter((candidate) => candidate.action === 'purge').map((candidate) => candidate.id);
    expect(purged.sort()).toEqual(['s1', 's2']);
  });

  it(`superseded 不超过 ${KEEP_SUPERSEDED} 条时没有溢出候选`, () => {
    const audit = auditExperience(file(oldSuperseded(KEEP_SUPERSEDED)), pctx(), NOW);
    expect(audit.candidates).toEqual([]);
    expect(audit.overflow).toBe(0);
    expect(audit.healthy).toBe(KEEP_SUPERSEDED);
  });
});

describe(`auditExperience R7 empty-text（去空白标点后 < ${MIN_MEANINGFUL_CODEPOINTS} 码点）`, () => {
  it('只剩空白与标点 → 候选 archive', () => {
    const f = file([
      entry({ id: 'thin', text: '  好 的。 ', generation: 1, createdAt: daysAgo(2), updatedAt: daysAgo(2) }),
    ]);
    const audit = auditExperience(f, pctx(), NOW);

    expect(sortedCandIds(audit)).toEqual(['thin']);
    expect(audit.candidates[0]).toMatchObject({ rule: 'empty-text', action: 'archive' });
  });

  it(`正好 ${MIN_MEANINGFUL_CODEPOINTS} 个有意义码点 → 不候选（边界）；少一个就候选`, () => {
    const keep = auditExperience(
      file([entry({ id: 'ok8', text: '八个字才算够数啦', generation: 1, createdAt: daysAgo(2), updatedAt: daysAgo(2) })]),
      pctx(),
      NOW,
    );
    expect(keep.candidates).toEqual([]);
    expect(keep.healthy).toBe(1);

    const drop = auditExperience(
      file([entry({ id: 'ok7', text: '七个字才算够数', generation: 1, createdAt: daysAgo(2), updatedAt: daysAgo(2) })]),
      pctx(),
      NOW,
    );
    expect(sortedCandIds(drop)).toEqual(['ok7']);
  });
});

describe('auditExperience 全局口径', () => {
  it('规则码表是 7 条，与方案 §4.1 一一对应', () => {
    expect([...PRUNE_RULES]).toEqual([
      'orphan-skill',
      'stale-unreferenced',
      'merged-into',
      'child-superseded-parent',
      'duplicate-key',
      'superseded-overflow',
      'empty-text',
    ]);
  });

  it(`候选默认按 limit=${PRUNE_LIMIT_DEFAULT} 截断，显式 limit 更小按小的来`, () => {
    const thin = Array.from({ length: PRUNE_LIMIT_DEFAULT + 5 }, (_v, i) =>
      entry({ id: `t${i}`, text: `${i}`, generation: 1, createdAt: daysAgo(2), updatedAt: daysAgo(2) }),
    );
    expect(auditExperience(file(thin), pctx(), NOW).candidates).toHaveLength(PRUNE_LIMIT_DEFAULT);
    expect(auditExperience(file(thin), pctx([], { limit: 5 }), NOW).candidates).toHaveLength(5);
  });

  it('裁决：pinned 不是 schema 的一部分——文件里写了 pinned 也照样是候选', () => {
    const parsed = parseExperience(
      JSON.stringify({
        version: 1,
        entries: [
          {
            id: 'pin1',
            kind: 'tip',
            text: '装 ghost-skill 之前要确认依赖来源',
            skill: 'ghost-skill',
            createdAt: daysAgo(20),
            updatedAt: daysAgo(20),
            status: 'active',
            generation: 1,
            pinned: true,
          },
        ],
      }),
    );
    expect(parsed.entries[0]).not.toHaveProperty('pinned');
    expect(sortedCandIds(auditExperience(parsed, pctx(['pdf']), NOW))).toEqual(['pin1']);
  });
});

describe('planPrune 净化执行计划', () => {
  /** 混合夹具：1 条 R1 孤儿 o1 + 61 条 superseded（溢出 1 条 s0 可 purge）+ 1 条干净条目 safe。 */
  function pruneFile(): ExperienceFile {
    return file([orphan('o1', PRUNE_COOLDOWN_DAYS + 6), ...oldSuperseded(KEEP_SUPERSEDED + 1), clean('safe')]);
  }

  const FULL_AUTH = { hardDelete: true, purgeSwitch: true };

  it('ids 全在重算候选集内：archive 写 pruneRule + 转 superseded，purge 从 entries 物理删', () => {
    const f = pruneFile();
    const r = planPrune(f, ['o1', 's0'], pctx(['pdf']), FULL_AUTH, NOW);
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error(`不该失败：${r.error}`);

    expect(r.items).toHaveLength(2);
    expect(r.items.every((item) => item.ok)).toBe(true);
    expect(r.items.find((item) => item.id === 'o1')?.action).toBe('archive');
    expect(r.items.find((item) => item.id === 's0')?.action).toBe('purge');

    const archived = findEntry(r.file, 'o1');
    expect(archived.status).toBe('superseded');
    expect(archived.pruneRule).toBe('orphan-skill');
    // archive 不物删，purge 才物删
    expect(idsOf(r.file)).toContain('o1');
    expect(idsOf(r.file)).not.toContain('s0');
    expect(r.file.entries).toHaveLength(f.entries.length - 1);
  });

  it('ids 含不在候选集内的 id → 该条 ok:false（提示重跑/候选），其余照做', () => {
    const f = pruneFile();
    const r = planPrune(f, ['o1', 'safe'], pctx(['pdf']), { hardDelete: false, purgeSwitch: false }, NOW);
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error(`不该失败：${r.error}`);

    const rejected = r.items.find((item) => item.id === 'safe');
    expect(rejected).toBeDefined();
    expect(rejected!.ok).toBe(false);
    expect(rejected!.detail).toMatch(/候选|重跑/);
    expect(findEntry(r.file, 'safe').status).toBe('active');
    expect(findEntry(r.file, 'o1').status).toBe('superseded');
  });

  it('hardDelete=true 且 allowExperiencePurge=false → 整单拒（不逐条降级）', () => {
    const f = pruneFile();
    const r = planPrune(f, ['o1'], pctx(['pdf']), { hardDelete: true, purgeSwitch: false }, NOW);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('硬删前置没拦住整单');

    expect(r.error).toContain('allowExperiencePurge');
    expect(r.error).toContain('归档');
  });

  it('hardDelete=false（无论 purgeSwitch）→ 所有动作降为 archive，不物删', () => {
    const f = pruneFile();
    for (const purgeSwitch of [true, false]) {
      const r = planPrune(f, ['s0'], pctx(['pdf']), { hardDelete: false, purgeSwitch }, NOW);
      expect(r.ok).toBe(true);
      if (!r.ok) throw new Error(`不该失败：${r.error}`);

      expect(r.items[0]!.action).toBe('archive');
      expect(idsOf(r.file)).toContain('s0');
      const kept = findEntry(r.file, 's0');
      expect(kept.status).toBe('superseded');
      expect(kept.pruneRule).toBe('superseded-overflow');
    }
  });

  it('空 ids → 拒', () => {
    const r = planPrune(pruneFile(), [], pctx(['pdf']), { hardDelete: false, purgeSwitch: false }, NOW);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('空 ids 居然回了 ok:true');
    expect(r.error.length).toBeGreaterThan(0);
  });

  it('不修改入参 f', () => {
    const f = pruneFile();
    const before = snapshot(f);
    planPrune(f, ['o1', 's0'], pctx(['pdf']), FULL_AUTH, NOW);
    planPrune(f, ['o1', 'safe'], pctx(['pdf']), { hardDelete: false, purgeSwitch: true }, NOW);
    planPrune(f, ['s0'], pctx(['pdf']), { hardDelete: true, purgeSwitch: false }, NOW);
    expect(snapshot(f)).toBe(before);
  });
});

describe('planPromote 进化计划（P1–P10）', () => {
  const P1_TEXT = '安装 pdf 技能前先打开本机导入并确认来源许可';
  const P2_TEXT = '安装 docx 技能前先确认目标目录存在且可写';
  const CHILD_TEXT = '安装 pdf 技能前先打开本机导入并确认来源许可，再看目标目录是否可写';

  /** 两条 gen=1 的 active parent（正文与 CHILD_TEXT 有足够重叠）。 */
  function parentPair(over1: Partial<ExperienceEntry> = {}, over2: Partial<ExperienceEntry> = {}): ExperienceEntry[] {
    return [
      entry({ id: 'p1', text: P1_TEXT, generation: 1, createdAt: daysAgo(30), updatedAt: daysAgo(30), ...over1 }),
      entry({ id: 'p2', text: P2_TEXT, generation: 1, createdAt: daysAgo(30), updatedAt: daysAgo(30), ...over2 }),
    ];
  }

  it('happy：两条 active parent → generation=max+1、parents 去重排序、lastConfirmedAt=now、旧条一条不动', () => {
    const f = file(parentPair());
    const before = snapshot(f);

    const r = planPromote(f, { parents: ['p2', 'p1', 'p2'], text: CHILD_TEXT }, NOW);
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error(`不该失败：${r.error}`);

    expect(r.entry.id).not.toBe('');
    expect(r.entry.status).toBe('active');
    expect(r.entry).toMatchObject({ generation: 2, parents: ['p1', 'p2'], lastConfirmedAt: NOW });
    expect(r.file.entries).toHaveLength(3);
    // 旧条目一条都不动（不归档、不退休、不改正文）
    expect(findEntry(r.file, 'p1')).toMatchObject({ status: 'active', text: P1_TEXT, generation: 1 });
    expect(findEntry(r.file, 'p2')).toMatchObject({ status: 'active', text: P2_TEXT, generation: 1 });
    expect(snapshot(f)).toBe(before);
  });

  it(`P1 parents 为空 → 拒（必须 1..${MAX_PROMOTE_PARENTS} 个）`, () => {
    const r = planPromote(file(parentPair()), { parents: [], text: CHILD_TEXT }, NOW);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('空 parents 居然通过了');
    expect(r.error).toContain('parents');
  });

  it(`P1 parents 超过 ${MAX_PROMOTE_PARENTS} 个 → 拒（给 6 个真实 parent，排除「不存在」这条误判路径）`, () => {
    const many = Array.from({ length: MAX_PROMOTE_PARENTS + 1 }, (_v, i) =>
      entry({
        id: `m${i}`,
        text: `${P1_TEXT}（第 ${i} 版）`,
        generation: 1,
        createdAt: daysAgo(30),
        updatedAt: daysAgo(30),
      }),
    );
    const r = planPromote(file(many), { parents: many.map((item) => item.id), text: CHILD_TEXT }, NOW);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('超量 parents 居然通过了');
    expect(r.error).toContain('parents');
  });

  it('P2 parents 含已退休 / 不存在的 id → 拒并列出 id', () => {
    const f = file([
      ...parentPair(),
      entry({
        id: 'retired',
        text: '已退休的这条正文足够长',
        status: 'superseded',
        generation: 1,
        createdAt: daysAgo(30),
        updatedAt: daysAgo(30),
      }),
    ]);

    const retired = planPromote(f, { parents: ['p1', 'retired'], text: CHILD_TEXT }, NOW);
    expect(retired.ok).toBe(false);
    if (retired.ok) throw new Error('退休条目当 parent 居然通过了');
    expect(retired.error).toContain('retired');

    const ghost = planPromote(f, { parents: ['p1', 'ghost-parent'], text: CHILD_TEXT }, NOW);
    expect(ghost.ok).toBe(false);
    if (ghost.ok) throw new Error('不存在的条目当 parent 居然通过了');
    expect(ghost.error).toContain('ghost-parent');
  });

  it('P3 parents 互为祖先 → 拒', () => {
    const f = file([
      entry({ id: 'gp', text: P1_TEXT, generation: 0, createdAt: daysAgo(60), updatedAt: daysAgo(60) }),
      entry({ id: 'mid', text: P2_TEXT, generation: 1, parents: ['gp'], createdAt: daysAgo(30), updatedAt: daysAgo(30) }),
    ]);
    const r = planPromote(f, { parents: ['gp', 'mid'], text: CHILD_TEXT }, NOW);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('互为祖先的 parents 居然通过了');
    expect(r.error).toContain('祖先');
  });

  it('P4 expectGeneration 与 max(parents.generation)+1 不符 → 拒', () => {
    const r = planPromote(file(parentPair()), { parents: ['p1', 'p2'], text: CHILD_TEXT, expectGeneration: 1 }, NOW);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('乐观锁没拦住');
    expect(r.error).toMatch(/expectGeneration|代次/);
  });

  it(`P5 代次到顶（parent generation=${MAX_GENERATION}）→ 拒且提示 organize`, () => {
    const f = file(parentPair({ generation: MAX_GENERATION }, { generation: MAX_GENERATION }));
    const r = planPromote(f, { parents: ['p1', 'p2'], text: CHILD_TEXT }, NOW);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('代次到顶还能再升');
    expect(r.error).toContain('organize');
  });

  it(`P6 锚点重叠 < ${PROMOTE_MIN_OVERLAP} → 拒，回执给出实测值或阈值`, () => {
    const r = planPromote(
      file(parentPair()),
      { parents: ['p1', 'p2'], text: '完全无关的一句话，讲的是卸载录屏工具的注意事项' },
      NOW,
    );
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('毫无重叠的正文居然通过了');
    expect(r.error).toMatch(/0\.25|\d+\.\d+/);
  });

  it('P6 边界：parents 归一化总码点 < 16 → 跳过重叠检查，不因短文本拒', () => {
    const f = file([
      entry({ id: 'short1', text: 'ab', generation: 1, createdAt: daysAgo(30), updatedAt: daysAgo(30) }),
      entry({ id: 'short2', text: 'cd', generation: 1, createdAt: daysAgo(30), updatedAt: daysAgo(30) }),
    ]);
    const r = planPromote(f, { parents: ['short1', 'short2'], text: '完全无关的另一句话在这里' }, NOW);
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error(`不该失败：${r.error}`);
    expect(r.entry.generation).toBe(2);
  });

  it('P7 文本为空 / 超 500 字 → 拒', () => {
    const f = file(parentPair());

    const empty = planPromote(f, { parents: ['p1'], text: '   ' }, NOW);
    expect(empty.ok).toBe(false);
    if (empty.ok) throw new Error('空正文居然通过了');
    expect(empty.error).toMatch(/text|正文/);

    const tooLong = planPromote(f, { parents: ['p1'], text: `${CHILD_TEXT}${'x'.repeat(MAX_EXPERIENCE_TEXT)}` }, NOW);
    expect(tooLong.ok).toBe(false);
    if (tooLong.ok) throw new Error('超 500 字居然通过了');
    expect(tooLong.error).toContain('500');
  });

  it('P8 撞已有 active 的去重键 → 拒并引导 organize', () => {
    const f = file([
      ...parentPair(),
      entry({ id: 'dupe', text: CHILD_TEXT, generation: 1, createdAt: daysAgo(5), updatedAt: daysAgo(5) }),
    ]);
    const r = planPromote(f, { parents: ['p1', 'p2'], text: `  ${CHILD_TEXT}  ` }, NOW);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('撞去重键居然写进去了');
    expect(r.error).toContain('organize');
  });

  it(`P9 active 满 ${MAX_EXPERIENCE} → 拒`, () => {
    const f = file([...active(MAX_EXPERIENCE - 2, 'a'), ...parentPair()]);
    const r = planPromote(f, { parents: ['p1', 'p2'], text: CHILD_TEXT }, NOW);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('active 满 100 还能再写');
    expect(r.error).toContain(String(MAX_EXPERIENCE));
  });

  it('P10 同 parents 集合 24h 内已有先例 → 拒', () => {
    const f = file([
      ...parentPair(),
      entry({
        id: 'prev',
        text: CHILD_TEXT,
        generation: 2,
        parents: ['p1', 'p2'],
        createdAt: daysAgo(0.5),
        updatedAt: daysAgo(0.5),
      }),
    ]);
    const r = planPromote(f, { parents: ['p1', 'p2'], text: `${CHILD_TEXT}，并补一句来源校验` }, NOW);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('24h 内同 parents 集合还能重复蒸馏');
    expect(r.error).toMatch(/24/);
  });

  it('所有失败分支都不写盘：ok:false 且入参 f 一个字节不变', () => {
    const f = file(parentPair());
    const before = snapshot(f);
    planPromote(f, { parents: [], text: CHILD_TEXT }, NOW);
    planPromote(f, { parents: ['p1', 'ghost-parent'], text: CHILD_TEXT }, NOW);
    planPromote(f, { parents: ['p1'], text: '   ' }, NOW);
    planPromote(f, { parents: ['p1', 'p2'], text: '完全无关的一句话，讲的是卸载录屏工具的注意事项' }, NOW);
    planPromote(f, { parents: ['p1', 'p2'], text: CHILD_TEXT, expectGeneration: 1 }, NOW);
    expect(snapshot(f)).toBe(before);
  });
});

describe('anchorOverlap 锚点重叠（分母是 child 的 bigram 数）', () => {
  it('完全相同 → 1', () => {
    expect(anchorOverlap('abcde', ['abcde'])).toBe(1);
  });

  it('无交集 → 0', () => {
    expect(anchorOverlap('abcd', ['wxyz'])).toBe(0);
  });

  it('部分交集 → 近似 0.5（child 4 个 bigram 命中 2 个）', () => {
    expect(anchorOverlap('abcde', ['abcx'])).toBeCloseTo(0.5, 10);
  });

  it('child 为空 → 0', () => {
    expect(anchorOverlap('', ['abc'])).toBe(0);
    expect(anchorOverlap('   ', ['abc'])).toBe(0);
  });
});

describe('v0.6.0 兼容性：version 仍为 1，新字段纯增量', () => {
  it('v1 老文件（无新字段）读入后 generation 按 0 读，且不把条目读胖', () => {
    const raw = JSON.stringify({
      version: 1,
      entries: [
        { id: 'old', kind: 'tip', text: '老文件里的一条经验正文', createdAt: NOW, updatedAt: NOW, status: 'active' },
      ],
    });
    const parsed = parseExperience(raw);
    expect(parsed.entries[0]!.generation ?? 0).toBe(0);
    // 「缺省 0」是读点位的语义，不是 parse 物化出来的字段（既有「原样往返」用例靠这条保持一致）
    expect(parsed.entries[0]).not.toHaveProperty('generation');
  });

  it('新字段经 serialize → parse 原样往返（谱系不能落盘即丢）', () => {
    const f = file([
      entry({
        id: 'g2',
        text: '第二代的一条经验正文',
        generation: 2,
        parents: ['p2', 'p1'],
        lastConfirmedAt: NOW,
        pruneRule: 'stale-unreferenced',
      }),
    ]);
    const parsed = parseExperience(serializeExperience(f));
    expect(parsed.entries[0]).toMatchObject({
      generation: 2,
      parents: ['p2', 'p1'],
      lastConfirmedAt: NOW,
      pruneRule: 'stale-unreferenced',
    });
  });
});
