/**
 * 真实接缝：把三档来源与本地文件系统接到 `InstallDeps` 上。
 *
 * `allowedHosts` 只对 url 来源生效；空数组表示任意 https 主机。
 */
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fetchGit } from './fetch-git.ts';
import { fetchUrl as fetchUrlRaw } from './fetch-url.ts';
import { fetchMarket, searchMarket } from './market.ts';
import { readLocal } from './read-local.ts';
import type { FetchedSkill, FetchOpts, InstallDeps, LocalReadLimits, SourceSpec } from './types.ts';

export interface RealDepsOptions {
  /** 允许的 url 主机（小写、不含端口）；空表示不限制。 */
  allowedHosts?: readonly string[];
}

export function createInstallDeps(options: RealDepsOptions = {}): InstallDeps {
  const allowed = (options.allowedHosts ?? []).map((host) => host.toLowerCase()).filter(Boolean);

  return {
    now: () => Date.now(),
    fetchGit: (spec, opts, limits) => fetchGit(spec, opts, limits),
    fetchUrl: (spec, opts, limits): Promise<FetchedSkill> => {
      if (allowed.length > 0) {
        const host = new URL(spec.url).hostname.toLowerCase();
        if (!allowed.includes(host)) {
          throw new Error(`主机不在白名单：${host}。允许：${allowed.join(' / ')}（改 worlds.skillinstall.allowedHosts）`);
        }
      }
      return fetchUrlRaw(spec, opts, limits);
    },
    readLocal: (spec, limits) => readLocal(spec, limits),
    searchMarket: (base, query, limit, opts) => searchMarket(base, query, limit, opts),
    fetchMarket: (spec, opts, limits) => fetchMarket(spec, opts, limits),
    mkdir: async (path) => {
      await mkdir(path, { recursive: true });
    },
    writeFile: async (path, text) => {
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, text, 'utf8');
    },
    rename,
    rm: async (path) => {
      await rm(path, { recursive: true, force: true });
    },
    readFile: (path) => readFile(path, 'utf8'),
    exists: async (path) => {
      try {
        await stat(path);
        return true;
      } catch {
        return false;
      }
    },
    readdir: (path) => readdir(path),
  };
}

export type { SourceSpec, FetchOpts, LocalReadLimits };
