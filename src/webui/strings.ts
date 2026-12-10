/**
 * 面板文案。宿主不翻译、不告警，扩展自己带表：`zh-Hant` 读中文，其余读英文。
 */
import type { Language } from 'cortico/core/language.ts';

export interface PanelText {
  panelTitle: string;
  panelDesc: string;

  statInstalled: string;
  statBytes: string;
  statWrite: string;
  writeOn: string;
  writeOff: string;

  gateTitle: string;
  gateDesc: string;
  allowWrite: string;
  allowWriteHint: string;
  allowLocal: string;
  allowLocalHint: string;
  targetDir: string;
  targetDirHint: string;
  saveGate: string;
  saving: string;
  gateSaved: string;

  sourceTitle: string;
  sourceDesc: string;
  kindGit: string;
  kindUrl: string;
  kindLocal: string;
  repo: string;
  repoHint: string;
  gitRef: string;
  gitRefHint: string;
  gitPath: string;
  gitPathHint: string;
  urlLabel: string;
  urlHint: string;
  localPath: string;
  localHint: string;
  nameLabel: string;
  nameHint: string;
  licenseLabel: string;
  licenseHint: string;

  previewBtn: string;
  installBtn: string;
  previewing: string;
  installing: string;
  needSource: string;

  marketTitle: string;
  marketDesc: string;
  marketSearchHint: string;
  marketSearchBtn: string;
  searching: string;
  marketEmpty: string;
  marketOff: string;
  marketStale: (note: string) => string;
  marketColInstalls: string;
  marketPreview: string;
  marketInstall: string;
  marketInstalledOk: (name: string) => string;
  marketNoQuery: string;
  marketSourcesTitle: string;
  marketSourcesHint: string;
  marketSourcePlaceholder: string;
  marketSourceAdd: string;
  marketSourceRemove: string;
  marketSourcesEmpty: string;
  marketSourcesSaved: string;

  previewTitle: string;
  existsWarn: string;
  previewSummary: (files: number, bytes: number) => string;
  colFile: string;
  colBytes: string;
  auditTitle: string;
  noAudit: string;
  skippedTitle: string;

  installedTitle: string;
  installedDesc: string;
  colName: string;
  colSource: string;
  colFiles: string;
  colTime: string;
  colTarget: string;
  removeBtn: string;
  removeConfirm: (name: string) => string;
  emptyInstalled: string;
  installedOk: (name: string, files: number, bytes: number) => string;
  removedOk: (name: string) => string;

  writeOffHint: string;

  statScan: string;
  skillTitle: string;
  skillDesc: string;
  rescanBtn: string;
  rescanning: string;
  colStatus: string;
  colManaged: string;
  statusOn: string;
  statusOff: string;
  managedTag: string;
  unmanagedTag: string;
  actionEnable: string;
  actionDisable: string;
  adoptBtn: string;
  adoptHint: string;
  toggleOk: (name: string, enabled: boolean) => string;
  adoptOk: (name: string, files: number) => string;
  missingTitle: string;
  missingHint: string;
  scanEmpty: string;
  disabledDirHint: string;

  selectAll: string;
  selectNone: string;
  selectedCount: (n: number, total: number) => string;
  rowSelectHint: (name: string) => string;
  bulkEnable: string;
  bulkDisable: string;
  bulkAdopt: string;
  bulkRemove: string;
  bulkWorking: string;
  bulkConfirm: (n: number) => string;
  bulkNoTarget: string;
  bulkDone: (ok: number, failed: number) => string;
  bulkFailedLine: (name: string, detail: string) => string;
  bulkMore: (n: number) => string;
}

const zh = (): PanelText => ({
  panelTitle: '技能管理器',
  panelDesc: '从任意 git 仓、任意 https 直链或本机目录装一个 skill。写入默认关着，只做预览也不写盘。',

  statInstalled: '已装',
  statBytes: '占用',
  statWrite: '写入闸',
  writeOn: '已开',
  writeOff: '关着',

  gateTitle: '开关与目录',
  gateDesc: '这两个开关是给模型的闸：关着时模型只能预览。改完立刻生效，不用重启。',
  allowWrite: '允许写入（安装 / 卸载）',
  allowWriteHint: '关着时面板上的安装与卸载按钮不可用，模型也装不了。',
  allowLocal: '允许本机目录来源',
  allowLocalHint: '打开后可以读本机任意目录并当作 skill 安装，等于放开本机文件读取。',
  targetDir: '技能目录',
  targetDirHint: '相对部署目录（botDir）的路径，必须在部署目录之内。',
  saveGate: '保存',
  saving: '保存中…',
  gateSaved: '已保存',

  sourceTitle: '装一个',
  sourceDesc: '只有 git 需要 path（指向含 SKILL.md 的目录）。名字留空就按目录名或 SKILL.md 的 name 猜。',
  kindGit: 'git 仓',
  kindUrl: 'https 直链',
  kindLocal: '本机目录',
  repo: '仓库',
  repoHint: 'owner/name，也接受 https://github.com/owner/name',
  gitRef: '分支 / 标签',
  gitRefHint: '缺省 main',
  gitPath: '仓库内目录',
  gitPathHint: '如 skills/pdf',
  urlLabel: '直链',
  urlHint: 'https://…/SKILL.md',
  localPath: '本机路径',
  localHint: '绝对路径，指向一个 skill 目录',
  nameLabel: '安装名',
  nameHint: '小写字母数字与 . _ -，留空自动猜',
  licenseLabel: '许可声明',
  licenseHint: '可选，原样记进追溯记录',

  previewBtn: '预览',
  installBtn: '安装',
  previewing: '预览中…',
  installing: '安装中…',
  needSource: '先把来源填全。',

  marketTitle: '技能市场',
  marketDesc: '从市场搜 skill，预览后一键安装。市场内容是第三方数据：安装前先看预览里的文件清单与安全标记。',
  marketSearchHint: '关键词，如 pdf、web testing',
  marketSearchBtn: '搜索',
  searching: '搜索中…',
  marketEmpty: '没有结果。换个关键词，或改用手输来源。',
  marketOff: '市场未配置（worlds.skillinstall.marketSources 为空），只能手输来源。',
  marketStale: (note) => `市场不可达（${note}），下面是上次成功的结果。`,
  marketColInstalls: '安装量',
  marketPreview: '预览',
  marketInstall: '安装',
  marketInstalledOk: (name) => `已从市场安装 ${name}。`,
  marketNoQuery: '先填关键词。',
  marketSourcesTitle: '市场源',
  marketSourcesHint: '可加多组源：搜索查全部源并合并去重，安装按列表顺序回退。只接受 https，allowedHosts 非空时每个主机都要在白名单里。',
  marketSourcePlaceholder: 'https://skills.sh',
  marketSourceAdd: '添加',
  marketSourceRemove: '删除',
  marketSourcesEmpty: '还没有市场源，市场关闭。',
  marketSourcesSaved: '市场源已保存。',

  previewTitle: '预览',
  existsWarn: '同名已存在。安装会覆盖（会先写临时目录，全量成功才换上去）。',
  previewSummary: (files, bytes) => `${files} 个文件 / ${bytes} 字节`,
  colFile: '文件',
  colBytes: '字节',
  auditTitle: '安全标记（只提示，不阻断）',
  noAudit: '没有命中任何标记。',
  skippedTitle: '跳过的内容',

  installedTitle: '已装',
  installedDesc: '卸载不硬删：文件移到部署数据目录的回收站，超过保留份数才清最旧的。',
  colName: '名字',
  colSource: '来源',
  colFiles: '文件',
  colTime: '安装时间',
  colTarget: '目录',
  removeBtn: '卸载',
  removeConfirm: (name) => `卸载 ${name}？文件会移到回收站，可以手动找回。`,
  emptyInstalled: '还没装过任何 skill。',
  installedOk: (name, files, bytes) => `已装 ${name}：${files} 个文件，${bytes} 字节。`,
  removedOk: (name) => `已卸载 ${name}，文件已进回收站。`,

  writeOffHint: '写入闸关着。要真装，先在上面打开「允许写入」。',

  statScan: '本机技能',
  skillTitle: '本机技能',
  skillDesc: '这张表读的是技能目录本身：启用的在里面，停用的被挪进 .disabled/。停用不删内容，随时可恢复。',
  rescanBtn: '重新扫描',
  rescanning: '扫描中…',
  colStatus: '状态',
  colManaged: '纳管',
  statusOn: '启用',
  statusOff: '停用',
  managedTag: '已纳管',
  unmanagedTag: '未纳管',
  actionEnable: '启用',
  actionDisable: '停用',
  adoptBtn: '纳管',
  adoptHint: '纳管只是把这条记进清单，之后才能启停与卸载；不改文件。',
  toggleOk: (name, enabled) => `已${enabled ? '启用' : '停用'} ${name}。`,
  adoptOk: (name, files) => `已纳管 ${name}（${files} 个文件）。`,
  missingTitle: '清单残留',
  missingHint: '清单里有、磁盘上找不到。可能被手动删了，卸载一次即可清掉记录。',
  scanEmpty: '技能目录里还没有含 SKILL.md 的技能。',
  disabledDirHint: '停用目录：.disabled/（在技能目录下）',

  selectAll: '全选',
  selectNone: '全不选',
  selectedCount: (n, total) => `已选 ${n} / ${total}`,
  rowSelectHint: (name) => `选中 ${name}`,
  bulkEnable: '批量启用',
  bulkDisable: '批量停用',
  bulkAdopt: '批量纳管',
  bulkRemove: '批量卸载',
  bulkWorking: '批量处理中',
  bulkConfirm: (n) => `卸载选中的 ${n} 个技能？文件会移到回收站，可以手动找回。`,
  bulkNoTarget: '勾选的技能里没有符合这个动作的（比如未纳管的不能启停，已停用的不能再停用）。',
  bulkDone: (ok, failed) => `批量完成：成功 ${ok} 个${failed > 0 ? `，失败 ${failed} 个` : ''}。`,
  bulkFailedLine: (name, detail) => `${name}：${detail}`,
  bulkMore: (n) => `另有 ${n} 个失败未列出`,
});

const en = (): PanelText => ({
  panelTitle: 'Skill manager',
  panelDesc: 'Install a skill from any git repo, any https direct link, or a local directory. Writing is off by default; previewing never touches disk.',

  statInstalled: 'Installed',
  statBytes: 'On disk',
  statWrite: 'Write gate',
  writeOn: 'open',
  writeOff: 'closed',

  gateTitle: 'Gates and target',
  gateDesc: 'These two gates govern the model: while closed it can only preview. Changes apply immediately, no restart.',
  allowWrite: 'Allow writes (install / remove)',
  allowWriteHint: 'While closed the install and remove buttons are disabled, and the model cannot write either.',
  allowLocal: 'Allow local directory sources',
  allowLocalHint: 'Opening this lets the model read any local directory and install it as a skill — that is local file read access.',
  targetDir: 'Skill directory',
  targetDirHint: 'Relative to the deployment directory (botDir); must stay inside it.',
  saveGate: 'Save',
  saving: 'Saving…',
  gateSaved: 'Saved',

  sourceTitle: 'Install one',
  sourceDesc: 'Only git needs a path (the directory holding SKILL.md). Leave the name empty to derive it from the directory or the SKILL.md name.',
  kindGit: 'git repo',
  kindUrl: 'https link',
  kindLocal: 'Local dir',
  repo: 'Repository',
  repoHint: 'owner/name, or https://github.com/owner/name',
  gitRef: 'Branch / tag',
  gitRefHint: 'defaults to main',
  gitPath: 'Directory in repo',
  gitPathHint: 'e.g. skills/pdf',
  urlLabel: 'Direct link',
  urlHint: 'https://…/SKILL.md',
  localPath: 'Local path',
  localHint: 'Absolute path to a skill directory',
  nameLabel: 'Install name',
  nameHint: 'lowercase letters, digits and . _ -; empty = derive it',
  licenseLabel: 'License',
  licenseHint: 'Optional; recorded verbatim in the provenance file',

  previewBtn: 'Preview',
  installBtn: 'Install',
  previewing: 'Previewing…',
  installing: 'Installing…',
  needSource: 'Fill in the source first.',

  marketTitle: 'Skill market',
  marketDesc: 'Search the market, preview, then install in one click. Market content is third-party: check the file list and safety markers in the preview first.',
  marketSearchHint: 'keywords, e.g. pdf, web testing',
  marketSearchBtn: 'Search',
  searching: 'Searching…',
  marketEmpty: 'No results. Try other keywords, or enter a source by hand.',
  marketOff: 'Market not configured (worlds.skillinstall.marketSources is empty); enter a source by hand.',
  marketStale: (note) => `Market unreachable (${note}); showing the last successful result.`,
  marketColInstalls: 'Installs',
  marketPreview: 'Preview',
  marketInstall: 'Install',
  marketInstalledOk: (name) => `Installed ${name} from the market.`,
  marketNoQuery: 'Enter keywords first.',
  marketSourcesTitle: 'Market sources',
  marketSourcesHint: 'Add any number of sources: search queries all of them and merges duplicates; install falls back in list order. https only; when allowedHosts is set every host must be on it.',
  marketSourcePlaceholder: 'https://skills.sh',
  marketSourceAdd: 'Add',
  marketSourceRemove: 'Remove',
  marketSourcesEmpty: 'No market source yet; the market is off.',
  marketSourcesSaved: 'Market sources saved.',

  previewTitle: 'Preview',
  existsWarn: 'A skill with this name already exists. Installing overwrites it (written to a temp directory first, swapped in only when complete).',
  previewSummary: (files, bytes) => `${files} files / ${bytes} bytes`,
  colFile: 'File',
  colBytes: 'Bytes',
  auditTitle: 'Safety markers (advisory, not blocking)',
  noAudit: 'No markers matched.',
  skippedTitle: 'Skipped',

  installedTitle: 'Installed',
  installedDesc: 'Removal never hard-deletes: files move to the trash under the deployment data directory, and only the oldest beyond the keep count are cleared.',
  colName: 'Name',
  colSource: 'Source',
  colFiles: 'Files',
  colTime: 'Installed at',
  colTarget: 'Directory',
  removeBtn: 'Remove',
  removeConfirm: (name) => `Remove ${name}? Files move to the trash, so you can restore them by hand.`,
  emptyInstalled: 'Nothing installed yet.',
  installedOk: (name, files, bytes) => `Installed ${name}: ${files} files, ${bytes} bytes.`,
  removedOk: (name) => `Removed ${name}; files are in the trash.`,

  writeOffHint: 'The write gate is closed. Open "Allow writes" above to actually install.',

  statScan: 'On disk',
  skillTitle: 'Skills on disk',
  skillDesc: 'This table reads the skill directory itself: enabled skills live in it, disabled ones move into .disabled/. Disabling deletes nothing and is reversible.',
  rescanBtn: 'Rescan',
  rescanning: 'Scanning…',
  colStatus: 'Status',
  colManaged: 'Managed',
  statusOn: 'enabled',
  statusOff: 'disabled',
  managedTag: 'managed',
  unmanagedTag: 'unmanaged',
  actionEnable: 'Enable',
  actionDisable: 'Disable',
  adoptBtn: 'Adopt',
  adoptHint: 'Adopting only records the entry in the manifest so you can toggle or remove it; files are untouched.',
  toggleOk: (name, enabled) => `${name} ${enabled ? 'enabled' : 'disabled'}.`,
  adoptOk: (name, files) => `Adopted ${name} (${files} files).`,
  missingTitle: 'Manifest leftovers',
  missingHint: 'Recorded in the manifest but missing on disk. Remove once to clear the record.',
  scanEmpty: 'No directory under the skill root has a SKILL.md yet.',
  disabledDirHint: 'Disabled directory: .disabled/ under the skill root',

  selectAll: 'Select all',
  selectNone: 'Select none',
  selectedCount: (n, total) => `${n} of ${total} selected`,
  rowSelectHint: (name) => `Select ${name}`,
  bulkEnable: 'Enable selected',
  bulkDisable: 'Disable selected',
  bulkAdopt: 'Adopt selected',
  bulkRemove: 'Remove selected',
  bulkWorking: 'Working on',
  bulkConfirm: (n) => `Remove the ${n} selected skills? Files move to the trash, so you can restore them by hand.`,
  bulkNoTarget: 'None of the selected skills fit this action (unmanaged ones cannot be toggled, already-disabled ones cannot be disabled again).',
  bulkDone: (ok, failed) => `Bulk done: ${ok} succeeded${failed > 0 ? `, ${failed} failed` : ''}.`,
  bulkFailedLine: (name, detail) => `${name}: ${detail}`,
  bulkMore: (n) => `${n} more failures not listed`,
});

export function panelText(language: Language): PanelText {
  return language === 'zh' || language === 'zh-Hant' ? zh() : en();
}
