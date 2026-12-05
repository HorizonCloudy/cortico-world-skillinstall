/**
 * 联网底座：超时、宿主取消、限流提示。纯传输层，不认识任何来源形状。
 */
import type { FetchOpts } from './types.ts';

export const USER_AGENT = 'cortico-world-skillinstall';

export async function request(url: string, opts: FetchOpts, accept: string): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(1000, opts.timeoutMs));
  const onAbort = (): void => controller.abort();
  opts.signal?.addEventListener('abort', onAbort, { once: true });
  try {
    const headers: Record<string, string> = { accept, 'user-agent': USER_AGENT };
    if (url.includes('api.github.com')) headers['x-github-api-version'] = '2022-11-28';
    if (opts.token && url.includes('api.github.com')) headers.authorization = `Bearer ${opts.token}`;
    return await fetch(url, { headers, signal: controller.signal });
  } catch (error) {
    if (controller.signal.aborted && !opts.signal?.aborted) {
      throw new Error(`请求超时（${opts.timeoutMs}ms）：${url}`);
    }
    throw error;
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener('abort', onAbort);
  }
}

export function statusError(res: Response, url: string): string {
  const remaining = res.headers.get('x-ratelimit-remaining');
  const suffix = remaining === '0' ? '，匿名限流已用尽（60 次/小时），配 GITHUB_TOKEN 可到 5000' : '';
  return `GitHub 返回 ${res.status}${suffix}：${url}`;
}
