/**
 * 预览 / 安装 / 卸载。全部经由注入的 `InstallDeps`，测试里换成内存实现。
 *
 * 落盘顺序：先写临时目录，全量成功再 rename 进目标目录——中途失败不能在用户技能目录里留半份。
 * 装完在 `dataDir/skillinstall-sources/<name>.json` 留一份来源追溯记录。
 */
import { dirname, join } from 'node:path';
import { auditSkill, describeFinding } from './audit.ts';
import {
  emptyManifest,
  manifestPath,
  parseManifest,
  serializeManifest,
  sourceRecordPath,
} from './manifest.ts';
import { assertSafeName, assertSafeRelPath, joinUnder } from './paths.ts';
import { deriveName, sourceLabel } from './source.ts';
import { pruneTrash, trashRoot } from './trash.ts';
import type {
  FetchOpts,
  FetchedSkill,
  InstallDeps,
  InstalledManifest,
  LocalReadLimits,
  Preview,
  SourceRecord,
  SourceSpec,
} from './types.ts';

export interface InstallContext {
  deps: InstallDeps;
  dataDir: string;
  botDir: string;
  /** 相对 botDir 的技能目录名。 */
  targetDir: string;
  maxFiles: number;
  maxBytes: number;
  /** 回收站保留份数。 */
  trashKeep: number;
  /** 市场源（按顺序尝试下载）；缺省时退回来源自带的 marketBase。 */
  marketBases?: string[];
  /** 生成时间串，注入以便测试。 */
  nowIso(): string;
}

/** 目标根：相对路径、不许跳出 botDir。 */
export function resolveTargetRoot(ctx: InstallContext): string {
  const rel = ctx.targetDir.trim();
  if (!rel) throw new Error('targetDir 不能为空');
  if (rel.includes('..') || /^[A-Za-z]:/.test(rel) || rel.startsWith('/') || rel.startsWith('\\')) {
    throw new Error(`targetDir 必须是 botDir 下的相对路径：${JSON.stringify(ctx.targetDir)}`);
  }
  return joinUnder(ctx.botDir, rel);
}

function limits(ctx: InstallContext): LocalReadLimits {
  return { maxFiles: ctx.maxFiles, maxBytes: ctx.maxBytes };
}

/** 按来源形状分派到对应接缝。`parseSource` 已保证必填字段存在。 */
export async function fetchSource(
  ctx: InstallContext,
  source: SourceSpec,
  opts: FetchOpts,
): Promise<FetchedSkill> {
  if (source.kind === 'git' && source.repo) return ctx.deps.fetchGit({ ...source, repo: source.repo }, opts, limits(ctx));
  if (source.kind === 'url' && source.url) return ctx.deps.fetchUrl({ ...source, url: source.url }, opts, limits(ctx));
  if (source.kind === 'local' && source.localPath) return ctx.deps.readLocal({ ...source, localPath: source.localPath }, limits(ctx));
  if (source.kind === 'market' && source.id) {
    const bases = ctx.marketBases && ctx.marketBases.length > 0
      ? ctx.marketBases
      : source.marketBase
        ? [source.marketBase]
        : [];
    if (bases.length === 0) throw new Error('技能市场未配置（worlds.skillinstall.marketSources 为空）');
    const failures: string[] = [];
    for (const base of bases) {
      try {
        const fetched = await ctx.deps.fetchMarket({ ...source, id: source.id, marketBase: base }, opts, limits(ctx));
        // 溯源记实际取到内容的那个源，多源时不写成配置里的第一个。
        return { ...fetched, marketBase: base };
      } catch (error) {
        failures.push(`${base}：${error instanceof Error ? error.message : String(error)}`);
      }
    }
    throw new Error(`${bases.length} 个市场源都取不到 ${source.id}：${failures.join('；')}`);
  }
  throw new Error(`来源不完整：${sourceLabel(toRecord(source))}`);
}

function toRecord(source: SourceSpec, fetched?: Pick<FetchedSkill, 'commit' | 'marketHash' | 'marketBase'>): SourceRecord {
  const record: Record<string, string> = { kind: source.kind };
  if (source.repo) record.repo = source.repo;
  if (source.ref) record.ref = source.ref;
  if (source.path) record.path = source.path;
  if (source.url) record.url = source.url;
  if (source.localPath) record.localPath = source.localPath;
  if (source.id) record.id = source.id;
  // 多源时以实际取到内容的源为准。
  const marketBase = fetched?.marketBase ?? source.marketBase;
  if (marketBase) record.marketBase = marketBase;
  if (source.license) record.license = source.license;
  if (fetched?.commit) record.commit = fetched.commit;
  if (fetched?.marketHash) record.marketHash = fetched.marketHash;
  return record as unknown as SourceRecord;
}

export async function previewSkill(
  ctx: InstallContext,
  source: SourceSpec,
  nameInput: string | undefined,
  opts: FetchOpts,
): Promise<Preview> {
  const fetched = await fetchSource(ctx, source, opts);
  const name = (nameInput ?? '').trim() || deriveName(source, fetched.files);
  if (!name) {
    throw new Error('猜不出安装名：来源里没有可用的目录名或 SKILL.md 的 name。请显式传 name。');
  }
  assertSafeName(name);

  const root = resolveTargetRoot(ctx);
  const targetDir = joinUnder(root, name);
  const bytes = fetched.files.reduce((sum, file) => sum + file.bytes, 0);
  const exists = await ctx.deps.exists(targetDir);

  return {
    name,
    source: toRecord(source, fetched),
    files: fetched.files,
    bytes,
    targetDir,
    exists,
    audit: auditSkill(fetched.files),
    skipped: fetched.skipped,
  };
}

export interface ApplyResult {
  preview: Preview;
  written: number;
  bytes: number;
  sourceRecordPath: string;
}

export async function applySkill(
  ctx: InstallContext,
  source: SourceSpec,
  nameInput: string | undefined,
  opts: FetchOpts & { reinstall: boolean },
): Promise<ApplyResult> {
  const preview = await previewSkill(ctx, source, nameInput, opts);
  const { name } = preview;

  if (preview.files.length === 0) throw new Error('这个来源里没有可写入的文件');
  if (preview.files.length > ctx.maxFiles) {
    throw new Error(`文件数超限：${preview.files.length} > ${ctx.maxFiles}（可调 worlds.skillinstall.maxFiles）`);
  }
  if (preview.bytes > ctx.maxBytes) {
    throw new Error(`体积超限：${preview.bytes} 字节 > ${ctx.maxBytes}（可调 worlds.skillinstall.maxBytes）`);
  }
  if (preview.exists && !opts.reinstall) {
    throw new Error(`已存在同名安装：${name}。要覆盖请带 reinstall=true，或先卸载。`);
  }

  if (opts.signal?.aborted) throw new Error('调用已被宿主取消，未写盘。');

  const root = resolveTargetRoot(ctx);
  const stamp = ctx.nowIso();
  const slug = stamp.replace(/[^0-9]/g, '');
  const tmpDir = joinUnder(ctx.dataDir, `skillinstall-tmp-${name}-${slug}`);
  const target = join(root, name);

  try {
    for (const file of preview.files) {
      assertSafeRelPath(file.path);
      await ctx.deps.writeFile(joinUnder(tmpDir, ...file.path.split('/')), file.text);
    }

    if (preview.exists) await ctx.deps.rm(target);
    await ctx.deps.mkdir(dirname(target));
    try {
      await ctx.deps.rename(tmpDir, target);
    } catch (error) {
      // 跨卷时 rename 会 EXDEV：退回逐文件写入，再清临时目录
      if (!isExdev(error)) throw error;
      await ctx.deps.mkdir(target);
      for (const file of preview.files) {
        await ctx.deps.writeFile(joinUnder(target, ...file.path.split('/')), file.text);
      }
      await ctx.deps.rm(tmpDir);
    }
  } catch (error) {
    await safeRm(ctx.deps, tmpDir);
    throw error;
  }

  const recordPath = sourceRecordPath(ctx.dataDir, name);
  await ctx.deps.writeFile(recordPath, `${JSON.stringify({ name, ...preview.source, installedAt: stamp, targetDir: ctx.targetDir }, null, 2)}\n`);

  await upsertManifest(ctx, name, {
    name,
    source: preview.source,
    installedAt: stamp,
    files: preview.files.map((file) => file.path),
    bytes: preview.bytes,
    targetDir: ctx.targetDir,
    disabled: false,
  });

  return { preview, written: preview.files.length, bytes: preview.bytes, sourceRecordPath: recordPath };
}

export interface RemoveResult {
  removed: boolean;
  trash?: string;
  reason?: string;
  /** 保留策略清掉的旧回收站条目数。 */
  pruned?: number;
}

/**
 * 卸载一个 skill：目录移进回收站（不硬删）+ 清清单。
 * `prune: false` 给批量用——一批结束后统一清一次回收站，别每条都扫一遍。
 */
export async function removeSkill(
  ctx: InstallContext,
  name: string,
  opts: { prune?: boolean } = {},
): Promise<RemoveResult> {
  assertSafeName(name);
  const manifest = await loadManifest(ctx);
  const entry = manifest.installed[name];
  if (!entry) return { removed: false, reason: `清单里没有 ${name}` };

  const root = resolveTargetRoot(ctx);
  const target = join(root, name);
  const exists = await ctx.deps.exists(target);
  const trash = joinUnder(trashRoot(ctx.dataDir), `${name}-${ctx.nowIso().replace(/[^0-9]/g, '')}`);

  if (exists) {
    try {
      await ctx.deps.mkdir(dirname(trash));
      await ctx.deps.rename(target, trash);
    } catch (error) {
      if (!isExdev(error)) return { removed: false, reason: `移动失败：${errorText(error)}` };
      await ctx.deps.mkdir(trash);
      for (const file of entry.files) {
        try {
          const text = await ctx.deps.readFile(joinUnder(target, ...file.split('/')));
          await ctx.deps.writeFile(joinUnder(trash, ...file.split('/')), text);
        } catch {
          // 单文件读不到就跳过，别让整次卸载失败
        }
      }
      await ctx.deps.rm(target);
    }
  }

  delete manifest.installed[name];
  await saveManifest(ctx, manifest);

  const pruned = opts.prune === false ? null : await pruneTrash(ctx.deps, ctx.dataDir, ctx.trashKeep);
  const base: RemoveResult = exists
    ? { removed: true, trash }
    : { removed: true, reason: '目标目录已不存在，只清了清单' };
  return pruned && pruned.removed.length > 0 ? { ...base, pruned: pruned.removed.length } : base;
}

export function formatPreview(preview: Preview): string {
  const lines = [
    `预览：${preview.name}`,
    `来源：${sourceLabel(preview.source)}`,
    `目标：${preview.targetDir}${preview.exists ? '（已存在，安装会先移除旧的）' : ''}`,
    `文件：${preview.files.length} 个 / ${preview.bytes} 字节`,
    '',
    ...preview.files.map((file) => `- ${file.path}（${file.bytes} 字节）`),
  ];
  if (preview.skipped.length > 0) {
    lines.push('', `跳过 ${preview.skipped.length} 项：`, ...preview.skipped.map((item) => `- ${item}`));
  }
  if (preview.audit.length > 0) {
    lines.push('', `安全标记 ${preview.audit.length} 处（只提示，不阻断）：`);
    for (const finding of preview.audit.slice(0, 10)) {
      lines.push(`- [${finding.code}] ${finding.path}：${describeFinding(finding.code)} — ${finding.excerpt}`);
    }
    if (preview.audit.length > 10) lines.push(`- 另有 ${preview.audit.length - 10} 处未列出`);
  } else {
    lines.push('', '安全标记：无。');
  }
  return lines.join('\n');
}

export async function loadManifest(ctx: InstallContext): Promise<InstalledManifest> {
  try {
    return parseManifest(await ctx.deps.readFile(manifestPath(ctx.dataDir)));
  } catch {
    return emptyManifest();
  }
}

async function upsertManifest(ctx: InstallContext, name: string, entry: InstalledManifest['installed'][string]): Promise<void> {
  const manifest = await loadManifest(ctx);
  manifest.installed[name] = entry;
  await saveManifest(ctx, manifest);
}

export async function saveManifest(ctx: InstallContext, manifest: InstalledManifest): Promise<void> {
  const path = manifestPath(ctx.dataDir);
  await ctx.deps.mkdir(dirname(path));
  await ctx.deps.writeFile(path, serializeManifest(manifest));
}

async function safeRm(deps: InstallDeps, path: string): Promise<void> {
  try {
    await deps.rm(path);
  } catch {
    // 清理失败不影响主错误
  }
}

function isExdev(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: string }).code === 'EXDEV';
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
