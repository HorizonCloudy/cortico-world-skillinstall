/**
 * 技能管理器面板：改两个安全闸与技能目录、填来源→预览→安装、扫描本机技能并启用/停用/纳管/卸载。
 *
 * 浏览器侧对 `cortico/*` 只能 `import type`——打包后不残留任何框架 import。
 * 三道闸在服务端：`allowModelWrite`（写入）、`allowLocalImport`（本机读取）、路径闸（不许跳出 botDir）。
 * 这个面板不新增任何绕闸路径：安装、卸载、启停、纳管都调服务端同一段实现。
 */
import type {
  WebUiCell,
  WebUiClientBundle,
  WebUiPanel,
  WebUiPanelContext,
} from 'cortico/web/shared/client-panel.ts';
import {
  MANAGE_PANEL,
  type AdoptView,
  type ApplyView,
  type BulkActionView,
  type BulkView,
  type InstallDraft,
  type MarketEntry,
  type MarketView,
  type PanelState,
  type PreviewView,
  type RemoveView,
  type ScanRow,
  type ScanView,
  type ToggleView,
} from '../panel-types.ts';
import { panelText } from './strings.ts';

const CONFIG_GROUP = 'world:skillinstall';
const K_WRITE = 'worlds.skillinstall.allowModelWrite';
const K_LOCAL = 'worlds.skillinstall.allowLocalImport';
const K_TARGET = 'worlds.skillinstall.targetDir';
const K_MARKET = 'worlds.skillinstall.marketSources';

type Kind = 'git' | 'url' | 'local';

const errText = (err: unknown): string => (err instanceof Error ? err.message : String(err));

const managePanel: WebUiPanel = {
  async mount(ctx: WebUiPanelContext): Promise<void> {
    const { ui, root } = ctx;
    const t = panelText(ctx.language);

    let kind: Kind = 'git';
    let state: PanelState | null = null;
    let gateHold: { dispose(): void } | null = null;
    /** 批量操作勾选的行（按名字记，表格重建后依然有效）。 */
    const selected = new Set<string>();
    /** 当前表格里每行的勾选框句柄，用于「全选 / 全不选」同步视图。 */
    const rowChecks = new Map<string, { setChecked(v: boolean): void }>();

    // ---------------------------------------------------------------- 读数
    const installedNum = ui.h('span', null, '0');
    const bytesNum = ui.h('span', null, '0');
    const writePill = ui.pill(t.writeOff, 'off');
    const scanNum = ui.h('span', null, '—');
    const grid = ui.statgrid();
    grid.append(
      ui.stat({ k: t.statInstalled, v: installedNum, accent: true }),
      ui.stat({ k: t.statBytes, v: bytesNum }),
      ui.stat({ k: t.statScan, v: scanNum }),
      ui.stat({ k: t.statWrite, v: writePill }),
    );

    // ---------------------------------------------------------------- 开关与目录
    const gateSheet = ui.sheet({ title: t.gateTitle, desc: t.gateDesc });
    const writeBox = ui.checkbox(t.allowWrite, { title: t.allowWriteHint });
    const localBox = ui.checkbox(t.allowLocal, { title: t.allowLocalHint });
    const targetInput = ui.input({ cls: 'mono grow', placeholder: 'skills' });
    const saveGateBtn = ui.button(t.saveGate, { variant: 'primary', onClick: () => void saveGate() });
    const gateMsg = ui.msgline();
    gateMsg.hidden = true;
    const targetRow = ui.rowbar();
    targetRow.append(targetInput, saveGateBtn);
    gateSheet.body.append(
      writeBox.el,
      localBox.el,
      ui.field(t.targetDir, targetRow),
      ui.h('div', 'msgline', t.targetDirHint),
      gateMsg,
    );

    // ---------------------------------------------------------------- 来源表单
    const sourceSheet = ui.sheet({ title: t.sourceTitle, desc: t.sourceDesc });
    const kindSeg = ui.segmented(
      [
        { value: 'git', label: t.kindGit },
        { value: 'url', label: t.kindUrl },
        { value: 'local', label: t.kindLocal },
      ],
      { value: 'git', onSelect: (v) => selectKind(v as Kind) },
    );

    const repoInput = ui.input({ cls: 'mono grow', placeholder: t.repoHint });
    const refInput = ui.input({ cls: 'mono grow', placeholder: t.gitRefHint });
    const pathInput = ui.input({ cls: 'mono grow', placeholder: t.gitPathHint });
    const urlInput = ui.input({ cls: 'mono grow', placeholder: t.urlHint });
    const localInput = ui.input({ cls: 'mono grow', placeholder: t.localHint });
    const nameInput = ui.input({ cls: 'mono grow', placeholder: t.nameHint });
    const licenseInput = ui.input({ cls: 'mono grow', placeholder: t.licenseHint });

    const gitFields = ui.h('div');
    gitFields.append(
      ui.field(t.repo, repoInput),
      ui.field(t.gitRef, refInput),
      ui.field(t.gitPath, pathInput),
    );
    const urlFields = ui.h('div');
    urlFields.append(ui.field(t.urlLabel, urlInput));
    urlFields.hidden = true;
    const localFields = ui.h('div');
    localFields.append(ui.field(t.localPath, localInput));
    localFields.hidden = true;

    const previewBtn = ui.button(t.previewBtn, { onClick: () => void runPreview() });
    const installBtn = ui.button(t.installBtn, { variant: 'primary', onClick: () => void runInstall() });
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
      sourceMsg,
    );

    // ---------------------------------------------------------------- 技能市场
    //
    // 市场只负责「发现」：搜索结果给 id，预览/安装仍调源表单同两条服务端方法（preview / install），
    // 不新增任何绕闸路径，写闸照旧在服务端判。

    const marketSheet = ui.sheet({ title: t.marketTitle, desc: t.marketDesc });
    const marketQuery = ui.input({ cls: 'mono grow', placeholder: t.marketSearchHint });
    const marketBtn = ui.button(t.marketSearchBtn, { variant: 'primary', onClick: () => void runMarket() });
    const marketBar = ui.rowbar();
    marketBar.append(marketQuery, marketBtn);
    const marketTable = ui.table({
      head: [t.colName, t.colSource, t.marketColInstalls, ''],
      maxHeight: '50vh',
    });
    const marketMsg = ui.msgline();
    marketMsg.hidden = true;

    // 市场源列表：纯前端维护，点「保存」才写配置；搜索跨全部源，安装按顺序回退。
    let marketSourceList: string[] = [];
    const marketSourcesBox = ui.h('div');
    const marketSourceInput = ui.input({ cls: 'mono grow', placeholder: t.marketSourcePlaceholder });
    const marketSourceAddBtn = ui.button(t.marketSourceAdd, { size: 'sm', onClick: () => addMarketSource() });
    const marketSourceBar = ui.rowbar();
    marketSourceBar.append(marketSourceInput, marketSourceAddBtn);
    const marketSourcesSaveBtn = ui.button(t.saveGate, {
      size: 'sm',
      variant: 'primary',
      onClick: () => void saveMarketSources(),
    });
    const marketSourcesSheet = ui.foldSheet('market-sources', {
      title: t.marketSourcesTitle,
      desc: t.marketSourcesHint,
    });
    marketSourcesSheet.body.append(marketSourcesBox, marketSourceBar, marketSourcesSaveBtn);

    marketSheet.body.append(marketBar, marketTable.el, marketMsg, marketSourcesSheet.el);

    // ---------------------------------------------------------------- 预览
    const previewSheet = ui.sheet({ title: t.previewTitle });
    const previewBody = ui.h('div');
    previewSheet.body.append(previewBody);
    previewSheet.el.hidden = true;

    // ---------------------------------------------------------------- 本机技能
    const skillSheet = ui.sheet({ title: t.skillTitle, desc: t.skillDesc });
    const rescanBtn = ui.button(t.rescanBtn, { variant: 'primary', onClick: () => void runScan() });
    const selectAllBtn = ui.button(t.selectAll, { size: 'sm', variant: 'plain', onClick: () => selectAll() });
    const selectNoneBtn = ui.button(t.selectNone, { size: 'sm', variant: 'plain', onClick: () => selectNone() });
    const selText = ui.h('span', 'dim', t.selectedCount(0, 0));
    const skillBar = ui.rowbar();
    skillBar.append(rescanBtn, selectAllBtn, selectNoneBtn, selText);

    const bulkEnableBtn = ui.button(t.bulkEnable, { size: 'sm', onClick: () => void runBulkAction('enable') });
    const bulkDisableBtn = ui.button(t.bulkDisable, { size: 'sm', onClick: () => void runBulkAction('disable') });
    const bulkAdoptBtn = ui.button(t.bulkAdopt, { size: 'sm', onClick: () => void runBulkAction('adopt') });
    const bulkRemoveBtn = ui.button(t.bulkRemove, { size: 'sm', variant: 'danger', onClick: () => void runBulkAction('remove') });
    const bulkBar = ui.rowbar();
    bulkBar.append(bulkEnableBtn, bulkDisableBtn, bulkAdoptBtn, bulkRemoveBtn);

    const missingBox = ui.h('div');
    missingBox.hidden = true;
    const skillTable = ui.table({
      head: ['', t.colName, t.colStatus, t.colManaged, t.colFiles, t.colBytes, ''],
      maxHeight: 'calc(100vh - 600px)',
    });
    const skillMsg = ui.msgline();
    skillMsg.hidden = true;
    skillSheet.body.append(
      skillBar,
      bulkBar,
      skillTable.el,
      missingBox,
      ui.h('div', 'msgline', t.disabledDirHint),
      skillMsg,
    );

    root.append(grid, gateSheet.el, sourceSheet.el, marketSheet.el, previewSheet.el, skillSheet.el);

    // ---------------------------------------------------------------- 渲染
    function selectKind(next: Kind): void {
      kind = next;
      gitFields.hidden = next !== 'git';
      urlFields.hidden = next !== 'url';
      localFields.hidden = next !== 'local';
    }

    function collect(): InstallDraft {
      const draft: InstallDraft = { source: kind };
      if (kind === 'git') {
        draft.repo = repoInput.value.trim();
        draft.ref = refInput.value.trim();
        draft.path = pathInput.value.trim();
      } else if (kind === 'url') {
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

    function sourceReady(draft: InstallDraft): boolean {
      if (draft.source === 'git') return !!draft.repo && !!draft.path;
      if (draft.source === 'url') return !!draft.url;
      return !!draft.localPath;
    }

    function showSkillMsg(text: string, bad = false): void {
      skillMsg.textContent = text;
      skillMsg.className = bad ? 'msgline bad' : 'msgline';
      skillMsg.hidden = false;
    }

    function renderMissing(scan: ScanView): void {
      missingBox.replaceChildren();
      if (scan.missing.length === 0) {
        missingBox.hidden = true;
        return;
      }
      missingBox.hidden = false;
      const log = ui.log({ max: 50, maxHeight: '100px', empty: '' });
      for (const name of scan.missing) log.append(name, 'bad');
      missingBox.append(ui.section(t.missingTitle, t.missingHint), log.el);
    }

    function renderSkillTable(next: PanelState): void {
      const scan = next.scan;
      skillTable.clear(scan.items.length === 0 ? t.scanEmpty : undefined);
      rowChecks.clear();
      const writeOff = !next.allowModelWrite;

      for (const item of scan.items) {
        const box = ui.checkbox('', {
          checked: selected.has(item.name),
          title: t.rowSelectHint(item.name),
          onChange: (checked) => {
            if (checked) selected.add(item.name);
            else selected.delete(item.name);
            updateBulkBar();
          },
        });
        rowChecks.set(item.name, box);

        const actions = ui.rowbar();
        if (item.managed) {
          const toggle = ui.button(item.disabled ? t.actionEnable : t.actionDisable, {
            size: 'sm',
            variant: 'plain',
            onClick: () => void runToggle(item),
          });
          toggle.disabled = writeOff;
          if (writeOff) toggle.title = t.writeOffHint;
          actions.append(toggle);

          const remove = ui.button(t.removeBtn, { size: 'sm', variant: 'danger', onClick: () => void runRemove(item.name) });
          remove.disabled = writeOff;
          if (writeOff) remove.title = t.writeOffHint;
          actions.append(remove);
        } else {
          const adopt = ui.button(t.adoptBtn, { size: 'sm', onClick: () => void runAdopt(item.name) });
          adopt.disabled = writeOff;
          adopt.title = writeOff ? t.writeOffHint : t.adoptHint;
          actions.append(adopt);
        }

        const cells: WebUiCell[] = [
          box.el,
          item.name,
          ui.chip(item.disabled ? t.statusOff : t.statusOn, item.disabled ? 'plain' : 'accent'),
          ui.chip(item.managed ? t.managedTag : t.unmanagedTag, item.managed ? 'plain' : 'warn'),
          item.files,
          item.bytes,
          actions,
        ];
        skillTable.addRow(cells);
      }
      renderMissing(scan);
    }

    function renderState(next: PanelState): void {
      state = next;
      installedNum.textContent = String(next.installed.length);
      bytesNum.textContent = ui.fmt.bytes(next.totalBytes);
      writePill.textContent = next.allowModelWrite ? t.writeOn : t.writeOff;
      writePill.className = next.allowModelWrite ? 'pill on' : 'pill off';
      scanNum.textContent =
        next.scan.items.length === 0
          ? '0'
          : `${next.scan.enabled} · ${next.scan.disabled} · ${next.scan.unmanaged}`;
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
      installBtn.title = next.allowModelWrite ? '' : t.writeOffHint;

      renderSkillTable(next);
      updateBulkBar();
    }

    function renderPreview(view: PreviewView): void {
      previewBody.replaceChildren();
      previewSheet.el.hidden = false;
      previewBody.append(
        ui.kv([
          { k: t.colName, v: view.name },
          { k: t.colSource, v: ui.h('span', 'mono', view.sourceLabel) },
          { k: t.colTarget, v: ui.h('span', 'mono', view.targetDir) },
          { k: t.colBytes, v: t.previewSummary(view.files.length, view.bytes) },
        ]),
      );
      if (view.exists) {
        previewBody.append(ui.msgline(t.existsWarn, true));
      }

      const fileTable = ui.table({ head: [t.colFile, t.colBytes], maxHeight: '240px' });
      fileTable.clear();
      for (const file of view.files) fileTable.addRow([{ text: file.path, cls: 'mono' }, file.bytes]);
      previewBody.append(fileTable.el);

      previewBody.append(ui.section(t.auditTitle));
      if (view.audit.length === 0) {
        previewBody.append(ui.placeholder(t.noAudit));
      } else {
        const auditTable = ui.table({ head: ['', t.colFile, ''] });
        for (const finding of view.audit) {
          auditTable.addRow([ui.chip(finding.code, 'warn'), { text: finding.path, cls: 'mono' }, finding.excerpt]);
        }
        previewBody.append(auditTable.el);
      }

      if (view.skipped.length > 0) {
        const log = ui.log({ max: 200, maxHeight: '140px', empty: '' });
        for (const item of view.skipped) log.append(item, 'dim');
        previewBody.append(ui.section(t.skippedTitle), log.el);
      }
    }

    function showMarketMsg(textValue: string, bad = false): void {
      marketMsg.textContent = textValue;
      marketMsg.className = bad ? 'msgline bad' : 'msgline';
      marketMsg.hidden = false;
    }

    function renderMarket(view: MarketView): void {
      marketTable.clear(view.entries.length === 0 ? t.marketEmpty : undefined);
      if (view.stale) showMarketMsg(t.marketStale(view.note ?? '?'), true);
      else marketMsg.hidden = true;
      const writeOff = !state?.allowModelWrite;

      for (const entry of view.entries) {
        const actions = ui.rowbar();
        const preview = ui.button(t.marketPreview, {
          size: 'sm',
          variant: 'plain',
          onClick: () => void runMarketPreview(entry),
        });
        const install = ui.button(t.marketInstall, { size: 'sm', onClick: () => void runMarketInstall(entry) });
        install.disabled = writeOff;
        if (writeOff) install.title = t.writeOffHint;
        actions.append(preview, install);
        marketTable.addRow([entry.name, { text: entry.source, cls: 'mono' }, entry.installs, actions]);
      }
    }

    function renderMarketSources(): void {
      marketSourcesBox.replaceChildren();
      if (marketSourceList.length === 0) {
        marketSourcesBox.append(ui.placeholder(t.marketSourcesEmpty));
        return;
      }
      marketSourceList.forEach((source, index) => {
        const row = ui.rowbar();
        const label = ui.h('span', 'mono grow', source);
        const remove = ui.button(t.marketSourceRemove, {
          size: 'sm',
          variant: 'danger',
          onClick: () => {
            marketSourceList.splice(index, 1);
            renderMarketSources();
          },
        });
        row.append(label, remove);
        marketSourcesBox.append(row);
      });
    }

    function addMarketSource(): void {
      const value = marketSourceInput.value.trim();
      if (!value || marketSourceList.includes(value)) return;
      marketSourceList.push(value);
      marketSourceInput.value = '';
      renderMarketSources();
    }

    async function saveMarketSources(): Promise<void> {
      const busy = ui.busy(t.marketSourcesTitle, t.saving);
      try {
        await ctx.setConfig(CONFIG_GROUP, { [K_MARKET]: marketSourceList.join(',') });
        showMarketMsg(t.marketSourcesSaved);
        void ctx.refresh();
        await loadState();
      } catch (err) {
        showMarketMsg(errText(err), true);
      } finally {
        busy.dispose();
      }
    }

    // ---------------------------------------------------------------- 批量
    //
    // 勾选是纯前端状态：勾了不写盘、不调服务端。点批量按钮才发一次 `bulk` 调用，
    // 服务端按行当前状态筛掉不符合的（未纳管不能启停、已停用不能停用），逐条回结果。
    // 这样「混着勾一批、点停用」不会把启用的那份也一起报错。

    function eligible(action: BulkActionView, item: ScanRow): boolean {
      if (action === 'enable') return item.managed && item.disabled;
      if (action === 'disable') return item.managed && !item.disabled;
      if (action === 'adopt') return !item.managed;
      return item.managed;
    }

    function bulkLabel(action: BulkActionView): string {
      if (action === 'enable') return t.bulkEnable;
      if (action === 'disable') return t.bulkDisable;
      if (action === 'adopt') return t.bulkAdopt;
      return t.bulkRemove;
    }

    function updateBulkBar(): void {
      const items = state?.scan.items ?? [];
      const known = new Set(items.map((item) => item.name));
      for (const name of [...selected]) if (!known.has(name)) selected.delete(name);

      const picked = items.filter((item) => selected.has(item.name));
      selText.textContent = t.selectedCount(picked.length, items.length);
      const writeOff = !state?.allowModelWrite;

      const pairs: Array<[HTMLButtonElement, BulkActionView]> = [
        [bulkEnableBtn, 'enable'],
        [bulkDisableBtn, 'disable'],
        [bulkAdoptBtn, 'adopt'],
        [bulkRemoveBtn, 'remove'],
      ];
      for (const [btn, action] of pairs) {
        const count = picked.filter((item) => eligible(action, item)).length;
        btn.disabled = writeOff || count === 0;
        btn.textContent = count > 0 ? `${bulkLabel(action)} (${count})` : bulkLabel(action);
        btn.title = writeOff ? t.writeOffHint : count === 0 ? t.bulkNoTarget : '';
      }
    }

    function selectAll(): void {
      const items = state?.scan.items ?? [];
      selected.clear();
      for (const item of items) selected.add(item.name);
      for (const name of items.map((item) => item.name)) rowChecks.get(name)?.setChecked(true);
      updateBulkBar();
    }

    function selectNone(): void {
      selected.clear();
      for (const box of rowChecks.values()) box.setChecked(false);
      updateBulkBar();
    }

    async function runBulkAction(action: BulkActionView): Promise<void> {
      if (!state?.allowModelWrite) {
        ui.toast(t.writeOffHint, 'bad');
        return;
      }
      const picked = state.scan.items.filter((item) => selected.has(item.name));
      const targets = picked.filter((item) => eligible(action, item));
      if (targets.length === 0) {
        showSkillMsg(t.bulkNoTarget, true);
        return;
      }
      if (
        action === 'remove' &&
        !(await ui.confirm({ title: t.bulkRemove, body: t.bulkConfirm(targets.length), danger: true }))
      ) {
        return;
      }

      const busy = ui.busy(t.bulkWorking, String(targets.length));
      skillMsg.hidden = true;
      try {
        const result = await ctx.invoke<BulkView>('bulk', [{ action, names: targets.map((item) => item.name) }]);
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

    function showBulkResult(result: BulkView): void {
      const failed = result.items.filter((item) => !item.ok);
      const lines = [t.bulkDone(result.ok, result.failed)];
      for (const item of failed.slice(0, 3)) lines.push(t.bulkFailedLine(item.name, item.detail));
      if (failed.length > 3) lines.push(t.bulkMore(failed.length - 3));
      showSkillMsg(lines.join(' ｜ '), result.failed > 0);
      if (result.failed > 0) ui.toast(t.bulkDone(result.ok, result.failed), 'bad');
    }

    // ---------------------------------------------------------------- 动作
    async function loadState(): Promise<void> {
      try {
        renderState(await ctx.invoke<PanelState>('state'));
      } catch (err) {
        ui.toast(errText(err), 'bad');
      }
    }

    async function saveGate(): Promise<void> {
      const off = ui.disable(saveGateBtn, targetInput);
      const busy = ui.busy(t.gateTitle, t.saving);
      gateMsg.hidden = true;
      try {
        await ctx.setConfig(CONFIG_GROUP, {
          [K_WRITE]: writeBox.checked,
          [K_LOCAL]: localBox.checked,
          [K_TARGET]: targetInput.value.trim() || 'skills',
        });
        gateMsg.textContent = t.gateSaved;
        gateMsg.className = 'msgline';
        gateMsg.hidden = false;
        void ctx.refresh();
        await loadState();
      } catch (err) {
        gateMsg.textContent = errText(err);
        gateMsg.className = 'msgline bad';
        gateMsg.hidden = false;
      } finally {
        busy.dispose();
        off.dispose();
      }
    }

    async function runScan(): Promise<void> {
      const off = ui.disable(rescanBtn);
      const busy = ui.busy(t.rescanBtn, t.rescanning);
      skillMsg.hidden = true;
      try {
        const scan = await ctx.invoke<ScanView>('scan');
        if (state) renderState({ ...state, scan });
        showSkillMsg(`${t.statusOn} ${scan.enabled} · ${t.statusOff} ${scan.disabled} · ${t.unmanagedTag} ${scan.unmanaged}`);
      } catch (err) {
        showSkillMsg(errText(err), true);
      } finally {
        busy.dispose();
        off.dispose();
      }
    }

    async function runToggle(item: ScanRow): Promise<void> {
      if (!state?.allowModelWrite) {
        ui.toast(t.writeOffHint, 'bad');
        return;
      }
      const busy = ui.busy(item.disabled ? t.actionEnable : t.actionDisable, item.name);
      try {
        const result = await ctx.invoke<ToggleView>('toggle', [{ name: item.name, enabled: item.disabled }]);
        renderState(result.state);
        showSkillMsg(t.toggleOk(item.name, result.enabled));
        void ctx.refresh();
      } catch (err) {
        showSkillMsg(errText(err), true);
      } finally {
        busy.dispose();
      }
    }

    async function runAdopt(name: string): Promise<void> {
      if (!state?.allowModelWrite) {
        ui.toast(t.writeOffHint, 'bad');
        return;
      }
      const busy = ui.busy(t.adoptBtn, name);
      try {
        const result = await ctx.invoke<AdoptView>('adopt', [{ name }]);
        renderState(result.state);
        showSkillMsg(t.adoptOk(name, result.files));
        void ctx.refresh();
      } catch (err) {
        showSkillMsg(errText(err), true);
      } finally {
        busy.dispose();
      }
    }

    async function runPreview(): Promise<void> {
      const draft = collect();
      if (!sourceReady(draft)) {
        sourceMsg.textContent = t.needSource;
        sourceMsg.className = 'msgline bad';
        sourceMsg.hidden = false;
        return;
      }
      const off = ui.disable(previewBtn, installBtn);
      const busy = ui.busy(t.previewBtn, t.previewing);
      sourceMsg.hidden = true;
      try {
        renderPreview(await ctx.invoke<PreviewView>('preview', [draft]));
      } catch (err) {
        sourceMsg.textContent = errText(err);
        sourceMsg.className = 'msgline bad';
        sourceMsg.hidden = false;
      } finally {
        busy.dispose();
        off.dispose();
      }
    }

    async function runInstall(): Promise<void> {
      const draft = collect();
      if (!sourceReady(draft)) {
        sourceMsg.textContent = t.needSource;
        sourceMsg.className = 'msgline bad';
        sourceMsg.hidden = false;
        return;
      }
      if (
        !(await ui.confirm({
          title: t.installBtn,
          body: `${draft.source} ${draft.repo ?? draft.url ?? draft.localPath ?? ''}\n\n${t.existsWarn}`,
        }))
      ) {
        return;
      }
      const off = ui.disable(installBtn);
      const busy = ui.busy(t.installBtn, t.installing);
      sourceMsg.hidden = true;
      try {
        const result = await ctx.invoke<ApplyView>('install', [draft]);
        renderState(result.state);
        sourceMsg.textContent = t.installedOk(result.name, result.written, result.bytes);
        sourceMsg.className = 'msgline';
        sourceMsg.hidden = false;
        void ctx.refresh();
      } catch (err) {
        sourceMsg.textContent = errText(err);
        sourceMsg.className = 'msgline bad';
        sourceMsg.hidden = false;
      } finally {
        busy.dispose();
        off.dispose();
        const latest = state;
        if (latest && !latest.allowModelWrite) gateHold = ui.disable(installBtn);
      }
    }

    async function runRemove(name: string): Promise<void> {
      if (!state?.allowModelWrite) {
        ui.toast(t.writeOffHint, 'bad');
        return;
      }
      if (!(await ui.confirm({ title: t.removeBtn, body: t.removeConfirm(name), danger: true }))) return;
      const busy = ui.busy(t.removeBtn, name);
      try {
        const result = await ctx.invoke<RemoveView>('remove', [name]);
        renderState(result.state);
        if (result.removed) showSkillMsg(t.removedOk(name));
        else showSkillMsg(result.reason ?? '—', true);
        void ctx.refresh();
      } catch (err) {
        ui.toast(errText(err), 'bad');
      } finally {
        busy.dispose();
      }
    }

    async function runMarket(): Promise<void> {
      const query = marketQuery.value.trim();
      if (!query) {
        showMarketMsg(t.marketNoQuery, true);
        return;
      }
      const off = ui.disable(marketBtn);
      const busy = ui.busy(t.marketSearchBtn, t.searching);
      try {
        renderMarket(await ctx.invoke<MarketView>('market', [{ query }]));
      } catch (err) {
        showMarketMsg(errText(err), true);
      } finally {
        busy.dispose();
        off.dispose();
      }
    }

    async function runMarketPreview(entry: MarketEntry): Promise<void> {
      try {
        renderPreview(
          await ctx.invoke<PreviewView>('preview', [{ source: 'market', id: entry.id } satisfies InstallDraft]),
        );
      } catch (err) {
        showMarketMsg(errText(err), true);
      }
    }

    async function runMarketInstall(entry: MarketEntry): Promise<void> {
      if (!state?.allowModelWrite) {
        ui.toast(t.writeOffHint, 'bad');
        return;
      }
      if (!(await ui.confirm({ title: t.marketInstall, body: `${entry.name}\n\n${t.existsWarn}` }))) return;
      const busy = ui.busy(t.marketInstall, entry.name);
      try {
        const result = await ctx.invoke<ApplyView>('install', [{ source: 'market', id: entry.id } satisfies InstallDraft]);
        renderState(result.state);
        showMarketMsg(t.marketInstalledOk(result.name));
        void ctx.refresh();
      } catch (err) {
        showMarketMsg(errText(err), true);
      } finally {
        busy.dispose();
      }
    }

    // ---------------------------------------------------------------- 首屏
    skillTable.clear(t.scanEmpty);
    marketTable.clear(t.marketEmpty);
    await loadState();
  },
};

const bundle: WebUiClientBundle = {
  // 键是局部 panel id，与服务端 `webUi().panels[].id` 一一对应。
  panels: { [MANAGE_PANEL]: managePanel },
};

export default bundle;
