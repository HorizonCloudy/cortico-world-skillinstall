/**
 * local 来源：把本机一个 skill 目录整份读成内存里的文件表。
 *
 * 只读，不改源目录。是否允许本机导入由 `worlds.skillinstall.allowLocalImport` 决定（默认关），
 * 因为它等于让模型读本机任意目录。
 */
import { readdir, readFile, stat } from 'node:fs/promises';
import { basename, join, relative } from 'node:path';
import { assertSafeRelPath } from './paths.ts';
import { MAX_FILE_BYTES } from './fetch-git.ts';
import { pickTextFiles } from './source.ts';
import type { FetchedSkill, LocalReadLimits, SourceSpec } from './types.ts';

export async function readLocal(
  spec: SourceSpec & { localPath: string },
  limits: LocalReadLimits,
): Promise<FetchedSkill> {
  const root = spec.localPath;
  const info = await stat(root).catch(() => null);
  if (!info) throw new Error(`本机路径不存在：${root}`);
  if (!info.isDirectory()) throw new Error(`本机路径不是目录：${root}（本机导入要指向 skill 目录）`);

  const skipped: string[] = [];
  const raw: Array<{ path: string; text: string }> = [];
  const queue: string[] = [root];
  let dirs = 0;

  while (queue.length > 0) {
    const dir = queue.shift() as string;
    dirs += 1;
    if (dirs > 40) {
      skipped.push('子目录超过 40 个，其余未展开');
      break;
    }
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        queue.push(full);
        continue;
      }
      if (!entry.isFile()) continue;
      if (raw.length >= limits.maxFiles) {
        skipped.push(`文件数超过上限 ${limits.maxFiles}，其余未取`);
        continue;
      }
      const rel = relative(root, full).replace(/\\/g, '/');
      assertSafeRelPath(rel);
      const size = (await stat(full)).size;
      if (size > MAX_FILE_BYTES) {
        skipped.push(`${rel}（${size} 字节，超过单文件上限 ${MAX_FILE_BYTES}）`);
        continue;
      }
      raw.push({ path: rel, text: await readFile(full, 'utf8') });
    }
    if (raw.length >= limits.maxFiles) break;
  }

  if (raw.length === 0) throw new Error(`这个目录里没有可读文件：${root}（目录名 ${basename(root)}）`);

  const { files, skipped: textSkipped } = pickTextFiles(raw, MAX_FILE_BYTES);
  return { files, skipped: [...skipped, ...textSkipped] };
}
