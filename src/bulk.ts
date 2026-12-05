/**
 * 批量编排层：把「一次处理多个技能」拆成「逐条调用单条实现」。
 *
 * 有意不复用文件系统细节、也不再写一遍挪目录的逻辑——面板上的「批量停用」与每行那个
 * 「停用」必须行为一模一样，包括失败原因文案、清单改动、回收站语义。代价是每条各读写
 * 一次清单（一个几十行的小 JSON），比 100 次 rename 便宜得多，换来的是一致性。
 *
 * 单条失败不中断整批：结果逐条回传，谁成了谁没成一目了然。
 */
import { removeSkill, type InstallContext } from './install.ts';
import { SAFE_NAME } from './paths.ts';
import { adoptSkill, setSkillEnabled } from './skills.ts';
import { pruneTrash } from './trash.ts';

/** 一次批量的硬上限：再多就该写脚本，不该让模型一口气挪 500 个目录。 */
export const MAX_BULK = 100;

export type BulkAction = 'enable' | 'disable' | 'adopt' | 'remove';

export const BULK_ACTIONS: readonly BulkAction[] = ['enable', 'disable', 'adopt', 'remove'];

export function isBulkAction(value: unknown): value is BulkAction {
  return typeof value === 'string' && (BULK_ACTIONS as readonly string[]).includes(value);
}

export interface BulkItemResult {
  name: string;
  ok: boolean;
  /** 人话：做成了什么，或为什么没做成。 */
  detail: string;
}

export interface BulkResult {
  action: BulkAction;
  ok: number;
  failed: number;
  items: BulkItemResult[];
}

/** 「没挪但也没错」的两种情形：磁盘已是目标状态、或只对齐了清单。 */
const NEUTRAL_REASON = /已经是这个状态|只更新了清单/;

/**
 * 规整名字列表：去空白、去重、校验形状、卡上限。
 * 只要有一个名字形状不合法就整批拒——批量操作里夹带一个 `../` 比整批失败危险得多。
 */
export function normalizeBulkNames(raw: unknown): { names: string[]; error?: string } {
  if (!Array.isArray(raw)) return { names: [], error: 'names 必须是字符串数组。' };

  const names: string[] = [];
  const seen = new Set<string>();
  const bad: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') {
      bad.push(String(item));
      continue;
    }
    const name = item.trim();
    if (!name || seen.has(name)) continue;
    seen.add(name);
    if (!SAFE_NAME.test(name)) {
      bad.push(name);
      continue;
    }
    names.push(name);
  }

  if (bad.length > 0) {
    const preview = bad.slice(0, 5).join(', ');
    const more = bad.length > 5 ? ` 等 ${bad.length} 个` : '';
    return { names: [], error: `这些名字不合法（只允许小写字母数字与 . _ -，最长 64）：${preview}${more}` };
  }
  if (names.length === 0) return { names: [], error: '没给要处理的技能名。' };
  if (names.length > MAX_BULK) {
    return { names: [], error: `一次最多 ${MAX_BULK} 个，收到 ${names.length} 个。` };
  }
  return { names };
}

async function runOne(ctx: InstallContext, action: BulkAction, name: string): Promise<BulkItemResult> {
  try {
    if (action === 'enable' || action === 'disable') {
      const enabled = action === 'enable';
      const result = await setSkillEnabled(ctx, name, enabled);
      const ok = result.moved || !result.reason || NEUTRAL_REASON.test(result.reason);
      const detail = result.moved
        ? enabled
          ? '已启用'
          : '已停用'
        : (result.reason ?? '已是目标状态');
      return { name, ok, detail };
    }

    if (action === 'adopt') {
      const result = await adoptSkill(ctx, name);
      if ('error' in result) return { name, ok: false, detail: result.error };
      const suffix = result.entry.disabled ? '（停用中）' : '';
      return { name, ok: true, detail: `${result.files} 个文件 ${result.bytes} 字节${suffix}` };
    }

    // remove：逐条不 prune，整批结束后统一清一次回收站
    const result = await removeSkill(ctx, name, { prune: false });
    const detail = result.removed ? (result.reason ?? '已进回收站') : (result.reason ?? '卸载失败');
    return { name, ok: result.removed, detail };
  } catch (error) {
    return { name, ok: false, detail: error instanceof Error ? error.message : String(error) };
  }
}

/** 依次处理每个名字，单条抛错只记进该条结果，不中断整批。 */
export async function runBulk(
  ctx: InstallContext,
  action: BulkAction,
  names: readonly string[],
): Promise<BulkResult> {
  const items: BulkItemResult[] = [];
  for (const name of names) {
    items.push(await runOne(ctx, action, name));
  }

  const ok = items.filter((item) => item.ok).length;
  const result: BulkResult = { action, ok, failed: items.length - ok, items };

  if (action === 'remove' && ok > 0) {
    // 统一清一次；清失败不影响已经搬走的目录，只丢一个「清了几份」的读数
    try {
      await pruneTrash(ctx.deps, ctx.dataDir, ctx.trashKeep);
    } catch {
      // 忽略：回收站清理是尽力而为
    }
  }
  return result;
}

/** 一行摘要，工具与面板共用一套口径。 */
export function summarizeBulk(result: BulkResult): string {
  const verb =
    result.action === 'enable'
      ? '启用'
      : result.action === 'disable'
        ? '停用'
        : result.action === 'adopt'
          ? '纳管'
          : '卸载';
  const failed = result.items.filter((item) => !item.ok);
  const head = `批量${verb}：成功 ${result.ok} 个${result.failed > 0 ? `，失败 ${result.failed} 个` : ''}。`;
  if (failed.length === 0) return head;
  const lines = failed.slice(0, 10).map((item) => `- ${item.name}：${item.detail}`);
  if (failed.length > 10) lines.push(`- 另有 ${failed.length - 10} 个失败`);
  return [head, ...lines].join('\n');
}
