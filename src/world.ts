/**
 * 技能管理器 World 的实例实现。
 *
 * 它不认识任何厂商：来源由模型在调用时给出（git 仓 / https 直链 / 本机目录），
 * 与只读目录 World 解耦——那边回答「有什么」，这边只负责「装什么、装在哪、怎么卸」。
 *
 * 三道硬闸写在这里：`allowModelWrite` 关着拒绝一切写入/删除；`allowLocalImport` 关着拒绝 local 来源；
 * 所有落盘路径过 `paths.ts`。它不执行任何第三方内容——不 spawn、不 import、不 eval。
 */
import { fileURLToPath } from 'node:url';
import type { ToolCallContext, ToolDef, World, WorldHost, WorldWebUiDecl } from 'cortico/core/types.ts';
import { nowIso } from 'cortico/core/util.ts';
import {
  SKILLINSTALL_CONFIG_GROUP,
  SKILLINSTALL_ID,
  parseAllowedHosts,
  type SkillinstallConfig,
} from './config.ts';
import {
  applySkill,
  formatPreview,
  loadManifest,
  previewSkill,
  removeSkill,
  type InstallContext,
} from './install.ts';
import { isBulkAction, normalizeBulkNames, runBulk, summarizeBulk, MAX_BULK } from './bulk.ts';
import { MAX_MARKET_RESULTS, marketHost, parseMarketBase, parseMarketSources } from './market.ts';
import { parseSource, sourceLabel } from './source.ts';
import { DISABLED_DIR, adoptSkill, scanSkills, setSkillEnabled } from './skills.ts';
import {
  MAX_EXPERIENCE,
  MAX_EXPERIENCE_TEXT,
  MAX_GENERATION,
  MAX_PROMOTE_PARENTS,
  auditExperience,
  loadExperience,
  planAdd,
  planOrganize,
  planPrune,
  planPromote,
  saveExperience,
  type ExperienceFile,
  type ExperienceKind,
  type ExperienceMergeSpec,
  type ExperienceRetireSpec,
  type PruneContext,
} from './experience.ts';
import {
  MANAGE_PANEL,
  type AdoptView,
  type ApplyView,
  type BulkView,
  type MarketView,
  type PanelState,
  type PreviewView,
  type RemoveView,
  type ScanView,
  type ToggleView,
} from './panel-types.ts';
import type { FetchOpts, InstallDeps, MarketHit, MarketSearchResult, SourceSpec } from './types.ts';

const ENV_PROMPT_FILE = fileURLToPath(new URL('./ENV_PROMPT.md', import.meta.url));

/** 三档来源共用的参数块；`source` 只选形状，具体字段按形状取。 */
const SOURCE_PROPS = {
  source: {
    type: 'string',
    enum: ['git', 'url', 'local', 'market'],
    description: '来源形状：git（任意 GitHub 仓）/ url（https 直链）/ local（本机目录）/ market（技能市场条目）。缺省 git。',
  },
  repo: { type: 'string', description: 'git 用：owner/name，也接受 https://github.com/owner/name。' },
  ref: { type: 'string', description: 'git 用：分支 / 标签 / commit，缺省 main。' },
  path: { type: 'string', description: 'git 用：仓库内含 SKILL.md 的目录，如 skills/pdf（也接受 …/SKILL.md）。' },
  url: { type: 'string', description: 'url 用：https 直链，指向单个文本文件。' },
  localPath: { type: 'string', description: 'local 用：本机绝对路径，指向一个 skill 目录。' },
  id: { type: 'string', description: 'market 用：市场条目 id，owner/repo/slug（从 skillinstall_market_search 的结果里抄）。' },
  name: { type: 'string', description: '安装名（小写字母数字与 . _ -）。不传则按来源目录名或 SKILL.md 的 name 猜。' },
  license: { type: 'string', description: '顺手记录来源许可声明，原样写进追溯记录。' },
} as const;

/** 市场搜索缓存的 TTL 与容量上限。 */
const MARKET_CACHE_TTL_MS = 5 * 60 * 1000;
const MARKET_CACHE_MAX = 8;
/** 环境提示词里技能名列表的预算：最多几个、单个最长多少字。技能多时只给前缀，宁可截断也不膨胀 system。 */
const MAX_PROMPT_SKILLS = 12;
const MAX_PROMPT_SKILL_NAME = 24;

/** 经验条目的四种形态，工具参数与 handler 校验共用这一份。 */
const EXPERIENCE_KINDS = ['source', 'audit', 'failure', 'tip'] as const;

export const SKILLINSTALL_TOOL_DECLS: ReadonlyArray<Omit<ToolDef, 'handler'>> = [
  {
    name: 'skillinstall_preview',
    description:
      '预览安装：给定任意来源，列出会写入哪些文件、总字节数、目标目录与安全审计标记，不写盘。',
    tags: ['read'],
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: { ...SOURCE_PROPS },
      required: ['source'],
    },
  },
  {
    name: 'skillinstall_install',
    description:
      '按来源把 skill 装进本机技能目录。默认被配置禁用，需用户在设置里打开「允许模型安装/卸载」。',
    tags: ['write'],
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        ...SOURCE_PROPS,
        reinstall: { type: 'boolean', description: '已存在同名安装时是否覆盖，缺省 false。' },
      },
      required: ['source'],
    },
  },
  {
    name: 'skillinstall_list',
    description: '列出已安装的 skill：名字、来源、文件数、字节数、安装时间与目录。',
    tags: ['read'],
    parameters: { type: 'object', additionalProperties: false, properties: {} },
  },
  {
    name: 'skillinstall_remove',
    description: '把已安装的 skill 移进回收站目录（不硬删）并更新清单。需要开启「允许模型安装/卸载」。',
    tags: ['write'],
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        name: { type: 'string', description: '已安装的 skill 目录名。' },
      },
      required: ['name'],
    },
  },
  {
    name: 'skillinstall_scan',
    description: '扫描本机技能目录，列出每个含 SKILL.md 的目录：启用还是停用、清单里有没有、文件数与字节数。只读，不动文件。',
    tags: ['read'],
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {},
    },
  },
  {
    name: 'skillinstall_adopt',
    description: '把一个已在磁盘上、但清单里没有的技能纳入管理（来源记为本机目录），之后才能启用/停用。需要开启「允许模型安装/卸载」。',
    tags: ['write'],
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        name: { type: 'string', description: '技能目录名，即 SKILL.md 的上一级目录名。' },
      },
      required: ['name'],
    },
  },
  {
    name: 'skillinstall_toggle',
    description: '启用或停用一个已纳管的技能：只把目录挪到技能目录下的 .disabled/ 或挪回来，不删内容，随时可逆。需要开启「允许模型安装/卸载」。',
    tags: ['write'],
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        name: { type: 'string', description: '技能目录名。' },
        enabled: { type: 'boolean', description: 'true 启用、false 停用。' },
      },
      required: ['name', 'enabled'],
    },
  },
  {
    name: 'skillinstall_bulk',
    description: `批量处理多个技能：一次启用 / 停用 / 纳管 / 卸载，最多 ${MAX_BULK} 个。逐条回结果，单条失败不中断整批。需要开启「允许模型安装/卸载」。`,
    tags: ['write'],
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        action: {
          type: 'string',
          enum: ['enable', 'disable', 'adopt', 'remove'],
          description: 'enable 启用、disable 停用、adopt 纳管、remove 卸载（进回收站）。',
        },
        names: {
          type: 'array',
          items: { type: 'string' },
          description: `要处理的技能目录名，最多 ${MAX_BULK} 个；重复项自动去掉。`,
        },
      },
      required: ['action', 'names'],
    },
  },
  {
    name: 'skillinstall_experience_note',
    description:
      `记一条经验：安装失败的原因、来源里反复出现的套路、审计标记的解读、顺手的小贴士。正文 ${MAX_EXPERIENCE_TEXT} 字以内；同一条（忽略大小写与空白）不能重复记，要改措辞用 skillinstall_experience_organize 合并。需开启 worlds.skillinstall.allowExperience。`,
    tags: ['write'],
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        text: { type: 'string', description: `经验正文，${MAX_EXPERIENCE_TEXT} 字以内，写人话：现象 + 原因 + 怎么办。` },
        kind: {
          type: 'string',
          enum: [...EXPERIENCE_KINDS],
          description: 'source 来源套路、audit 审计标记解读、failure 安装失败教训、tip 一般小贴士。',
        },
        skill: { type: 'string', description: '可选：这条经验关联的 skill 名，原样记，不做存在性校验。' },
      },
      required: ['text', 'kind'],
    },
  },
  {
    name: 'skillinstall_experience_list',
    description:
      `翻看已记的经验：默认只列活跃条目（最多 ${MAX_EXPERIENCE} 条），可按 kind 过滤，includeSuperseded 带上已退休/被合并的条目。正文逐条截断显示。需开启 worlds.skillinstall.allowExperience。`,
    tags: ['read'],
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        kind: { type: 'string', enum: [...EXPERIENCE_KINDS], description: '只看某一类；不传看全部。' },
        includeSuperseded: { type: 'boolean', description: 'true 时附上「已退休」区（被合并或被打倒的条目）。' },
      },
    },
  },
  {
    name: 'skillinstall_experience_organize',
    description:
      `整理经验库：merges 把若干条合成一条新措辞（幸存条目记 mergedFrom，其余转退休），retires 把过时条目退休（不物理删，保留溯源）。逐条回结果，单条失败不中断整批。经验接近上限（${MAX_EXPERIENCE} 条）时先 list 再在这里合并。需开启 worlds.skillinstall.allowExperience。`,
    tags: ['write'],
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        merges: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              ids: { type: 'array', items: { type: 'string' }, description: '要合并的条目 id，至少 2 个。' },
              text: { type: 'string', description: `合并后的新正文，${MAX_EXPERIENCE_TEXT} 字以内。` },
              keepId: { type: 'string', description: '幸存条目 id，缺省取 ids 第一个；必须属于 ids。' },
            },
            required: ['ids', 'text'],
          },
          description: '一批合并，逐条执行、逐条回结果。',
        },
        retires: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              id: { type: 'string', description: '要退休的条目 id。' },
              reason: { type: 'string', description: '退休原因，写进该条回执。' },
            },
            required: ['id'],
          },
          description: '一批退休，逐条执行、逐条回结果。',
        },
      },
    },
  },
  {
    name: 'skillinstall_experience_prune',
    description:
      '经验净化：mode=audit 只体检（不写盘，给候选与判据原值）、mode=plan 出可抄回的执行参数（不写盘）、mode=apply 按 ids 逐条执行并回结果。物理删另需 confirm + hardDelete + allowExperiencePurge 三道门，默认只归档。需开启 worlds.skillinstall.allowExperience。',
    tags: ['write'],
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        mode: {
          type: 'string',
          enum: ['audit', 'plan', 'apply'],
          description: 'audit 体检 / plan 出执行参数 / apply 按 ids 执行。',
        },
        ids: { type: 'array', items: { type: 'string' }, description: 'apply 必填：来自 plan 的候选 id。' },
        confirm: { type: 'boolean', description: 'apply 必填：true 才执行。' },
        hardDelete: { type: 'boolean', description: '物理删的必要条件；还需 allowExperiencePurge 开着。缺省 false（只归档）。' },
        limit: { type: 'integer', minimum: 1, maximum: 50, description: 'audit/plan 回候选上限，缺省 20。' },
      },
      required: ['mode'],
    },
  },
  {
    name: 'skillinstall_experience_promote',
    description:
      `把多条活跃经验蒸馏成一条更高代次的新条目（parents 1..${MAX_PROMOTE_PARENTS}，正文 ≤${MAX_EXPERIENCE_TEXT} 字）。旧条目一条都不动；代次上限 ${MAX_GENERATION}，到顶请改走 organize。expectGeneration 是从当前 parents 推导的一致性校验（非并发锁）。需开启 worlds.skillinstall.allowExperience。`,
    tags: ['write'],
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        parents: {
          type: 'array',
          items: { type: 'string' },
          minItems: 1,
          maxItems: MAX_PROMOTE_PARENTS,
          description: `活跃 parent id，1..${MAX_PROMOTE_PARENTS} 个，自动排序去重。`,
        },
        text: { type: 'string', description: `蒸馏后的新正文，≤${MAX_EXPERIENCE_TEXT} 字，需与来源有锚点重叠。` },
        kind: { type: 'string', enum: [...EXPERIENCE_KINDS], description: '可选：缺省继承第一个 parent。' },
        skill: { type: 'string', description: '可选：缺省继承第一个 parent。' },
        expectGeneration: {
          type: 'integer',
          minimum: 0,
          description: `可选：期望代次 = max(parents.generation)+1。这是从当前 parents 推导的一致性校验，不是并发锁；真正防重复是同源冷却与去重键。`,
        },
      },
      required: ['parents', 'text'],
    },
  },
  {
    name: 'skillinstall_market_search',
    description: `搜索技能市场（skills.sh 兼容 API）：按关键词找可安装的 skill，回 id（owner/repo/slug）、来源与安装量，最多 ${MAX_MARKET_RESULTS} 条。配置的多个市场源会全部搜一遍并合并去重。拿到 id 后先用 skillinstall_preview（source=market, id=…）看文件与安全标记，再用 skillinstall_install 安装。市场源由 worlds.skillinstall.marketSources 配置，留空即关闭。`,
    tags: ['read'],
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        query: { type: 'string', description: '搜索关键词，如 pdf、web testing。' },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: MAX_MARKET_RESULTS,
          description: `返回条数，缺省 20，最多 ${MAX_MARKET_RESULTS}。`,
        },
      },
      required: ['query'],
    },
  },
];

export interface SkillinstallWorldOptions {
  cfg: SkillinstallConfig;
  timezone: string;
  dataDir: string;
  botDir: string;
  deps: InstallDeps;
  secret?: (name: string) => string;
}

export class SkillinstallWorld implements World {
  readonly id = SKILLINSTALL_ID;

  private host: WorldHost | undefined;
  /** `envPromptVars` 是同步接口，已装数量用缓存供它读，start/每次动作后刷新。 */
  private installedCount = 0;
  /** 同上：扫描结果的一行摘要，避免同步接口里碰盘。 */
  private scanSummary = '未扫描';
  /** 同上：已启用技能名（前缀）的紧凑列表，随每次扫描/写操作刷新。 */
  private skillNamesText = '未扫描';
  /** 同上：活跃经验条目的计数（正文永不进 system，契约必改3）。 */
  private experienceCount = 0;
  /** 同上：待净化候选数（口径不含 R1，因 R1 依赖现场纳管技能名，读盘缓存无法判定）。 */
  private pruneCandidateCount = 0;
  /** 市场搜索的内存缓存：键 = base|query|limit；只存裁剪后的结果，有 TTL 与容量上限。 */
  private readonly marketCache = new Map<string, { at: number; result: MarketSearchResult }>();

  constructor(private readonly opts: SkillinstallWorldOptions) {
    this.installedCount = 0;
  }

  async start(host: WorldHost): Promise<void> {
    this.host = host;
    await this.refreshCount();
    await this.refreshExperienceCount();
    await this.refreshPruneCount();
    if (this.opts.cfg.autoScan) await this.rescan();
  }

  async stop(): Promise<void> {
    this.host = undefined;
  }

  envPromptVars(): Record<string, string> {
    const cfg = this.opts.cfg;
    return {
      'skillinstall.status': cfg.allowModelWrite
        ? '写入已开启（模型可安装/卸载/启停）'
        : '写入关闭（模型只能预览与扫描，装不了也卸不了）',
      'skillinstall.targetDir': cfg.targetDir,
      'skillinstall.installed': `${this.installedCount} 个已装`,
      'skillinstall.sources': cfg.allowLocalImport ? 'git / url / local（本机导入已开）' : 'git / url（本机导入关）',
      'skillinstall.scan': this.scanSummary,
      // 已启用技能名（前缀）：短列表，供模型知道有哪些 skill 可用；正文/描述一律不进 system。
      'skillinstall.skills': this.skillNamesText,
      // 契约必改3：任何开关状态下都只回计数（^\d+ 条$），正文永不进 system。
      'skillinstall.experience': `${this.experienceCount} 条`,
      // 契约必改2：只回计数（^\d+ 待净化$），口径不含 R1，正文永不进 system。
      'skillinstall.experiencePrune': `${this.pruneCandidateCount} 待净化`,
      // 市场只回开关状态与主机名，不含任何市场正文。
      'skillinstall.market': this.marketStatus(),
    };
  }

  /** 市场状态一句话：关 / 开（N 个源）/ 配置有误。 */
  private marketStatus(): string {
    const raw = parseMarketSources(this.opts.cfg.marketSources);
    if (raw.length === 0) return '关';
    const bases = validMarketBases(this.opts.cfg.marketSources);
    return bases.length === 0 ? '配置有误' : `开（${bases.length} 个源）`;
  }

  tools(): ToolDef[] {
    return [
      { ...SKILLINSTALL_TOOL_DECLS[0]!, handler: (args, ctx) => this.previewTool(args, ctx) },
      { ...SKILLINSTALL_TOOL_DECLS[1]!, handler: (args, ctx) => this.installTool(args, ctx) },
      { ...SKILLINSTALL_TOOL_DECLS[2]!, handler: () => this.listTool() },
      { ...SKILLINSTALL_TOOL_DECLS[3]!, handler: (args) => this.removeTool(args) },
      { ...SKILLINSTALL_TOOL_DECLS[4]!, handler: () => this.scanTool() },
      { ...SKILLINSTALL_TOOL_DECLS[5]!, handler: (args) => this.adoptTool(args) },
      { ...SKILLINSTALL_TOOL_DECLS[6]!, handler: (args) => this.toggleTool(args) },
      { ...SKILLINSTALL_TOOL_DECLS[7]!, handler: (args) => this.bulkTool(args) },
      { ...SKILLINSTALL_TOOL_DECLS[8]!, handler: (args, ctx) => this.experienceNoteTool(args, ctx) },
      { ...SKILLINSTALL_TOOL_DECLS[9]!, handler: (args) => this.experienceListTool(args) },
      { ...SKILLINSTALL_TOOL_DECLS[10]!, handler: (args, ctx) => this.experienceOrganizeTool(args, ctx) },
      { ...SKILLINSTALL_TOOL_DECLS[11]!, handler: (args, ctx) => this.experiencePruneTool(args, ctx) },
      { ...SKILLINSTALL_TOOL_DECLS[12]!, handler: (args, ctx) => this.experiencePromoteTool(args, ctx) },
      { ...SKILLINSTALL_TOOL_DECLS[13]!, handler: (args, ctx) => this.marketSearchTool(args, ctx) },
    ];
  }

  webUi(): WorldWebUiDecl {
    return {
      badges: [
        {
          label: '写入',
          value: this.opts.cfg.allowModelWrite ? '开' : '关',
          tone: this.opts.cfg.allowModelWrite ? 'on' : 'off',
        },
        { label: '已装', value: this.installedCount, tone: 'plain' },
        { label: '经验', value: this.experienceCount, tone: 'plain' },
        { label: '待净化', value: this.pruneCandidateCount, tone: 'plain' },
      ],
      panels: [
        {
          id: MANAGE_PANEL,
          title: '技能管理器',
          description: '开关与目录、填来源→预览→安装、在技能市场搜索并安装、看已装表并启用/停用/卸载、扫描本机已有技能。',
          // 只有只读的 state 允许 GET；preview / install / remove / market 走 POST。
          getMethods: ['state'],
        },
      ],
      invoke: (panel, method, args) => this.invoke(panel, method, args),
      config: [SKILLINSTALL_CONFIG_GROUP],
      promptDocs: [
        {
          key: 'worlds.skillinstall.envPrompt',
          title: '技能管理器 · 环境提示词',
          description: '技能管理器 World 进 system 前缀的那一段。',
          path: ENV_PROMPT_FILE,
          role: 'envPrompt',
          vars: [
            { name: 'skillinstall.status', description: '写入开关当前是开还是关。' },
            { name: 'skillinstall.targetDir', description: '技能目录（相对部署目录）。' },
            { name: 'skillinstall.installed', description: '已装 skill 数量。' },
            { name: 'skillinstall.sources', description: '当前允许的来源形状。' },
            { name: 'skillinstall.scan', description: '技能目录扫描摘要：启用/停用/未纳管数量。' },
            {
              name: 'skillinstall.skills',
              description: '已启用技能名的紧凑列表（有数量与长度上限，只有名字，不含描述或正文）。',
            },
            { name: 'skillinstall.experience', description: '活跃经验条数（只有计数，正文不进 system）。' },
            {
              name: 'skillinstall.experiencePrune',
              description: '待净化候选条数（只有计数，口径不含 R1 orphan-skill——它依赖现场纳管技能名，读盘缓存无法判定；正文不进 system）。',
            },
            { name: 'skillinstall.market', description: '技能市场开关状态与源数量（不含市场正文）。' },
          ],
        },
      ],
    };
  }

  // —— 面板数据面 ——
  //
  // 与工具走同一段实现、同一套闸：`preview` 复用 `previewSkill`，`install` / `remove` 先过 `allowModelWrite`，
  // 来源一律过 `gateSource`（`allowLocalImport` + `parseSource`）。面板不新增任何绕闸路径。

  async invoke(panel: string, method: string, args: unknown[]): Promise<unknown> {
    if (panel !== MANAGE_PANEL) throw new Error(`未知面板：${panel}`);
    switch (method) {
      case 'state':
        return this.panelState();
      case 'preview':
        return this.panelPreview(args[0]);
      case 'install':
        return this.panelInstall(args[0]);
      case 'remove':
        return this.panelRemove(args[0]);
      case 'scan':
        return this.panelScan();
      case 'adopt':
        return this.panelAdopt(args[0]);
      case 'toggle':
        return this.panelToggle(args[0]);
      case 'bulk':
        return this.panelBulk(args[0]);
      case 'market':
        return this.panelMarket(args[0]);
      default:
        throw new Error(`未知方法：${method}（可用 state / preview / install / remove / scan / adopt / toggle / bulk / market）`);
    }
  }

  private async panelState(): Promise<PanelState> {
    const cfg = this.opts.cfg;
    const manifest = await loadManifest(this.installContext());
    const installed = Object.values(manifest.installed).sort((a, b) => a.name.localeCompare(b.name));
    const experience = await this.experienceCounts();
    return {
      allowModelWrite: cfg.allowModelWrite,
      allowLocalImport: cfg.allowLocalImport,
      targetDir: cfg.targetDir,
      installed,
      totalBytes: installed.reduce((sum, entry) => sum + entry.bytes, 0),
      scan: await this.scanView(),
      experience,
      marketSources: parseMarketSources(cfg.marketSources),
    };
  }

  /** 经验计数（面板 state 用）：读盘失败回 0/0，不影响其余读数。闸关着也回计数形状（不省略字段）。 */
  private async experienceCounts(): Promise<{ active: number; superseded: number; pruneCandidates?: number }> {
    try {
      const f = await loadExperience(this.opts.deps, this.opts.dataDir, nowIso(this.opts.timezone));
      const active = f.entries.filter((entry) => entry.status === 'active').length;
      return { active, superseded: f.entries.length - active, pruneCandidates: await this.pruneCandidateCountOf(f) };
    } catch {
      return { active: 0, superseded: 0 };
    }
  }

  /**
   * 净化计数口径：与 envPromptVars 同——只跑 R2–R7，跳过 R1（依赖现场纳管技能名，读盘缓存无法判定）。
   * scanSkills / loadManifest 失败时该规则跳过（R1 整条跳过），这里本就不跑 R1，故不受影响。
   */
  private async pruneCandidateCountOf(f: ExperienceFile): Promise<number> {
    const rules = ['stale-unreferenced', 'merged-into', 'child-superseded-parent', 'duplicate-key', 'superseded-overflow', 'empty-text'] as const;
    try {
      return auditExperience(f, { knownSkills: new Set(), rules }, nowIso(this.opts.timezone)).candidates.length;
    } catch {
      return 0;
    }
  }

  /** 工具侧现场构造 PruneContext：scanSkills + loadManifest 的名字并集（只读），失败时 R1 整条跳过并注明。 */
  private async pruneContext(): Promise<{ ctx: PruneContext; note: string }> {
    const known = new Set<string>();
    let note = '';
    try {
      const manifest = await loadManifest(this.installContext());
      for (const name of Object.keys(manifest.installed)) known.add(name);
      const scan = await scanSkills(this.installContext());
      for (const item of scan.items) known.add(item.name);
    } catch (error) {
      note = `（纳管技能名读取失败，R1 orphan-skill 本轮跳过：${errorText(error)}）`;
    }
    return { ctx: { knownSkills: known, ...(note ? { rules: ['stale-unreferenced', 'merged-into', 'child-superseded-parent', 'duplicate-key', 'superseded-overflow', 'empty-text'] as const } : {}) }, note };
  }

  /** 扫描结果的面板形状；每次 state 都现扫（只读且很轻）。 */
  private async scanView(): Promise<ScanView> {
    const result = await scanSkills(this.installContext());
    return {
      targetRoot: result.targetRoot,
      items: result.items,
      missing: result.missing,
      enabled: result.enabled,
      disabled: result.disabled,
      unmanaged: result.unmanaged,
    };
  }

  private async panelPreview(raw: unknown): Promise<PreviewView> {
    const args = asArgs(raw);
    const gate = this.gateSource(args);
    if ('error' in gate) throw new Error(gate.error);
    const preview = await previewSkill(this.installContext(), gate.spec, text(args.name), this.fetchOpts());
    return {
      name: preview.name,
      sourceLabel: sourceLabel(preview.source),
      targetDir: preview.targetDir,
      exists: preview.exists,
      bytes: preview.bytes,
      files: preview.files.map((file) => ({ path: file.path, bytes: file.bytes })),
      skipped: preview.skipped,
      audit: preview.audit.map((finding) => ({ code: finding.code, path: finding.path, excerpt: finding.excerpt })),
    };
  }

  private async panelInstall(raw: unknown): Promise<ApplyView> {
    if (!this.opts.cfg.allowModelWrite) throw new Error(writeOffMessage());
    const args = asArgs(raw);
    const gate = this.gateSource(args);
    if ('error' in gate) throw new Error(gate.error);

    const result = await applySkill(this.installContext(), gate.spec, text(args.name), {
      ...this.fetchOpts(),
      // 面板在覆盖前已经弹过一次确认（文案里写明同名会覆盖）。
      reinstall: true,
    });
    await this.afterWrite();
    const head = `已安装 ${result.preview.name}（${sourceLabel(result.preview.source)}）：${result.written} 个文件，${result.bytes} 字节 → ${result.preview.targetDir}`;
    await this.emit('skillinstall.installed', head, 'flush');

    return {
      name: result.preview.name,
      written: result.written,
      bytes: result.bytes,
      targetDir: result.preview.targetDir,
      sourceRecordPath: result.sourceRecordPath,
      auditCount: result.preview.audit.length,
      state: await this.panelState(),
    };
  }

  private async panelRemove(raw: unknown): Promise<RemoveView> {
    if (!this.opts.cfg.allowModelWrite) throw new Error(writeOffMessage());
    const name = text(raw);
    if (!name) throw new Error('name 必填。');

    const result = await removeSkill(this.installContext(), name);
    await this.afterWrite();
    if (result.removed) await this.emit('skillinstall.installed', `已卸载 ${name}`, 'flush');

    return {
      name,
      removed: result.removed,
      ...(result.trash ? { trash: result.trash } : {}),
      ...(result.reason ? { reason: result.reason } : {}),
      ...(typeof result.pruned === 'number' ? { pruned: result.pruned } : {}),
      state: await this.panelState(),
    };
  }

  private async panelScan(): Promise<ScanView> {
    const view = await this.scanView();
    this.applyScan(view);
    return view;
  }

  private async panelAdopt(raw: unknown): Promise<AdoptView> {
    if (!this.opts.cfg.allowModelWrite) throw new Error(writeOffMessage());
    const args = asArgs(raw);
    const name = text(args.name);
    if (!name) throw new Error('name 必填。');

    const result = await adoptSkill(this.installContext(), name);
    if ('error' in result) throw new Error(result.error);
    await this.afterWrite();
    await this.emit('skillinstall.installed', `已纳管 ${name}（${result.files} 个文件）`, 'flush');

    return {
      name,
      files: result.files,
      bytes: result.bytes,
      disabled: result.entry.disabled,
      state: await this.panelState(),
    };
  }

  private async panelToggle(raw: unknown): Promise<ToggleView> {
    if (!this.opts.cfg.allowModelWrite) throw new Error(writeOffMessage());
    const args = asArgs(raw);
    const name = text(args.name);
    if (!name) throw new Error('name 必填。');
    const enabled = args.enabled !== false;

    const result = await setSkillEnabled(this.installContext(), name, enabled);
    if (!result.moved && result.reason && !/已经是这个状态|只更新了清单/.test(result.reason)) {
      throw new Error(result.reason);
    }
    await this.afterWrite();
    if (result.moved) {
      await this.emit('skillinstall.installed', `${enabled ? '已启用' : '已停用'} ${name}`, 'flush');
    }

    return {
      name: result.name,
      enabled: result.enabled,
      moved: result.moved,
      ...(result.reason ? { reason: result.reason } : {}),
      state: await this.panelState(),
    };
  }

  private async panelBulk(raw: unknown): Promise<BulkView> {
    if (!this.opts.cfg.allowModelWrite) throw new Error(writeOffMessage());
    const args = asArgs(raw);
    if (!isBulkAction(args.action)) throw new Error('action 必填：enable / disable / adopt / remove。');
    const norm = normalizeBulkNames(args.names);
    if (norm.error) throw new Error(norm.error);

    const result = await runBulk(this.installContext(), args.action, norm.names);
    await this.afterWrite();
    const head = summarizeBulk(result).split('\n')[0] ?? '';
    if (result.ok > 0) await this.emit('skillinstall.installed', head, 'flush');
    else await this.emit('skillinstall.failed', head, 'piggyback');

    return {
      action: args.action,
      ok: result.ok,
      failed: result.failed,
      items: result.items,
      state: await this.panelState(),
    };
  }

  // —— 技能市场（v0.8.0）：只读搜索 + 复用 install 的安装管道 ——

  private async panelMarket(raw: unknown): Promise<MarketView> {
    const args = asObject(raw, '{ query, limit? }');
    const query = text(args.query);
    if (!query) throw new Error('query 必填。');
    const outcome = await this.searchAllSources(query, marketLimit(args.limit));
    return {
      sources: validMarketBases(this.opts.cfg.marketSources),
      query,
      entries: outcome.hits,
      stale: outcome.stale,
      ...(outcome.note ? { note: outcome.note } : {}),
    };
  }

  /**
   * 跨全部市场源搜索并合并去重：每个源独立降级（失败回自己的缓存或记一行原因），
   * 只要有一个源有结果就不整单失败。
   */
  private async searchAllSources(
    query: string,
    limit: number,
    signal?: AbortSignal,
  ): Promise<{ hits: MarketHit[]; stale: boolean; note?: string }> {
    const gate = this.gateMarketSources();
    if ('error' in gate) throw new Error(gate.error);
    const hits: MarketHit[] = [];
    const seen = new Set<string>();
    const notes: string[] = [];
    let stale = false;
    for (const base of gate.bases) {
      try {
        const outcome = await this.searchOneSource(base, query, limit, signal);
        if (outcome.stale) {
          stale = true;
          notes.push(`${marketHost(base)}：${outcome.note ?? '不可达，回上次结果'}`);
        }
        for (const hit of outcome.result.hits) {
          if (seen.has(hit.id)) continue;
          seen.add(hit.id);
          hits.push(hit);
        }
      } catch (error) {
        notes.push(`${marketHost(base)}：${errorText(error)}`);
      }
    }
    if (hits.length === 0 && notes.length > 0) throw new Error(notes.join('；'));
    return { hits: hits.slice(0, limit), stale, ...(notes.length > 0 ? { note: notes.join('；') } : {}) };
  }

  /**
   * 单个市场源的搜索 + 内存缓存：成功后记住结果；失败时若同键有未过期结果，
   * 回旧结果并标 stale（与宿主市场同款降级），否则把错误抛给调用方。
   */
  private async searchOneSource(
    base: string,
    query: string,
    limit: number,
    signal?: AbortSignal,
  ): Promise<{ result: MarketSearchResult; stale: boolean; note?: string }> {
    const key = `${base}|${query}|${limit}`;
    const now = this.opts.deps.now();
    const cached = this.marketCache.get(key);
    if (cached && now - cached.at > MARKET_CACHE_TTL_MS) this.marketCache.delete(key);
    try {
      const result = await this.opts.deps.searchMarket(base, query, limit, this.fetchOpts(signal));
      this.rememberMarket(key, result, now);
      return { result, stale: false };
    } catch (error) {
      const hit = this.marketCache.get(key);
      if (hit) return { result: hit.result, stale: true, note: errorText(error) };
      throw error;
    }
  }

  private rememberMarket(key: string, result: MarketSearchResult, at: number): void {
    this.marketCache.delete(key);
    this.marketCache.set(key, { at, result });
    while (this.marketCache.size > MARKET_CACHE_MAX) {
      const oldest = this.marketCache.keys().next().value;
      if (oldest === undefined) break;
      this.marketCache.delete(oldest);
    }
  }

  private async marketSearchTool(args: Record<string, unknown>, ctx: ToolCallContext): Promise<string> {
    const query = text(args.query);
    if (!query) return 'query 必填：给一个搜索关键词。';
    try {
      const outcome = await this.searchAllSources(query, marketLimit(args.limit), ctx.signal);
      const head = outcome.stale
        ? `部分市场源不可达（${outcome.note ?? '未知原因'}），下面是可用/上次的结果：`
        : `市场搜索「${query}」（${this.marketStatus()}）：${outcome.hits.length} 条${outcome.note ? `；部分源失败：${outcome.note}` : ''}`;
      if (outcome.hits.length === 0) {
        return `${head}\n没有找到。可以换关键词，或改用手输来源（source=git / url / local）。`;
      }
      const lines = [head, 'id | 名字 | 安装量'];
      for (const hit of outcome.hits) lines.push(`${hit.id} | ${hit.name} | ${hit.installs}`);
      lines.push('', '先 skillinstall_preview（source=market, id=…）看文件与安全标记，确认后再 skillinstall_install。');
      return lines.join('\n');
    } catch (error) {
      return `市场搜索失败：${errorText(error)}。可以改用手输来源（source=git / url / local）安装。`;
    }
  }

  /** 市场源闸：至少一个；每个都 https、拒账号/查询/片段，且 allowedHosts 非空时主机必须在白名单里。每次现读配置。 */
  private gateMarketSources(): { bases: string[] } | { error: string } {
    const raw = parseMarketSources(this.opts.cfg.marketSources);
    if (raw.length === 0) {
      return { error: '技能市场未配置（worlds.skillinstall.marketSources 为空）' };
    }
    const allowed = parseAllowedHosts(this.opts.cfg.allowedHosts);
    const bases: string[] = [];
    const problems: string[] = [];
    for (const item of raw) {
      const parsed = parseMarketBase(item);
      if ('error' in parsed) {
        problems.push(`${item}（${parsed.error}）`);
        continue;
      }
      const host = marketHost(parsed.base);
      if (allowed.length > 0 && !allowed.includes(host)) {
        problems.push(`${item}（主机 ${host} 不在白名单，允许：${allowed.join(' / ')}）`);
        continue;
      }
      if (!bases.includes(parsed.base)) bases.push(parsed.base);
    }
    if (problems.length > 0) return { error: `市场源有问题：${problems.join('；')}` };
    if (bases.length === 0) return { error: '技能市场未配置（worlds.skillinstall.marketSources 为空）' };
    return { bases };
  }

  // —— 工具实现 ——
  private async previewTool(args: Record<string, unknown>, ctx: ToolCallContext): Promise<string> {
    const gate = this.gateSource(args);
    if ('error' in gate) return gate.error;
    try {
      const preview = await previewSkill(this.installContext(), gate.spec, text(args.name), this.fetchOpts(ctx.signal));
      return formatPreview(preview);
    } catch (error) {
      return `预览失败：${errorText(error)}`;
    }
  }

  private async installTool(args: Record<string, unknown>, ctx: ToolCallContext): Promise<string> {
    if (!this.opts.cfg.allowModelWrite) {
      return '技能管理器写入已被配置关闭（worlds.skillinstall.allowModelWrite = false）。请用户在设置里打开后再试；现在可以先用 skillinstall_preview 看清楚会装什么。';
    }
    const gate = this.gateSource(args);
    if ('error' in gate) return gate.error;

    try {
      const result = await applySkill(this.installContext(), gate.spec, text(args.name), {
        ...this.fetchOpts(ctx.signal),
        reinstall: args.reinstall === true,
      });
      await this.afterWrite();
      const { preview } = result;
      const head = `已安装 ${preview.name}（${sourceLabel(preview.source)}）：${result.written} 个文件，${result.bytes} 字节 → ${preview.targetDir}`;
      const tail = preview.audit.length > 0 ? `。安全标记 ${preview.audit.length} 处，详见预览` : '';
      await this.emit('skillinstall.installed', `${head}${tail}`, 'flush');
      return `${head}${tail}\n来源记录：${result.sourceRecordPath}`;
    } catch (error) {
      await this.emit('skillinstall.failed', `安装失败：${errorText(error)}`, 'flush');
      return `安装失败：${errorText(error)}`;
    }
  }

  private async listTool(): Promise<string> {
    const manifest = await loadManifest(this.installContext());
    const names = Object.keys(manifest.installed).sort();
    if (names.length === 0) return '还没有装过任何 skill。';
    const lines = ['名字 | 来源 | 文件数 | 字节 | 安装时间 | 目录'];
    for (const name of names) {
      const entry = manifest.installed[name]!;
      lines.push(
        `${name} | ${sourceLabel(entry.source)} | ${entry.files.length} | ${entry.bytes} | ${entry.installedAt} | ${entry.targetDir}`,
      );
    }
    return lines.join('\n');
  }

  private async removeTool(args: Record<string, unknown>): Promise<string> {
    if (!this.opts.cfg.allowModelWrite) {
      return '技能管理器写入已被配置关闭（worlds.skillinstall.allowModelWrite = false），不能卸载。请用户在设置里打开。';
    }
    const name = text(args.name);
    if (!name) return 'name 必填。';
    const result = await removeSkill(this.installContext(), name);
    if (!result.removed) return `没有卸载：${result.reason ?? '未知原因'}`;
    await this.afterWrite();
    const pruned = result.pruned ? `（回收站按保留策略清掉 ${result.pruned} 份旧记录）` : '';
    const message = result.trash ? `已卸载 ${name}，文件移到回收站：${result.trash}${pruned}` : `已卸载 ${name}（${result.reason}）${pruned}`;
    await this.emit('skillinstall.installed', `已卸载 ${name}${result.trash ? '，文件已进回收站' : ''}${pruned}`, 'flush');
    return message;
  }

  private async scanTool(): Promise<string> {
    try {
      const view = await this.scanView();
      this.applyScan(view);
      const lines = [
        `扫描：${view.targetRoot}`,
        `启用 ${view.enabled} · 停用 ${view.disabled} · 未纳管 ${view.unmanaged}`,
      ];
      if (view.items.length === 0) {
        lines.push('', '目录里没有含 SKILL.md 的技能。');
      } else {
        lines.push('', '名字 | 状态 | 纳管 | 文件 | 字节 | 描述');
        for (const item of view.items) {
          lines.push(
            `${item.name} | ${item.disabled ? '停用' : '启用'} | ${item.managed ? '已纳管' : '未纳管'} | ${item.files} | ${item.bytes} | ${item.description || '—'}`,
          );
        }
      }
      if (view.missing.length > 0) lines.push('', `清单残留（磁盘上找不到）：${view.missing.join(', ')}`);
      if (view.unmanaged > 0) lines.push('', '未纳管的用 skillinstall_adopt(name) 纳管后即可启停。');
      return lines.join('\n');
    } catch (error) {
      return `扫描失败：${errorText(error)}`;
    }
  }

  private async adoptTool(args: Record<string, unknown>): Promise<string> {
    if (!this.opts.cfg.allowModelWrite) {
      return '技能管理器写入已被配置关闭（worlds.skillinstall.allowModelWrite = false），不能纳管。请用户在设置里打开。';
    }
    const name = text(args.name);
    if (!name) return 'name 必填。';
    try {
      const result = await adoptSkill(this.installContext(), name);
      if ('error' in result) return `纳管失败：${result.error}`;
      await this.afterWrite();
      await this.emit('skillinstall.installed', `已纳管 ${name}`, 'flush');
      return `已纳管 ${name}：${result.files} 个文件，${result.bytes} 字节，当前${result.entry.disabled ? '停用' : '启用'}。之后可用 skillinstall_toggle 启停。`;
    } catch (error) {
      return `纳管失败：${errorText(error)}`;
    }
  }

  private async toggleTool(args: Record<string, unknown>): Promise<string> {
    if (!this.opts.cfg.allowModelWrite) {
      return '技能管理器写入已被配置关闭（worlds.skillinstall.allowModelWrite = false），不能启停。请用户在设置里打开。';
    }
    const name = text(args.name);
    if (!name) return 'name 必填。';
    if (typeof args.enabled !== 'boolean') return 'enabled 必填：true 启用、false 停用。';
    try {
      const result = await setSkillEnabled(this.installContext(), name, args.enabled);
      if (!result.moved) return `没有改动：${result.reason ?? '未知原因'}`;
      await this.afterWrite();
      await this.emit('skillinstall.installed', `${result.enabled ? '已启用' : '已停用'} ${name}`, 'flush');
      return `已${result.enabled ? '启用' : '停用'} ${name}：目录已挪到${result.enabled ? '技能目录' : ` ${DISABLED_DIR}/ `}，内容未删。`;
    } catch (error) {
      return `启停失败：${errorText(error)}`;
    }
  }

  private async bulkTool(args: Record<string, unknown>): Promise<string> {
    if (!this.opts.cfg.allowModelWrite) {
      return '技能管理器写入已被配置关闭（worlds.skillinstall.allowModelWrite = false），不能批量操作。请用户在设置里打开。';
    }
    if (!isBulkAction(args.action)) return 'action 必填：enable / disable / adopt / remove。';
    const norm = normalizeBulkNames(args.names);
    if (norm.error) return norm.error;

    try {
      const result = await runBulk(this.installContext(), args.action, norm.names);
      await this.afterWrite();
      const head = summarizeBulk(result).split('\n')[0] ?? '';
      if (result.ok > 0) await this.emit('skillinstall.installed', head, 'flush');
      else await this.emit('skillinstall.failed', head, 'piggyback');

      const lines = [head, ''];
      for (const item of result.items) lines.push(`${item.ok ? '✓' : '✗'} ${item.name}：${item.detail}`);
      return lines.join('\n');
    } catch (error) {
      return `批量操作失败：${errorText(error)}`;
    }
  }

  // —— 经验治理（v0.5.0）：读写同闸 allowExperience，先闸后参（installTool :471 同款顺序）——

  /** 经验闸的统一引导文案（契约必改5：关着时三个工具一律回这条，不抛）。 */
  private experienceGateOff(): string {
    return '经验功能已被配置关闭（worlds.skillinstall.allowExperience = false）。请用户在设置里打开「允许记录/整理经验」后再试；经验只存在本 World 的数据目录，不进系统提示词正文。';
  }

  private async experienceNoteTool(args: Record<string, unknown>, ctx: ToolCallContext): Promise<string> {
    if (!this.opts.cfg.allowExperience) return this.experienceGateOff();
    const noteText = text(args.text);
    const kind = typeof args.kind === 'string' ? (args.kind as ExperienceKind) : ('' as never);
    if (!noteText) return 'text 必填：一句话写清楚现象、原因、怎么办。';
    if (!(EXPERIENCE_KINDS as readonly string[]).includes(kind)) {
      return `kind 必填：${EXPERIENCE_KINDS.join(' / ')} 之一。`;
    }
    try {
      const stamp = nowIso(this.opts.timezone);
      const f = await loadExperience(this.opts.deps, this.opts.dataDir, stamp);
      const skillName = text(args.skill);
      const plan = planAdd(
        f,
        { text: noteText, kind, ...(skillName ? { skill: skillName } : {}) },
        stamp,
      );
      if (!plan.ok) return `没记下：${plan.error}`;
      if (ctx.signal?.aborted) return '调用已被宿主取消，未写盘。';
      await saveExperience(this.opts.deps, this.opts.dataDir, plan.file);
      await this.refreshExperienceCount();
      const preview = plan.entry.text.length > 40 ? `${plan.entry.text.slice(0, 40)}…` : plan.entry.text;
      const active = plan.file.entries.filter((entry) => entry.status === 'active').length;
      return `已记经验 ${plan.entry.id}（${plan.entry.kind}）：「${preview}」｜当前 ${active} 条活跃。`;
    } catch (error) {
      return `失败：${errorText(error)}`;
    }
  }

  private async experienceListTool(args: Record<string, unknown>): Promise<string> {
    if (!this.opts.cfg.allowExperience) return this.experienceGateOff();
    const kindFilter = typeof args.kind === 'string' && (EXPERIENCE_KINDS as readonly string[]).includes(args.kind)
      ? (args.kind as ExperienceKind)
      : '';
    const includeSuperseded = args.includeSuperseded === true;
    try {
      const f = await loadExperience(this.opts.deps, this.opts.dataDir, nowIso(this.opts.timezone));
      const active = f.entries.filter(
        (entry) => entry.status === 'active' && (!kindFilter || entry.kind === kindFilter),
      );
      const retired = includeSuperseded
        ? f.entries.filter((entry) => entry.status === 'superseded' && (!kindFilter || entry.kind === kindFilter))
        : [];
      if (active.length === 0 && retired.length === 0) {
        return kindFilter ? `还没有「${kindFilter}」类经验。` : '还没有记录任何经验。';
      }
      const lines = [`活跃经验 ${active.length} 条：`, 'id | kind | skill | text'];
      for (const entry of active) lines.push(this.experienceRow(entry));
      if (includeSuperseded) {
        lines.push('', `已退休 ${retired.length} 条：`);
        for (const entry of retired) lines.push(this.experienceRow(entry));
      }
      return lines.join('\n');
    } catch (error) {
      return `失败：${errorText(error)}`;
    }
  }

  /** 一行经验：正文截断到 120 字，防满表 100×500 字一次性进上下文（约 5 万字符，契约 K4 条 token 成本）。 */
  private experienceRow(entry: ExperienceFile['entries'][number]): string {
    const body = entry.text.length > 120 ? `${entry.text.slice(0, 120)}…` : entry.text;
    return `${entry.id} | ${entry.kind} | ${entry.skill ?? '—'} | ${body}`;
  }

  private async experienceOrganizeTool(args: Record<string, unknown>, ctx: ToolCallContext): Promise<string> {
    if (!this.opts.cfg.allowExperience) return this.experienceGateOff();
    const merges = Array.isArray(args.merges) ? (args.merges as ExperienceMergeSpec[]) : [];
    const retires = Array.isArray(args.retires) ? (args.retires as ExperienceRetireSpec[]) : [];
    if (merges.length === 0 && retires.length === 0) return 'merges 或 retires 至少给一个。';
    try {
      const f = await loadExperience(this.opts.deps, this.opts.dataDir, nowIso(this.opts.timezone));
      const plan = planOrganize(f, merges, retires, nowIso(this.opts.timezone));
      if (!plan.ok) return `整理失败：${plan.error}`;
      if (ctx.signal?.aborted) return '调用已被宿主取消，未写盘。';
      await saveExperience(this.opts.deps, this.opts.dataDir, plan.file);
      await this.refreshExperienceCount();
      const okCount = plan.items.filter((item) => item.ok).length;
      const lines = plan.items.map((item) => `${item.ok ? '✓' : '✗'} [${item.op}] ${item.id}：${item.detail}`);
      const active = plan.file.entries.filter((entry) => entry.status === 'active').length;
      return [`整理：成功 ${okCount}/${plan.items.length} 条。`, '', ...lines, '', `当前 ${active} 条活跃。`].join('\n');
    } catch (error) {
      return `失败：${errorText(error)}`;
    }
  }

  // —— 自我净化 / 自我进化（v0.6.0）：读写同闸 allowExperience，先闸后参 ——

  private async experiencePruneTool(args: Record<string, unknown>, ctx: ToolCallContext): Promise<string> {
    if (!this.opts.cfg.allowExperience) return this.experienceGateOff();
    const mode = typeof args.mode === 'string' ? args.mode : '';
    if (!['audit', 'plan', 'apply'].includes(mode)) return 'mode 必填：audit / plan / apply 之一。';
    const limit = typeof args.limit === 'number' && Number.isFinite(args.limit) ? Math.trunc(args.limit) : undefined;
    const ids = Array.isArray(args.ids) ? args.ids.filter((id): id is string => typeof id === 'string') : [];
    try {
      if (ctx.signal?.aborted) return '调用已被宿主取消，未写盘。';
      const { ctx: pruneCtx, note } = await this.pruneContext();
      const withLimit = limit === undefined ? pruneCtx : { ...pruneCtx, limit };
      const f = await loadExperience(this.opts.deps, this.opts.dataDir, nowIso(this.opts.timezone));
      const audit = auditExperience(f, withLimit, nowIso(this.opts.timezone));

      const head = [
        `经验体检（${note ? '含现场技能名并集' : '跳过 R1'}）：扫描 ${f.entries.length} 条，健康 ${audit.healthy} 条，冷却压下 ${audit.skipped.cooling} 条，退休溢出 ${audit.overflow} 条。${note}`,
        '判据口径：age = now − max(createdAt, updatedAt)，天数 = 毫秒差 / 86400000；R1 防抖 14 天，R2 陈旧 90 天，R6 治理目标 60 条（硬上界仍 100，超出按最旧静默淘汰）。',
      ];
      if (mode === 'audit') {
        if (audit.candidates.length === 0) return [...head, '', '没有待净化的条目。'].join('\n');
        return [...head, '', ...audit.candidates.map((c) => `- ${c.id}｜${c.rule}｜${c.action}${c.purgeBlockedBy ? '（有入边，只能归档）' : ''}：${c.hint}｜判据 ${JSON.stringify(c.evidence)}`)].join('\n');
      }
      if (mode === 'plan') {
        if (audit.candidates.length === 0) return [...head, '', '没有待净化的条目，无需执行。'].join('\n');
        const params = {
          mode: 'apply',
          confirm: true,
          ids: audit.candidates.map((c) => c.id),
          ...(args.hardDelete === true ? { hardDelete: true } : {}),
        };
        return [
          ...head,
          '',
          '候选明细（可原样抄回 apply 的 ids）：',
          ...audit.candidates.map((c) => `- ${c.id}｜${c.rule}｜${c.action}${c.purgeBlockedBy ? '（有入边，只能归档）' : ''}：${c.hint}`),
          '',
          '执行参数（原样抄回，别改 ids，别加 force）：',
          JSON.stringify(params),
          '',
          '物理删另需 hardDelete=true 且用户在设置里打开 worlds.skillinstall.allowExperiencePurge；默认只归档。',
        ].join('\n');
      }
      // apply
      if (args.confirm !== true) return 'apply 需要 confirm=true（先跑 mode=audit / plan 看清候选再执行）。';
      if (ids.length === 0) return 'apply 需要 ids：从 mode=plan 的执行参数里原样抄回。';
      const result = planPrune(
        f,
        ids,
        withLimit,
        { hardDelete: args.hardDelete === true, purgeSwitch: this.opts.cfg.allowExperiencePurge },
        nowIso(this.opts.timezone),
      );
      if (!result.ok) return `净化未执行：${result.error}`;
      await saveExperience(this.opts.deps, this.opts.dataDir, result.file);
      await this.refreshExperienceCount();
      await this.refreshPruneCount();
      const okCount = result.items.filter((item) => item.ok).length;
      const lines = result.items.map((item) => `${item.ok ? '✓' : '✗'} ${item.id}｜${item.action}：${item.detail}`);
      return [
        ...head,
        '',
        `执行：成功 ${okCount}/${result.items.length} 条；失败的 id 不在服务端候选集内，请重跑 mode=plan 后再提交。`,
        ...lines,
      ].join('\n');
    } catch (error) {
      return `失败：${errorText(error)}`;
    }
  }

  private async experiencePromoteTool(args: Record<string, unknown>, ctx: ToolCallContext): Promise<string> {
    if (!this.opts.cfg.allowExperience) return this.experienceGateOff();
    const parents = Array.isArray(args.parents) ? args.parents.filter((id): id is string => typeof id === 'string') : [];
    const text = typeof args.text === 'string' ? args.text.trim() : '';
    if (parents.length === 0) return 'parents 必填：1..5 个活跃 parent id。';
    if (!text) return 'text 必填：提炼后的正文不能为空。';
    try {
      if (ctx.signal?.aborted) return '调用已被宿主取消，未写盘。';
      const f = await loadExperience(this.opts.deps, this.opts.dataDir, nowIso(this.opts.timezone));
      const spec = {
        parents,
        text,
        ...(typeof args.kind === 'string' ? { kind: args.kind as ExperienceKind } : {}),
        ...(typeof args.skill === 'string' ? { skill: args.skill } : {}),
        ...(typeof args.expectGeneration === 'number' ? { expectGeneration: args.expectGeneration } : {}),
      };
      const result = planPromote(f, spec, nowIso(this.opts.timezone));
      if (!result.ok) return `提炼失败：${result.error}`;
      if (ctx.signal?.aborted) return '调用已被宿主取消，未写盘。';
      await saveExperience(this.opts.deps, this.opts.dataDir, result.file);
      await this.refreshExperienceCount();
      await this.refreshPruneCount();
      return [
        `已提炼新经验 ${result.entry.id}（第 ${result.entry.generation}/${MAX_GENERATION} 代）：「${result.entry.text.slice(0, 40)}${result.entry.text.length > 40 ? '…' : ''}」`,
        `parents：${(result.entry.parents ?? []).join(', ')}（字面未动，不归档、不退休）。`,
        'expectGeneration 是从当前 parents 推导的一致性校验（非并发锁）；防重复靠同源 24h 冷却与去重键。',
        'parents 满 14 天后会被 R4 判为可归档，届时新条目继续保留谱系引用。',
      ].join('\n');
    } catch (error) {
      return `失败：${errorText(error)}`;
    }
  }

  private async rescan(): Promise<void> {
    try {
      this.applyScan(await this.scanView());
    } catch {
      this.scanSummary = '扫描失败';
      this.skillNamesText = '扫描失败';
    }
  }

  /** 扫描结果的唯一落点：摘要与技能名前缀列表一起更新，别让两处各自漂移。 */
  private applyScan(view: ScanView): void {
    this.scanSummary = summarizeScan(view);
    this.skillNamesText = summarizeSkillNames(view.items.filter((item) => !item.disabled).map((item) => item.name));
  }

  /** 每次写操作之后：刷新计数与技能名列表（一次有界扫描）。 */
  private async afterWrite(): Promise<void> {
    await this.refreshCount();
    await this.rescan();
  }

  // —— 小工具 ——

  /** 解析来源并过 `allowLocalImport` 闸；返回人话错误而不是抛。 */
  private gateSource(args: Record<string, unknown>): { spec: SourceSpec } | { error: string } {
    const parsed = parseSource(args);
    if ('error' in parsed) return parsed;
    if (parsed.spec.kind === 'local' && !this.opts.cfg.allowLocalImport) {
      return {
        error: '本机导入已被配置关闭（worlds.skillinstall.allowLocalImport = false）。打开后模型可以读本机任意目录；改走 source=git 或 source=url 则不需要它。',
      };
    }
    if (parsed.spec.kind === 'market') {
      const gate = this.gateMarketSources();
      if ('error' in gate) return gate;
      return { spec: { ...parsed.spec, marketBase: gate.bases[0] } };
    }
    return parsed;
  }

  private installContext(): InstallContext {
    const cfg = this.opts.cfg;
    return {
      deps: this.opts.deps,
      dataDir: this.opts.dataDir,
      botDir: this.opts.botDir,
      targetDir: cfg.targetDir,
      maxFiles: Math.max(1, Math.trunc(cfg.maxFiles)),
      maxBytes: Math.max(1024, Math.trunc(cfg.maxBytes)),
      trashKeep: Math.max(0, Math.trunc(cfg.trashKeep)),
      marketBases: validMarketBases(cfg.marketSources),
      nowIso: () => nowIso(this.opts.timezone),
    };
  }

  private fetchOpts(signal?: AbortSignal): FetchOpts {
    const name = this.opts.cfg.tokenSecretName.trim();
    let token = '';
    if (name && this.opts.secret) {
      try {
        token = this.opts.secret(name);
      } catch {
        token = '';
      }
    }
    parseAllowedHosts(this.opts.cfg.allowedHosts); // 白名单在 deps 侧生效，这里只保证解析不抛
    return { timeoutMs: Math.max(1000, this.opts.cfg.httpTimeoutMs), token, ...(signal ? { signal } : {}) };
  }

  private async refreshCount(): Promise<void> {
    try {
      const manifest = await loadManifest(this.installContext());
      this.installedCount = Object.keys(manifest.installed).length;
    } catch {
      this.installedCount = 0;
    }
  }

  /** 活跃经验条数缓存（installedCount 同款模式）：start 与各经验写 handler 成功后刷新。 */
  private async refreshExperienceCount(): Promise<void> {
    try {
      const f = await loadExperience(this.opts.deps, this.opts.dataDir, nowIso(this.opts.timezone));
      this.experienceCount = f.entries.filter((entry) => entry.status === 'active').length;
    } catch {
      this.experienceCount = 0;
    }
  }

  /** 待净化计数缓存：口径不含 R1（无现场技能名时无法判定），start 与各经验写 handler 成功后刷新。 */
  private async refreshPruneCount(): Promise<void> {
    try {
      const f = await loadExperience(this.opts.deps, this.opts.dataDir, nowIso(this.opts.timezone));
      this.pruneCandidateCount = await this.pruneCandidateCountOf(f);
    } catch {
      this.pruneCandidateCount = 0;
    }
  }

  private async emit(type: string, textValue: string, trigger: 'flush' | 'piggyback'): Promise<void> {
    const host = this.host;
    if (!host) return;
    await host.pushEvent(
      {
        type,
        ts: nowIso(this.opts.timezone),
        source: this.id,
        origin: 'internal',
        senderKey: this.id,
        tags: ['snapshot'],
        text: textValue,
      },
      { trigger },
    );
  }
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** 面板方法的第一个参数是草稿对象；形状不对就明确报出来，别当成空来源去猜。 */
function asArgs(raw: unknown): Record<string, unknown> {
  return asObject(raw, '{ source, repo/url/localPath/id, name?, license? }');
}

function asObject(raw: unknown, shape: string): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error(`参数必须是对象：${shape}`);
  }
  return raw as Record<string, unknown>;
}

/** 市场搜索条数：缺省 20，夹到 1..MAX_MARKET_RESULTS。 */
function marketLimit(raw: unknown): number {
  const n = typeof raw === 'number' && Number.isFinite(raw) ? Math.trunc(raw) : 20;
  return Math.min(MAX_MARKET_RESULTS, Math.max(1, n));
}

/** 配置里的市场源：解析 + 只留合法的 https 基址（去重保序），供展示与溯源用。 */
function validMarketBases(raw: string): string[] {
  const bases: string[] = [];
  for (const item of parseMarketSources(raw)) {
    const parsed = parseMarketBase(item);
    if ('base' in parsed && !bases.includes(parsed.base)) bases.push(parsed.base);
  }
  return bases;
}

/** 面板侧写入闸的统一文案；工具侧各自保留原有的更具体措辞。 */
function writeOffMessage(): string {
  return '写入已被配置关闭（worlds.skillinstall.allowModelWrite = false）。请先在面板顶部打开「允许写入」，或先用预览。';
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** 扫描摘要进环境提示词：一句话，别把整张表塞进 system 前缀。 */
function summarizeScan(view: ScanView): string {
  if (view.items.length === 0 && view.missing.length === 0) return '技能目录是空的';
  const parts = [`启用 ${view.enabled}`, `停用 ${view.disabled}`, `未纳管 ${view.unmanaged}`];
  if (view.missing.length > 0) parts.push(`清单残留 ${view.missing.length}`);
  return parts.join(' · ');
}

/**
 * 技能名前缀列表进环境提示词：只给已启用的名字，有数量与长度上限。
 * 技能多时宁可截断并标总数，也不让 system 前缀随安装数线性膨胀。
 */
function summarizeSkillNames(names: readonly string[]): string {
  if (names.length === 0) return '无';
  const shown = names
    .slice(0, MAX_PROMPT_SKILLS)
    .map((name) => (name.length > MAX_PROMPT_SKILL_NAME ? `${name.slice(0, MAX_PROMPT_SKILL_NAME)}…` : name));
  const more = names.length > MAX_PROMPT_SKILLS ? ` …共 ${names.length} 个` : '';
  return shown.join(', ') + more;
}
