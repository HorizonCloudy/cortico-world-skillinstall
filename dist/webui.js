// src/panel-types.ts
var MANAGE_PANEL = "manage";

// src/webui/strings.ts
var zh = () => ({
  panelTitle: "\u6280\u80FD\u7BA1\u7406\u5668",
  panelDesc: "\u4ECE\u4EFB\u610F git \u4ED3\u3001\u4EFB\u610F https \u76F4\u94FE\u6216\u672C\u673A\u76EE\u5F55\u88C5\u4E00\u4E2A skill\u3002\u5199\u5165\u9ED8\u8BA4\u5173\u7740\uFF0C\u53EA\u505A\u9884\u89C8\u4E5F\u4E0D\u5199\u76D8\u3002",
  statInstalled: "\u5DF2\u88C5",
  statBytes: "\u5360\u7528",
  statWrite: "\u5199\u5165\u95F8",
  writeOn: "\u5DF2\u5F00",
  writeOff: "\u5173\u7740",
  gateTitle: "\u5F00\u5173\u4E0E\u76EE\u5F55",
  gateDesc: "\u8FD9\u4E24\u4E2A\u5F00\u5173\u662F\u7ED9\u6A21\u578B\u7684\u95F8\uFF1A\u5173\u7740\u65F6\u6A21\u578B\u53EA\u80FD\u9884\u89C8\u3002\u6539\u5B8C\u7ACB\u523B\u751F\u6548\uFF0C\u4E0D\u7528\u91CD\u542F\u3002",
  allowWrite: "\u5141\u8BB8\u5199\u5165\uFF08\u5B89\u88C5 / \u5378\u8F7D\uFF09",
  allowWriteHint: "\u5173\u7740\u65F6\u9762\u677F\u4E0A\u7684\u5B89\u88C5\u4E0E\u5378\u8F7D\u6309\u94AE\u4E0D\u53EF\u7528\uFF0C\u6A21\u578B\u4E5F\u88C5\u4E0D\u4E86\u3002",
  allowLocal: "\u5141\u8BB8\u672C\u673A\u76EE\u5F55\u6765\u6E90",
  allowLocalHint: "\u6253\u5F00\u540E\u53EF\u4EE5\u8BFB\u672C\u673A\u4EFB\u610F\u76EE\u5F55\u5E76\u5F53\u4F5C skill \u5B89\u88C5\uFF0C\u7B49\u4E8E\u653E\u5F00\u672C\u673A\u6587\u4EF6\u8BFB\u53D6\u3002",
  targetDir: "\u6280\u80FD\u76EE\u5F55",
  targetDirHint: "\u76F8\u5BF9\u90E8\u7F72\u76EE\u5F55\uFF08botDir\uFF09\u7684\u8DEF\u5F84\uFF0C\u5FC5\u987B\u5728\u90E8\u7F72\u76EE\u5F55\u4E4B\u5185\u3002",
  saveGate: "\u4FDD\u5B58",
  saving: "\u4FDD\u5B58\u4E2D\u2026",
  gateSaved: "\u5DF2\u4FDD\u5B58",
  sourceTitle: "\u88C5\u4E00\u4E2A",
  sourceDesc: "\u53EA\u6709 git \u9700\u8981 path\uFF08\u6307\u5411\u542B SKILL.md \u7684\u76EE\u5F55\uFF09\u3002\u540D\u5B57\u7559\u7A7A\u5C31\u6309\u76EE\u5F55\u540D\u6216 SKILL.md \u7684 name \u731C\u3002",
  kindGit: "git \u4ED3",
  kindUrl: "https \u76F4\u94FE",
  kindLocal: "\u672C\u673A\u76EE\u5F55",
  repo: "\u4ED3\u5E93",
  repoHint: "owner/name\uFF0C\u4E5F\u63A5\u53D7 https://github.com/owner/name",
  gitRef: "\u5206\u652F / \u6807\u7B7E",
  gitRefHint: "\u7F3A\u7701 main",
  gitPath: "\u4ED3\u5E93\u5185\u76EE\u5F55",
  gitPathHint: "\u5982 skills/pdf",
  urlLabel: "\u76F4\u94FE",
  urlHint: "https://\u2026/SKILL.md",
  localPath: "\u672C\u673A\u8DEF\u5F84",
  localHint: "\u7EDD\u5BF9\u8DEF\u5F84\uFF0C\u6307\u5411\u4E00\u4E2A skill \u76EE\u5F55",
  nameLabel: "\u5B89\u88C5\u540D",
  nameHint: "\u5C0F\u5199\u5B57\u6BCD\u6570\u5B57\u4E0E . _ -\uFF0C\u7559\u7A7A\u81EA\u52A8\u731C",
  licenseLabel: "\u8BB8\u53EF\u58F0\u660E",
  licenseHint: "\u53EF\u9009\uFF0C\u539F\u6837\u8BB0\u8FDB\u8FFD\u6EAF\u8BB0\u5F55",
  previewBtn: "\u9884\u89C8",
  installBtn: "\u5B89\u88C5",
  previewing: "\u9884\u89C8\u4E2D\u2026",
  installing: "\u5B89\u88C5\u4E2D\u2026",
  needSource: "\u5148\u628A\u6765\u6E90\u586B\u5168\u3002",
  marketTitle: "\u6280\u80FD\u5E02\u573A",
  marketDesc: "\u4ECE\u5E02\u573A\u641C skill\uFF0C\u9884\u89C8\u540E\u4E00\u952E\u5B89\u88C5\u3002\u5E02\u573A\u5185\u5BB9\u662F\u7B2C\u4E09\u65B9\u6570\u636E\uFF1A\u5B89\u88C5\u524D\u5148\u770B\u9884\u89C8\u91CC\u7684\u6587\u4EF6\u6E05\u5355\u4E0E\u5B89\u5168\u6807\u8BB0\u3002",
  marketSearchHint: "\u5173\u952E\u8BCD\uFF0C\u5982 pdf\u3001web testing",
  marketSearchBtn: "\u641C\u7D22",
  searching: "\u641C\u7D22\u4E2D\u2026",
  marketEmpty: "\u6CA1\u6709\u7ED3\u679C\u3002\u6362\u4E2A\u5173\u952E\u8BCD\uFF0C\u6216\u6539\u7528\u624B\u8F93\u6765\u6E90\u3002",
  marketOff: "\u5E02\u573A\u672A\u914D\u7F6E\uFF08worlds.skillinstall.marketSources \u4E3A\u7A7A\uFF09\uFF0C\u53EA\u80FD\u624B\u8F93\u6765\u6E90\u3002",
  marketStale: (note) => `\u5E02\u573A\u4E0D\u53EF\u8FBE\uFF08${note}\uFF09\uFF0C\u4E0B\u9762\u662F\u4E0A\u6B21\u6210\u529F\u7684\u7ED3\u679C\u3002`,
  marketColInstalls: "\u5B89\u88C5\u91CF",
  marketPreview: "\u9884\u89C8",
  marketInstall: "\u5B89\u88C5",
  marketInstalledOk: (name) => `\u5DF2\u4ECE\u5E02\u573A\u5B89\u88C5 ${name}\u3002`,
  marketNoQuery: "\u5148\u586B\u5173\u952E\u8BCD\u3002",
  marketSourcesTitle: "\u5E02\u573A\u6E90",
  marketSourcesHint: "\u53EF\u52A0\u591A\u7EC4\u6E90\uFF1A\u641C\u7D22\u67E5\u5168\u90E8\u6E90\u5E76\u5408\u5E76\u53BB\u91CD\uFF0C\u5B89\u88C5\u6309\u5217\u8868\u987A\u5E8F\u56DE\u9000\u3002\u53EA\u63A5\u53D7 https\uFF0CallowedHosts \u975E\u7A7A\u65F6\u6BCF\u4E2A\u4E3B\u673A\u90FD\u8981\u5728\u767D\u540D\u5355\u91CC\u3002",
  marketSourcePlaceholder: "https://skills.sh",
  marketSourceAdd: "\u6DFB\u52A0",
  marketSourceRemove: "\u5220\u9664",
  marketSourcesEmpty: "\u8FD8\u6CA1\u6709\u5E02\u573A\u6E90\uFF0C\u5E02\u573A\u5173\u95ED\u3002",
  marketSourcesSaved: "\u5E02\u573A\u6E90\u5DF2\u4FDD\u5B58\u3002",
  previewTitle: "\u9884\u89C8",
  existsWarn: "\u540C\u540D\u5DF2\u5B58\u5728\u3002\u5B89\u88C5\u4F1A\u8986\u76D6\uFF08\u4F1A\u5148\u5199\u4E34\u65F6\u76EE\u5F55\uFF0C\u5168\u91CF\u6210\u529F\u624D\u6362\u4E0A\u53BB\uFF09\u3002",
  previewSummary: (files, bytes) => `${files} \u4E2A\u6587\u4EF6 / ${bytes} \u5B57\u8282`,
  colFile: "\u6587\u4EF6",
  colBytes: "\u5B57\u8282",
  auditTitle: "\u5B89\u5168\u6807\u8BB0\uFF08\u53EA\u63D0\u793A\uFF0C\u4E0D\u963B\u65AD\uFF09",
  noAudit: "\u6CA1\u6709\u547D\u4E2D\u4EFB\u4F55\u6807\u8BB0\u3002",
  skippedTitle: "\u8DF3\u8FC7\u7684\u5185\u5BB9",
  installedTitle: "\u5DF2\u88C5",
  installedDesc: "\u5378\u8F7D\u4E0D\u786C\u5220\uFF1A\u6587\u4EF6\u79FB\u5230\u90E8\u7F72\u6570\u636E\u76EE\u5F55\u7684\u56DE\u6536\u7AD9\uFF0C\u8D85\u8FC7\u4FDD\u7559\u4EFD\u6570\u624D\u6E05\u6700\u65E7\u7684\u3002",
  colName: "\u540D\u5B57",
  colSource: "\u6765\u6E90",
  colFiles: "\u6587\u4EF6",
  colTime: "\u5B89\u88C5\u65F6\u95F4",
  colTarget: "\u76EE\u5F55",
  removeBtn: "\u5378\u8F7D",
  removeConfirm: (name) => `\u5378\u8F7D ${name}\uFF1F\u6587\u4EF6\u4F1A\u79FB\u5230\u56DE\u6536\u7AD9\uFF0C\u53EF\u4EE5\u624B\u52A8\u627E\u56DE\u3002`,
  emptyInstalled: "\u8FD8\u6CA1\u88C5\u8FC7\u4EFB\u4F55 skill\u3002",
  installedOk: (name, files, bytes) => `\u5DF2\u88C5 ${name}\uFF1A${files} \u4E2A\u6587\u4EF6\uFF0C${bytes} \u5B57\u8282\u3002`,
  removedOk: (name) => `\u5DF2\u5378\u8F7D ${name}\uFF0C\u6587\u4EF6\u5DF2\u8FDB\u56DE\u6536\u7AD9\u3002`,
  writeOffHint: "\u5199\u5165\u95F8\u5173\u7740\u3002\u8981\u771F\u88C5\uFF0C\u5148\u5728\u4E0A\u9762\u6253\u5F00\u300C\u5141\u8BB8\u5199\u5165\u300D\u3002",
  statScan: "\u672C\u673A\u6280\u80FD",
  skillTitle: "\u672C\u673A\u6280\u80FD",
  skillDesc: "\u8FD9\u5F20\u8868\u8BFB\u7684\u662F\u6280\u80FD\u76EE\u5F55\u672C\u8EAB\uFF1A\u542F\u7528\u7684\u5728\u91CC\u9762\uFF0C\u505C\u7528\u7684\u88AB\u632A\u8FDB .disabled/\u3002\u505C\u7528\u4E0D\u5220\u5185\u5BB9\uFF0C\u968F\u65F6\u53EF\u6062\u590D\u3002",
  rescanBtn: "\u91CD\u65B0\u626B\u63CF",
  rescanning: "\u626B\u63CF\u4E2D\u2026",
  colStatus: "\u72B6\u6001",
  colManaged: "\u7EB3\u7BA1",
  statusOn: "\u542F\u7528",
  statusOff: "\u505C\u7528",
  managedTag: "\u5DF2\u7EB3\u7BA1",
  unmanagedTag: "\u672A\u7EB3\u7BA1",
  actionEnable: "\u542F\u7528",
  actionDisable: "\u505C\u7528",
  adoptBtn: "\u7EB3\u7BA1",
  adoptHint: "\u7EB3\u7BA1\u53EA\u662F\u628A\u8FD9\u6761\u8BB0\u8FDB\u6E05\u5355\uFF0C\u4E4B\u540E\u624D\u80FD\u542F\u505C\u4E0E\u5378\u8F7D\uFF1B\u4E0D\u6539\u6587\u4EF6\u3002",
  toggleOk: (name, enabled) => `\u5DF2${enabled ? "\u542F\u7528" : "\u505C\u7528"} ${name}\u3002`,
  adoptOk: (name, files) => `\u5DF2\u7EB3\u7BA1 ${name}\uFF08${files} \u4E2A\u6587\u4EF6\uFF09\u3002`,
  missingTitle: "\u6E05\u5355\u6B8B\u7559",
  missingHint: "\u6E05\u5355\u91CC\u6709\u3001\u78C1\u76D8\u4E0A\u627E\u4E0D\u5230\u3002\u53EF\u80FD\u88AB\u624B\u52A8\u5220\u4E86\uFF0C\u5378\u8F7D\u4E00\u6B21\u5373\u53EF\u6E05\u6389\u8BB0\u5F55\u3002",
  scanEmpty: "\u6280\u80FD\u76EE\u5F55\u91CC\u8FD8\u6CA1\u6709\u542B SKILL.md \u7684\u6280\u80FD\u3002",
  disabledDirHint: "\u505C\u7528\u76EE\u5F55\uFF1A.disabled/\uFF08\u5728\u6280\u80FD\u76EE\u5F55\u4E0B\uFF09",
  selectAll: "\u5168\u9009",
  selectNone: "\u5168\u4E0D\u9009",
  selectedCount: (n, total) => `\u5DF2\u9009 ${n} / ${total}`,
  rowSelectHint: (name) => `\u9009\u4E2D ${name}`,
  bulkEnable: "\u6279\u91CF\u542F\u7528",
  bulkDisable: "\u6279\u91CF\u505C\u7528",
  bulkAdopt: "\u6279\u91CF\u7EB3\u7BA1",
  bulkRemove: "\u6279\u91CF\u5378\u8F7D",
  bulkWorking: "\u6279\u91CF\u5904\u7406\u4E2D",
  bulkConfirm: (n) => `\u5378\u8F7D\u9009\u4E2D\u7684 ${n} \u4E2A\u6280\u80FD\uFF1F\u6587\u4EF6\u4F1A\u79FB\u5230\u56DE\u6536\u7AD9\uFF0C\u53EF\u4EE5\u624B\u52A8\u627E\u56DE\u3002`,
  bulkNoTarget: "\u52FE\u9009\u7684\u6280\u80FD\u91CC\u6CA1\u6709\u7B26\u5408\u8FD9\u4E2A\u52A8\u4F5C\u7684\uFF08\u6BD4\u5982\u672A\u7EB3\u7BA1\u7684\u4E0D\u80FD\u542F\u505C\uFF0C\u5DF2\u505C\u7528\u7684\u4E0D\u80FD\u518D\u505C\u7528\uFF09\u3002",
  bulkDone: (ok, failed) => `\u6279\u91CF\u5B8C\u6210\uFF1A\u6210\u529F ${ok} \u4E2A${failed > 0 ? `\uFF0C\u5931\u8D25 ${failed} \u4E2A` : ""}\u3002`,
  bulkFailedLine: (name, detail) => `${name}\uFF1A${detail}`,
  bulkMore: (n) => `\u53E6\u6709 ${n} \u4E2A\u5931\u8D25\u672A\u5217\u51FA`
});
var en = () => ({
  panelTitle: "Skill manager",
  panelDesc: "Install a skill from any git repo, any https direct link, or a local directory. Writing is off by default; previewing never touches disk.",
  statInstalled: "Installed",
  statBytes: "On disk",
  statWrite: "Write gate",
  writeOn: "open",
  writeOff: "closed",
  gateTitle: "Gates and target",
  gateDesc: "These two gates govern the model: while closed it can only preview. Changes apply immediately, no restart.",
  allowWrite: "Allow writes (install / remove)",
  allowWriteHint: "While closed the install and remove buttons are disabled, and the model cannot write either.",
  allowLocal: "Allow local directory sources",
  allowLocalHint: "Opening this lets the model read any local directory and install it as a skill \u2014 that is local file read access.",
  targetDir: "Skill directory",
  targetDirHint: "Relative to the deployment directory (botDir); must stay inside it.",
  saveGate: "Save",
  saving: "Saving\u2026",
  gateSaved: "Saved",
  sourceTitle: "Install one",
  sourceDesc: "Only git needs a path (the directory holding SKILL.md). Leave the name empty to derive it from the directory or the SKILL.md name.",
  kindGit: "git repo",
  kindUrl: "https link",
  kindLocal: "Local dir",
  repo: "Repository",
  repoHint: "owner/name, or https://github.com/owner/name",
  gitRef: "Branch / tag",
  gitRefHint: "defaults to main",
  gitPath: "Directory in repo",
  gitPathHint: "e.g. skills/pdf",
  urlLabel: "Direct link",
  urlHint: "https://\u2026/SKILL.md",
  localPath: "Local path",
  localHint: "Absolute path to a skill directory",
  nameLabel: "Install name",
  nameHint: "lowercase letters, digits and . _ -; empty = derive it",
  licenseLabel: "License",
  licenseHint: "Optional; recorded verbatim in the provenance file",
  previewBtn: "Preview",
  installBtn: "Install",
  previewing: "Previewing\u2026",
  installing: "Installing\u2026",
  needSource: "Fill in the source first.",
  marketTitle: "Skill market",
  marketDesc: "Search the market, preview, then install in one click. Market content is third-party: check the file list and safety markers in the preview first.",
  marketSearchHint: "keywords, e.g. pdf, web testing",
  marketSearchBtn: "Search",
  searching: "Searching\u2026",
  marketEmpty: "No results. Try other keywords, or enter a source by hand.",
  marketOff: "Market not configured (worlds.skillinstall.marketSources is empty); enter a source by hand.",
  marketStale: (note) => `Market unreachable (${note}); showing the last successful result.`,
  marketColInstalls: "Installs",
  marketPreview: "Preview",
  marketInstall: "Install",
  marketInstalledOk: (name) => `Installed ${name} from the market.`,
  marketNoQuery: "Enter keywords first.",
  marketSourcesTitle: "Market sources",
  marketSourcesHint: "Add any number of sources: search queries all of them and merges duplicates; install falls back in list order. https only; when allowedHosts is set every host must be on it.",
  marketSourcePlaceholder: "https://skills.sh",
  marketSourceAdd: "Add",
  marketSourceRemove: "Remove",
  marketSourcesEmpty: "No market source yet; the market is off.",
  marketSourcesSaved: "Market sources saved.",
  previewTitle: "Preview",
  existsWarn: "A skill with this name already exists. Installing overwrites it (written to a temp directory first, swapped in only when complete).",
  previewSummary: (files, bytes) => `${files} files / ${bytes} bytes`,
  colFile: "File",
  colBytes: "Bytes",
  auditTitle: "Safety markers (advisory, not blocking)",
  noAudit: "No markers matched.",
  skippedTitle: "Skipped",
  installedTitle: "Installed",
  installedDesc: "Removal never hard-deletes: files move to the trash under the deployment data directory, and only the oldest beyond the keep count are cleared.",
  colName: "Name",
  colSource: "Source",
  colFiles: "Files",
  colTime: "Installed at",
  colTarget: "Directory",
  removeBtn: "Remove",
  removeConfirm: (name) => `Remove ${name}? Files move to the trash, so you can restore them by hand.`,
  emptyInstalled: "Nothing installed yet.",
  installedOk: (name, files, bytes) => `Installed ${name}: ${files} files, ${bytes} bytes.`,
  removedOk: (name) => `Removed ${name}; files are in the trash.`,
  writeOffHint: 'The write gate is closed. Open "Allow writes" above to actually install.',
  statScan: "On disk",
  skillTitle: "Skills on disk",
  skillDesc: "This table reads the skill directory itself: enabled skills live in it, disabled ones move into .disabled/. Disabling deletes nothing and is reversible.",
  rescanBtn: "Rescan",
  rescanning: "Scanning\u2026",
  colStatus: "Status",
  colManaged: "Managed",
  statusOn: "enabled",
  statusOff: "disabled",
  managedTag: "managed",
  unmanagedTag: "unmanaged",
  actionEnable: "Enable",
  actionDisable: "Disable",
  adoptBtn: "Adopt",
  adoptHint: "Adopting only records the entry in the manifest so you can toggle or remove it; files are untouched.",
  toggleOk: (name, enabled) => `${name} ${enabled ? "enabled" : "disabled"}.`,
  adoptOk: (name, files) => `Adopted ${name} (${files} files).`,
  missingTitle: "Manifest leftovers",
  missingHint: "Recorded in the manifest but missing on disk. Remove once to clear the record.",
  scanEmpty: "No directory under the skill root has a SKILL.md yet.",
  disabledDirHint: "Disabled directory: .disabled/ under the skill root",
  selectAll: "Select all",
  selectNone: "Select none",
  selectedCount: (n, total) => `${n} of ${total} selected`,
  rowSelectHint: (name) => `Select ${name}`,
  bulkEnable: "Enable selected",
  bulkDisable: "Disable selected",
  bulkAdopt: "Adopt selected",
  bulkRemove: "Remove selected",
  bulkWorking: "Working on",
  bulkConfirm: (n) => `Remove the ${n} selected skills? Files move to the trash, so you can restore them by hand.`,
  bulkNoTarget: "None of the selected skills fit this action (unmanaged ones cannot be toggled, already-disabled ones cannot be disabled again).",
  bulkDone: (ok, failed) => `Bulk done: ${ok} succeeded${failed > 0 ? `, ${failed} failed` : ""}.`,
  bulkFailedLine: (name, detail) => `${name}: ${detail}`,
  bulkMore: (n) => `${n} more failures not listed`
});
function panelText(language) {
  return language === "zh" || language === "zh-Hant" ? zh() : en();
}

// src/webui/client.ts
var CONFIG_GROUP = "world:skillinstall";
var K_WRITE = "worlds.skillinstall.allowModelWrite";
var K_LOCAL = "worlds.skillinstall.allowLocalImport";
var K_TARGET = "worlds.skillinstall.targetDir";
var K_MARKET = "worlds.skillinstall.marketSources";
var errText = (err) => err instanceof Error ? err.message : String(err);
var managePanel = {
  async mount(ctx) {
    const { ui, root } = ctx;
    const t = panelText(ctx.language);
    let kind = "git";
    let state = null;
    let gateHold = null;
    const selected = /* @__PURE__ */ new Set();
    const rowChecks = /* @__PURE__ */ new Map();
    const installedNum = ui.h("span", null, "0");
    const bytesNum = ui.h("span", null, "0");
    const writePill = ui.pill(t.writeOff, "off");
    const scanNum = ui.h("span", null, "\u2014");
    const grid = ui.statgrid();
    grid.append(
      ui.stat({ k: t.statInstalled, v: installedNum, accent: true }),
      ui.stat({ k: t.statBytes, v: bytesNum }),
      ui.stat({ k: t.statScan, v: scanNum }),
      ui.stat({ k: t.statWrite, v: writePill })
    );
    const gateSheet = ui.sheet({ title: t.gateTitle, desc: t.gateDesc });
    const writeBox = ui.checkbox(t.allowWrite, { title: t.allowWriteHint });
    const localBox = ui.checkbox(t.allowLocal, { title: t.allowLocalHint });
    const targetInput = ui.input({ cls: "mono grow", placeholder: "skills" });
    const saveGateBtn = ui.button(t.saveGate, { variant: "primary", onClick: () => void saveGate() });
    const gateMsg = ui.msgline();
    gateMsg.hidden = true;
    const targetRow = ui.rowbar();
    targetRow.append(targetInput, saveGateBtn);
    gateSheet.body.append(
      writeBox.el,
      localBox.el,
      ui.field(t.targetDir, targetRow),
      ui.h("div", "msgline", t.targetDirHint),
      gateMsg
    );
    const sourceSheet = ui.sheet({ title: t.sourceTitle, desc: t.sourceDesc });
    const kindSeg = ui.segmented(
      [
        { value: "git", label: t.kindGit },
        { value: "url", label: t.kindUrl },
        { value: "local", label: t.kindLocal }
      ],
      { value: "git", onSelect: (v) => selectKind(v) }
    );
    const repoInput = ui.input({ cls: "mono grow", placeholder: t.repoHint });
    const refInput = ui.input({ cls: "mono grow", placeholder: t.gitRefHint });
    const pathInput = ui.input({ cls: "mono grow", placeholder: t.gitPathHint });
    const urlInput = ui.input({ cls: "mono grow", placeholder: t.urlHint });
    const localInput = ui.input({ cls: "mono grow", placeholder: t.localHint });
    const nameInput = ui.input({ cls: "mono grow", placeholder: t.nameHint });
    const licenseInput = ui.input({ cls: "mono grow", placeholder: t.licenseHint });
    const gitFields = ui.h("div");
    gitFields.append(
      ui.field(t.repo, repoInput),
      ui.field(t.gitRef, refInput),
      ui.field(t.gitPath, pathInput)
    );
    const urlFields = ui.h("div");
    urlFields.append(ui.field(t.urlLabel, urlInput));
    urlFields.hidden = true;
    const localFields = ui.h("div");
    localFields.append(ui.field(t.localPath, localInput));
    localFields.hidden = true;
    const previewBtn = ui.button(t.previewBtn, { onClick: () => void runPreview() });
    const installBtn = ui.button(t.installBtn, { variant: "primary", onClick: () => void runInstall() });
    const sourceMsg = ui.msgline();
    sourceMsg.hidden = true;
    const sourceRow = ui.rowbar();
    sourceRow.append(previewBtn, installBtn);
    sourceSheet.body.append(
      kindSeg.el,
      gitFields,
      urlFields,
      localFields,
      ui.field(t.nameLabel, nameInput),
      ui.field(t.licenseLabel, licenseInput),
      sourceRow,
      sourceMsg
    );
    const marketSheet = ui.sheet({ title: t.marketTitle, desc: t.marketDesc });
    const marketQuery = ui.input({ cls: "mono grow", placeholder: t.marketSearchHint });
    const marketBtn = ui.button(t.marketSearchBtn, { variant: "primary", onClick: () => void runMarket() });
    const marketBar = ui.rowbar();
    marketBar.append(marketQuery, marketBtn);
    const marketTable = ui.table({
      head: [t.colName, t.colSource, t.marketColInstalls, ""],
      maxHeight: "50vh"
    });
    const marketMsg = ui.msgline();
    marketMsg.hidden = true;
    let marketSourceList = [];
    const marketSourcesBox = ui.h("div");
    const marketSourceInput = ui.input({ cls: "mono grow", placeholder: t.marketSourcePlaceholder });
    const marketSourceAddBtn = ui.button(t.marketSourceAdd, { size: "sm", onClick: () => addMarketSource() });
    const marketSourceBar = ui.rowbar();
    marketSourceBar.append(marketSourceInput, marketSourceAddBtn);
    const marketSourcesSaveBtn = ui.button(t.saveGate, {
      size: "sm",
      variant: "primary",
      onClick: () => void saveMarketSources()
    });
    const marketSourcesSheet = ui.foldSheet("market-sources", {
      title: t.marketSourcesTitle,
      desc: t.marketSourcesHint
    });
    marketSourcesSheet.body.append(marketSourcesBox, marketSourceBar, marketSourcesSaveBtn);
    marketSheet.body.append(marketBar, marketTable.el, marketMsg, marketSourcesSheet.el);
    const previewSheet = ui.sheet({ title: t.previewTitle });
    const previewBody = ui.h("div");
    previewSheet.body.append(previewBody);
    previewSheet.el.hidden = true;
    const skillSheet = ui.sheet({ title: t.skillTitle, desc: t.skillDesc });
    const rescanBtn = ui.button(t.rescanBtn, { variant: "primary", onClick: () => void runScan() });
    const selectAllBtn = ui.button(t.selectAll, { size: "sm", variant: "plain", onClick: () => selectAll() });
    const selectNoneBtn = ui.button(t.selectNone, { size: "sm", variant: "plain", onClick: () => selectNone() });
    const selText = ui.h("span", "dim", t.selectedCount(0, 0));
    const skillBar = ui.rowbar();
    skillBar.append(rescanBtn, selectAllBtn, selectNoneBtn, selText);
    const bulkEnableBtn = ui.button(t.bulkEnable, { size: "sm", onClick: () => void runBulkAction("enable") });
    const bulkDisableBtn = ui.button(t.bulkDisable, { size: "sm", onClick: () => void runBulkAction("disable") });
    const bulkAdoptBtn = ui.button(t.bulkAdopt, { size: "sm", onClick: () => void runBulkAction("adopt") });
    const bulkRemoveBtn = ui.button(t.bulkRemove, { size: "sm", variant: "danger", onClick: () => void runBulkAction("remove") });
    const bulkBar = ui.rowbar();
    bulkBar.append(bulkEnableBtn, bulkDisableBtn, bulkAdoptBtn, bulkRemoveBtn);
    const missingBox = ui.h("div");
    missingBox.hidden = true;
    const skillTable = ui.table({
      head: ["", t.colName, t.colStatus, t.colManaged, t.colFiles, t.colBytes, ""],
      maxHeight: "calc(100vh - 600px)"
    });
    const skillMsg = ui.msgline();
    skillMsg.hidden = true;
    skillSheet.body.append(
      skillBar,
      bulkBar,
      skillTable.el,
      missingBox,
      ui.h("div", "msgline", t.disabledDirHint),
      skillMsg
    );
    root.append(grid, gateSheet.el, sourceSheet.el, marketSheet.el, previewSheet.el, skillSheet.el);
    function selectKind(next) {
      kind = next;
      gitFields.hidden = next !== "git";
      urlFields.hidden = next !== "url";
      localFields.hidden = next !== "local";
    }
    function collect() {
      const draft = { source: kind };
      if (kind === "git") {
        draft.repo = repoInput.value.trim();
        draft.ref = refInput.value.trim();
        draft.path = pathInput.value.trim();
      } else if (kind === "url") {
        draft.url = urlInput.value.trim();
      } else {
        draft.localPath = localInput.value.trim();
      }
      const name = nameInput.value.trim();
      if (name) draft.name = name;
      const license = licenseInput.value.trim();
      if (license) draft.license = license;
      return draft;
    }
    function sourceReady(draft) {
      if (draft.source === "git") return !!draft.repo && !!draft.path;
      if (draft.source === "url") return !!draft.url;
      return !!draft.localPath;
    }
    function showSkillMsg(text, bad = false) {
      skillMsg.textContent = text;
      skillMsg.className = bad ? "msgline bad" : "msgline";
      skillMsg.hidden = false;
    }
    function renderMissing(scan) {
      missingBox.replaceChildren();
      if (scan.missing.length === 0) {
        missingBox.hidden = true;
        return;
      }
      missingBox.hidden = false;
      const log = ui.log({ max: 50, maxHeight: "100px", empty: "" });
      for (const name of scan.missing) log.append(name, "bad");
      missingBox.append(ui.section(t.missingTitle, t.missingHint), log.el);
    }
    function renderSkillTable(next) {
      const scan = next.scan;
      skillTable.clear(scan.items.length === 0 ? t.scanEmpty : void 0);
      rowChecks.clear();
      const writeOff = !next.allowModelWrite;
      for (const item of scan.items) {
        const box = ui.checkbox("", {
          checked: selected.has(item.name),
          title: t.rowSelectHint(item.name),
          onChange: (checked) => {
            if (checked) selected.add(item.name);
            else selected.delete(item.name);
            updateBulkBar();
          }
        });
        rowChecks.set(item.name, box);
        const actions = ui.rowbar();
        if (item.managed) {
          const toggle = ui.button(item.disabled ? t.actionEnable : t.actionDisable, {
            size: "sm",
            variant: "plain",
            onClick: () => void runToggle(item)
          });
          toggle.disabled = writeOff;
          if (writeOff) toggle.title = t.writeOffHint;
          actions.append(toggle);
          const remove = ui.button(t.removeBtn, { size: "sm", variant: "danger", onClick: () => void runRemove(item.name) });
          remove.disabled = writeOff;
          if (writeOff) remove.title = t.writeOffHint;
          actions.append(remove);
        } else {
          const adopt = ui.button(t.adoptBtn, { size: "sm", onClick: () => void runAdopt(item.name) });
          adopt.disabled = writeOff;
          adopt.title = writeOff ? t.writeOffHint : t.adoptHint;
          actions.append(adopt);
        }
        const cells = [
          box.el,
          item.name,
          ui.chip(item.disabled ? t.statusOff : t.statusOn, item.disabled ? "plain" : "accent"),
          ui.chip(item.managed ? t.managedTag : t.unmanagedTag, item.managed ? "plain" : "warn"),
          item.files,
          item.bytes,
          actions
        ];
        skillTable.addRow(cells);
      }
      renderMissing(scan);
    }
    function renderState(next) {
      state = next;
      installedNum.textContent = String(next.installed.length);
      bytesNum.textContent = ui.fmt.bytes(next.totalBytes);
      writePill.textContent = next.allowModelWrite ? t.writeOn : t.writeOff;
      writePill.className = next.allowModelWrite ? "pill on" : "pill off";
      scanNum.textContent = next.scan.items.length === 0 ? "0" : `${next.scan.enabled} \xB7 ${next.scan.disabled} \xB7 ${next.scan.unmanaged}`;
      scanNum.title = `${t.statusOn} ${next.scan.enabled} / ${t.statusOff} ${next.scan.disabled} / ${t.unmanagedTag} ${next.scan.unmanaged}`;
      writeBox.setChecked(next.allowModelWrite);
      localBox.setChecked(next.allowLocalImport);
      targetInput.value = next.targetDir;
      const marketOn = marketSourceList.length > 0;
      marketBtn.disabled = !marketOn;
      marketQuery.disabled = !marketOn;
      if (!marketOn) showMarketMsg(t.marketOff);
      gateHold?.dispose();
      gateHold = next.allowModelWrite ? null : ui.disable(installBtn);
      installBtn.title = next.allowModelWrite ? "" : t.writeOffHint;
      renderSkillTable(next);
      updateBulkBar();
    }
    function renderPreview(view) {
      previewBody.replaceChildren();
      previewSheet.el.hidden = false;
      previewBody.append(
        ui.kv([
          { k: t.colName, v: view.name },
          { k: t.colSource, v: ui.h("span", "mono", view.sourceLabel) },
          { k: t.colTarget, v: ui.h("span", "mono", view.targetDir) },
          { k: t.colBytes, v: t.previewSummary(view.files.length, view.bytes) }
        ])
      );
      if (view.exists) {
        previewBody.append(ui.msgline(t.existsWarn, true));
      }
      const fileTable = ui.table({ head: [t.colFile, t.colBytes], maxHeight: "240px" });
      fileTable.clear();
      for (const file of view.files) fileTable.addRow([{ text: file.path, cls: "mono" }, file.bytes]);
      previewBody.append(fileTable.el);
      previewBody.append(ui.section(t.auditTitle));
      if (view.audit.length === 0) {
        previewBody.append(ui.placeholder(t.noAudit));
      } else {
        const auditTable = ui.table({ head: ["", t.colFile, ""] });
        for (const finding of view.audit) {
          auditTable.addRow([ui.chip(finding.code, "warn"), { text: finding.path, cls: "mono" }, finding.excerpt]);
        }
        previewBody.append(auditTable.el);
      }
      if (view.skipped.length > 0) {
        const log = ui.log({ max: 200, maxHeight: "140px", empty: "" });
        for (const item of view.skipped) log.append(item, "dim");
        previewBody.append(ui.section(t.skippedTitle), log.el);
      }
    }
    function showMarketMsg(textValue, bad = false) {
      marketMsg.textContent = textValue;
      marketMsg.className = bad ? "msgline bad" : "msgline";
      marketMsg.hidden = false;
    }
    function renderMarket(view) {
      marketTable.clear(view.entries.length === 0 ? t.marketEmpty : void 0);
      if (view.stale) showMarketMsg(t.marketStale(view.note ?? "?"), true);
      else marketMsg.hidden = true;
      const writeOff = !state?.allowModelWrite;
      for (const entry of view.entries) {
        const actions = ui.rowbar();
        const preview = ui.button(t.marketPreview, {
          size: "sm",
          variant: "plain",
          onClick: () => void runMarketPreview(entry)
        });
        const install = ui.button(t.marketInstall, { size: "sm", onClick: () => void runMarketInstall(entry) });
        install.disabled = writeOff;
        if (writeOff) install.title = t.writeOffHint;
        actions.append(preview, install);
        marketTable.addRow([entry.name, { text: entry.source, cls: "mono" }, entry.installs, actions]);
      }
    }
    function renderMarketSources() {
      marketSourcesBox.replaceChildren();
      if (marketSourceList.length === 0) {
        marketSourcesBox.append(ui.placeholder(t.marketSourcesEmpty));
        return;
      }
      marketSourceList.forEach((source, index) => {
        const row = ui.rowbar();
        const label = ui.h("span", "mono grow", source);
        const remove = ui.button(t.marketSourceRemove, {
          size: "sm",
          variant: "danger",
          onClick: () => {
            marketSourceList.splice(index, 1);
            renderMarketSources();
          }
        });
        row.append(label, remove);
        marketSourcesBox.append(row);
      });
    }
    function addMarketSource() {
      const value = marketSourceInput.value.trim();
      if (!value || marketSourceList.includes(value)) return;
      marketSourceList.push(value);
      marketSourceInput.value = "";
      renderMarketSources();
    }
    async function saveMarketSources() {
      const busy = ui.busy(t.marketSourcesTitle, t.saving);
      try {
        await ctx.setConfig(CONFIG_GROUP, { [K_MARKET]: marketSourceList.join(",") });
        showMarketMsg(t.marketSourcesSaved);
        void ctx.refresh();
        await loadState();
      } catch (err) {
        showMarketMsg(errText(err), true);
      } finally {
        busy.dispose();
      }
    }
    function eligible(action, item) {
      if (action === "enable") return item.managed && item.disabled;
      if (action === "disable") return item.managed && !item.disabled;
      if (action === "adopt") return !item.managed;
      return item.managed;
    }
    function bulkLabel(action) {
      if (action === "enable") return t.bulkEnable;
      if (action === "disable") return t.bulkDisable;
      if (action === "adopt") return t.bulkAdopt;
      return t.bulkRemove;
    }
    function updateBulkBar() {
      const items = state?.scan.items ?? [];
      const known = new Set(items.map((item) => item.name));
      for (const name of [...selected]) if (!known.has(name)) selected.delete(name);
      const picked = items.filter((item) => selected.has(item.name));
      selText.textContent = t.selectedCount(picked.length, items.length);
      const writeOff = !state?.allowModelWrite;
      const pairs = [
        [bulkEnableBtn, "enable"],
        [bulkDisableBtn, "disable"],
        [bulkAdoptBtn, "adopt"],
        [bulkRemoveBtn, "remove"]
      ];
      for (const [btn, action] of pairs) {
        const count = picked.filter((item) => eligible(action, item)).length;
        btn.disabled = writeOff || count === 0;
        btn.textContent = count > 0 ? `${bulkLabel(action)} (${count})` : bulkLabel(action);
        btn.title = writeOff ? t.writeOffHint : count === 0 ? t.bulkNoTarget : "";
      }
    }
    function selectAll() {
      const items = state?.scan.items ?? [];
      selected.clear();
      for (const item of items) selected.add(item.name);
      for (const name of items.map((item) => item.name)) rowChecks.get(name)?.setChecked(true);
      updateBulkBar();
    }
    function selectNone() {
      selected.clear();
      for (const box of rowChecks.values()) box.setChecked(false);
      updateBulkBar();
    }
    async function runBulkAction(action) {
      if (!state?.allowModelWrite) {
        ui.toast(t.writeOffHint, "bad");
        return;
      }
      const picked = state.scan.items.filter((item) => selected.has(item.name));
      const targets = picked.filter((item) => eligible(action, item));
      if (targets.length === 0) {
        showSkillMsg(t.bulkNoTarget, true);
        return;
      }
      if (action === "remove" && !await ui.confirm({ title: t.bulkRemove, body: t.bulkConfirm(targets.length), danger: true })) {
        return;
      }
      const busy = ui.busy(t.bulkWorking, String(targets.length));
      skillMsg.hidden = true;
      try {
        const result = await ctx.invoke("bulk", [{ action, names: targets.map((item) => item.name) }]);
        selected.clear();
        renderState(result.state);
        showBulkResult(result);
        void ctx.refresh();
      } catch (err) {
        showSkillMsg(errText(err), true);
      } finally {
        busy.dispose();
      }
    }
    function showBulkResult(result) {
      const failed = result.items.filter((item) => !item.ok);
      const lines = [t.bulkDone(result.ok, result.failed)];
      for (const item of failed.slice(0, 3)) lines.push(t.bulkFailedLine(item.name, item.detail));
      if (failed.length > 3) lines.push(t.bulkMore(failed.length - 3));
      showSkillMsg(lines.join(" \uFF5C "), result.failed > 0);
      if (result.failed > 0) ui.toast(t.bulkDone(result.ok, result.failed), "bad");
    }
    async function loadState() {
      try {
        renderState(await ctx.invoke("state"));
      } catch (err) {
        ui.toast(errText(err), "bad");
      }
    }
    async function saveGate() {
      const off = ui.disable(saveGateBtn, targetInput);
      const busy = ui.busy(t.gateTitle, t.saving);
      gateMsg.hidden = true;
      try {
        await ctx.setConfig(CONFIG_GROUP, {
          [K_WRITE]: writeBox.checked,
          [K_LOCAL]: localBox.checked,
          [K_TARGET]: targetInput.value.trim() || "skills"
        });
        gateMsg.textContent = t.gateSaved;
        gateMsg.className = "msgline";
        gateMsg.hidden = false;
        void ctx.refresh();
        await loadState();
      } catch (err) {
        gateMsg.textContent = errText(err);
        gateMsg.className = "msgline bad";
        gateMsg.hidden = false;
      } finally {
        busy.dispose();
        off.dispose();
      }
    }
    async function runScan() {
      const off = ui.disable(rescanBtn);
      const busy = ui.busy(t.rescanBtn, t.rescanning);
      skillMsg.hidden = true;
      try {
        const scan = await ctx.invoke("scan");
        if (state) renderState({ ...state, scan });
        showSkillMsg(`${t.statusOn} ${scan.enabled} \xB7 ${t.statusOff} ${scan.disabled} \xB7 ${t.unmanagedTag} ${scan.unmanaged}`);
      } catch (err) {
        showSkillMsg(errText(err), true);
      } finally {
        busy.dispose();
        off.dispose();
      }
    }
    async function runToggle(item) {
      if (!state?.allowModelWrite) {
        ui.toast(t.writeOffHint, "bad");
        return;
      }
      const busy = ui.busy(item.disabled ? t.actionEnable : t.actionDisable, item.name);
      try {
        const result = await ctx.invoke("toggle", [{ name: item.name, enabled: item.disabled }]);
        renderState(result.state);
        showSkillMsg(t.toggleOk(item.name, result.enabled));
        void ctx.refresh();
      } catch (err) {
        showSkillMsg(errText(err), true);
      } finally {
        busy.dispose();
      }
    }
    async function runAdopt(name) {
      if (!state?.allowModelWrite) {
        ui.toast(t.writeOffHint, "bad");
        return;
      }
      const busy = ui.busy(t.adoptBtn, name);
      try {
        const result = await ctx.invoke("adopt", [{ name }]);
        renderState(result.state);
        showSkillMsg(t.adoptOk(name, result.files));
        void ctx.refresh();
      } catch (err) {
        showSkillMsg(errText(err), true);
      } finally {
        busy.dispose();
      }
    }
    async function runPreview() {
      const draft = collect();
      if (!sourceReady(draft)) {
        sourceMsg.textContent = t.needSource;
        sourceMsg.className = "msgline bad";
        sourceMsg.hidden = false;
        return;
      }
      const off = ui.disable(previewBtn, installBtn);
      const busy = ui.busy(t.previewBtn, t.previewing);
      sourceMsg.hidden = true;
      try {
        renderPreview(await ctx.invoke("preview", [draft]));
      } catch (err) {
        sourceMsg.textContent = errText(err);
        sourceMsg.className = "msgline bad";
        sourceMsg.hidden = false;
      } finally {
        busy.dispose();
        off.dispose();
      }
    }
    async function runInstall() {
      const draft = collect();
      if (!sourceReady(draft)) {
        sourceMsg.textContent = t.needSource;
        sourceMsg.className = "msgline bad";
        sourceMsg.hidden = false;
        return;
      }
      if (!await ui.confirm({
        title: t.installBtn,
        body: `${draft.source} ${draft.repo ?? draft.url ?? draft.localPath ?? ""}

${t.existsWarn}`
      })) {
        return;
      }
      const off = ui.disable(installBtn);
      const busy = ui.busy(t.installBtn, t.installing);
      sourceMsg.hidden = true;
      try {
        const result = await ctx.invoke("install", [draft]);
        renderState(result.state);
        sourceMsg.textContent = t.installedOk(result.name, result.written, result.bytes);
        sourceMsg.className = "msgline";
        sourceMsg.hidden = false;
        void ctx.refresh();
      } catch (err) {
        sourceMsg.textContent = errText(err);
        sourceMsg.className = "msgline bad";
        sourceMsg.hidden = false;
      } finally {
        busy.dispose();
        off.dispose();
        const latest = state;
        if (latest && !latest.allowModelWrite) gateHold = ui.disable(installBtn);
      }
    }
    async function runRemove(name) {
      if (!state?.allowModelWrite) {
        ui.toast(t.writeOffHint, "bad");
        return;
      }
      if (!await ui.confirm({ title: t.removeBtn, body: t.removeConfirm(name), danger: true })) return;
      const busy = ui.busy(t.removeBtn, name);
      try {
        const result = await ctx.invoke("remove", [name]);
        renderState(result.state);
        if (result.removed) showSkillMsg(t.removedOk(name));
        else showSkillMsg(result.reason ?? "\u2014", true);
        void ctx.refresh();
      } catch (err) {
        ui.toast(errText(err), "bad");
      } finally {
        busy.dispose();
      }
    }
    async function runMarket() {
      const query = marketQuery.value.trim();
      if (!query) {
        showMarketMsg(t.marketNoQuery, true);
        return;
      }
      const off = ui.disable(marketBtn);
      const busy = ui.busy(t.marketSearchBtn, t.searching);
      try {
        renderMarket(await ctx.invoke("market", [{ query }]));
      } catch (err) {
        showMarketMsg(errText(err), true);
      } finally {
        busy.dispose();
        off.dispose();
      }
    }
    async function runMarketPreview(entry) {
      try {
        renderPreview(
          await ctx.invoke("preview", [{ source: "market", id: entry.id }])
        );
      } catch (err) {
        showMarketMsg(errText(err), true);
      }
    }
    async function runMarketInstall(entry) {
      if (!state?.allowModelWrite) {
        ui.toast(t.writeOffHint, "bad");
        return;
      }
      if (!await ui.confirm({ title: t.marketInstall, body: `${entry.name}

${t.existsWarn}` })) return;
      const busy = ui.busy(t.marketInstall, entry.name);
      try {
        const result = await ctx.invoke("install", [{ source: "market", id: entry.id }]);
        renderState(result.state);
        showMarketMsg(t.marketInstalledOk(result.name));
        void ctx.refresh();
      } catch (err) {
        showMarketMsg(errText(err), true);
      } finally {
        busy.dispose();
      }
    }
    skillTable.clear(t.scanEmpty);
    marketTable.clear(t.marketEmpty);
    await loadState();
  }
};
var bundle = {
  // 键是局部 panel id，与服务端 `webUi().panels[].id` 一一对应。
  panels: { [MANAGE_PANEL]: managePanel }
};
var client_default = bundle;
export {
  client_default as default
};
