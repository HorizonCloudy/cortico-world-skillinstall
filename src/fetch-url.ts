/**
 * url 来源：一个 https 直链指向的单个文本文件。
 *
 * 主机白名单在 `deps.ts` 里以闭包注入——`allowedHosts` 为空表示任意 https 主机。
 */
import { request } from './http.ts';
import { MAX_FILE_BYTES } from './fetch-git.ts';
import { pickTextFiles } from './source.ts';
import type { FetchedSkill, FetchOpts, LocalReadLimits, SourceSpec } from './types.ts';

/** url 的最后一段当文件名；叫 SKILL.md 就统一落成 SKILL.md。 */
function fileNameFromUrl(url: string): string {
  const last = new URL(url).pathname.split('/').filter(Boolean).pop() ?? 'SKILL.md';
  if (/^skill\.md$/i.test(last)) return 'SKILL.md';
  const clean = last.replace(/[^A-Za-z0-9._-]/g, '-');
  return clean || 'SKILL.md';
}

export async function fetchUrl(
  spec: SourceSpec & { url: string },
  opts: FetchOpts,
  limits: LocalReadLimits,
): Promise<FetchedSkill> {
  void limits;
  const res = await request(spec.url, opts, 'text/plain, text/markdown;q=0.9, */*;q=0.5');
  if (!res.ok) throw new Error(`取 ${spec.url} 失败：HTTP ${res.status}`);
  const text = await res.text();
  const bytes = Buffer.byteLength(text, 'utf8');
  if (bytes > MAX_FILE_BYTES) {
    throw new Error(`文件 ${bytes} 字节，超过单文件上限 ${MAX_FILE_BYTES}。`);
  }
  const { files, skipped } = pickTextFiles([{ path: fileNameFromUrl(spec.url), text }], MAX_FILE_BYTES);
  if (files.length === 0) throw new Error(`这个链接取回来的内容不像文本：${spec.url}`);
  return { files, skipped };
}
