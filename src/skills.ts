/**
 * 已装技能的「启用/停用」与「扫描本机」。
 *
 * 停用不删任何东西：把目录从 `<targetDir>/<name>` 挪到 `<targetDir>/.disabled/<name>`，
 * 启用再挪回来。这样宿主读 `<targetDir>` 时自然看不到停用的技能，而内容一个字节都没动，
 * 随时可逆。清单里 `disabled` 只是记账，磁盘位置才是真相。
 *
 * 扫描是只读的：列出 `<targetDir>` 与 `.disabled` 下所有含 `SKILL.md` 的目录，
 * 标出「纳管了没」「启用还是停用」，并指出清单里有、磁盘上找不到的残留。
 */
import { dirname, join } from 'node:path';
import { loadManifest, saveManifest, resolveTargetRoot, type InstallContext } from './install.ts';
import { assertSafeName, joinUnder, SAFE_NAME } from './paths.ts';
import type { InstallDeps, ManifestEntry } from './types.ts';

export const DISABLED_DIR = '.disabled';
export const SKILL_ENTRY_FILE = 'SKILL.md';
/** 扫描的硬上限：技能目录通常是几十个文件，超过这个数只可能是选错了目录。 */
export const MAX_SCAN_FILES = 500;
/** 单条描述的长度上限，面板一行放得下。 */
export const MAX_DESCRIPTION_CHARS = 160;

export function disabledRoot(targetRoot: string): string {
  return join(targetRoot, DISABLED_DIR);
}

export interface ScannedFile {
  path: string;
  bytes: number;
}

export interface ScanItem {
  name: string;
  /** 绝对路径。 */
  dir: string;
  /** 停用中（位于 `.disabled`）。 */
  disabled: boolean;
  /** 清单里有记录。 */
  managed: boolean;
  /** 计入的文件数与字节数；未纳管的条目也会数。 */
  files: number;
  bytes: number;
  /** SKILL.md frontmatter 的一句话；没有就空串。 */
  description: string;
}

export interface ScanResult {
  targetRoot: string;
  items: ScanItem[];
  /** 清单有记录、两个目录里都找不到。 */
  missing: string[];
  enabled: number;
  disabled: number;
  unmanaged: number;
}

/** 递归列出目录下的文本文件；深度与条目都有上限，读不到就跳过。 */
async function walk(deps: InstallDeps, root: string, rel = '', out: ScannedFile[] = []): Promise<ScannedFile[]> {
  if (out.length >= MAX_SCAN_FILES) return out;
  const abs = rel ? joinUnder(root, ...rel.split('/')) : root;

  let names: string[];
  try {
    names = await deps.readdir(abs);
  } catch {
    // 不是目录（或是空目录）——当作文件试一次
    return out;
  }

  for (const name of names.slice().sort()) {
    if (out.length >= MAX_SCAN_FILES) return out;
    const next = rel ? `${rel}/${name}` : name;
    const child = joinUnder(root, ...next.split('/'));
    let childNames: string[] | null = null;
    try {
      childNames = await deps.readdir(child);
    } catch {
      childNames = null;
    }
    if (childNames !== null) {
      await walk(deps, root, next, out);
      continue;
    }
    try {
      const text = await deps.readFile(child);
      out.push({ path: next, bytes: Buffer.byteLength(text, 'utf8') });
    } catch {
      // 读不到就不计：可能是权限或二进制不可读
    }
  }
  return out;
}

/** 从 SKILL.md 抽 `description:`，支持折叠块 `>` 与字面块 `|` 的一行式写法。 */
export function readDescription(text: string): string {
  const head = text.slice(0, 4000);
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(head);
  const block = match ? match[1]! : head;
  const line = /^description\s*:\s*(.*)$/m.exec(block);
  if (!line) return '';
  const inline = line[1]!.trim();
  if (inline && !/^[>|][+-]?$/.test(inline)) {
    return inline.replace(/^["']|["']$/g, '').slice(0, MAX_DESCRIPTION_CHARS);
  }
  // 块标量：往下收集缩进行
  const lines = block.split(/\r?\n/);
  const start = lines.findIndex((row) => /^description\s*:/.test(row));
  if (start < 0) return '';
  const collected: string[] = [];
  for (let index = start + 1; index < lines.length; index += 1) {
    const row = lines[index]!;
    if (/^\S/.test(row)) break;
    const trimmed = row.trim();
    if (trimmed) collected.push(trimmed);
  }
  return collected.join(' ').slice(0, MAX_DESCRIPTION_CHARS);
}

/** 扫一层目录：含 SKILL.md 的子目录算一个 skill。 */
async function scanDir(
  deps: InstallDeps,
  root: string,
  rel: string,
  disabled: boolean,
  managed: ReadonlySet<string>,
): Promise<ScanItem[]> {
  const abs = rel ? joinUnder(root, rel) : root;
  let names: string[];
  try {
    names = await deps.readdir(abs);
  } catch {
    return [];
  }

  const items: ScanItem[] = [];
  for (const name of names.slice().sort()) {
    if (!SAFE_NAME.test(name)) continue; // 隐藏目录、非法名一律跳过（含 .disabled 自身）
    const dir = joinUnder(abs, name);
    const entryFile = joinUnder(dir, SKILL_ENTRY_FILE);
    let body: string;
    try {
      body = await deps.readFile(entryFile);
    } catch {
      continue; // 没有 SKILL.md 就不是 skill
    }
    const files = await walk(deps, dir);
    items.push({
      name,
      dir,
      disabled,
      managed: managed.has(name),
      files: files.length,
      bytes: files.reduce((sum, file) => sum + file.bytes, 0),
      description: readDescription(body),
    });
  }
  return items;
}

/** 扫本机技能目录，与清单对账。只读。 */
export async function scanSkills(ctx: InstallContext): Promise<ScanResult> {
  const targetRoot = resolveTargetRoot(ctx);
  const manifest = await loadManifest(ctx);
  const managed = new Set(Object.keys(manifest.installed));

  const enabledItems = await scanDir(ctx.deps, targetRoot, '', false, managed);
  const disabledItems = await scanDir(ctx.deps, targetRoot, DISABLED_DIR, true, managed);
  const items = [...enabledItems, ...disabledItems].sort((a, b) => a.name.localeCompare(b.name));

  const onDisk = new Set(items.map((item) => item.name));
  const missing = [...managed].filter((name) => !onDisk.has(name)).sort();

  return {
    targetRoot,
    items,
    missing,
    enabled: items.filter((item) => !item.disabled).length,
    disabled: items.filter((item) => item.disabled).length,
    unmanaged: items.filter((item) => !item.managed).length,
  };
}

export interface ToggleResult {
  name: string;
  /** 目标状态。 */
  enabled: boolean;
  /** 真的挪了目录。已经是目标状态时为 false。 */
  moved: boolean;
  reason?: string;
}

/** 启用/停用一个已纳管的技能：挪目录 + 改清单。 */
export async function setSkillEnabled(ctx: InstallContext, name: string, enabled: boolean): Promise<ToggleResult> {
  assertSafeName(name);
  const manifest = await loadManifest(ctx);
  const entry = manifest.installed[name];
  if (!entry) {
    return { name, enabled, moved: false, reason: `清单里没有 ${name}，先扫描并纳管它` };
  }

  const root = resolveTargetRoot(ctx);
  const liveDir = joinUnder(root, name);
  const offDir = joinUnder(disabledRoot(root), name);
  const from = enabled ? offDir : liveDir;
  const to = enabled ? liveDir : offDir;

  const fromExists = await ctx.deps.exists(from);
  if (!fromExists) {
    if (await ctx.deps.exists(to)) {
      // 磁盘上已经是目标状态（`entry.disabled` 与目标一致），只把清单对齐
      if (entry.disabled !== enabled) return { name, enabled, moved: false, reason: '已经是这个状态了' };
      entry.disabled = !enabled;
      await saveManifest(ctx, manifest);
      return { name, enabled, moved: false, reason: '目录位置已是目标状态，只更新了清单' };
    }
    return { name, enabled, moved: false, reason: `磁盘上找不到 ${name} 的目录（${from}）` };
  }

  try {
    await ctx.deps.mkdir(dirname(to));
    await ctx.deps.rename(from, to);
  } catch (error) {
    return { name, enabled, moved: false, reason: `移动目录失败：${error instanceof Error ? error.message : String(error)}` };
  }

  entry.disabled = !enabled;
  await saveManifest(ctx, manifest);
  return { name, enabled, moved: true };
}

export interface AdoptResult {
  entry: ManifestEntry;
  files: number;
  bytes: number;
}

/**
 * 把磁盘上已存在、但清单里没有的技能纳入管理。
 * 只记来源为本机目录，不改文件内容；停用中的条目也一起处理。
 */
export async function adoptSkill(ctx: InstallContext, name: string): Promise<AdoptResult | { error: string }> {
  if (!SAFE_NAME.test(name)) return { error: `skill 名不合法：${name}` };
  const root = resolveTargetRoot(ctx);
  const manifest = await loadManifest(ctx);
  if (manifest.installed[name]) return { error: `${name} 已经在清单里了` };

  const liveDir = joinUnder(root, name);
  const offDir = joinUnder(disabledRoot(root), name);
  const disabled = !(await ctx.deps.exists(joinUnder(liveDir, SKILL_ENTRY_FILE)));
  const dir = disabled ? offDir : liveDir;

  if (!(await ctx.deps.exists(joinUnder(dir, SKILL_ENTRY_FILE)))) {
    return { error: `没找到 ${name}/SKILL.md（两个目录都查过）` };
  }

  const files = await walk(ctx.deps, dir);
  const entry: ManifestEntry = {
    name,
    source: { kind: 'local', localPath: dir },
    installedAt: ctx.nowIso(),
    files: files.map((file) => file.path),
    bytes: files.reduce((sum, file) => sum + file.bytes, 0),
    targetDir: ctx.targetDir,
    disabled,
  };
  manifest.installed[name] = entry;
  await saveManifest(ctx, manifest);
  return { entry, files: entry.files.length, bytes: entry.bytes };
}
