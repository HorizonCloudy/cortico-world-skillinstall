/**
 * 回收站保留策略。卸载不硬删，但也不能无限长——超过 `trashKeep` 份就把最旧的清掉。
 *
 * 目录名形如 `<name>-<yyyymmddhhmmssmmm>`，按名字倒序即按时间倒序。
 */
import { join, resolve } from 'node:path';
import type { InstallDeps } from './types.ts';

export const TRASH_DIR = 'skillinstall-trash';

/** 与 `joinUnder` 同一套解析，保证读写落在同一个绝对路径上。 */
export function trashRoot(dataDir: string): string {
  return resolve(join(dataDir, TRASH_DIR));
}

export interface PruneResult {
  kept: number;
  removed: string[];
}

export async function pruneTrash(deps: InstallDeps, dataDir: string, keep: number): Promise<PruneResult> {
  const root = trashRoot(dataDir);
  let entries: string[];
  try {
    entries = await deps.readdir(root);
  } catch {
    return { kept: 0, removed: [] };
  }

  const limit = Math.max(0, Math.trunc(keep));
  const sorted = [...entries].sort().reverse();
  const dropped = sorted.slice(limit);
  const removed: string[] = [];
  for (const entry of dropped) {
    try {
      await deps.rm(join(root, entry));
      removed.push(entry);
    } catch {
      // 单个删不掉不影响其余
    }
  }
  return { kept: Math.min(sorted.length, limit), removed };
}
