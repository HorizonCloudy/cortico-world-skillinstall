/**
 * 路径闸：所有落盘路径都要过这里。
 * 两边都查——`name` 是目录名，文件相对路径来自远端，任何一侧漏了都能写到目标目录外面。
 */
import { isAbsolute, normalize, resolve, sep } from 'node:path';

export const SAFE_NAME = /^[a-z0-9][a-z0-9._-]{0,63}$/;

export function assertSafeName(name: string): void {
  if (!SAFE_NAME.test(name)) {
    throw new Error(`skill 名不合法：${JSON.stringify(name)}（只允许小写字母数字与 . _ -，以字母数字开头，最长 64）`);
  }
}

/** 远端给的相对路径：拒绝对路径、盘符、UNC、`..`、反斜杠。 */
export function assertSafeRelPath(path: string): void {
  if (!path || path.length > 200) throw new Error(`相对路径长度不合法：${JSON.stringify(path)}`);
  if (isAbsolute(path) || /^[A-Za-z]:/.test(path)) throw new Error(`相对路径不能是绝对路径：${path}`);
  if (path.includes('\\')) throw new Error(`相对路径不能含反斜杠：${path}`);
  if (path.includes('\0')) throw new Error('相对路径不能含 NUL');
  const norm = normalize(path);
  if (norm.startsWith('..') || norm.split('/').includes('..')) throw new Error(`相对路径不能跳出目录：${path}`);
}

/** 解析后必须落在 root 里面。 */
export function assertInside(root: string, target: string): void {
  const base = resolve(root);
  const full = resolve(target);
  if (full !== base && !full.startsWith(base + sep)) {
    throw new Error(`目标路径越界：${target} 不在 ${root} 内`);
  }
}

export function joinUnder(root: string, ...parts: string[]): string {
  const full = resolve(root, ...parts);
  assertInside(root, full);
  return full;
}
