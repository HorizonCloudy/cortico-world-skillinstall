/**
 * 面板数据面的形状，服务端与浏览器侧共用。
 *
 * 只放类型（外加两个常量）：浏览器侧 `import type` 会被 esbuild 擦除，不进打包产物。
 * 两侧共用一份，防止「面板字段改了、服务端没改」的静默漂移。
 */
import type { ManifestEntry } from './types.ts';

export const MANAGE_PANEL = 'manage';

/** 面板上的来源草稿，字段名与工具参数一致，服务端直接丢给 `parseSource`。 */
export interface InstallDraft {
  source: 'git' | 'url' | 'local' | 'market';
  repo?: string;
  ref?: string;
  path?: string;
  url?: string;
  localPath?: string;
  /** market：市场条目 id（owner/repo/slug）。 */
  id?: string;
  name?: string;
  license?: string;
}

/** 市场搜索结果的一行。 */
export interface MarketEntry {
  id: string;
  source: string;
  skillId: string;
  name: string;
  installs: number;
}

/** `market` 方法的返回。 */
export interface MarketView {
  /** 当前生效的市场源（空数组 = 市场关闭）。 */
  sources: string[];
  query: string;
  entries: MarketEntry[];
  /** 有源不可达、回的是上次成功结果。 */
  stale: boolean;
  /** stale 或部分源失败时附上原因。 */
  note?: string;
}

/** 扫描出来的一条。 */
export interface ScanRow {
  name: string;
  /** 绝对路径。 */
  dir: string;
  disabled: boolean;
  managed: boolean;
  files: number;
  bytes: number;
  description: string;
}

/** `scan` 的返回，也是 `state.scan` 的形状。 */
export interface ScanView {
  targetRoot: string;
  items: ScanRow[];
  /** 清单有记录、磁盘上找不到。 */
  missing: string[];
  enabled: number;
  disabled: number;
  unmanaged: number;
}

/** 经验闸的读数（v0.5.0 + v0.6.0 增量）。只给计数，正文不进面板——面板上不渲染经验区。 */
export interface ExperienceCounts {
  active: number;
  superseded: number;
  /** v0.6.0 可选：待净化候选数（口径不含 R1），浏览器侧不渲染也算过。 */
  pruneCandidates?: number;
}

/** `state` 的返回。 */
export interface PanelState {
  /** 写入闸：假时面板上的安装/卸载/启停按钮瘫痪。 */
  allowModelWrite: boolean;
  /** 本机导入闸：假时 local 来源被拒。 */
  allowLocalImport: boolean;
  targetDir: string;
  installed: ManifestEntry[];
  totalBytes: number;
  scan: ScanView;
  /** 经验条目计数（闸关着也是 0/0 的形状，不省略字段）。 */
  experience: ExperienceCounts;
  /** 已配置的市场源列表（空数组 = 市场关闭）。 */
  marketSources: string[];
}

/** `toggle` 的返回。 */
export interface ToggleView {
  name: string;
  enabled: boolean;
  moved: boolean;
  reason?: string;
  state: PanelState;
}

/** 批量动作，与 `src/bulk.ts` 的 `BulkAction` 同义（这里只放浏览器侧要用的那份）。 */
export type BulkActionView = 'enable' | 'disable' | 'adopt' | 'remove';

/** `bulk` 的返回：逐条结果 + 刷新后的状态。 */
export interface BulkView {
  action: BulkActionView;
  ok: number;
  failed: number;
  items: Array<{ name: string; ok: boolean; detail: string }>;
  state: PanelState;
}

/** `adopt` 的返回。 */
export interface AdoptView {
  name: string;
  files: number;
  bytes: number;
  disabled: boolean;
  state: PanelState;
}

/** `preview` 的返回：正文不回传，面板只看清单。 */
export interface PreviewView {
  name: string;
  /** 一行来源描述，如 `git anthropics/skills@main:skills/pdf｜commit e4bb5d96`。 */
  sourceLabel: string;
  targetDir: string;
  exists: boolean;
  bytes: number;
  files: Array<{ path: string; bytes: number }>;
  skipped: string[];
  audit: Array<{ code: string; path: string; excerpt: string }>;
}

/** `install` 的返回。 */
export interface ApplyView {
  name: string;
  written: number;
  bytes: number;
  targetDir: string;
  sourceRecordPath: string;
  auditCount: number;
  state: PanelState;
}

/** `remove` 的返回。 */
export interface RemoveView {
  name: string;
  removed: boolean;
  trash?: string;
  reason?: string;
  pruned?: number;
  state: PanelState;
}
