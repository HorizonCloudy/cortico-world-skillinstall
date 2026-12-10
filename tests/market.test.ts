import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_MARKET_BASE,
  MAX_DOWNLOAD_BYTES,
  MAX_SEARCH_BYTES,
  fetchMarket,
  marketDownloadUrl,
  marketHost,
  marketSearchUrl,
  parseMarketBase,
  parseMarketSources,
  searchMarket,
} from '../src/market.ts';
import type { FetchOpts, LocalReadLimits } from '../src/types.ts';

const OPTS: FetchOpts = { timeoutMs: 5000, token: '' };
const LIMITS: LocalReadLimits = { maxFiles: 10, maxBytes: 1024 * 1024 };

function stubFetch(handler: (url: string) => Response | Promise<Response>): string[] {
  const seen: string[] = [];
  vi.stubGlobal('fetch', async (input: unknown) => {
    const url = String(input);
    seen.push(url);
    return handler(url);
  });
  return seen;
}

function json(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
    ...init,
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('市场基址与 URL', () => {
  it('只收 https，去尾斜杠，保留子路径', () => {
    expect(parseMarketBase(' https://skills.sh/ ')).toEqual({ base: 'https://skills.sh' });
    expect(parseMarketBase('https://mirror.example.com/market/')).toEqual({ base: 'https://mirror.example.com/market' });
  });

  it('http / userinfo / query / fragment 一律拒', () => {
    expect(parseMarketBase('http://skills.sh')).toEqual({ error: expect.stringContaining('https') });
    expect(parseMarketBase('https://user:pass@skills.sh')).toEqual({ error: expect.stringContaining('账号') });
    expect(parseMarketBase('https://skills.sh/?a=1')).toEqual({ error: expect.stringContaining('查询') });
    expect(parseMarketBase('https://skills.sh/#x')).toEqual({ error: expect.stringContaining('片段') });
    expect(parseMarketBase('not a url')).toEqual({ error: expect.stringContaining('不合规') });
  });

  it('搜索与下载 URL 逐段编码，不会拼出跳目录', () => {
    const search = new URL(marketSearchUrl(DEFAULT_MARKET_BASE, 'a b&c', 5));
    expect(search.origin).toBe('https://skills.sh');
    expect(search.pathname).toBe('/api/search');
    expect(search.searchParams.get('q')).toBe('a b&c');
    expect(search.searchParams.get('limit')).toBe('5');

    const download = marketDownloadUrl('https://mirror.example.com/m', 'anthropics/skills/pdf');
    expect(download).toBe('https://mirror.example.com/m/api/download/anthropics/skills/pdf');
    expect(marketHost('https://mirror.example.com/m')).toBe('mirror.example.com');
  });

  it('市场源列表按逗号/换行拆分，去空白去空项保序', () => {
    expect(parseMarketSources(' https://a.example , https://b.example\nhttps://c.example ,, ')).toEqual([
      'https://a.example',
      'https://b.example',
      'https://c.example',
    ]);
    expect(parseMarketSources('')).toEqual([]);
  });
});

describe('市场搜索', () => {
  it('合法条目留下，坏条目逐条丢弃并计数，按 limit 截断', async () => {
    const urls = stubFetch(() =>
      json({
        skills: [
          { id: 'anthropics/skills/pdf', source: 'anthropics/skills', skillId: 'pdf', name: 'pdf', installs: 248435 },
          { id: 'wrong/id', source: 'a/b', skillId: 'c', name: 'c', installs: 3 },
          { id: 'a/b/../evil', source: 'a/b', skillId: '../evil', name: 'evil', installs: 1 },
          { id: 'o/r/ok', source: 'o/r', skillId: 'ok', name: 'x'.repeat(500), installs: -2 },
          'not-an-object',
        ],
      }),
    );
    const result = await searchMarket(DEFAULT_MARKET_BASE, 'pdf', 10, OPTS);
    expect(urls[0]).toContain('https://skills.sh/api/search');
    expect(result.hits.map((hit) => hit.id)).toEqual(['anthropics/skills/pdf', 'o/r/ok']);
    expect(result.hits[1]?.name).toHaveLength(120);
    expect(result.hits[1]?.installs).toBe(0);
    expect(result.dropped).toBe(3);
  });

  it('limit 生效，搜索词去空白且截到 200 字', async () => {
    const urls = stubFetch(() =>
      json({ skills: Array.from({ length: 5 }, (_, i) => ({ id: `o/r/s${i}`, source: 'o/r', skillId: `s${i}`, name: `s${i}`, installs: i })) }),
    );
    const result = await searchMarket(DEFAULT_MARKET_BASE, `  ${'x'.repeat(300)}  `, 2, OPTS);
    expect(result.hits).toHaveLength(2);
    expect(new URL(urls[0]!).searchParams.get('q')).toHaveLength(200);
  });

  it('HTTP 错误与坏 JSON 都给人话错误', async () => {
    stubFetch(() => new Response('nope', { status: 502 }));
    await expect(searchMarket(DEFAULT_MARKET_BASE, 'x', 5, OPTS)).rejects.toThrow('HTTP 502');

    stubFetch(() => new Response('<html>', { status: 200 }));
    await expect(searchMarket(DEFAULT_MARKET_BASE, 'x', 5, OPTS)).rejects.toThrow('不是 JSON');

    stubFetch(() => json({ nope: [] }));
    await expect(searchMarket(DEFAULT_MARKET_BASE, 'x', 5, OPTS)).rejects.toThrow('缺 skills 数组');
  });

  it('响应过大时中断', async () => {
    stubFetch(() => json({ skills: [], pad: 'x'.repeat(MAX_SEARCH_BYTES + 1024) }));
    await expect(searchMarket(DEFAULT_MARKET_BASE, 'x', 5, OPTS)).rejects.toThrow('超过上限');
  });
});

describe('市场下载转成 FetchedSkill', () => {
  const payload = {
    files: [
      { path: 'SKILL.md', contents: '---\nname: pdf\n---\n# PDF' },
      { path: 'scripts/run.sh', contents: 'echo 1' },
      { path: 'bin.dat', contents: '\u0000\u0001' },
    ],
    hash: 'a'.repeat(64),
  };

  it('走同一份文本过滤，保留 marketHash', async () => {
    stubFetch(() => json(payload));
    const fetched = await fetchMarket({ kind: 'market', id: 'anthropics/skills/pdf', marketBase: DEFAULT_MARKET_BASE }, OPTS, LIMITS);
    expect(fetched.files.map((file) => file.path)).toEqual(['SKILL.md', 'scripts/run.sh']);
    expect(fetched.skipped.length).toBe(1);
    expect(fetched.marketHash).toBe('a'.repeat(64));
  });

  it('缺 marketBase 直接报错', async () => {
    await expect(fetchMarket({ kind: 'market', id: 'a/b/c' }, OPTS, LIMITS)).rejects.toThrow('marketSources');
  });

  it('远端给的路径在适配层就过路径闸（预览之前）', async () => {
    stubFetch(() => json({ files: [{ path: '../evil.md', contents: 'x' }, { path: 'C:/abs.md', contents: 'x' }] }));
    await expect(
      fetchMarket({ kind: 'market', id: 'a/b/c', marketBase: DEFAULT_MARKET_BASE }, OPTS, LIMITS),
    ).rejects.toThrow('跳出目录');
    stubFetch(() => json({ files: [{ path: 'C:/abs.md', contents: 'x' }] }));
    await expect(
      fetchMarket({ kind: 'market', id: 'a/b/c', marketBase: DEFAULT_MARKET_BASE }, OPTS, LIMITS),
    ).rejects.toThrow('绝对路径');
  });

  it('文件数与总体积超限整单拒绝', async () => {
    stubFetch(() =>
      json({ files: Array.from({ length: 4 }, (_, i) => ({ path: `f${i}.md`, contents: 'x' })) }),
    );
    await expect(
      fetchMarket({ kind: 'market', id: 'a/b/c', marketBase: DEFAULT_MARKET_BASE }, OPTS, { maxFiles: 3, maxBytes: LIMITS.maxBytes }),
    ).rejects.toThrow('文件数超限');

    stubFetch(() => json({ files: [{ path: 'big.md', contents: 'x'.repeat(2048) }] }));
    await expect(
      fetchMarket({ kind: 'market', id: 'a/b/c', marketBase: DEFAULT_MARKET_BASE }, OPTS, { maxFiles: 10, maxBytes: 1024 }),
    ).rejects.toThrow('体积超限');
  });

  it('下载响应有硬上限（含 content-length 预检）', async () => {
    stubFetch(() => new Response('{}', { status: 200, headers: { 'content-length': String(MAX_DOWNLOAD_BYTES + 1) } }));
    await expect(
      fetchMarket({ kind: 'market', id: 'a/b/c', marketBase: DEFAULT_MARKET_BASE }, OPTS, LIMITS),
    ).rejects.toThrow('过大');

    stubFetch(() => json({ files: [], pad: 'x'.repeat(MAX_DOWNLOAD_BYTES + 1024) }));
    await expect(
      fetchMarket({ kind: 'market', id: 'a/b/c', marketBase: DEFAULT_MARKET_BASE }, OPTS, LIMITS),
    ).rejects.toThrow('超过上限');
  });

  it('重复路径去重并记录，空包拒绝', async () => {
    stubFetch(() =>
      json({
        files: [
          { path: 'SKILL.md', contents: 'first' },
          { path: 'SKILL.md', contents: 'second' },
        ],
      }),
    );
    const fetched = await fetchMarket({ kind: 'market', id: 'a/b/c', marketBase: DEFAULT_MARKET_BASE }, OPTS, LIMITS);
    expect(fetched.files).toHaveLength(1);
    expect(fetched.files[0]?.text).toBe('second');
    expect(fetched.skipped.join()).toContain('重复路径');

    stubFetch(() => json({ files: [] }));
    await expect(
      fetchMarket({ kind: 'market', id: 'a/b/c', marketBase: DEFAULT_MARKET_BASE }, OPTS, LIMITS),
    ).rejects.toThrow('空');
  });
});
