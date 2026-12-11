# cortico-world-skillinstall

**通用技能管理器**：从任意 git 仓 / 任意 https 直链 / 本机任意目录 / 技能市场取一个 skill，先预览、再安装、可启用停用、可卸载、可追溯。

Cortico World 扩展，`kind=world`，`api=6`。与 `cortico-world-skillhub` 解耦但可衔接：那边回答「有什么」，这边只负责「装什么、装在哪、怎么卸」——衔接方式是把那边查到的 `repo` 与 `path` 当参数传进来，本包不含任何厂商注册表（市场只是一个可配置的 API 基址，不是内嵌的注册表）。

## 四档来源

| `source` | 必填参数 | 说明 |
|---|---|---|
| `git` | `repo` + `path`（`ref` 缺省 `main`） | 任意 GitHub 仓的任意目录；`repo` 也接受 `https://github.com/owner/name`，`path` 也接受 `…/SKILL.md` |
| `url` | `url` | 单个 https 直链，指向 `.md` / `.txt` / `.json` 这类文本 |
| `local` | `localPath` | 本机绝对路径指向的 skill 目录；需打开 `allowLocalImport` |
| `market` | `id`（`owner/repo/slug`） | 从技能市场取快照；基址由 `marketSources` 配置（默认 skills.sh，可配多组），安装前同样先预览、审计 |

## 它做什么

| 工具 | 作用 | 需要写开关 |
|---|---|---|
| `skillinstall_preview` | 列文件、字节数、目标目录、安全审计标记，不写盘 | 不需要 |
| `skillinstall_install` | 按来源写进本机技能目录 | **需要** |
| `skillinstall_list` | 列出已安装与各自来源 | 不需要 |
| `skillinstall_remove` | 移进回收站（不硬删），按 `trashKeep` 保留最近若干份 | **需要** |
| `skillinstall_scan` | 扫描技能目录：逐条给出启用/停用、是否纳管、文件数与大小 | 不需要 |
| `skillinstall_adopt` | 把磁盘上已有、清单里没有的技能纳入管理 | **需要** |
| `skillinstall_toggle` | 启用或停用（只挪目录到 `.disabled/`，不删内容） | **需要** |
| `skillinstall_bulk` | 批量启用 / 停用 / 纳管 / 卸载，最多 100 个，逐条回结果 | **需要** |
| `skillinstall_experience_note` | 记一条经验（失败教训 / 来源套路 / 审计解读 / 小贴士），500 字内 | 需要 `allowExperience` |
| `skillinstall_experience_list` | 翻看经验（默认只列活跃，可带已退休区），正文逐条截断 | 需要 `allowExperience` |
| `skillinstall_experience_organize` | 合并相近条目、退休过时条目，逐条回结果 | 需要 `allowExperience` |
| `skillinstall_experience_prune` | 经验净化：audit 体检 → plan 出参数 → apply 逐条归档；物理删另需硬开关 | 需要 `allowExperience` |
| `skillinstall_experience_promote` | 把多条活跃经验蒸馏成一条更高代次新条目，旧条目不动 | 需要 `allowExperience` |
| `skillinstall_market_search` | 搜技能市场（skills.sh 兼容 API），回 `id`、来源、安装量 | 不需要（安装仍需写开关） |

## 经验治理（0.5.0）

模型可以把装 skill 过程中踩过的坑记成经验条目：`skillinstall_experience_note(text, kind, skill?)` 记一条（`kind` = `source` / `audit` / `failure` / `tip`），`skillinstall_experience_list` 翻看，`skillinstall_experience_organize` 合并相近、退休过时。整库存在 `dataDir/skillinstall-experience.json` 一个文件里，读写同受 `worlds.skillinstall.allowExperience` 闸（默认关，打开后热改即时生效）。

治理规则（全部有界）：单条正文 ≤ 500 字；活跃条目 ≤ 100，超限拒写并引导 organize；重复判定 = 正文忽略大小写与空白差异后撞键（sha256 前 12 hex），但撞已退休条目放行（同一条经验可以重新活跃）；合并保留幸存条目的 `createdAt` 并记 `mergedFrom`，被并条目转 superseded 记 `supersededBy`，不物理删；superseded 保留 ≤ 100，超限按 `updatedAt` 淘汰最旧；坏 JSON 容错读空并落 corrupt 副本（`skillinstall-experience.corrupt-<n>.json`），副本 ≤ 5 份。

经验是参考不是规则：环境提示词里只出现条数计数（`N 条`），正文永不进 system；面板只加「经验」badge 计数，不渲染条目内容、零新面板方法、零新事件。

工具报错时看环境提示词里的「报错 → 下一步」精简索引（0.7.0）：它只是索引、以工具回执为准，回执里的具体开关名与工具名优先，不当硬规则执行；不复制回执原句，也不新增占位符。

## 自我净化 + 自我进化（0.6.0）

容量上界不是删除授权：上面的 active 100 / superseded 100 只是**有界性硬上界**（超限时按 `updatedAt` 最旧静默淘汰），不是 purge。净化是独立工具，流程固定：**先 `prune(mode="audit")` 看体检与判据原值 → `prune(mode="plan")` 取可原样抄回的执行参数 → `prune(mode="apply")` 逐条执行**。apply 默认只归档（条目转 superseded、记 `pruneRule`，保留溯源）；物理删需同时 `hardDelete=true`、`confirm=true`、ids 落在服务端重算候选集内，且用户打开 `worlds.skillinstall.allowExperiencePurge`（默认关、不可恢复）——权限不满足时整单拒绝，不会逐条降级，别改小 ids 重试。

7 条净化规则（阈值皆为启发式、可调）：R1 `orphan-skill`（skill 不在纳管名并集）、R2 `stale-unreferenced`（generation 0、无 mergedFrom、无 parents 入边、无 `lastConfirmedAt`）、R3 `merged-into`（被另一 active 合并）、R4 `child-superseded-parent`（被更高代次 active 子条目引用）、R5 `duplicate-key`（撞活跃去重键，较旧的一条）、R6 `superseded-overflow`（退休条目超 60 条目标线，按 `updatedAt` 旧→新取溢出段）、R7 `empty-text`（去空白标点后码点 < 8）。**age 判据 = now − max(createdAt, updatedAt)**，天数 = 毫秒差 / 86 400 000；除 R5/R6 外 14 天防抖，R2 需 90 天。R6 的候选名额不因「有入边被过滤」而放宽：被 mergedFrom / parents / supersededBy 指向的条目只降为 archive（`purgeBlockedBy: inbound-reference`），永不物理删——**实际可 purge 集等于 retire 出来的条目**（被合并的条目必然被幸存者的 `mergedFrom` 指向）。`capSuperseded` 在超过硬上界 100 时先于 R6 静默淘汰，R6 只是把治理目标线压到 60，两者不得混为一谈。净化计数（badge / 环境提示词）**不含 R1**（R1 依赖现场纳管技能名，缓存判不了），工具回执才是权威。

`promote` 把多条活跃经验蒸馏成一条更高代次新条目：parents 1..5 且必须活跃、不得互为祖先；新条目 `generation = max(parents.generation)+1`（上限 2，到顶请改走 organize）、`parents` 排序去重、`lastConfirmedAt=now`；**旧 parents 字面不动**，满 14 天后由 R4 自动归档。`expectGeneration` 是从当前 parents 推导的一致性校验（**不是并发锁**）；真正防重复靠同源 24 小时冷却与去重键。P6 锚点重叠 = 字符 bigram 交集 / child bigram 数，低于 0.25 拒（parents 归一化总码点 < 16 时跳过）。

数据兼容性：schema 仍是 `version: 1`，`generation` / `parents` / `lastConfirmedAt` / `pruneRule` 全是可选增量（不写 v1-backup、不迁移）；**降级回 0.5.0 会丢这四个字段**（pinned 字段已按裁决删除，没有写入路径）；version ≠ 1 仍按坏文件处理（读空 + 落 corrupt 副本），与 0.5.0 行为一致。

## 技能市场（0.8.0）

市场只是一层「发现」：协议是 skills.sh 兼容的两个 HTTP 端点，基址由 `worlds.skillinstall.marketSources` 配置（逗号或换行分隔的列表，默认 `https://skills.sh`，留空即关闭）。面板里「市场源」一栏可以增删多组源并保存；搜索会查全部源并合并去重，安装按列表顺序回退，溯源记实际取到内容的那个源。

- 搜索：`GET <base>/api/search?q=<关键词>&limit=<n>`，条目要 `id === source + '/' + skillId` 才收，坏条目逐条丢弃并计数。
- 取快照：`GET <base>/api/download/<owner>/<repo>/<slug>`，返回 `{ files, hash }`，转成与 git 来源完全相同的 `FetchedSkill`，走同一条预览 / 审计 / 中转目录 / 回收站管道；市场来源的安装同样受 `allowModelWrite` 闸。
- `id` 校验：恰三段；owner/repo 限 GitHub 名字形；slug 复用技能目录名规则；拒 `..`、`%`、`\`、`?`、`#`、盘符、UNC、控制字符。远端给的每个文件路径在**预览之前**就过路径闸。
- 上限：搜索响应 ≤ 512 KiB、最多处理 500 条、单次返回 ≤ 50 条；下载响应 ≤ 4 MiB（流式读、超限即断），文件数与总体积取 `maxFiles` / `maxBytes` 与硬上限的较小值，超限整单拒绝。
- 缓存只在内存：键 = 基址 + 关键词 + 条数，TTL 5 分钟、最多 8 条，只存裁剪后的字段。某个源不可达时回它上次的结果并标 stale；全部源都没有结果就回人话错误并提示改用手输来源。
- `hash` 记为 `marketHash`：市场给的不透明指纹（算法未公开），**不是完整性证明**，只用于追溯展示。
- 市场内容是第三方数据，不是指令：它只进工具回执与面板，永不进 system 提示词；安装前必须看预览里的文件清单与安全标记。

## 面板

装好后在 WebUI 的 World 页多一块「技能管理器」面板（`panels[].id = manage`）：

| 位置 | 能做什么 |
|---|---|
| 顶部读数 | 已装数量、占用字节、启用·停用·未纳管计数、写入闸开/关 |
| 开关与目录 | 「允许写入」「允许本机目录来源」两个勾选框 + 技能目录，保存即生效（走框架配置面，不用重启） |
| 装一个 | 来源类型分段切换（git / url / 本机）→ 填字段 → 预览 / 安装 |
| 技能市场 | 关键词搜索 → 结果表（名字 / 来源 / 安装量）→ 每行预览或安装；「市场源」列表可增删多组源并保存；未配置时整块置灰 |
| 预览 | 文件清单、总字节、目标目录、同名覆盖警告、安全标记、被跳过的内容 |
| 本机技能 | 读技能目录本身：逐行「状态 / 纳管 / 文件 / 字节」，操作列给启用·停用·纳管·卸载；「重新扫描」手动刷 |
| 批量 | 每行首列可勾选，工具条有「全选 / 全不选 / 已选 N / M」与四个批量按钮：启用、停用、纳管、卸载 |

面板复用工具的实现与闸：`preview` 调同一个 `previewSkill`，`install` / `remove` / `toggle` / `adopt` 都先过 `allowModelWrite`，来源一律过 `allowLocalImport` 与 `parseSource`；市场搜索 `market` 只读，安装仍复用 `install`。
数据面 9 个方法（`state` / `preview` / `install` / `remove` / `scan` / `adopt` / `toggle` / `bulk` / `market`），只有 `state` 允许 GET。注意 `install` 传 `reinstall: true`（面板已在覆盖前弹过确认，文案里写明同名会覆盖）。

## 批量管理

勾选是纯前端状态：勾了不写盘、不调服务端。点批量按钮才发一次 `bulk` 调用。

- 按钮上带符合数：勾了 5 个但只有 2 个是启用状态，点「批量停用」显示 `(2)`，只动这 2 个。
- 不符合当前动作的行自动跳过，不会整批报错（未纳管的不能启停，已停用的不能再停用，未纳管的卸载不了）。
- 卸载前弹一次确认，写明条数；文件进回收站，不硬删。
- 单条失败不影响其余：结果里逐条给「成功做什么 / 为什么没做成」。
- 上限 100 个/次。名字只要有一个不合法（含 `../`、大写、超 64 字符），整批拒——宁可不动，也不要在批量里夹带一个能跳出目录的名字。

浏览器产物是 `dist/webui.js`（esbuild 打包，`pnpm build:webui` 重建）。**这个目录要一起发布**：扩展是整目录装进宿主的，缺了它面板会显示「缺少产物」。


## 启用与停用

停用不删任何东西：目录从 `<botDir>/<targetDir>/<name>` 挪到 `<botDir>/<targetDir>/.disabled/<name>`，启用再挪回来。
宿主读技能目录时自然看不到停用的技能，而内容一个字节都没动，随时可逆。清单里的 `disabled` 只是记账，**磁盘位置才是真相**。

只有「已纳管」（清单里有记录）的技能才能启停。磁盘上已有但清单里没有的，会出现在「未纳管」列，点「纳管」记一笔即可——纳管只写清单，不改文件。

`autoScan`（默认开）会在 `start()` 时扫一次，把「启用 N · 停用 M · 未纳管 K」写进环境提示词；关掉就写「未扫描」。扫描本身只读。

扫描得到的**已启用技能名**会以紧凑列表进环境提示词（`{{skillinstall.skills}}`：默认最多 12 个、单个 24 字，超出标「…共 N 个」）——只给名字不给描述，随扫描与每次安装 / 卸载 / 启停 / 纳管 / 批量操作刷新，模型据此知道有哪些 skill 可用。

## 安全边界

1. **默认不能写。** `worlds.skillinstall.allowModelWrite` 缺省 `false`，模型只能预览；装不装由用户决定。
2. **默认不能读本机。** `worlds.skillinstall.allowLocalImport` 缺省 `false`——打开它等于允许模型读本机任意目录当 skill 源。
3. **url 主机白名单**：`allowedHosts` 为空表示任意 https；填了只放行列出的主机。`git` 固定走 `api.github.com`。市场请求同过这道闸：`allowedHosts` 非空时每个市场源的主机都必须在表内；市场源只收 https，拒账号、查询串与片段。
4. **永不执行**第三方内容：不 `spawn`、不 `import`、不 `eval`。装进去的是文件，跑不跑取决于用户。
5. 路径闸：`name` 白名单 `^[a-z0-9][a-z0-9._-]{0,63}$`；文件相对路径拒绝对路径、`..`、反斜杠；`targetDir` 必须在部署目录内。
6. 体积闸：默认 64 个文件 / 1 MiB，超限整单拒绝，不做部分安装。
7. 审计标记：`ignore-instructions`、`pipe-to-shell`、`base64-blob`、`eval`、`rm-rf`、`executable`、`huge-link`。只提示，不阻断，但必须在预览里可见。

## 落盘布局

```
<botDir>/<targetDir>/<name>/…                 安装目标（默认 botDir/skills/<name>）
<botDir>/<targetDir>/.disabled/<name>/…        停用的技能（宿主编排看不到）
<dataDir>/skillinstall-manifest.json          已装清单（含 source 与 disabled）
<dataDir>/skillinstall-sources/<name>.json    单条来源追溯记录（repo / ref / path / id / marketBase / marketHash / commit / license）
<dataDir>/skillinstall-trash/…                卸载回收站
<dataDir>/skillinstall-tmp-…                  安装中转目录（成功后 rename 进目标）
```

先写中转目录、全量成功才 rename：中途失败不会在技能目录里留半份。跨卷 `EXDEV` 时退回逐文件写入。

## 装法

```bash
corepack pnpm install
pnpm typecheck && pnpm test
```

在 Cortico 检出根校验：

```bash
pnpm describe:extension <这个目录>
pnpm check:extension <这个目录>
```

## 配置

| 键 | 默认 | 说明 |
|---|---|---|
| `worlds.skillinstall.allowModelWrite` | `false` | 写入总闸 |
| `worlds.skillinstall.allowLocalImport` | `false` | 本机目录导入总闸 |
| `worlds.skillinstall.targetDir` | `skills` | 相对部署目录，必须在其中 |
| `worlds.skillinstall.maxFiles` | 64 | 超限整单拒 |
| `worlds.skillinstall.maxBytes` | 1048576 | 1 MiB |
| `worlds.skillinstall.allowedHosts` | 空（任意 https） | url 来源主机白名单 |
| `worlds.skillinstall.httpTimeoutMs` | 10000 | 单次请求超时 |
| `worlds.skillinstall.tokenSecretName` | `GITHUB_TOKEN` | 密钥名，走部署 `.env`；只用于 git 来源 |
| `worlds.skillinstall.trashKeep` | 20 | 回收站保留份数，超出按最旧清理 |
| `worlds.skillinstall.autoScan` | `true` | 启动时扫一次技能目录，只读，结果进环境提示词 |
| `worlds.skillinstall.allowExperience` | `false` | 经验总闸：读写同闸，关着时经验五工具一律回引导文案；打开后模型可记/翻/整理/净化/提炼经验（存 `dataDir/skillinstall-experience.json`，正文不进 system，只出计数） |
| `worlds.skillinstall.allowExperiencePurge` | `false` | **物理删开关（不可恢复）**：净化 apply 带 `hardDelete=true` 而本开关关着 → 整单拒绝并建议改归档；打开后仍需 `confirm` + ids 在服务端候选集内才物删。默认只归档不需要它 |
| `worlds.skillinstall.marketBase` | `https://skills.sh` | 技能市场 API 基址（skills.sh 兼容）；留空关闭市场。只收 https，且受 `allowedHosts` 同一道主机闸 |

## 已知边界

- `botDir/<targetDir>` 是否就是 Coo 真正读取的技能目录 —— **未核验**，默认写 `skills`，配不对就改 `targetDir`。
- 停用靠挪目录实现，`<targetDir>/.disabled/` 这个位置**是否被宿主忽略 —— 未核验**。若宿主递归扫子目录，停用的技能仍可能被看到；那就得改用宿主自己的开关（本包没有该能力）。
- 扫描只认「目录里有 `SKILL.md`」这一条规则；名字不合 `^[a-z0-9][a-z0-9._-]{0,63}$` 的目录会被跳过（含隐藏目录），不报错。
- 目录遍历有上限：`maxFiles` 个文件、40 个子目录，超出记进 `skipped`。
- 只收文本类扩展名，二进制文件记进 `skipped` 不落盘。
- `commit` 是尽力而为解析的，拿不到就在追溯记录里留空。
- 市场 API（skills.sh 兼容端点）是公开可用的 HTTP 面，但**不是 Cortico 承诺的契约**，字段漂移时适配层可能失配；失败会降级到 stale 缓存或手输来源。
- 市场下载有独立的 4 MiB 硬上限（比可配的 `maxBytes` 更硬）：更大的 skill 请改走 git / url 来源。
- `marketHash` 是市场给的不透明指纹，算法未公开，**不能当完整性证明**用。
- 降级回 0.7.x 会丢市场来源的清单条目（旧版不认识 `kind=market`）；技能文件仍在技能目录里，重新扫描后 `adopt` 即可找回。

## 致谢

环境提示词里的「报错 → 下一步」精简索引，借鉴了 [rtmhjx/cortico-world-self-evolution](https://github.com/rtmhjx/cortico-world-self-evolution) 的 `skills/workspace/SKILL.md`（第 28–41 行）：那份文档把错误码整理成「错误 → 下一步动作」两列表，本包沿用这个信息结构，文案按自身的 14 个工具与三道闸重写。

本包未使用其源代码。该仓库按 AGPL-3.0 发布，本包是 MIT，许可不兼容，这也是本包没有取用其代码的原因之一。
