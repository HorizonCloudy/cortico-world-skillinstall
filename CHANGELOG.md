# Changelog

## 0.8.0

- **技能市场**：新增 `skillinstall_market_search`（只读）：按关键词搜 skills.sh 兼容市场，回 `id`（owner/repo/slug）、来源与安装量，单次最多 50 条。来源枚举加第四档 `market` + `id`，`skillinstall_preview` / `skillinstall_install` 直接可用；面板「技能管理器」加「技能市场」区（搜索、结果表、每行预览/安装），数据面 8 → 9 个方法（新增只读性质的 `market`，但仍只有 `state` 走 GET）。工具 13 → 14。
- **协议**：搜索 `GET <base>/api/search?q=&limit=`；快照 `GET <base>/api/download/<owner>/<repo>/<slug>` → `{files,hash}`，转成 `FetchedSkill` 后走与 git 来源完全相同的预览/审计/中转目录/回收站管道，写闸 `allowModelWrite` 不绕过。
- **多源列表**：新配置 `worlds.skillinstall.marketSources`（逗号/换行分隔的基址列表，默认 `https://skills.sh`，`x-hot`，空=关闭）：只收 https，拒账号/查询/片段；`allowedHosts` 非空时每个主机都必须在白名单内，每次请求现读配置。搜索跨全部源合并去重（单源失败不影响其余，失败源回自己的缓存并标 stale）；安装按列表顺序回退，溯源记实际取到内容的源。面板「市场源」栏可增删多组源并保存，市场结果表高度放宽到 `50vh`。
- **安全与边界**：id 恰三段并逐段校验（owner/repo 限 GitHub 名字形、slug 复用 SAFE_NAME，拒 `..` `%` `\` `?` `#` 盘符 UNC 控制字符），URL 用 `new URL` + 逐段 encode；下载体每个文件路径在预览前就过 `assertSafeRelPath`；搜索响应 ≤512 KiB、最多处理 500 条，下载响应 ≤4 MiB 流式读取，文件数与体积取 `maxFiles`/`maxBytes` 与硬上限的较小值，超限整单拒绝；搜索缓存只在内存（键=基址+词+条数，TTL 5 分钟，≤8 条，只存裁剪字段），失败回 stale 结果或人话错误。清单 `parseSource` 接受 market 并保留 `id`/`marketBase`/`marketHash`，未知 kind 原样保留不静默丢；`hash` 记为 `marketHash`：不透明指纹，**非完整性证明**。降级回 0.7.x 会丢市场清单条目，文件仍在磁盘，可 scan/adopt 找回。
- **已知偏差（记录在案）**：`allowedHosts` 对 url 来源仍是 `create()` 时闭包捕获，热改不生效（既有行为，本版未改）；市场侧每次现读配置，两者行为不同，要完全一致需重启。市场下载 4 MiB 硬上限独立于 `maxBytes`。
- **技能前缀进提示词**：环境提示词新增 `{{skillinstall.skills}}`：已启用 skill 的名字列表（最多 12 个、单个 24 字，超出标「…共 N 个」），随扫描与每次安装/卸载/启停/纳管/批量操作刷新；只有名字，不含描述或正文，技能越多越早截断。
- **市场 API 非契约**：skills.sh 兼容端点是公开 HTTP 面，不是 Cortico 承诺的接口；适配层隔离字段，失败降级不阻断手输来源。
- **验证**：测试 181 → 213 条（市场适配、id 校验、路径前置校验、响应上限、清单往返、未知 kind 保留、World 接线、stale 降级、面板管道）；`pnpm typecheck`、`pnpm build:webui` 通过；describe.json 由 Cortico 检出重生成。

## 0.7.1

- 加插件头像：包内 `assets/icon.webp`（512×512 WebP，55,392 字节），`cortico.icon` 指向它，`files` 包含 `assets` 以随 npm 包发布。市场卡片与已装卡片从此显示头像，不再落默认标志。
- 源图是 JPEG 1254×1254；`cortico.icon` 只接受 png/webp/svg，直接写 jpg 会被警告并忽略，故转成 WebP 并缩到 512×512（索引仓 512 KiB 体积闸内，余量 468,896 字节）。
- 零功能变更：工具/事件/配置/面板/依赖一概不动，181 条测试仍全绿，describe.json 不变（describe 产物不含 icon 字段）。

## 0.7.0

- **报错 → 下一步精简索引**：`src/ENV_PROMPT.md` 在「净化与进化」与「边界」之间新增一段 `error-index` 注释区块，6 条编号索引覆盖四类开关关闭（allowModelWrite / allowLocalImport、allowExperience、allowExperiencePurge）、重复或达到上限、ids 不在候选集或提炼校验失败、宿主取消；每条都指「看到什么回执 → 查哪个开关 / 调哪个工具」。
- **以工具回执为准，不是硬规则**：表只是索引，不复制回执原句；回执里的具体开关名与工具名优先，避免表与回执文本各自漂移。措辞全程自家固定文案，不夹带第三方专有错误码。
- **纯文档增量**：零新工具、零新事件（`describe.events` 仍两条）、零新配置、零新依赖、零新面板 method；`world.ts` 的 vars / envPromptVars 与工具 / 事件 / 配置声明一概不动，不引入新 `{{占位符}}`；tags 维持 internet / internal-state / memory，keywords / os / files 不动。
- **token 成本**：6 行常驻 system 前缀，每轮约数百字节固定增量，不增模型调用频率；用「≤6 条 + 只收闸关闭类 + 单测行数上限」压制膨胀。若日后把表扩成全量错误日志须重判 high-cost。
- 测试 174 → 181 条：新增 7 条文案 / 结构断言（errors.test.ts）全绿；describe.json 由闸脚本重生成，`prompts[].content` 与 ENV_PROMPT.md 逐字一致，干装载零 failure。

## 0.6.0

- **自我净化**：新增 `skillinstall_experience_prune`（`mode` = `audit` 体检 / `plan` 出可抄回的执行参数 / `apply` 按 ids 逐条执行）。7 条规则 R1 orphan-skill / R2 stale-unreferenced / R3 merged-into / R4 child-superseded-parent / R5 duplicate-key / R6 superseded-overflow / R7 empty-text，回执带判据原值；age = now − max(createdAt, updatedAt)，除 R5/R6 外 14 天防抖、R2 需 90 天。工具 11 → 13。
- 净化默认只归档（转 superseded + 记 `pruneRule`，保留溯源）。物理删四重门：`confirm` + ids 落在服务端重算候选集 + `hardDelete` + 配置 `worlds.skillinstall.allowExperiencePurge`（默认关、不可恢复）；权限不满足整单前置拒绝并建议改归档，不逐条降级。有入边（mergedFrom / parents / supersededBy）只能 archive、永不 purge。
- **自我进化**：新增 `skillinstall_experience_promote`（parents 1..5、text ≤500、kind/skill/expectGeneration）产出一条更高代次新条目，parents 字面不动；`generation = max(parents.generation)+1`（上限 2），P1–P10 全确定性校验，同源 24h 冷却 + 去重键防重复，`expectGeneration` 是从当前 parents 推导的一致性校验（非并发锁；schema/回执/README 三处同口径）。
- 数据仍是 `version: 1` 纯增量可选字段（`generation` / `parents` / `lastConfirmedAt` / `pruneRule`），无迁移无备份；`pinned` 字段按裁决删除（无写入路径）。降级回 0.5.0 只丢这四个字段；version ≠ 1 仍读空 + corrupt 副本（与 0.5.0 逐字一致）。
- 计数与面板：envPromptVars 加 `{{skillinstall.experiencePrune}}`（`N 待净化`，口径不含 R1，只有计数无正文），badges 加第 4 枚「待净化」；PanelState 的 `experience` 加可选 `pruneCandidates`；`invoke()` 仍只有 state 走 GET、零新面板方法、零新事件。
- 配置 `worlds.skillinstall.allowExperiencePurge`（默认 false，x-hot true，热改即时生效），三处同改（interface / defaults / ConfigGroup），enabled 未进 properties。
- 发布面：tags 维持 internet / internal-state / memory（净化进化不新增对外连接面），files / os 不动；CHANGELOG 本段、README 工具表 11→13 + 配置行 + 规则口径，describe.json 由闸脚本重生成。
- 测试 125 → 174 条：49 条红测试转绿（7 规则正反例、purge 否决、P1–P10、anchorOverlap 边界、v1 增量读入与往返、world 接线计数），干装载零 failure。

## 0.5.0

- **经验治理**：新增 3 个工具 `skillinstall_experience_note`（记一条：现象+原因+怎么办，`kind` = `source` / `audit` / `failure` / `tip`）、`skillinstall_experience_list`（翻看，默认只列活跃条目、正文逐条截断 120 字）、`skillinstall_experience_organize`（合并 `merges` / 退休 `retires`，逐条回结果，单条失败不中断整批，bulk.ts 同款）。工具 8 → 11。
- 新配置闸 `worlds.skillinstall.allowExperience`（默认 `false`，热改即时生效）：关着时三个工具（含只读的 list，读写同闸）一律回引导文案，不抛。
- 数据：新文件 `dataDir/skillinstall-experience.json`（version 1，容错解析——坏 JSON 回空表并落 `skillinstall-experience.corrupt-<n>.json` 副本）。写盘走 install.ts 同款 tmp + rename + EXDEV 逐写兜底。
- 治理规则：单条正文 ≤ 500 字；活跃条目 ≤ 100，超限拒写并引导 organize；去重键 = 正文规范化（trim、小写、连续空白压单空格）后 sha256 前 12 hex，撞活跃条目拒写、撞已退休条目放行；合并保 `createdAt`、记 `mergedFrom`，被并条目转 superseded 记 `supersededBy`，不物理删；superseded 保留 ≤ 100，超限按 `updatedAt` 淘汰最旧；corrupt 副本 ≤ 5 份，超限删编号最小的。
- 环境提示词只加一个计数 `{{skillinstall.experience}}`（`N 条`，任何开关状态下都是计数形状）——经验正文永不进 system。面板加「经验」badge 一枚、`state` 返回值补 `experience` 计数（`{active, superseded}`），零新面板方法（`getMethods` 仍只有 `state`）、零新事件。
- `cortico.tags` 补 `internal-state`、`memory`（World 保存并注入 bot 自身经验状态，TAGS.md 口径应declare尽declare）。
- 测试：42 条经验红测试全部转绿（key 规范化、容错解析、追加/整理计划、副本轮转、EXDEV 兜底、world 接线）；干装载仍零 failure。

## 0.4.0

- **批量管理**：新增 `skillinstall_bulk`（`action` = `enable` / `disable` / `adopt` / `remove`，`names` 最多 100 个）。逐条回结果，单条失败不中断整批。
- 面板「本机技能」表首列加勾选框，工具条加「全选 / 全不选 / 已选 N / M」与四个批量按钮；按钮上实时显示「这一批里有几个符合该动作」，不符合当前状态的自动跳过（未纳管不能启停、已停用不能再停用），所以混着勾一批也不会整批报错。
- 批量卸载走一次确认（列出条数），逐条进回收站；回收站清理改为整批结束后统一做一次，不再每条扫一遍。
- 面板数据面 7 → 8 个方法（加 `bulk`），仍只有 `state` 走 GET，`bulk` 同过 `allowModelWrite` 闸。
- 新模块 `src/bulk.ts`：名字规整（去空白/去重/非法名整批拒/上限）与批量编排。批量有意逐条复用单条实现，保证「批量停用」与每行「停用」行为、文案、清单改动完全一致。
- 12 条批量单测 + 3 条面板批量用例：部分失败不中断、已是目标状态不算失败、丢目录不装成功、批量卸载后清单与回收站对账。

## 0.3.0

- **启用/停用**：新增 `skillinstall_toggle`。停用只把目录挪到 `<targetDir>/.disabled/<name>`，启用挪回来；不删内容、随时可逆，清单只记 `disabled` 状态。
- **扫描本机**：新增 `skillinstall_scan`（只读），列出技能目录与 `.disabled` 下所有含 `SKILL.md` 的目录，标出启用/停用、是否纳管、文件数与字节数、frontmatter 描述，并指出清单里有、磁盘上找不到的残留。
- **纳管**：新增 `skillinstall_adopt`，把磁盘上已有但清单里没有的技能记一笔（来源记为本机目录），之后才能启停与卸载。
- 配置加 `worlds.skillinstall.autoScan`（默认 `true`）：`start()` 时扫一次，把「启用 · 停用 · 未纳管」写进环境提示词；关掉写「未扫描」。
- 面板「已装」表换成「本机技能」表：读磁盘真相，逐行启用/停用/纳管/卸载，带「重新扫描」按钮与清单残留提示；读数加启用·停用·未纳管计数。
- 面板数据面 4 → 7 个方法（加 `scan` / `adopt` / `toggle`），仍然只有 `state` 走 GET；`adopt` 与 `toggle` 同过 `allowModelWrite` 闸。
- `skills.ts`：扫描、启停、纳管独立成模块，9 条单测覆盖描述解析、目录识别、残留、挪动可逆、未纳管拒绝、丢目录不装成功。

## 0.2.0

- 加 WebUI 面板 `manage`（`webUiClient: dist/webui.js`）：读数、两个安全闸与技能目录可改、来源表单→预览→安装、已装表 + 卸载。
- 面板数据面 4 个方法 `state` / `preview` / `install` / `remove`，只有 `state` 走 GET。
- 面板不绕闸：`install` / `remove` 先判 `allowModelWrite`，来源一律过 `allowLocalImport` 与 `parseSource`，文件仍写临时目录再换上去。
- 两个闸走框架配置面（`ctx.setConfig('world:skillinstall', …)`），改完即时生效。
- DOM 类型隔离到 `tsconfig.web.json`，主 `tsconfig.json` 排除 `src/webui`；`typecheck` 跑两份配置。
- `.gitignore` 不再忽略 `dist/`：扩展按目录安装，浏览器产物必须随包发布。

## 0.1.0

首个版本：通用技能管理器（来源不绑定厂商）。

- 4 个工具：`skillinstall_preview` / `skillinstall_install` / `skillinstall_list` / `skillinstall_remove`。
- 三档来源：`git`（任意 GitHub 仓 + 任意目录，支持 `ref` 与 `…/SKILL.md` 归一）、`url`（单个 https 直链）、`local`（本机任意目录）。包内**不含厂商注册表**，与 `cortico-world-skillhub` 只靠参数衔接。
- 写入默认关闭（`allowModelWrite=false`）；本机导入默认关闭（`allowLocalImport=false`）；url 主机白名单可配。
- 安装先写中转目录再 `rename`，跨卷 `EXDEV` 退回逐文件写入；失败清除中转、目标目录不动。
- 路径闸覆盖 `name`、文件相对路径、`targetDir` 三处；体积闸 64 文件 / 1 MiB 可配。
- 安装前审计 7 类风险模式，只提示不阻断，预览里必须可见。
- 卸载移进 `dataDir/skillinstall-trash/`，不硬删；按 `trashKeep`（默认 20）保留最近若干份。
- 每次安装落 `dataDir/skillinstall-sources/<name>.json` 追溯记录（repo / ref / path / commit / license）。
