/**
 * 技能市场适配层：skills.sh 兼容 HTTP API。
 *
 * 协议只有两个端点（基址可配，见 `worlds.skillinstall.marketSources`）：
 * - `GET <base>/api/search?q=<query>&limit=<n>` → `{ skills: [{ id, source, skillId, name, installs }] }`
 * - `GET <base>/api/download/<owner>/<repo>/<slug>` → `{ files: [{ path, contents }], hash? }`
 *
 * 这里只做「取回 + 校验 + 限量」，不认识任何厂商的其余字段；安装仍走 install.ts 的同一条管道。
 * 市场内容是第三方数据：路径先过路径闸，条目逐条校验，坏条目丢弃计数，响应体有硬上限。
 * `hash` 是市场给的不透明指纹（算法未公开），只原样记录，**不是完整性证明**。
 */
import { request } from './http.ts';
import { assertSafeRelPath } from './paths.ts';
import { parseMarketId, pickTextFiles } from './source.ts';
import { MAX_FILE_BYTES } from './fetch-git.ts';
import type {
  FetchedSkill,
  FetchOpts,
  LocalReadLimits,
  MarketHit,
  MarketSearchResult,
  SourceSpec,
} from './types.ts';

export const DEFAULT_MARKET_BASE = 'https://skills.sh';
/** 搜索响应的硬上限。 */
export const MAX_SEARCH_BYTES = 512 * 1024;
/** 下载响应的硬上限（独立于 maxBytes；更大的 skill 请改走 git / url 来源）。 */
export const MAX_DOWNLOAD_BYTES = 4 * 1024 * 1024;
/** 搜索响应里最多处理多少条，防坏市场塞百万条。 */
export const MAX_MARKET_ENTRIES = 500;
/** 一次搜索最多返回多少条。 */
export const MAX_MARKET_RESULTS = 50;
/** 搜索词长度上限。 */
export const MAX_QUERY_CHARS = 200;
/** 单条市场结果名字的展示上限。 */
export const MAX_HIT_NAME_CHARS = 120;

type BaseOk = { base: string };
type BaseError = { error: string };

/** 校验市场基址：只收 https，不收账号/查询/片段，去掉尾斜杠。 */
export function parseMarketBase(raw: string): BaseOk | BaseError {
  const text = raw.trim();
  if (!text) return { error: 'marketBase 为空' };
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return { error: `marketBase 不合规：${text}` };
  }
  if (url.protocol !== 'https:') return { error: `marketBase 只接受 https：${text}` };
  if (url.username || url.password) return { error: 'marketBase 不能带账号密码' };
  if (url.search) return { error: 'marketBase 不能带查询串' };
  if (url.hash) return { error: 'marketBase 不能带片段' };
  const path = url.pathname.replace(/\/+$/, '');
  return { base: `${url.origin}${path}` };
}

export function marketHost(base: string): string {
  try {
    return new URL(base).host;
  } catch {
    return '';
  }
}

/** 市场源列表：逗号或换行分隔，去空白去空项，保序。 */
export function parseMarketSources(raw: string): string[] {
  return raw
    .split(/[,\n]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

/** 市场基址拼出的搜索地址：query 走 searchParams，limit 夹到 1..MAX。 */
export function marketSearchUrl(base: string, query: string, limit: number): string {
  const url = new URL(base);
  url.pathname = `${url.pathname.replace(/\/+$/, '')}/api/search`;
  url.searchParams.set('q', query.slice(0, MAX_QUERY_CHARS));
  url.searchParams.set('limit', String(Math.min(MAX_MARKET_RESULTS, Math.max(1, Math.trunc(limit)))));
  return url.toString();
}

/** 市场基址拼出的下载地址：id 逐段 encode，绝不会拼出 `..` 段。 */
export function marketDownloadUrl(base: string, id: string): string {
  const parsed = parseMarketId(id);
  if ('error' in parsed) throw new Error(parsed.error);
  const url = new URL(base);
  const segments = [parsed.owner, parsed.repo, parsed.slug].map(encodeURIComponent).join('/');
  url.pathname = `${url.pathname.replace(/\/+$/, '')}/api/download/${segments}`;
  return url.toString();
}

/** 带字节上限地读响应体：先看 content-length，再流式累计，超限即断。 */
async function readCapped(res: Response, max: number): Promise<string> {
  const declared = Number(res.headers.get('content-length') ?? '');
  if (Number.isFinite(declared) && declared > max) {
    throw new Error(`市场响应过大：声明 ${declared} 字节 > 上限 ${max}`);
  }
  if (!res.body) return '';
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let out = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel().catch(() => {});
      throw new Error(`市场响应超过上限 ${max} 字节，已中断`);
    }
    out += decoder.decode(value, { stream: true });
  }
  return out + decoder.decode();
}

async function readJson(res: Response, max: number, what: string): Promise<unknown> {
  const text = await readCapped(res, max);
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`${what}返回的不是 JSON（${text.slice(0, 80)}…）`);
  }
}

/** 校验一条搜索结果；形状不对返回 null（由调用方计数丢弃）。 */
function asHit(item: unknown): MarketHit | null {
  if (!item || typeof item !== 'object') return null;
  const node = item as Record<string, unknown>;
  const source = typeof node.source === 'string' ? node.source.trim() : '';
  const skillId = typeof node.skillId === 'string' ? node.skillId.trim() : '';
  const id = typeof node.id === 'string' ? node.id.trim() : '';
  const name = typeof node.name === 'string' ? node.name.trim() : '';
  if (!source || !skillId || !id) return null;
  // id 必须与 source/skillId 自洽，否则安装参数和展示会对不上。
  if (id !== `${source}/${skillId}`) return null;
  const parsed = parseMarketId(id);
  if ('error' in parsed) return null;
  const installsRaw = node.installs;
  const installs =
    typeof installsRaw === 'number' && Number.isFinite(installsRaw) && installsRaw > 0 ? Math.trunc(installsRaw) : 0;
  const display = (name || skillId).slice(0, MAX_HIT_NAME_CHARS);
  return { id: parsed.id, source, skillId, name: display, installs };
}

/** 搜索市场：只留合法条目，坏条目计数丢弃，最多返回 limit 条。 */
export async function searchMarket(
  base: string,
  query: string,
  limit: number,
  opts: FetchOpts,
): Promise<MarketSearchResult> {
  const q = query.trim().slice(0, MAX_QUERY_CHARS);
  if (!q) throw new Error('搜索词不能为空');
  const url = marketSearchUrl(base, q, limit);
  const res = await request(url, opts, 'application/json');
  if (!res.ok) throw new Error(`市场搜索失败：HTTP ${res.status}（${marketHost(base)}）`);
  const body = await readJson(res, MAX_SEARCH_BYTES, '市场搜索');
  const list = (body as { skills?: unknown } | null)?.skills;
  if (!Array.isArray(list)) throw new Error('市场返回格式不对：缺 skills 数组');

  const cap = Math.min(MAX_MARKET_RESULTS, Math.max(1, Math.trunc(limit)));
  const hits: MarketHit[] = [];
  let dropped = 0;
  for (const item of list.slice(0, MAX_MARKET_ENTRIES)) {
    const hit = asHit(item);
    if (!hit) {
      dropped += 1;
      continue;
    }
    hits.push(hit);
    if (hits.length >= cap) break;
  }
  return { hits, dropped };
}

/** 取市场快照并转成 `FetchedSkill`：路径先过闸，文件数与体积受限，文本才留下。 */
export async function fetchMarket(
  spec: SourceSpec & { id: string },
  opts: FetchOpts,
  limits: LocalReadLimits,
): Promise<FetchedSkill> {
  const base = spec.marketBase?.trim();
  if (!base) throw new Error('市场基址缺失：worlds.skillinstall.marketSources 未配置');
  const url = marketDownloadUrl(base, spec.id);
  const res = await request(url, opts, 'application/json');
  if (!res.ok) throw new Error(`市场下载失败：HTTP ${res.status}（${spec.id}）`);
  const body = await readJson(res, MAX_DOWNLOAD_BYTES, '市场下载');
  const node = body as { files?: unknown; hash?: unknown } | null;
  if (!Array.isArray(node?.files)) throw new Error('市场下载返回格式不对：缺 files 数组');

  const raw = new Map<string, string>();
  const skipped: string[] = [];
  let total = 0;
  for (const entry of node.files) {
    if (!entry || typeof entry !== 'object') {
      skipped.push('坏条目（不是对象）');
      continue;
    }
    const item = entry as { path?: unknown; contents?: unknown };
    const path = typeof item.path === 'string' ? item.path.trim() : '';
    const contents = typeof item.contents === 'string' ? item.contents : '';
    if (!path || !contents) {
      skipped.push(`${path || '(无路径)'}（路径或内容为空）`);
      continue;
    }
    // 远端给的路径在预览之前就过闸，不把校验留给 apply。
    assertSafeRelPath(path);
    if (raw.has(path)) skipped.push(`${path}（重复路径，保留后一份）`);
    total += Buffer.byteLength(contents, 'utf8') - (raw.has(path) ? Buffer.byteLength(raw.get(path) as string, 'utf8') : 0);
    if (total > limits.maxBytes) {
      throw new Error(`市场包体积超限：> ${limits.maxBytes} 字节（可调 worlds.skillinstall.maxBytes）`);
    }
    raw.set(path, contents);
    if (raw.size > limits.maxFiles) {
      throw new Error(`市场包文件数超限：> ${limits.maxFiles} 个（可调 worlds.skillinstall.maxFiles）`);
    }
  }
  if (raw.size === 0) throw new Error('市场包是空的：没有可写入的文件');

  const picked = pickTextFiles(
    [...raw.entries()].map(([path, text]) => ({ path, text })),
    MAX_FILE_BYTES,
  );
  if (picked.files.length === 0) throw new Error('市场包里没有可写入的文本文件');

  const hash = typeof node.hash === 'string' ? node.hash.trim().slice(0, 128) : '';
  return {
    files: picked.files,
    skipped: [...skipped, ...picked.skipped],
    ...(hash ? { marketHash: hash } : {}),
  };
}
