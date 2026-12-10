/**
 * 假接缝：内存文件系统 + 脚本化的四类来源。
 *
 * 所有路径在进出时归一成 `/`，测试与实现都不用关心 Windows 的反斜杠——
 * 被测代码本身仍然走 `node:path`，这里只负责让断言稳定。
 */
import type { InstallDeps, MarketHit, SkillFile, SourceSpec } from '../../src/types.ts';

export interface FakeMarketPayload {
  files: SkillFile[];
  marketHash?: string;
}

export interface FakeInstallOptions {
  now?: number;
  /** `gitKey(repo, ref, path)` → 远端文件。 */
  git?: Record<string, SkillFile[]>;
  /** url → 取回的文件。 */
  url?: Record<string, SkillFile[]>;
  /** localPath → 本机目录里的文件。 */
  local?: Record<string, SkillFile[]>;
  /** query → 市场搜索结果；id → 市场下载快照。 */
  market?: { search?: Record<string, MarketHit[]>; download?: Record<string, FakeMarketPayload> };
  /** 预置的磁盘文件。 */
  files?: Record<string, string>;
  /** 让 rename 抛 EXDEV，测跨卷兜底。 */
  exdev?: boolean;
}

export interface FakeInstallDeps extends InstallDeps {
  files: Map<string, string>;
  dirs: Set<string>;
  calls: { git: number; url: number; local: number; marketSearch: number; marketInstall: number };
}

export function norm(path: string): string {
  return path.replace(/\\/g, '/').replace(/\/+/g, '/');
}

export function gitKey(repo: string, ref: string, path: string): string {
  return `${repo}@${ref}:${path}`;
}

function under(path: string, root: string): boolean {
  return path === root || path.startsWith(`${root}/`);
}

export function createFakeInstallDeps(opts: FakeInstallOptions = {}): FakeInstallDeps {
  const files = new Map<string, string>();
  for (const [path, text] of Object.entries(opts.files ?? {})) files.set(norm(path), text);
  const dirs = new Set<string>();

  const deps: FakeInstallDeps = {
    files,
    dirs,
    calls: { git: 0, url: 0, local: 0, marketSearch: 0, marketInstall: 0 },
    now: () => opts.now ?? Date.parse('2026-12-01T12:00:00+08:00'),

    async fetchGit(spec: SourceSpec & { repo: string }) {
      deps.calls.git += 1;
      const key = gitKey(spec.repo, spec.ref ?? 'main', spec.path ?? '');
      const list = opts.git?.[key];
      if (!list) throw new Error(`远端没有这个目录：${key}`);
      return { files: list, skipped: [], commit: 'abcdef1234567890' };
    },

    async fetchUrl(spec: SourceSpec & { url: string }) {
      deps.calls.url += 1;
      const list = opts.url?.[spec.url];
      if (!list) throw new Error(`取 ${spec.url} 失败：HTTP 404`);
      return { files: list, skipped: [] };
    },

    async readLocal(spec: SourceSpec & { localPath: string }) {
      deps.calls.local += 1;
      const list = opts.local?.[spec.localPath];
      if (!list) throw new Error(`本机路径不存在：${spec.localPath}`);
      return { files: list, skipped: [] };
    },

    async searchMarket(base: string, query: string, limit: number) {
      deps.calls.marketSearch += 1;
      const hits = opts.market?.search?.[query];
      if (!hits) throw new Error(`市场取不到：${base} q=${query}`);
      return { hits: hits.slice(0, limit), dropped: 0 };
    },

    async fetchMarket(spec: SourceSpec & { id: string }) {
      deps.calls.marketInstall += 1;
      const payload = opts.market?.download?.[spec.id];
      if (!payload) throw new Error(`市场没有这个条目：${spec.id}`);
      return {
        files: payload.files,
        skipped: [],
        ...(payload.marketHash ? { marketHash: payload.marketHash } : {}),
      };
    },

    async mkdir(path: string) {
      dirs.add(norm(path));
    },
    async writeFile(path: string, text: string) {
      files.set(norm(path), text);
    },
    async rename(from: string, to: string) {
      if (opts.exdev) {
        const error = new Error('EXDEV: cross-device link not permitted') as Error & { code: string };
        error.code = 'EXDEV';
        throw error;
      }
      const source = norm(from);
      const target = norm(to);
      const originals = [...files.keys()].filter((path) => under(path, source));
      for (const path of originals) {
        const text = files.get(path) as string;
        files.delete(path);
        files.set(target + path.slice(source.length), text);
      }
    },
    async rm(path: string) {
      const root = norm(path);
      for (const key of [...files.keys()]) {
        if (under(key, root)) files.delete(key);
      }
      dirs.delete(root);
    },
    async readFile(path: string) {
      const key = norm(path);
      const value = files.get(key);
      if (value === undefined) throw new Error(`ENOENT: ${path}`);
      return value;
    },
    async exists(path: string) {
      const root = norm(path);
      for (const key of files.keys()) {
        if (under(key, root)) return true;
      }
      return dirs.has(root);
    },
    async readdir(path: string) {
      const root = norm(path).replace(/\/$/, '');
      const names = new Set<string>();
      for (const key of files.keys()) {
        if (!under(key, root) || key === root) continue;
        const rest = key.slice(root.length + 1);
        const head = rest.split('/')[0];
        if (head) names.add(head);
      }
      if (names.size === 0) throw new Error(`ENOENT: ${path}`);
      return [...names];
    },
  };
  return deps;
}
