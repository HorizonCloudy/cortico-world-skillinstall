import type { ConfigGroup } from 'cortico/core/types.ts';
import { DEFAULT_MARKET_BASE } from './market.ts';

/**
 * `worlds.skillinstall` 段。`enabled` 由 WorldSection 提供，不进配置组。
 *
 * 这里没有任何厂商白名单——来源是开放的三档，安全靠三道闸：
 * `allowModelWrite`（能不能写）、`allowLocalImport`（能不能读本机）、`allowedHosts`（url 能去哪）。
 */
export interface SkillinstallConfig {
  enabled: boolean;
  /** 安全闸：false 时模型不能安装也不能卸载。 */
  allowModelWrite: boolean;
  /** 安全闸：false 时不允许 source=local（等于禁止读本机任意目录）。 */
  allowLocalImport: boolean;
  /** 相对 botDir 的技能目录。 */
  targetDir: string;
  maxFiles: number;
  maxBytes: number;
  /** 逗号分隔的 url 来源主机白名单；空串表示任意 https。 */
  allowedHosts: string;
  httpTimeoutMs: number;
  tokenSecretName: string;
  /** 回收站保留份数，超出按最旧清理。 */
  trashKeep: number;
  /** 启动时自动扫一次技能目录，把「启用/停用/未纳管」计数喂给环境提示词。 */
  autoScan: boolean;
  /** 安全闸：false 时经验三工具（含读取）一律回引导文案。v0.5.0 契约 D/必改5。 */
  allowExperience: boolean;
  /** 物理删闸：false 时经验净化的 hardDelete 整单前置拒绝；只归档不需要它。v0.6.0 必改1。 */
  allowExperiencePurge: boolean;
  /** 技能市场源列表（逗号/换行分隔的 skills.sh 兼容 API 基址）；空串关闭市场。 */
  marketSources: string;
}

export const SKILLINSTALL_ID = 'skillinstall';

export const SKILLINSTALL_DEFAULTS = (): SkillinstallConfig => ({
  enabled: false,
  allowModelWrite: false,
  allowLocalImport: false,
  targetDir: 'skills',
  maxFiles: 64,
  maxBytes: 1048576,
  allowedHosts: '',
  httpTimeoutMs: 10000,
  tokenSecretName: 'GITHUB_TOKEN',
  trashKeep: 20,
  autoScan: true,
  allowExperience: false,
  allowExperiencePurge: false,
  marketSources: DEFAULT_MARKET_BASE,
});

export function parseAllowedHosts(raw: string): string[] {
  return raw
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
}

export const SKILLINSTALL_CONFIG_GROUP: ConfigGroup = {
  id: 'world:skillinstall',
  owner: 'world:skillinstall',
  schema: {
    type: 'object',
    title: '技能管理器',
    properties: {
      'worlds.skillinstall.allowModelWrite': {
        type: 'boolean',
        title: '允许模型安装/卸载',
        'x-hot': true,
        description: '关着时模型只能预览，不能写入或删除。',
      },
      'worlds.skillinstall.allowLocalImport': {
        type: 'boolean',
        title: '允许从本机目录导入',
        'x-hot': true,
        description: '打开后模型可以读本机任意目录并当作 skill 安装，等于放开本机文件读取，默认关。',
      },
      'worlds.skillinstall.targetDir': {
        type: 'string',
        title: '技能目录',
        'x-hot': true,
        description: '相对部署目录（botDir）的路径，必须在部署目录之内。',
      },
      'worlds.skillinstall.maxFiles': {
        type: 'integer',
        title: '单次安装文件上限',
        minimum: 1,
        maximum: 500,
        'x-hot': true,
        description: '超过就整单拒绝，不做部分安装。',
      },
      'worlds.skillinstall.maxBytes': {
        type: 'integer',
        title: '单次安装体积上限（字节）',
        minimum: 1024,
        maximum: 20971520,
        'x-hot': true,
        description: '默认 1 MiB。',
      },
      'worlds.skillinstall.allowedHosts': {
        type: 'string',
        title: '允许的下载主机',
        'x-hot': true,
        description: '逗号分隔的主机名，只对 url 来源生效；留空表示任意 https 主机。',
      },
      'worlds.skillinstall.httpTimeoutMs': {
        type: 'integer',
        title: '请求超时（毫秒）',
        minimum: 1000,
        maximum: 60000,
        'x-hot': true,
        description: '单次远端请求的等待上限。',
      },
      'worlds.skillinstall.tokenSecretName': {
        type: 'string',
        title: 'GitHub 令牌的密钥名',
        'x-hot': true,
        description: '留空表示匿名访问（60 次/小时）。只用于 git 来源。',
      },
      'worlds.skillinstall.trashKeep': {
        type: 'integer',
        title: '回收站保留份数',
        minimum: 0,
        maximum: 200,
        'x-hot': true,
        description: '卸载不硬删，超过这个份数按最旧清理；0 表示不保留。',
      },
      'worlds.skillinstall.autoScan': {
        type: 'boolean',
        title: '启动时自动扫描技能目录',
        'x-hot': true,
        description: '扫一次技能目录，把启用/停用/未纳管的计数写进环境提示词。只读，不动文件。',
      },
      'worlds.skillinstall.allowExperience': {
        type: 'boolean',
        title: '允许记录/整理经验',
        'x-hot': true,
        description:
          '打开后模型可以记踩坑心得（skillinstall_experience_note）、翻看（list）、合并退休旧条目（organize）及净化/提炼（prune / promote）；关着时五个工具一律回引导文案。经验只存本包 dataDir 的一个 JSON，不进 system 正文，默认关。',
      },
      'worlds.skillinstall.allowExperiencePurge': {
        type: 'boolean',
        title: '允许经验物理删除（不可恢复）',
        'x-hot': true,
        description:
          '默认关。净化 apply 带 hardDelete=true 时若本开关关着，整单拒绝并提示改归档；打开后仍需 confirm + ids 在服务端候选集内才物理删。归档（默认动作）不需要本开关。',
      },
      'worlds.skillinstall.marketSources': {
        type: 'string',
        title: '技能市场源（列表）',
        'x-hot': true,
        description:
          '逗号或换行分隔的市场 API 基址列表，默认 https://skills.sh；留空关闭市场。搜索查全部源，安装按顺序回退。只接受 https，且 allowedHosts 非空时每个主机都必须在白名单里。',
      },
    },
  },
};
