/**
 * 来源解析：把工具参数变成一条 `SourceSpec`，或一条人话错误。
 *
 * 这里刻意不认识任何厂商——`anthropics/skills@main/skills/pdf` 与
 * `某个人的/某个仓@dev:my-skill` 走完全相同的路径。纯函数，不联网不碰盘。
 */
import { isAbsolute } from 'node:path';
import { SAFE_NAME } from './paths.ts';
import type { SourceKind, SourceRecord, SourceSpec, SkillFile } from './types.ts';

/** GitHub 的 owner/repo 形状；也接受完整仓地址，先归一。 */
const REPO_LOOSE = /^(?:https?:\/\/github\.com\/)?([A-Za-z0-9][A-Za-z0-9._-]{0,38})\/([A-Za-z0-9._-]{1,100}?)(?:\.git)?\/?$/i;
const REF_RE = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,99}$/;
const PATH_RE = /^[A-Za-z0-9._\-/]{1,200}$/;
/** 市场 id 的 owner/repo 段：GitHub 名字形，单段不超过 100。 */
const MARKET_SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;
export const MAX_MARKET_ID_CHARS = 300;

/** 单个 skill 目录里允许出现的文件扩展名（其余跳过，避免把二进制拖进技能目录）。 */
const TEXT_EXT = /\.(md|markdown|txt|json|ya?ml|toml|ini|cfg|py|js|mjs|cjs|ts|sh|ps1|bat|rb|go|rs|java|kt|c|h|cpp|hpp|css|html?|csv|sql|xml|gitignore|env|lock)$/i;

export type ParseResult = { spec: SourceSpec } | { error: string };

export interface MarketIdParts {
  /** 归一后的 `owner/repo/slug`。 */
  id: string;
  owner: string;
  repo: string;
  slug: string;
}

/**
 * 市场条目 id：`owner/repo/slug`，恰三段。
 * owner/repo 限 GitHub 名字形；slug 复用技能目录名的 `SAFE_NAME`。
 * 任一段含 `.`/`..`、`%`、`\`、`?`、`#`、盘符、UNC 或控制字符都拒。
 */
export function parseMarketId(raw: string): MarketIdParts | { error: string } {
  const text = raw.trim();
  if (!text) return { error: 'id 必填：形如 owner/repo/skill（从 skillinstall_market_search 的结果里抄）。' };
  if (text.length > MAX_MARKET_ID_CHARS) {
    return { error: `id 太长：${text.length} > ${MAX_MARKET_ID_CHARS}` };
  }
  const segments = text.split('/');
  if (segments.length !== 3) return { error: `id 必须是 owner/repo/skill 三段：${text}` };
  const [owner, repo, slug] = segments as [string, string, string];
  for (const [label, segment] of [['owner', owner], ['repo', repo]] as const) {
    if (segment === '.' || segment === '..' || !MARKET_SEGMENT.test(segment)) {
      return { error: `id 的 ${label} 段不合法：${JSON.stringify(segment)}（字母数字开头，只含字母数字与 . _ -）` };
    }
  }
  if (slug === '.' || slug === '..' || !SAFE_NAME.test(slug)) {
    return { error: `id 的 skill 段不合法：${JSON.stringify(slug)}（小写字母数字与 . _ -，以字母数字开头，最长 64）` };
  }
  return { id: `${owner}/${repo}/${slug}`, owner, repo, slug };
}

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function normalizeRepo(raw: string): string | null {
  const match = REPO_LOOSE.exec(raw);
  if (!match) return null;
  return `${match[1]}/${match[2]}`;
}

/** `skills/pdf/SKILL.md` → `skills/pdf`：允许模型直接把正文头里的路径贴过来。 */
function normalizeGitPath(raw: string): string {
  const trimmed = raw.replace(/^\/+|\/+$/g, '');
  const withoutSkill = trimmed.replace(/\/?SKILL\.md$/i, '');
  return withoutSkill.replace(/^\/+|\/+$/g, '');
}

export function parseSource(args: Record<string, unknown>): ParseResult {
  const kindRaw = (str(args.source) || 'git').toLowerCase();
  const license = str(args.license);
  const base = license ? { license } : {};

  if (kindRaw === 'git') {
    const repoInput = str(args.repo);
    if (!repoInput) return { error: 'source=git 时 repo 必填，形如 owner/name（也接受 https://github.com/owner/name）。' };
    const repo = normalizeRepo(repoInput);
    if (!repo) return { error: `repo 不合规：${repoInput}。要 owner/name 形状。` };

    const ref = str(args.ref) || 'main';
    if (!REF_RE.test(ref)) return { error: `ref 不合规：${ref}。只允许字母数字与 . _ / -。` };

    const pathInput = str(args.path);
    if (!pathInput) return { error: 'source=git 时 path 必填，指向仓库内含 SKILL.md 的目录，如 skills/pdf。' };
    const path = normalizeGitPath(pathInput);
    if (!path) return { error: `path 不合规：${pathInput}。不能指向仓库根。` };
    if (!PATH_RE.test(path) || path.split('/').includes('..') || isAbsolute(path)) {
      return { error: `path 不合规：${pathInput}。要用仓库内相对路径，不能含 .. 或盘符。` };
    }
    return { spec: { kind: 'git', repo, ref, path, ...base } };
  }

  if (kindRaw === 'url') {
    const url = str(args.url);
    if (!url) return { error: 'source=url 时 url 必填。' };
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      return { error: `url 不合规：${url}` };
    }
    if (parsed.protocol !== 'https:') return { error: `只接受 https 直链，收到：${parsed.protocol}` };
    if (!TEXT_EXT.test(parsed.pathname)) {
      return { error: `url 指向的文件看起来不是文本（${parsed.pathname}）。要 .md / .txt / .json 这类。` };
    }
    return { spec: { kind: 'url', url: parsed.toString(), ...base } };
  }

  if (kindRaw === 'local') {
    const localPath = str(args.localPath);
    if (!localPath) return { error: 'source=local 时 localPath 必填，给本机绝对路径。' };
    if (!isAbsolute(localPath)) return { error: `localPath 必须是绝对路径：${localPath}` };
    return { spec: { kind: 'local', localPath, ...base } };
  }

  if (kindRaw === 'market') {
    const raw = str(args.id);
    if (!raw) return { error: 'source=market 时 id 必填，形如 owner/repo/skill（从 skillinstall_market_search 的结果里抄）。' };
    const parsed = parseMarketId(raw);
    if ('error' in parsed) return { error: parsed.error };
    return { spec: { kind: 'market', id: parsed.id, ...base } };
  }

  return { error: `source 只支持 git / url / local / market，收到：${kindRaw}` };
}

/** 给人看的一行来源描述，也进 `source.json`。 */
export function sourceLabel(source: SourceRecord): string {
  const parts: string[] = [];
  if (source.kind === 'git') parts.push(`git ${source.repo}@${source.ref}:${source.path}`);
  else if (source.kind === 'url') parts.push(`url ${source.url}`);
  else if (source.kind === 'local') parts.push(`本机 ${source.localPath}`);
  else if (source.kind === 'market') {
    const host = safeHost(source.marketBase);
    parts.push(`市场 ${source.id ?? '?'}${host ? `（${host}）` : ''}`);
  } else {
    // 未知 kind（清单可能来自更新版本）：保留可读信息，别落成 undefined。
    const where = source.repo ?? source.url ?? source.localPath ?? source.id ?? '';
    parts.push(`${String(source.kind)}${where ? ` ${where}` : ''}`);
  }
  if (source.commit) parts.push(`commit ${source.commit.slice(0, 12)}`);
  if (source.license) parts.push(`许可 ${source.license}`);
  return parts.join('｜');
}

function safeHost(base: string | undefined): string {
  if (!base) return '';
  try {
    return new URL(base).host;
  } catch {
    return '';
  }
}

/** 不传 name 时按来源猜一个：仓库目录末段 / url 文件名 / 本机目录名，再退回 SKILL.md 的 frontmatter。 */
export function deriveName(source: SourceSpec, files: readonly SkillFile[]): string | null {
  const pathCandidates: string[] = [];
  if (source.kind === 'git' && source.path) pathCandidates.push(source.path.split('/').pop() ?? '');
  if (source.kind === 'local' && source.localPath) {
    pathCandidates.push(source.localPath.split(/[\\/]/).filter(Boolean).pop() ?? '');
  }
  if (source.kind === 'url' && source.url) {
    const segments = new URL(source.url).pathname.split('/').filter(Boolean);
    const last = segments.pop() ?? '';
    // 直链指向 SKILL.md 时用上一段目录名，别把 skill 当名字
    pathCandidates.push(/^skill\.md$/i.test(last) ? (segments.pop() ?? '') : last.replace(/\.[^.]*$/, ''));
  }
  if (source.kind === 'market' && source.id) {
    pathCandidates.push(source.id.split('/').pop() ?? '');
  }

  for (const raw of pathCandidates) {
    const lower = raw.trim().toLowerCase();
    const cleaned = lower.replace(/[^a-z0-9._-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '');
    if (!/^[a-z0-9][a-z0-9._-]{0,63}$/.test(cleaned)) continue;
    // 路径名需要被改写的（含空格、中文等）一律让位给 frontmatter，别拿半截脏名字当安装名
    if (cleaned !== lower) continue;
    return cleaned;
  }

  const frontmatter = readFrontmatterName(files);
  if (!frontmatter) return null;
  const cleaned = frontmatter
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '');
  return /^[a-z0-9][a-z0-9._-]{0,63}$/.test(cleaned) ? cleaned : null;
}

/** 从 SKILL.md 的 frontmatter 里抠 `name:`；抠不到返回 null。 */
export function readFrontmatterName(files: readonly SkillFile[]): string | null {
  const skill = files.find((file) => /^SKILL\.md$/i.test(file.path)) ?? files[0];
  if (!skill) return null;
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(skill.text);
  const block = match ? match[1]! : skill.text.slice(0, 400);
  const name = /^name\s*:\s*(.+)$/m.exec(block);
  if (!name) return null;
  return name[1]!.trim().replace(/^["']|["']$/g, '') || null;
}

/** 只保留文本类文件；二进制与超大文件记进 skipped，由调用方拼进预览。 */
export function pickTextFiles(
  entries: ReadonlyArray<{ path: string; text: string }>,
  maxBytesPerFile: number,
): { files: SkillFile[]; skipped: string[] } {
  const files: SkillFile[] = [];
  const skipped: string[] = [];
  for (const entry of entries) {
    if (!TEXT_EXT.test(entry.path) && !/^SKILL\.md$/i.test(entry.path) && !/\.env\.example$/i.test(entry.path)) {
      skipped.push(`${entry.path}（非文本扩展名，未取）`);
      continue;
    }
    if (entry.text.includes('\0')) {
      skipped.push(`${entry.path}（二进制内容，未取）`);
      continue;
    }
    const bytes = Buffer.byteLength(entry.text, 'utf8');
    if (bytes > maxBytesPerFile) {
      skipped.push(`${entry.path}（${bytes} 字节，超过单文件上限 ${maxBytesPerFile}）`);
      continue;
    }
    files.push({ path: entry.path, bytes, text: entry.text });
  }
  return { files, skipped };
}

export { TEXT_EXT };
