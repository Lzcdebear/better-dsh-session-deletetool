# better-dsh-session-deletetool

**把 DeepSeek Harness 的会话删进一个能恢复的回收站，并管住它周围的整个家族。**

DSH 只提供归档，持久化层也没有删除接口。这个插件补上了真正的删除，再围绕删除补齐该有的东西：一个回收站，记住原始路径、工作区位置与父子关系；一份必须先成功才开始删除的 ZIP 备份；四种导出格式共享同一套脱敏规则；以及会话、工作区、回收站与备份目录的真实磁盘占用。

[English](README.md)

---

## 做了什么

### 删除之后还能拿回来

- **移入回收站。** 默认的删除是把整个家族**移动**到 `<DSH_HOME>/plugin-data/better-dsh-session-deletetool/trash/`。每次操作是一个条目，清单里记录每个会话的 id、原始目录、已存头部、标题、父子关系、文件清单与精确字节数，另外记下它原来的工作区位置、归档与置顶状态、删除时间与计划清理时间。
- **永久删除。** 仍然保留，在对话框里单独一个选项。它会移除日志目录、工作区记录、归档与置顶归属，以及投影缓存记录。
- **恢复。** 恢复前先检查全部冲突：同 id 的会话又活了过来，或者原始目录已被占用。只要有一项冲突，整个条目就不恢复，绝不覆盖。顺利恢复时会放回文件、把会话挂回原工作区、还原归档与置顶状态，并清掉过期的投影缓存记录，让 DSH 自己重建。
- **保留期限与清理。** 默认 30 天，可以改。过期条目在打开回收站时清理，也可以按“清理过期”手动触发。永久清理的请求必须带 `confirm: true`。
- **删除前备份。** 两个对话框都有这个开关。Host 会在第一个文件移动之前写一个 ZIP，备份失败就中止删除。批量删除时，所有将被处理到的会话打成一个包。

### 家族、用量与批量

- **按层级画出会话家族。** 主会话、它的派生对话与子智能体，按 `parentSession` 嵌套。子智能体自己再派出的子智能体，会再深一层。
- **每个会话的用量。** 一个节点只统计它自己发出的请求，父节点另外显示 `own/family`。缓存命中率等于命中 /（命中 + 未命中 + 缓存写入）。派生会话会跳过继承的日志前缀，请求按消息 id 去重。**用量与占用**页画出同一套家族树，按工作区分组，顶部是语料卡：会话数、总 Token、命中率与实测磁盘占用。
- **本地目录。** 每行一个文件夹按钮。Host 通过 `sessionPersistence.locate` 解析路径，打开接口只收会话 id，从不收路径。
- **批量管理。** 一个可滚动的完整工作区：搜索、按最后活跃时间或 Token 或命中率排序、按类型与工作区筛选、可折叠的项目目录分组与它们真实的会话树、单击选中整个家族（双击只选这一行）、删除所选，以及二次确认后的全部删除。没有分页，所有组默认展开，会话在列表内上下滚动。

### 导出、脱敏与占用

- **四种导出格式。** Markdown 按时间顺序整理消息，区分用户、助手与工具调用，保留时间戳与参数结果；HTML 是一个自带样式的单文件，不请求网络，可以离线打开；JSON 保留原始事件对象，字段不删；ZIP 打包每个会话的 Markdown、JSON、元数据，可选把原始目录一并带上。导出对话框会显示目标目录，可以用系统选择框换目录，也可以把目录与格式存成默认。文件先写临时文件再原子改名。
- **所有格式共用一套脱敏引擎。** 每条规则在原文上报告命中区间，按优先级与长度解决重叠，再从后往前一次重写。八个类别各自开关：本地路径（整段替换或只替换用户名段）、API Key 与凭证（已知前缀、关键词附近的高熵字符串、JWT、Bearer）、手机号（中国大陆与国际 E.164）、邮箱、身份证与银行卡号（带校验位与 Luhn 验证）、IP 地址、用户维护的违禁词、URL 查询里的敏感参数。同一个值在同一次导出里始终映射到同一个占位符（`<PATH_1>`、`<CREDENTIAL_2>`），映射表只在内存里。导出后会用同一套规则再扫一遍，仍有命中就提示复核。违禁词单独保存在设置目录下的 `banned-words.txt`。
- **磁盘占用。** 以 `stat` 得到的精确字节为准，不用估算值。索引只读一次，大小按二十个一批扫描，有进度也能取消，测量结果按日志大小与修改时间缓存。界面显示“已测/总数”，扫描不完整不会被当成完整。用量树的每一行带自己的字节数，顶部语料卡给出实测总量。
- **清理。** 页面先列出下一次自动清理会删掉的回收站条目（含清理时间与大小），再列出按闲置时长、体积、归档状态与父会话是否还在得到的建议。页面本身不删除任何东西；回收站那一组有一个需要二次确认的“清理过期”。
- **缓存、刷新与自动刷新。** 管理器把目录、大小、回收站与指纹存进 `localStorage`，打开时先用它画出界面，再用网络结果替换。每个页签都有刷新按钮，另有每 30 秒一次的 `/revision` 轮询，只有文件真的变了才重新读取。

### 一个入口

- 按工作区搜索框左边的垃圾桶按钮，打开“会话管理”。五个页签依次是**批量会话删除**、**用量与占用**、**自动清理**、**回收站**、**设置**。批量页是一个无分页的滚动工作区，项目目录可折叠并默认展开。用量页画同一套家族树，顶部是语料卡（会话数、总 Token、命中率、磁盘占用）。设置页放自动删除（保留天数与打开时清理开关）、导出默认（格式与目录，带系统选择框）、脱敏（总开关、八个类别开关、路径模式、违禁词编辑与文件路径）与备份目录。位于 DSH 数据目录内的自定义目录会被拒绝。

## 安装

所有方式都走 DSH 的插件管理器：

```bash
npm install better-dsh-session-deletetool
```

- GitHub：`plugin_manager { action: "install_bundle", target: "github:Lzcdebear/better-dsh-session-deletetool" }`
- 本地目录：`plugin_manager { action: "install_bundle", target: "<解压后的绝对路径>" }`
- 压缩包：`https://github.com/Lzcdebear/better-dsh-session-deletetool/archive/refs/heads/main.tar.gz`

安装后刷新页面。改动 Host 一侧的代码需要完全重启 DSH。

卸载：`plugin_manager { action: "remove_bundle", target: "better-dsh-session-deletetool" }`。

插件不会写到 `<DSH_HOME>/plugin-data/better-dsh-session-deletetool/` 与它移动、恢复的会话目录之外的地方。

## 用法

**单个会话。** 打开会话的 `⋯` 菜单，选“删除会话”。对话框里有家族树、用量、删除方式、备份开关，每行还有文件夹按钮。下一行是“导出会话”，点开就是导出对话框；对话框会显示目标目录，可以把目录存成默认。

**管理器。** 按工作区标题行搜索图标左边的垃圾桶，打开“会话管理”并停在“批量会话删除”。这是一个完整的工作区：顶部是搜索、排序、类型筛选与刷新，中间是可折叠的项目目录分组与它们真实的会话树，底部是固定操作栏。没有分页，所有组默认展开，会话在列表内上下滚动。“用量与占用”用同一套树显示每个会话的自身/家族 Token 与实测字节，顶部语料卡给出合计；“自动清理”列出下一次自动删除的回收站条目与建议（默认 60 天未更新），“回收站”列出条目，“设置”放默认项与脱敏策略。

**会话索引。** 批量页读取一个文件 `<plugin-data>/session-index.json`，由 Host 建一次后复用，打开页面不再重放每个日志。索引缺失、跨天或超过两小时未刷新时，首次打开会自动刷一次；刷新按钮显示“刷新中”且构建期间不可重复点击。

**回收站。** 每个条目显示标题、删除时间、会话数、计划清理时间与大小，行内有“恢复”和“永久删除”。工具栏是“恢复全部”与“清空回收站”，清空需要按第二次。

删除前，Host 会走 DSH 自己的活动准入。仍在运行的工作会被报出来，只有你确认后才会停掉。

## 接口

挂在 `ctx.webServer` 上的同源路由：

| 路由 | 方法 | 作用 |
|---|---|---|
| `/better-dsh-session-deletetool/inspect?sessionId=…` | GET | 状态、家族行、每个节点的用量与目录 |
| `/better-dsh-session-deletetool/delete` | POST | `{ sessionId, stop?, descendants?, mode?, backup?, cleanCache? }` |
| `/better-dsh-session-deletetool/catalog` | GET | 全部会话及其用量与目录，附总量概览 |
| `/better-dsh-session-deletetool/delete-batch` | POST | `{ roots, stop?, mode?, backup?, cleanCache? }` |
| `/better-dsh-session-deletetool/trash` | GET | 回收站列表、合计与自动清理结果 |
| `/better-dsh-session-deletetool/trash-restore` | POST | `{ trashIds, force? }` |
| `/better-dsh-session-deletetool/trash-purge` | POST | `{ trashIds, confirm: true }` |
| `/better-dsh-session-deletetool/trash-clean` | POST | 清理全部过期条目 |
| `/better-dsh-session-deletetool/settings` | GET/POST | 读取或写入插件设置 |
| `/better-dsh-session-deletetool/storage` | GET | 索引、工作区与插件自身目录的大小 |
| `/better-dsh-session-deletetool/storage-scan` | POST | `{ ids, fresh? }`，测量一批会话 |
| `/better-dsh-session-deletetool/cleanup` | POST | `{ ids?, policy? }`，只给建议 |
| `/better-dsh-session-deletetool/export` | POST | `{ targets, format, redact?, includeFiles? }` |
| `/better-dsh-session-deletetool/backup` | POST | `{ targets, directory?, label? }` |
| `/better-dsh-session-deletetool/preview-redaction` | POST | `{ sessionId }`，脱敏后的 Markdown 预览 |
| `/better-dsh-session-deletetool/usage-batch` | POST | `{ ids }`，折叠一批会话的用量 |
| `/better-dsh-session-deletetool/open-directory` | POST | `{ sessionId }` |
| `/better-dsh-session-deletetool/open-cache` | POST | 打开 DSH 的投影缓存目录 |
| `/better-dsh-session-deletetool/open-plugin-dir` | POST | `{ which: plugin / trash / backups / exports }` |
| `/better-dsh-session-deletetool/select-directory` | POST | 打开系统目录选择框 |
| `/better-dsh-session-deletetool/banned-words` | GET/POST | 读取或写入违禁词文件 |
| `/better-dsh-session-deletetool/revision` | GET | 会话语料指纹，供自动刷新使用 |
| `/better-dsh-session-deletetool/index` | GET | 读取已保存的会话索引与时间 |
| `/better-dsh-session-deletetool/index-refresh` | POST | 重建索引（同一时间只允许一个写入） |
| `/better-dsh-session-deletetool/refresh-stats` | POST | 清掉插件的用量与大小缓存 |

所有路由都有回环地址与同源检查，别的页面够不到它们。

## 数据目录

```
<DSH_HOME>/plugin-data/better-dsh-session-deletetool/
  settings.json          保留天数、自动清理、目录、脱敏
  banned-words.txt       违禁词列表（纯文本与 /正则/）
  session-index.json     批量工作区的一文件快照
  trash/<trashId>/       manifest.json + payload/<sessionId>/
  backups/<stamp>.zip    删除前与手动备份
  exports/               导出的 Markdown、HTML、JSON 与家族 ZIP
```

## 文件

| 文件 | 作用 |
|---|---|
| `host.js` | Host 一侧：路由、删除流程、会话目录与家族遍历 |
| `session-model.js` | 用量折叠、目录解析、缓存失效 |
| `session-service.js` | 所有路由共用的删除、恢复、备份、导出服务 |
| `trash-store.js` | 软删除、带冲突检查的恢复、永久清理、保留期限 |
| `backup-store.js` | 流式 ZIP 备份与备份清单 |
| `export-formats.js` | Markdown、HTML、JSON 渲染与导出写入 |
| `storage-scan.js` | 精确测量、分批与缓存 |
| `cleanup.js` | 清理启发式，只给建议，从不删除 |
| `redact.js`、`redact-rules.js` | 共用的脱敏流程与规则表 |
| `zip-writer.js` | 带 CRC-32 的最小流式 STORE ZIP 写入器 |
| `fs-utils.js`、`plugin-paths.js` | 测量、移动、设置与插件目录 |
| `client.js` | Client 一侧：菜单项、两个删除对话框、导出对话框、会话管理 |
| `test/` | 路由测试、管理测试与单元测试 |

样式只用宿主主题变量（`--dsw-alias-*`），明暗主题都能读；界面通过 Client 的 locale 服务提供英文与简体中文。所有下拉框都是同一个 `SelectBox`（触发器 + 弹出列表），菜单、选项状态与焦点环共用一套 `--dsd-select-*` 变量。

## 已知限制

- 恢复遇到冲突时是拒绝，不是合并。解决冲突（挪走占用的目录，或删掉仍在的记录）按设计是手动步骤。
- DSH 通过 `sessionPersistence.locate` 定位不到目录的会话没有文件可移动，回收站只记录元数据，恢复时也只能把记录挂回去。
- 用量在首次读取时折叠整份日志。管理器先用本地缓存画出列表，再折叠，等待不再挡住行，但第一次折叠整个语料的成本与之前一样。
- ZIP 采用存储模式，不做压缩，备份大小与目录大小相当。这是零依赖、流式写入的代价。
- 自动清理默认关闭。开启后打开回收站会清掉过期条目；清理页始终先把它们列出来。
- 脱敏是尽力而为。引擎会校验手机号、身份证、银行卡与 IP 的形态，但形状不被任何规则认识的密钥仍可能留下；二次扫描会报告残留命中，而不是保证没有。
- 自动刷新每 30 秒请求一次 `/revision`。指纹基于大小与修改时间，无法识别同一秒内等长的重写。

## 开发

```sh
node --test test/host.test.mjs test/units.test.mjs test/manage.test.mjs
```

## 致谢

早期版本里由这些反馈推动：

- [@rowan-firm](https://github.com/rowan-firm)
- [@Wolf-Keys](https://github.com/Wolf-Keys)

## 许可

[MIT](LICENSE)

## 作者

- Bilibili：<https://space.bilibili.com/220996778>
