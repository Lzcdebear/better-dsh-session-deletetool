/**
 * better-dsh-session-deletetool — Client half.
 *
 * Adds one row, "删除会话", to a Session's "⋯" menu at order 500 (after the
 * shipped pin 100 / rename 200 / fork 300 / archive 400), plus the confirmation
 * dialog that row opens. Confirming POSTs to the Host half and waits: the row
 * leaves the sidebar when the Host's `api-session/removed` event arrives, the
 * same event the shipped Session controller emits for a disposed Session.
 *
 * Opening the dialog first asks the Host what the Session's state actually is,
 * because the page cannot see it: behind a row that is not the one on screen
 * there can still be a held-open Session, or a running turn, subagent,
 * background job or reminder. The dialog says so in words instead of refusing
 * blindly — being open never blocks the delete, and running work is stopped on
 * the user's confirmation.
 *
 * The package imports no Harness Client package: the menu row and the dialog
 * are local markup styled from theme tokens, matching the shipped rows' shape
 * (`role="menuitem"` button inside the list, errors in
 * `--dsw-alias-state-error-primary`) so the menu's own keyboard walk and focus
 * return keep working over the added row.
 */
window.__ModuleLoader__.load({
  id: 'better-dsh-session-deletetool',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useRef, useState, useSyncExternalStore } = React

    const NS = 'better-dsh-session-deletetool'
    const DELETE_PATH = '/better-dsh-session-deletetool/delete'
    const INSPECT_PATH = '/better-dsh-session-deletetool/inspect'
    const CATALOG_PATH = '/better-dsh-session-deletetool/catalog'
    const BATCH_PATH = '/better-dsh-session-deletetool/delete-batch'
    const OPEN_DIRECTORY_PATH = '/better-dsh-session-deletetool/open-directory'
    const OPEN_CACHE_PATH = '/better-dsh-session-deletetool/open-cache'
    const TRASH_PATH = '/better-dsh-session-deletetool/trash'
    const TRASH_RESTORE_PATH = '/better-dsh-session-deletetool/trash-restore'
    const TRASH_PURGE_PATH = '/better-dsh-session-deletetool/trash-purge'
    const TRASH_CLEAN_PATH = '/better-dsh-session-deletetool/trash-clean'
    const SETTINGS_PATH = '/better-dsh-session-deletetool/settings'
    const STORAGE_PATH = '/better-dsh-session-deletetool/storage'
    const STORAGE_SCAN_PATH = '/better-dsh-session-deletetool/storage-scan'
    const CLEANUP_PATH = '/better-dsh-session-deletetool/cleanup'
    const EXPORT_PATH = '/better-dsh-session-deletetool/export'
    const USAGE_BATCH_PATH = '/better-dsh-session-deletetool/usage-batch'
    const OPEN_PLUGIN_PATH = '/better-dsh-session-deletetool/open-plugin-dir'
    const SELECT_DIRECTORY_PATH = '/better-dsh-session-deletetool/select-directory'
    const BANNED_WORDS_PATH = '/better-dsh-session-deletetool/banned-words'
    const REVISION_PATH = '/better-dsh-session-deletetool/revision'
    const INDEX_PATH = '/better-dsh-session-deletetool/index'
    const INDEX_REFRESH_PATH = '/better-dsh-session-deletetool/index-refresh'


    const DICT = {
      zh: {
        'menu.delete': '删除会话',
        'icon.batch': '批量删除会话',
        'batch.title': '批量删除会话',
        'batch.desc': '按工作区分组列出每个会话的家族树：一行下面是它的子智能体与派生对话，可以逐层展开。勾选一行会连同它下面的一切一起删除；只勾某个子智能体，就只删它。删除不可撤销。',
        'batch.tip': '提示：单击选择整个会话族，双击仅选择当前会话。',
        'batch.orphanWarning': '删除主会话但保留子会话时，保留的子会话会失去父节点，之后在批量页显示在“已删除”占位父下。',
        'batch.loading': '正在读取会话列表…',
        'batch.failed': '读取失败',
        'batch.empty': '没有读到任何会话。',
        'batch.cancel': '取消',
        'batch.expandAll': '展开全部',
        'batch.collapseAll': '收起全部',
        'batch.partial': '已选 {m} / {n} 个会话',
        'batch.selectAll': '全选（{n} 个会话）',
        'batch.workspaceCount': '{n} 个会话',
        'batch.untitled': '未命名会话',
        'batch.ungrouped': '未归类',
        'batch.region': '会话列表',
        'batch.workspaces': '工作区列表',
        'batch.confirmNone': '请选择要删除的会话',
        'batch.confirm': '删除 {n} 个会话',
        'batch.confirmStop': '停止并删除 {n} 个会话',
        'batch.workspaceAll': '选中这个工作区的全部会话',
        'batch.deleting': '正在删除…',
        'batch.deletePartial': '{n} 个删除失败，其余已删除。',
        'batch.stoppingNote': '确认后会先停掉这些会话里未结束的工作，再删除。',
        'batch.unknown': '读不到整个会话列表，仍可直接删除。',
        'batch.totalSessions': '会话总数',
        'batch.summaryTitle': '会话用量',
        'batch.collapseSummary': '收起用量统计',
        'batch.expandSummary': '展开显示用量统计',
        'batch.search': '按名称搜索',
        'batch.sort': '排序方式',
        'batch.sortRecent': '按最后活跃时间',
        'batch.sortTokens': '按 Token 消耗',
        'batch.sortHit': '按缓存命中率',
        'batch.filterKind': '按类型筛选',
        'batch.filterAllKinds': '全部类型',
        'batch.kindRoot': '主会话',
        'batch.kindDerived': 'Fork 子会话',
        'batch.kindSubagent': '子智能体',
        'batch.kindArchived': '已归档',
        'batch.kindUnarchived': '未归档',
        'batch.archivedTag': '（已归档）',
        'batch.filterWorkspace': '按工作区筛选',
        'batch.filterAllWorkspaces': '全部工作区',
        'batch.selectPage': '全选本页（{n}）',
        'batch.prevPage': '上一页',
        'batch.nextPage': '下一页',
        'batch.pageInfo': '第 {page} / {pages} 页',
        'batch.openCache': '打开会话缓存目录',
        'batch.refresh': '刷新缓存',
        'batch.cleanCache': '同时清理投影缓存',
        'batch.deleteAll': '删除全部会话',
        'batch.deleteFailed': '删除失败',
        'batch.stale': '记录已不存在，无法删除',
        'batch.staleHint': '这个会话的日志已经不在磁盘上，删除会失败；要让它从列表消失，请从侧栏移除。',
        'batch.allFailed': '{n} 个会话删除失败（{codes}）',
        'batch.staleCount': '其中 {n} 个会话只剩列表记录，日志已不在磁盘上，无法删除。',
        'usage.toggle': '显示用量',
        'usage.off': '已关闭',
        'usage.offHint': '用量统计已关闭，不再读取会话日志。',
        'usage.cacheNote': '会话缓存：DSH 为每个会话保存的解析结果（在 DSH 数据目录的 storages/session_projcache 下），用来避免每次重放日志。删除会话时只清理该会话对应的缓存记录，不影响其他会话。',
        'batch.confirmAll': '确认删除全部 {n} 个？',
        'batch.rowOwn': '本会话自身',
        'batch.rowFamily': '会话家族',
        'dialog.title': '删除会话',
        'dialog.desc': '将永久删除“{title}”：会话日志、工程记录与投影缓存都会被移除，无法撤销。',
        'dialog.descTrash': '“{title}”会先移入回收站：日志、工程记录与投影缓存从当前列表移除，可在回收站恢复。',
        'dialog.permanentDone': '已永久删除。',
        'dialog.untitled': '未命名会话',
        'dialog.cancel': '取消',
        'dialog.checking': '检查中…',
        'dialog.deleting': '正在删除…',
        'dialog.failed': '删除失败',
        'dialog.running': '这个会话还有未结束的工作：',
        'dialog.runningHint': '确认后会先停掉这些工作，再删除这个会话。',
        'dialog.open': '它当前仍被 Harness 占用（可能开在某个窗口或标签里）。删除后它会立刻从列表消失。',
        'dialog.unknown': '读不到它的当前状态，仍可直接删除。',
        'dialog.descendants': '会连同它一起删除：{list}。',
        'dialog.descendants.subagents': '{n} 个子智能体会话',
        'dialog.descendants.derived': '{n} 个由它派生（fork）出来的对话',
        'dialog.listSeparator': '、',
        'dialog.group.subagents': '子智能体',
        'dialog.group.derived': '派生对话',
        'dialog.group.subagentsCount': '子智能体（{n}）',
        'dialog.group.derivedCount': '派生对话（{n}）',
        'dialog.header.subagents': '子智能体',
        'dialog.mainRow': '本对话：{title}',
        'dialog.selectAll': '删除全部（共 {n} 个）',
        'dialog.selectPartial': '已选 {m} / {n} 个',
        'dialog.selectAllFamily': '全选',
        'dialog.tip': '提示：单击仅选择当前会话；要选整个会话族，用上方的全选。',
        'dialog.orphanWarning': '未选中的子会话不会被删除，但会与主会话断开，之后在批量页显示在“已删除”占位父下。',
        'dialog.confirmNone': '请选择要删除的会话',
        'dialog.expandHint': '点分组标题可折叠',
        'dialog.truncated': '共 {n} 个，下面只列出前 {shown} 个。',
        'dialog.maxDeletable': '一次最多删除 {max} 个，请分批选择。',
        'dialog.itemRunning': '运行中',
        'dialog.itemActive': '有未结束的工作',
        'dialog.itemOpen': '已打开',
        'dialog.warnings': '下面这些线索没读到，家族可能不完整：',
        'dialog.untitledItem': '未命名',
        'dialog.confirmCount': '删除 {n} 个会话',
        'dialog.confirmStopCount': '停止并删除 {n} 个会话',
        'dialog.openMainDirectory': '打开主会话目录',
        'dialog.openDirectory': '打开目录',
        'dialog.folder': '打开这个节点对应的本地目录',
        'dialog.folderNone': '这个节点没有独立的本地目录',
        'dialog.lastActive': '最后活跃：{time}',
        'dialog.totalTokens': '总计消耗',
        'dialog.hitRate': '缓存命中率',
        'dialog.cacheHit': '缓存输入命中',
        'dialog.cacheMiss': '缓存输入未命中',
        'dialog.cacheOutput': '缓存输出',
        'dialog.lastActiveLabel': '最后活跃',
        'dialog.selfTotal': '本会话自身',
        'dialog.familyTotal': '主会话分支总量',
        'dialog.noUsage': '还没有模型请求记录',
        'dialog.incomplete': '统计不完整：{note}',
        'dialog.openFailed': '打开目录失败：{message}',
        'dialog.opened': '已在文件管理器中打开',
        'dialog.usageCard': '会话用量',
        'dialog.familyCard': '会话家族',
        'dialog.tokensUnit': 'Tokens',
        'dialog.siblingsNote': '该会话包含 {subagents} 个子会话和 {derived} 个派生会话。',
        'menu.export': '导出会话',
        'dialog.mode': '删除方式',
        'dialog.modeTrash': '移入回收站（可恢复）',
        'dialog.modeTrashHint': '会话会先移入插件回收站，默认保留 {days} 天，可在“会话管理”里恢复。',
        'dialog.modePermanent': '永久删除（不可恢复）',
        'dialog.modePermanentHint': '直接删除会话文件，无法恢复。',
        'dialog.backup': '删除前备份',
        'dialog.backupHint': '先导出 ZIP 备份；备份失败会中止删除。',
        'dialog.backupDone': '已备份：{path}',
        'dialog.trashDone': '已移入回收站，可在“会话管理”的回收站里恢复。',
        'batch.modeTrash': '移入回收站',
        'batch.modePermanent': '永久删除',
        'batch.backup': '删除前备份',
        'manage.icon': '会话管理',
        'manage.title': '会话管理',
        'manage.tabTrash': '回收站',
        'manage.tabStorage': '磁盘占用',
        'manage.tabCleanup': '智能清理',
        'manage.tabSettings': '设置',
        'manage.loading': '读取中…',
        'manage.refresh': '刷新',
        'manage.close': '关闭',
        'manage.failed': '操作失败',
        'manage.openPlugin': '打开插件目录',
        'trash.desc': '删除的会话先进入这里；恢复会把文件、工作区位置和父子关系放回去，到期后可清理。',
        'trash.empty': '回收站是空的。',
        'trash.deletedAt': '删除于 {time}',
        'trash.purgeAt': '计划清理 {time}',
        'trash.sessions': '{n} 个会话',
        'trash.retention': '保留 {n} 天',
        'trash.expired': '已过期',
        'trash.broken': '条目损坏：目录仍在，但清单读不到',
        'trash.restore': '恢复',
        'trash.restoreAll': '恢复全部',
        'trash.purge': '永久删除',
        'trash.purgeAll': '清空回收站',
        'trash.clean': '清理过期',
        'trash.confirmPurge': '永久删除后无法恢复，确认删除 {n} 个条目？',
        'trash.confirmPurgeAll': '确认清空回收站？这会永久删除全部 {n} 个条目。',
        'trash.restored': '已恢复 {n} 个条目。',
        'trash.purged': '已永久删除 {n} 个条目。',
        'trash.conflict': '有 {n} 个冲突项，没有恢复：{reason}',
        'trash.cleaned': '已清理 {n} 个过期条目。',
        'trash.open': '打开回收站目录',
        'storage.desc': '按真实文件大小统计，不用估算值。索引只读一次，大小按批扫描，随时可以取消。',
        'storage.scan': '扫描大小',
        'storage.scanning': '正在扫描 {done}/{total}',
        'storage.cancel': '取消扫描',
        'storage.session': '会话',
        'storage.family': '会话家族',
        'storage.workspace': '工作区',
        'storage.trash': '回收站',
        'storage.backups': '备份目录',
        'storage.exports': '导出目录',
        'storage.partial': '统计不完整（部分文件无法访问）',
        'storage.top': '占用最大的会话',
        'storage.refresh': '刷新索引',
        'storage.total': '合计',
        'storage.unscanned': '未扫描',
        'cleanup.desc': '这里只列出建议，不会自动删除；勾选后可移入回收站。',
        'cleanup.empty': '按当前规则没有找到建议清理的会话。',
        'cleanup.policy': '规则：超过 {days} 天未更新、大于 {size}、已归档、父会话不存在。',
        'cleanup.toTrash': '移入回收站',
        'cleanup.needsScan': '还有 {n} 个会话没有扫描大小，请先去“磁盘占用”扫描。',
        'settings.retention': '回收站保留天数',
        'settings.autoCleanup': '打开回收站时自动清理过期条目',
        'settings.backupDir': '备份目录',
        'settings.exportDir': '导出目录',
        'settings.redact': '导出默认脱敏',
        'settings.redactHint': '遮蔽本地路径、邮箱、API Key、令牌与密码。',
        'settings.save': '保存设置',
        'settings.saved': '已保存。',
        'settings.dirHint': '留空使用插件默认目录。',
        'export.title': '导出会话',
        'export.format': '导出格式',
        'export.md': 'Markdown',
        'export.html': 'HTML',
        'export.json': 'JSON',
        'export.zip': 'ZIP（含原始文件）',
        'export.redact': '导出前脱敏',
        'export.family': '含子智能体与派生会话',
        'export.run': '导出',
        'export.running': '正在导出…',
        'export.done': '已导出：{path}',
        'export.findings': '已遮蔽：{summary}',
        'export.failed': '导出失败',
        'export.directory': '目标目录',
        'export.choose': '选择目录',
        'export.setDefault': '设为默认路径',
        'export.defaultDir': '插件默认目录（未设置）',
        'export.redactHint': '脱敏为尽力而为，无法保证 100% 清除，分享前请自行复核。',
        'manage.tabBatch': '批量会话删除',
        'manage.tabUsage': '用量与占用',
        'manage.batchDesc': '批量删除入口：点下面的按钮打开会话家族列表，勾选、筛选后删除。',
        'manage.batchOpen': '打开批量删除列表',
        'manage.batchCount': '共 {n} 个会话',
        'usage.desc': '每个会话的 Token 用量与真实磁盘占用。打开时先用本地缓存，后台核对文件是否变化并自动刷新。',
        'usage.tokensTotal': 'Token 总量',
        'usage.summaryTitle': '用量与占用总览',
        'usage.diskTotal': '磁盘占用',
        'usage.diskMeasured': '已测 {m}/{n} 个会话',
        'usage.sortBytes': '按磁盘排序',
        'usage.off': '已关闭',
        'settings.autoTitle': '自动删除与保留',
        'settings.autoCleanupHint': '开启后，打开回收站时会清掉已过保留期的条目。',
        'settings.exportTitle': '导出默认设置',
        'settings.exportFormat': '默认格式',
        'settings.redactTitle': '脱敏',
        'settings.pathMode': '路径处理',
        'settings.pathModeAll': '整段替换',
        'settings.pathModeUser': '仅替换用户名段',
        'settings.redactNote': '脱敏为尽力而为，无法保证 100% 清除，分享前请自行复核。',
        'settings.bannedTitle': '自定义违禁词',
        'settings.bannedSave': '保存违禁词',
        'settings.bannedSaved': '违禁词已保存。',
        'settings.backupTitle': '备份目录',
        'settings.openExports': '打开导出目录',
        'cleanup.upcomingTitle': '即将自动清理（{n}）',
        'cleanup.upcomingDesc': '这些回收站条目已超过保留期，点“清理过期”会永久删除。',
        'batch.refreshing': '刷新中',
        'batch.indexNote': '索引 {time} · {sessions} 个会话 · {groups} 个目录',
        'batch.indexMissing': '还没有会话索引。使用批量删除前请先刷新。',
      },
      en: {
        'menu.delete': 'Delete conversation',
        'icon.batch': 'Delete conversations in bulk',
        'batch.title': 'Delete conversations in bulk',
        'batch.desc': 'Every conversation, grouped by Workspace. Under each row sit its subagents and its forked conversations, expandable level by level. Ticking a row takes everything below it; ticking a subagent alone deletes only that subagent. This cannot be undone.',
        'batch.tip': 'Tip: click to select the whole family; double-click to select only this conversation.',
        'batch.orphanWarning': 'Deleting a main conversation while keeping its children leaves them without a parent; they will appear under a “deleted” placeholder in the bulk view.',
        'batch.loading': 'Reading the conversation list…',
        'batch.failed': 'Could not read the list',
        'batch.empty': 'No conversation was found.',
        'batch.cancel': 'Cancel',
        'batch.expandAll': 'Expand all',
        'batch.collapseAll': 'Collapse all',
        'batch.partial': '{m} of {n} selected',
        'batch.selectAll': 'Select all ({n})',
        'batch.workspaceCount': '{n} conversation(s)',
        'batch.untitled': 'Untitled conversation',
        'batch.ungrouped': 'Ungrouped',
        'batch.region': 'Conversation list',
        'batch.workspaces': 'Workspaces',
        'batch.confirmNone': 'Select the conversations to delete',
        'batch.confirm': 'Delete {n} conversation(s)',
        'batch.confirmStop': 'Stop and delete {n} conversation(s)',
        'batch.workspaceAll': 'Select every conversation in this Workspace',
        'batch.deleting': 'Deleting…',
        'batch.deletePartial': '{n} failed; the rest were deleted.',
        'batch.stoppingNote': 'Confirming stops the unfinished work in these conversations first, then deletes them.',
        'batch.unknown': 'The whole conversation list could not be read; deleting is still possible.',
        'batch.totalSessions': 'Conversations',
        'batch.summaryTitle': 'Conversation usage',
        'batch.collapseSummary': 'Collapse usage',
        'batch.expandSummary': 'Show usage',
        'batch.search': 'Search by name',
        'batch.sort': 'Sort by',
        'batch.sortRecent': 'Last active',
        'batch.sortTokens': 'Token usage',
        'batch.sortHit': 'Cache hit rate',
        'batch.filterKind': 'Filter by kind',
        'batch.filterAllKinds': 'All kinds',
        'batch.kindRoot': 'Main conversation',
        'batch.kindDerived': 'Forked conversation',
        'batch.kindSubagent': 'Subagent',
        'batch.kindArchived': 'Archived',
        'batch.kindUnarchived': 'Not archived',
        'batch.archivedTag': '(Archived)',
        'batch.filterWorkspace': 'Filter by Workspace',
        'batch.filterAllWorkspaces': 'All Workspaces',
        'batch.selectPage': 'Select this page ({n})',
        'batch.prevPage': 'Previous',
        'batch.nextPage': 'Next',
        'batch.pageInfo': 'Page {page} of {pages}',
        'batch.openCache': 'Open cache folder',
        'batch.refresh': 'Refresh cache',
        'batch.cleanCache': 'Also clear projection cache',
        'batch.deleteAll': 'Delete every conversation',
        'batch.deleteFailed': 'Delete failed',
        'batch.stale': 'Record is gone; cannot delete',
        'batch.staleHint': 'This conversation has no log left on disk, so deleting it would fail; remove it from the sidebar instead.',
        'batch.allFailed': '{n} conversation(s) failed ({codes})',
        'batch.staleCount': '{n} of them have no log left on disk and cannot be deleted.',
        'usage.toggle': 'Show usage',
        'usage.off': 'Off',
        'usage.offHint': 'Usage is off; session logs are not read.',
        'usage.cacheNote': 'Session cache: the parsed result DSH keeps per conversation (under storages/session_projcache in the DSH data directory), so logs are not replayed every time. Deleting a conversation removes only its own cache record.',
        'batch.confirmAll': 'Confirm deleting all {n}?',
        'batch.rowOwn': 'This conversation',
        'batch.rowFamily': 'Whole family',
        'dialog.title': 'Delete conversation',
        'dialog.desc': '“{title}” will be deleted permanently: its session log, workspace account and projection cache are removed. This cannot be undone.',
        'dialog.descTrash': '“{title}” moves into the Recycle Bin: its log, workspace account and projection cache leave the live list, and it can be restored from the bin.',
        'dialog.permanentDone': 'Deleted permanently.',
        'dialog.untitled': 'Untitled conversation',
        'dialog.cancel': 'Cancel',
        'dialog.checking': 'Checking…',
        'dialog.deleting': 'Deleting…',
        'dialog.failed': 'Delete failed',
        'dialog.running': 'This conversation still has unfinished work:',
        'dialog.runningHint': 'Confirming stops that work first, then deletes the conversation.',
        'dialog.open': 'The Harness still holds it open (it may be showing in a window or tab). Deleting removes it from the list at once.',
        'dialog.unknown': 'Its current state could not be read; deleting is still possible.',
        'dialog.descendants': 'Deleted together with it: {list}.',
        'dialog.descendants.subagents': '{n} subagent conversation(s)',
        'dialog.descendants.derived': '{n} conversation(s) forked off it',
        'dialog.listSeparator': ', ',
        'dialog.group.subagents': 'Subagents',
        'dialog.group.derived': 'Forked conversations',
        'dialog.group.subagentsCount': 'Subagents ({n})',
        'dialog.group.derivedCount': 'Forked conversations ({n})',
        'dialog.header.subagents': 'Subagents',
        'dialog.mainRow': 'This conversation: {title}',
        'dialog.selectAll': 'Delete all ({n})',
        'dialog.selectPartial': '{m} of {n} selected',
        'dialog.selectAllFamily': 'Select all',
        'dialog.tip': 'Tip: a click selects only this conversation; use Select all above for the whole family.',
        'dialog.orphanWarning': 'Unselected children stay, but they lose their parent and later appear under a “deleted” placeholder in the bulk view.',
        'dialog.confirmNone': 'Select the conversations to delete',
        'dialog.expandHint': 'Click a group title to collapse it',
        'dialog.truncated': 'There are {n}; only the first {shown} are listed.',
        'dialog.maxDeletable': 'At most {max} can be deleted at once — select in batches.',
        'dialog.itemRunning': 'running',
        'dialog.itemActive': 'has unfinished work',
        'dialog.itemOpen': 'open',
        'dialog.warnings': 'These leads could not be read, so the family may be incomplete:',
        'dialog.untitledItem': 'Untitled',
        'dialog.confirmCount': 'Delete {n} conversations',
        'dialog.confirmStopCount': 'Stop and delete {n} conversations',
        'dialog.openMainDirectory': 'Open conversation folder',
        'dialog.openDirectory': 'Open folder',
        'dialog.folder': 'Open this node’s folder',
        'dialog.folderNone': 'This node has no folder of its own',
        'dialog.lastActive': 'Last active: {time}',
        'dialog.totalTokens': 'Total tokens',
        'dialog.hitRate': 'Cache hit rate',
        'dialog.cacheHit': 'Cache-hit input',
        'dialog.cacheMiss': 'Cache-miss input',
        'dialog.cacheOutput': 'Output',
        'dialog.lastActiveLabel': 'Last active',
        'dialog.selfTotal': 'This conversation',
        'dialog.familyTotal': 'Whole branch',
        'dialog.noUsage': 'No model request recorded yet',
        'dialog.incomplete': 'Count incomplete: {note}',
        'dialog.openFailed': 'Could not open the folder: {message}',
        'dialog.opened': 'Opened in the file manager',
        'dialog.usageCard': 'Usage',
        'dialog.familyCard': 'Conversation family',
        'dialog.tokensUnit': 'tokens',
        'dialog.siblingsNote': 'This conversation contains {subagents} subagent and {derived} forked conversation(s).',
        'menu.export': 'Export conversation',
        'dialog.mode': 'Delete mode',
        'dialog.modeTrash': 'Move to Recycle Bin (recoverable)',
        'dialog.modeTrashHint': 'The conversation moves into the plugin’s Recycle Bin, kept {days} days by default, and can be restored from Session Manager.',
        'dialog.modePermanent': 'Delete permanently (unrecoverable)',
        'dialog.modePermanentHint': 'Removes the session files outright; there is no restore.',
        'dialog.backup': 'Back up before deleting',
        'dialog.backupHint': 'Writes a ZIP first; a failed backup aborts the delete.',
        'dialog.backupDone': 'Backed up: {path}',
        'dialog.trashDone': 'Moved to the Recycle Bin; restore it from Session Manager.',
        'batch.modeTrash': 'Move to Recycle Bin',
        'batch.modePermanent': 'Delete permanently',
        'batch.backup': 'Back up before deleting',
        'manage.icon': 'Session Manager',
        'manage.title': 'Session Manager',
        'manage.tabTrash': 'Recycle Bin',
        'manage.tabStorage': 'Disk usage',
        'manage.tabCleanup': 'Smart cleanup',
        'manage.tabSettings': 'Settings',
        'manage.loading': 'Loading…',
        'manage.refresh': 'Refresh',
        'manage.close': 'Close',
        'manage.failed': 'Action failed',
        'manage.openPlugin': 'Open plugin folder',
        'trash.desc': 'Deleted conversations land here first. Restoring puts back the files, the Workspace slot and the parent relation; entries are purged after their retention.',
        'trash.empty': 'The Recycle Bin is empty.',
        'trash.deletedAt': 'Deleted {time}',
        'trash.purgeAt': 'Purge scheduled {time}',
        'trash.sessions': '{n} conversation(s)',
        'trash.retention': 'Kept {n} days',
        'trash.expired': 'Expired',
        'trash.broken': 'Broken entry: the folder is there but its manifest cannot be read',
        'trash.restore': 'Restore',
        'trash.restoreAll': 'Restore all',
        'trash.purge': 'Delete permanently',
        'trash.purgeAll': 'Empty the Recycle Bin',
        'trash.clean': 'Purge expired',
        'trash.confirmPurge': 'Deleting permanently cannot be undone. Purge {n} entries?',
        'trash.confirmPurgeAll': 'Empty the Recycle Bin? This permanently deletes all {n} entries.',
        'trash.restored': 'Restored {n} entries.',
        'trash.purged': 'Permanently deleted {n} entries.',
        'trash.conflict': '{n} entries conflict and were not restored: {reason}',
        'trash.cleaned': 'Purged {n} expired entries.',
        'trash.open': 'Open Recycle Bin folder',
        'storage.desc': 'Exact file sizes, never an estimate. The index is read once; sizes are scanned in batches and the scan can be cancelled.',
        'storage.scan': 'Scan sizes',
        'storage.scanning': 'Scanning {done}/{total}',
        'storage.cancel': 'Cancel scan',
        'storage.session': 'Conversation',
        'storage.family': 'Family',
        'storage.workspace': 'Workspace',
        'storage.trash': 'Recycle Bin',
        'storage.backups': 'Backup folder',
        'storage.exports': 'Export folder',
        'storage.partial': 'Incomplete (some files could not be read)',
        'storage.top': 'Largest conversations',
        'storage.refresh': 'Refresh index',
        'storage.total': 'Total',
        'storage.unscanned': 'Not scanned',
        'cleanup.desc': 'Suggestions only — nothing is deleted automatically. Tick rows to move them to the Recycle Bin.',
        'cleanup.empty': 'No conversation matches the current rules.',
        'cleanup.policy': 'Rules: not updated for {days} days, larger than {size}, archived, or whose parent is gone.',
        'cleanup.toTrash': 'Move to Recycle Bin',
        'cleanup.needsScan': '{n} conversations have no measured size yet; scan them in Disk usage first.',
        'settings.retention': 'Recycle Bin retention (days)',
        'settings.autoCleanup': 'Purge expired entries when the bin opens',
        'settings.backupDir': 'Backup folder',
        'settings.exportDir': 'Export folder',
        'settings.redact': 'Redact exports by default',
        'settings.redactHint': 'Masks local paths, emails, API keys, tokens and passwords.',
        'settings.save': 'Save settings',
        'settings.saved': 'Saved.',
        'settings.dirHint': 'Leave empty for the plugin default.',
        'export.title': 'Export conversation',
        'export.format': 'Format',
        'export.md': 'Markdown',
        'export.html': 'HTML',
        'export.json': 'JSON',
        'export.zip': 'ZIP (with original files)',
        'export.redact': 'Redact before exporting',
        'export.family': 'Include subagents and forked conversations',
        'export.run': 'Export',
        'export.running': 'Exporting…',
        'export.done': 'Exported: {path}',
        'export.findings': 'Masked: {summary}',
        'export.failed': 'Export failed',
        'export.directory': 'Destination',
        'export.choose': 'Choose folder',
        'export.setDefault': 'Set as default path',
        'export.defaultDir': 'Plugin default (not set)',
        'export.redactHint': 'Redaction is best-effort: it cannot guarantee 100% removal. Review before sharing.',
        'manage.tabBatch': 'Bulk delete',
        'manage.tabUsage': 'Usage & size',
        'manage.batchDesc': 'The bulk entry: press the button below to open the family list, then tick, filter and delete.',
        'manage.batchOpen': 'Open the bulk list',
        'manage.batchCount': '{n} conversations',
        'usage.desc': 'Token usage and exact disk size per conversation. The panes draw from a local cache first, then check for changed files in the background.',
        'usage.tokensTotal': 'Total tokens',
        'usage.summaryTitle': 'Usage and footprint',
        'usage.diskTotal': 'Disk usage',
        'usage.diskMeasured': '{m}/{n} conversations measured',
        'usage.sortBytes': 'Sort by disk',
        'usage.off': 'Off',
        'settings.autoTitle': 'Auto-delete and retention',
        'settings.autoCleanupHint': 'When on, opening the Recycle Bin purges entries past their retention.',
        'settings.exportTitle': 'Export defaults',
        'settings.exportFormat': 'Default format',
        'settings.redactTitle': 'Redaction',
        'settings.pathMode': 'Path handling',
        'settings.pathModeAll': 'Replace the whole path',
        'settings.pathModeUser': 'Replace only the account name',
        'settings.redactNote': 'Redaction is best-effort: it cannot guarantee 100% removal. Review before sharing.',
        'settings.bannedTitle': 'Banned words',
        'settings.bannedSave': 'Save banned words',
        'settings.bannedSaved': 'Banned words saved.',
        'settings.backupTitle': 'Backup folder',
        'settings.openExports': 'Open export folder',
        'cleanup.upcomingTitle': 'About to be purged ({n})',
        'cleanup.upcomingDesc': 'These Recycle Bin entries are past their retention; “Purge expired” deletes them for good.',
        'batch.refreshing': 'Refreshing',
        'batch.indexNote': 'Index {time} · {sessions} conversations · {groups} folders',
        'batch.indexMissing': 'No session index yet. Refresh before bulk-deleting.',
      },
    }

    /** Fill one `{name}` placeholder set in a dictionary string. */
    function interpolate(text, params) {
      if (params === undefined) return text
      return text.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match))
    }

    /**
     * Translate through the registered locale when there is one. The fallback
     * is English, the package's primary copy: if the locale service never
     * arrives, a reader who does not read Chinese must not get Chinese.
     */
    let translate = null
    function t(key, params) {
      if (translate !== null) {
        try {
          const value = translate(key, params)
          if (typeof value === 'string' && value !== '') return value
        } catch {
          // A missing key falls through to the local table below.
        }
      }
      const fallback = DICT.en[key] ?? DICT.zh[key]
      return typeof fallback === 'string' ? interpolate(fallback, params) : key
    }

    // ---- the pending confirmation, shared by the row and the dialog ----------
    let pending = null
    const listeners = new Set()
    function subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    }
    function getPending() {
      return pending
    }
    function openConfirm(request) {
      pending = request
      for (const listener of [...listeners]) listener()
    }
    function settle() {
      pending = null
      for (const listener of [...listeners]) listener()
    }

    // ---- the pending export request, shared by the menu row and its dialog ----
    let exportPending = null
    const exportListeners = new Set()
    function subscribeExport(listener) {
      exportListeners.add(listener)
      return () => exportListeners.delete(listener)
    }
    function getExportPending() {
      return exportPending
    }
    function openExport(request) {
      exportPending = request
      for (const listener of [...exportListeners]) listener()
    }
    function settleExport() {
      exportPending = null
      for (const listener of [...exportListeners]) listener()
    }

    // ---- the Session Manager's open state ------------------------------------
    let manageOpen = false
    const manageListeners = new Set()
    function subscribeManage(listener) {
      manageListeners.add(listener)
      return () => manageListeners.delete(listener)
    }
    function getManageOpen() {
      return manageOpen
    }
    function setManageOpen(next) {
      if (manageOpen === next) return
      manageOpen = next
      for (const listener of [...manageListeners]) listener()
    }

    // ---- the bulk view, opened from the icon beside the workspace search ----
    let bulkOpen = false
    const bulkListeners = new Set()
    function subscribeBulk(listener) {
      bulkListeners.add(listener)
      return () => bulkListeners.delete(listener)
    }
    function getBulkOpen() {
      return bulkOpen
    }
    function setBulkOpen(next) {
      if (bulkOpen === next) return
      bulkOpen = next
      for (const listener of [...bulkListeners]) listener()
    }

    // ---- whether usage is read at all ----------------------------------
    // Off means the Host never folds a log: the requests carry `usage=0`, and
    // the answers come back with `usage: { disabled: true }`.
    const USAGE_KEY = 'better-dsh-session-deletetool:usage'
    function readUsageEnabled() {
      try {
        return window.localStorage.getItem(USAGE_KEY) !== '0'
      } catch {
        return true
      }
    }
    let usageEnabled = readUsageEnabled()
    const usageListeners = new Set()
    function subscribeUsage(listener) {
      usageListeners.add(listener)
      return () => usageListeners.delete(listener)
    }
    function getUsageEnabled() {
      return usageEnabled
    }
    function setUsageEnabled(next) {
      if (usageEnabled === next) return
      usageEnabled = next
      try {
        window.localStorage.setItem(USAGE_KEY, next ? '1' : '0')
      } catch {
        // A storage-less shell still honours the switch for this page.
      }
      for (const listener of [...usageListeners]) listener()
    }

    // ---- whether the bulk usage card is folded ---------------------------
    // Kept next to the usage switch: both are page-level preferences, and a
    // storage-less shell simply falls back to the expanded card.
    const SUMMARY_KEY = 'better-dsh-session-deletetool:summary-collapsed'
    function readSummaryCollapsed() {
      try {
        return window.localStorage.getItem(SUMMARY_KEY) === '1'
      } catch {
        return false
      }
    }
    function writeSummaryCollapsed(next) {
      try {
        window.localStorage.setItem(SUMMARY_KEY, next ? '1' : '0')
      } catch {
        // The dialog still folds for this page when storage is unavailable.
      }
    }

    /** One failed Host answer, carrying its stable code and details. */
    function failureOf(payload, response) {
      const failed = Array.isArray(payload?.failed) ? payload.failed : []
      const reasons = failed
        .map((entry) => (typeof entry?.message === 'string' ? entry.message : ''))
        .filter((message) => message !== '')
      // A batch always answers 200 and carries its reason in failed[], never at
      // the top level; without this the refusal surfaced as a bare status code.
      const summary = reasons.length > 0
        ? reasons.join('；')
        : failed.length > 0
          ? t('batch.allFailed', { n: failed.length, codes: failed.map((entry) => entry?.code ?? 'unknown').join('、') })
          : `HTTP ${response.status}`
      const error = new Error(payload?.message ?? summary)
      error.code = payload?.code ?? failed[0]?.code
      error.activity = Array.isArray(payload?.activity) ? payload.activity : null
      error.failed = failed
      error.removed = Array.isArray(payload?.removed) ? payload.removed : null
      return error
    }

    /** The usage switch both dialogs share. */
    function UsageSwitch(props) {
      const on = useSyncExternalStore(subscribeUsage, getUsageEnabled)
      return h('label', { className: `dsd-usageSwitch${props.compact === true ? ' dsd-usageSwitchSm' : ''}` }, [
        h('input', {
          type: 'checkbox',
          className: 'dsd-check',
          checked: on,
          onChange: () => setUsageEnabled(!on),
        }),
        h('span', { children: t('usage.toggle') }),
      ])
    }

    /** Ask the Host what this Session's state is before committing to anything. */
    async function inspectSession(sessionId, usage = true) {
      const suffix = usage === false ? '&usage=0' : ''
      const response = await fetch(`${INSPECT_PATH}?sessionId=${encodeURIComponent(sessionId)}${suffix}`, { cache: 'no-store' })
      const payload = await response.json().catch(() => null)
      if (!response.ok || payload?.ok !== true) throw failureOf(payload, response)
      return payload
    }

    /**
     * Ask the Host to open one Session's local directory in the file manager.
     *
     * The body names a Session, never a path: the Host resolves and validates the
     * directory itself, so the Client cannot be tricked into launching a shell on
     * an arbitrary folder.
     * @param sessionId - the Session whose folder should open.
     * @returns {Promise<object>} the Host's answer, carrying the opened path.
     */
    async function openSessionDirectory(sessionId) {
      const response = await fetch(OPEN_DIRECTORY_PATH, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sessionId }),
      })
      const payload = await response.json().catch(() => null)
      if (!response.ok || payload?.ok !== true) throw failureOf(payload, response)
      return payload
    }

    /**
     * Ask the Host half to delete one Session.
     * @param sessionId - the Session the user acted on.
     * @param stop - whether running work may be stopped first.
     * @param descendants - the descendant ids the user ticked; always sent, so
     *   the Host deletes exactly what the dialog showed.
     * @param mode - `trash` (the default) or `permanent`.
     * @param backup - whether the Host must write a ZIP before deleting.
     */
    async function deleteSession(sessionId, stop, descendants, mode, backup) {
      const response = await fetch(DELETE_PATH, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          sessionId,
          stop: stop === true,
          descendants,
          mode: mode === 'permanent' ? 'permanent' : 'trash',
          backup: backup === true,
        }),
      })
      const payload = await response.json().catch(() => null)
      if (!response.ok || payload?.ok !== true) throw failureOf(payload, response)
      return payload
    }

    /** Ask the Host to open DSH's projection-cache folder. */
    async function openCacheDirectory() {
      const response = await fetch(OPEN_CACHE_PATH, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({}),
      })
      const payload = await response.json().catch(() => null)
      if (!response.ok || payload?.ok !== true) throw failureOf(payload, response)
      return payload
    }


    /** Read the whole corpus, grouped by Workspace, for the bulk dialog. */
    async function fetchCatalog(usage = true) {
      const suffix = usage === false ? '?usage=0' : ''
      const response = await fetch(`${CATALOG_PATH}${suffix}`, { cache: 'no-store' })
      const payload = await response.json().catch(() => null)
      if (!response.ok || payload?.ok !== true) throw failureOf(payload, response)
      return payload
    }

    /**
     * Ask the Host half to delete one root and the descendants it was left with.
     * @param roots - the ticked roots, each with its own descendant selection.
     * @param stop - whether running work may be stopped first.
     * @param cleanCache - whether the projection cache goes with each Session.
     * @param mode - `trash` (the default) or `permanent`.
     * @param backup - whether one batch ZIP is written before the first delete.
     */
    async function deleteBatch(roots, stop, cleanCache, mode, backup) {
      const response = await fetch(BATCH_PATH, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          roots,
          stop: stop === true,
          cleanCache: cleanCache !== false,
          mode: mode === 'permanent' ? 'permanent' : 'trash',
          backup: backup === true,
        }),
      })
      const payload = await response.json().catch(() => null)
      if (!response.ok || payload?.ok !== true) throw failureOf(payload, response)
      return payload
    }

    /**
     * One JSON POST to one of the management routes.
     *
     * Every route answers with `ok` at the top level; a refusal carries a
     * readable message and a stable code, which `failureOf` already knows how to
     * turn into an Error the dialogs can print.
     * @param path - the route.
     * @param body - the JSON body.
     * @returns {Promise<object>} the Host's answer.
     */
    async function postJson(path, body) {
      const response = await fetch(path, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body ?? {}),
      })
      const payload = await response.json().catch(() => null)
      if (!response.ok || payload?.ok !== true) throw failureOf(payload, response)
      return payload
    }

    /** One JSON GET, for the routes that take no body. */
    async function getJson(path) {
      const response = await fetch(path, { cache: 'no-store' })
      const payload = await response.json().catch(() => null)
      if (!response.ok || payload?.ok !== true) throw failureOf(payload, response)
      return payload
    }

    /** The Recycle Bin listing. */
    async function fetchTrash() {
      return getJson(`${TRASH_PATH}?cleanup=1`)
    }

    /** Restore entries; the Host answers with conflicts instead of overwriting. */
    async function restoreTrashEntries(trashIds, force) {
      return postJson(TRASH_RESTORE_PATH, { trashIds, force: force === true })
    }

    /** Delete entries for good; the Host requires `confirm`. */
    async function purgeTrashEntries(trashIds) {
      return postJson(TRASH_PURGE_PATH, { trashIds, confirm: true })
    }

    /** Purge every entry past its retention. */
    async function cleanTrash() {
      return postJson(TRASH_CLEAN_PATH, {})
    }

    /** The storage index plus the plugin's own store sizes. */
    async function fetchStorage() {
      return getJson(STORAGE_PATH)
    }

    /** Measure one batch of Sessions. */
    async function scanStorage(ids, fresh) {
      return postJson(STORAGE_SCAN_PATH, { ids, fresh: fresh === true })
    }

    /** Cleanup suggestions over the Sessions that were measured. */
    async function fetchCleanup(ids, policy) {
      return postJson(CLEANUP_PATH, { ids, policy })
    }

    /** Export one or more Sessions. */
    async function exportSessions(targets, format, redact, includeFiles, directory) {
      return postJson(EXPORT_PATH, {
        targets,
        format,
        redact: redact !== false,
        includeFiles: includeFiles === true,
        ...(typeof directory === 'string' && directory !== '' ? { directory } : {}),
      })
    }

    /** Read the plugin settings. */
    async function fetchSettings() {
      return getJson(SETTINGS_PATH)
    }

    /** Write the plugin settings. */
    async function saveSettings(settings) {
      return postJson(SETTINGS_PATH, { settings })
    }

    /** Open one of the plugin's own directories. */
    async function openPluginDirectory(which) {
      return postJson(OPEN_PLUGIN_PATH, { which })
    }

    /** Fold usage for one batch of Sessions. */
    async function fetchUsageBatch(ids) {
      return postJson(USAGE_BATCH_PATH, { ids })
    }

    /** Ask the Harness to open its own native directory chooser. */
    async function selectDirectory() {
      return postJson(SELECT_DIRECTORY_PATH, {})
    }

    /** A cheap corpus fingerprint, for the automatic refresh. */
    async function fetchRevision() {
      return getJson(REVISION_PATH)
    }

    /** Read or write the banned-word file. */
    async function fetchBannedWords() {
      return getJson(BANNED_WORDS_PATH)
    }

    async function saveBannedWords(raw) {
      return postJson(BANNED_WORDS_PATH, { raw })
    }

    /** The activity families reported for one Session, or an empty list. */
    function activityOf(entity) {
      return Array.isArray(entity?.activity) ? entity.activity : []
    }

    /** The tail of an id, so two same-titled Sessions stay distinguishable. */
    function shortId(id) {
      return typeof id === 'string' && id.length > 6 ? `…${id.slice(-6)}` : id
    }

    /**
     * Fold the per-Session activity a refusal reported back into the state the
     * dialog is showing, so the rows that are busy say so on the next render.
     */
    function mergeActivity(info, activeSessions) {
      if (info === null || info === undefined) return info
      const byId = new Map()
      for (const entry of activeSessions) {
        if (typeof entry?.sessionId !== 'string') continue
        byId.set(entry.sessionId, Array.isArray(entry.activity) ? entry.activity : [])
      }
      const descendants = info.descendants === undefined
        ? undefined
        : {
          ...info.descendants,
          items: Array.isArray(info.descendants.items)
            ? info.descendants.items.map((item) => (byId.has(item.id) ? { ...item, activity: byId.get(item.id) } : item))
            : info.descendants.items,
        }
      return {
        ...info,
        activity: byId.get(info.sessionId) ?? activityOf(info),
        ...(descendants === undefined ? {} : { descendants }),
      }
    }

    // ---- the menu row -------------------------------------------------------
    /** One "⋯" menu row (order 500): ask to delete this Session. */
    function DeleteSessionMenuItem(props) {
      const { sessionId, displayTitle, useMenuOpenState } = props
      const menuOpenState = typeof useMenuOpenState === 'function' ? useMenuOpenState : null
      const setMenuOpen = menuOpenState === null ? null : menuOpenState()[1]
      const onSelect = useCallback(() => {
        if (setMenuOpen !== null) setMenuOpen(false)
        openConfirm({ sessionId, title: displayTitle })
      }, [sessionId, displayTitle, setMenuOpen])
      return h('button', {
        type: 'button',
        role: 'menuitem',
        className: 'dsd-item dsd-danger',
        onClick: onSelect,
        children: [
          h('span', { className: 'dsd-itemIcon', key: 'icon', children: trashIcon() }),
          h('span', { className: 'dsd-itemLabel', key: 'label', children: t('menu.delete') }),
        ],
      })
    }

    /** One "⋯" menu row (order 490): export this Session. It sits above the delete row. */
    function ExportSessionMenuItem(props) {
      const { sessionId, displayTitle, useMenuOpenState } = props
      const menuOpenState = typeof useMenuOpenState === 'function' ? useMenuOpenState : null
      const setMenuOpen = menuOpenState === null ? null : menuOpenState()[1]
      const onSelect = useCallback(() => {
        if (setMenuOpen !== null) setMenuOpen(false)
        openExport({ sessionId, title: displayTitle })
      }, [sessionId, displayTitle, setMenuOpen])
      return h('button', {
        type: 'button',
        role: 'menuitem',
        className: 'dsd-item dsd-itemNeutral',
        onClick: onSelect,
        children: [
          h('span', { className: 'dsd-itemIcon', key: 'icon', children: exportIcon() }),
          h('span', { className: 'dsd-itemLabel', key: 'label', children: t('menu.export') }),
        ],
      })
    }

    /** One 17px download glyph, drawn in the menu icon set's convention. */
    function exportIcon() {
      return h(
        'svg',
        { viewBox: '0 0 16 16', width: 17, height: 17, fill: 'none', shapeRendering: 'geometricPrecision', 'aria-hidden': true },
        h('path', {
          d: 'M8 2.75v7.1M5.1 7.1l2.9 2.9 2.9-2.9M3 13.2h10',
          stroke: 'currentColor',
          strokeWidth: 1.2,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }),
      )
    }

    /** One 17px trash glyph with a centre bar, drawn in the menu icon's colour. */
    function trashIcon() {
      return h(
        'svg',
        {
          viewBox: '0 0 16 16',
          width: 17,
          height: 17,
          fill: 'none',
          shapeRendering: 'geometricPrecision',
          'aria-hidden': true,
        },
        h('path', {
          // The can keeps a shallow taper (`l0.25 8.1` per wall) so the lower
          // half stays wide at this size, and one centre bar gives the small
          // glyph something to read as a bin rather than an empty box.
          d: 'M3 4.5h10M6.5 4.5V3.25A.75.75 0 0 1 7.25 2.5h1.5a.75.75 0 0 1 .75.75V4.5M4.5 4.5l0.25 8.1a0.85 0.85 0 0 0 0.85 0.8h4.8a0.85 0.85 0 0 0 0.85-0.8L11.5 4.5M8 7.75v3.9',
          stroke: 'currentColor',
          strokeWidth: 1.2,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }),
      )
    }

    /**
     * The bulk-delete drawing: five stroked paths on a 32-unit box.
     *
     * The walls are stroked, not filled. The earlier drawing outlined every
     * wall as a closed filled shape, so each wall rendered as a hairline band
     * with two anti-aliased edges and went soft — and looked washed out — on
     * fractional-DPI (4K-scaled) screens; one stroked contour per wall keeps
     * the glyph crisp. The stroke width, caps and joins come from the svg
     * element, and `strokeWidth: 2` on the 32-unit box is the shipped icon
     * set's 1px at 16px, and just over that at the 18px this control draws.
     *
     * The can keeps its taper shallow on purpose (`l0.4 15.7` per wall): a
     * steeper one leaves the lower half too narrow to read beside the host's
     * own straight-sided icons.
     */
    const BULK_ICON_SHAPES = [
      'M6 9.5h20',
      'M13 9.5V7.6A1.6 1.6 0 0 1 14.6 6h2.8A1.6 1.6 0 0 1 19 7.6v1.9',
      'M9.25 9.5l0.4 15.7a1.8 1.8 0 0 0 1.8 1.75h9.1a1.8 1.8 0 0 0 1.8-1.75L22.75 9.5',
      'M14 14.5v7.5',
      'M18 14.5v7.5',
    ]

    /**
     * The rendered box of the bulk glyph, in CSS pixels. One step above the
     * shipped 16px icon set: the trash drawing reads small beside the host's
     * own icons, and the extra pixels also give the 1px stroke more to sit on.
     */
    const BULK_ICON_SIZE = 18

    /**
     * The bulk-delete glyph, drawn in the icon set's own outline convention.
     * @param {number} size - the rendered box, in CSS pixels.
     * @returns {object} the SVG element.
     */
    function bulkIcon(size) {
      return h(
        'svg',
        {
          viewBox: '0 0 32 32',
          width: size,
          height: size,
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 2,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          shapeRendering: 'geometricPrecision',
          xmlns: 'http://www.w3.org/2000/svg',
          'aria-hidden': 'true',
          focusable: 'false',
          style: { display: 'block' },
        },
        BULK_ICON_SHAPES.map((d, index) => h('path', { key: index, d })),
      )
    }

    /**
     * The same glyph as markup, for the plain DOM button the anchor mounts.
     *
     * The button lives outside React, so the drawing is serialised here instead
     * of rendered: one source of truth for the geometry (`BULK_ICON_SHAPES`), two
     * ways of emitting it. Nothing but this module's own constants reaches the
     * string.
     * @param {number} size - the rendered box, in CSS pixels.
     * @returns {string} the SVG markup.
     */
    function bulkIconMarkup(size) {
      const paths = BULK_ICON_SHAPES.map((d) => `<path d="${d}"/>`).join('')
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="${size}" height="${size}"`
        + ' fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"'
        + ' shape-rendering="geometricPrecision"'
        + ` aria-hidden="true" focusable="false" style="display:block">${paths}</svg>`
    }

    /**
     * The bulk-delete entry point, placed to the left of the workspace search icon.
     *
     * The browsing region is a `single` slot, so a second registrant would shadow
     * the shipped WorkspaceBrowser rather than sit beside it. This entry therefore
     * registers in the sidebar footer, renders only a hidden placeholder, and
     * mounts one element just ahead of the region's own search slot — a sibling
     * of the slot, never a child of it, so a themed build that visually hides
     * the slot (dsh-claude-style collapses it in its non-icon search styles)
     * hides the slot alone and leaves this control standing. The insertion is
     * additive and reversible: a mutation observer re-creates the element when
     * React re-renders the header, and the element and the observer both go away
     * with this registration.
     */
    function BulkDeleteAnchor() {
      useEffect(() => {
        const node = document.createElement('button')
        node.type = 'button'
        node.className = 'dsd-anchor'
        node.setAttribute('data-dsh-plugin', 'better-dsh-session-deletetool')
        node.setAttribute('data-dsd-action', 'batch')
        node.title = t('icon.batch')
        node.setAttribute('aria-label', t('icon.batch'))
        // The button is a plain DOM node, so the glyph goes in as markup; it is
        // written from the same path set the React side draws, and carries no
        // user text, so this is not a sink for anything but our own constant.
        node.innerHTML = bulkIconMarkup(BULK_ICON_SIZE)
        const onClick = (event) => {
          event.preventDefault()
          event.stopPropagation()
          // 0.8.1: one entry. The trash control opens the Session Manager, whose
          // first tab is the bulk delete it used to open directly.
          setManageOpen(true)
        }
        node.addEventListener('click', onClick)

        /**
         * Put the button immediately ahead of the search slot, as its previous
         * sibling in the header row — not inside the slot, which a themed build
         * may hide wholesale. The class names are the shipped build's CSS-module
         * output and the `aria-label` is its localized search label, so each
         * lookup carries a second signal; with neither present the button stays
         * unmounted instead of landing somewhere arbitrary.
         */
        const mount = () => {
          const slot = document.querySelector('[class*="_searchSlot"]')
          if (slot !== null && slot.parentElement !== null) {
            if (node.parentElement !== slot.parentElement || node.nextElementSibling !== slot) {
              slot.parentElement.insertBefore(node, slot)
            }
            return true
          }
          if (!node.isConnected) {
            const search = document.querySelector('[class*="_searchButton"]')
            if (search !== null && search.parentElement !== null) {
              search.parentElement.insertBefore(node, search)
              return true
            }
          }
          return false
        }

        // The region is mounted by its own entry, which may come after this one.
        const observer = new MutationObserver(() => {
          if (!node.isConnected) mount()
        })
        observer.observe(document.body, { childList: true, subtree: true })
        mount()

        return () => {
          observer.disconnect()
          node.removeEventListener('click', onClick)
          node.remove()
        }
      }, [])

      // Nothing is rendered in the footer itself: the control lives in the search
      // slot, and an empty list entry leaves the shipped footer row untouched.
      return null
    }

    // ---- the confirmation dialog -------------------------------------------
    const IDLE = {
      phase: 'idle',
      info: null,
      error: null,
      stop: false,
      busy: false,
      /** `trash` (the default) or `permanent`. */
      mode: 'trash',
      /** Whether the Host must write a ZIP before deleting. */
      backup: false,
      /** The Host's answer once the delete finished, shown until the dialog closes. */
      done: null,
      /** The configured Recycle Bin retention, for the mode hint. */
      retentionDays: 30,
    }

    /** The `shell.overlay` seat: one confirmation while a delete is pending. */
    function DeleteSessionDialog() {
      const request = useSyncExternalStore(subscribe, getPending)
      const [state, setState] = useState(IDLE)
      const [selected, setSelected] = useState(null)
      const [collapsed, setCollapsed] = useState({})
      const dialog = useRef(null)
      /** The Session whose folder is opening right now, and the last failure. */
      const [openingFolder, setOpeningFolder] = useState(null)
      const [folderError, setFolderError] = useState(null)
      /** The shared switch: when off, the Host is asked not to read any log. */
      const usageOn = useSyncExternalStore(subscribeUsage, getUsageEnabled)

      const close = useCallback(() => {
        setState((previous) => {
          if (previous.busy) return previous
          settle()
          return IDLE
        })
        setSelected(null)
      }, [])

      /**
       * Open one row's folder through the Host. The Host owns the path, so this
       * only says which Session; a refusal (no directory, backend without the
       * hook) comes back as a readable message on the summary card.
       */
      const openFolder = useCallback((sessionId) => {
        if (typeof sessionId !== 'string' || sessionId === '') return
        setOpeningFolder(sessionId)
        setFolderError(null)
        openSessionDirectory(sessionId).then(
          () => setOpeningFolder(null),
          (reason) => {
            setOpeningFolder(null)
            setFolderError(reason instanceof Error ? reason.message : String(reason))
          },
        )
      }, [])

      // The retention the Recycle Bin hint quotes comes from the settings, so the
      // dialog never promises a period the Host is not using.
      useEffect(() => {
        if (request === null) return undefined
        let alive = true
        fetchSettings().then(
          (payload) => {
            if (!alive) return
            setState((previous) => ({
              ...previous,
              retentionDays: payload.settings?.trashRetentionDays ?? previous.retentionDays,
            }))
          },
          () => {},
        )
        return () => {
          alive = false
        }
      }, [request])

      // Every open re-reads the Host's state: the answer is only true for the
      // moment the dialog opened, and a Session can start working in between.
      // Nobody is selected until that answer arrives, so a Session whose family
      // is still being walked can never be deleted by accident.
      useEffect(() => {
        if (request === null) {
          setState(IDLE)
          setSelected(null)
          return undefined
        }
        let cancelled = false
        setState({ phase: 'checking', info: null, error: null, stop: false, busy: false })
        setSelected(null)
        inspectSession(request.sessionId, usageOn).then(
          (info) => {
            if (cancelled) return
            const items = Array.isArray(info?.descendants?.items) ? info.descendants.items : []
            setSelected(new Set([request.sessionId, ...items.map((item) => item.id)]))
            setState({
              phase: 'ready',
              info,
              error: null,
              // Default to stopping work, but only when something is running.
              stop: activityOf(info).length > 0 || items.some((item) => activityOf(item).length > 0),
              busy: false,
            })
          },
          () => {
            if (!cancelled) setState({ phase: 'ready', info: null, error: null, stop: false, busy: false })
          },
        )
        return () => {
          cancelled = true
        }
      }, [request, usageOn])

      useEffect(() => {
        if (request === null) return undefined
        const onKeyDown = (event) => {
          if (event.key === 'Escape') close()
        }
        window.addEventListener('keydown', onKeyDown, true)
        return () => window.removeEventListener('keydown', onKeyDown, true)
      }, [request, close])

      useEffect(() => {
        if (request !== null) dialog.current?.focus()
      }, [request])

      if (request === null) return null

      const info = state.info
      const items = Array.isArray(info?.descendants?.items) ? info.descendants.items : []
      const defaultSelected = new Set([request.sessionId, ...items.map((item) => item.id)])
      const picked = selected ?? defaultSelected

      const toggleMany = (ids, on) => {
        setSelected((previous) => {
          const next = new Set(previous ?? defaultSelected)
          for (const id of ids) {
            if (on) next.add(id)
            else next.delete(id)
          }
          return next
        })
      }

      /** Keep only this node selected: the double-click action on a parent row. */
      const selectOnly = (id, ids) => {
        setSelected((previous) => {
          const next = new Set(previous ?? defaultSelected)
          for (const id of ids) next.delete(id)
          next.add(id)
          return next
        })
      }

      const confirm = () => {
        if (state.busy || state.phase !== 'ready' || picked.size === 0) return
        const mainSelected = picked.has(request.sessionId)
        const descendantIds = items.filter((item) => picked.has(item.id)).map((item) => item.id)
        setState((previous) => ({ ...previous, busy: true, error: null }))
        const finish = (payload) => {
          // The dialog stays open with the outcome: a Recycle Bin delete and a
          // backup path are both facts the user needs to see before it closes.
          setSelected(null)
          setState((previous) => ({ ...previous, busy: false, phase: 'done', done: payload ?? null }))
        }
        const fail = (reason) => {
          // A Session that started working between the check and the write
          // answers with its activity, so the next press stops it and the rows
          // that are busy say so.
          const active = Array.isArray(reason?.activeSessions) ? reason.activeSessions : null
          setState((previous) => ({
            ...previous,
            busy: false,
            error: reason instanceof Error ? reason.message : String(reason),
            stop: previous.stop || reason?.code === 'session-active' || active !== null,
            info: active === null ? previous.info : mergeActivity(previous.info, active),
          }))
        }
        if (mainSelected) {
          deleteSession(request.sessionId, state.stop, descendantIds, state.mode, state.backup).then(finish, fail)
          return
        }
        // Only children are ticked: use the batch route, which deletes exactly
        // the chosen roots and leaves the main Session untouched.
        const roots = selectedRootsOf(buildForest(items, request.sessionId), picked)
        if (roots.length === 0) {
          setState((previous) => ({ ...previous, busy: false }))
          return
        }
        deleteBatch(roots, state.stop, true, state.mode, state.backup).then(finish, fail)
      }

      const title = request.title === undefined || request.title === '' ? t('dialog.untitled') : request.title
      const activity = activityOf(info)
      const checking = state.phase === 'checking'
      const confirmLabel = state.busy || checking
        ? (checking ? t('dialog.checking') : t('dialog.deleting'))
        : picked.size === 0
          ? t('dialog.confirmNone')
          : state.stop
            ? t('dialog.confirmStopCount', { n: picked.size })
            : t('dialog.confirmCount', { n: picked.size })

      return h('div', {
        className: 'dsd-overlay',
        role: 'presentation',
        onKeyDownCapture: (event) => {
          if (event.key === 'Escape') {
            event.stopPropagation()
            close()
          }
        },
      }, [
        h('div', { className: 'dsd-mask', key: 'mask', 'aria-hidden': true, onClick: close }),
        h('div', {
          className: 'dsd-dialog',
          key: 'dialog',
          ref: dialog,
          tabIndex: -1,
          role: 'dialog',
          'aria-modal': 'true',
          'aria-label': t('dialog.title'),
        }, [
          h('div', { className: 'dsd-head', key: 'head' }, [
            h('span', { className: 'dsd-headIcon', key: 'icon', 'aria-hidden': true, children: treeGlyph('trash', 18) }),
            h('h2', { className: 'dsd-title', key: 'title', children: t('dialog.title') }),
            h(UsageSwitch, { key: 'usage', compact: true }),
            h('button', {
              type: 'button',
              className: 'dsd-close',
              key: 'close',
              'aria-label': t('dialog.cancel'),
              onClick: close,
              children: '×',
            }),
          ]),
          info === null
            ? null
            : h(SessionSummary, {
              key: 'summary',
              title,
              usage: info.usage?.self,
              familyUsage: info.usage?.family,
              usageDisabled: info.usage?.disabled === true,
              directory: info.directory,
              onOpen: () => openFolder(request.sessionId),
              opening: openingFolder === request.sessionId,
              openError: folderError,
            }),
          h('p', {
            className: 'dsd-desc',
            key: 'desc',
            children: state.mode === 'trash'
              ? t('dialog.descTrash', { title })
              : t('dialog.desc', { title }),
          }),
          // The delete mode and the pre-delete backup are two separate choices,
          // and both sit above the tree so the user reads them before ticking.
          h('div', { className: 'dsd-modes', key: 'modes' }, [
            h('span', { className: 'dsd-modesLabel', key: 'label', children: t('dialog.mode') }),
            h('div', { className: 'dsd-choiceGroup', key: 'trash' }, [
              h('label', { className: 'dsd-choiceRow' }, [
                h('input', {
                  type: 'radio',
                  name: 'dsd-delete-mode',
                  className: 'dsd-check',
                  checked: state.mode === 'trash',
                  disabled: state.busy || state.phase === 'done',
                  onChange: () => setState((previous) => ({ ...previous, mode: 'trash' })),
                }),
                h('span', { className: 'dsd-choiceText', children: t('dialog.modeTrash') }),
              ]),
              h('p', {
                className: 'dsd-choiceHint',
                children: t('dialog.modeTrashHint', { days: state.retentionDays }),
              }),
            ]),
            h('div', { className: 'dsd-choiceGroup', key: 'permanent' }, [
              h('label', { className: 'dsd-choiceRow' }, [
                h('input', {
                  type: 'radio',
                  name: 'dsd-delete-mode',
                  className: 'dsd-check',
                  checked: state.mode === 'permanent',
                  disabled: state.busy || state.phase === 'done',
                  onChange: () => setState((previous) => ({ ...previous, mode: 'permanent' })),
                }),
                h('span', { className: 'dsd-choiceText', children: t('dialog.modePermanent') }),
              ]),
              state.mode === 'permanent' ? h('p', { className: 'dsd-choiceHint', children: t('dialog.modePermanentHint') }) : null,
            ]),
            h('label', { className: 'dsd-choiceRow dsd-choiceBackup', key: 'backup' }, [
              h('input', {
                type: 'checkbox',
                className: 'dsd-check',
                checked: state.backup,
                disabled: state.busy || state.phase === 'done',
                onChange: () => setState((previous) => ({ ...previous, backup: !previous.backup })),
              }),
              h('span', { className: 'dsd-choiceText', children: t('dialog.backup') }),
              h('span', { className: 'dsd-choiceHint dsd-choiceInline', children: t('dialog.backupHint') }),
            ]),
          ]),
          h('p', { className: 'dsd-tip', key: 'tip', children: t('dialog.tip') }),
          activity.length === 0
            ? null
            : h('div', { className: 'dsd-note dsd-warn', key: 'running' }, [
              h('p', { className: 'dsd-noteTitle', key: 'head', children: t('dialog.running') }),
              h('ul', { className: 'dsd-list', key: 'list' }, activity.map((entry, index) => {
                const names = Array.isArray(entry.items)
                  ? entry.items.map((item) => (item.label === '' ? item.id : item.label)).filter((name) => name !== '')
                  : []
                return h('li', { key: `${entry.kind}-${index}` }, names.length === 0 ? entry.label : `${entry.label}：${names.join('、')}`)
              })),
              h('p', { className: 'dsd-noteHint', key: 'hint', children: t('dialog.runningHint') }),
            ]),
          info !== null && info.open === true && activity.length === 0
            ? h('p', { className: 'dsd-note', key: 'open', children: t('dialog.open') })
            : null,
          state.phase === 'ready' && info === null
            ? h('p', { className: 'dsd-note', key: 'unknown', children: t('dialog.unknown') })
            : null,
          h(FamilyTree, {
            key: 'tree',
            items,
            implicitParent: request.sessionId,
            main: title,
            selected: picked,
            onToggle: toggleMany,
            onSelectOnly: selectOnly,
            collapsed,
            setCollapsed,
            disabled: state.busy,
            onOpenDirectory: openFolder,
            mainUsage: info?.usage?.self,
            mainFamilyUsage: info?.usage?.family,
            mainDirectory: info?.directory,
            mainSessionId: request.sessionId,
            usageDisabled: info?.usage?.disabled === true,
            leafName: t('dialog.untitledItem'),
          }),
          picked.has(request.sessionId) && items.some((item) => !picked.has(item.id))
            ? h('p', { className: 'dsd-note dsd-warnNote', key: 'orphan', children: t('dialog.orphanWarning') })
            : null,
          info?.descendants?.truncated === true
            ? h('p', {
              className: 'dsd-note dsd-hint',
              key: 'truncated',
              children: t('dialog.truncated', { n: info.descendants.count, shown: items.length }),
            })
            : null,
          typeof info?.descendants?.maxDeletable === 'number' && info.descendants.count > info.descendants.maxDeletable
            ? h('p', {
              className: 'dsd-note dsd-hint',
              key: 'cap',
              children: t('dialog.maxDeletable', { max: info.descendants.maxDeletable }),
            })
            : null,
          // A source that failed leaves rows missing, which no row can say for
          // itself: this is where the family's own report of that lands.
          ...(Array.isArray(info?.warnings) && info.warnings.length > 0
            ? [h('div', { className: 'dsd-note dsd-warn', key: 'warnings' }, [
              h('p', { className: 'dsd-noteTitle', key: 'head', children: t('dialog.warnings') }),
              h('ul', { className: 'dsd-list', key: 'list' }, info.warnings.map((warning, index) => h('li', { key: index }, String(warning)))),
            ])]
            : []),
          state.error === null
            ? null
            : h('p', { className: 'dsd-error', key: 'error', children: `${t('dialog.failed')}：${state.error}` }),
          state.phase === 'done'
            ? h('div', { className: 'dsd-note dsd-doneNote', key: 'done' }, [
              h('p', {
                key: 'line',
                children: state.done?.mode === 'trash' ? t('dialog.trashDone') : t('dialog.permanentDone'),
              }),
              state.done?.backup?.path !== undefined
                ? h('p', { key: 'backup', children: t('dialog.backupDone', { path: state.done.backup.path }) })
                : null,
              Array.isArray(state.done?.warnings) && state.done.warnings.length > 0
                ? h('ul', { className: 'dsd-list', key: 'warnings' }, state.done.warnings.slice(0, 5).map((line, index) => h('li', { key: index }, String(line))))
                : null,
            ])
            : null,
          h('div', { className: 'dsd-footer', key: 'footer' }, [
            h('button', {
              type: 'button',
              className: 'dsd-button dsd-outline',
              key: 'cancel',
              disabled: state.busy,
              onClick: close,
              children: state.phase === 'done' ? t('manage.close') : t('dialog.cancel'),
            }),
            state.phase === 'done'
              ? null
              : h('button', {
                type: 'button',
                className: 'dsd-button dsd-solid dsd-danger',
                key: 'confirm',
                disabled: state.busy || checking || picked.size === 0,
                onClick: confirm,
                children: confirmLabel,
              }),
          ]),
        ]),
      ])
    }

    // ---- export dialog -------------------------------------------------------
    const EXPORT_IDLE = {
      phase: 'idle',
      info: null,
      error: null,
      busy: false,
      done: null,
      format: 'markdown',
      redact: true,
      family: false,
      includeFiles: false,
      /** The directory the user picked in this dialog, empty for the default. */
      targetDirectory: '',
      /** The configured default, shown when nothing was picked yet. */
      defaultDirectory: '',
      /** Whether the pick should also become the saved default. */
      setDefault: false,
    }

    /** The `shell.overlay` seat that renders one Session in a chosen format. */
    function ExportDialog() {
      const request = useSyncExternalStore(subscribeExport, getExportPending)
      const [state, setState] = useState(EXPORT_IDLE)
      const dialog = useRef(null)

      const close = useCallback(() => {
        setState((previous) => {
          if (previous.busy) return previous
          settleExport()
          return EXPORT_IDLE
        })
      }, [])

      useEffect(() => {
        if (request === null) return undefined
        let alive = true
        setState((previous) => ({ ...EXPORT_IDLE, format: previous.format, redact: previous.redact, setDefault: previous.setDefault, phase: 'checking' }))
        fetchSettings().then(
          (payload) => {
            if (!alive) return
            setState((previous) => ({
              ...previous,
              redact: payload.settings?.redaction?.enabled ?? payload.settings?.redactEnabled ?? true,
              format: payload.settings?.exportFormat ?? previous.format,
              defaultDirectory: payload.settings?.exportDirectory ?? '',
            }))
          },
          () => {},
        )
        inspectSession(request.sessionId, false).then(
          (info) => {
            if (alive) setState((previous) => ({ ...previous, phase: 'ready', info }))
          },
          (reason) => {
            if (alive) {
              setState((previous) => ({
                ...previous,
                phase: 'ready',
                error: reason instanceof Error ? reason.message : String(reason),
              }))
            }
          },
        )
        return () => {
          alive = false
        }
      }, [request])

      useEffect(() => {
        if (request === null) return
        const node = dialog.current
        if (node !== null && typeof node.focus === 'function') node.focus()
      }, [request])

      const directoryOf = () => (state.targetDirectory !== '' ? state.targetDirectory : state.defaultDirectory)

      const pickDirectory = () => {
        if (state.busy) return
        selectDirectory().then(
          (payload) => {
            if (payload.canceled === true) return
            setState((previous) => ({ ...previous, targetDirectory: payload.path, error: null }))
          },
          (reason) => setState((previous) => ({
            ...previous,
            error: reason instanceof Error ? reason.message : String(reason),
          })),
        )
      }

      const run = () => {
        if (request === null || state.busy) return
        const targets = [{ sessionId: request.sessionId }]
        const items = Array.isArray(state.info?.descendants?.items) ? state.info.descendants.items : []
        if (state.family) {
          for (const item of items) targets.push({ sessionId: item.id })
        }
        setState((previous) => ({ ...previous, busy: true, error: null, done: null }))
        const chosenDirectory = directoryOf()
        exportSessions(targets, state.format, state.redact, state.format === 'zip' && state.includeFiles, chosenDirectory).then(
          (payload) => {
            setState((previous) => ({ ...previous, busy: false, done: payload }))
            if (state.setDefault !== true) return
            saveSettings({
              exportDirectory: payload.directory ?? chosenDirectory,
              exportFormat: state.format,
            }).then(
              (settings) => setState((previous) => ({
                ...previous,
                defaultDirectory: settings.settings?.exportDirectory ?? chosenDirectory,
                targetDirectory: '',
                setDefault: false,
              })),
              () => {},
            )
          },
          (reason) => setState((previous) => ({
            ...previous,
            busy: false,
            error: reason instanceof Error ? reason.message : String(reason),
          })),
        )
      }

      if (request === null) return null
      const title = request.title === undefined || request.title === '' ? t('dialog.untitled') : request.title
      const familyCount = Array.isArray(state.info?.descendants?.items) ? state.info.descendants.items.length : 0

      return h('div', {
        className: 'dsd-overlay',
        role: 'presentation',
        onKeyDownCapture: (event) => {
          if (event.key === 'Escape') {
            event.stopPropagation()
            close()
          }
        },
      }, [
        h('div', { className: 'dsd-mask', key: 'mask', 'aria-hidden': true, onClick: close }),
        h('div', {
          className: 'dsd-dialog',
          key: 'dialog',
          ref: dialog,
          tabIndex: -1,
          role: 'dialog',
          'aria-modal': 'true',
          'aria-label': t('export.title'),
        }, [
          h('div', { className: 'dsd-head', key: 'head' }, [
            h('span', { className: 'dsd-headIcon', key: 'icon', 'aria-hidden': true, children: exportIcon() }),
            h('h2', { className: 'dsd-title', key: 'title', children: t('export.title') }),
            h('button', {
              type: 'button',
              className: 'dsd-close',
              key: 'close',
              'aria-label': t('manage.close'),
              onClick: close,
              children: '×',
            }),
          ]),
          h('p', { className: 'dsd-desc', key: 'desc', children: `“${title}”` }),
          h('div', { className: 'dsd-modes', key: 'options' }, [
            h('label', { className: 'dsd-choiceRow', key: 'format' }, [
              h('span', { className: 'dsd-choiceText', children: t('export.format') }),
              h(SelectBox, {
                value: state.format,
                disabled: state.busy,
                ariaLabel: t('export.format'),
                options: [
                  { value: 'markdown', label: t('export.md') },
                  { value: 'html', label: t('export.html') },
                  { value: 'json', label: t('export.json') },
                  { value: 'zip', label: t('export.zip') },
                ],
                onChange: (next) => setState((previous) => ({ ...previous, format: next, done: null })),
              }),
            ]),
            h('div', { className: 'dsd-choiceRow dsd-choicePathRow', key: 'directory' }, [
              h('span', { className: 'dsd-choiceText', key: 'label', children: t('export.directory') }),
              h('span', {
                className: 'dsd-choicePath',
                key: 'path',
                title: directoryOf(),
                children: directoryOf() === '' ? t('export.defaultDir') : directoryOf(),
              }),
              h('button', {
                type: 'button',
                className: 'dsd-button dsd-outline dsd-btnSm',
                key: 'choose',
                disabled: state.busy,
                onClick: pickDirectory,
                children: t('export.choose'),
              }),
            ]),
            h('label', { className: 'dsd-choiceRow', key: 'setDefault' }, [
              h('input', {
                type: 'checkbox',
                className: 'dsd-check',
                checked: state.setDefault,
                disabled: state.busy,
                onChange: () => setState((previous) => ({ ...previous, setDefault: !previous.setDefault })),
              }),
              h('span', { className: 'dsd-choiceText', children: t('export.setDefault') }),
            ]),
            h('label', { className: 'dsd-choiceRow', key: 'redact' }, [
              h('input', {
                type: 'checkbox',
                className: 'dsd-check',
                checked: state.redact,
                disabled: state.busy,
                onChange: () => setState((previous) => ({ ...previous, redact: !previous.redact })),
              }),
              h('span', { className: 'dsd-choiceText', children: t('export.redact') }),
            ]),
            h('label', { className: 'dsd-choiceRow', key: 'family' }, [
              h('input', {
                type: 'checkbox',
                className: 'dsd-check',
                checked: state.family,
                disabled: state.busy || familyCount === 0,
                onChange: () => setState((previous) => ({ ...previous, family: !previous.family, format: previous.family ? previous.format : 'zip' })),
              }),
              h('span', { className: 'dsd-choiceText', children: `${t('export.family')}（${familyCount}）` }),
            ]),
            state.format === 'zip'
              ? h('label', { className: 'dsd-choiceRow', key: 'files' }, [
                h('input', {
                  type: 'checkbox',
                  className: 'dsd-check',
                  checked: state.includeFiles,
                  disabled: state.busy,
                  onChange: () => setState((previous) => ({ ...previous, includeFiles: !previous.includeFiles })),
                }),
                h('span', { className: 'dsd-choiceText', children: t('export.zip') }),
              ])
              : null,
          ]),
          state.error === null
            ? null
            : h('p', { className: 'dsd-error', key: 'error', children: `${t('export.failed')}：${state.error}` }),
          h('p', { className: 'dsd-tip', key: 'redactHint', children: t('export.redactHint') }),
          state.done === null
            ? null
            : h('div', { className: 'dsd-note dsd-doneNote', key: 'done' }, [
              ...(Array.isArray(state.done.files) ? state.done.files : []).map((file, index) => h('p', { key: index, children: t('export.done', { path: file.path }) })),
              state.done.summary === '' || state.done.summary === undefined
                ? null
                : h('p', { key: 'findings', children: t('export.findings', { summary: state.done.summary }) }),
            ]),
          h('div', { className: 'dsd-footer', key: 'footer' }, [
            h('button', {
              type: 'button',
              className: 'dsd-button dsd-outline',
              key: 'cancel',
              disabled: state.busy,
              onClick: close,
              children: t('manage.close'),
            }),
            h('button', {
              type: 'button',
              className: 'dsd-button dsd-primary',
              key: 'run',
              disabled: state.busy || state.phase === 'checking',
              onClick: run,
              children: state.busy ? t('export.running') : t('export.run'),
            }),
          ]),
        ]),
      ])
    }

    /** The indent one tree level adds, in CSS pixels. */
    const INDENT = 18

    /**
     * The 16px outline glyphs the family tree draws, each as [tag, attributes]
     * pairs in the shipped icon set's own convention: fill none, stroke
     * currentColor, round joins, on a 16px box.
     */
    const TREE_GLYPHS = {
      // The conversation itself: a document with a folded corner.
      session: [
        ['path', { d: 'M3.5 2.5H9L12.5 6v7.5h-9z' }],
        ['path', { d: 'M9 2.5V6h3.5' }],
        ['path', { d: 'M5.75 8.75h4.5' }],
        ['path', { d: 'M5.75 11.25h2.75' }],
      ],
      // A spawned Session: a robot head. Marks the 子智能体 block.
      subagent: [
        ['path', { d: 'M4.5 6.5h7A1.5 1.5 0 0 1 13 8v3.5a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 3 11.5V8a1.5 1.5 0 0 1 1.5-1.5z' }],
        ['path', { d: 'M8 6.5V3.75' }],
        ['path', { d: 'M6.5 3.75h3' }],
        ['circle', { cx: 6.35, cy: 9.3, r: 0.7 }],
        ['circle', { cx: 9.65, cy: 9.3, r: 0.7 }],
      ],
      // One subagent Session's own row.
      member: [
        ['path', { d: 'M8 7.75A2.125 2.125 0 1 0 8 3.5a2.125 2.125 0 0 0 0 4.25z' }],
        ['path', { d: 'M3.75 13.5c0-2.35 1.9-3.75 4.25-3.75s4.25 1.4 4.25 3.75' }],
      ],
      // A derived conversation: a chat bubble. Marks the 派生对话 block.
      chat: [
        ['path', { d: 'M14 10a1.33 1.33 0 0 1-1.33 1.33H4.67L2 14V3.33A1.33 1.33 0 0 1 3.33 2h9.34A1.33 1.33 0 0 1 14 3.33z' }],
      ],
      // The relation a fork is: two links.
      linked: [
        ['path', { d: 'M6.67 8.67a3.33 3.33 0 0 0 5.03.36l2-2a3.33 3.33 0 0 0-4.71-4.71l-1.15 1.14' }],
        ['path', { d: 'M9.33 7.33a3.33 3.33 0 0 0-5.03-.36l-2 2a3.33 3.33 0 0 0 4.71 4.71l1.14-1.14' }],
      ],
      // The delete icon the dialog header and the menu row share: a bin.
      trash: [
        ['path', { d: 'M3 4.6h10' }],
        ['path', { d: 'M6.2 4.6V3.4a.8.8 0 0 1 .8-.8h2a.8.8 0 0 1 .8.8v1.2' }],
        ['path', { d: 'M4.2 4.6l.6 8.1a1 1 0 0 0 1 .9h4.4a1 1 0 0 0 1-.9l.6-8.1' }],
        ['path', { d: 'M6.9 7.1v4.2M9.1 7.1v4.2' }],
      ],
    }

    /** One outline glyph, drawn at the given box size. */
    function treeGlyph(name, size) {
      return h('svg', {
        viewBox: '0 0 16 16',
        width: size,
        height: size,
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.2,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        xmlns: 'http://www.w3.org/2000/svg',
        'aria-hidden': true,
        focusable: 'false',
        style: { display: 'block' },
      }, TREE_GLYPHS[name].map((entry, index) => h(entry[0], { key: index, ...entry[1] })))
    }

    /**
     * Compact token count: 872, 48.7K, 1.2M. One decimal at most, a bare zero
     * for a Session that has not run yet, so a metric row never changes width
     * with a locale's own digit grouping.
     */
    function formatTokens(value) {
      const n = typeof value === 'number' && Number.isFinite(value) ? value : 0
      if (n <= 0) return '0'
      if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`
      if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`
      return String(Math.round(n))
    }

    /** A 0..1 rate as a one-decimal percentage; never a bare NaN. */
    function formatPercent(rate) {
      const value = typeof rate === 'number' && Number.isFinite(rate) ? Math.max(0, Math.min(1, rate)) : 0
      return `${(value * 100).toFixed(1)}%`
    }

    /** A log timestamp as `YYYY-MM-DD HH:mm`, in the viewer's own time zone. */
    function formatMoment(value) {
      if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return ''
      const at = new Date(value)
      const pad = (n) => String(n).padStart(2, '0')
      return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())} ${pad(at.getHours())}:${pad(at.getMinutes())}`
    }

    /** A byte count for the storage view. */
    function formatBytesText(value) {
      const bytes = typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : 0
      if (bytes < 1024) return `${Math.round(bytes)} B`
      const units = ['KB', 'MB', 'GB', 'TB']
      let size = bytes / 1024
      let unit = 0
      while (size >= 1024 && unit < units.length - 1) {
        size /= 1024
        unit += 1
      }
      return `${size >= 10 ? Math.round(size) : Math.round(size * 10) / 10} ${units[unit]}`
    }

    /**
     * The three shares the bar and the legend report.
     *
     * The denominator is every token shown in the bar, so the three percentages
     * always add up to 100 and neither the bar nor the legend can silently drop a
     * bucket. `cacheWriteTokens` is folded into the miss share for the same
     * reason: it is prompt the provider did not serve from cache.
     */
    function sharesOf(usage) {
      const read = Math.max(0, usage?.cacheReadInputTokens ?? 0)
      const miss = Math.max(0, usage?.cacheMissInputTokens ?? 0) + Math.max(0, usage?.cacheWriteTokens ?? 0)
      const output = Math.max(0, usage?.outputTokens ?? 0)
      const total = read + miss + output
      if (total <= 0) return { read: 0, miss: 0, output: 0, total: 0 }
      return { read: read / total, miss: miss / total, output: output / total, total }
    }

    /** One 16px outline glyph from a list of [tag, attributes] pairs. */
    function strokeGlyph(paths, size) {
      return h('svg', {
        viewBox: '0 0 16 16',
        width: size,
        height: size,
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.3,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        xmlns: 'http://www.w3.org/2000/svg',
        'aria-hidden': true,
        focusable: 'false',
        style: { display: 'block' },
      }, paths.map((entry, index) => h(entry[0], { key: index, ...entry[1] })))
    }

    /** The folder a row's open button draws. */
    function folderGlyph(size) {
      return strokeGlyph([
        ['path', { key: 'body', d: 'M2 4.6A1.6 1.6 0 0 1 3.6 3h2.5l1.4 1.7h5A1.5 1.5 0 0 1 14 6.2v5.2a1.6 1.6 0 0 1-1.6 1.6h-8.8A1.6 1.6 0 0 1 2 11.4z' }],
      ])
    }

    /** The clock the metric row draws before the last-activity time. */
    function clockGlyph(size) {
      return strokeGlyph([
        ['circle', { key: 'c', cx: 8, cy: 8, r: 5.75 }],
        ['path', { key: 'h', d: 'M8 4.9V8l2.2 1.4' }],
      ])
    }

    /** The stacked coins the total-token metric draws. */
    function tokensGlyph(size) {
      return strokeGlyph([
        ['ellipse', { key: 't', cx: 8, cy: 4.6, rx: 4.9, ry: 1.9 }],
        ['path', { key: 'b', d: 'M3.1 4.6v3.1c0 1.05 2.19 1.9 4.9 1.9s4.9-.85 4.9-1.9V4.6' }],
        ['path', { key: 'b2', d: 'M3.1 7.7v3.1c0 1.05 2.19 1.9 4.9 1.9s4.9-.85 4.9-1.9V7.7' }],
      ])
    }

    /** The shield the cache-hit metric draws. */
    function cacheGlyph(size) {
      return strokeGlyph([
        ['path', { key: 's', d: 'M8 2.2 12.6 4v4.1c0 2.6-1.9 4.6-4.6 5.7-2.7-1.1-4.6-3.1-4.6-5.7V4z' }],
        ['path', { key: 't', d: 'M5.9 8.1 7.4 9.6l2.9-3' }],
      ])
    }

    /**
     * The horizontal three-way bar: cache-hit input, cache-miss input, output.
     *
     * Rendered from flex-grow shares rather than pixel widths, so it fits any
     * dialog width, stays crisp on a HiDPI screen and never overflows when one
     * bucket dominates. An empty Session draws a track with no segments.
     */
    function UsageBar(props) {
      const shares = sharesOf(props.usage)
      if (shares.total <= 0) {
        return h('div', { className: 'dsd-bar dsd-barEmpty', key: 'bar', 'aria-hidden': true })
      }
      const segment = (share, className, key) => (share > 0
        ? h('span', { key, className: `dsd-barSeg ${className}`, style: { flexGrow: share } })
        : null)
      return h('div', {
        className: 'dsd-bar',
        key: 'bar',
        role: 'img',
        'aria-label': `${t('dialog.cacheHit')} ${formatPercent(shares.read)}，${t('dialog.cacheMiss')} ${formatPercent(shares.miss)}，${t('dialog.cacheOutput')} ${formatPercent(shares.output)}`,
      }, [
        segment(shares.read, 'dsd-hit', 'hit'),
        segment(shares.miss, 'dsd-miss', 'miss'),
        segment(shares.output, 'dsd-out', 'output'),
      ])
    }

    /** The three labelled percentages under a bar. */
    function UsageLegend(props) {
      const usage = props.usage ?? {}
      const shares = sharesOf(usage)
      const rows = [
        ['dsd-hit', t('dialog.cacheHit'), usage.cacheReadInputTokens ?? 0],
        ['dsd-miss', t('dialog.cacheMiss'), (usage.cacheMissInputTokens ?? 0) + (usage.cacheWriteTokens ?? 0)],
        ['dsd-out', t('dialog.cacheOutput'), usage.outputTokens ?? 0],
      ]
      return h('div', { className: 'dsd-legend' }, rows.map(([className, label, value]) => {
        const share = shares.total <= 0 ? 0 : value / shares.total
        return h('span', { className: 'dsd-legendItem', key: className }, [
          h('span', { className: `dsd-dot ${className}`, key: 'dot', 'aria-hidden': true }),
          h('span', { className: 'dsd-legendLabel', key: 'label', children: `${label}：` }),
          h('span', { className: 'dsd-legendValue', key: 'value', children: `${formatTokens(value)} · ${formatPercent(share)}` }),
        ])
      }))
    }

    /**
     * One metric cell: a glyph, a caption and a value.
     * @param {object} props - the glyph, label and text.
     */
    function Metric(props) {
      return h('span', { className: 'dsd-metric', title: props.title }, [
        h('span', { className: `dsd-metricGlyph ${props.tone ?? ''}`, key: 'glyph', 'aria-hidden': true, children: props.glyph }),
        h('span', { className: 'dsd-metricBody', key: 'body' }, [
          h('span', { className: 'dsd-metricLabel', key: 'label', children: props.label }),
          h('span', { className: 'dsd-metricValue', key: 'value', children: props.value }),
        ]),
      ])
    }

    /**
     * The summary card at the top of the single-Session dialog (reference
     * layout A): who the conversation is, when it last ran, what it cost, how
     * much of that was served from cache, and the one action that opens its
     * folder.
     * @param {object} props - title, usage, directory, open state and the open callback.
     */
    function SessionSummary(props) {
      const { title, usage, familyUsage, directory, onOpen, opening, openError, usageDisabled } = props
      const usageOff = usageDisabled === true
      const available = directory?.available === true
      const lastActive = formatMoment(usage?.lastActivityAt)
      const hitRate = typeof usage?.hitRate === 'number' ? usage.hitRate : 0
      const familyTotal = familyUsage?.totalTokens ?? 0
      return h('section', { className: 'dsd-card dsd-cardSummary' }, [
        h('div', { className: 'dsd-cardHead', key: 'head' }, [
          h('span', { className: 'dsd-avatar', key: 'avatar', 'aria-hidden': true, children: treeGlyph('session', 18) }),
          h('h3', { className: 'dsd-cardTitle', key: 'title', title: title, children: title }),
          h('button', {
            type: 'button',
            className: 'dsd-ghost',
            key: 'open',
            disabled: !available || opening === true,
            title: available ? (directory.path ?? '') : (directory?.reason ?? t('dialog.folderNone')),
            onClick: () => onOpen(),
            children: [
              h('span', { className: 'dsd-ghostIcon', key: 'icon', children: folderGlyph(14) }),
              t('dialog.openDirectory'),
            ],
          }),
        ]),
        h('div', { className: 'dsd-metrics', key: 'metrics' }, [
          h(Metric, {
            key: 'last',
            glyph: clockGlyph(12),
            label: t('dialog.lastActiveLabel'),
            value: lastActive === '' ? '—' : lastActive,
          }),
          h(Metric, {
            key: 'tokens',
            glyph: tokensGlyph(12),
            tone: 'dsd-toneBlue',
            label: t('dialog.totalTokens'),
            value: usageOff ? t('usage.off') : `${formatTokens(usage?.totalTokens ?? 0)} ${t('dialog.tokensUnit')}`,
          }),
          h(Metric, {
            key: 'family',
            glyph: tokensGlyph(12),
            tone: 'dsd-toneBlue',
            label: t('dialog.familyTotal'),
            value: usageOff ? t('usage.off') : `${formatTokens(familyTotal)} ${t('dialog.tokensUnit')}`,
          }),
          h(Metric, {
            key: 'hit',
            glyph: cacheGlyph(12),
            tone: 'dsd-toneGreen',
            label: t('dialog.hitRate'),
            value: usageOff ? t('usage.off') : formatPercent(hitRate),
          }),
        ]),
        usageOff
          ? h('p', { className: 'dsd-noteHint', key: 'usageOff', children: t('usage.offHint') })
          : h(UsageBar, { key: 'bar', usage }),
        usageOff ? null : h(UsageLegend, { key: 'legend', usage }),
        usage?.note ? h('p', { className: 'dsd-noteHint', key: 'note', children: t('dialog.incomplete', { note: usage.note }) }) : null,
        familyUsage?.note ? h('p', { className: 'dsd-noteHint', key: 'familyNote', children: t('dialog.incomplete', { note: familyUsage.note }) }) : null,
        openError ? h('p', { className: 'dsd-error', key: 'openError', children: t('dialog.openFailed', { message: openError }) }) : null,
      ])
    }

    /**
     * The family as a forest: one node per Session, its children hanging under it.
     *
     * A row whose parentId names another listed row hangs under that row. A row
     * whose parent is not listed — because it is the Session the single dialog is
     * about, because it belongs to another Workspace, or because its parent simply
     * is not in this list — is a root. A hand-edited header cycle is cut rather
     * than followed, so the drawing can never recurse forever.
     * @param {object[]} entries - the family rows, in the Host's order.
     * @param {string|null} implicitParent - the id whose children are the roots.
     * @returns {object[]} the roots, each { id, entry, children }.
     */
    function buildForest(entries, implicitParent) {
      const nodes = new Map()
      for (const entry of entries) {
        const id = entry === null || typeof entry !== 'object' ? null : entry.id
        if (typeof id !== 'string' || id === '' || nodes.has(id)) continue
        nodes.set(id, { id, entry, children: [] })
      }
      const parentOf = (node) => {
        const parentId = typeof node.entry.parentId === 'string' ? node.entry.parentId : null
        if (parentId === null || parentId === node.id) return undefined
        return nodes.get(parentId)
      }
      /** Whether hanging one node under another would close a loop. */
      const loops = (node, candidate) => {
        const guard = new Set([node.id])
        let current = candidate
        while (current !== undefined) {
          if (guard.has(current.id)) return true
          guard.add(current.id)
          current = parentOf(current)
        }
        return false
      }
      const roots = []
      for (const node of nodes.values()) {
        const parentId = typeof node.entry.parentId === 'string' ? node.entry.parentId : null
        const parent = parentId === implicitParent ? undefined : parentOf(node)
        if (parent === undefined || loops(node, parent)) roots.push(node)
        else parent.children.push(node)
      }
      return roots
    }

    /**
     * One node's whole subtree, itself first.
     * @param {object} node - a forest node.
     * @returns {string[]} the ids.
     */
    function subtreeIds(node) {
      const ids = []
      const walk = (current) => {
        ids.push(current.id)
        for (const child of current.children) walk(child)
      }
      walk(node)
      return ids
    }

    /** Whether this node and every descendant are selected. */
    function fullySelected(node, selected) {
      if (!selected.has(node.id)) return false
      return node.children.every((child) => fullySelected(child, selected))
    }

    /** Whether this node or any descendant is selected. */
    function subtreeHasSelection(node, selected) {
      if (selected.has(node.id)) return true
      return node.children.some((child) => subtreeHasSelection(child, selected))
    }

    /**
     * How a node's subtree reads: all (red), partial (yellow), self (green),
     * none (grey). A leaf only ever reports self or none. A parent reports all
     * only when it and every descendant are selected, self only when it alone
     * is selected, and partial for every other mixture.
     */
    function selectionStateOf(node, selected) {
      const self = selected.has(node.id)
      if (node.children.length === 0) return self ? 'self' : 'none'
      if (fullySelected(node, selected)) return 'all'
      if (!subtreeHasSelection(node, selected)) return 'none'
      if (self && !node.children.some((child) => subtreeHasSelection(child, selected))) return 'self'
      return 'partial'
    }

    /**
     * The single-conversation tree reads a parent as blank whenever the parent
     * itself is not selected, even if some of its children are. Once the parent
     * is selected, its box reports green (only itself), yellow (some
     * descendants), or red (every descendant). The top Select all box follows
     * the same rule: red only when every node in the family is selected.
     */
    function singleStateOf(node, selected) {
      const self = selected.has(node.id)
      if (!self) return 'none'
      if (node.children.length === 0) return 'self'
      if (fullySelected(node, selected)) return 'all'
      if (node.children.some((child) => subtreeHasSelection(child, selected))) return 'partial'
      return 'self'
    }

    /**
     * The delete body for a selection: every chosen node whose parent is not
     * chosen becomes a root, carrying exactly the chosen ids below it. Nothing
     * is inferred from a visual state; `chosen` is the explicit selection.
     */
    function selectedRootsOf(roots, chosen) {
      const out = []
      const collect = (node, underChosen) => {
        const on = chosen.has(node.id)
        if (on && !underChosen) {
          out.push({
            sessionId: node.id,
            descendants: subtreeIds(node).filter((id) => id !== node.id && chosen.has(id)),
          })
        }
        for (const child of node.children) collect(child, underChosen || on)
      }
      for (const root of roots) collect(root, false)
      return out
    }

    /**
     * Tell a double click from two singles. A single click runs after a short
     * window; a second click on the same node cancels it and the double click
     * runs instead, so the state never flickers through two single toggles.
     * Timers are keyed by node id, so a quick click on another row still runs.
     */
    function useDeferredToggle() {
      const timers = useRef(new Map())
      useEffect(() => () => {
        for (const timer of timers.current.values()) clearTimeout(timer)
        timers.current.clear()
      }, [])
      const single = (id, action) => {
        const previous = timers.current.get(id)
        if (previous !== undefined) clearTimeout(previous)
        const timer = setTimeout(() => {
          timers.current.delete(id)
          action()
        }, 260)
        timers.current.set(id, timer)
      }
      const double = (id, action) => {
        const previous = timers.current.get(id)
        if (previous !== undefined) {
          clearTimeout(previous)
          timers.current.delete(id)
        }
        action()
      }
      return { single, double }
    }

    /**
     * The four-state selection control both trees draw. It is a button rather
     * than a native checkbox because a checkbox cannot show four colours: grey
     * none, red all, yellow partial, green self.
     */
    function SelectionBox(props) {
      const { state = 'none', disabled = false, onClick, onDoubleClick, title } = props
      return h('button', {
        type: 'button',
        className: `dsd-checkBox dsd-checkBox-${state}`,
        role: 'checkbox',
        'aria-checked': state === 'partial' ? 'mixed' : state === 'none' ? 'false' : 'true',
        disabled,
        title,
        onClick: (event) => {
          event.preventDefault()
          if (onClick !== undefined) onClick(event)
        },
        onDoubleClick: (event) => {
          event.preventDefault()
          if (onDoubleClick !== undefined) onDoubleClick(event)
        },
      }, state === 'none'
        ? null
        : h('span', { className: 'dsd-checkMark', 'aria-hidden': true, children: state === 'partial' ? '–' : '✓' }))
    }


    /**
     * The one dropdown the plugin draws.
     *
     * A native <select> cannot carry the menu's rounded panel, its hover and
     * selected states, or the theme's own focus ring, so every choice control
     * here is a button plus a listbox. The contract is the old select's:
     * `options` is `{ value, label, disabled? }[]` and `onChange` receives the
     * chosen value.
     */
    function SelectBox(props) {
      const { value, options = [], onChange, className = '', disabled = false, ariaLabel, title } = props
      const [open, setOpen] = useState(false)
      const [active, setActive] = useState(-1)
      const rootRef = useRef(null)
      const optionsRef = useRef(options)
      optionsRef.current = options
      const chosenIndex = options.findIndex((option) => String(option.value) === String(value))
      const chosen = chosenIndex >= 0 ? options[chosenIndex] : undefined

      useEffect(() => {
        if (!open) return undefined
        const onPointerDown = (event) => {
          const node = rootRef.current
          if (node !== null && event.target !== null && typeof node.contains === 'function' && !node.contains(event.target)) {
            setOpen(false)
          }
        }
        const onKeyDown = (event) => {
          const list = optionsRef.current
          if (event.key === 'Escape') {
            setOpen(false)
            return
          }
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            setActive((previous) => {
              if (list.length === 0) return -1
              let current = previous
              for (let step = 0; step < list.length; step += 1) {
                current = (current + (event.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length
                if (list[current]?.disabled !== true) return current
              }
              return previous
            })
            return
          }
          if (event.key === 'Enter') {
            event.preventDefault()
            const pick = list[active >= 0 ? active : chosenIndex]
            if (pick !== undefined && pick.disabled !== true) {
              onChange(pick.value)
              setOpen(false)
            }
          }
        }
        document.addEventListener('pointerdown', onPointerDown, true)
        document.addEventListener('keydown', onKeyDown, true)
        return () => {
          document.removeEventListener('pointerdown', onPointerDown, true)
          document.removeEventListener('keydown', onKeyDown, true)
        }
      }, [open, active, chosenIndex, onChange])

      const openMenu = () => {
        if (disabled) return
        setOpen(true)
        setActive(chosenIndex >= 0 ? chosenIndex : 0)
      }

      return h('div', {
        className: 'dsd-selectBox' + (className === '' ? '' : ' ' + className),
        key: 'selectBox',
        title,
        ref: rootRef,
      }, [
        h('button', {
          type: 'button',
          key: 'trigger',
          className: 'dsd-selectTrigger',
          disabled,
          'aria-haspopup': 'listbox',
          'aria-expanded': open ? 'true' : 'false',
          'aria-label': ariaLabel,
          onClick: () => {
            if (disabled) return
            if (open) setOpen(false)
            else openMenu()
          },
          onKeyDown: (event) => {
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault()
              openMenu()
            }
          },
          children: [
            h('span', {
              className: 'dsd-selectLabel',
              key: 'label',
              children: chosen === undefined ? '' : chosen.label,
            }),
            h('span', { className: 'dsd-selectArrow', key: 'arrow', 'aria-hidden': true }),
          ],
        }),
        open
          ? h('div', {
            className: 'dsd-selectMenu',
            key: 'menu',
            role: 'listbox',
            'aria-label': ariaLabel,
          }, options.map((option, index) => {
            const selected = String(option.value) === String(value)
            return h('button', {
              type: 'button',
              key: String(option.value),
              role: 'option',
              'aria-selected': selected ? 'true' : 'false',
              className: 'dsd-selectOption'
                + (selected ? ' dsd-selectOptionSelected' : '')
                + (index === active ? ' dsd-selectOptionActive' : ''),
              disabled: option.disabled === true,
              onMouseEnter: () => setActive(index),
              onClick: () => {
                if (option.disabled === true) return
                onChange(option.value)
                setOpen(false)
              },
            }, [
              h('span', { className: 'dsd-selectOptionLabel', key: 'label', children: option.label }),
              selected
                ? h('span', { className: 'dsd-selectCheck', key: 'check', 'aria-hidden': true, children: '✓' })
                : null,
            ])
          }))
          : null,
      ])
    }

    /**
     * The family tree both dialogs draw.
     *
     * One row per Session, and under every row two collapsible blocks: its direct
     * 子智能体, then its direct 派生对话. A derived conversation therefore holds
     * its own subagents, and its own derived conversations, inside its own block
     * one step further in, instead of in a second list that only shares a heading
     * with it. The nesting is expressed by the indentation alone: no connectors,
     * no guide lines, so a row's place is read from its indent.
     *
     * A row's checkbox covers that row's whole subtree, and a block's covers every
     * row the block lists. Both report the same two states: ticked when everything
     * below them is ticked, mixed when only part of it is.
     * @param {object} props - the family, the selection, and the drawing callbacks.
     */
    function FamilyTree(props) {
      const { items, implicitParent, main, selected, onToggle, onSelectOnly, collapsed, setCollapsed, disabled, leafName } = props
      const forest = buildForest(items, implicitParent === undefined ? null : implicitParent)
      const selectedRef = useRef(selected)
      selectedRef.current = selected
      const hasMain = main !== null && main !== undefined && implicitParent !== undefined && implicitParent !== null
      const mainNode = hasMain
        ? { id: implicitParent, entry: { id: implicitParent, title: main, kind: 'root' }, children: forest }
        : undefined
      const allIds = mainNode === undefined ? items.map((entry) => entry.id) : subtreeIds(mainNode)

      /** A click toggles only this node; it never touches its descendants. */
      const toggleOnly = (node) => {
        onToggle([node.id], !selectedRef.current.has(node.id))
      }

      /** The single-conversation box of one node: blank unless the node itself is selected. */
      const boxFor = (node) => h(SelectionBox, {
        key: 'box',
        state: singleStateOf(node, selected),
        disabled: disabled === true,
        onClick: () => {
          if (disabled === true) return
          toggleOnly(node)
        },
      })

      /** The whole-family box is red only when every node is selected; anything else is blank. */
      const allState = allIds.length > 0 && allIds.every((id) => selected.has(id)) ? 'all' : 'none'

      const toggleAll = () => {
        const current = selectedRef.current
        const all = allIds.every((id) => current.has(id))
        if (all) onToggle(allIds, false)
        else onToggle(allIds, true)
      }

      /** The caret of one row or block, or the empty column a leaf keeps. */
      const caret = (collapseKey, hasChildren, isCollapsed) => (hasChildren
        ? h('button', {
          type: 'button',
          key: 'caret',
          className: 'dsd-caret',
          'aria-expanded': !isCollapsed,
          onClick: (event) => {
            event.preventDefault()
            event.stopPropagation()
            setCollapsed((previous) => ({ ...previous, [collapseKey]: !isCollapsed }))
          },
          children: isCollapsed ? '▸' : '▾',
        })
        : h('span', { className: 'dsd-caret dsd-caretLeaf', key: 'caret', 'aria-hidden': true }))

      /** The badges one row carries: what that Session is doing right now. */
      const badgesOf = (entry) => {
        const busy = activityOf(entry)
        return [
          ...busy.map((item) => item.label),
          ...(busy.length === 0 && entry.running === true ? [t('dialog.itemRunning')] : []),
          ...(entry.open === true ? [t('dialog.itemOpen')] : []),
        ]
      }

      /**
       * One row's right-hand figures: the token total it owns, when it last ran,
       * and the folder button that opens its own directory.
       *
       * The button sits outside the row's <label>, so pressing it opens the
       * folder instead of toggling the row's checkbox. A node the Host could not
       * locate keeps the button disabled, with the reason as its tooltip, rather
       * than offering an action that would fail.
       */
      const figuresOf = (usage, directory, sessionId, familyUsage) => {
        // The bulk dialog draws the same tree without usage or directories: a row
        // that has neither keeps the plain shape instead of a column of zeros and
        // a dead button.
        if ((usage === null || usage === undefined) && (directory === null || directory === undefined)) return null
        const available = directory?.available === true
        const own = usage?.totalTokens ?? 0
        const branch = familyUsage?.totalTokens ?? 0
        const hasBranch = familyUsage !== null && familyUsage !== undefined
        const usageOff = usage?.disabled === true || props.usageDisabled === true
        // The root row carries `own/branch`, so the two quantities can never be
        // read as one; every child row carries its own count alone.
        const tokenText = usageOff ? t('usage.off') : hasBranch ? `${formatTokens(own)}/${formatTokens(branch)}` : formatTokens(own)
        return h('span', { className: 'dsd-figures', key: 'figures' }, [
          usage === null || usage === undefined
            ? null
            : h('span', {
              className: 'dsd-nodeTokens',
              key: 'tokens',
              title: usageOff
                ? t('usage.offHint')
                : hasBranch
                  ? `${t('dialog.selfTotal')}：${formatTokens(own)}\n${t('dialog.familyTotal')}：${formatTokens(branch)}`
                  : `${t('dialog.selfTotal')}：${formatTokens(own)}`,
              children: tokenText,
            }),
          usage?.lastActivityAt
            ? h('span', { className: 'dsd-nodeTime', key: 'time', children: formatMoment(usage.lastActivityAt) })
            : null,
          h('button', {
            type: 'button',
            className: 'dsd-folder',
            key: 'folder',
            disabled: !available,
            title: available ? (directory.path ?? '') : (directory?.reason ?? t('dialog.folderNone')),
            'aria-label': available ? t('dialog.folder') : t('dialog.folderNone'),
            onClick: (event) => {
              event.preventDefault()
              event.stopPropagation()
              if (available && typeof props.onOpenDirectory === 'function') props.onOpenDirectory(sessionId)
            },
          }, folderGlyph(14)),
        ])
      }

      /**
       * One Session row and, under it, its own children as a real nested
       * subtree: a subagent that spawned its own subagent sits one level deeper,
       * a fork's children hang under the fork. The level comes from the Host's
       * `parentId` chain alone, never from a fixed order of kinds.
       */
      const drawNode = (node, key) => {
        const entry = node.entry
        const isCollapsed = collapsed[node.id] === true
        const hasChildren = node.children.length > 0
        const hints = badgesOf(entry)
        const glyphName = entry.kind === 'subagent' ? 'subagent' : entry.kind === 'root' ? 'session' : 'chat'
        return h('div', { className: 'dsd-branch', key }, [
          h('div', { className: 'dsd-node', key: 'row' }, [
            caret(node.id, hasChildren, isCollapsed),
            boxFor(node),
            h('label', { className: 'dsd-nodeLabel', key: 'label' }, [
              h('span', { className: 'dsd-rowIcon', key: 'glyph', children: treeGlyph(glyphName, 14) }),
              h('span', { className: 'dsd-rowText', key: 'text' }, [
                h('span', {
                  className: 'dsd-rowTitle',
                  key: 'name',
                  children: entry.title === undefined || entry.title === '' ? leafName : entry.title,
                }),
              ]),
            ]),
            hints.length === 0
              ? null
              : h('span', { className: 'dsd-badge', key: 'badge', children: hints.join(' · ') }),
            figuresOf(entry.usage, entry.directory, entry.id),
          ]),
          isCollapsed || !hasChildren
            ? null
            : h('div', { className: 'dsd-children', key: 'children' }, node.children.map((child) => drawNode(child, child.id))),
        ])
      }

      const mainCollapsed = collapsed['__main__'] === true
      return h('div', { className: 'dsd-tree' }, [
        hasMain
          ? h('div', { className: 'dsd-selectAll', key: 'selectAll' }, [
            h(SelectionBox, {
              key: 'box',
              state: allState,
              disabled: disabled === true,
              onClick: () => {
                if (disabled === true) return
                toggleAll()
              },
            }),
            h('span', { key: 'label', children: t('dialog.selectAllFamily') }),
          ])
          : null,
        hasMain
          ? h('div', { className: 'dsd-node dsd-nodeMain', key: 'main' }, [
            caret('__main__', forest.length > 0, mainCollapsed),
            boxFor(mainNode),
            h('label', { className: 'dsd-nodeLabel', key: 'label' }, [
              h('span', { className: 'dsd-rowIcon', key: 'glyph', children: treeGlyph('session', 14) }),
              h('span', { className: 'dsd-rowText', key: 'text' }, [
                h('span', {
                  className: 'dsd-rowTitle dsd-mainTitle',
                  key: 'name',
                  children: t('dialog.mainRow', { title: main }),
                }),
              ]),
            ]),
            figuresOf(props.mainUsage, props.mainDirectory, props.mainSessionId, props.mainFamilyUsage),
          ])
          : null,
        // The first level is a child list too, so the connector line starts
        // under the root row the way the reference layout draws it.
        hasMain && mainCollapsed
          ? null
          : h('div', { className: 'dsd-children dsd-childrenRoot', key: 'roots' }, forest.map((node) => drawNode(node, node.id))),
      ])
    }

    /**
     * The `shell.overlay` seat: the bulk dialog, opened from the search-adjacent icon.
     *
     * Rows are grouped by Workspace and listed flat inside each group, the way the
     * sidebar shows them, with parents before their children. The nesting is read
     * from the indentation alone: a row sits one step deeper for each ancestor
     * between it and the top of its family, so a mixed list still shows which row
     * is a child and which is a parent. Ticking a parent takes its whole family
     * with it, and a child can be taken back off that family, which is the same
     * choice the single Session dialog offers.
     */
    /** How many top-level family rows one page renders. */
    const BULK_PAGE_SIZE = 40

    /**
     * The batch management surface.
     *
     * Layout follows the reference: a corpus card (Session count, total tokens,
     * global hit rate, three-way bar), then a searchable and sortable list, then
     * a fixed action bar. Every number comes from the Host; this component only
     * groups, sorts and draws.
     *
     * A row shows its own usage. A row that has children shows `own/branch`,
     * the family total after a slash, so the two quantities never read as one.
     * Forked conversations are roots of their own with the parent named under
     * them; subagents stay folded into their parent's row until it is expanded.
     */
    function BulkDeleteDialog() {
      const open = useSyncExternalStore(subscribeBulk, getBulkOpen)
      const [state, setState] = useState({ phase: 'idle', catalog: null, error: null, busy: false })
      const [selected, setSelected] = useState(null)
      const [expanded, setExpanded] = useState({})
      const [query, setQuery] = useState('')
      const [sort, setSort] = useState('recent')
      const [kindFilter, setKindFilter] = useState('all')
      const [workspaceFilter, setWorkspaceFilter] = useState('all')
      const [page, setPage] = useState(0)
      const [stop, setStop] = useState(true)
      // 0.8.0: a bulk delete defaults to the Recycle Bin, and may carry a backup.
      const [deleteMode, setDeleteMode] = useState('trash')
      const [backupFirst, setBackupFirst] = useState(false)
      const [confirmAll, setConfirmAll] = useState(false)
      const [cacheError, setCacheError] = useState(null)
      const [openingCache, setOpeningCache] = useState(false)
      const [summaryCollapsed, setSummaryCollapsed] = useState(readSummaryCollapsed)
      const usageOn = useSyncExternalStore(subscribeUsage, getUsageEnabled)
      const dialog = useRef(null)
      const { single, double } = useDeferredToggle()
      const picked = selected ?? new Set()
      const pickedRef = useRef(picked)
      pickedRef.current = picked

      const close = useCallback(() => {
        setState((previous) => (previous.busy
          ? previous
          : { phase: 'idle', catalog: null, error: null, busy: false }))
        setSelected(null)
        setExpanded({})
        setQuery('')
        setSort('recent')
        setKindFilter('all')
        setWorkspaceFilter('all')
        setPage(0)
        setConfirmAll(false)
        setBulkOpen(false)
      }, [])


      // The list is re-read on every open: a batch view is only true for the
      // moment it was read, and the sidebar may have changed in between.
      //
      // The rows are asked for twice on purpose. The first request skips every
      // usage fold, so the dialog opens on the list immediately; only then does
      // a second request fold the logs and swap the usage in. A page open never
      // waits on two hundred logs, which is what it used to do.
      useEffect(() => {
        if (!open) return undefined
        let cancelled = false
        setState({ phase: 'loading', catalog: null, error: null, busy: false })
        setSelected(new Set())
        setExpanded({})
        setPage(0)
        setConfirmAll(false)
        setCacheError(null)
        fetchCatalog(false).then(
          (catalog) => {
            if (cancelled) return
            setState({ phase: 'ready', catalog, error: null, busy: false })
            if (!usageOn) return
            // The numbers arrive as one follow-up answer and replace the rows in
            // place; a failure here leaves the list usable without them.
            fetchCatalog(true).then(
              (withUsage) => {
                if (cancelled) return
                setState((previous) => (previous.catalog === null
                  ? previous
                  : { ...previous, catalog: withUsage }))
              },
              () => {},
            )
          },
          (reason) => {
            if (cancelled) return
            setState({
              phase: 'ready',
              catalog: null,
              error: reason instanceof Error ? reason.message : String(reason),
              busy: false,
            })
          },
        )
        return () => {
          cancelled = true
        }
      }, [open, usageOn])

      useEffect(() => {
        if (!open) return undefined
        const onKeyDown = (event) => {
          if (event.key === 'Escape') close()
        }
        window.addEventListener('keydown', onKeyDown, true)
        return () => window.removeEventListener('keydown', onKeyDown, true)
      }, [open, close])

      useEffect(() => {
        if (open) dialog.current?.focus()
      }, [open])

      const catalog = state.catalog
      const summary = catalog?.summary ?? null
      const busy = state.busy

      const flatRows = React.useMemo(() => {
        const out = []
        for (const group of catalog?.workspaces ?? []) {
          for (const entry of group.sessions ?? []) {
            out.push({
              ...entry,
              workspaceKey: group.key,
              workspaceId: group.workspaceId ?? null,
              workspaceTitle: group.title ?? '',
            })
          }
        }
        return out
      }, [catalog])

      // The family forest used for drawing: a fork is a root of its own, a
      // subagent hangs under whatever spawned it.
      const forest = React.useMemo(() => {
        const byId = new Map(flatRows.map((entry) => [entry.id, { id: entry.id, entry, children: [] }]))
        const roots = []
        for (const node of byId.values()) {
          const parentId = node.entry.parentId
          const parent = typeof parentId === 'string' && parentId !== node.entry.id ? byId.get(parentId) : undefined
          if (parent === undefined) roots.push(node)
          else parent.children.push(node)
        }
        // A hand-edited header cycle would otherwise leave a whole family
        // unreachable; anything the walk cannot reach becomes a root.
        const reached = new Set()
        const mark = (node) => {
          if (reached.has(node.entry.id)) return
          reached.add(node.entry.id)
          for (const child of node.children) mark(child)
        }
        for (const root of roots) mark(root)
        for (const node of byId.values()) {
          if (reached.has(node.entry.id)) continue
          roots.push(node)
          mark(node)
        }
        return { byId, roots }
      }, [flatRows])

      if (!open) return null

      /** Every descendant node of one node, depth first. */
      const descendantsOf = (node) => {
        const out = []
        const walk = (current) => {
          for (const child of current.children) {
            out.push(child)
            walk(child)
          }
        }
        walk(node)
        return out
      }

      const needle = query.trim().toLowerCase()
      const kindOk = (entry) => {
        if (kindFilter === 'all') return true
        if (kindFilter === 'archived') return entry.archived === true
        if (kindFilter === 'unarchived') return entry.archived !== true
        return entry.kind === kindFilter
      }
      const workspaceOk = (entry) => workspaceFilter === 'all' || String(entry.workspaceId ?? '') === workspaceFilter
      const textOk = (entry) => needle === '' || String(entry.title ?? '').toLowerCase().includes(needle)
      const selfOk = (entry) => kindOk(entry) && workspaceOk(entry) && textOk(entry)

      const matchMemo = new Map()
      const hasMatch = (node) => {
        const id = node.entry.id
        if (matchMemo.has(id)) return matchMemo.get(id)
        let matched = selfOk(node.entry)
        if (!matched) for (const child of node.children) if (hasMatch(child)) { matched = true; break }
        matchMemo.set(id, matched)
        return matched
      }

      const compare = (left, right) => {
        const a = left.entry
        const b = right.entry
        const deletedA = a.deleted === true ? 1 : 0
        const deletedB = b.deleted === true ? 1 : 0
        if (deletedA !== deletedB) return deletedB - deletedA
        if (sort === 'tokens') return (b.usage?.totalTokens ?? 0) - (a.usage?.totalTokens ?? 0)
        if (sort === 'hit') return (b.usage?.hitRate ?? 0) - (a.usage?.hitRate ?? 0)
        return (b.usage?.lastActivityAt ?? 0) - (a.usage?.lastActivityAt ?? 0)
      }

      const matchedRoots = [...forest.roots].filter(hasMatch).sort(compare)
      const totalPages = Math.max(1, Math.ceil(matchedRoots.length / BULK_PAGE_SIZE))
      const currentPage = Math.min(page, totalPages - 1)
      const pageRoots = matchedRoots.slice(currentPage * BULK_PAGE_SIZE, currentPage * BULK_PAGE_SIZE + BULK_PAGE_SIZE)

      // A page is a family slice: a root is followed by the children the user
      // expanded, so an expanded family is never cut in half by a page boundary.
      const visible = []
      const walk = (node, depth) => {
        if (!hasMatch(node)) return
        visible.push({ node, depth })
        const isOpen = expanded[node.entry.id] !== undefined ? expanded[node.entry.id] : depth <= 1
        if (!isOpen) return
        for (const child of [...node.children].sort(compare)) walk(child, depth + 1)
      }
      for (const root of pageRoots) walk(root, 0)

      /** One nested family branch, drawn as the same tree the single dialog uses. */
      const drawBranch = (node, depth) => {
        const isOpen = expanded[node.entry.id] !== undefined ? expanded[node.entry.id] : depth <= 1
        const children = [...node.children].sort(compare).filter(hasMatch)
        return h('div', { className: 'dsd-branch', key: node.entry.id }, [
          row({ node, depth }),
          isOpen && children.length > 0
            ? h('div', { className: 'dsd-children dsd-bulkChildren', key: 'children' },
              children.map((child) => drawBranch(child, depth + 1)))
            : null,
        ])
      }

      // A stale row has no persisted Session left: it cannot be deleted, so it
      // is never part of a selection.
      const selectableIds = visible
        .filter((entry) => entry.node.entry.stale !== true && entry.node.entry.deleted !== true)
        .map((entry) => entry.node.entry.id)
      const chosenVisible = selectableIds.filter((id) => picked.has(id)).length
      const allVisibleChosen = selectableIds.length > 0 && chosenVisible === selectableIds.length

      const setMany = (ids, on) => {
        setSelected((previous) => {
          const next = new Set(previous ?? new Set())
          for (const id of ids) {
            if (on) next.add(id)
            else next.delete(id)
          }
          return next
        })
      }

      const selectOnly = (id, ids) => {
        setSelected((previous) => {
          const next = new Set(previous ?? new Set())
          for (const x of ids) next.delete(x)
          next.add(id)
          return next
        })
      }

      const toggleNode = (node) => {
        if (node.entry.stale === true || node.entry.deleted === true) return
        const ids = [node.entry.id, ...descendantsOf(node).map((child) => child.entry.id)]
        const state = singleStateOf(node, pickedRef.current)
        if (node.children.length > 0) {
          if (state === 'all') setMany(ids, false)
          else setMany(ids, true)
        } else {
          setMany([node.entry.id], state === 'none')
        }
      }

      const toggleOnly = (node) => {
        if (node.entry.stale === true || node.entry.deleted === true) return
        const id = node.entry.id
        // Double click toggles only this node; its descendants keep their state.
        setMany([id], !pickedRef.current.has(id))
      }

      const toggleExpand = (id, nextOpen) => {
        setExpanded((previous) => ({ ...previous, [id]: nextOpen }))
      }

      /** The batch body: each ticked root carries the descendants also ticked. */
      const buildRoots = () => {
        const roots = []
        const collect = (node, underChosen) => {
          const on = picked.has(node.entry.id) && node.entry.stale !== true
          if (on && !underChosen) {
            roots.push({
              sessionId: node.entry.id,
              descendants: descendantsOf(node).map((child) => child.entry.id).filter((id) => picked.has(id)),
            })
          }
          for (const child of node.children) collect(child, underChosen || on)
        }
        for (const root of forest.roots) collect(root, false)
        return roots
      }

      const runDelete = (roots) => {
        if (busy || roots.length === 0) return
        setState((previous) => ({ ...previous, busy: true, error: null }))
        deleteBatch(roots, stop, true, deleteMode, backupFirst).then(
          (payload) => {
            const failed = Array.isArray(payload?.failed) ? payload.failed : []
            if (failed.length === 0) {
              setSelected(null)
              setState({ phase: 'idle', catalog: null, error: null, busy: false })
              setBulkOpen(false)
              return
            }
            const failedIds = new Set(failed.map((entry) => entry.sessionId))
            setSelected(() => new Set(flatRows.filter((entry) => failedIds.has(entry.id)).map((entry) => entry.id)))
            setState((previous) => ({
              ...previous,
              busy: false,
              error: `${t('batch.deletePartial', { n: failed.length })} ${failed.map((entry) => entry.message).join(' / ')}`,
            }))
          },
          (reason) => {
            const failed = Array.isArray(reason?.failed) ? reason.failed : []
            const removed = Array.isArray(reason?.removed) ? reason.removed : null
            setState((previous) => ({
              ...previous,
              busy: false,
              errorKind: 'delete',
              error: reason instanceof Error ? reason.message : String(reason),
            }))
            if (removed !== null && removed.length > 0) {
              // Some roots went through: re-read so the gone rows leave the
              // tree, and keep only the failures ticked.
              fetchCatalog().then(
                (catalog) => {
                  setState((previous) => ({ ...previous, catalog }))
                  setSelected(() => new Set(failed.map((entry) => entry.sessionId)))
                },
                () => setSelected(() => new Set(failed.map((entry) => entry.sessionId))),
              )
            } else if (failed.length > 0) {
              setSelected(() => new Set(failed.map((entry) => entry.sessionId)))
            }
          },
        )
      }

      const openCache = () => {
        setOpeningCache(true)
        setCacheError(null)
        openCacheDirectory().then(
          () => setOpeningCache(false),
          (reason) => {
            setOpeningCache(false)
            setCacheError(reason instanceof Error ? reason.message : String(reason))
          },
        )
      }

      const workspaceChoices = [...new Map(flatRows.map((entry) => [String(entry.workspaceId ?? 'none'), entry])).entries()]
        .map(([key, entry]) => ({ key, title: entry.workspaceTitle === '' ? t('batch.ungrouped') : entry.workspaceTitle }))

      const row = ({ node, depth }) => {
        const entry = node.entry
        const id = entry.id
        const isOpen = expanded[id] !== undefined ? expanded[id] : depth <= 1
        const hasChildren = node.children.length > 0
        const usage = entry.usage
        const usageOff = usage?.disabled === true
        const own = usage?.totalTokens ?? 0
        const branch = entry.familyUsage?.totalTokens ?? 0
        const hasBranch = entry.kind === 'root' && entry.familyUsage !== null && entry.familyUsage !== undefined
        const parent = typeof entry.parentId === 'string' ? forest.byId.get(entry.parentId) : undefined
        const glyphName = entry.deleted === true ? 'trash' : entry.kind === 'subagent' ? 'subagent' : entry.kind === 'derived' ? 'chat' : 'session'
        const available = entry.directory?.available === true
        const stale = entry.stale === true
        const deleted = entry.deleted === true
        return h('div', {
          className: `dsd-bulkRow${depth > 0 ? ' dsd-bulkRowChild' : ''}${deleted ? ' dsd-bulkRowDeleted' : ''}`,
          key: id,
        }, [
          h('button', {
            type: 'button',
            className: `dsd-caret${hasChildren ? '' : ' dsd-caretLeaf'}`,
            key: 'caret',
            disabled: !hasChildren,
            'aria-expanded': hasChildren ? isOpen : undefined,
            'aria-label': isOpen ? '收起' : '展开',
            onClick: (event) => {
              event.preventDefault()
              event.stopPropagation()
              if (hasChildren) toggleExpand(id, !isOpen)
            },
            children: hasChildren ? (isOpen ? '▾' : '▸') : '',
          }),
          h(SelectionBox, {
            key: 'box',
            state: stale || deleted ? 'none' : singleStateOf(node, picked),
            disabled: busy || stale || deleted,
            title: deleted ? '这个父会话已经被删除，只作为结构显示，不能选择。' : stale ? t('batch.staleHint') : undefined,
            onClick: () => {
              if (busy || stale || deleted) return
              single(id, () => toggleNode(node))
            },
            onDoubleClick: () => {
              if (busy || stale || deleted) return
              double(id, () => toggleOnly(node))
            },
          }),
          h('span', { className: 'dsd-rowIcon', key: 'icon', children: treeGlyph(glyphName, 14) }),
          h('div', { className: 'dsd-bulkName', key: 'name' }, [
            h('span', {
              className: 'dsd-bulkTitle',
              key: 'title',
              title: entry.title ?? '',
              children: entry.title === undefined || entry.title === '' ? t('batch.untitled') : entry.title,
            }),
            deleted
              ? null
              : stale
                ? h('span', { className: 'dsd-bulkOwner dsd-stale', key: 'stale', children: t('batch.stale') })
                : entry.kind === 'derived' && parent !== undefined
                  ? h('span', { className: 'dsd-bulkOwner', key: 'owner', children: `所属：${parent.entry.title ?? t('batch.untitled')}` })
                  : null,
          ]),
          h('div', { className: 'dsd-bulkUsage', key: 'tokens' }, [
            h('span', {
              className: 'dsd-bulkTokens',
              key: 'tokens',
              title: usageOff
                ? t('usage.offHint')
                : hasBranch ? `本会话自身：${formatTokens(own)}\n会话家族：${formatTokens(branch)}` : `本会话自身：${formatTokens(own)}`,
              children: usageOff
                ? t('usage.off')
                : hasBranch ? `${formatTokens(own)}/${formatTokens(branch)}` : formatTokens(own),
            }),
            entry.archived === true
              ? h('span', { className: 'dsd-bulkArchived', key: 'archived', children: t('batch.archivedTag') })
              : null,
          ]),
          h('span', {
            className: 'dsd-bulkTime',
            key: 'time',
            children: usage?.lastActivityAt ? formatMoment(usage.lastActivityAt) : '',
          }),
          h('button', {
            type: 'button',
            className: 'dsd-folder',
            key: 'folder',
            disabled: !available,
            title: available ? (entry.directory.path ?? '') : (entry.directory?.reason ?? t('dialog.folderNone')),
            'aria-label': t('dialog.folder'),
            onClick: () => {
              if (!available) return
              openSessionDirectory(id).catch((reason) => {
                setCacheError(reason instanceof Error ? reason.message : String(reason))
              })
            },
          }, folderGlyph(14)),
        ])
      }

      const cacheUsage = {
        cacheReadInputTokens: summary?.cacheReadInputTokens ?? 0,
        cacheMissInputTokens: summary?.cacheMissInputTokens ?? 0,
        cacheWriteTokens: summary?.cacheWriteTokens ?? 0,
        outputTokens: summary?.outputTokens ?? 0,
        totalTokens: summary?.tokens ?? 0,
      }

      return h('div', {
        className: 'dsd-overlay',
        role: 'presentation',
        onKeyDownCapture: (event) => {
          if (event.key === 'Escape') {
            event.stopPropagation()
            close()
          }
        },
      }, [
        h('div', { className: 'dsd-mask', key: 'mask', 'aria-hidden': true, onClick: close }),
        h('div', {
          className: 'dsd-dialog dsd-dialogWide dsd-dialogBulk',
          key: 'dialog',
          ref: dialog,
          tabIndex: -1,
          role: 'dialog',
          'aria-modal': 'true',
          'aria-label': t('batch.title'),
        }, [
          h('div', { className: 'dsd-head', key: 'head' }, [
            h('span', { className: 'dsd-headIcon', key: 'icon', 'aria-hidden': true, children: treeGlyph('trash', 18) }),
            h('h2', { className: 'dsd-title', key: 'title', children: t('batch.title') }),
            h('button', {
              type: 'button',
              className: 'dsd-close',
              key: 'close',
              'aria-label': t('batch.cancel'),
              onClick: close,
              children: '×',
            }),
          ]),

          // 0.8.1: the bulk pane no longer shows a corpus token total. The
          // "Usage & size" tab owns those numbers, and the list keeps the room.

          h('p', { className: 'dsd-tip', key: 'tip', children: t('batch.tip') }),
          summary !== null && (summary.stale ?? 0) > 0
            ? h('p', { className: 'dsd-noteHint', key: 'staleNote', children: t('batch.staleCount', { n: summary.stale }) })
            : null,

          // Toolbar: search, sort, filters, select-all.
          h('div', { className: 'dsd-bulkTools', key: 'tools' }, [
            h('input', {
              type: 'search',
              className: 'dsd-input',
              key: 'search',
              value: query,
              placeholder: t('batch.search'),
              'aria-label': t('batch.search'),
              onChange: (event) => { setQuery(event.target.value); setPage(0) },
            }),
            h(SelectBox, {
              key: 'sort',
              value: sort,
              ariaLabel: t('batch.sort'),
              options: [
                { value: 'recent', label: t('batch.sortRecent') },
                { value: 'tokens', label: t('batch.sortTokens') },
                { value: 'hit', label: t('batch.sortHit') },
              ],
              onChange: (next) => { setSort(next); setPage(0) },
            }),
            h(SelectBox, {
              key: 'kind',
              value: kindFilter,
              ariaLabel: t('batch.filterKind'),
              options: [
                { value: 'all', label: t('batch.filterAllKinds') },
                { value: 'archived', label: t('batch.kindArchived') },
                { value: 'unarchived', label: t('batch.kindUnarchived') },
                { value: 'root', label: t('batch.kindRoot') },
                { value: 'derived', label: t('batch.kindDerived') },
              ],
              onChange: (next) => { setKindFilter(next); setPage(0) },
            }),
            h(SelectBox, {
              key: 'ws',
              value: workspaceFilter,
              ariaLabel: t('batch.filterWorkspace'),
              options: [
                { value: 'all', label: t('batch.filterAllWorkspaces') },
                ...workspaceChoices.map((choice) => ({ value: choice.key, label: choice.title })),
              ],
              onChange: (next) => { setWorkspaceFilter(next); setPage(0) },
            }),
            h('label', { className: 'dsd-bulkMaster', key: 'master' }, [
              h('input', {
                type: 'checkbox',
                className: 'dsd-check',
                checked: allVisibleChosen,
                disabled: busy || selectableIds.length === 0,
                ref: (node) => { if (node !== null) node.indeterminate = chosenVisible > 0 && !allVisibleChosen },
                onChange: () => setMany(selectableIds, !allVisibleChosen),
              }),
              h('span', { children: t('batch.selectPage', { n: selectableIds.length }) }),
            ]),

          ]),

          state.phase === 'loading'
            ? h('p', { className: 'dsd-note', key: 'loading', children: t('batch.loading') })
            : null,
          state.error === null
            ? null
            : h('p', { className: 'dsd-error', key: 'error', children: `${t(state.errorKind === 'delete' ? 'batch.deleteFailed' : 'batch.failed')}：${state.error}` }),
          state.phase === 'ready' && catalog === null && state.error === null
            ? h('p', { className: 'dsd-note', key: 'unknown', children: t('batch.unknown') })
            : null,
          state.phase === 'ready' && catalog !== null && visible.length === 0
            ? h('p', { className: 'dsd-note', key: 'empty', children: t('batch.empty') })
            : null,

          h('div', { className: 'dsd-bulkList', key: 'list', role: 'group', 'aria-label': t('batch.region') },
            pageRoots.map((root) => h('div', { className: 'dsd-bulkBlock', key: `block-${root.entry.id}` }, [
              drawBranch(root, 0),
            ]))),

          forest.roots.some((root) => picked.has(root.entry.id)
            && descendantsOf(root).some((child) => !picked.has(child.entry.id)))
            ? h('p', { className: 'dsd-note dsd-warnNote', key: 'orphan', children: t('batch.orphanWarning') })
            : null,

          totalPages > 1
            ? h('div', { className: 'dsd-bulkPager', key: 'pager' }, [
              h('button', {
                type: 'button',
                className: 'dsd-button dsd-link',
                key: 'prev',
                disabled: currentPage === 0,
                onClick: () => setPage(Math.max(0, currentPage - 1)),
                children: t('batch.prevPage'),
              }),
              h('span', { key: 'info', children: t('batch.pageInfo', { page: currentPage + 1, pages: totalPages }) }),
              h('button', {
                type: 'button',
                className: 'dsd-button dsd-link',
                key: 'next',
                disabled: currentPage >= totalPages - 1,
                onClick: () => setPage(Math.min(totalPages - 1, currentPage + 1)),
                children: t('batch.nextPage'),
              }),
            ])
            : null,

          cacheError === null
            ? null
            : h('p', { className: 'dsd-error', key: 'cacheError', children: cacheError }),

          // The fixed action bar.
          h('div', { className: 'dsd-footer dsd-bulkFooter', key: 'footer' }, [
            h('div', { className: 'dsd-bulkLeft', key: 'left' }, [
              h('button', {
                type: 'button',
                className: 'dsd-button dsd-outline dsd-btnSm',
                key: 'openCache',
                disabled: busy || openingCache,
                onClick: openCache,
                children: [
                  h('span', { className: 'dsd-ghostIcon', key: 'icon', children: folderGlyph(13) }),
                  t('batch.openCache'),
                ],
              }),
              h(UsageSwitch, { key: 'usage', compact: true }),
              h('label', { className: 'dsd-row dsd-bulkStop', key: 'mode' }, [
                h('span', { className: 'dsd-rowText', key: 'label', children: t('dialog.mode') }),
                h(SelectBox, {
                  key: 'select',
                  className: 'dsd-selectSm',
                  value: deleteMode,
                  disabled: busy,
                  options: [
                    { value: 'trash', label: t('batch.modeTrash') },
                    { value: 'permanent', label: t('batch.modePermanent') },
                  ],
                  onChange: (next) => setDeleteMode(next === 'permanent' ? 'permanent' : 'trash'),
                }),
              ]),
              h('label', { className: 'dsd-row dsd-bulkStop', key: 'backup' }, [
                h('input', {
                  type: 'checkbox',
                  key: 'box',
                  className: 'dsd-check',
                  checked: backupFirst,
                  disabled: busy,
                  onChange: () => setBackupFirst((previous) => !previous),
                }),
                h('span', { className: 'dsd-rowText', key: 'text', children: t('batch.backup') }),
              ]),
              h('label', { className: 'dsd-row dsd-stopRow dsd-bulkStop', key: 'stop' }, [
                h('input', {
                  type: 'checkbox',
                  key: 'box',
                  className: 'dsd-check',
                  checked: stop,
                  disabled: busy,
                  onChange: () => setStop((previous) => !previous),
                }),
                h('span', { className: 'dsd-rowText', key: 'text', children: t('batch.stoppingNote') }),
              ]),
            ]),
            h('div', { className: 'dsd-bulkRight', key: 'right' }, [
              h('button', {
                type: 'button',
                className: 'dsd-button dsd-outline',
                key: 'cancel',
                disabled: busy,
                onClick: close,
                children: t('batch.cancel'),
              }),
              h('button', {
                type: 'button',
                className: 'dsd-button dsd-solid dsd-danger',
                key: 'confirm',
                disabled: busy || picked.size === 0,
                onClick: () => runDelete(buildRoots()),
                children: busy
                  ? t('batch.deleting')
                  : picked.size === 0
                    ? t('batch.confirmNone')
                    : stop
                      ? t('batch.confirmStop', { n: picked.size })
                      : t('batch.confirm', { n: picked.size }),
              }),
              h('button', {
                type: 'button',
                className: `dsd-button ${confirmAll ? 'dsd-solid dsd-danger' : 'dsd-outline dsd-dangerText'}`,
                key: 'all',
                disabled: busy || flatRows.length === 0,
                onClick: () => {
                  if (!confirmAll) {
                    setConfirmAll(true)
                    return
                  }
                  const roots = forest.roots.map((root) => ({
                    sessionId: root.entry.id,
                    descendants: descendantsOf(root).map((child) => child.entry.id),
                  }))
                  runDelete(roots)
                },
                children: confirmAll
                  ? t('batch.confirmAll', { n: flatRows.length })
                  : t('batch.deleteAll'),
              }),
            ]),
          ]),
          h('p', { className: 'dsd-bulkNote', key: 'cacheNote', children: t('usage.cacheNote') }),
        ]),
      ])
    }

    // ---- the bulk workspace inside the Session Manager ----------------------
    /**
     * The merged bulk-delete workspace.
     *
     * One pane instead of two: the project directories are collapsible groups,
     * each group holds its real family tree, and the search / sort / kind filter
     * / refresh controls sit above both. The selection, tree building, paging
     * and deletion all reuse the logic the bulk dialog already had; the only new
     * data path is the session index, which this pane reads instead of asking
     * the Host to fold every log on open.
     *
     * Refresh policy: the index is read from disk. A missing index, or one older
     * than two hours (or from another day), triggers an automatic refresh once,
     * with the button reading 「刷新中」 and disabled so two tasks cannot write
     * the file at once. A fresh index is drawn immediately.
     */
    function BulkWorkspace() {
      const [state, setState] = useState({ phase: 'loading', index: null, error: null, busy: false, refreshing: false })
      const [selected, setSelected] = useState(null)
      const [expanded, setExpanded] = useState({})
      const [expandedWorkspaces, setExpandedWorkspaces] = useState({})
      const [query, setQuery] = useState('')
      const [sort, setSort] = useState('recent')
      const [kindFilter, setKindFilter] = useState('all')
      const [workspaceFilter, setWorkspaceFilter] = useState('all')
      const [stop, setStop] = useState(true)
      const [deleteMode, setDeleteMode] = useState('trash')
      const [backupFirst, setBackupFirst] = useState(false)
      const [confirmAll, setConfirmAll] = useState(false)
      const [cacheError, setCacheError] = useState(null)
      const [openingCache, setOpeningCache] = useState(false)
      const { single, double } = useDeferredToggle()
      const picked = selected ?? new Set()
      const pickedRef = useRef(picked)
      pickedRef.current = picked

      /** Whether the stored index needs a refresh: missing, from another day, or older than two hours. */
      const needsRefresh = (index) => {
        if (index === null || typeof index !== 'object') return true
        const at = index.lastRefreshAt ?? index.generatedAt ?? 0
        if (at <= 0) return true
        const now = Date.now()
        const sameDay = new Date(at).toDateString() === new Date(now).toDateString()
        if (!sameDay) return true
        return now - at > 2 * 60 * 60 * 1000
      }

      /** Load the index file, refreshing once when it is stale or missing. */
      const loadIndex = useCallback((autoRefresh) => {
        setState((previous) => ({ ...previous, error: null }))
        getJson(INDEX_PATH).then(
          (payload) => {
            if (payload.index !== null && payload.index !== undefined) {
              setState({ phase: 'ready', index: payload.index, error: null, busy: false, refreshing: false })
              if (autoRefresh === true && needsRefresh(payload.index)) refreshNow()
              return
            }
            // Missing or corrupt: the first use must build the index.
            if (autoRefresh === true) refreshNow()
            else setState({ phase: 'ready', index: null, error: null, busy: false, refreshing: false })
          },
          (reason) => setState((previous) => ({
            ...previous,
            phase: 'ready',
            error: reason instanceof Error ? reason.message : String(reason),
          })),
        )
      }, [])

      /** One refresh press: builds the whole index; the button reads 刷新中 and is disabled meanwhile. */
      const refreshNow = useCallback(() => {
        setState((previous) => (previous.refreshing ? previous : { ...previous, refreshing: true, error: null }))
        postJson(INDEX_REFRESH_PATH, {}).then(
          (payload) => {
            setState({ phase: 'ready', index: payload.index, error: null, busy: false, refreshing: false })
          },
          (reason) => setState((previous) => ({
            ...previous,
            refreshing: false,
            error: reason instanceof Error ? reason.message : String(reason),
          })),
        )
      }, [])

      // The pane loads once per mount; a stale index refreshes automatically.
      useEffect(() => {
        loadIndex(true)
      }, [loadIndex])

      // The index rows, shaped the way the bulk logic already reads them.
      const catalog = React.useMemo(() => {
        const index = state.index
        if (index === null || typeof index !== 'object') return null
        const byWorkspace = new Map()
        for (const group of index.workspaces ?? []) {
          byWorkspace.set(String(group.id ?? ''), {
            key: String(group.id ?? `ws-${byWorkspace.size}`),
            workspaceId: String(group.id ?? ''),
            title: group.name ?? '',
            path: group.path ?? '',
            sessions: [],
          })
        }
        const sessions = index.sessions ?? {}
        const entries = Object.values(sessions)
        for (const session of entries) {
          const group = byWorkspace.get(String(session.workspaceId ?? ''))
          if (group === undefined) continue
          group.sessions.push({
            id: session.id,
            workspaceId: String(group.workspaceId ?? ''),
            title: session.name ?? session.id,
            kind: session.type === 'main' ? 'root' : session.type,
            parentId: session.parentId ?? null,
            archived: session.archived === true,
            createdAt: session.createdAt ?? 0,
            updatedAt: session.updatedAt ?? session.createdAt ?? 0,
            open: session.status === 'open',
            running: session.status === 'running',
            usage: {
              totalTokens: session.tokenUsage?.total ?? 0,
              hitRate: session.tokenUsage?.hitRate ?? 0,
              disabled: false,
              lastActivityAt: session.updatedAt ?? session.createdAt ?? 0,
            },
            directory: {
              path: session.directory ?? null,
              available: typeof session.directory === 'string' && session.directory !== '',
            },
            diskBytes: session.diskBytes ?? 0,
            stale: false,
            deleted: false,
          })
        }
        for (const group of byWorkspace.values()) {
          group.sessions.sort((left, right) => (right.updatedAt ?? 0) - (left.updatedAt ?? 0) || left.id.localeCompare(right.id))
        }
        const workspaces = [...byWorkspace.values()]
        return {
          workspaces,
          summary: {
            sessions: entries.length,
            stale: 0,
            usageDisabled: false,
            tokens: entries.reduce((sum, session) => sum + (session.tokenUsage?.total ?? 0), 0),
            hitRate: 0,
          },
          generatedAt: index.generatedAt ?? 0,
          lastRefreshAt: index.lastRefreshAt ?? 0,
          measuredCount: index.measuredCount ?? 0,
          totalDiskBytes: index.totalDiskBytes ?? 0,
        }
      }, [state.index])

      const flatRows = React.useMemo(() => {
        const out = []
        for (const group of catalog?.workspaces ?? []) {
          for (const entry of group.sessions ?? []) {
            out.push({ ...entry, workspaceKey: group.key, workspaceId: group.workspaceId ?? null, workspaceTitle: group.title ?? '' })
          }
        }
        return out
      }, [catalog])

      const forest = React.useMemo(() => {
        const byId = new Map(flatRows.map((entry) => [entry.id, { id: entry.id, entry, children: [] }]))
        const roots = []
        for (const node of byId.values()) {
          const parentId = node.entry.parentId
          const parent = typeof parentId === 'string' && parentId !== node.entry.id ? byId.get(parentId) : undefined
          if (parent === undefined) roots.push(node)
          else parent.children.push(node)
        }
        const reached = new Set()
        const mark = (node) => {
          if (reached.has(node.entry.id)) return
          reached.add(node.entry.id)
          for (const child of node.children) mark(child)
        }
        for (const root of roots) mark(root)
        for (const node of byId.values()) {
          if (reached.has(node.entry.id)) continue
          roots.push(node)
          mark(node)
        }
        return { byId, roots }
      }, [flatRows])

      /** Every descendant node of one node, depth first. */
      const descendantsOf = (node) => {
        const out = []
        const walk = (current) => {
          for (const child of current.children) {
            out.push(child)
            walk(child)
          }
        }
        walk(node)
        return out
      }

      const needle = query.trim().toLowerCase()
      const kindOk = (entry) => {
        if (kindFilter === 'all') return true
        if (kindFilter === 'archived') return entry.archived === true
        if (kindFilter === 'unarchived') return entry.archived !== true
        return entry.kind === kindFilter
      }
      const workspaceOk = (entry) => workspaceFilter === 'all' || String(entry.workspaceId ?? '') === workspaceFilter
      const textOk = (entry) => needle === '' || String(entry.title ?? '').toLowerCase().includes(needle)
      const selfOk = (entry) => kindOk(entry) && workspaceOk(entry) && textOk(entry)

      const matchMemo = new Map()
      const hasMatch = (node) => {
        const id = node.entry.id
        if (matchMemo.has(id)) return matchMemo.get(id)
        let matched = selfOk(node.entry)
        if (!matched) for (const child of node.children) if (hasMatch(child)) { matched = true; break }
        matchMemo.set(id, matched)
        return matched
      }

      const compare = (left, right) => {
        const a = left.entry
        const b = right.entry
        if (sort === 'tokens') return (b.usage?.totalTokens ?? 0) - (a.usage?.totalTokens ?? 0)
        if (sort === 'hit') return (b.usage?.hitRate ?? 0) - (a.usage?.hitRate ?? 0)
        return (b.updatedAt ?? 0) - (a.updatedAt ?? 0)
      }

      // A group is kept when it, or any session inside it, matches.
      const groupHasMatch = (group) => {
        if (needle === '' && kindFilter === 'all' && workspaceFilter === 'all') return true
        return (group.sessions ?? []).some((entry) => kindOk(entry) && workspaceOk(entry) && textOk(entry))
      }

      const matchedGroups = (catalog?.workspaces ?? []).filter(groupHasMatch)
      const groupRoots = new Map()
      for (const group of matchedGroups) {
        const roots = forest.roots.filter((root) => String(root.entry.workspaceId ?? '') === String(group.workspaceId ?? '') || root.entry.workspaceKey === group.key)
        groupRoots.set(group.key, roots.filter(hasMatch).sort(compare))
      }

      const setMany = (ids, on) => {
        setSelected((previous) => {
          const next = new Set(previous ?? new Set())
          for (const id of ids) {
            if (on) next.add(id)
            else next.delete(id)
          }
          return next
        })
      }

      const selectOnly = (id, ids) => {
        setSelected((previous) => {
          const next = new Set(previous ?? new Set())
          for (const x of ids) next.delete(x)
          next.add(id)
          return next
        })
      }

      const toggleNode = (node) => {
        if (node.entry.stale === true || node.entry.deleted === true) return
        const ids = [node.entry.id, ...descendantsOf(node).map((child) => child.entry.id)]
        const state = singleStateOf(node, pickedRef.current)
        if (node.children.length > 0) {
          if (state === 'all') setMany(ids, false)
          else setMany(ids, true)
        } else {
          setMany([node.entry.id], state === 'none')
        }
      }

      const toggleOnly = (node) => {
        if (node.entry.stale === true || node.entry.deleted === true) return
        const id = node.entry.id
        setMany([id], !pickedRef.current.has(id))
      }

      const toggleExpand = (id, nextOpen) => {
        setExpanded((previous) => ({ ...previous, [id]: nextOpen }))
      }

      const toggleWorkspace = (key, nextOpen) => {
        setExpandedWorkspaces((previous) => ({ ...previous, [key]: nextOpen }))
        if (nextOpen) {
          // Opening a group reveals its roots; a search that matched inside it
          // already auto-expanded the ancestors, so this only opens on demand.
        }
      }

      /** The batch body: each ticked root carries the descendants also ticked. */
      const buildRoots = () => {
        const roots = []
        const collect = (node, underChosen) => {
          const on = picked.has(node.entry.id) && node.entry.stale !== true
          if (on && !underChosen) {
            roots.push({
              sessionId: node.entry.id,
              descendants: descendantsOf(node).map((child) => child.entry.id).filter((id) => picked.has(id)),
            })
          }
          for (const child of node.children) collect(child, underChosen || on)
        }
        for (const root of forest.roots) collect(root, false)
        return roots
      }

      const runDelete = (roots) => {
        if (state.busy || roots.length === 0) return
        setState((previous) => ({ ...previous, busy: true, error: null }))
        deleteBatch(roots, stop, true, deleteMode, backupFirst).then(
          (payload) => {
            const failed = Array.isArray(payload?.failed) ? payload.failed : []
            if (failed.length === 0) {
              setSelected(null)
              setState((previous) => ({ ...previous, busy: false, error: null }))
              // Refresh the index so the deleted families leave the tree.
              refreshNow()
              return
            }
            const failedIds = new Set(failed.map((entry) => entry.sessionId))
            setSelected(() => new Set(flatRows.filter((entry) => failedIds.has(entry.id)).map((entry) => entry.id)))
            setState((previous) => ({
              ...previous,
              busy: false,
              error: `${t('batch.deletePartial', { n: failed.length })} ${failed.map((entry) => entry.message).join(' / ')}`,
            }))
          },
          (reason) => {
            setState((previous) => ({
              ...previous,
              busy: false,
              error: reason instanceof Error ? reason.message : String(reason),
            }))
          },
        )
      }

      const openCache = () => {
        setOpeningCache(true)
        setCacheError(null)
        openCacheDirectory().then(
          () => setOpeningCache(false),
          (reason) => {
            setOpeningCache(false)
            setCacheError(reason instanceof Error ? reason.message : String(reason))
          },
        )
      }

      const workspaceChoices = [...new Map(flatRows.map((entry) => [String(entry.workspaceId ?? 'none'), entry])).entries()]
        .map(([key, entry]) => ({ key, title: entry.workspaceTitle === '' ? t('batch.ungrouped') : entry.workspaceTitle }))

      /** One compact session row: caret, box, glyph, name, status, tokens, disk, folder. */
      const row = ({ node, depth }) => {
        const entry = node.entry
        const id = entry.id
        const isOpen = expanded[id] !== undefined ? expanded[id] : depth <= 1
        const hasChildren = node.children.length > 0
        const glyphName = entry.kind === 'subagent' ? 'subagent' : entry.kind === 'derived' ? 'chat' : 'session'
        const badges = [
          ...(entry.running === true ? [t('dialog.itemRunning')] : []),
          ...(entry.open === true ? [t('dialog.itemOpen')] : []),
          ...(entry.archived === true ? [t('batch.archivedTag')] : []),
        ]
        const own = entry.usage?.totalTokens ?? 0
        const familyTokens = subtreeIds(node).reduce((sum, childId) => {
          const child = forest.byId.get(childId)
          return sum + (child?.entry?.usage?.totalTokens ?? 0)
        }, 0)
        const hasBranch = hasChildren || node.children.length > 0

        return h('div', {
          className: 'dsd-bulkNode',
          key: id,
          style: { paddingInlineStart: `${depth * 16}px` },
        }, [
          h('div', { className: 'dsd-bulkNodeRow', key: 'row' }, [
            hasChildren
              ? h('button', {
                type: 'button',
                key: 'caret',
                className: 'dsd-caret dsd-caretSm',
                'aria-expanded': !isOpen,
                onClick: (event) => {
                  event.preventDefault()
                  event.stopPropagation()
                  toggleExpand(id, !isOpen)
                },
                children: isOpen ? '▾' : '▸',
              })
              : h('span', { className: 'dsd-caret dsd-caretLeaf dsd-caretSm', key: 'caret', 'aria-hidden': true }),
            h(SelectionBox, {
              key: 'box',
              state: singleStateOf(node, picked),
              disabled: state.busy,
              // A single click takes the whole family under this row, the way
              // the 0.7.5 bulk list did; a double click takes only this row.
              // The deferred wrappers keep the two apart so a double click
              // never flashes through two single toggles first.
              onClick: () => single(id, () => toggleNode(node)),
              onDoubleClick: () => double(id, () => toggleOnly(node)),
            }),
            h('span', { className: 'dsd-rowIcon', key: 'glyph', children: treeGlyph(glyphName, 13) }),
            h('span', {
              className: 'dsd-bulkNodeTitle',
              key: 'name',
              title: entry.title ?? id,
              children: entry.title === undefined || entry.title === '' ? t('batch.untitled') : entry.title,
            }),
            badges.length === 0
              ? null
              : h('span', { className: 'dsd-badge', key: 'badge', children: badges.join(' · ') }),
            h('span', {
              className: 'dsd-bulkNodeTokens',
              key: 'tokens',
              title: t('dialog.totalTokens'),
              children: hasBranch && familyTokens !== own
                ? `${formatTokens(own)}/${formatTokens(familyTokens)}`
                : formatTokens(own),
            }),
            h('span', {
              className: 'dsd-bulkNodeBytes',
              key: 'bytes',
              children: entry.diskBytes > 0 ? formatBytesText(entry.diskBytes) : '',
            }),
            entry.directory?.available === true
              ? h('button', {
                type: 'button',
                key: 'folder',
                className: 'dsd-folder dsd-folderSm',
                title: t('dialog.openDirectory'),
                onClick: (event) => {
                  event.preventDefault()
                  event.stopPropagation()
                  openSessionDirectory(id).catch(() => {})
                },
                children: folderGlyph(12),
              })
              : null,
          ]),
          isOpen && hasChildren
            ? h('div', { className: 'dsd-bulkChildren', key: 'children' }, [...node.children].sort(compare).map((child) => row({ node: child, depth: depth + 1 })))
            : null,
        ])
      }

      /** One collapsible project group: caret, box, name, count, then its roots. */
      const groupRow = (group) => {
        const roots = groupRoots.get(group.key) ?? []
        const ids = roots.flatMap((root) => subtreeIds(root))
        const groupSelected = ids.filter((id) => picked.has(id))
        const groupState = ids.length > 0 && groupSelected.length === ids.length
          ? 'all'
          : groupSelected.length > 0 ? 'partial' : 'none'
        const isOpen = expandedWorkspaces[group.key] !== undefined
          ? expandedWorkspaces[group.key]
          : true
        const children = isOpen ? roots.map((root) => row({ node: root, depth: 1 })) : null

        return h('div', { className: 'dsd-wsGroup', key: group.key }, [
          h('div', { className: 'dsd-wsGroupHead', key: 'head' }, [
            h('button', {
              type: 'button',
              key: 'caret',
              className: 'dsd-caret',
              'aria-expanded': isOpen,
              onClick: (event) => {
                event.preventDefault()
                event.stopPropagation()
                toggleWorkspace(group.key, !isOpen)
              },
              children: isOpen ? '▾' : '▸',
            }),
            h(SelectionBox, {
              key: 'box',
              state: groupState,
              disabled: state.busy,
              onClick: () => {
                if (groupState === 'all') setMany(ids, false)
                else setMany(ids, true)
              },
            }),
            h('span', { className: 'dsd-wsIcon', key: 'glyph', children: folderGlyph(12) }),
            h('span', {
              className: 'dsd-wsTitle',
              key: 'name',
              title: group.path,
              children: group.title === '' ? t('batch.ungrouped') : group.title,
            }),
            h('span', {
              className: 'dsd-wsCount',
              key: 'count',
              children: t('batch.workspaceCount', { n: ids.length }),
            }),
          ]),
          isOpen && children !== null
            ? h('div', { className: 'dsd-wsBody', key: 'body' }, children)
            : null,
        ])
      }

      const selectableIds = flatRows
        .filter((entry) => entry.stale !== true && entry.deleted !== true)
        .map((entry) => entry.id)
      const chosenCount = selectableIds.filter((id) => picked.has(id)).length
      const allVisibleChosen = selectableIds.length > 0 && chosenCount === selectableIds.length

      return h('div', { className: 'dsd-bulkWorkspace', key: 'bulk' }, [
        // Toolbar: search, sort, kind, workspace, refresh. These act on the
        // groups and trees below.
        h('div', { className: 'dsd-bulkTools dsd-bulkToolsTop', key: 'tools' }, [
          h('input', {
            type: 'search',
            className: 'dsd-input',
            key: 'search',
            value: query,
            placeholder: t('batch.search'),
            'aria-label': t('batch.search'),
            onChange: (event) => setQuery(event.target.value),
          }),
          h(SelectBox, {
            key: 'sort',
            value: sort,
            ariaLabel: t('batch.sort'),
            options: [
              { value: 'recent', label: t('batch.sortRecent') },
              { value: 'tokens', label: t('batch.sortTokens') },
              { value: 'hit', label: t('batch.sortHit') },
            ],
            onChange: (next) => setSort(next),
          }),
          h(SelectBox, {
            key: 'kind',
            value: kindFilter,
            ariaLabel: t('batch.filterKind'),
            options: [
              { value: 'all', label: t('batch.filterAllKinds') },
              { value: 'archived', label: t('batch.kindArchived') },
              { value: 'unarchived', label: t('batch.kindUnarchived') },
              { value: 'root', label: t('batch.kindRoot') },
              { value: 'derived', label: t('batch.kindDerived') },
            ],
            onChange: (next) => setKindFilter(next),
          }),
          h(SelectBox, {
            key: 'ws',
            value: workspaceFilter,
            ariaLabel: t('batch.filterWorkspace'),
            options: [
              { value: 'all', label: t('batch.filterAllWorkspaces') },
              ...workspaceChoices.map((choice) => ({ value: choice.key, label: choice.title })),
            ],
            onChange: (next) => setWorkspaceFilter(next),
          }),
          h('button', {
            type: 'button',
            key: 'refresh',
            className: 'dsd-button dsd-outline dsd-btnSm',
            disabled: state.refreshing,
            onClick: () => refreshNow(),
            children: state.refreshing ? t('batch.refreshing') : t('manage.refresh'),
          }),
          h('label', { className: 'dsd-bulkMaster', key: 'master' }, [
            h(SelectionBox, {
              key: 'box',
              state: allVisibleChosen ? 'all' : chosenCount > 0 ? 'partial' : 'none',
              disabled: state.busy || selectableIds.length === 0,
              onClick: () => {
                if (allVisibleChosen) setMany(selectableIds, false)
                else setMany(selectableIds, true)
              },
            }),
            h('span', { key: 'label', children: t('batch.partial', { m: chosenCount, n: selectableIds.length }) }),
          ]),
        ]),

        // The index status line: age and the "refresh before bulk delete" hint.
        catalog !== null
          ? h('p', {
            className: 'dsd-tip',
            key: 'indexNote',
            children: t('batch.indexNote', {
              time: formatMoment(catalog.lastRefreshAt),
              sessions: catalog.summary.sessions,
              groups: matchedGroups.length,
            }),
          })
          : state.phase === 'loading'
            ? h('p', { className: 'dsd-empty', key: 'loading', children: t('manage.loading') })
            : h('p', { className: 'dsd-empty', key: 'missing', children: t('batch.indexMissing') }),

          state.error === null
            ? null
            : h('p', { className: 'dsd-error', key: 'error', children: state.error }),

        // The collapsible project groups with their trees.
        matchedGroups.length === 0
          ? h('p', { className: 'dsd-empty', key: 'empty', children: t('batch.empty') })
          : h('div', { className: 'dsd-wsList', key: 'groups' }, matchedGroups.map(groupRow)),

        // The fixed bottom action bar.
        h('div', { className: 'dsd-bulkFooter dsd-bulkFooterFix', key: 'footer' }, [
          h('div', { className: 'dsd-bulkLeft', key: 'left' }, [
            h('span', {
              className: 'dsd-manageMeta',
              key: 'count',
              children: t('batch.partial', { m: chosenCount, n: selectableIds.length }),
            }),
            h('button', {
              type: 'button',
              className: 'dsd-button dsd-outline dsd-btnSm',
              key: 'openCache',
              disabled: state.busy || openingCache,
              onClick: openCache,
              children: [
                h('span', { className: 'dsd-ghostIcon', key: 'icon', children: folderGlyph(13) }),
                t('batch.openCache'),
              ],
            }),
            h('label', { className: 'dsd-row dsd-bulkStop', key: 'mode' }, [
              h('span', { className: 'dsd-rowText', key: 'label', children: t('dialog.mode') }),
              h(SelectBox, {
                key: 'select',
                className: 'dsd-selectSm',
                value: deleteMode,
                disabled: state.busy,
                options: [
                  { value: 'trash', label: t('batch.modeTrash') },
                  { value: 'permanent', label: t('batch.modePermanent') },
                ],
                onChange: (next) => setDeleteMode(next === 'permanent' ? 'permanent' : 'trash'),
              }),
            ]),
            h('label', { className: 'dsd-row dsd-bulkStop', key: 'backup' }, [
              h('input', {
                type: 'checkbox',
                key: 'box',
                className: 'dsd-check',
                checked: backupFirst,
                disabled: state.busy,
                onChange: () => setBackupFirst((previous) => !previous),
              }),
              h('span', { className: 'dsd-rowText', key: 'text', children: t('batch.backup') }),
            ]),
            h('label', { className: 'dsd-row dsd-stopRow dsd-bulkStop', key: 'stop' }, [
              h('input', {
                type: 'checkbox',
                key: 'box',
                className: 'dsd-check',
                checked: stop,
                disabled: state.busy,
                onChange: () => setStop((previous) => !previous),
              }),
              h('span', { className: 'dsd-rowText', key: 'text', children: t('batch.stoppingNote') }),
            ]),
          ]),
          h('div', { className: 'dsd-bulkRight', key: 'right' }, [
            h('button', {
              type: 'button',
              className: 'dsd-button dsd-outline',
              key: 'cancel',
              disabled: state.busy,
              onClick: () => setSelected(null),
              children: t('batch.cancel'),
            }),
            h('button', {
              type: 'button',
              className: 'dsd-button dsd-solid dsd-danger',
              key: 'confirm',
              disabled: state.busy || chosenCount === 0,
              onClick: () => runDelete(buildRoots()),
              children: state.busy
                ? t('batch.deleting')
                : chosenCount === 0
                  ? t('batch.confirmNone')
                  : stop
                    ? t('batch.confirmStop', { n: chosenCount })
                    : t('batch.confirm', { n: chosenCount }),
            }),
            h('button', {
              type: 'button',
              className: `dsd-button ${confirmAll ? 'dsd-solid dsd-danger' : 'dsd-outline dsd-dangerText'}`,
              key: 'all',
              disabled: state.busy || selectableIds.length === 0,
              onClick: () => {
                if (!confirmAll) {
                  setConfirmAll(true)
                  return
                }
                const roots = forest.roots.map((root) => ({
                  sessionId: root.entry.id,
                  descendants: descendantsOf(root).map((child) => child.entry.id),
                }))
                runDelete(roots)
              },
              children: confirmAll
                ? t('batch.confirmAll', { n: selectableIds.length })
                : t('batch.deleteAll'),
            }),
          ]),
        ]),
        cacheError === null ? null : h('p', { className: 'dsd-error', key: 'cacheError', children: cacheError }),
      ])
    }


    // ---- the usage-and-occupancy pane ---------------------------------------
    /**
     * The usage pane: the bulk pane's family tree, read-only, under the corpus
     * card the 0.7.5 bulk dialog used. The card keeps its three original metrics
     * and adds disk usage as a fourth; every row shows own/family tokens and the
     * bytes its Session directory holds.
     */
    function UsageWorkspace(props) {
      const [state, setState] = useState({ phase: 'loading', index: null, error: null, refreshing: false })
      const [expanded, setExpanded] = useState({})
      const [collapsedGroups, setCollapsedGroups] = useState({})
      const [query, setQuery] = useState('')
      const [sort, setSort] = useState('bytes')
      const sizes = props.sizes ?? {}
      const scanning = props.scanning ?? null
      const busy = props.busy === true

      /** Whether the stored index needs a refresh: missing, from another day, or older than two hours. */
      const needsRefresh = (index) => {
        if (index === null || typeof index !== 'object') return true
        const at = index.lastRefreshAt ?? index.generatedAt ?? 0
        if (at <= 0) return true
        const now = Date.now()
        if (new Date(at).toDateString() !== new Date(now).toDateString()) return true
        return now - at > 2 * 60 * 60 * 1000
      }

      const refreshNow = useCallback(() => {
        setState((previous) => (previous.refreshing ? previous : { ...previous, refreshing: true, error: null }))
        postJson(INDEX_REFRESH_PATH, {}).then(
          (payload) => setState({ phase: 'ready', index: payload.index, error: null, refreshing: false }),
          (reason) => setState((previous) => ({
            ...previous,
            refreshing: false,
            error: reason instanceof Error ? reason.message : String(reason),
          })),
        )
      }, [])

      const loadIndex = useCallback((autoRefresh) => {
        setState((previous) => ({ ...previous, error: null }))
        getJson(INDEX_PATH).then(
          (payload) => {
            if (payload.index !== null && payload.index !== undefined) {
              setState({ phase: 'ready', index: payload.index, error: null, refreshing: false })
              if (autoRefresh === true && needsRefresh(payload.index)) refreshNow()
              return
            }
            if (autoRefresh === true) refreshNow()
            else setState({ phase: 'ready', index: null, error: null, refreshing: false })
          },
          (reason) => setState((previous) => ({
            ...previous,
            phase: 'ready',
            error: reason instanceof Error ? reason.message : String(reason),
          })),
        )
      }, [])

      useEffect(() => {
        loadIndex(true)
      }, [loadIndex])

      // The index rows and one global forest. A subagent's own workspaceId is
      // often absent from the Workspace registry, so grouping *before* building
      // the tree would cut it away from the conversation that spawned it. The
      // forest is built first and each group takes the roots it owns, exactly
      // the way the bulk pane does.
      const built = React.useMemo(() => {
        const index = state.index
        if (index === null || typeof index !== 'object') return { groups: [], forest: null }
        const sessions = index.sessions ?? {}
        const byWorkspace = new Map()
        for (const workspace of index.workspaces ?? []) {
          const id = String(workspace?.id ?? '')
          if (id === '') continue
          byWorkspace.set(id, { key: id, title: String(workspace?.name ?? ''), path: String(workspace?.path ?? ''), rows: [] })
        }
        const flat = []
        for (const session of Object.values(sessions)) {
          if (session === null || typeof session !== 'object' || typeof session.id !== 'string') continue
          const key = String(session.workspaceId ?? '')
          let group = byWorkspace.get(key)
          if (group === undefined) {
            group = { key: key === '' ? 'ungrouped' : key, title: t('batch.ungrouped'), path: '', rows: [] }
            byWorkspace.set(group.key, group)
          }
          const usage = session.tokenUsage ?? {}
          const entry = {
            id: session.id,
            workspaceId: key,
            workspaceKey: group.key,
            title: session.name ?? session.id,
            kind: session.type === 'main' ? 'root' : (session.type ?? 'root'),
            parentId: typeof session.parentId === 'string' ? session.parentId : null,
            archived: session.archived === true,
            open: session.status === 'open',
            running: session.status === 'running',
            updatedAt: Number.isFinite(session.updatedAt) ? session.updatedAt : 0,
            tokens: Number.isFinite(usage.total) ? usage.total : 0,
            cacheHit: Number.isFinite(usage.cacheHit) ? usage.cacheHit : 0,
            cacheMiss: Number.isFinite(usage.input) ? usage.input : 0,
            cacheWrite: Number.isFinite(usage.cacheWrite) ? usage.cacheWrite : 0,
            output: Number.isFinite(usage.output) ? usage.output : 0,
            diskBytes: Number.isFinite(session.diskBytes) ? session.diskBytes : 0,
            diskComplete: session.diskState !== 'partial',
            directory: typeof session.directory === 'string' && session.directory !== '' ? session.directory : null,
          }
          group.rows.push(entry)
          flat.push(entry)
        }
        const forest = { roots: buildForest(flat, null) }
        const groups = []
        for (const group of byWorkspace.values()) {
          if (group.rows.length === 0) continue
          const roots = forest.roots.filter((root) => String(root.entry.workspaceKey ?? '') === String(group.key ?? ''))
          groups.push({ ...group, roots, forest })
        }
        return { groups, forest }
      }, [state.index])

      const groups = built.groups

      const totals = React.useMemo(() => {
        let tokens = 0
        let cacheHit = 0
        let cacheMiss = 0
        let cacheWrite = 0
        let output = 0
        let disk = 0
        let measured = 0
        let sessions = 0
        for (const group of groups) {
          for (const entry of group.rows) {
            sessions += 1
            tokens += entry.tokens
            cacheHit += entry.cacheHit
            cacheMiss += entry.cacheMiss
            cacheWrite += entry.cacheWrite
            output += entry.output
            const row = sizes[entry.id]
            if (Number.isFinite(row?.bytes)) {
              disk += row.bytes
              measured += 1
            } else {
              disk += entry.diskBytes
              if (entry.diskComplete) measured += 1
            }
          }
        }
        const denominator = cacheHit + cacheMiss + cacheWrite
        return {
          tokens, cacheHit, cacheMiss, cacheWrite, output, disk, measured, sessions,
          hitRate: denominator > 0 ? cacheHit / denominator : 0,
        }
      }, [groups, sizes])

      const summaryUsage = {
        cacheReadInputTokens: totals.cacheHit,
        cacheMissInputTokens: totals.cacheMiss,
        cacheWriteTokens: totals.cacheWrite,
        outputTokens: totals.output,
        totalTokens: totals.tokens,
      }

      const entryById = React.useMemo(() => {
        const map = new Map()
        for (const group of groups) for (const entry of group.rows) map.set(entry.id, entry)
        return map
      }, [groups])

      const needle = query.trim().toLowerCase()
      const textOk = (entry) => needle === '' || String(entry.title ?? '').toLowerCase().includes(needle)
      const matchMemo = new Map()
      const hasMatch = (node) => {
        const id = node.entry.id
        if (matchMemo.has(id)) return matchMemo.get(id)
        let matched = textOk(node.entry)
        if (!matched) for (const child of node.children) if (hasMatch(child)) { matched = true; break }
        matchMemo.set(id, matched)
        return matched
      }

      const diskOf = (entry) => {
        const row = sizes[entry.id]
        return Number.isFinite(row?.bytes) ? row.bytes : entry.diskBytes
      }

      const subtreeTokens = (node) => {
        let sum = node.entry.tokens
        for (const child of node.children) sum += subtreeTokens(child)
        return sum
      }

      const compare = (left, right) => {
        const a = left.entry
        const b = right.entry
        if (sort === 'tokens') return b.tokens - a.tokens || b.updatedAt - a.updatedAt
        if (sort === 'recent') return b.updatedAt - a.updatedAt
        return diskOf(b) - diskOf(a) || b.updatedAt - a.updatedAt
      }

      const visibleGroups = groups
        .map((group) => ({ ...group, roots: group.roots.filter(hasMatch).sort(compare) }))
        .filter((group) => group.roots.length > 0)

      const renderRow = (node, depth) => {
        const entry = node.entry
        const id = entry.id
        const isOpen = expanded[id] !== undefined ? expanded[id] : depth <= 1
        const children = [...node.children].filter(hasMatch).sort(compare)
        const own = entry.tokens
        const family = subtreeTokens(node)
        const bytes = diskOf(entry)
        const measured = Number.isFinite(sizes[id]?.bytes) || entry.diskComplete
        const glyph = entry.kind === 'subagent' ? 'subagent' : entry.kind === 'derived' ? 'chat' : 'session'
        const badges = [
          entry.kind === 'subagent' ? t('batch.kindSubagent') : '',
          entry.kind === 'derived' ? t('batch.kindDerived') : '',
          entry.archived === true ? t('batch.archivedTag') : '',
          entry.running === true ? t('dialog.itemRunning') : '',
        ].filter((part) => part !== '')
        return h('div', {
          className: 'dsd-bulkNode',
          key: id,
          style: { paddingInlineStart: (depth * 16) + 'px' },
        }, [
          h('div', { className: 'dsd-bulkNodeRow', key: 'row' }, [
            children.length > 0
              ? h('button', {
                type: 'button',
                key: 'caret',
                className: 'dsd-caret dsd-caretSm',
                'aria-expanded': isOpen,
                onClick: (event) => {
                  event.preventDefault()
                  event.stopPropagation()
                  setExpanded((previous) => ({ ...previous, [id]: !isOpen }))
                },
                children: isOpen ? '▾' : '▸',
              })
              : h('span', { className: 'dsd-caret dsd-caretLeaf dsd-caretSm', key: 'caret', 'aria-hidden': true }),
            h('span', { className: 'dsd-rowIcon', key: 'glyph', children: treeGlyph(glyph, 13) }),
            h('span', {
              className: 'dsd-bulkNodeTitle',
              key: 'name',
              title: entry.title ?? id,
              children: entry.title === undefined || entry.title === '' ? t('batch.untitled') : entry.title,
            }),
            badges.length === 0
              ? null
              : h('span', { className: 'dsd-badge', key: 'badge', children: badges.join(' · ') }),
            h('span', {
              className: 'dsd-bulkNodeTokens',
              key: 'tokens',
              title: family !== own
                ? t('dialog.selfTotal') + '：' + formatTokens(own) + '\n' + t('dialog.familyTotal') + '：' + formatTokens(family)
                : t('dialog.selfTotal') + '：' + formatTokens(own),
              children: family !== own ? formatTokens(own) + '/' + formatTokens(family) : formatTokens(own),
            }),
            h('span', {
              className: 'dsd-bulkNodeBytes',
              key: 'bytes',
              children: measured ? formatBytesText(bytes) : t('storage.unscanned'),
            }),
          ]),
          isOpen && children.length > 0
            ? h('div', { className: 'dsd-bulkChildren', key: 'children' }, children.map((child) => renderRow(child, depth + 1)))
            : null,
        ])
      }

      const renderGroup = (group) => {
        const isCollapsed = collapsedGroups[group.key] === true
        const ids = group.roots.flatMap((root) => subtreeIds(root))
        let tokens = 0
        let bytes = 0
        let measured = 0
        for (const id of ids) {
          const entry = entryById.get(id)
          if (entry === undefined) continue
          tokens += entry.tokens
          bytes += diskOf(entry)
          if (Number.isFinite(sizes[id]?.bytes) || entry.diskComplete) measured += 1
        }
        return h('div', { className: 'dsd-wsGroup', key: group.key }, [
          h('div', { className: 'dsd-wsGroupHead', key: 'head' }, [
            h('button', {
              type: 'button',
              key: 'caret',
              className: 'dsd-caret',
              'aria-expanded': !isCollapsed,
              onClick: (event) => {
                event.preventDefault()
                event.stopPropagation()
                setCollapsedGroups((previous) => ({ ...previous, [group.key]: !isCollapsed }))
              },
              children: isCollapsed ? '▸' : '▾',
            }),
            h('span', { className: 'dsd-wsIcon', key: 'glyph', children: folderGlyph(12) }),
            h('span', {
              className: 'dsd-wsTitle',
              key: 'name',
              title: group.path,
              children: group.title === '' ? t('batch.ungrouped') : group.title,
            }),
            h('span', { className: 'dsd-wsCount', key: 'count', children: t('batch.workspaceCount', { n: ids.length }) }),
            h('span', { className: 'dsd-bulkNodeTokens', key: 'tokens', children: formatTokens(tokens) }),
            h('span', { className: 'dsd-bulkNodeBytes', key: 'bytes', children: measured > 0 ? formatBytesText(bytes) : t('storage.unscanned') }),
          ]),
          isCollapsed
            ? null
            : h('div', { className: 'dsd-wsBody', key: 'body' }, group.roots.map((root) => renderRow(root, 1))),
        ])
      }

      const measurement = scanning === null
        ? null
        : h('span', { key: 'progress', className: 'dsd-manageMeta', children: t('storage.scanning', { done: scanning.done, total: scanning.total }) })

      return h('div', { className: 'dsd-usageWorkspace', key: 'usage' }, [
        h('p', { className: 'dsd-desc', key: 'desc', children: t('usage.desc') }),
        h('section', { className: 'dsd-card dsd-cardSummary', key: 'summary' }, [
          h('div', { className: 'dsd-summaryHead', key: 'head' }, [
            h('span', { className: 'dsd-summaryTitle', key: 'title', children: t('usage.summaryTitle') }),
            h('span', {
              className: 'dsd-summaryTitle',
              key: 'measured',
              children: t('usage.diskMeasured', { m: totals.measured, n: totals.sessions }),
            }),
          ]),
          h('div', { className: 'dsd-metrics', key: 'metrics' }, [
            h(Metric, {
              key: 'sessions',
              glyph: treeGlyph('session', 12),
              label: t('storage.session'),
              value: String(totals.sessions),
            }),
            h(Metric, {
              key: 'tokens',
              glyph: tokensGlyph(12),
              tone: 'dsd-toneBlue',
              label: t('usage.tokensTotal'),
              value: formatTokens(totals.tokens) + ' ' + t('dialog.tokensUnit'),
            }),
            h(Metric, {
              key: 'hit',
              glyph: cacheGlyph(12),
              tone: 'dsd-toneGreen',
              label: t('dialog.hitRate'),
              value: formatPercent(totals.hitRate),
            }),
            h(Metric, {
              key: 'disk',
              glyph: folderGlyph(12),
              label: t('usage.diskTotal'),
              value: formatBytesText(totals.disk),
            }),
          ]),
          h(UsageBar, { key: 'bar', usage: summaryUsage }),
          h(UsageLegend, { key: 'legend', usage: summaryUsage }),
        ]),
        h('div', { className: 'dsd-manageStats', key: 'stats' }, [
          h('span', { key: 'trash', className: 'dsd-manageStat', children: t('storage.trash') + ' ' + formatBytesText(storageBytes(props.storage, 'trash')) }),
          h('span', { key: 'backups', className: 'dsd-manageStat', children: t('storage.backups') + ' ' + formatBytesText(storageBytes(props.storage, 'backups')) }),
          h('span', { key: 'exports', className: 'dsd-manageStat', children: t('storage.exports') + ' ' + formatBytesText(storageBytes(props.storage, 'exports')) }),
        ]),
        h('div', { className: 'dsd-manageTools', key: 'tools' }, [
          h('input', {
            type: 'search',
            className: 'dsd-input',
            key: 'search',
            value: query,
            placeholder: t('batch.search'),
            'aria-label': t('batch.search'),
            onChange: (event) => setQuery(event.target.value),
          }),
          h(SelectBox, {
            key: 'sort',
            value: sort,
            ariaLabel: t('batch.sort'),
            options: [
              { value: 'bytes', label: t('usage.sortBytes') },
              { value: 'tokens', label: t('batch.sortTokens') },
              { value: 'recent', label: t('batch.sortRecent') },
            ],
            onChange: (next) => setSort(next),
          }),
          h('button', {
            type: 'button',
            className: 'dsd-button dsd-outline dsd-btnSm',
            key: 'refresh',
            disabled: state.refreshing || busy,
            onClick: () => {
              refreshNow()
              if (typeof props.onRefresh === 'function') props.onRefresh()
            },
            children: state.refreshing ? t('batch.refreshing') : t('manage.refresh'),
          }),
          scanning === null
            ? h('button', {
              type: 'button',
              className: 'dsd-button dsd-primary dsd-btnSm',
              key: 'scan',
              disabled: busy || state.refreshing,
              onClick: () => { if (typeof props.onScan === 'function') props.onScan() },
              children: t('storage.scan'),
            })
            : h('button', {
              type: 'button',
              className: 'dsd-button dsd-outline dsd-btnSm',
              key: 'cancel',
              onClick: () => { if (typeof props.onCancelScan === 'function') props.onCancelScan() },
              children: t('storage.cancel'),
            }),
          measurement,
        ]),
        state.error === null
          ? null
          : h('p', { className: 'dsd-error', key: 'error', children: state.error }),
        state.index !== null
          ? h('p', {
            className: 'dsd-tip',
            key: 'indexNote',
            children: t('batch.indexNote', {
              time: formatMoment(state.index.lastRefreshAt),
              sessions: totals.sessions,
              groups: groups.length,
            }),
          })
          : state.phase === 'loading'
            ? h('p', { className: 'dsd-empty', key: 'loading', children: t('manage.loading') })
            : h('p', { className: 'dsd-empty', key: 'missing', children: t('batch.indexMissing') }),
        state.index !== null && visibleGroups.length === 0
          ? h('p', { className: 'dsd-empty', key: 'empty', children: t('batch.empty') })
          : visibleGroups.length > 0
            ? h('div', { className: 'dsd-usageGroups', key: 'groups' }, visibleGroups.map(renderGroup))
            : null,
      ])
    }

    /** One of the plugin's own store sizes, or zero while the overview is loading. */
    function storageBytes(storage, key) {
      const value = storage?.stores?.[key]?.bytes
      return Number.isFinite(value) ? value : 0
    }

    /** The plugin's own styles: host tokens only, so light and dark both read. */
    const CSS = `
.dsd-item{display:flex;align-items:center;gap:6px;width:100%;min-height:34px;padding:6px 8px;border:none;border-radius:var(--dsw-radius-md,8px);background:transparent;cursor:pointer;font:inherit;font-size:13px;line-height:20px;text-align:left;color:var(--dsw-alias-state-error-primary,#e5484d)}
.dsd-item:hover{background:var(--dsw-alias-interactive-bg-hover-danger,rgba(229,72,77,.12))}
.dsd-item:focus-visible{background:var(--dsw-alias-interactive-bg-hover-danger,rgba(229,72,77,.12));outline:none}
/* The export row reads as a normal menu item, not as a destructive one. */
.dsd-itemNeutral{color:var(--dsw-alias-label-primary,#e6e6e6)}
.dsd-itemNeutral:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}
.dsd-itemNeutral:focus-visible{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}
.dsd-itemIcon{display:inline-flex;flex:none;width:14px;height:14px;align-items:center;justify-content:center}
.dsd-itemLabel{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsd-overlay{position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;padding:24px;pointer-events:auto}
.dsd-mask{position:absolute;inset:0;background:rgba(0,0,0,.45)}
.dsd-dialog{position:relative;z-index:1;box-sizing:border-box;display:flex;flex-direction:column;gap:12px;width:min(420px,100%);max-height:100%;overflow:auto;padding:22px 24px 20px;border-radius:var(--dsw-radius-panel,12px);background:var(--dsw-alias-bg-layer-2,#1b1d21);box-shadow:var(--dsw-elevation-prominent,0 12px 32px rgba(0,0,0,.34))}
.dsd-dialog:focus{outline:none}
.dsd-title{margin:0;font-size:16px;line-height:24px;font-weight:500;color:var(--dsw-alias-label-primary,#e6e6e6)}
.dsd-desc{margin:0;font-size:14px;line-height:22px;color:var(--dsw-alias-label-secondary,#a8adb7);word-break:break-word}
.dsd-note{margin:0;font-size:13px;line-height:20px;color:var(--dsw-alias-label-secondary,#a8adb7);word-break:break-word}
.dsd-warn{display:flex;flex-direction:column;gap:4px;padding:10px 12px;border-radius:var(--dsw-radius-md,8px);border:.5px solid var(--dsw-alias-state-warn-primary,#d9a03a);color:var(--dsw-alias-label-primary,#e6e6e6)}
.dsd-noteTitle{margin:0;font-size:13px;line-height:20px;color:var(--dsw-alias-state-warn-primary,#d9a03a)}
.dsd-noteHint{margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary,#a8adb7)}
.dsd-list{margin:0;padding-inline-start:18px;font-size:13px;line-height:20px}
.dsd-tree{display:flex;flex-direction:column;gap:2px;padding:6px 0;border-block:.5px solid var(--dsw-alias-border-l1,rgba(127,127,127,.2))}
.dsd-row{display:flex;align-items:center;gap:8px;padding:4px 6px;border-radius:var(--dsw-radius-sm,6px);cursor:pointer}
.dsd-row:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}
.dsd-check{flex:none;width:14px;height:14px;margin:0;accent-color:var(--dsw-alias-state-error-primary,#e5484d);cursor:pointer}
.dsd-rowText{flex:1;min-width:0;display:flex;align-items:baseline;gap:6px;font-size:13px;line-height:20px;color:var(--dsw-alias-label-primary,#e6e6e6)}
.dsd-rowTitle{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsd-rowId{flex:none;font-size:11px;color:var(--dsw-alias-label-secondary,#a8adb7)}
.dsd-badge{flex:none;font-size:11px;line-height:16px;padding:1px 6px;border-radius:999px;border:.5px solid var(--dsw-alias-state-warn-primary,#d9a03a);color:var(--dsw-alias-state-warn-primary,#d9a03a)}
.dsd-master{font-weight:500}
.dsd-group{display:flex;flex-direction:column}
.dsd-groupHead{display:flex;align-items:center;gap:2px}
.dsd-groupRow{flex:1;min-width:0;font-weight:500}
.dsd-caret{flex:none;width:20px;height:20px;display:inline-flex;align-items:center;justify-content:center;border:none;border-radius:var(--dsw-radius-sm,6px);background:transparent;color:var(--dsw-alias-label-secondary,#a8adb7);cursor:pointer;font:inherit;font-size:11px;line-height:1}
.dsd-caret:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}
.dsd-rows{display:flex;flex-direction:column}
.dsd-groupRows{padding-inline-start:12px}
/* The family tree: one row per Session, its children in collapsible blocks under
   it. The nesting is the indentation alone — no connectors, no guide lines. */
.dsd-branch{display:flex;flex-direction:column}
.dsd-node{position:relative;box-sizing:border-box;display:flex;align-items:center;gap:2px;min-height:28px}
.dsd-nodeLabel{flex:1;min-width:0;display:flex;align-items:center;gap:8px;padding:3px 6px;border-radius:var(--dsw-radius-sm,6px);cursor:pointer}
.dsd-nodeLabel:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}
.dsd-nodeMain>.dsd-nodeLabel{font-weight:500}
.dsd-nodeBranch>.dsd-nodeLabel{color:var(--dsw-alias-label-secondary,#a8adb7);font-weight:500}
.dsd-rowIcon{flex:none;display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;color:var(--dsw-alias-label-tertiary,#8b909a)}
.dsd-nodeMain .dsd-rowIcon{color:var(--dsw-alias-label-secondary,#a8adb7)}
.dsd-mainTitle{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsd-blockTitle{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsd-caretLeaf{cursor:default}
.dsd-caretLeaf:hover{background:transparent}
.dsd-children{display:flex;flex-direction:column}
.dsd-hint{margin:4px 0 0;font-size:12px;line-height:18px}
.dsd-descendants{padding:8px 12px;border-radius:var(--dsw-radius-md,8px);border:.5px solid var(--dsw-alias-state-warn-primary,#d9a03a);color:var(--dsw-alias-label-primary,#e6e6e6)}
.dsd-error{margin:0;font-size:13px;line-height:20px;color:var(--dsw-alias-state-error-primary,#e5484d);word-break:break-word}
.dsd-footer{display:flex;align-items:center;justify-content:flex-end;gap:8px;margin-top:8px}
.dsd-button{box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;height:36px;padding:0 14px;border-radius:var(--dsw-radius-md,8px);cursor:pointer;font:inherit;font-size:14px;line-height:22px;color:var(--dsw-alias-label-primary,#e6e6e6);background:transparent}
.dsd-button:disabled{cursor:not-allowed;opacity:.4}
.dsd-outline{border:.5px solid var(--dsw-alias-border-l2,rgba(127,127,127,.32))}
.dsd-outline:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}
.dsd-dangerText{color:var(--dsw-alias-state-error-primary,#e5484d)}
/* The bulk entry point, mounted beside the workspace header's own search slot:
   a 28px control sitting immediately ahead of that slot in the header row, so
   it stays visible whatever a theme does to the slot itself. The auto margin
   that pushes the icon cluster to the row's right edge lives on this control —
   the slot it precedes is the row's flex filler (flex:1, margin-left:auto), and
   a filler sitting between the label and this control is what once drove the
   two apart. The colour is inherited from the workspace section header itself —
   the same computed colour the “工作区” label text carries — so no theme can
   tint the icon and the label differently, and hover only adds the shared hover
   background the way the shipped icon buttons behave. */
.dsd-anchor{box-sizing:border-box;flex:none;margin-left:auto;display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;padding:0;border:none;border-radius:var(--dsw-radius-sm,6px);background:transparent;color:inherit;cursor:pointer}
.dsd-anchor:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}
.dsd-anchor:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#4a8cff));outline-offset:-2px}
/* Parked ahead of the slot, the control takes over the slot's pushing duty: the
   slot falls back to its shipped 28px cell, so the header row reads as one
   evenly spaced icon cluster. While the search is expanded the slot must grow
   again to hold the input, so the override stops at the collapsed state. */
.dsd-anchor + [class*="_searchSlot"]:not([class*="searchSlotExpanded"]){flex:0 0 auto !important;margin-left:0 !important}
/* The bulk dialog is wider than the single-Session one: it lists every Workspace. */
.dsd-dialogWide{width:min(660px,100%)}
.dsd-scroll{display:flex;flex-direction:column;gap:2px;padding:6px 0;max-height:min(58vh,520px);overflow:auto;border-block:.5px solid var(--dsw-alias-border-l1,rgba(127,127,127,.2))}
.dsd-toolbar{display:flex;align-items:center;gap:8px;padding:2px 4px 6px;position:sticky;top:0;z-index:1;background:var(--dsw-alias-bg-layer-2,#1b1d21)}
.dsd-toolbarCell{flex:1;min-width:0}
.dsd-link{height:26px;padding:0 8px;font-size:12px;line-height:18px;color:var(--dsw-alias-state-business-primary,#4a8cff)}
.dsd-link:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}

.dsd-wsTitle{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsd-wsCount{flex:none;font-size:11px;color:var(--dsw-alias-label-tertiary,#8b909a)}
.dsd-stopRow{flex:1;min-width:0;margin-right:4px;font-size:12px;line-height:16px;color:var(--dsw-alias-label-secondary,#a8adb7)}
.dsd-stopRow .dsd-rowText{font-size:12px;line-height:16px;color:var(--dsw-alias-label-secondary,#a8adb7)}
/* ===== 0.6.0 单会话管理面板 =====
   Reference layout A: a wide rounded dialog, a summary card with the three-way
   token bar, then the family tree with a folder button per row. Every colour is
   a theme token where one exists (surface, border, label, business accent,
   danger), so light and dark follow the Harness automatically; the three token
   colours are fixed hues because they are a data encoding, not decoration, and
   they are picked to stay legible on both surfaces. */
.dsd-dialog{width:min(640px,100%);border-radius:18px;gap:14px;padding:20px 22px 18px}
.dsd-dialogWide{width:min(700px,100%)}
.dsd-head{display:flex;align-items:center;gap:10px}
.dsd-headIcon{flex:none;display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;border-radius:10px;background:var(--dsw-alias-state-error-bg,rgba(229,72,77,.12));color:var(--dsw-alias-state-error-primary,#e5484d)}
.dsd-head .dsd-title{flex:1;min-width:0;margin:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsd-close{flex:none;display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;padding:0;border:none;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary,#a8adb7);cursor:pointer;font:inherit;font-size:20px;line-height:1}
.dsd-close:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12));color:var(--dsw-alias-label-primary,#e6e6e6)}
.dsd-close:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#4a8cff));outline-offset:-2px}
.dsd-card{box-sizing:border-box;display:flex;flex-direction:column;gap:10px;padding:14px 16px;border-radius:16px;border:.5px solid var(--dsw-alias-border-l1,rgba(127,127,127,.18));background:var(--dsw-alias-bg-layer-1,#f7f8fa)}
.dsd-cardSummary{gap:12px}
/* The bulk usage card folds to one row. The button sits in its header; the
   folded row leaves the list the room the card used to take. */
.dsd-summaryHead{display:flex;align-items:center;justify-content:space-between;gap:8px}
.dsd-summaryTitle{font-size:12.5px;line-height:18px;font-weight:500;color:var(--dsw-alias-label-secondary,#a8adb7)}
.dsd-summaryCollapse{display:inline-flex;align-items:center;gap:4px;height:24px;padding:0 8px;border:.5px solid var(--dsw-alias-border-l2,rgba(127,127,127,.32));border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary,#a8adb7);font:inherit;font-size:11.5px;line-height:16px;cursor:pointer}
.dsd-summaryCollapse:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}
.dsd-summaryCollapsed{display:flex;align-items:center;gap:6px;width:100%;min-height:32px;padding:0 10px;border:.5px solid var(--dsw-alias-border-l1,rgba(127,127,127,.18));border-radius:10px;background:var(--dsw-alias-bg-layer-1,#f7f8fa);color:var(--dsw-alias-label-secondary,#a8adb7);font:inherit;font-size:12px;line-height:18px;cursor:pointer;text-align:left}
.dsd-summaryCollapsed:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}
.dsd-summaryChevron{font-size:10px;line-height:1}
.dsd-cardHead{display:flex;align-items:center;gap:10px;min-width:0}
.dsd-avatar{flex:none;display:inline-flex;align-items:center;justify-content:center;width:34px;height:34px;border-radius:10px;background:var(--dsw-alias-state-business-bg,rgba(74,140,255,.12));color:var(--dsw-alias-state-business-primary,#4a8cff)}
.dsd-cardTitle{margin:0;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:15px;line-height:22px;font-weight:600;color:var(--dsw-alias-label-primary,#e6e6e6)}
.dsd-ghost{flex:none;display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 10px;border:.5px solid var(--dsw-alias-border-l2,rgba(127,127,127,.32));border-radius:9px;background:transparent;color:var(--dsw-alias-label-primary,#e6e6e6);cursor:pointer;font:inherit;font-size:12.5px;line-height:18px;white-space:nowrap}
.dsd-ghost:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}
.dsd-ghost:disabled{cursor:not-allowed;opacity:.45}
.dsd-ghostIcon{display:inline-flex;align-items:center;justify-content:center;width:14px;height:14px;color:var(--dsw-alias-label-secondary,#a8adb7)}
.dsd-metrics{display:flex;flex-wrap:wrap;gap:8px 18px;align-items:flex-start}
.dsd-metric{display:inline-flex;align-items:center;gap:7px;min-width:0}
.dsd-metricGlyph{flex:none;display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;border-radius:7px;background:var(--dsw-alias-bg-layer-2,#1b1d21);color:var(--dsw-alias-label-secondary,#a8adb7)}
.dsd-toneBlue{color:#3b82f6}
.dsd-toneGreen{color:#22c55e}
.dsd-metricBody{display:flex;flex-direction:column;min-width:0;line-height:1.25}
.dsd-metricLabel{font-size:11.5px;color:var(--dsw-alias-label-secondary,#a8adb7);white-space:nowrap}
.dsd-metricValue{font-size:14px;font-weight:600;color:var(--dsw-alias-label-primary,#e6e6e6);white-space:nowrap;font-variant-numeric:tabular-nums}
.dsd-bar{display:flex;gap:2px;height:10px;width:100%;border-radius:999px;overflow:hidden;background:var(--dsw-alias-bg-layer-3,rgba(127,127,127,.16))}
.dsd-barEmpty{opacity:.6}
.dsd-barSeg{display:block;height:100%;border-radius:999px;min-width:2px;transition:flex-grow .18s ease}
.dsd-hit{background:#22c55e}
.dsd-miss{background:#3b82f6}
.dsd-out{background:#eab308}
.dsd-legend{display:flex;flex-wrap:wrap;gap:6px 16px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary,#a8adb7)}
.dsd-legendItem{display:inline-flex;align-items:center;gap:5px;white-space:nowrap}
.dsd-dot{flex:none;width:8px;height:8px;border-radius:999px}
.dsd-legendLabel{color:var(--dsw-alias-label-secondary,#a8adb7)}
.dsd-legendValue{color:var(--dsw-alias-label-primary,#e6e6e6);font-variant-numeric:tabular-nums}
.dsd-desc{font-size:12.5px;line-height:19px;color:var(--dsw-alias-label-secondary,#a8adb7)}
.dsd-figures{flex:none;display:inline-flex;align-items:center;gap:8px;padding-inline-start:6px}
.dsd-nodeTokens{font-size:12px;color:var(--dsw-alias-label-secondary,#a8adb7);font-variant-numeric:tabular-nums;white-space:nowrap}
.dsd-nodeTime{font-size:11.5px;color:var(--dsw-alias-label-tertiary,#8b909a);font-variant-numeric:tabular-nums;white-space:nowrap}
.dsd-folder{flex:none;display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;padding:0;border:none;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary,#a8adb7);cursor:pointer}
.dsd-folder:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12));color:var(--dsw-alias-state-business-primary,#4a8cff)}
.dsd-folder:disabled{opacity:.35;cursor:not-allowed}
.dsd-folder:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#4a8cff));outline-offset:-2px}
.dsd-footerLeft{margin-inline-end:auto}
.dsd-solid{border:none;background:var(--dsw-alias-state-error-primary,#e5484d);color:#fff}
.dsd-solid:hover:not(:disabled){filter:brightness(1.06)}
.dsd-solid.dsd-danger:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-error-primary,#e5484d));outline-offset:2px}
/* ===== 树状层级（参考图 A 的第二版）：连接线由每一层子列表自己的左边框
   画出，容器高度恰好等于该层子行的高度，所以竖线自然止于最后一个子行；
   每行再用 ::before 画一段横线接到那根竖线上。层级完全来自 parentId 链，
   子智能体的子智能体会自然再深一层。缩进与连接线都在嵌套容器上，因此行内
   不再需要 inline padding。 */
.dsd-tree{display:flex;flex-direction:column;gap:1px;padding:10px 12px;border-radius:14px;border:.5px solid var(--dsw-alias-border-l1,rgba(127,127,127,.18));background:var(--dsw-alias-bg-layer-1,#f7f8fa)}
.dsd-children{display:flex;flex-direction:column;gap:1px;margin-inline-start:11px;padding-inline-start:15px;border-inline-start:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.22))}
.dsd-childrenRoot{margin-inline-start:11px;padding-inline-start:15px}
.dsd-children > .dsd-branch > .dsd-node::before{content:'';position:absolute;left:-15px;top:50%;width:15px;height:1px;background:var(--dsw-alias-border-l1,rgba(127,127,127,.22))}
.dsd-node{min-height:24px;gap:1px}
.dsd-nodeLabel{padding:2px 6px;gap:7px}
.dsd-nodeMain > .dsd-nodeLabel{font-weight:600}
.dsd-rowIcon{width:15px;height:15px}
.dsd-rowText{font-size:12.5px;line-height:19px}
.dsd-nodeTokens{font-size:11.5px}
.dsd-nodeTime{font-size:11px}
.dsd-figures{gap:7px;padding-inline-start:4px}
.dsd-folder{width:22px;height:22px}
.dsd-caret{width:18px;height:18px;font-size:10px}
.dsd-check{width:13px;height:13px}
/* The four-state tree checkbox: grey none, red all, yellow partial, green self.
   A native checkbox cannot carry four colours, so each state is a class. */
.dsd-checkBox{flex:none;box-sizing:border-box;width:15px;height:15px;margin:0;padding:0;display:inline-flex;align-items:center;justify-content:center;border:1.5px solid var(--dsw-alias-label-tertiary,#8b909a);border-radius:4px;background:transparent;cursor:pointer;font:inherit;color:#fff;line-height:1}
.dsd-checkBox:hover:not(:disabled){border-color:var(--dsw-alias-label-secondary,#a8adb7)}
.dsd-checkBox:disabled{opacity:.45;cursor:not-allowed}
.dsd-checkBox:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#4a8cff));outline-offset:1px}
.dsd-checkBox-all{background:#e5484d;border-color:#e5484d}
.dsd-checkBox-partial{background:#d9a03a;border-color:#d9a03a}
.dsd-checkBox-self{background:#30a46c;border-color:#30a46c}
.dsd-checkMark{font-size:10px;line-height:1;font-weight:700}
.dsd-tip{margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary,#8b909a)}
.dsd-warnNote{margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-state-warn-primary,#d9a03a)}
.dsd-selectAll{display:flex;align-items:center;gap:7px;padding:3px 6px 5px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary,#a8adb7)}
.dsd-nodeLabel{user-select:none}
/* 概览卡收紧：图标 12px、指标一行放下四格，卡片与对话框间距同步缩小 */
.dsd-card{padding:12px 14px;gap:8px;border-radius:14px}
.dsd-cardSummary{gap:10px}
.dsd-avatar{width:30px;height:30px;border-radius:9px}
.dsd-cardTitle{font-size:14px;line-height:20px}
.dsd-ghost{height:28px;padding:0 9px;font-size:12px}
.dsd-metrics{gap:6px 14px}
.dsd-metric{gap:6px}
.dsd-metricGlyph{width:18px;height:18px;border-radius:6px}
.dsd-metricLabel{font-size:11px}
.dsd-metricValue{font-size:13px}
.dsd-bar{height:8px}
.dsd-legend{font-size:11.5px;line-height:17px;gap:4px 14px}
.dsd-dot{width:7px;height:7px}
.dsd-desc{font-size:12px;line-height:18px}
.dsd-headIcon{width:30px;height:30px;border-radius:9px}
.dsd-dialog{gap:12px}
.dsd-dialogBulk{width:min(780px,100%);height:min(88vh,920px)}
.dsd-bulkTools{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.dsd-input{flex:1 1 180px;min-width:150px;height:30px;padding:0 10px;box-sizing:border-box;border-radius:9px;border:.5px solid var(--dsw-alias-border-l2,rgba(127,127,127,.32));background:var(--dsw-alias-bg-layer-1,#f7f8fa);color:var(--dsw-alias-label-primary,#e6e6e6);font:inherit;font-size:12.5px}
.dsd-input:focus{outline:none;border-color:var(--dsw-alias-state-business-primary,#4a8cff)}
/* ===== unified select / dropdown ===== */
.dsd-dialog{
  --dsd-select-radius:10px;
  --dsd-select-menu-radius:13px;
  --dsd-select-height:36px;
  --dsd-select-height-sm:30px;
  --dsd-select-bg:var(--dsw-alias-bg-layer-1,#1f2125);
  --dsd-select-bg-hover:var(--dsw-alias-bg-layer-2,#26282c);
  --dsd-select-border:var(--dsw-alias-border-l2,rgba(127,127,127,.3));
  --dsd-select-border-hover:var(--dsw-alias-border-l3,rgba(127,127,127,.5));
  --dsd-select-text:var(--dsw-alias-label-primary,#e6e6e6);
  --dsd-select-muted:var(--dsw-alias-label-secondary,#a8adb7);
  --dsd-select-menu-bg:var(--dsw-alias-bg-layer-2,#26282c);
  --dsd-select-menu-shadow:0 14px 34px rgba(0,0,0,.42);
  --dsd-select-option-hover:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.14));
  --dsd-select-option-selected:rgba(74,140,255,.16);
  --dsd-select-accent:var(--dsw-alias-state-business-primary,#4a8cff);
  --dsd-select-focus:var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#4a8cff));
  --dsd-select-gap:8px;
}
.dsd-selectBox{position:relative;display:inline-flex;flex:0 1 auto;min-width:112px;max-width:100%;vertical-align:middle}
.dsd-selectTrigger{display:flex;align-items:center;justify-content:space-between;gap:var(--dsd-select-gap);width:100%;box-sizing:border-box;height:var(--dsd-select-height);padding:0 11px 0 12px;border:1px solid var(--dsd-select-border);border-radius:var(--dsd-select-radius);background:var(--dsd-select-bg);color:var(--dsd-select-text);font:inherit;font-size:12.5px;line-height:1;text-align:left;cursor:pointer;transition:border-color .15s ease,background .15s ease,box-shadow .15s ease,transform .08s ease}
.dsd-selectTrigger:hover:not(:disabled){border-color:var(--dsd-select-border-hover);background:var(--dsd-select-bg-hover)}
.dsd-selectTrigger:focus-visible{outline:none;border-color:var(--dsd-select-focus);box-shadow:0 0 0 2px rgba(74,140,255,.26)}
.dsd-selectTrigger:active:not(:disabled){transform:translateY(.5px)}
.dsd-selectTrigger:disabled{opacity:.5;cursor:not-allowed}
.dsd-selectLabel{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsd-selectArrow{flex:none;width:7px;height:7px;margin-top:-3px;border-right:1.6px solid var(--dsd-select-muted);border-bottom:1.6px solid var(--dsd-select-muted);transform:rotate(45deg);transition:transform .16s ease,margin .16s ease}
.dsd-selectTrigger[aria-expanded="true"] .dsd-selectArrow{transform:rotate(225deg);margin-top:3px}
.dsd-selectMenu{position:absolute;top:calc(100% + 5px);left:0;z-index:90;display:flex;flex-direction:column;gap:2px;box-sizing:border-box;min-width:100%;max-width:min(320px,78vw);max-height:260px;overflow-y:auto;padding:5px;border:1px solid var(--dsd-select-border);border-radius:var(--dsd-select-menu-radius);background:var(--dsd-select-menu-bg);box-shadow:var(--dsd-select-menu-shadow);animation:dsd-select-in .12s ease-out}
@keyframes dsd-select-in{from{opacity:0;transform:translateY(-3px)}to{opacity:1;transform:none}}
.dsd-selectOption{display:flex;align-items:center;gap:8px;width:100%;min-height:32px;box-sizing:border-box;padding:6px 9px;border:none;border-radius:8px;background:transparent;color:var(--dsd-select-text);font:inherit;font-size:12.5px;line-height:18px;text-align:left;cursor:pointer;transition:background .12s ease,color .12s ease}
.dsd-selectOption:hover:not(:disabled),.dsd-selectOptionActive:not(:disabled){background:var(--dsd-select-option-hover)}
.dsd-selectOptionSelected{background:var(--dsd-select-option-selected);color:var(--dsd-select-accent)}
.dsd-selectOptionSelected:hover:not(:disabled){background:var(--dsd-select-option-selected)}
.dsd-selectOptionSelected .dsd-selectOptionLabel{font-weight:600}
.dsd-selectOption:focus-visible{outline:1.5px solid var(--dsd-select-focus);outline-offset:-2px}
.dsd-selectOption:active:not(:disabled){background:var(--dsd-select-option-hover)}
.dsd-selectOption:disabled{opacity:.42;cursor:not-allowed}
.dsd-selectOptionLabel{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsd-selectCheck{flex:none;width:14px;text-align:center;color:var(--dsd-select-accent);font-size:12px;line-height:1}
.dsd-selectBox.dsd-selectSm{min-width:88px}
.dsd-selectBox.dsd-selectSm .dsd-selectTrigger{height:var(--dsd-select-height-sm);padding:0 8px 0 10px;font-size:12px}
.dsd-selectBox.dsd-selectSm .dsd-selectMenu{max-height:220px}
.dsd-bulkMaster{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--dsw-alias-label-secondary,#a8adb7)}
.dsd-bulkList{flex:1;min-height:120px;display:flex;flex-direction:column;gap:1px;overflow:auto;padding:6px;border-radius:12px;border:.5px solid var(--dsw-alias-border-l1,rgba(127,127,127,.18));background:var(--dsw-alias-bg-layer-1,#f7f8fa)}
.dsd-bulkRow{display:flex;align-items:center;gap:8px;min-height:30px;padding:2px 8px;border-radius:8px}
.dsd-bulkRow:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}
.dsd-bulkRowDeleted .dsd-bulkTitle{opacity:.62}
.dsd-bulkRowDeleted .dsd-rowIcon{opacity:.62}
.dsd-bulkName{flex:1;min-width:0;display:flex;flex-direction:column;line-height:1.25}
.dsd-bulkTitle{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12.5px;color:var(--dsw-alias-label-primary,#e6e6e6)}
.dsd-bulkOwner{font-size:10.5px;color:var(--dsw-alias-label-tertiary,#8b909a);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsd-bulkUsage{flex:none;display:flex;flex-direction:column;align-items:flex-end;gap:1px}
.dsd-bulkTokens{flex:none;font-size:11.5px;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary,#a8adb7);white-space:nowrap}
.dsd-bulkArchived{font-size:10px;line-height:1.25;color:var(--dsw-alias-label-tertiary,#8b909a);white-space:nowrap}
.dsd-bulkTime{flex:none;width:112px;text-align:right;font-size:11px;color:var(--dsw-alias-label-tertiary,#8b909a);font-variant-numeric:tabular-nums;white-space:nowrap}
.dsd-bulkPager{display:flex;align-items:center;justify-content:center;gap:10px;font-size:12px;color:var(--dsw-alias-label-secondary,#a8adb7)}
.dsd-bulkFooter{flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;padding-top:8px;border-top:.5px solid var(--dsw-alias-border-l1,rgba(127,127,127,.18))}
.dsd-bulkLeft{display:flex;align-items:center;gap:8px;margin-inline-end:auto;flex-wrap:wrap}
.dsd-bulkRight{display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:flex-end;margin-inline-start:auto}
.dsd-bulkFooter .dsd-stopRow{flex:0 1 auto}
.dsd-bulkStop .dsd-rowText{font-size:11.5px}
.dsd-btnSm{height:28px;padding:0 9px;font-size:12px;line-height:18px;gap:5px}
.dsd-usageSwitch{display:inline-flex;align-items:center;gap:6px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary,#a8adb7);cursor:pointer;user-select:none;white-space:nowrap}
.dsd-usageSwitch .dsd-check{width:13px;height:13px}
.dsd-usageSwitchSm{font-size:11.5px}
.dsd-bulkNote{margin:6px 2px 0;font-size:11.5px;line-height:17px;color:var(--dsw-alias-label-tertiary,#8b909a)}
/* Nested tree: a deeper indent per level, a visible guide line down the left
   of every child list, and a short connector from that line into each row. */
/* One family per card: the block sits on its own surface, one step off the
   dialog background, with air between blocks so two families never run
   together. The nested guide lines live inside the card. */
.dsd-bulkList{gap:0;padding:0 2px;border:none;background:transparent}
.dsd-bulkBlock{padding:6px 8px 4px;border-radius:12px;border:.5px solid var(--dsw-alias-border-l1,rgba(127,127,127,.18));background:var(--dsw-alias-bg-layer-1,#f4f5f7);margin-bottom:10px}
.dsd-bulkBlock:last-child{margin-bottom:0}
.dsd-bulkBlock > .dsd-branch > .dsd-bulkRow{min-height:34px}
.dsd-bulkBlock > .dsd-branch > .dsd-bulkRow .dsd-bulkTitle{font-weight:600}
.dsd-bulkChildren{display:flex;flex-direction:column;gap:2px;margin-inline-start:13px;padding-inline-start:19px;border-inline-start:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.35))}
.dsd-bulkRow{position:relative}
.dsd-bulkChildren > .dsd-branch > .dsd-bulkRow::before{content:'';position:absolute;left:-19px;top:50%;width:19px;height:1px;background:var(--dsw-alias-border-l2,rgba(127,127,127,.35))}
/* ===== 0.8.0: delete mode, export, and the Session Manager ===== */
.dsd-modes{display:flex;flex-direction:column;gap:5px;padding:9px 11px;border-radius:11px;border:.5px solid var(--dsw-alias-border-l1,rgba(127,127,127,.18));background:var(--dsw-alias-bg-layer-1,#f7f8fa)}
.dsd-modesLabel{font-size:11.5px;color:var(--dsw-alias-label-tertiary,#8b909a)}
.dsd-choiceGroup{display:flex;flex-direction:column;gap:1px}
.dsd-choiceRow{display:flex;align-items:center;gap:7px;font-size:12.5px;line-height:19px;color:var(--dsw-alias-label-primary,#e6e6e6);user-select:none}
.dsd-choiceText{white-space:nowrap}
.dsd-choiceHint{font-size:11.5px;line-height:17px;color:var(--dsw-alias-label-tertiary,#8b909a);margin:0 0 2px 20px}
.dsd-choiceInline{margin:0;flex:1;white-space:normal}
.dsd-choiceBackup{margin-top:4px;padding-top:6px;border-top:.5px solid var(--dsw-alias-border-l1,rgba(127,127,127,.18))}

.dsd-doneNote{font-size:12px;line-height:18px;color:var(--dsw-alias-state-success-primary,#30a46c);margin:0}
.dsd-primary{border:none;background:var(--dsw-alias-state-business-primary,#4a8cff);color:#fff}
.dsd-primary:hover:not(:disabled){filter:brightness(1.06)}
.dsd-dialogManage{width:min(820px,100%);height:min(88vh,900px)}
.dsd-tabs{display:flex;gap:4px;padding:2px;border-radius:10px;background:var(--dsw-alias-bg-layer-2,#1b1d21)}
.dsd-tab{flex:1;height:28px;border:none;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary,#a8adb7);font:inherit;font-size:12.5px;cursor:pointer}
.dsd-tab:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}
.dsd-tabActive{background:var(--dsw-alias-bg-layer-1,#f7f8fa);color:var(--dsw-alias-label-primary,#e6e6e6);font-weight:600}
.dsd-manageScroll{flex:1;min-height:0;overflow:auto;display:flex;flex-direction:column;padding-right:2px}
/* The batch pane owns its own scroll region, so the outer box must not scroll too. */
.dsd-manageScrollBulk{overflow:hidden}
.dsd-manageBody{display:flex;flex-direction:column;gap:10px}
.dsd-manageTools{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.dsd-manageStats{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:12px;color:var(--dsw-alias-label-secondary,#a8adb7)}
.dsd-manageStat{white-space:nowrap}
.dsd-manageList{display:flex;flex-direction:column;gap:6px}
.dsd-manageSubtitle{margin:0;font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary,#a8adb7)}
.dsd-manageRow{display:flex;align-items:center;gap:8px;padding:7px 10px;border-radius:10px;border:.5px solid var(--dsw-alias-border-l1,rgba(127,127,127,.18));background:var(--dsw-alias-bg-layer-1,#f7f8fa)}
.dsd-manageCheckRow{cursor:pointer}
.dsd-manageRowMain{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.dsd-manageTitle{font-size:12.5px;color:var(--dsw-alias-label-primary,#e6e6e6);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsd-manageMeta{font-size:11px;color:var(--dsw-alias-label-tertiary,#8b909a);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsd-manageRowActions{display:flex;gap:5px;flex:none}
.dsd-form{display:flex;flex-direction:column;gap:9px}
.dsd-formRow{display:flex;align-items:center;gap:8px}
.dsd-formLabel{flex:none;width:132px;font-size:12.5px;color:var(--dsw-alias-label-secondary,#a8adb7)}
.dsd-formCheck{display:flex;align-items:center;gap:7px;flex-wrap:wrap}
.dsd-inputSm{flex:0 0 90px;height:28px}
.dsd-formActions{display:flex;gap:6px;padding-top:4px}
.dsd-empty{margin:0;padding:18px 12px;text-align:center;font-size:12.5px;color:var(--dsw-alias-label-tertiary,#8b909a)}
.dsd-choicePathRow{flex-wrap:nowrap;gap:8px}
.dsd-choicePath{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11.5px;color:var(--dsw-alias-label-tertiary,#8b909a);direction:rtl;text-align:left;unicode-bidi:plaintext}
.dsd-formRule{padding:6px 9px;border-radius:9px;border:.5px solid var(--dsw-alias-border-l1,rgba(127,127,127,.18));background:var(--dsw-alias-bg-layer-1,#f7f8fa)}
.dsd-formRuleDesc{margin:2px 0 0 20px;font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary,#8b909a)}
.dsd-textarea{width:100%;box-sizing:border-box;padding:8px 10px;border-radius:9px;border:.5px solid var(--dsw-alias-border-l2,rgba(127,127,127,.32));background:var(--dsw-alias-bg-layer-1,#f7f8fa);color:var(--dsw-alias-label-primary,#e6e6e6);font:inherit;font-size:11.5px;line-height:17px;resize:vertical;font-family:ui-monospace,SFMono-Regular,Consolas,monospace}
.dsd-textarea:focus{outline:none;border-color:var(--dsw-alias-state-business-primary,#4a8cff)}
.dsd-pathLine{word-break:break-all;font-family:ui-monospace,SFMono-Regular,Consolas,monospace}
.dsd-usageRow{gap:10px}
.dsd-usageWorkspace{display:flex;flex-direction:column;gap:8px;flex:1;min-height:0;height:100%;overflow:hidden}
.dsd-usageGroups{display:flex;flex-direction:column;gap:4px;flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding-right:4px;scrollbar-width:thin;scrollbar-color:var(--dsw-alias-border-l2,rgba(127,127,127,.4)) transparent}
.dsd-usageFigures{flex:none;display:flex;flex-direction:column;align-items:flex-end;gap:1px}
.dsd-usageTokens{font-size:11.5px;color:var(--dsw-alias-label-secondary,#a8adb7);font-variant-numeric:tabular-nums;white-space:nowrap}
.dsd-usageBytes{font-size:11px;color:var(--dsw-alias-label-tertiary,#8b909a);font-variant-numeric:tabular-nums;white-space:nowrap}
/* ===== 0.8.2: the merged bulk workspace ===== */
.dsd-bulkWorkspace{display:flex;flex-direction:column;gap:6px;min-height:0;flex:1;height:100%;overflow:hidden}
.dsd-bulkToolsTop{flex-wrap:wrap;gap:6px;padding:2px 0 6px;border-bottom:.5px solid var(--dsw-alias-border-l1,rgba(127,127,127,.18))}
.dsd-bulkWorkspace > *{flex:none}
.dsd-bulkWorkspace > .dsd-wsList{flex:1 1 auto}
.dsd-usageWorkspace > *{flex:none}
.dsd-usageWorkspace > .dsd-usageGroups{flex:1 1 auto}
.dsd-wsList{display:flex;flex-direction:column;gap:4px;min-height:0;flex:1;overflow-y:auto;overscroll-behavior:contain;padding-right:4px;scrollbar-width:thin;scrollbar-color:var(--dsw-alias-border-l2,rgba(127,127,127,.4)) transparent}
.dsd-wsList::-webkit-scrollbar,.dsd-usageGroups::-webkit-scrollbar{width:8px}
.dsd-wsList::-webkit-scrollbar-thumb,.dsd-usageGroups::-webkit-scrollbar-thumb{background:var(--dsw-alias-border-l2,rgba(127,127,127,.35));border-radius:999px}
.dsd-wsList::-webkit-scrollbar-track,.dsd-usageGroups::-webkit-scrollbar-track{background:transparent}
/* A group is never a shrinking flex item: the list scrolls, the rows keep their height. */
.dsd-wsGroup{border-radius:8px;border:.5px solid var(--dsw-alias-border-l1,rgba(127,127,127,.14));overflow:hidden;flex:0 0 auto}
.dsd-wsGroupHead{display:flex;align-items:center;gap:5px;min-height:36px;padding:0 8px;background:var(--dsw-alias-bg-layer-2,#1b1d21);cursor:pointer}
.dsd-wsGroupHead:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.1))}
.dsd-wsIcon{flex:none;display:inline-flex;align-items:center;color:var(--dsw-alias-label-secondary,#a8adb7)}
.dsd-wsTitle{flex:1;min-width:0;font-size:12.5px;font-weight:600;color:var(--dsw-alias-label-primary,#e6e6e6);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsd-wsCount{flex:none;font-size:11px;color:var(--dsw-alias-label-tertiary,#8b909a);font-variant-numeric:tabular-nums;white-space:nowrap}
.dsd-wsBody{display:flex;flex-direction:column;padding:2px 0}
.dsd-bulkNode{display:flex;flex-direction:column}
.dsd-bulkNodeRow{display:flex;align-items:center;gap:5px;min-height:28px;padding:1px 8px 1px 0}
.dsd-bulkNodeRow:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.08))}
.dsd-caretSm{width:16px;height:16px;font-size:10px;line-height:16px}
.dsd-bulkNodeTitle{flex:1;min-width:0;font-size:12px;color:var(--dsw-alias-label-primary,#e6e6e6);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsd-bulkNodeTokens{flex:none;font-size:11px;color:var(--dsw-alias-label-secondary,#a8adb7);font-variant-numeric:tabular-nums;white-space:nowrap}
.dsd-bulkNodeBytes{flex:none;font-size:10.5px;color:var(--dsw-alias-label-tertiary,#8b909a);font-variant-numeric:tabular-nums;white-space:nowrap;min-width:44px;text-align:right}
.dsd-folderSm{width:20px;height:20px}
.dsd-bulkFooterFix{position:sticky;bottom:0;background:var(--dsw-alias-bg-layer-2,#24262a);border:.5px solid var(--dsw-alias-border-l1,rgba(127,127,127,.22));border-radius:12px;padding:8px 10px;margin:6px 0 0;box-shadow:0 -2px 12px rgba(0,0,0,.16)}
.dsd-pager{display:flex;align-items:center;gap:8px;justify-content:flex-end;padding:2px 4px}
`

    // ---- the Session Manager ------------------------------------------------
    /**
     * The manager's local snapshot: the catalog, the measured sizes, the bin and
     * the corpus fingerprint. It is page-local state, kept only so the panes can
     * draw before the network answers; nothing in it is authoritative.
     */
    const MANAGE_CACHE_KEY = 'better-dsh-session-deletetool:manage-cache:v1'

    function readManageCache() {
      try {
        const raw = window.localStorage.getItem(MANAGE_CACHE_KEY)
        if (raw === null || raw === '') return null
        const value = JSON.parse(raw)
        return value !== null && typeof value === 'object' ? value : null
      } catch {
        return null
      }
    }

    function writeManageCache(value) {
      try {
        window.localStorage.setItem(MANAGE_CACHE_KEY, JSON.stringify({ ...value, at: Date.now() }))
      } catch {
        // A full or private quota only costs the next paint's speed.
      }
    }

    /**
     * The manager entry, placed to the left of the bulk trash control.
     *
     * Like the bulk control it registers in the sidebar footer, renders nothing
     * there, and mounts its real button as a sibling of the search slot. It
     * anchors on the bulk control when that one is present, so the two plugin
     * icons stay in one block and neither drifts into the host's icon set.
     */
    function ManageAnchor() {
      useEffect(() => {
        const node = document.createElement('button')
        node.type = 'button'
        node.className = 'dsd-anchor'
        node.setAttribute('data-dsh-plugin', 'better-dsh-session-deletetool')
        node.setAttribute('data-dsd-action', 'manage')
        node.title = t('manage.icon')
        node.setAttribute('aria-label', t('manage.icon'))
        node.innerHTML = manageIconMarkup(BULK_ICON_SIZE)
        const onClick = (event) => {
          event.preventDefault()
          event.stopPropagation()
          setManageOpen(true)
        }
        node.addEventListener('click', onClick)

        const mount = () => {
          const bulk = document.querySelector('[data-dsh-plugin="better-dsh-session-deletetool"][data-dsd-action="batch"]')
          if (bulk !== null && bulk.parentElement !== null) {
            if (node.parentElement !== bulk.parentElement || node.nextElementSibling !== bulk) {
              bulk.parentElement.insertBefore(node, bulk)
            }
            return true
          }
          const slot = document.querySelector('[class*="_searchSlot"]')
          if (slot !== null && slot.parentElement !== null) {
            slot.parentElement.insertBefore(node, slot)
            return true
          }
          const search = document.querySelector('[class*="_searchButton"]')
          if (search !== null && search.parentElement !== null) {
            search.parentElement.insertBefore(node, search)
            return true
          }
          return false
        }

        const observer = new MutationObserver(() => {
          if (!node.isConnected) mount()
        })
        observer.observe(document.body, { childList: true, subtree: true })
        mount()

        return () => {
          observer.disconnect()
          node.removeEventListener('click', onClick)
          node.remove()
        }
      }, [])

      return null
    }

    /** The 18px sliders glyph the manager button draws, as markup. */
    function manageIconMarkup(size) {
      return '<svg viewBox="0 0 16 16" width="' + String(size) + '" height="' + String(size) + '"'
        + ' fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round"'
        + ' stroke-linejoin="round" shape-rendering="geometricPrecision" aria-hidden="true"'
        + ' focusable="false" style="display:block">'
        + '<path d="M3 4.4h2.1M7.9 4.4H13M3 11.6h5.1M10.9 11.6H13"/>'
        + '<circle cx="6.5" cy="4.4" r="1.4"/><circle cx="9.5" cy="11.6" r="1.4"/>'
        + '</svg>'
    }

    /** The `shell.overlay` seat: the Recycle Bin, disk usage, cleanup and settings. */
    function ManageDialog() {
      const open = useSyncExternalStore(subscribeManage, getManageOpen)
      const [page, setPage] = useState('batch')
      const [error, setError] = useState(null)
      const [notice, setNotice] = useState(null)
      const [busy, setBusy] = useState(false)
      const [trash, setTrash] = useState(null)
      const [storage, setStorage] = useState(null)
      const [catalog, setCatalog] = useState(null)
      const [banned, setBanned] = useState(null)
      const [bannedDraft, setBannedDraft] = useState('')
      const [revision, setRevision] = useState('')
      const [sizes, setSizes] = useState({})
      const [scanning, setScanning] = useState(null)
      const [cleanup, setCleanup] = useState(null)
      const [settings, setSettings] = useState(null)
      const [draft, setDraft] = useState(null)
      const [pickedTrash, setPickedTrash] = useState(new Set())
      const [pickedCleanup, setPickedCleanup] = useState(new Set())
      const [confirmPurge, setConfirmPurge] = useState(null)
      const dialog = useRef(null)
      const cancelScan = useRef(false)
      const usageOn = useSyncExternalStore(subscribeUsage, getUsageEnabled)

      const fail = useCallback((reason) => {
        setBusy(false)
        setError(reason instanceof Error ? reason.message : String(reason))
      }, [])

      const loadTrash = useCallback(() => fetchTrash().then(
        (payload) => {
          setTrash(payload)
          setPickedTrash(new Set())
        },
        fail,
      ), [fail])

      const loadStorage = useCallback(() => fetchStorage().then(
        (payload) => setStorage(payload),
        fail,
      ), [fail])

      const loadSettings = useCallback(() => fetchSettings().then(
        (payload) => {
          setSettings(payload)
          setDraft(payload.settings)
        },
        fail,
      ), [fail])

      const loadCatalog = useCallback(() => fetchCatalog(usageOn).then(
        (payload) => setCatalog(payload),
        fail,
      ), [usageOn, fail])

      const loadBanned = useCallback(() => fetchBannedWords().then(
        (payload) => {
          setBanned(payload)
          setBannedDraft(payload.raw ?? '')
        },
        fail,
      ), [fail])

      /** Re-read every pane's data. The size map is dropped so a refresh re-measures. */
      const refreshAll = useCallback(() => {
        setSizes({})
        setCleanup(null)
        loadTrash()
        loadStorage()
        loadCatalog()
        loadBanned()
        loadSettings()
        fetchRevision().then((payload) => { if (payload?.ok === true) setRevision(payload.revision) }, () => {})
      }, [loadTrash, loadStorage, loadCatalog, loadBanned, loadSettings])

      const loadCleanup = useCallback(() => {
        const ids = Array.isArray(storage?.sessions) ? storage.sessions.map((row) => row.id) : []
        fetchCleanup(ids).then(
          (payload) => {
            setCleanup(payload)
            setPickedCleanup(new Set())
          },
          fail,
        )
      }, [storage, fail])

      const close = useCallback(() => {
        if (busy) return
        setManageOpen(false)
        setError(null)
        setNotice(null)
        setConfirmPurge(null)
      }, [busy])

      useEffect(() => {
        if (!open) return undefined
        let alive = true
        setError(null)
        setNotice(null)
        // The cached snapshot draws the panes immediately; the network answers
        // replace it in place. Opening the manager over ninety Sessions now costs
        // one paint instead of one catalog fold.
        const cached = readManageCache()
        if (cached !== null) {
          if (cached.catalog !== undefined && cached.catalog !== null) setCatalog(cached.catalog)
          if (cached.storage !== undefined && cached.storage !== null) setStorage(cached.storage)
          if (cached.sizes !== undefined && cached.sizes !== null) setSizes(cached.sizes)
          if (cached.trash !== undefined && cached.trash !== null) setTrash(cached.trash)
          if (typeof cached.revision === 'string') setRevision(cached.revision)
        }
        Promise.all([
          fetchTrash().then((payload) => { if (alive) setTrash(payload) }, () => {}),
          fetchStorage().then((payload) => { if (alive) setStorage(payload) }, () => {}),
          fetchSettings().then((payload) => {
            if (!alive) return
            setSettings(payload)
            setDraft(payload.settings)
          }, () => {}),
          fetchBannedWords().then((payload) => {
            if (!alive) return
            setBanned(payload)
            setBannedDraft(payload.raw ?? '')
          }, () => {}),
          fetchCatalog(false).then((payload) => { if (alive) setCatalog(payload) }, () => {}),
          fetchRevision().then((payload) => { if (alive && payload?.ok === true) setRevision(payload.revision) }, () => {}),
        ])
        // The usage numbers arrive as a second catalog answer; drawing the list
        // first is the whole point of splitting the request.
        if (usageOn) {
          fetchCatalog(true).then((payload) => { if (alive) setCatalog(payload) }, () => {})
        }
        return () => {
          alive = false
        }
      }, [open, usageOn])

      useEffect(() => {
        if (!open) return
        writeManageCache({ catalog, storage, sizes, trash, revision })
      }, [open, catalog, storage, sizes, trash, revision])

      useEffect(() => {
        if (!open) return undefined
        const timer = setInterval(() => {
          fetchRevision().then((payload) => {
            if (payload?.ok !== true) return
            setRevision((previous) => {
              if (previous !== '' && previous !== payload.revision) refreshAll()
              return payload.revision
            })
          }, () => {})
        }, 30_000)
        return () => clearInterval(timer)
      }, [open, refreshAll])

      useEffect(() => {
        if (!open) return
        const node = dialog.current
        if (node !== null && typeof node.focus === 'function') node.focus()
      }, [open])

      useEffect(() => {
        if (!open || page !== 'cleanup' || storage === null) return
        if (cleanup !== null) return
        loadCleanup()
      }, [open, page, storage, cleanup, loadCleanup])

      if (!open) return null

      const entries = Array.isArray(trash?.entries) ? trash.entries : []
      const rows = Array.isArray(storage?.sessions) ? storage.sessions : []
      const measured = rows.map((row) => ({ ...row, ...(sizes[row.id] ?? {}) })).filter((row) => Number.isFinite(row.bytes))
      const measuredBytes = measured.reduce((sum, row) => sum + (row.bytes ?? 0), 0)
      const topRows = [...measured].sort((left, right) => (right.bytes ?? 0) - (left.bytes ?? 0)).slice(0, 8)
      const candidates = Array.isArray(cleanup?.candidates) ? cleanup.candidates : []

      /** Every listed Session, flattened out of the catalog's Workspace groups. */
      const flattenCatalog = () => {
        if (!Array.isArray(catalog?.workspaces)) return []
        const list = []
        for (const section of catalog.workspaces) {
          for (const row of Array.isArray(section.sessions) ? section.sessions : []) {
            list.push({ ...row, workspaceTitle: section.title })
          }
        }
        return list
      }
      const usageRows = flattenCatalog()
      const tokensOf = (row) => (row?.usage?.disabled === true ? null : (Number.isFinite(row?.usage?.totalTokens) ? row.usage.totalTokens : null))
      const bytesOf = (id) => (Number.isFinite(sizes[id]?.bytes) ? sizes[id].bytes : null)
      const totalTokens = usageRows.reduce((sum, row) => sum + (tokensOf(row) ?? 0), 0)
      const measuredCount = usageRows.filter((row) => bytesOf(row.id) !== null).length
      const usageRowsSorted = [...usageRows].sort((left, right) => (bytesOf(right.id) ?? -1) - (bytesOf(left.id) ?? -1))

      const restoreIds = (trashIds) => {
        if (trashIds.length === 0 || busy) return
        setBusy(true)
        setError(null)
        setNotice(null)
        restoreTrashEntries(trashIds, false).then((payload) => {
          setBusy(false)
          if (payload.ok !== true) {
            const first = Array.isArray(payload.conflicts) && payload.conflicts.length > 0 ? payload.conflicts[0] : null
            setError(t('trash.conflict', {
              n: Array.isArray(payload.conflicts) ? payload.conflicts.length : 0,
              reason: first?.message ?? '',
            }))
            return
          }
          setNotice(t('trash.restored', { n: payload.restored.length }))
          loadTrash()
        }, fail)
      }

      const purgeIds = (trashIds) => {
        if (trashIds.length === 0 || busy) return
        setBusy(true)
        setError(null)
        setNotice(null)
        purgeTrashEntries(trashIds).then((payload) => {
          setBusy(false)
          setConfirmPurge(null)
          const failed = Array.isArray(payload.failed) ? payload.failed.length : 0
          if (failed > 0) setError(payload.failed.map((line) => line.message).join(' / '))
          setNotice(t('trash.purged', { n: Array.isArray(payload.purged) ? payload.purged.length : 0 }))
          loadTrash()
        }, fail)
      }

      const startScan = () => {
        if (scanning !== null || rows.length === 0) return
        cancelScan.current = false
        const ids = rows.map((row) => row.id)
        setScanning({ done: 0, total: ids.length })
        setError(null)
        const step = (offset) => {
          if (cancelScan.current || offset >= ids.length) {
            setScanning(null)
            return
          }
          const batch = ids.slice(offset, offset + 20)
          scanStorage(batch, false).then(
            (payload) => {
              const next = {}
              for (const row of payload.results) next[row.id] = row
              setSizes((previous) => ({ ...previous, ...next }))
              setScanning({ done: Math.min(offset + 20, ids.length), total: ids.length })
              setTimeout(() => step(offset + 20), 0)
            },
            (reason) => {
              setScanning(null)
              fail(reason)
            },
          )
        }
        step(0)
      }

      const cancelScanRun = () => {
        cancelScan.current = true
      }

      const toTrashCandidates = () => {
        const ids = [...pickedCleanup]
        if (ids.length === 0 || busy) return
        setBusy(true)
        setError(null)
        setNotice(null)
        const roots = ids.map((sessionId) => ({ sessionId, descendants: [] }))
        deleteBatch(roots, false, true, 'trash', false).then(
          (payload) => {
            setBusy(false)
            const failed = Array.isArray(payload.failed) ? payload.failed : []
            if (failed.length > 0) setError(failed.map((line) => line.message).join(' / '))
            const moved = Array.isArray(payload.removed) ? payload.removed.length : 0
            setNotice(`${t('cleanup.toTrash')}：${moved}`)
            setCleanup(null)
            loadStorage()
            loadTrash()
          },
          fail,
        )
      }

      const saveDraft = () => {
        if (draft === null || busy) return
        setBusy(true)
        setError(null)
        setNotice(null)
        saveSettings(draft).then(
          (payload) => {
            setBusy(false)
            setSettings(payload)
            setDraft(payload.settings)
            setNotice(t('settings.saved'))
          },
          fail,
        )
      }

      const tabs = [
        ['batch', 'manage.tabBatch'],
        ['usage', 'manage.tabUsage'],
        ['cleanup', 'manage.tabCleanup'],
        ['trash', 'manage.tabTrash'],
        ['settings', 'manage.tabSettings'],
      ]

      const trashRow = (entry) => {
        const title = entry.broken === true
          ? t('trash.broken')
          : (entry.sessions?.[0]?.title !== undefined && entry.sessions[0].title !== ''
            ? entry.sessions[0].title
            : entry.trashId)
        const confirming = confirmPurge === entry.trashId
        return h('div', { className: 'dsd-manageRow', key: entry.trashId }, [
          h('div', { className: 'dsd-manageRowMain', key: 'main' }, [
            h('span', { className: 'dsd-manageTitle', key: 'title', children: title }),
            h('span', {
              className: 'dsd-manageMeta',
              key: 'meta',
              children: [
                t('trash.deletedAt', { time: formatMoment(entry.deletedAt) }),
                t('trash.sessions', { n: entry.totalSessions ?? 0 }),
                t('trash.purgeAt', { time: formatMoment(entry.purgeAfter) }),
                formatBytesText(entry.totalBytes ?? 0),
                entry.expired === true ? t('trash.expired') : '',
              ].filter((part) => part !== '').join(' · '),
            }),
          ]),
          entry.broken === true
            ? null
            : h('div', { className: 'dsd-manageRowActions', key: 'actions' }, [
              h('button', {
                type: 'button',
                className: 'dsd-button dsd-outline dsd-btnSm',
                disabled: busy,
                onClick: () => restoreIds([entry.trashId]),
                children: t('trash.restore'),
              }),
              h('button', {
                type: 'button',
                className: `dsd-button dsd-btnSm ${confirming ? 'dsd-solid dsd-danger' : 'dsd-outline dsd-dangerText'}`,
                disabled: busy,
                onClick: () => {
                  if (!confirming) {
                    setConfirmPurge(entry.trashId)
                    return
                  }
                  purgeIds([entry.trashId])
                },
                children: confirming ? t('trash.confirmPurge', { n: 1 }) : t('trash.purge'),
              }),
            ]),
        ])
      }

      const body = () => {
        if (page === 'batch') {
          // 0.8.2: the merged bulk workspace lives in this tab; the old
          // "open the bulk list" second step is gone.
          return h(BulkWorkspace, { key: 'bulk' })
        }
        if (page === 'trash') {
          return h('div', { className: 'dsd-manageBody', key: 'trash' }, [
            h('p', { className: 'dsd-desc', key: 'desc', children: t('trash.desc') }),
            h('div', { className: 'dsd-manageTools', key: 'tools' }, [
              h('button', {
                type: 'button',
                className: 'dsd-button dsd-outline dsd-btnSm',
                disabled: busy,
                onClick: () => loadTrash(),
                children: t('manage.refresh'),
              }),
              h('button', {
                type: 'button',
                className: 'dsd-button dsd-outline dsd-btnSm',
                disabled: busy || entries.length === 0,
                onClick: () => {
                  setBusy(true)
                  cleanTrash().then((payload) => {
                    setBusy(false)
                    setNotice(t('trash.cleaned', { n: payload.autoPurged?.purged?.length ?? 0 }))
                    loadTrash()
                    loadStorage()
                  }, fail)
                },
                children: t('trash.clean'),
              }),
              h('button', {
                type: 'button',
                className: 'dsd-button dsd-outline dsd-btnSm',
                disabled: busy || entries.length === 0,
                onClick: () => restoreIds(entries.filter((entry) => entry.broken !== true).map((entry) => entry.trashId)),
                children: t('trash.restoreAll'),
              }),
              h('button', {
                type: 'button',
                className: 'dsd-button dsd-outline dsd-btnSm',
                onClick: () => openPluginDirectory('trash').catch(fail),
                children: t('trash.open'),
              }),
              h('button', {
                type: 'button',
                className: `dsd-button dsd-btnSm ${confirmPurge === 'all' ? 'dsd-solid dsd-danger' : 'dsd-outline dsd-dangerText'}`,
                disabled: busy || entries.length === 0,
                onClick: () => {
                  if (confirmPurge !== 'all') {
                    setConfirmPurge('all')
                    return
                  }
                  purgeIds(entries.filter((entry) => entry.broken !== true).map((entry) => entry.trashId))
                },
                children: confirmPurge === 'all' ? t('trash.confirmPurgeAll', { n: entries.length }) : t('trash.purgeAll'),
              }),
            ]),
            trash?.retentionDays !== undefined
              ? h('p', { className: 'dsd-tip', key: 'retention', children: t('trash.retention', { n: trash.retentionDays }) })
              : null,
            entries.length === 0
              ? h('p', { className: 'dsd-empty', key: 'empty', children: t('trash.empty') })
              : h('div', { className: 'dsd-manageList', key: 'list' }, entries.map(trashRow)),
          ])
        }
        if (page === 'usage') {
          // 0.8.3: the bulk pane's tree, read-only, with the corpus card on top.
          return h(UsageWorkspace, {
            key: 'usage',
            sizes,
            scanning,
            busy,
            storage,
            onScan: startScan,
            onCancelScan: cancelScanRun,
            onRefresh: refreshAll,
          })
        }
        if (page === 'cleanup') {
          return h('div', { className: 'dsd-manageBody', key: 'cleanup' }, [
            h('p', { className: 'dsd-desc', key: 'desc', children: t('cleanup.desc') }),
            Array.isArray(trash?.upcoming) && trash.upcoming.length > 0
              ? h('div', { className: 'dsd-manageList', key: 'upcoming' }, [
                h('p', { className: 'dsd-manageSubtitle', key: 'title', children: t('cleanup.upcomingTitle', { n: trash.upcomingCount ?? trash.upcoming.length }) }),
                h('p', { className: 'dsd-tip', key: 'hint', children: t('cleanup.upcomingDesc') }),
                ...trash.upcoming.slice(0, 20).map((entry) => h('div', { className: 'dsd-manageRow', key: entry.trashId }, [
                  h('div', { className: 'dsd-manageRowMain', key: 'main' }, [
                    h('span', { className: 'dsd-manageTitle', key: 'title', children: entry.title }),
                    h('span', {
                      className: 'dsd-manageMeta',
                      key: 'meta',
                      children: `${t('trash.purgeAt', { time: formatMoment(entry.purgeAfter) })} · ${formatBytesText(entry.totalBytes ?? 0)}`,
                    }),
                  ]),
                ])),
                h('div', { className: 'dsd-manageTools', key: 'cleanTools' }, [
                  h('button', {
                    type: 'button',
                    className: confirmPurge === 'expired'
                      ? 'dsd-button dsd-solid dsd-danger dsd-btnSm'
                      : 'dsd-button dsd-outline dsd-dangerText dsd-btnSm',
                    disabled: busy,
                    onClick: () => {
                      if (confirmPurge !== 'expired') {
                        setConfirmPurge('expired')
                        return
                      }
                      setBusy(true)
                      cleanTrash().then(
                        (payload) => {
                          setBusy(false)
                          setConfirmPurge(null)
                          setNotice(t('trash.cleaned', { n: payload.purged?.length ?? 0 }))
                          refreshAll()
                        },
                        fail,
                      )
                    },
                    children: confirmPurge === 'expired'
                      ? t('trash.confirmPurgeAll', { n: trash.upcomingCount ?? 0 })
                      : t('trash.clean'),
                  }),
                ]),
              ])
              : null,
            cleanup === null
              ? h('p', { className: 'dsd-empty', key: 'loading', children: t('manage.loading') })
              : h('div', { className: 'dsd-manageBody', key: 'inner' }, [
                h('p', {
                  className: 'dsd-tip',
                  key: 'policy',
                  children: t('cleanup.policy', {
                    days: cleanup.policy?.idleDays ?? 60,
                    size: formatBytesText(cleanup.policy?.largeBytes ?? 0),
                  }),
                }),
                Array.isArray(cleanup.needsScan) && cleanup.needsScan.length > 0
                  ? h('p', { className: 'dsd-tip', key: 'needsScan', children: t('cleanup.needsScan', { n: cleanup.needsScan.length }) })
                  : null,
                h('div', { className: 'dsd-manageTools', key: 'tools' }, [
                  h('button', {
                    type: 'button',
                    className: 'dsd-button dsd-outline dsd-btnSm',
                    disabled: busy,
                    onClick: () => {
                      setCleanup(null)
                      loadCleanup()
                    },
                    children: t('manage.refresh'),
                  }),
                  h('button', {
                    type: 'button',
                    className: 'dsd-button dsd-solid dsd-danger dsd-btnSm',
                    disabled: busy || pickedCleanup.size === 0,
                    onClick: toTrashCandidates,
                    children: `${t('cleanup.toTrash')}（${pickedCleanup.size}）`,
                  }),
                ]),
                candidates.length === 0
                  ? h('p', { className: 'dsd-empty', key: 'empty', children: t('cleanup.empty') })
                  : h('div', { className: 'dsd-manageList', key: 'list' }, candidates.map((candidate) => h('label', {
                    className: 'dsd-manageRow dsd-manageCheckRow',
                    key: candidate.id,
                  }, [
                    h('input', {
                      type: 'checkbox',
                      className: 'dsd-check',
                      key: 'check',
                      checked: pickedCleanup.has(candidate.id),
                      onChange: () => setPickedCleanup((previous) => {
                        const next = new Set(previous)
                        if (next.has(candidate.id)) next.delete(candidate.id)
                        else next.add(candidate.id)
                        return next
                      }),
                    }),
                    h('div', { className: 'dsd-manageRowMain', key: 'main' }, [
                      h('span', { className: 'dsd-manageTitle', key: 'title', children: candidate.title === '' ? t('batch.untitled') : candidate.title }),
                      h('span', {
                        className: 'dsd-manageMeta',
                        key: 'meta',
                        children: `${formatBytesText(candidate.bytes)} · ${candidate.reasons.join(' · ')}`,
                      }),
                    ]),
                  ]))),
              ]),
          ])
        }
        // settings
        return h('div', { className: 'dsd-manageBody', key: 'settings' }, [
          draft === null
            ? h('p', { className: 'dsd-empty', key: 'loading', children: t('manage.loading') })
            : h('div', { className: 'dsd-form', key: 'form' }, [
              h('p', { className: 'dsd-manageSubtitle', key: 'autoTitle', children: t('settings.autoTitle') }),
              h('label', { className: 'dsd-formRow', key: 'retention' }, [
                h('span', { className: 'dsd-formLabel', children: t('settings.retention') }),
                h('input', {
                  className: 'dsd-input dsd-inputSm',
                  type: 'number',
                  min: 1,
                  max: 3650,
                  value: draft.trashRetentionDays,
                  onChange: (event) => setDraft({ ...draft, trashRetentionDays: Number(event.target.value) }),
                }),
              ]),
              h('label', { className: 'dsd-formCheck', key: 'auto' }, [
                h('input', {
                  type: 'checkbox',
                  className: 'dsd-check',
                  checked: draft.autoCleanup,
                  onChange: () => setDraft({ ...draft, autoCleanup: !draft.autoCleanup }),
                }),
                h('span', { className: 'dsd-choiceText', children: t('settings.autoCleanup') }),
                h('span', { className: 'dsd-choiceHint dsd-choiceInline', children: t('settings.autoCleanupHint') }),
              ]),
              h('p', { className: 'dsd-manageSubtitle', key: 'exportTitle', children: t('settings.exportTitle') }),
              h('label', { className: 'dsd-formRow', key: 'format' }, [
                h('span', { className: 'dsd-formLabel', children: t('settings.exportFormat') }),
                h(SelectBox, {
                  value: draft.exportFormat ?? 'markdown',
                  ariaLabel: t('settings.exportFormat'),
                  options: [
                    { value: 'markdown', label: t('export.md') },
                    { value: 'html', label: t('export.html') },
                    { value: 'json', label: t('export.json') },
                    { value: 'zip', label: t('export.zip') },
                  ],
                  onChange: (next) => setDraft({ ...draft, exportFormat: next }),
                }),
              ]),
              h('div', { className: 'dsd-formRow', key: 'exportDir' }, [
                h('span', { className: 'dsd-formLabel', children: t('settings.exportDir') }),
                h('input', {
                  className: 'dsd-input',
                  type: 'text',
                  placeholder: t('settings.dirHint'),
                  value: draft.exportDirectory,
                  onChange: (event) => setDraft({ ...draft, exportDirectory: event.target.value }),
                }),
                h('button', {
                  type: 'button',
                  className: 'dsd-button dsd-outline dsd-btnSm',
                  key: 'choose',
                  onClick: () => {
                    selectDirectory().then(
                      (payload) => { if (payload.canceled !== true) setDraft({ ...draft, exportDirectory: payload.path }) },
                      fail,
                    )
                  },
                  children: t('export.choose'),
                }),
              ]),
              h('p', { className: 'dsd-manageSubtitle', key: 'redactTitle', children: t('settings.redactTitle') }),
              h('label', { className: 'dsd-formCheck', key: 'redact' }, [
                h('input', {
                  type: 'checkbox',
                  className: 'dsd-check',
                  checked: draft.redaction?.enabled !== false,
                  onChange: () => setDraft({
                    ...draft,
                    redaction: { ...draft.redaction, enabled: !(draft.redaction?.enabled !== false) },
                  }),
                }),
                h('span', { className: 'dsd-choiceText', children: t('settings.redact') }),
              ]),
              h('label', { className: 'dsd-formRow', key: 'pathMode' }, [
                h('span', { className: 'dsd-formLabel', children: t('settings.pathMode') }),
                h(SelectBox, {
                  value: draft.redaction?.pathMode ?? 'all',
                  ariaLabel: t('settings.pathMode'),
                  options: [
                    { value: 'all', label: t('settings.pathModeAll') },
                    { value: 'user', label: t('settings.pathModeUser') },
                  ],
                  onChange: (next) => setDraft({
                    ...draft,
                    redaction: { ...draft.redaction, pathMode: next },
                  }),
                }),
              ]),
              ...(Array.isArray(settings?.redactionCategories) ? settings.redactionCategories : []).map((category) => h('div', {
                className: 'dsd-formRule',
                key: category.id,
              }, [
                h('label', { className: 'dsd-formCheck', key: 'row' }, [
                  h('input', {
                    type: 'checkbox',
                    className: 'dsd-check',
                    checked: draft.redaction?.categories?.[category.id] !== false,
                    onChange: () => setDraft({
                      ...draft,
                      redaction: {
                        ...draft.redaction,
                        categories: {
                          ...draft.redaction?.categories,
                          [category.id]: !(draft.redaction?.categories?.[category.id] !== false),
                        },
                      },
                    }),
                  }),
                  h('span', { className: 'dsd-choiceText', children: category.label }),
                ]),
                h('p', { className: 'dsd-formRuleDesc', key: 'desc', children: category.description }),
              ])),
              h('p', { className: 'dsd-tip', key: 'redactNote', children: t('settings.redactNote') }),
              h('p', { className: 'dsd-manageSubtitle', key: 'bannedTitle', children: t('settings.bannedTitle') }),
              h('p', { className: 'dsd-tip dsd-pathLine', key: 'bannedPath', children: banned?.file ?? '' }),
              h('textarea', {
                className: 'dsd-textarea',
                key: 'banned',
                rows: 5,
                spellCheck: false,
                value: bannedDraft,
                onChange: (event) => setBannedDraft(event.target.value),
              }),
              h('div', { className: 'dsd-formActions', key: 'bannedActions' }, [
                h('button', {
                  type: 'button',
                  className: 'dsd-button dsd-outline dsd-btnSm',
                  disabled: busy,
                  onClick: () => {
                    setBusy(true)
                    saveBannedWords(bannedDraft).then(
                      (payload) => {
                        setBusy(false)
                        setBanned(payload)
                        setNotice(t('settings.bannedSaved'))
                        setCleanup(null)
                      },
                      fail,
                    )
                  },
                  children: t('settings.bannedSave'),
                }),
                h('button', {
                  type: 'button',
                  className: 'dsd-button dsd-outline dsd-btnSm',
                  onClick: () => openPluginDirectory('plugin').catch(fail),
                  children: t('manage.openPlugin'),
                }),
              ]),
              h('p', { className: 'dsd-manageSubtitle', key: 'backupTitle', children: t('settings.backupTitle') }),
              h('div', { className: 'dsd-formRow', key: 'backupDir' }, [
                h('span', { className: 'dsd-formLabel', children: t('settings.backupDir') }),
                h('input', {
                  className: 'dsd-input',
                  type: 'text',
                  placeholder: t('settings.dirHint'),
                  value: draft.backupDirectory,
                  onChange: (event) => setDraft({ ...draft, backupDirectory: event.target.value }),
                }),
              ]),
              h('div', { className: 'dsd-formActions', key: 'actions' }, [
                h('button', {
                  type: 'button',
                  className: 'dsd-button dsd-primary dsd-btnSm',
                  disabled: busy,
                  onClick: saveDraft,
                  children: t('settings.save'),
                }),
                h('button', {
                  type: 'button',
                  className: 'dsd-button dsd-outline dsd-btnSm',
                  onClick: () => openPluginDirectory('exports').catch(fail),
                  children: t('settings.openExports'),
                }),
              ]),
            ]),
        ])
      }

      return h('div', {
        className: 'dsd-overlay',
        role: 'presentation',
        onKeyDownCapture: (event) => {
          if (event.key === 'Escape') {
            event.stopPropagation()
            close()
          }
        },
      }, [
        h('div', { className: 'dsd-mask', key: 'mask', 'aria-hidden': true, onClick: close }),
        h('div', {
          className: 'dsd-dialog dsd-dialogManage',
          key: 'dialog',
          ref: dialog,
          tabIndex: -1,
          role: 'dialog',
          'aria-modal': 'true',
          'aria-label': t('manage.title'),
        }, [
          h('div', { className: 'dsd-head', key: 'head' }, [
            h('span', { className: 'dsd-headIcon', key: 'icon', 'aria-hidden': true, children: treeGlyph('trash', 16) }),
            h('h2', { className: 'dsd-title', key: 'title', children: t('manage.title') }),
            h('button', {
              type: 'button',
              className: 'dsd-close',
              key: 'close',
              'aria-label': t('manage.close'),
              onClick: close,
              children: '×',
            }),
          ]),
          h('div', { className: 'dsd-tabs', key: 'tabs' }, tabs.map(([value, label]) => h('button', {
            type: 'button',
            key: value,
            className: `dsd-tab${page === value ? ' dsd-tabActive' : ''}`,
            onClick: () => setPage(value),
            children: t(label),
          }))),
          error === null ? null : h('p', { className: 'dsd-error', key: 'error', children: `${t('manage.failed')}：${error}` }),
          notice === null ? null : h('p', { className: 'dsd-doneNote', key: 'notice', children: notice }),
          h('div', {
            className: `dsd-manageScroll${page === 'batch' || page === 'usage' ? ' dsd-manageScrollBulk' : ''}`,
            key: 'body',
          }, body()),
        ]),
      ])
    }

    /** Mount the plugin's stylesheet with its components. */
    function Styles() {
      return h('style', { 'data-dsh-plugin': 'better-dsh-session-deletetool', children: CSS })
    }

    /** The menu row and its dialog, wrapped so the stylesheet travels with them. */
    function WithStyles(Component) {
      function StyledComponent(props) {
        return h(React.Fragment, null, h(Styles, { key: 'style' }), h(Component, { ...props, key: 'body' }))
      }
      StyledComponent.displayName = `BetterSessionDeletetool(${Component.name})`
      return StyledComponent
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        const locale = ctx.get('locale')
        if (locale !== undefined && typeof locale.register === 'function' && typeof locale.bind === 'function') {
          ctx.effect(() => locale.register(NS, { zh: DICT.zh, en: DICT.en }), 'better-dsh-session-deletetool: locale')
          translate = locale.bind(NS)
        }
        ctx.slots.inject('sidebar.workspaces.session.menu.item', () =>
          ctx.slots.register(
            { name: 'sidebar.workspaces.session.menu.item', id: 'better-dsh-session-deletetool', order: 500, locale: NS },
            WithStyles(DeleteSessionMenuItem),
          ),
        )
        ctx.slots.inject('shell.overlay', () =>
          ctx.slots.register(
            { name: 'shell.overlay', id: 'better-dsh-session-deletetool-dialog', order: 60, locale: NS },
            WithStyles(DeleteSessionDialog),
          ),
        )
        // The bulk entry lives in the sidebar foot: it renders only a hidden
        // placeholder and mounts the real control just ahead of the browsing
        // region's own search slot, which is what puts it beside the search
        // icon without shadowing the shipped WorkspaceBrowser that owns that
        // `single` slot — and keeps it visible when a themed build hides the
        // slot itself.
        ctx.slots.inject('sidebar.footer.action', () =>
          ctx.slots.register(
            { name: 'sidebar.footer.action', id: 'better-dsh-session-deletetool-bulk', order: 40, locale: NS },
            WithStyles(BulkDeleteAnchor),
          ),
        )
        ctx.slots.inject('shell.overlay', () =>
          ctx.slots.register(
            { name: 'shell.overlay', id: 'better-dsh-session-deletetool-bulk-dialog', order: 61, locale: NS },
            WithStyles(BulkDeleteDialog),
          ),
        )
        // 0.8.0: one export row in the same "⋯" menu, plus the Session Manager
        // entry and its dialog. The manager registers in the sidebar footer like
        // the bulk control, and mounts its button beside that one.
        ctx.slots.inject('sidebar.workspaces.session.menu.item', () =>
          ctx.slots.register(
            { name: 'sidebar.workspaces.session.menu.item', id: 'better-dsh-session-deletetool-export', order: 490, locale: NS },
            WithStyles(ExportSessionMenuItem),
          ),
        )
        ctx.slots.inject('shell.overlay', () =>
          ctx.slots.register(
            { name: 'shell.overlay', id: 'better-dsh-session-deletetool-export-dialog', order: 62, locale: NS },
            WithStyles(ExportDialog),
          ),
        )
        ctx.slots.inject('shell.overlay', () =>
          ctx.slots.register(
            { name: 'shell.overlay', id: 'better-dsh-session-deletetool-manage-dialog', order: 63, locale: NS },
            WithStyles(ManageDialog),
          ),
        )
      },
      /**
       * The pure halves of the bulk dialog, reachable only from a test run.
       *
       * The harness loads this file in the page; nothing else can see these
       * functions, and the property costs one boolean check at load.
       */
      ...(globalThis.__DSD_TEST__ === true
        ? {
          __test: {
            buildForest,
            subtreeIds,
            setBulkOpen,
            failureOf,
            UsageWorkspace,
            BulkWorkspace,
            SelectBox,
          },
        }
        : {}),
    }
  },
})
