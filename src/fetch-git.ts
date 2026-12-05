/**
 * git 来源：任意 GitHub 仓库 + 任意目录。不认识厂商，只认 `owner/repo@ref:path`。
 *
 * 用 contents API 做一次广度遍历：先列目录，遇到子目录再进一层（受 maxFiles 约束），
 * 然后逐个取正文。比 git/trees 稳——trees 在超大仓上会 truncated，contents 不会。
 */
import { assertSafeRelPath } from './paths.ts';
import { request, statusError } from './http.ts';
import { pickTextFiles } from './source.ts';
import type { FetchedSkill, FetchOpts, LocalReadLimits, SourceSpec } from './types.ts';

const API = 'https://api.github.com';
/** 单文件上限，防止远端把内存拖爆。 */
export const MAX_FILE_BYTES = 512 * 1024;

interface DirEntry {
  path: string;
  type: string;
}

function encodePath(path: string): string {
  return path.split('/').map(encodeURIComponent).join('/');
}

async function listDir(spec: SourceSpec & { repo: string }, dir: string, opts: FetchOpts): Promise<DirEntry[] | null> {
  const url = `${API}/repos/${spec.repo}/contents/${encodePath(dir)}?ref=${encodeURIComponent(spec.ref ?? 'main')}`;
  const res = await request(url, opts, 'application/vnd.github+json');
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(statusError(res, url));
  const body = (await res.json()) as unknown;
  if (!Array.isArray(body)) return null;
  return body.map((item) => {
    const node = item as { path?: unknown; type?: unknown };
    return { path: String(node.path ?? ''), type: String(node.type ?? '') };
  });
}

async function getFileText(spec: SourceSpec & { repo: string }, path: string, opts: FetchOpts): Promise<string> {
  const url = `${API}/repos/${spec.repo}/contents/${encodePath(path)}?ref=${encodeURIComponent(spec.ref ?? 'main')}`;
  const res = await request(url, opts, 'application/vnd.github.raw');
  if (!res.ok) throw new Error(statusError(res, url));
  return await res.text();
}

/** 尽力而为拿 commit sha：拿不到不算失败，只在追溯记录里留空。 */
async function resolveCommit(spec: SourceSpec & { repo: string }, opts: FetchOpts): Promise<string | undefined> {
  try {
    const url = `${API}/repos/${spec.repo}/commits/${encodeURIComponent(spec.ref ?? 'main')}`;
    const res = await request(url, opts, 'application/vnd.github+json');
    if (!res.ok) return undefined;
    const body = (await res.json()) as { sha?: unknown };
    return typeof body.sha === 'string' ? body.sha : undefined;
  } catch {
    return undefined;
  }
}

export async function fetchGit(
  spec: SourceSpec & { repo: string },
  opts: FetchOpts,
  limits: LocalReadLimits,
): Promise<FetchedSkill> {
  const root = (spec.path ?? '').replace(/^\/+|\/+$/g, '');
  const skipped: string[] = [];
  const queue: string[] = [root];
  const blobPaths: string[] = [];
  let visited = 0;

  while (queue.length > 0) {
    const dir = queue.shift() as string;
    visited += 1;
    if (visited > 40) {
      skipped.push('子目录超过 40 个，其余未展开');
      break;
    }
    const entries = await listDir(spec, dir, opts);
    if (entries === null) {
      if (dir === root) {
        throw new Error(`远端没有这个目录：${spec.repo}@${spec.ref ?? 'main'}:${root || '(根)'}。检查 repo / ref / path。`);
      }
      skipped.push(`${dir}（列目录失败，跳过）`);
      continue;
    }
    for (const entry of entries) {
      if (entry.type === 'dir') {
        queue.push(entry.path);
      } else if (entry.type === 'file') {
        if (blobPaths.length >= limits.maxFiles) {
          skipped.push(`文件数超过上限 ${limits.maxFiles}，其余未取`);
          continue;
        }
        blobPaths.push(entry.path);
      }
    }
    if (blobPaths.length >= limits.maxFiles) break;
  }

  const raw: Array<{ path: string; text: string }> = [];
  for (const full of blobPaths) {
    const relative = root ? full.slice(root.length + 1) : full;
    assertSafeRelPath(relative);
    raw.push({ path: relative, text: await getFileText(spec, full, opts) });
  }

  if (raw.length === 0) {
    throw new Error(`这个目录里没有文件：${spec.repo}@${spec.ref ?? 'main'}:${root}。`);
  }

  const { files, skipped: textSkipped } = pickTextFiles(raw, MAX_FILE_BYTES);
  const commit = await resolveCommit(spec, opts);
  return { files, skipped: [...skipped, ...textSkipped], ...(commit ? { commit } : {}) };
}
