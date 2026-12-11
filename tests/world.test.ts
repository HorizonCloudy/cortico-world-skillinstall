import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ToolCallContext } from 'cortico/core/types.ts';
import { dryMountWorld } from 'cortico/extensions/dry-mount.ts';
import { SKILLINSTALL_DEFAULTS, type SkillinstallConfig } from '../src/config.ts';
import { SKILLINSTALL } from '../src/definition.ts';
import type { MarketHit, SkillFile } from '../src/types.ts';
import { SkillinstallWorld } from '../src/world.ts';
import { createFakeInstallDeps, gitKey, norm, type FakeInstallOptions } from './helpers/fake-deps.ts';
import { FakeHost } from './helpers/fake-host.ts';

const CALL = {} as ToolCallContext;
const GIT_ARGS = { source: 'git', repo: 'o/r', ref: 'main', path: 'skills/pdf' };

const FILES: SkillFile[] = [
  { path: 'SKILL.md', text: '---\nname: pdf\ndescription: Fill PDF forms.\n---\n# PDF', bytes: 58 },
];

let scratchDir: string;
beforeEach(() => {
  scratchDir = mkdtempSync(join(tmpdir(), 'skillinstall-'));
});
afterEach(() => rmSync(scratchDir, { recursive: true, force: true }));

function makeWorld(overrides: Partial<SkillinstallConfig> = {}, withSource = true, extra: FakeInstallOptions = {}) {
  const cfg: SkillinstallConfig = { ...SKILLINSTALL_DEFAULTS(), enabled: true, ...overrides };
  const deps = createFakeInstallDeps({
    ...(withSource
      ? { git: { [gitKey('o/r', 'main', 'skills/pdf')]: FILES }, local: { 'C:/src/pdf': FILES } }
      : {}),
    ...extra,
  });
  const world = new SkillinstallWorld({ cfg, timezone: 'Asia/Shanghai', dataDir: 'C:/data', botDir: 'C:/deploy', deps });
  return { world, deps, cfg };
}

const tool = (world: SkillinstallWorld, name: string) => world.tools().find((t) => t.name === name)!.handler;

describe('技能管理器 World', () => {
  it('干装载不报失败', async () => {
    const report = await dryMountWorld(SKILLINSTALL, { scratchDir });
    expect(report.failures).toEqual([]);
  });

  // v0.6.0 契约同步：工具面由 11 个扩到 13 个（新增经验净化 / 进化两工具），本用例的完整清单随之补全，
  // 语义强度不变（顺序 + 全量 + 前缀合规）。与下方「tools() 从 8 个变 13 个」用例并存，保留历史锚点。
  it('全部 14 个工具都在 skillinstall_ 前缀下', () => {
    const { world } = makeWorld();
    const names = world.tools().map((t) => t.name);
    expect(names).toEqual([
      'skillinstall_preview',
      'skillinstall_install',
      'skillinstall_list',
      'skillinstall_remove',
      'skillinstall_scan',
      'skillinstall_adopt',
      'skillinstall_toggle',
      'skillinstall_bulk',
      'skillinstall_experience_note',
      'skillinstall_experience_list',
      'skillinstall_experience_organize',
      'skillinstall_experience_prune',
      'skillinstall_experience_promote',
      'skillinstall_market_search',
    ]);
    for (const name of names) expect(name).toMatch(/^skillinstall_/);
  });

  it('默认写开关关着：install 被拒且不取远端、不写盘', async () => {
    const { world, deps } = makeWorld();
    const host = new FakeHost();
    await world.start(host);
    const text = await tool(world, 'skillinstall_install')(GIT_ARGS, CALL);

    expect(text).toContain('已被配置关闭');
    expect(deps.calls.git).toBe(0);
    expect(deps.files.size).toBe(0);
    expect(host.events).toHaveLength(0);
  });

  it('打开写开关后能装任意 git 来源，并推 installed 事件（flush）', async () => {
    const { world, deps } = makeWorld({ allowModelWrite: true });
    const host = new FakeHost();
    await world.start(host);

    const text = await tool(world, 'skillinstall_install')(GIT_ARGS, CALL);
    expect(text).toContain('已安装 pdf');
    expect(text).toContain('git o/r@main:skills/pdf');
    expect([...deps.files.keys()].some((p) => p.endsWith('/pdf/SKILL.md'))).toBe(true);
    expect(host.events.map((e) => e.type)).toEqual(['skillinstall.installed']);
    expect(host.pushOpts[0]?.trigger).toBe('flush');
    expect(host.events[0]?.origin).toBe('internal');

    expect(await tool(world, 'skillinstall_list')({}, CALL)).toContain('pdf | git o/r@main:skills/pdf');
  });

  it('本机导入默认关着，local 来源被拒', async () => {
    const { world } = makeWorld({ allowModelWrite: true });
    await world.start(new FakeHost());
    const text = await tool(world, 'skillinstall_preview')({ source: 'local', localPath: 'C:/src/pdf' }, CALL);
    expect(text).toContain('本机导入已被配置关闭');
  });

  it('打开本机导入后 local 来源可用', async () => {
    const { world } = makeWorld({ allowModelWrite: true, allowLocalImport: true });
    await world.start(new FakeHost());
    const text = await tool(world, 'skillinstall_preview')({ source: 'local', localPath: 'C:/src/pdf' }, CALL);
    expect(text).toContain('预览：pdf');
    expect(text).toContain('本机 C:/src/pdf');
  });

  it('参数不全时回人话，不抛', async () => {
    const { world } = makeWorld({ allowModelWrite: true });
    await world.start(new FakeHost());
    expect(await tool(world, 'skillinstall_preview')({ source: 'git', repo: 'o/r' }, CALL)).toContain('path 必填');
    expect(await tool(world, 'skillinstall_preview')({ source: 'url' }, CALL)).toContain('url 必填');
  });

  it('安装失败推 failed 事件并回执原因', async () => {
    const { world } = makeWorld({ allowModelWrite: true }, false);
    const host = new FakeHost();
    await world.start(host);
    const text = await tool(world, 'skillinstall_install')(GIT_ARGS, CALL);
    expect(text).toContain('安装失败');
    expect(host.events.map((e) => e.type)).toEqual(['skillinstall.failed']);
  });

  it('写开关关着时 remove 也被拒', async () => {
    const { world } = makeWorld();
    await world.start(new FakeHost());
    expect(await tool(world, 'skillinstall_remove')({ name: 'pdf' }, CALL)).toContain('不能卸载');
  });

  it('环境提示词体现开关、目录与已装数', async () => {
    const { world } = makeWorld({ allowModelWrite: true, targetDir: 'deploy/skills' });
    await world.start(new FakeHost());
    const vars = world.envPromptVars();
    expect(vars['skillinstall.status']).toContain('写入已开启');
    expect(vars['skillinstall.targetDir']).toBe('deploy/skills');
    expect(vars['skillinstall.installed']).toBe('0 个已装');
    expect(vars['skillinstall.sources']).toContain('本机导入关');
  });

  it('装完后 envPromptVars 的已装数会更新', async () => {
    const { world } = makeWorld({ allowModelWrite: true });
    await world.start(new FakeHost());
    await tool(world, 'skillinstall_install')(GIT_ARGS, CALL);
    expect(world.envPromptVars()['skillinstall.installed']).toBe('1 个已装');
  });

  it('写开关关着时预览仍可用（只读）', async () => {
    const { world } = makeWorld();
    await world.start(new FakeHost());
    const text = await tool(world, 'skillinstall_preview')(GIT_ARGS, CALL);
    expect(text).toContain('预览：pdf');
    expect(text).toContain('文件：1 个');
  });
});

describe('技能管理器 面板数据面', () => {
  const PANEL = 'manage';

  it('state 报出两个闸、目标目录与空清单', async () => {
    const { world } = makeWorld();
    await world.start(new FakeHost());
    const state = await world.invoke(PANEL, 'state', []);
    expect(state).toMatchObject({
      allowModelWrite: false,
      allowLocalImport: false,
      targetDir: 'skills',
      installed: [],
      totalBytes: 0,
    });
  });

  it('preview 只回清单不回正文，且写闸关着也能用', async () => {
    const { world, deps } = makeWorld();
    await world.start(new FakeHost());
    const view = (await world.invoke(PANEL, 'preview', [GIT_ARGS])) as {
      name: string;
      files: { path: string; bytes: number }[];
      bytes: number;
      sourceLabel: string;
    };
    expect(view.name).toBe('pdf');
    expect(view.files).toEqual([{ path: 'SKILL.md', bytes: 58 }]);
    expect(view.bytes).toBe(58);
    expect(view.sourceLabel).toContain('o/r');
    // 正文不进面板返回值：面板只要清单。
    expect(JSON.stringify(view)).not.toContain('Fill PDF forms');
    expect(deps.calls.git).toBe(1);
  });

  it('install 过 allowModelWrite 闸：关着时抛错且不取远端', async () => {
    const { world, deps } = makeWorld();
    await world.start(new FakeHost());
    await expect(world.invoke(PANEL, 'install', [GIT_ARGS])).rejects.toThrow('已被配置关闭');
    expect(deps.calls.git).toBe(0);
  });

  it('install 开着时写入并回带新 state', async () => {
    const { world } = makeWorld({ allowModelWrite: true });
    await world.start(new FakeHost());
    const result = (await world.invoke(PANEL, 'install', [GIT_ARGS])) as {
      name: string;
      written: number;
      state: { installed: { name: string }[]; totalBytes: number };
    };
    expect(result.name).toBe('pdf');
    expect(result.written).toBe(1);
    expect(result.state.installed.map((e) => e.name)).toEqual(['pdf']);
    expect(result.state.totalBytes).toBe(58);
  });

  it('local 来源仍受 allowLocalImport 闸约束', async () => {
    const { world } = makeWorld();
    await world.start(new FakeHost());
    await expect(world.invoke(PANEL, 'preview', [{ source: 'local', localPath: 'C:/src/pdf' }])).rejects.toThrow(
      '本机导入已被配置关闭',
    );
  });

  it('remove 关闸被拒，开闸后卸进回收站', async () => {
    const { world } = makeWorld({ allowModelWrite: true });
    await world.start(new FakeHost());
    await world.invoke(PANEL, 'install', [GIT_ARGS]);
    const result = (await world.invoke(PANEL, 'remove', ['pdf'])) as {
      removed: boolean;
      trash?: string;
      state: { installed: unknown[] };
    };
    expect(result.removed).toBe(true);
    expect(result.trash).toContain('skillinstall-trash');
    expect(result.state.installed).toEqual([]);

    const { world: closed } = makeWorld({ allowModelWrite: false });
    await closed.start(new FakeHost());
    await expect(closed.invoke(PANEL, 'remove', ['pdf'])).rejects.toThrow('已被配置关闭');
  });

  it('scan 列出磁盘上的技能，未纳管的能纳管再启停', async () => {
    const { world, deps } = makeWorld({ allowModelWrite: true });
    deps.files.set(norm('C:/deploy/skills/extra/SKILL.md'), '---\nname: extra\ndescription: 手装的\n---');
    await world.start(new FakeHost());

    const scan = (await world.invoke(PANEL, 'scan', [])) as {
      items: { name: string; managed: boolean; disabled: boolean }[];
      unmanaged: number;
    };
    expect(scan.items).toEqual([expect.objectContaining({ name: 'extra', managed: false, disabled: false })]);
    expect(scan.unmanaged).toBe(1);

    const adopted = (await world.invoke(PANEL, 'adopt', [{ name: 'extra' }])) as {
      files: number;
      state: { installed: { name: string; disabled: boolean }[] };
    };
    expect(adopted.files).toBe(1);
    expect(adopted.state.installed).toEqual([expect.objectContaining({ name: 'extra', disabled: false })]);

    const off = (await world.invoke(PANEL, 'toggle', [{ name: 'extra', enabled: false }])) as {
      enabled: boolean;
      moved: boolean;
      state: { scan: { items: { name: string; disabled: boolean; managed: boolean }[] } };
    };
    expect(off).toMatchObject({ enabled: false, moved: true });
    expect(off.state.scan.items[0]).toMatchObject({ name: 'extra', disabled: true, managed: true });

    const on = (await world.invoke(PANEL, 'toggle', [{ name: 'extra', enabled: true }])) as {
      enabled: boolean;
      moved: boolean;
    };
    expect(on).toMatchObject({ enabled: true, moved: true });
  });

  it('toggle 与 adopt 同样过写入闸', async () => {
    const { world, deps } = makeWorld();
    deps.files.set(norm('C:/deploy/skills/extra/SKILL.md'), '# extra');
    await world.start(new FakeHost());
    await expect(world.invoke(PANEL, 'adopt', [{ name: 'extra' }])).rejects.toThrow('已被配置关闭');
    await expect(world.invoke(PANEL, 'toggle', [{ name: 'extra', enabled: false }])).rejects.toThrow('已被配置关闭');
  });

  it('bulk 过写入闸，且 action 与名字都校验', async () => {
    const { world } = makeWorld();
    await world.start(new FakeHost());
    await expect(world.invoke(PANEL, 'bulk', [{ action: 'disable', names: ['a'] }])).rejects.toThrow('已被配置关闭');

    const { world: open } = makeWorld({ allowModelWrite: true });
    await open.start(new FakeHost());
    await expect(open.invoke(PANEL, 'bulk', [{ action: 'explode', names: ['a'] }])).rejects.toThrow('action 必填');
    await expect(open.invoke(PANEL, 'bulk', [{ action: 'disable', names: ['../evil'] }])).rejects.toThrow('不合法');
    await expect(open.invoke(PANEL, 'bulk', [{ action: 'disable', names: [] }])).rejects.toThrow('没给');
  });

  it('bulk 批量停用两条并回带新 state', async () => {
    const { world, deps } = makeWorld({ allowModelWrite: true });
    for (const name of ['alpha', 'beta']) {
      deps.files.set(norm(`C:/deploy/skills/${name}/SKILL.md`), `# ${name}`);
    }
    await world.start(new FakeHost());
    // 先纳管两条，再批量停用
    await world.invoke(PANEL, 'adopt', [{ name: 'alpha' }]);
    await world.invoke(PANEL, 'adopt', [{ name: 'beta' }]);

    const result = (await world.invoke(PANEL, 'bulk', [{ action: 'disable', names: ['alpha', 'beta'] }])) as {
      ok: number;
      failed: number;
      items: { name: string; ok: boolean; detail: string }[];
      state: { scan: { enabled: number; disabled: number; items: { name: string; disabled: boolean }[] } };
    };
    expect(result).toMatchObject({ ok: 2, failed: 0 });
    expect(result.items.map((item) => `${item.name}:${item.detail}`)).toEqual(['alpha:已停用', 'beta:已停用']);
    expect(result.state.scan.disabled).toBe(2);
    expect(result.state.scan.enabled).toBe(0);
    expect(result.state.scan.items.every((item) => item.disabled)).toBe(true);

    const back = (await world.invoke(PANEL, 'bulk', [{ action: 'enable', names: ['alpha', 'beta'] }])) as {
      ok: number;
      state: { scan: { enabled: number } };
    };
    expect(back.ok).toBe(2);
    expect(back.state.scan.enabled).toBe(2);
  });

  it('bulk 工具在写入闸关着时回人话而不是抛错', async () => {
    const { world } = makeWorld();
    await world.start(new FakeHost());
    const text = await tool(world, 'skillinstall_bulk')({ action: 'disable', names: ['a'] }, CALL);
    expect(text).toContain('已被配置关闭');
  });

  it('envPromptVars 带扫描摘要；autoScan 关着时明确写未扫描', async () => {
    const { world, deps } = makeWorld();
    deps.files.set(norm('C:/deploy/skills/extra/SKILL.md'), '# extra');
    await world.start(new FakeHost());
    expect(world.envPromptVars()['skillinstall.scan']).toContain('未纳管 1');

    const { world: noScan } = makeWorld({ autoScan: false });
    await noScan.start(new FakeHost());
    expect(noScan.envPromptVars()['skillinstall.scan']).toBe('未扫描');
    expect(noScan.envPromptVars()['skillinstall.skills']).toBe('未扫描');
  });

  it('技能名前缀列表进环境提示词，随写操作刷新', async () => {
    const { world, deps } = makeWorld({ allowModelWrite: true });
    deps.files.set(norm('C:/deploy/skills/extra/SKILL.md'), '# extra');
    await world.start(new FakeHost());
    expect(world.envPromptVars()['skillinstall.skills']).toBe('extra');

    await tool(world, 'skillinstall_install')(GIT_ARGS, CALL);
    expect(world.envPromptVars()['skillinstall.skills']).toBe('extra, pdf');

    // 停用后不再出现在可用前缀里。
    await world.invoke('manage', 'toggle', [{ name: 'pdf', enabled: false }]);
    expect(world.envPromptVars()['skillinstall.skills']).toBe('extra');
  });

  it('技能太多时只给前若干个并标总数，不随安装数线性膨胀', async () => {
    const { world, deps } = makeWorld();
    for (let i = 0; i < 20; i += 1) {
      deps.files.set(norm(`C:/deploy/skills/s${String(i).padStart(2, '0')}/SKILL.md`), '# x');
    }
    await world.start(new FakeHost());
    const text = world.envPromptVars()['skillinstall.skills'];
    expect(text).toContain('…共 20 个');
    expect(text.split('…共')[0]?.split(',').length).toBe(12);
  });

  it('参数形状不对直接报错，未知面板与方法也报错', async () => {
    const { world } = makeWorld();
    await world.start(new FakeHost());
    await expect(world.invoke(PANEL, 'preview', ['not-an-object'])).rejects.toThrow('参数必须是对象');
    await expect(world.invoke(PANEL, 'nope', [])).rejects.toThrow('未知方法');
    await expect(world.invoke('other', 'state', [])).rejects.toThrow('未知面板');
  });

  it('webUi() 声明与浏览器产物对齐，只有 state 走 GET', async () => {
    const { world } = makeWorld();
    const decl = world.webUi();
    expect(decl.panels?.map((p) => p.id)).toEqual([PANEL]);
    expect(decl.panels?.[0]?.getMethods).toEqual(['state']);
    expect(typeof decl.invoke).toBe('function');
  });
});

describe('技能管理器 经验治理接线（v0.5.0 · 红阶段，world.ts 未接线）', () => {
  const EXP_TOOLS = [
    'skillinstall_experience_note',
    'skillinstall_experience_list',
    'skillinstall_experience_organize',
  ];
  /** v0.6.0 追加的两个工具（净化 / 进化），同受 allowExperience 闸。 */
  const PRUNE_EVOLVE_TOOLS = ['skillinstall_experience_prune', 'skillinstall_experience_promote'];

  it('tools() 从 8 个变 14 个：经验五工具与市场工具在 skillinstall_ 前缀下', () => {
    const { world } = makeWorld();
    const names = world.tools().map((t) => t.name);
    expect(names).toHaveLength(14);
    for (const name of [...EXP_TOOLS, ...PRUNE_EVOLVE_TOOLS, 'skillinstall_market_search']) expect(names).toContain(name);
    expect(new Set(names).size).toBe(14);
  });

  it('allowExperience 关着（默认）时经验三工具回引导回执、不抛', async () => {
    const { world } = makeWorld();
    await world.start(new FakeHost());
    for (const name of EXP_TOOLS) {
      const found = world.tools().find((t) => t.name === name);
      expect(found, `tools() 里应声明 ${name}`).toBeDefined();
      const receipt = await found!.handler({}, CALL);
      expect(typeof receipt).toBe('string');
      expect(receipt).toContain('worlds.skillinstall.allowExperience');
    }
  });

  it('envPromptVars 的经验键只有计数、不含正文（契约必改3）', async () => {
    const { world } = makeWorld();
    await world.start(new FakeHost());
    const vars = world.envPromptVars();
    expect(Object.keys(vars)).toContain('skillinstall.experience');
    expect(vars['skillinstall.experience']).toMatch(/^\d+ 条$/);
  });

  it('默认配置里经验闸关着（读写同闸的默认态）', () => {
    expect(SKILLINSTALL_DEFAULTS().allowExperience).toBe(false);
  });
});

// v0.6.0 自我净化 + 自我进化：工具面 11 → 13，envPromptVars 多一个「待净化」计数键。
// 本轮 world.ts 未接线，这两条红是预期（转绿归实现方：SKILLINSTALL_TOOL_DECLS 尾部追加 2 decl、
// tools() 追加 2 handler、envPromptVars() 加 'skillinstall.experiencePrune': '${n} 待净化'）。
describe('技能管理器 净化/进化接线（v0.6.0 · 红阶段，world.ts 未接线）', () => {
  const NEW_TOOLS = ['skillinstall_experience_prune', 'skillinstall_experience_promote'];

  it('allowExperience 关着（默认）时净化/进化两工具也回引导回执、不抛', async () => {
    const { world } = makeWorld();
    await world.start(new FakeHost());
    for (const name of NEW_TOOLS) {
      const found = world.tools().find((t) => t.name === name);
      expect(found, `tools() 里应声明 ${name}`).toBeDefined();
      const receipt = await found!.handler({}, CALL);
      expect(typeof receipt).toBe('string');
      expect(receipt).toContain('worlds.skillinstall.allowExperience');
    }
  });

  it('envPromptVars 带「待净化」计数键，值只有数字 + 待净化（正文永不进 system）', async () => {
    const { world } = makeWorld();
    await world.start(new FakeHost());
    const vars = world.envPromptVars();
    expect(Object.keys(vars)).toContain('skillinstall.experiencePrune');
    expect(vars['skillinstall.experiencePrune']).toMatch(/^\d+ 待净化$/);
  });
});

describe('技能管理器 技能市场接线（v0.8.0）', () => {
  const HITS: MarketHit[] = [
    { id: 'anthropics/skills/pdf', source: 'anthropics/skills', skillId: 'pdf', name: 'pdf', installs: 248435 },
  ];
  const MARKET: FakeInstallOptions['market'] = {
    search: { pdf: HITS },
    download: { 'anthropics/skills/pdf': { files: FILES, marketHash: 'b'.repeat(64) } },
  };

  it('市场默认开一个源，envPromptVars 只给开关状态', async () => {
    const { world } = makeWorld();
    await world.start(new FakeHost());
    expect(world.envPromptVars()['skillinstall.market']).toBe('开（1 个源）');

    const { world: two } = makeWorld({ marketSources: 'https://skills.sh,https://mirror.example.com' });
    await two.start(new FakeHost());
    expect(two.envPromptVars()['skillinstall.market']).toBe('开（2 个源）');

    const { world: off } = makeWorld({ marketSources: '' });
    await off.start(new FakeHost());
    expect(off.envPromptVars()['skillinstall.market']).toBe('关');
  });

  it('market_search 走 deps，回 id 与安装提示', async () => {
    const { world, deps } = makeWorld({}, true, { market: MARKET });
    await world.start(new FakeHost());
    const text = await tool(world, 'skillinstall_market_search')({ query: 'pdf' }, CALL);
    expect(text).toContain('anthropics/skills/pdf');
    expect(text).toContain('skillinstall_preview');
    expect(deps.calls.marketSearch).toBe(1);
  });

  it('市场未配置或主机不在白名单时回人话、不联网', async () => {
    const { world, deps } = makeWorld({ marketSources: '' }, true, { market: MARKET });
    await world.start(new FakeHost());
    expect(await tool(world, 'skillinstall_market_search')({ query: 'pdf' }, CALL)).toContain('未配置');
    expect(deps.calls.marketSearch).toBe(0);

    const { world: gated, deps: gatedDeps } = makeWorld({ allowedHosts: 'example.com' }, true, { market: MARKET });
    await gated.start(new FakeHost());
    expect(await tool(gated, 'skillinstall_market_search')({ query: 'pdf' }, CALL)).toContain('白名单');
    expect(gatedDeps.calls.marketSearch).toBe(0);
  });

  it('多源搜索合并去重，单源失败不影响其余源', async () => {
    const { world, deps } = makeWorld(
      { marketSources: 'https://a.example,https://b.example' },
      true,
      { market: MARKET },
    );
    await world.start(new FakeHost());
    let attempts = 0;
    const original = deps.searchMarket.bind(deps);
    deps.searchMarket = async (base, ...rest) => {
      attempts += 1;
      if (base.includes('a.example')) throw new Error('断网');
      return original(base, ...rest);
    };
    const text = await tool(world, 'skillinstall_market_search')({ query: 'pdf' }, CALL);
    expect(text).toContain('anthropics/skills/pdf');
    expect(text).toContain('a.example');
    expect(attempts).toBe(2);
  });

  it('搜索失败时回上次成功结果并标 stale', async () => {
    const { world, deps } = makeWorld({}, true, { market: MARKET });
    await world.start(new FakeHost());
    await tool(world, 'skillinstall_market_search')({ query: 'pdf' }, CALL);

    deps.searchMarket = async () => {
      throw new Error('断网');
    };
    const text = await tool(world, 'skillinstall_market_search')({ query: 'pdf' }, CALL);
    expect(text).toContain('上次');
    expect(text).toContain('anthropics/skills/pdf');
  });

  it('没有缓存时失败给人话错误并指回手输来源', async () => {
    const { world } = makeWorld({}, true, {});
    await world.start(new FakeHost());
    const text = await tool(world, 'skillinstall_market_search')({ query: 'pdf' }, CALL);
    expect(text).toContain('市场搜索失败');
    expect(text).toContain('git');
  });

  it('面板 market 方法回条目，市场草稿的预览与安装复用同一管道', async () => {
    const { world } = makeWorld({ allowModelWrite: true }, true, { market: MARKET });
    await world.start(new FakeHost());
    const view = (await world.invoke('manage', 'market', [{ query: 'pdf' }])) as { entries: { id: string }[] };
    expect(view.entries.map((entry) => entry.id)).toEqual(['anthropics/skills/pdf']);

    const preview = (await world.invoke('manage', 'preview', [{ source: 'market', id: 'anthropics/skills/pdf' }])) as {
      name: string;
    };
    expect(preview.name).toBe('pdf');

    const applied = (await world.invoke('manage', 'install', [{ source: 'market', id: 'anthropics/skills/pdf' }])) as {
      name: string;
      state: { installed: { name: string }[] };
    };
    expect(applied.name).toBe('pdf');
    expect(applied.state.installed.map((entry) => entry.name)).toEqual(['pdf']);
  });

  it('市场安装同样过 allowModelWrite 闸', async () => {
    const { world, deps } = makeWorld({}, true, { market: MARKET });
    await world.start(new FakeHost());
    await expect(
      world.invoke('manage', 'install', [{ source: 'market', id: 'anthropics/skills/pdf' }]),
    ).rejects.toThrow('已被配置关闭');
    expect(deps.calls.marketInstall).toBe(0);
  });
});
