import { describeTools, type WorldDefinition } from 'cortico/world.ts';
import { SKILLINSTALL_DEFAULTS, SKILLINSTALL_ID, parseAllowedHosts, type SkillinstallConfig } from './config.ts';
import { createInstallDeps } from './deps.ts';
import { SKILLINSTALL_TOOL_DECLS, SkillinstallWorld } from './world.ts';

export const SKILLINSTALL: WorldDefinition<SkillinstallConfig> = {
  id: SKILLINSTALL_ID,
  label: '技能管理器',
  defaults: () => ({ ...SKILLINSTALL_DEFAULTS() }),
  create: (ctx) =>
    new SkillinstallWorld({
      cfg: ctx.cfg,
      timezone: ctx.timezone,
      dataDir: ctx.dataDir,
      botDir: ctx.botDir,
      deps: createInstallDeps({ allowedHosts: parseAllowedHosts(ctx.cfg.allowedHosts) }),
      secret: (name) => ctx.secret(name),
    }),
  describe: {
    tools: describeTools(SKILLINSTALL_TOOL_DECLS, {
      skillinstall_preview: {
        zh: '预览任意来源的一次安装：会写哪些文件、目标目录与安全标记。',
        en: 'Preview an install from any source: files, target directory, and audit flags.',
      },
      skillinstall_install: {
        zh: '按任意来源（git 仓 / https 直链 / 本机目录）把 skill 装进技能目录。',
        en: 'Install a skill from any source (git repo / https URL / local directory).',
      },
      skillinstall_list: {
        zh: '列出已安装的 skill 与其来源。',
        en: 'List installed skills with their sources.',
      },
      skillinstall_remove: {
        zh: '把已安装的 skill 移进回收站。',
        en: 'Move an installed skill to the trash.',
      },
      skillinstall_scan: {
        zh: '扫描本机技能目录：逐条给出启用/停用、是否纳管、文件数与大小。',
        en: 'Scan the skill directory: enabled or disabled, managed or not, file count and size.',
      },
      skillinstall_adopt: {
        zh: '把磁盘上已有、但清单里没有的技能纳入管理。',
        en: 'Adopt a skill already on disk but missing from the manifest.',
      },
      skillinstall_toggle: {
        zh: '启用或停用一个已纳管的技能（只挪目录，不删内容）。',
        en: 'Enable or disable an adopted skill (moves the directory, deletes nothing).',
      },
      skillinstall_bulk: {
        zh: '批量启用、停用、纳管或卸载多个技能，逐条回结果。',
        en: 'Enable, disable, adopt, or remove many skills at once, with per-item results.',
      },
      skillinstall_experience_note: {
        zh: '记一条经验：失败教训、来源套路、审计解读或小贴士，需开启经验开关。',
        en: 'Record one experience entry (failure lesson, source pattern, audit note or tip); requires the experience switch.',
      },
      skillinstall_experience_list: {
        zh: '翻看已记的经验，可按类型过滤、附带已退休条目，需开启经验开关。',
        en: 'List recorded experiences, optionally filtered by kind and including retired entries; requires the experience switch.',
      },
      skillinstall_experience_organize: {
        zh: '整理经验库：合并相近条目或退休过时条目，逐条回结果，需开启经验开关。',
        en: 'Tidy experiences: merge similar entries or retire outdated ones, per-item results; requires the experience switch.',
      },
      skillinstall_experience_prune: {
        zh: '经验净化：audit 体检 / plan 出执行参数 / apply 逐条归档；物理删需另开 allowExperiencePurge，需开启经验开关。',
        en: 'Prune experiences: audit / plan / apply with per-item results; physical purge needs allowExperiencePurge; requires the experience switch.',
      },
      skillinstall_experience_promote: {
        zh: '把多条活跃经验蒸馏成一条更高代次的新条目，旧条目不动；代次到顶请改走 organize，需开启经验开关。',
        en: 'Promote several active experiences into one higher-generation entry without touching the parents; requires the experience switch.',
      },
      skillinstall_market_search: {
        zh: '搜索技能市场：按关键词找可安装的 skill，回 id、来源与安装量。',
        en: 'Search the skill market: find installable skills by keyword with id, source and install count.',
      },
    }),
    events: [
      { type: 'skillinstall.installed', description: { zh: '安装、卸载、纳管或启停完成。', en: 'An install, removal, adoption, or toggle finished.' } },
      { type: 'skillinstall.failed', description: { zh: '安装失败。', en: 'An install failed.' } },
    ],
  },
};
