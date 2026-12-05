/**
 * 经验治理：条目模型 + 纯函数计划 + dataDir 落盘。
 *
 * v0.5.0 契约（contract-approval 准奏，2026-12-04）：
 * - 一个文件 `dataDir/skillinstall-experience.json`（§4.4 前缀约定）。零新事件、零新面板 method。
 * - 有界性两处（契约必改2）：active 上限 `MAX_EXPERIENCE`；superseded 上限 `MAX_SUPERSEDED`，
 *   超限按 updatedAt 旧→新淘汰；坏文件副本最多 `MAX_CORRUPT_COPIES` 份，文件名带 skillinstall- 前缀。
 * - 正文不进 system：`envPromptVars` 只出计数（契约必改3）。
 * - 读写同闸 `worlds.skillinstall.allowExperience`（契约 D / 必改5），闸在 world.ts，不在本模块。
 * - IO 复用既有 `InstallDeps` 接缝（readFile / writeFile / rename / rm / exists / readdir），
 *   原子写走 install.ts 同款 tmp + rename + EXDEV 兜底，不扩 InstallDeps 之外的新接口。
 *
 * 纯函数（planAdd / planOrganize / parseExperience / experienceKey / serializeExperience）
 * 一律不碰盘、不修改入参；IO（loadExperience / saveExperience / experiencePath）才用 deps 接缝。
 */
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import type { InstallDeps } from './types.ts';

/** 经验条目的四种形态。 */
export type ExperienceKind = 'source' | 'audit' | 'failure' | 'tip';

/**
 * 一条经验。superseded 条目不物理删（保留溯源），只受 `MAX_SUPERSEDED` 淘汰约束。
 * `createdAt` 在 merge 后保留原值；`supersededBy` 指向幸存条目 id；`mergedFrom` 只在幸存条目上有。
 *
 * v0.6.0 增量（合同裁决：schema 保持 version:1，新增字段全是可选、纯增量）：
 * 读写口径与 `skill` / `supersededBy` / `mergedFrom` 同款——**JSON 里有才写，没有就不塞**。
 * 所以「generation 缺省 0」由读点位的 `?? 0` 承担，不在 parse 里物化默认值：
 * 既有 `serialize → parse 原样往返` 那条 toEqual 用例钉住了「无字段的条目读回来不变胖」。
 */
export interface ExperienceEntry {
  id: string;
  kind: ExperienceKind;
  text: string;
  /** 可选：关联的 skill 名，原样存，不做存在性校验。 */
  skill?: string;
  createdAt: string;
  updatedAt: string;
  status: 'active' | 'superseded';
  supersededBy?: string;
  mergedFrom?: string[];
  /** v0.6.0 增量：代次，缺省按 0 读；promote 写入时显式写。 */
  generation?: number;
  /** v0.6.0 增量：promote 谱系（语义 ≠ mergedFrom），写入时排序去重。 */
  parents?: string[];
  /** v0.6.0 增量：最近一次被写路径引用的时刻（只由写路径产生，不做命中打点）。 */
  lastConfirmedAt?: string;
  /** v0.6.0 增量：归档原因码，取值见 `PRUNE_RULES`。 */
  pruneRule?: string;
}

export interface ExperienceFile {
  version: 1;
  entries: ExperienceEntry[];
}

/** 落盘文件名（§4.4：以 World id 开头）。 */
export const EXPERIENCE_FILE = 'skillinstall-experience.json';
/** active 条目上限，超限拒写并给 organize 引导。 */
export const MAX_EXPERIENCE = 100;
/** superseded 保留上限（契约必改2），超限按 updatedAt 淘汰最旧，active 不动。 */
export const MAX_SUPERSEDED = 100;
/** 单条正文上限（字符）。 */
export const MAX_EXPERIENCE_TEXT = 500;
/** 坏文件副本上限（契约必改2）。 */
export const MAX_CORRUPT_COPIES = 5;

const KINDS: readonly ExperienceKind[] = ['source', 'audit', 'failure', 'tip'];
const STATUSES: ReadonlyArray<ExperienceEntry['status']> = ['active', 'superseded'];

/** 空表结构（所有容错分支的落点）。 */
function emptyExperience(): ExperienceFile {
  return { version: 1, entries: [] };
}

/** 去重键：规范化（trim、小写、连续空白压成单空格）后 sha256 前 12 hex，命中 /^[0-9a-f]{12}$/。 */
export function experienceKey(text: string): string {
  const normalized = text.trim().toLowerCase().replace(/\s+/g, ' ');
  return createHash('sha256').update(normalized, 'utf8').digest('hex').slice(0, 12);
}

/** 判断一个字符串是否落在四种形态里。 */
function isKind(value: unknown): value is ExperienceKind {
  return typeof value === 'string' && (KINDS as readonly string[]).includes(value);
}

/** 判断一个字符串是否落在两种状态里。 */
function isStatus(value: unknown): value is ExperienceEntry['status'] {
  return typeof value === 'string' && (STATUSES as readonly string[]).includes(value);
}

/**
 * 逐条校验一个条目：必填字段（id/kind/text/status）任一不合就丢弃（回 null）；
 * 可选字段（skill/supersededBy/mergedFrom）形状对才保留，否则整体丢掉该字段。
 */
function normalizeEntry(value: unknown): ExperienceEntry | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const node = value as Record<string, unknown>;
  if (typeof node.id !== 'string' || !node.id) return null;
  if (!isKind(node.kind)) return null;
  if (typeof node.text !== 'string' || !node.text) return null;
  if (!isStatus(node.status)) return null;

  const entry: ExperienceEntry = {
    id: node.id,
    kind: node.kind,
    text: node.text,
    createdAt: typeof node.createdAt === 'string' ? node.createdAt : '',
    updatedAt: typeof node.updatedAt === 'string' ? node.updatedAt : '',
    status: node.status,
  };
  if (typeof node.skill === 'string' && node.skill) entry.skill = node.skill;
  if (typeof node.supersededBy === 'string' && node.supersededBy) entry.supersededBy = node.supersededBy;
  if (
    Array.isArray(node.mergedFrom) &&
    node.mergedFrom.length > 0 &&
    node.mergedFrom.every((item): item is string => typeof item === 'string')
  ) {
    entry.mergedFrom = [...node.mergedFrom];
  }
  // v0.6.0 纯增量字段：形状对才留（不物化缺省值；「generation 缺省按 0 读」由读点位 ?? 0 承担）。
  // pinned 已按主理人裁决删除，文件里写了也不读——没有写路径的死字段不留。
  if (typeof node.generation === 'number' && Number.isFinite(node.generation)) entry.generation = node.generation;
  if (
    Array.isArray(node.parents) &&
    node.parents.length > 0 &&
    node.parents.every((item): item is string => typeof item === 'string')
  ) {
    entry.parents = [...node.parents];
  }
  if (typeof node.lastConfirmedAt === 'string' && node.lastConfirmedAt) entry.lastConfirmedAt = node.lastConfirmedAt;
  if (typeof node.pruneRule === 'string' && (PRUNE_RULES as readonly string[]).includes(node.pruneRule)) {
    entry.pruneRule = node.pruneRule as PruneRule;
  }
  return entry;
}

/** 容错解析：坏 JSON / 顶层形状不对 → 空文件结构；条目级坏字段逐条丢弃，留其余。不抛。 */
export function parseExperience(raw: string): ExperienceFile {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return emptyExperience();
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return emptyExperience();
  const obj = parsed as { version?: unknown; entries?: unknown };
  if (obj.version !== 1 || !Array.isArray(obj.entries)) return emptyExperience();

  const entries: ExperienceEntry[] = [];
  for (const value of obj.entries) {
    const entry = normalizeEntry(value);
    if (entry) entries.push(entry);
  }
  return { version: 1, entries };
}

/** 生成一个不与现有条目相撞的新 id；同毫秒连发也互异（时间戳数字 + 现有条数 + 随机段）。 */
function nextEntryId(existing: readonly ExperienceEntry[], nowIso: string): string {
  const stamp = nowIso.replace(/[^0-9]/g, '') || '0';
  const taken = new Set(existing.map((entry) => entry.id));
  for (let attempt = 0; attempt < 64; attempt += 1) {
    const rand = Math.random().toString(36).slice(2, 8);
    const id = `exp-${stamp}-${existing.length}-${rand}`;
    if (!taken.has(id)) return id;
  }
  // 兜底：随机段理论上不会连续撞 64 次，撞了就用高精度时间再补一段。
  return `exp-${stamp}-${existing.length}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * 追加计划（纯函数，不碰盘）：去重、上限、超长都在这里拒。入参 f 不被修改。
 * superseded 封顶在成功后按 updatedAt 旧→新淘汰（契约必改2）。
 */
export function planAdd(
  f: ExperienceFile,
  input: { text: string; kind: ExperienceKind; skill?: string },
  nowIso: string,
): { ok: true; file: ExperienceFile; entry: ExperienceEntry } | { ok: false; error: string } {
  const text = typeof input.text === 'string' ? input.text.trim() : '';
  if (!text) return { ok: false, error: '经验正文不能为空。' };
  if (text.length > MAX_EXPERIENCE_TEXT) {
    return { ok: false, error: `经验正文超 500 字（当前 ${text.length} 字），请精简后再记。` };
  }
  if (!isKind(input.kind)) {
    return { ok: false, error: `kind 非法：只能是 ${KINDS.join(' / ')} 之一。` };
  }

  const activeEntries = f.entries.filter((entry) => entry.status === 'active');
  if (activeEntries.length >= MAX_EXPERIENCE) {
    return {
      ok: false,
      error: `已有 ${MAX_EXPERIENCE} 条经验，达到上限。先用 skillinstall_experience_list 翻看，再用 skillinstall_experience_organize 合并或退休旧条目，之后才能继续记。`,
    };
  }

  const key = experienceKey(text);
  const clash = activeEntries.find((entry) => experienceKey(entry.text) === key);
  if (clash) {
    return {
      ok: false,
      error: `这条经验和已有条目「${clash.id}」重复（忽略大小写与空白差异）。要改措辞请用 skillinstall_experience_organize 合并，而不是再记一条。`,
    };
  }

  const entry: ExperienceEntry = {
    id: nextEntryId(f.entries, nowIso),
    kind: input.kind,
    text,
    createdAt: nowIso,
    updatedAt: nowIso,
    status: 'active',
  };
  if (typeof input.skill === 'string' && input.skill.trim()) entry.skill = input.skill.trim();

  return { ok: true, file: capSuperseded([...f.entries, entry]), entry };
}

export interface ExperienceMergeSpec {
  /** 待合并的条目 id，至少 2 个。 */
  ids: string[];
  /** 合并后的新正文，≤ MAX_EXPERIENCE_TEXT。 */
  text: string;
  /** 幸存条目 id；缺省取 ids[0]。必须属于 ids。 */
  keepId?: string;
}

export interface ExperienceRetireSpec {
  id: string;
  /** 退休原因，进该条 items 的 detail。 */
  reason?: string;
}

export interface ExperienceOrganizeItem {
  op: 'merge' | 'retire';
  id: string;
  ok: boolean;
  detail: string;
}

/** superseded 封顶：超过 `MAX_SUPERSEDED` 时按 updatedAt 旧→新淘汰最旧的几条，active 一律不动。 */
function capSuperseded(entries: ExperienceEntry[]): ExperienceFile {
  const superseded = entries.filter((entry) => entry.status === 'superseded');
  if (superseded.length <= MAX_SUPERSEDED) return { version: 1, entries };

  const overflow = superseded.length - MAX_SUPERSEDED;
  const dropped = new Set(
    [...superseded]
      .sort((a, b) => Date.parse(a.updatedAt) - Date.parse(b.updatedAt))
      .slice(0, overflow)
      .map((entry) => entry.id),
  );
  return { version: 1, entries: entries.filter((entry) => !dropped.has(entry.id)) };
}

/** 深拷贝一份条目，供整理在其上就地改写；入参 f 的条目对象不被触碰。 */
function cloneEntries(f: ExperienceFile): ExperienceEntry[] {
  return f.entries.map((entry) => ({
    ...entry,
    ...(entry.mergedFrom ? { mergedFrom: [...entry.mergedFrom] } : {}),
  }));
}

/**
 * 整理计划（纯函数，不碰盘）：逐条回结果、单条失败不中断（bulk.ts 先例）；
 * 全批失败 → ok:false。入参 f 不被修改。
 */
export function planOrganize(
  f: ExperienceFile,
  merges: ExperienceMergeSpec[],
  retires: ExperienceRetireSpec[],
  nowIso: string,
): { ok: true; file: ExperienceFile; items: ExperienceOrganizeItem[] } | { ok: false; error: string } {
  const mergeList = Array.isArray(merges) ? merges : [];
  const retireList = Array.isArray(retires) ? retires : [];
  const items: ExperienceOrganizeItem[] = [];
  const working = cloneEntries(f);
  const byId = new Map(working.map((entry) => [entry.id, entry]));

  for (const spec of mergeList) {
    const ids = Array.isArray(spec?.ids) ? spec.ids.filter((id): id is string => typeof id === 'string') : [];
    const keepId = typeof spec?.keepId === 'string' && spec.keepId ? spec.keepId : ids[0] ?? '';
    const id = keepId || ids[0] || '';

    if (!Array.isArray(spec?.ids) || ids.length < 2) {
      items.push({ op: 'merge', id, ok: false, detail: '合并至少要 2 个真实条目 id。' });
      continue;
    }
    const missing = ids.filter((one) => !byId.has(one));
    if (missing.length > 0) {
      items.push({ op: 'merge', id, ok: false, detail: `找不到条目：${missing.join(', ')}` });
      continue;
    }
    if (!ids.includes(keepId)) {
      items.push({ op: 'merge', id, ok: false, detail: `幸存条目 ${keepId} 不在要合并的 ids 里。` });
      continue;
    }
    const text = typeof spec?.text === 'string' ? spec.text.trim() : '';
    if (!text) {
      items.push({ op: 'merge', id, ok: false, detail: '合并后的新正文不能为空。' });
      continue;
    }
    if (text.length > MAX_EXPERIENCE_TEXT) {
      items.push({ op: 'merge', id, ok: false, detail: `合并后的新正文超 500 字（当前 ${text.length} 字）。` });
      continue;
    }

    const survivor = byId.get(keepId) as ExperienceEntry;
    const absorbed = ids.filter((one) => one !== keepId);
    survivor.text = text;
    survivor.updatedAt = nowIso;
    const merged = new Set<string>(survivor.mergedFrom ?? []);
    for (const one of absorbed) merged.add(one);
    survivor.mergedFrom = [...merged];
    for (const one of absorbed) {
      const gone = byId.get(one) as ExperienceEntry;
      gone.status = 'superseded';
      gone.supersededBy = keepId;
      gone.updatedAt = nowIso;
    }
    items.push({ op: 'merge', id: keepId, ok: true, detail: `合并 ${absorbed.length + 1} 条 → 幸存 ${keepId}` });
  }

  for (const spec of retireList) {
    const id = typeof spec?.id === 'string' ? spec.id : '';
    if (!id || !byId.has(id)) {
      items.push({ op: 'retire', id, ok: false, detail: `找不到条目：${id || '(空 id)'}` });
      continue;
    }
    const entry = byId.get(id) as ExperienceEntry;
    const reason = typeof spec?.reason === 'string' && spec.reason.trim() ? spec.reason.trim() : '';
    entry.status = 'superseded';
    entry.updatedAt = nowIso;
    items.push({ op: 'retire', id, ok: true, detail: reason ? `已退休：${reason}` : '已退休' });
  }

  const succeeded = items.filter((item) => item.ok).length;
  if (items.length === 0) {
    return { ok: false, error: '没给任何整理指令：merges 或 retires 至少提供一个。' };
  }
  if (succeeded === 0) {
    const firstFail = items.find((item) => !item.ok);
    const detail = firstFail ? firstFail.detail : '未说明原因';
    return { ok: false, error: `整理没有一条成功执行：${detail}` };
  }

  return { ok: true, file: capSuperseded(working), items };
}

/** 序列化：round-trip 必须能被 parseExperience 原样读回。 */
export function serializeExperience(f: ExperienceFile): string {
  return `${JSON.stringify(f, null, 2)}\n`;
}

/** dataDir 下的主文件路径。 */
export function experiencePath(dataDir: string): string {
  return join(dataDir, EXPERIENCE_FILE);
}

/**
 * 判断「读回来的内容算不算坏文件」：解析后条目为空 + 原文非空 + 不是合法空表结构，才算坏。
 * 合法空表（`{"version":1,"entries":[]}`）与真正的空文件不算坏——它们不该触发副本。
 */
function detectCorrupt(raw: string, parsed: ExperienceFile): boolean {
  if (parsed.entries.length > 0) return false;
  const trimmed = raw.trim();
  if (trimmed === '') return false;
  let top: unknown;
  try {
    top = JSON.parse(raw);
  } catch {
    return true;
  }
  if (top && typeof top === 'object' && !Array.isArray(top)) {
    const shape = top as { version?: unknown; entries?: unknown };
    if (shape.version === 1 && Array.isArray(shape.entries)) return false;
  }
  return true;
}

/** corrupt 副本名：`skillinstall-experience.corrupt-<n>.json`。 */
function corruptName(n: number): string {
  return `${EXPERIENCE_FILE.replace(/\.json$/, '')}.corrupt-${n}.json`;
}

const CORRUPT_RE = /^skillinstall-experience\.corrupt-(\d+)\.json$/;

/**
 * 落一份坏文件副本：先按编号找现有副本，若已达 MAX_CORRUPT_COPIES 份就删编号最小（最旧）的一份，
 * 再把新副本写成当前最大编号 + 1。清理尽力而为，删失败不阻断。
 */
async function dropCorruptCopy(deps: InstallDeps, dataDir: string, raw: string): Promise<void> {
  let names: string[] = [];
  try {
    names = await deps.readdir(dataDir);
  } catch {
    names = [];
  }
  const copies: Array<{ name: string; num: number }> = [];
  for (const name of names) {
    const match = CORRUPT_RE.exec(name);
    if (match) copies.push({ name, num: Number(match[1]) });
  }
  copies.sort((a, b) => a.num - b.num);
  while (copies.length >= MAX_CORRUPT_COPIES) {
    const victim = copies.shift() as { name: string; num: number };
    try {
      await deps.rm(join(dataDir, victim.name));
    } catch {
      // 删不掉也不阻断
    }
  }
  const nextNum = copies.length > 0 ? Math.max(...copies.map((c) => c.num)) + 1 : 1;
  try {
    await deps.writeFile(join(dataDir, corruptName(nextNum)), raw);
  } catch {
    // 副本落不下不影响"回空表"这个主行为
  }
}

/**
 * 读盘（IO）：文件不存在 → 空结构、不留副本；JSON 坏 → 空结构 + 落
 * `skillinstall-experience.corrupt-<n>.json` 副本，超过 MAX_CORRUPT_COPIES 份时删最旧的一份。
 */
export async function loadExperience(
  deps: InstallDeps,
  dataDir: string,
  _nowIso: string,
): Promise<ExperienceFile> {
  let raw: string;
  try {
    raw = await deps.readFile(experiencePath(dataDir));
  } catch {
    return emptyExperience();
  }
  const parsed = parseExperience(raw);
  if (detectCorrupt(raw, parsed)) {
    await dropCorruptCopy(deps, dataDir, raw);
    return emptyExperience();
  }
  return parsed;
}

function isExdev(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: string }).code === 'EXDEV';
}

async function safeRm(deps: InstallDeps, path: string): Promise<void> {
  try {
    await deps.rm(path);
  } catch {
    // 清理失败不影响主流程
  }
}

/** 写盘（IO）：tmp + rename 原子写，EXDEV 兜底逐写（install.ts:155-165 同款接缝用法）。 */
export async function saveExperience(
  deps: InstallDeps,
  dataDir: string,
  f: ExperienceFile,
): Promise<void> {
  const path = experiencePath(dataDir);
  const tmp = `${path}.tmp`;
  const payload = serializeExperience(f);
  await deps.mkdir(dirname(path));
  await deps.writeFile(tmp, payload);
  try {
    await deps.rename(tmp, path);
  } catch (error) {
    if (!isExdev(error)) {
      await safeRm(deps, tmp);
      throw error;
    }
    // 跨卷 rename 会 EXDEV：直接写主文件，再清临时文件
    await deps.writeFile(path, payload);
    await safeRm(deps, tmp);
  }
}

// ————————————————————————————————————————————————————————————————————————————
// v0.6.0 自我净化 + 自我进化：常量与占位签名
//
// 本轮（红阶段）只钉契约形状，函数体一律 `not implemented`，转绿归实现方。
// 数据形状不变（仍 `version: 1`），新增字段全是可选增量，写入时显式写、读时 `?? 0` / `?? []`。
// 全部是纯函数：不碰盘、不修改入参 f。
// ————————————————————————————————————————————————————————————————————————————

/** 7 条净化规则码表（顺序即 R1..R7，与方案 §4.1 表格一一对应）。 */
export const PRUNE_RULES = [
  'orphan-skill',
  'stale-unreferenced',
  'merged-into',
  'child-superseded-parent',
  'duplicate-key',
  'superseded-overflow',
  'empty-text',
] as const;

export type PruneRule = (typeof PRUNE_RULES)[number];

/** 代次上限：parent 代次到顶后不能再 promote（P5），引导改措辞走 organize。 */
export const MAX_GENERATION = 2;
/** promote 的 parents 个数上限（P1）。 */
export const MAX_PROMOTE_PARENTS = 5;
/** 锚点重叠下限（P6）：bigram 交集 / |child|。 */
export const PROMOTE_MIN_OVERLAP = 0.25;
/** 同 parents 集合的先例冷却窗口（P10）。 */
export const PROMOTE_COOLDOWN_HOURS = 24;
/** 净化防抖窗口：除 R5/R6 外，age 不足的天数不下判（R1/R4）。 */
export const PRUNE_COOLDOWN_DAYS = 14;
/** 无引用陈旧的判定天数（R2）。 */
export const PRUNE_STALE_DAYS = 90;
/** superseded 的治理目标线（软线）；硬上界仍是 `MAX_SUPERSEDED`。 */
export const KEEP_SUPERSEDED = 60;
/** audit 单次回候选的默认条数。 */
export const PRUNE_LIMIT_DEFAULT = 20;
/** audit 单次回候选的硬上限。 */
export const PRUNE_LIMIT_MAX = 50;
/** 「有意义正文」的最小码点数（R7）：去空白与标点后去数。 */
export const MIN_MEANINGFUL_CODEPOINTS = 8;

export interface PruneContext {
  /** 当前纳管的 skill 名并集（只读）：R1 用它在不在来判断孤儿。 */
  knownSkills: ReadonlySet<string>;
  /** 只跑指定规则（白名单）；缺省跑全部 7 条。 */
  rules?: readonly PruneRule[];
  /** 本次回候选的上限，缺省 `PRUNE_LIMIT_DEFAULT`，硬顶 `PRUNE_LIMIT_MAX`。 */
  limit?: number;
}

export interface PruneCandidate {
  id: string;
  rule: PruneRule;
  action: 'archive' | 'purge';
  /** 判据原值，供模型自查为什么被判（例如 age 天数、撞到谁）。 */
  evidence: Record<string, string | number | boolean>;
  /** 给人看的一句话建议。 */
  hint: string;
  /** purge 被否决的原因；按裁决只有这一种（已删 pinned 豁免）。 */
  purgeBlockedBy?: 'inbound-reference';
}

export interface PruneAudit {
  scannedAt: string;
  candidates: PruneCandidate[];
  /** 没被判的条目数。 */
  healthy: number;
  /** 因 14 天防抖被压下的候选数。 */
  skipped: { cooling: number };
  /** superseded 超出 `KEEP_SUPERSEDED` 的条数。 */
  overflow: number;
}

/** 归一化正文：trim + 小写 + 去空白与标点（供 R7 与 anchorOverlap 共用）。 */
function normalizeAnchor(text: string): string {
  return text.toLowerCase().replace(/[\p{P}\p{S}\s]/gu, '');
}

/** age（天）= now − max(createdAt, updatedAt)；判据原值进 evidence（契约必改6）。 */
function ageDays(entry: ExperienceEntry, nowIso: string): number {
  const stamp = Math.max(Date.parse(entry.createdAt) || 0, Date.parse(entry.updatedAt) || 0);
  return (Date.parse(nowIso) - stamp) / 86_400_000;
}

/** 入边：被任何条目的 mergedFrom / parents / supersededBy 指向；R6 有入边只能 archive，永不 purge。 */
function inboundOf(f: ExperienceFile): Set<string> {
  const inbound = new Set<string>();
  for (const entry of f.entries) {
    for (const id of entry.mergedFrom ?? []) inbound.add(id);
    for (const id of entry.parents ?? []) inbound.add(id);
    if (entry.supersededBy) inbound.add(entry.supersededBy);
  }
  return inbound;
}

/** 只跑指定规则（白名单）；缺省全跑。 */
function ruleOn(ctx: PruneContext, rule: PruneRule): boolean {
  return !ctx.rules || ctx.rules.length === 0 || ctx.rules.includes(rule);
}

export function auditExperience(f: ExperienceFile, ctx: PruneContext, nowIso: string): PruneAudit {
  const active = f.entries.filter((entry) => entry.status === 'active');
  const superseded = f.entries.filter((entry) => entry.status === 'superseded');
  const inbound = inboundOf(f);
  const parentRefs = new Set<string>();
  for (const entry of f.entries) for (const id of entry.parents ?? []) parentRefs.add(id);

  const found: PruneCandidate[] = [];
  const claimed = new Set<string>();
  let cooling = 0;
  const add = (id: string, rule: PruneRule, action: 'archive' | 'purge', evidence: PruneCandidate['evidence'], hint: string, blocked = false): void => {
    if (claimed.has(id)) return;
    claimed.add(id);
    found.push({
      id,
      rule,
      action,
      evidence,
      hint,
      ...(blocked ? { purgeBlockedBy: 'inbound-reference' as const } : {}),
    });
  };
  const aged = (entry: ExperienceEntry, days: number): PruneCandidate['evidence'] => ({
    ageDays: Math.round(ageDays(entry, nowIso) * 100) / 100,
    basisDays: days,
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt,
  });

  // R1 orphan-skill：active + skill 非空且不在 knownSkills + age ≥ 14d
  if (ruleOn(ctx, 'orphan-skill')) {
    for (const entry of active) {
      if (!entry.skill || ctx.knownSkills.has(entry.skill)) continue;
      const age = ageDays(entry, nowIso);
      if (age < PRUNE_COOLDOWN_DAYS) {
        cooling += 1;
        continue;
      }
      add(entry.id, 'orphan-skill', 'archive', { ...aged(entry, PRUNE_COOLDOWN_DAYS), skill: entry.skill }, `skill「${entry.skill}」已不在纳管技能里，建议归档。`);
    }
  }
  // R2 stale-unreferenced：active + generation 0 + 无 mergedFrom + 无 parents 入边 + 无 lastConfirmedAt + age ≥ 90d
  if (ruleOn(ctx, 'stale-unreferenced')) {
    for (const entry of active) {
      if ((entry.generation ?? 0) !== 0 || entry.mergedFrom?.length || entry.lastConfirmedAt || parentRefs.has(entry.id)) continue;
      const age = ageDays(entry, nowIso);
      if (age < PRUNE_STALE_DAYS) continue;
      add(entry.id, 'stale-unreferenced', 'archive', aged(entry, PRUNE_STALE_DAYS), '长期无人引用且未确认，建议归档。');
    }
  }
  // R3 merged-into：active 且被另一 active 的 mergedFrom 指向
  if (ruleOn(ctx, 'merged-into')) {
    for (const entry of active) {
      const holder = active.find((other) => other.id !== entry.id && other.mergedFrom?.includes(entry.id));
      if (!holder) continue;
      add(entry.id, 'merged-into', 'archive', { holderId: holder.id, mergedFromOwner: holder.id, ...aged(entry, PRUNE_COOLDOWN_DAYS) }, `已被幸存条目「${holder.id}」合并，建议归档。`);
    }
  }
  // R4 child-superseded-parent：active + 被更高代次 active 的 parents 指向 + age ≥ 14d（永不 purge）
  if (ruleOn(ctx, 'child-superseded-parent')) {
    for (const entry of active) {
      const child = active.find(
        (other) => other.id !== entry.id && other.parents?.includes(entry.id) && (other.generation ?? 0) > (entry.generation ?? 0),
      );
      if (!child) continue;
      const age = ageDays(entry, nowIso);
      if (age < PRUNE_COOLDOWN_DAYS) {
        cooling += 1;
        continue;
      }
      add(entry.id, 'child-superseded-parent', 'archive', { ...aged(entry, PRUNE_COOLDOWN_DAYS), childId: child.id, childGeneration: child.generation ?? 0, parentGeneration: entry.generation ?? 0 }, `已升级为子条目「${child.id}」的谱系父项，建议归档（保留引用）。`, true);
    }
  }
  // R5 duplicate-key：active 且有另一 active 同键且 updatedAt 更新（无 age 门槛）
  if (ruleOn(ctx, 'duplicate-key')) {
    for (const entry of active) {
      const key = experienceKey(entry.text);
      const newer = active.find(
        (other) =>
          other.id !== entry.id &&
          experienceKey(other.text) === key &&
          (Date.parse(other.updatedAt) || 0) > (Date.parse(entry.updatedAt) || 0),
      );
      if (!newer) continue;
      add(entry.id, 'duplicate-key', 'archive', { ...aged(entry, PRUNE_COOLDOWN_DAYS), duplicateKey: key, newerId: newer.id, newerUpdatedAt: newer.updatedAt }, `与更新的「${newer.id}」重复，建议归档。`);
    }
  }
  // R6 superseded-overflow：总数超 KEEP_SUPERSEDED 时，按 updatedAt 旧→新取前（总数−60）条；有入边降 archive 不放宽名额
  let overflow = 0;
  if (ruleOn(ctx, 'superseded-overflow')) {
    overflow = Math.max(0, superseded.length - KEEP_SUPERSEDED);
    if (overflow > 0) {
      const oldest = [...superseded].sort((a, b) => (Date.parse(a.updatedAt) || 0) - (Date.parse(b.updatedAt) || 0));
      for (const entry of oldest.slice(0, overflow)) {
        const blocked = inbound.has(entry.id);
        add(
          entry.id,
          'superseded-overflow',
          blocked ? 'archive' : 'purge',
          { ...aged(entry, PRUNE_COOLDOWN_DAYS), keepSuperseded: KEEP_SUPERSEDED, overflow, hasInbound: blocked },
          blocked ? '退休条目被引用，保留溯源、只归档。' : '退休条目超出保留目标且无入边，可物理清理。',
          blocked,
        );
      }
    }
  }
  // R7 empty-text：去空白与标点后码点 < 8（无 age 门槛）
  if (ruleOn(ctx, 'empty-text')) {
    for (const entry of active) {
      const points = [...normalizeAnchor(entry.text)].length;
      if (points >= MIN_MEANINGFUL_CODEPOINTS) continue;
      add(entry.id, 'empty-text', 'archive', { ...aged(entry, PRUNE_COOLDOWN_DAYS), codepoints: points, minCodepoints: MIN_MEANINGFUL_CODEPOINTS }, '正文没有足够有意义内容，建议归档。');
    }
  }

  const limit = Math.min(Math.max(0, Math.trunc(ctx.limit ?? PRUNE_LIMIT_DEFAULT)), PRUNE_LIMIT_MAX);
  return {
    scannedAt: nowIso,
    candidates: found.slice(0, limit),
    healthy: f.entries.length - found.length,
    skipped: { cooling },
    overflow,
  };
}

export interface PruneItem {
  id: string;
  ok: boolean;
  action: 'archive' | 'purge' | 'skip';
  detail: string;
}

export function planPrune(
  f: ExperienceFile,
  ids: readonly string[],
  ctx: PruneContext,
  opts: { hardDelete: boolean; purgeSwitch: boolean },
  nowIso: string,
): { ok: true; file: ExperienceFile; items: PruneItem[] } | { ok: false; error: string } {
  // 权限级失败整单前置拒绝（契约必改4）：不逐条降级，避免模型把权限拒绝当数据问题反复重试。
  if (opts.hardDelete && !opts.purgeSwitch) {
    return {
      ok: false,
      error: '物理删除未开启（worlds.skillinstall.allowExperiencePurge = false）。请让用户在设置里打开后再试；现在可以先不带 hardDelete 提交 apply，只做归档。',
    };
  }
  if (!Array.isArray(ids) || ids.length === 0) return { ok: false, error: 'ids 必填：至少给一个候选条目 id（先跑 mode=audit / plan 取候选）。' };

  // 服务端重算候选集：不接受模型指定的动作，ids 必须逐条落在当前候选集内。
  const candidates = new Map(auditExperience(f, { ...ctx, limit: PRUNE_LIMIT_MAX }, nowIso).candidates.map((c) => [c.id, c]));
  const entries = cloneEntries(f);
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const items: PruneItem[] = [];

  for (const id of ids) {
    const candidate = candidates.get(id);
    if (!candidate || !byId.has(id)) {
      items.push({ id, ok: false, action: 'skip', detail: `该 id 不在服务端重算的候选集内，请重跑 mode=plan 后再提交。` });
      continue;
    }
    // 有入边 / 非物理删 / 未开物理删闸 → 一律降为 archive（不物删）。
    const canPurge = candidate.action === 'purge' && !candidate.purgeBlockedBy && opts.hardDelete && opts.purgeSwitch;
    if (canPurge) {
      const index = entries.findIndex((entry) => entry.id === id);
      if (index >= 0) entries.splice(index, 1);
      byId.delete(id);
      items.push({ id, ok: true, action: 'purge', detail: `${candidate.rule}：物理清理（已开启 allowExperiencePurge）。` });
      continue;
    }
    const entry = byId.get(id) as ExperienceEntry;
    entry.status = 'superseded';
    entry.pruneRule = candidate.rule;
    entry.updatedAt = nowIso;
    items.push({
      id,
      ok: true,
      action: 'archive',
      detail: `${candidate.rule}：转为退休并记 pruneRule（保留溯源，不物理删）。${candidate.purgeBlockedBy ? '有入边引用，永不 purge。' : ''}`,
    });
  }

  return { ok: true, file: { version: 1, entries }, items };
}

export interface PromoteSpec {
  parents: string[];
  text: string;
  kind?: ExperienceKind;
  skill?: string;
  expectGeneration?: number;
}

/** 字符 bigram 集合（归一化后按相邻两码点切）。 */
function bigrams(text: string): Set<string> {
  const chars = [...normalizeAnchor(text)];
  const set = new Set<string>();
  for (let i = 0; i + 1 < chars.length; i += 1) set.add(`${chars[i]}${chars[i + 1]}`);
  return set;
}

/** 锚点重叠（分母是 child 的 bigram 数）：|child ∩ parents| / |child|；child 为空 → 0。 */
export function anchorOverlap(text: string, parents: readonly string[]): number {
  const child = bigrams(text);
  if (child.size === 0) return 0;
  const union = new Set<string>();
  for (const parent of parents) for (const gram of bigrams(parent)) union.add(gram);
  let hit = 0;
  for (const gram of child) if (union.has(gram)) hit += 1;
  return hit / child.size;
}

/** 沿 parents 链向上找祖先（含传递），用于 P3 判「互为祖先」。 */
function ancestorsOf(f: ExperienceFile, id: string, seen = new Set<string>()): Set<string> {
  const found = new Set<string>();
  const entry = f.entries.find((item) => item.id === id);
  for (const parent of entry?.parents ?? []) {
    if (seen.has(parent) || parent === id) continue;
    found.add(parent);
    seen.add(parent);
    for (const above of ancestorsOf(f, parent, seen)) found.add(above);
  }
  return found;
}

export function planPromote(
  f: ExperienceFile,
  spec: PromoteSpec,
  nowIso: string,
): { ok: true; file: ExperienceFile; entry: ExperienceEntry } | { ok: false; error: string } {
  // P1 parents 形状：1..MAX_PROMOTE_PARENTS，去重后仍 ≥1
  const rawParents = Array.isArray(spec?.parents) ? spec.parents.filter((id): id is string => typeof id === 'string' && !!id) : [];
  if (!Array.isArray(spec?.parents) || rawParents.length === 0 || rawParents.length > MAX_PROMOTE_PARENTS) {
    return { ok: false, error: `parents 必填：需要 1..${MAX_PROMOTE_PARENTS} 个有效 parent id。` };
  }
  const parents = [...new Set(rawParents)].sort();
  if (parents.length === 0) return { ok: false, error: 'parents 去重后为空，无法确认谱系。' };

  // P2 parents 全部存在且 active（列出不合格 id）
  const badParents = parents.filter((id) => {
    const entry = f.entries.find((item) => item.id === id);
    return !entry || entry.status !== 'active';
  });
  if (badParents.length > 0) {
    return { ok: false, error: `parents 必须是活跃条目：找不到或已退休：${badParents.join(', ')}。` };
  }
  const parentEntries = parents.map((id) => f.entries.find((item) => item.id === id) as ExperienceEntry);

  // P3 parents 不得互为祖先（含传递）
  for (const id of parents) {
    const ancestors = ancestorsOf(f, id);
    if (parents.some((other) => other !== id && ancestors.has(other))) {
      return { ok: false, error: `parents 互为祖先，不能跨代直接蒸馏：${parents.join(', ')}。` };
    }
  }

  // P4 expectGeneration 是从当前 parents 推导的一致性校验（非乐观锁）：必须等于 max(parents.generation)+1
  const maxGeneration = Math.max(...parentEntries.map((entry) => entry.generation ?? 0));
  const generation = maxGeneration + 1;
  if (typeof spec.expectGeneration === 'number' && spec.expectGeneration !== generation) {
    return { ok: false, error: `expectGeneration=${spec.expectGeneration} 与当前 parents 推导的代次 ${generation} 不符（max(parents.generation)+1）。` };
  }
  // P5 代次到顶：引导改措辞走 organize，而不是继续升代
  if (generation > MAX_GENERATION) {
    return { ok: false, error: `代次已到上限 ${MAX_GENERATION}，再升没有意义。要改措辞请用 skillinstall_experience_organize 合并。` };
  }

  // P7 text 非空且 ≤500（先于 P6：空正文不该被重叠检查挡住原因）
  const text = typeof spec.text === 'string' ? spec.text.trim() : '';
  if (!text) return { ok: false, error: 'text 必填：提炼后的正文不能为空。' };
  if (text.length > MAX_EXPERIENCE_TEXT) {
    return { ok: false, error: `text 超 500 字（当前 ${text.length} 字），请精简后再提炼。` };
  }

  // P6 锚点重叠：parents 归一化总码点 <16 时跳过（短文本无法形成 bigram）；否则 ≥ PROMOTE_MIN_OVERLAP
  const parentPoints = parentEntries.reduce((sum, entry) => sum + [...normalizeAnchor(entry.text)].length, 0);
  if (parentPoints >= 16) {
    const overlap = anchorOverlap(text, parentEntries.map((entry) => entry.text));
    if (overlap < PROMOTE_MIN_OVERLAP) {
      return { ok: false, error: `正文与 parents 的锚点重叠 ${overlap.toFixed(2)} < 阈值 ${PROMOTE_MIN_OVERLAP}，请围绕来源实质提炼。` };
    }
  }

  // P8 不撞 active 去重键
  const key = experienceKey(text);
  if (f.entries.some((entry) => entry.status === 'active' && experienceKey(entry.text) === key)) {
    return { ok: false, error: `新正文与已有 active 经验重复。要改措辞请用 skillinstall_experience_organize 合并，不要重复提炼。` };
  }
  // P9 active 名额 < MAX_EXPERIENCE
  const activeCount = f.entries.filter((entry) => entry.status === 'active').length;
  if (activeCount >= MAX_EXPERIENCE) {
    return { ok: false, error: `active 经验已达 ${MAX_EXPERIENCE} 条上限，请先整理再提炼。` };
  }
  // P10 同 parents 集合近 24h 内无先例（防同批反复蒸馏）
  const nowMs = Date.parse(nowIso);
  const precedent = f.entries.some((entry) => {
    if (!entry.parents || [...new Set(entry.parents)].sort().join(',') !== parents.join(',')) return false;
    const stamp = Math.max(Date.parse(entry.createdAt) || 0, Date.parse(entry.updatedAt) || 0);
    return (nowMs - stamp) / 3_600_000 < PROMOTE_COOLDOWN_HOURS;
  });
  if (precedent) {
    return { ok: false, error: `同一组 parents 在 ${PROMOTE_COOLDOWN_HOURS} 小时内已有提炼先例，请等冷却后再试。` };
  }

  const head = parentEntries[0] as ExperienceEntry;
  const entry: ExperienceEntry = {
    id: nextEntryId(f.entries, nowIso),
    kind: spec.kind ?? head.kind,
    text,
    ...(spec.skill ?? head.skill ? { skill: spec.skill ?? head.skill } : {}),
    createdAt: nowIso,
    updatedAt: nowIso,
    status: 'active',
    generation,
    parents,
    lastConfirmedAt: nowIso,
  };
  return { ok: true, file: capSuperseded([...f.entries, entry]), entry };
}
