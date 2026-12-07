# better-dsh-session-deletetool

**Delete a DeepSeek Harness conversation into a bin you can restore from, and manage the whole family around it.**

DSH ships archive only, and its persistence seam has no deletion API. This plugin adds a real delete, then wraps it in the things a delete should have had: a Recycle Bin that keeps the original path, the Workspace slot and the parent relation, a ZIP backup that must succeed before a delete may start, exports in four formats with one shared redaction pass, and exact disk usage for conversations, Workspaces, the bin and the backup folder.

[中文说明](README.zh-CN.md)

---

## What it adds

### Delete, and get it back

- **Delete into the Recycle Bin.** The default delete *moves* the family into `<DSH_HOME>/plugin-data/better-dsh-session-deletetool/trash/`. Each operation is one entry with a manifest that records every Session's id, original directory, stored header, title, parent relation, file list and exact byte size, plus the Workspace slot, the archive/pin state, the deletion time and the planned purge time.
- **Permanent delete.** Still available, behind its own radio in the dialog. It removes the log directory, the Workspace account, archive and pin membership and the projection-cache record.
- **Restore.** A restore checks every conflict before moving a byte: a live id again, or an occupied original directory. A conflict refuses the whole entry, nothing is overwritten. A clean restore puts the files back, reattaches the Workspace, restores archive/pin membership and drops the stale projection checkpoint.
- **Retention and cleanup.** Thirty days by default, configurable. Expired entries are purged when the bin is opened, or on the explicit "purge expired" press. A permanent purge needs `confirm: true` in the request.
- **Backup before deleting.** A switch in both dialogs. The Host writes one ZIP before the first file moves; a backup that fails aborts the delete. A batch takes one archive over every Session it is about to touch.

### The family, usage and bulk work

- **The conversation family, as a tree.** A main conversation, its forked conversations and its subagents, nested by `parentSession`. A subagent that spawned its own subagent sits one level deeper.
- **Usage per conversation.** A node counts only the requests it made itself. A parent also shows `own/family`. Cache hit rate = hit / (hit + miss + write). Forked logs skip the inherited prefix and requests are de-duplicated by message id. The **Usage & size** pane draws the same family tree, one workspace group at a time, with the corpus card on top: conversations, total tokens, hit rate and measured disk usage.
- **Local folders.** A folder button on every row. The Host resolves the path through `sessionPersistence.locate`, and the open route takes a Session id, never a path.
- **Bulk management.** One scrolling workspace per corpus: search, sort by last activity / tokens / hit rate, filters by kind and Workspace, collapsible project groups holding their real family trees, family selection on a single click (a double click takes only that row), delete selected, and delete all behind a second confirmation. There is no paging: every group opens by default and the list scrolls.

### Export, redaction and storage

- **Four export formats.** Markdown (turns, roles, timestamps, tool calls with arguments and result), HTML (one self-contained file, no network fetch), JSON (the raw logical events, field for field), ZIP (every Session's Markdown, JSON, metadata and optionally the original artifact directory). The dialog shows the destination folder, offers a native folder chooser, and can save that folder and format as the default. Files are written to a temporary sibling and renamed.
- **One redaction engine for every format.** A rule registry collects spans over the original text, resolves overlaps by priority and length, and rewrites the text once from the last span backwards. Eight independently switched categories: local paths (whole path, or only the account name), API keys and credentials (known prefixes, keyword-anchored high-entropy strings, JWT, Bearer), phones (China and E.164), email, ID and bank-card numbers (checksum and Luhn validated), IP addresses, user-maintained banned words, and URL query secrets. The same value keeps the same placeholder inside one export (`<PATH_1>`, `<CREDENTIAL_2>`); the map is memory-only. A second scan reports what still matched. Banned words live in `banned-words.txt` beside the settings.
- **Disk usage.** Exact bytes per Session, measured from `stat` calls, never an estimate. The index is read once, sizes are scanned in batches of twenty with progress and a cancel, and a measurement is cached against the log's size and mtime. The view shows `measured/total`, so a partial scan cannot read as a whole one. Each usage tree row carries its own bytes, and the corpus card carries the measured total.
- **Cleanup suggestions.** The pane opens with what the next automatic cleanup would remove (expired Recycle Bin entries with their purge time), then age/size/archived/orphan suggestions. Nothing in either list is deleted by the pane; the expired list carries one explicit, twice-confirmed purge.
- **Cache, refresh and auto-refresh.** The manager keeps its snapshot in `localStorage`, draws from it at once, then replaces it with the network answer. Every pane has a refresh control, and a 30-second poll asks `/revision` whether any log changed before paying for a re-read.

### The one entry

- The trash control beside the Workspace search opens the Session Manager. Its five panes are **Bulk delete**, **Usage & size**, **Cleanup**, **Recycle Bin** and **Settings**. The bulk pane is one scrolling workspace with collapsible project groups and no paging. The usage pane draws the same family tree with a corpus card on top (conversations, total tokens, hit rate, disk usage). The settings pane holds auto-delete (retention and the on-open switch), export defaults (format and folder, with a native picker), redaction (master switch, eight category switches, path mode, banned-word editor with its file path) and the backup folder. A directory inside the DSH data root is refused.

## Install

All routes go through DSH's plugin manager:

```bash
npm install better-dsh-session-deletetool
```

- GitHub: `plugin_manager { action: "install_bundle", target: "github:Lzcdebear/better-dsh-session-deletetool" }`
- Local copy: `plugin_manager { action: "install_bundle", target: "<absolute path to the unpacked folder>" }`
- Tarball: `https://github.com/Lzcdebear/better-dsh-session-deletetool/archive/refs/heads/main.tar.gz`

Refresh the page after installing. Changes to the Host half need a full restart of DSH.

To remove: `plugin_manager { action: "remove_bundle", target: "better-dsh-session-deletetool" }`.

The plugin writes nothing outside `<DSH_HOME>/plugin-data/better-dsh-session-deletetool/` and the Session directories it moves or restores.

## Usage

**One conversation.** Open a session's `⋯` menu and pick **Delete conversation**. The dialog shows the family tree, the usage, the delete mode, the backup switch and a folder button on every row. **Export conversation** sits one row below and opens the export dialog, which shows the destination folder and can save it as the default.

**The manager.** Press the trash control in the Workspace header, left of the search icon. The Session Manager opens on **Bulk delete**, one scrolling workspace: search, sort, filters and refresh on top, collapsible project groups holding their real family trees, and a fixed action bar below. There is no paging; every group opens and the list scrolls. **Usage & size** draws the same tree with own/family tokens and measured bytes per row and the corpus card on top, **Cleanup** shows the next automatic purge and the suggestions (60 days of inactivity by default), **Recycle Bin** lists the bin, and **Settings** holds the defaults and the redaction policy.

**The session index.** The bulk pane reads one file, `<plugin-data>/session-index.json`, which the Host builds once and reuses, so opening the pane never replays every log. A missing or stale index (another day, or older than two hours) refreshes automatically on first open; the refresh button reads 「刷新中」 and is disabled while a build runs.

**Recycle Bin.** Each entry shows its title, deletion time, session count, planned purge time and size, with **Restore** and **Delete permanently** on the row. **Restore all** and **Empty the Recycle Bin** sit in the toolbar; emptying it needs a second press.

Before deleting, the Host asks DSH's own activity admission. Running work is reported; it is stopped only after you confirm.

## HTTP surface

Same-origin routes on `ctx.webServer`:

| Route | Method | Purpose |
|---|---|---|
| `/better-dsh-session-deletetool/inspect?sessionId=…` | GET | state, family rows, usage and folder per node |
| `/better-dsh-session-deletetool/delete` | POST | `{ sessionId, stop?, descendants?, mode?, backup?, cleanCache? }` |
| `/better-dsh-session-deletetool/catalog` | GET | every session with usage and folder, plus a corpus summary |
| `/better-dsh-session-deletetool/delete-batch` | POST | `{ roots, stop?, mode?, backup?, cleanCache? }` |
| `/better-dsh-session-deletetool/trash` | GET | the Recycle Bin, its totals and what auto-cleanup removed |
| `/better-dsh-session-deletetool/trash-restore` | POST | `{ trashIds, force? }` |
| `/better-dsh-session-deletetool/trash-purge` | POST | `{ trashIds, confirm: true }` |
| `/better-dsh-session-deletetool/trash-clean` | POST | purge every expired entry |
| `/better-dsh-session-deletetool/settings` | GET/POST | read or write the plugin settings |
| `/better-dsh-session-deletetool/storage` | GET | the index, Workspaces and the plugin's own store sizes |
| `/better-dsh-session-deletetool/storage-scan` | POST | `{ ids, fresh? }` — measure one batch |
| `/better-dsh-session-deletetool/cleanup` | POST | `{ ids?, policy? }` — suggestions only |
| `/better-dsh-session-deletetool/export` | POST | `{ targets, format, redact?, includeFiles? }` |
| `/better-dsh-session-deletetool/backup` | POST | `{ targets, directory?, label? }` |
| `/better-dsh-session-deletetool/preview-redaction` | POST | `{ sessionId }` — masked Markdown preview |
| `/better-dsh-session-deletetool/usage-batch` | POST | `{ ids }` — fold usage for one batch |
| `/better-dsh-session-deletetool/open-directory` | POST | `{ sessionId }` |
| `/better-dsh-session-deletetool/open-cache` | POST | open DSH's projection-cache folder |
| `/better-dsh-session-deletetool/open-plugin-dir` | POST | `{ which: plugin / trash / backups / exports }` |
| `/better-dsh-session-deletetool/select-directory` | POST | `{ }` — one native folder chooser |
| `/better-dsh-session-deletetool/banned-words` | GET/POST | read or write the banned-word file |
| `/better-dsh-session-deletetool/revision` | GET | the corpus fingerprint, for the automatic refresh |
| `/better-dsh-session-deletetool/index` | GET | the stored session index and its age |
| `/better-dsh-session-deletetool/index-refresh` | POST | rebuild the index (one writer at a time) |
| `/better-dsh-session-deletetool/refresh-stats` | POST | drop the plugin's cached usage and size folds |

Every route carries a loopback and same-origin gate, so another page cannot reach them.

## Data layout

```
<DSH_HOME>/plugin-data/better-dsh-session-deletetool/
  settings.json          retention, auto-cleanup, directories, redaction
  banned-words.txt       the user's word list (plain words and /regex/)
  session-index.json     the bulk workspace's one-file snapshot
  trash/<trashId>/       manifest.json + payload/<sessionId>/
  backups/<stamp>.zip    pre-delete and manual backups
  exports/               rendered Markdown, HTML, JSON and family ZIPs
```

## Layout

| File | Role |
|---|---|
| `host.js` | Host half: the routes, the delete flow, the catalog and the family walk |
| `session-model.js` | Usage folding, directory resolution, cache invalidation |
| `session-service.js` | The one delete/restore/backup/export service every route calls |
| `trash-store.js` | Soft delete, conflict-checked restore, purge, retention |
| `backup-store.js` | Streaming ZIP backups and the backup manifest |
| `export-formats.js` | Markdown, HTML and JSON renderers plus the export writer |
| `storage-scan.js` | Exact per-Session measurement with batching and caching |
| `cleanup.js` | The cleanup heuristic; suggestions only, never a delete |
| `redact.js`, `redact-rules.js` | The shared redaction pass and its rule table |
| `zip-writer.js` | A minimal streaming STORE ZIP writer with CRC-32 |
| `fs-utils.js`, `plugin-paths.js` | Measurement, moves, settings and the plugin store |
| `client.js` | Client half: the menu rows, the two delete dialogs, the export dialog, the manager |
| `test/` | Route tests, management tests and unit tests |

Styles use host theme tokens (`--dsw-alias-*`) only, so light and dark both read; the UI is localized (English / 简体中文) through the Client locale service. Every dropdown is the same `SelectBox` (trigger + listbox) styled from one `--dsd-select-*` token set, including its menu, option states and focus ring.

## Known limits

- A restore refuses a conflicting entry instead of merging it. Resolving the conflict (moving the occupying directory, or deleting the live record) is a manual step, by design.
- A Session that DSH cannot locate through `sessionPersistence.locate` has no directory to move; the Recycle Bin records it as metadata-only and a restore only reattaches the records.
- Usage is folded from each log on first read. The manager draws from its cache and folds afterwards, so the wait no longer blocks the rows; the first fold of a large corpus still costs the same as before.
- ZIP files are stored, not deflated: a backup is as large as the Session directory. That is the price of a dependency-free, streaming writer.
- Auto-cleanup is off by default. When it is on, opening the bin purges entries past their retention; the Cleanup pane always lists them first.
- Redaction is best-effort. The engine validates phone, ID, bank-card and IP shapes, but a secret written in a shape no rule recognises can survive; a second scan reports residual matches rather than promising none.
- The automatic refresh polls `/revision` every 30 seconds. A fingerprint based on size and mtime cannot see a same-length rewrite inside the same second.

## Development

```sh
node --test test/host.test.mjs test/units.test.mjs test/manage.test.mjs
```

## Thanks

Issues and reports that shaped earlier versions:

- [@rowan-firm](https://github.com/rowan-firm)
- [@Wolf-Keys](https://github.com/Wolf-Keys)

## License

[MIT](LICENSE)

## Author

- Bilibili: <https://space.bilibili.com/220996778>
