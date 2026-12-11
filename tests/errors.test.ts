import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * v0.7.0 红阶段：ENV_PROMPT.md 的「报错 → 下一步」精简索引。
 *
 * 本文件只读 src/ENV_PROMPT.md 文本，不 import 被测代码：
 * 契约必改 3 要求测试锚在契约行为（文案语义 / 编号条目数 / 占位符面 / 文案来源），
 * 不锚实现细节（不钉字面标点、不钉整句）。dev 按方案 §四 落表后本站转绿。
 *
 * 关于区块：如实现未用注释区块，dev 应加区块而非改测试。
 * 区块把「索引表」与「表外说明」分开，是「≤6 条」稳定计数口径的前提
 * （contract-approval.json verdict E 条 / 必改 3）。
 */
const ENV_PROMPT_PATH = fileURLToPath(new URL('../src/ENV_PROMPT.md', import.meta.url));
const text = readFileSync(ENV_PROMPT_PATH, 'utf8');

const BLOCK_RE = /<!--\s*error-index\s*>([\s\S]*?)<!--\s*\/\s*error-index\s*>/;
const errorIndexBlock = (): string => text.match(BLOCK_RE)?.[1] ?? '';

/** 现有 envPromptVars 提供的全部键（world.ts envPromptVars / promptDocs.vars）。 */
const KNOWN_ENV_KEYS = new Set([
  'skillinstall.status',
  'skillinstall.targetDir',
  'skillinstall.installed',
  'skillinstall.sources',
  'skillinstall.scan',
  'skillinstall.experience',
  'skillinstall.experiencePrune',
  // v0.8.0 市场：只回开关状态与主机名，不含市场正文。
  'skillinstall.market',
  // v0.8.0 技能名前缀：有上限的短列表，不含描述或正文。
  'skillinstall.skills',
]);

describe('ENV_PROMPT.md 报错 → 下一步精简索引（v0.7.0 · 红阶段）', () => {
  it('有「报错 → 下一步」语义标题（不钉标点、允许两种语序）', () => {
    // 语义匹配：「报错/错误/失败」与「下一步」在短窗口内共现即可；
    // → / -> / ： / 括号写法都算过。当前 11 行文件无「下一步」→ 必红。
    expect(text).toMatch(/(?:报错|错误|失败)[\s\S]{0,24}下一步|下一步[\s\S]{0,24}(?:报错|错误|失败)/);
  });

  it('索引表包在 <!-- error-index --> 注释区块内', () => {
    // 如实现未用区块，dev 应加区块而非改测试（见文件头说明）。
    expect(text).toMatch(BLOCK_RE);
  });

  it('区块内编号条目 > 0 且 ≤ 6 条（按 /^\\d+\\./gm 计，非文件总行数）', () => {
    // 计数口径按 verdict E 条：编号条目，不是总行数；表外加说明不得误红。
    const count = (errorIndexBlock().match(/^\d+\./gm) ?? []).length;
    expect(count).toBeGreaterThan(0);
    expect(count).toBeLessThanOrEqual(6);
  });

  it('含「以工具回执为准」语义句（不钉字面「以回执为准」）', () => {
    // 契约必改 3：方案 §四:31 真实文案是「以工具回执为准」，§六:43 的
    // 「以回执为准」不是其连续子串；字面 toContain 必红，故用语义正则。
    expect(text).toMatch(/以(?:工具)?回执为准/);
  });

  it('6 类索引关键字都在区块内（语义子串，不钉整句）', () => {
    const block = errorIndexBlock();
    const keywords: [label: string, re: RegExp][] = [
      ['写入闸 allowModelWrite', /allowModelWrite/],
      ['经验闸 allowExperience', /allowExperience(?!Purge)/],
      ['物理删闸 allowExperiencePurge', /allowExperiencePurge/],
      ['合并/退休 organize', /organize/],
      ['体检 audit', /audit/],
      ['宿主取消 cancel', /cancel|取消/],
    ];
    for (const [label, re] of keywords) {
      expect(block, label).toMatch(re);
    }
  });

  it('整文占位符只引用已知 envPromptVars 键（新增表不得引入 {{未知键}}）', () => {
    // 占位符面是契约门禁（方案 §三:20：vars / envPromptVars 不改）。
    // {{...}} 允许 cortico template.ts:9 的 |filter 写法，先剥掉再比对键名。
    const names = [...text.matchAll(/\{\{([^}]+)\}\}/g)].map(
      (m) => (m[1] ?? '').split('|')[0]?.trim() ?? '',
    );
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) {
      expect(KNOWN_ENV_KEYS.has(name), `${name} 必须是已知 envPromptVars 键`).toBe(true);
    }
  });

  it('区块内无第三方专有错误码 WORKSPACE_（自家固定文案）', () => {
    // 契约必改 4：表不得夹带第三方原文；WORKSPACE_ 是 AGPL 灵感源的专有错误码前缀。
    expect(errorIndexBlock()).not.toContain('WORKSPACE_');
  });
});
