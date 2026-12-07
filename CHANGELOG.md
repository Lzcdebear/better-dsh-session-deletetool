# Changelog

## 0.8.6

**One scroll instead of pages, and one dropdown for the whole plugin.**

- **No more paging.** The bulk pane dropped its page state, page count and
  previous/next controls. Every workspace group opens by default and all
  conversations live in one list that scrolls, so selection, search and
  filtering always act on the whole corpus.
- **One dropdown component.** All twelve native `<select>` controls (export
  dialog, both bulk dialogs, usage pane and settings) were replaced by one
  `SelectBox`: a trigger button plus a listbox panel. Trigger: 10px radius,
  36px high (30px compact), soft border, chevron that flips when open, hover /
  focus / disabled / pressed states. Menu: 13px radius, dark floating panel,
  thin border and shadow, 5px inset, 32px options with hover, selected
  (accent tint + check mark), keyboard focus and disabled states.
- **One set of tokens.** `--dsd-select-*` variables own the radius, heights,
  background, border, shadow and spacing, so a theme change is one edit rather
  than a per-page stylesheet.

## 0.8.5

**Workspace groups read as folders, and the usage tree keeps families together.**

- Workspace group headers now use the folder glyph instead of the session glyph.
- **Workspace filter fixed.** The bulk pane's session entries did not carry
  `workspaceId`, so choosing any workspace matched nothing and the list went
  blank. Each entry now carries its workspace and the filter works.
- The subagent option was removed from the kind filter in both the bulk pane and
  the legacy bulk dialog.
- **Usage & size uses the bulk tree.** The pane builds one global forest and each
  workspace takes the roots it owns, so a subagent whose own workspace is
  `ungrouped` still hangs under the conversation that spawned it. Indentation is
  16px per level.
- The bulk action bar is a 12px rounded dark panel with a thin border and a soft
  shadow instead of a square black strip.

## 0.8.4

**No more squeezed rows, and cleanup lists names.**

- **Squeezing fixed.** A workspace group was a shrinking flex item with
  `overflow:hidden`, so its automatic minimum height collapsed and the browser
  compressed the rows instead of scrolling. Groups are now `flex:0 0 auto`;
  the list owns the scroll, fixed blocks stay `flex:none`, and the scrollbar is
  8px.
- Cleanup suggestions read title snapshots in one batch and fall back to the
  project directory name, so the pane lists conversations by name instead of id.
- The default idle rule is 60 days (was 90) and the reason line reads
  「超过 N 天未更新」.

## 0.8.3

**Selection, scrolling, cleanup and the single-conversation menu.**

- **Bulk selection follows 0.7.5 again.** A single click takes the whole family
  under a row; a double click takes only that row. The two are separated by the
  deferred-toggle window so a double click never flashes through two singles.
- The bulk list scrolls inside its own region instead of pushing the dialog
  past the viewport.
- **Usage & size became a tree.** Workspace groups hold the same family tree as
  the bulk pane, each row shows own/family tokens and measured bytes, and the
  0.7.5 corpus card sits on top with a fourth metric, disk usage.
- **Single-conversation menu.** Export conversation moved above delete and reads
  in the normal text colour; delete stays below in red.
- **Cleanup no longer fails with `HTTP 200`.** The route returned the suggestion
  object without `ok:true`, which the client read as a failure.

## 0.8.2

**One bulk-delete workspace, and a session index that makes it instant.**

- **The two bulk screens are one.** The 「批量会话删除」 tab no longer shows a
  project list and a separate 「打开批量删除列表」 button. It is a single
  workspace: the search, sort, kind filter, workspace filter and refresh controls
  sit on top, the project directories are collapsible one-line groups below them,
  and each group holds its real family tree. Selection, paging and deletion
  reuse the existing bulk logic untouched.
- **Collapsible project groups.** Each group is one compact row: a caret, a
  project checkbox (all / partial / none over its sessions), the directory name
  and the session count. A group opens to its family roots; a search that
  matches inside it auto-expands it.
- **Compact session rows.** A row is one line: caret, four-state checkbox, kind
  glyph, name, status badges, `own/family` tokens and bytes, and the folder
  button. Children indent under their parent with the same tree the bulk dialog
  drew, so a subagent's own subagent still nests one level deeper.
- **Paging counts families.** Page size is roots per page; a family is never cut
  across a boundary, selection survives page changes, and expanded groups stay
  expanded.
- **The session index.** A new Host module (`session-index.js`) builds one file,
  `<plugin-data>/session-index.json`, holding the Workspace groups, every
  Session's parent/child relation, its own token fold and its measured bytes.
  The bulk workspace reads that file instead of asking for a fresh catalog and a
  log fold on every open. A build is atomic (temp file + rename) and serialised:
  a second refresh while one runs answers `index-busy`, and the button reads
  「刷新中」 and is disabled meanwhile.
- **Refresh policy.** A missing index, or one from another day or older than two
  hours, triggers one automatic refresh on first open; a fresh index draws
  immediately. The index status line shows when it was built, and the pane says
  「使用批量删除前请先刷新」 until the first build finishes.
- **New routes:** `/index` (read the stored index and its age) and
  `/index-refresh` (rebuild, refusing concurrency). Tests: 59.

## 0.8.1

**One entry, five panes, and a redaction engine worth the name.**

- **One entry.** The separate sliders button is gone. The trash control beside
  the Workspace search opens the Session Manager, and the manager's first pane
  is the bulk delete it used to open directly. Every Session row anywhere in the
  plugin now uses the same card: a title, a fact line and figures on the right.
- **Five panes.** **Bulk delete** · **Usage & size** · **Cleanup** · **Recycle
  Bin** · **Settings**. The bulk pane keeps every 0.7.x selection, filter and
  paging behaviour and drops the corpus token card, which the usage pane now
  owns.
- **Usage & size.** Each conversation's own tokens and exact bytes, with a total
  for each and a measured count ("72/107 measured"). Paths, the bin, the backup
  folder and the export folder are reported beside it.
- **Cleanup.** The pane now opens with what the next automatic cleanup would
  remove (expired Recycle Bin entries, with their purge time and size), then the
  heuristic suggestions. Nothing in either list is deleted by the pane itself;
  the expired list carries one explicit, twice-confirmed purge button.
- **Settings.** Auto-delete (retention days and the on-open switch), export
  defaults (format and folder, with a native folder picker), redaction (master
  switch, per-category switches with their own explanation line, and the path
  mode), the banned-word editor with its file path, and the backup folder.
- **Export paths.** The export dialog shows the destination, offers "choose
  folder", and a "set as default path" switch that writes the format and folder
  back to the settings. Files are written to a temporary sibling and renamed, so
  a failed write leaves no half file.
- **Cache, refresh and auto-refresh.** The manager keeps its catalog, sizes, bin
  and fingerprint in `localStorage`, draws from that snapshot immediately, and
  replaces it with the network answer. Every pane has a refresh control, and a
  30-second poll asks `/revision` (a size+mtime hash of every log) whether
  anything changed before paying for a re-read.
- **The redaction engine is rewritten.**
  - A rule registry (`{ id, category, priority, detect, validate }`) in which a
    new category is a new rule, not a change to the pipeline.
  - One pass: every rule reports spans, overlaps resolve by priority then
    length, and the text is rewritten from the last span backwards.
  - Stable placeholders (`<PATH_1>`, `<CREDENTIAL_2>`): the same value maps to
    the same marker inside one export; the map lives in memory only.
  - Structured walking: strings are masked as values (so a JSON export keeps its
    shape), and fields named `apiKey`, `authorization`, `password`, `token` … are
    masked by name alone.
  - Validators: Chinese ID checksum, Luhn for bank cards, IPv4 range, entropy
    ≥ 3.5 bits/char within 80 characters of a credential keyword, with UUID /
    git hash / hex digest exclusions.
  - Eight independently switched categories: paths (whole path or account name
    only), credentials, phones (CN + E.164), email, identity numbers, IP, banned
    words, and URL query secrets.
  - Banned words live in `banned-words.txt` beside the settings, are edited from
    the settings pane, are NFKC-normalized and case-insensitive, and accept
    plain words, `re:<pattern>` and `/pattern/flags`.
  - A second scan of the masked output reports what still matched, and the UI
    carries the "best-effort, review before sharing" line.
- **Folder picking.** Export and backup destinations can be chosen through DSH's
  own `ctx.directoryPicker` (`/select-directory`), so the dialog is the platform
  window; a profile without a native backend says so and keeps the text field.
- **Fixed: opening the bin no longer reports a failure behind HTTP 200.** The
  bin lists and never purges on open; the purge is its own explicit request, and
  its partial failures come back as `failed[]` instead of a 200 that looked
  clean.
- **Fixed: incomplete disk scans.** The measurement ceiling rose from 5,000 to
  50,000 files, a truncated walk is reported as `incomplete` rather than short,
  and the usage pane shows `measured/total` so a half scan cannot read as a
  whole one.
- **New routes:** `/select-directory`, `/banned-words`, `/revision`. Tests: 52.

## 0.8.0

**From a delete tool to a recoverable conversation manager.** Every earlier
release deleted files and stopped there; this release makes a delete a move into
a bin the plugin owns, and surrounds it with the archive, export, redaction and
storage views a conversation manager needs.

- **A Recycle Bin.** A delete now defaults to *moving* the family into
  `<DSH_HOME>/plugin-data/better-dsh-session-deletetool/trash/`, one entry per
  operation with a `manifest.json` recording every Session's id, original
  directory, stored header, title, parent relation, file list and exact byte
  size, plus the Workspace slot, the archive/pin state, the deletion time and
  the planned purge time. The bin is isolated from DSH's own `sessions` tree:
  nothing is written there, and the moved directories come back only through a
  restore.
- **Restore.** A restore checks every conflict first — a live id again, or an
  occupied original directory — and refuses the whole entry rather than
  overwriting anything. A clean restore puts the files back, reattaches the
  Workspace (`attachSession`), restores archive/pin membership and drops the
  stale projection checkpoint so DSH rebuilds its own fold.
- **Delete mode and pre-delete backups.** Both dialogs gained a mode choice
  (Recycle Bin is the default; permanent delete is still there, behind its own
  radio) and a "back up before deleting" switch. A backup that fails aborts the
  delete before a single file moves; a batch takes one archive over everything
  it is about to touch.
- **Exports.** A conversation, or its whole family, can be written as Markdown
  (turns, roles, timestamps, tool calls with arguments and result), HTML (one
  self-contained file, no network fetch) or JSON (the raw logical events, kept
  field for field), or as a ZIP holding every Session's Markdown, JSON,
  metadata and optionally its original artifact directory.
- **One redaction pass.** Markdown, HTML, JSON and ZIP all run through the same
  rule table: Windows and POSIX absolute paths, user directories, UNC paths,
  email, mobile numbers, API keys (`sk-`), Bearer tokens, AWS keys, JWTs,
  private-key blocks and labelled credentials. The findings carry a label and a
  count, never a matched value. Rules and the switch are in the settings; a
  preview route renders the masked Markdown without the original bytes.
- **Disk usage.** Exact bytes per Session, measured from `stat` calls over the
  located directory — never an estimate. The index is read once, sizes are
  scanned in batches of twenty, the scan shows progress and can be cancelled,
  and a measurement is cached against the log's size and mtime. The view also
  reports the Recycle Bin, the backup folder and the export folder.
- **Cleanup suggestions.** Age, size, archived state and a missing parent
  produce a suggested list; nothing is ever deleted automatically, and the list
  itself says why each row is there.
- **Settings.** Retention (30 days by default), auto-cleanup on open, custom
  backup and export directories, and the redaction default are stored in
  `<plugin-data>/settings.json`. A directory inside the DSH data root is
  refused, so the plugin cannot scatter its own files through DSH's storage.
- **Performance.** The bulk dialog now draws its list from a usage-free catalog
  answer and folds the logs in one follow-up answer, so opening it no longer
  waits on every log. The usage fold cache is unchanged and still keyed by each
  log's size and mtime.
- **Compatibility.** The delete routes keep their shapes (`/delete` and
  `/delete-batch` now also accept `mode` and `backup`); a request without a mode
  gets the Recycle Bin. The 0.7.x family tree, the four-state checkboxes, the
  archive filters, the icon anchoring and the locale handling are untouched.
  Three test files cover the old routes, the new management routes and the pure
  pieces (50 tests).

## 0.7.5

**Republish of 0.7.4.**

- Identical to 0.7.4: archived conversations are marked in the bulk dialog and gain “已归档 / 未归档” filters.
- The version moved on because 0.7.4 shipped a tag but never a GitHub release; 0.7.5 gives the tag, the release and the npm package one number.

## 0.7.4

**Archived conversations are marked in the bulk dialog.**

- Each row whose Session is archived shows a small grey “（已归档）” under its token count, so a conversation that still owns its slot but is hidden from the live list can be read at a glance before it is picked.
- The kind filter gains “已归档” and “未归档” beside the existing main / forked / subagent choices; they combine with the Workspace and text filters as before.
- Nothing about deletion changes: archived rows are marked, not removed.

## 0.7.3

**Bulk usage card folds.**

- The bulk dialog's usage card has a collapse button in its header. Folded, it becomes one row reading “展开显示用量统计”; clicking the row expands it again.
- The folded state is stored in `localStorage` and survives a page refresh or reopening the dialog.
- Folding frees the card's height for the conversation list.

## 0.7.2

**Bulk double-click.**

- Double-clicking any row in the bulk dialog toggles only that row; its descendants keep their state. The row reads green (only itself), yellow (some descendants) or red (all descendants) from the actual selection.
- Single click still selects or clears the whole subtree of a row.

## 0.7.1

**Selection fixes.**

- Single dialog: a click toggles only the clicked node; the main conversation and its children no longer select or clear each other. The top Select all box still takes the whole family.
- Bulk dialog: a parent is blank unless it is selected, then green/yellow/red by its descendants. Double-clicking a root unticks only the root when it is ticked, and selects the whole family when it is unticked; other rows keep double-click-to-select-self.

## 0.7.0

**Single-conversation tree selection.**

- A parent checkbox is blank unless the parent itself is selected; once selected it is green (only itself), yellow (some descendants) or red (the whole family). Applies to the main conversation and to any child with children.
- The top Select all box is red only when every node in the family is selected; anything else is blank.
- The bulk dialog keeps its click-to-select-family / double-click-to-select-self rule.
- The bulk dialog drops its long paragraph; the stop note joins the usage switch, and the action buttons stay right-aligned.

## 0.6.4

**An orphan fork no longer joins every family in its workspace.**

- Single-conversation delete: a fork whose `parentSession` is gone is no longer
  collected as a descendant of every conversation that shares its `cwd`; the
  family walk follows recorded lineage only.
- Bulk management: such a fork keeps its tree under a placeholder row titled
  “已删除” plus the last six characters of the missing parent id. The row sits
  first in its workspace group, cannot be selected, and disappears once no child
  names it.
- The placeholder is derived at read time from the children's headers; no session
  file is written.
- Tests: catalog placeholder coverage, and a regression test that a missing-parent
  fork stays out of a live Session's family.

## 0.6.3

**The surfaces settle down, and usage becomes optional.** 0.6.1 and 0.6.2 were
never published on their own; their fixes ship here.

- **Usage switch.** A shared "show usage" toggle, persisted in `localStorage`. Turned
  off, the Client sends `usage=0` and the Host never folds a log: `/catalog` and
  `/inspect` answer with `usage: { disabled: true }`, and every figure that would have
  shown tokens or a hit rate reads “已关闭 / Off”.
- **Bulk surface.** The switch moved next to “open session cache folder” at the bottom,
  the “refresh cache” button is gone, and a line under the action bar explains what the
  session cache is and where it lives.
- **Single dialog.** The bottom “open conversation folder” button is gone; the summary
  card already carries one.
- **Fixed:** the bulk dialog failed to open because the select-all checkbox still read a
  variable that had been renamed away.

### 0.6.2 — ghost sessions

- A batch refusal no longer reads “read failed: HTTP 200”. `failureOf` now reads
  `failed[].message` and carries `failed` / `removed` on the error.
- The catalog marks a conversation whose persisted record is gone as `stale`: its
  checkbox is disabled with a reason, and select-all skips it.
- A partial batch re-reads the catalog so the deleted rows leave the tree, and keeps
  only the failures ticked.
- New copy: `batch.deleteFailed`, `batch.stale`, `batch.staleHint`, `batch.allFailed`,
  `batch.staleCount`.

### 0.6.1 — desktop locale

- `inject` now includes `locale`, so `apply()` waits for the desktop shell to provide
  it instead of reading `undefined` and falling back to Chinese for every string.
- The fallback table is English (`DICT.en[key] ?? DICT.zh[key]`), the package's primary
  copy, so an unreachable locale service cannot turn the UI Chinese.

## 0.6.0
**From a delete tool to a conversation manager.** The single-conversation dialog grew a usage
card and a real family tree, and the bulk entry became a management surface of its own.

- **Usage per conversation.** Each `assistant/message` event carries
  `{ inputTokens, cacheReadTokens, cacheWriteTokens, outputTokens }`; the Host folds them per
  Session into cache-hit input, cache-miss input and output, plus a hit rate over the prompt. A
  parent row shows `own/family`; every other row shows its own cost alone. The corpus card sums
  each Session's own usage once, so a fork and its parent are never counted twice.
- **Fork-aware counting.** A forked Session's inherited log prefix is skipped
  (`inheritedEventCount`) and requests are de-duplicated by message id.
- **The family tree nests by `parentSession` alone**, across Workspace groups: a subagent hangs
  under the Session that spawned it, and a subagent that spawned its own subagent sits one level
  deeper. The old grouping blocks (subagents / forked conversations) are gone.
- **Folders.** Every row carries a folder button. The Host resolves the path through
  `sessionPersistence.locate`, and the open route takes a Session id, never a path.
- **Bulk management.** One card per family, search, sort by last activity / tokens / hit rate,
  filters by kind and Workspace, paging, per-page select, delete selected, and delete all behind a
  second confirmation.
- **Cache controls.** Open DSH's projection-cache folder, refresh the plugin's usage folds, and
  choose separately whether a delete also clears the projection-cache record.
- **New routes:** `open-directory`, `open-cache`, `refresh-stats`; `delete-batch` now takes
  `cleanCache`. Every route keeps the loopback + same-origin gate.

The checkbox on a conversation that has no children now reads as ticked: it covers nothing but
itself, and it is deleted with the row.

## 0.5.3

**Both delete glyphs now match the row they sit in, and stay crisp on scaled screens.** The bulk
control's rest colour is inherited from the workspace section header instead of being set from a
token, so the trash and the “工作区” label always resolve to the same computed colour and no theme
can tint one of them apart from the other; hover only adds the shared hover background, the way
the shipped icon buttons behave. The menu row's trash gained a centre bar, a wider lower half and
two pixels of size (14px → 17px), and both glyphs were redrawn as single stroked contours instead
of closed filled bands — a filled hairline band renders as two anti-aliased edges apiece and goes
soft on fractional-DPI (4K-scaled) screens, which also reads as washed-out colour; both now carry
`shape-rendering: geometricPrecision`. The bulk glyph is 18px, one step above the shipped icon
set's 16px. Nothing else changed: the dialogs, the routes and the tests are as 0.5.2 left them.

## 0.5.2

**The bulk entry now survives themed search styles.** The entry used to ride *inside* the
workspace search slot, and dsh-claude-style (Nwflower's Claude Code Desktop theme) visually
hides that slot in two of its three 搜索框样式 (search styles), so the trash icon only appeared
when the style was set to 图标. The control now mounts as the slot's **previous sibling** in
the header row and stays put in all three styles: where the theme hides the shipped search
icon, the control remains on its own. It also takes over the slot's `margin-left:auto` — the
slot is the row's flex filler (`flex:1`) and, left in place, it pushed the control to the far
edge of the header — and pins the collapsed slot back to its shipped 28px cell
(`flex:0 0 auto`, expanded search exempted), so the row reads as one evenly spaced icon
cluster at the row's own 4px gaps. The icon's rest colour moved to `--dsw-alias-label-tertiary`,
the token themed builds give the icons it sits beside. Nothing else changed: the dialogs, the
routes and the tests are as 0.4.1 left them.

## 0.4.1

**The package is on npm, and the READMEs say how to install it.** `better-dsh-session-deletetool@0.4.0`
is published, so the npm route is now the first install section: `npm install
better-dsh-session-deletetool`, or the plugin manager's install entry with the same registry name. The
GitHub, local-copy and tarball routes moved down one number each. Nothing about the plugin changed.

## 0.4.0

**The package is `better-dsh-session-deletetool` now.** Every name that pointed at the old identity was
renamed in one pass, so nothing resolves the old spelling any more:

- the npm package name, the GitHub repository (`Lzcdebear/better-dsh-session-deletetool`), and the
  `repository` / `homepage` / `bugs` URLs plus every install target in the READMEs;
- the four Host routes: `/better-dsh-session-deletetool/inspect`, `/delete`, `/catalog` and
  `/delete-batch`;
- the client module id, the locale namespace, the sidebar menu row, both `shell.overlay` seats and the
  bulk anchor's registration ids, the `data-dsh-plugin` marker, and the React display name;
- the Host loader row in `cordis.patch.yml` — both the row `id` and the module `name` the profile
  imports;
- the Host's `[better-dsh-session-deletetool]` log prefix and its effect labels.

**The family view is written down now.** The dialogs have drawn a conversation's subagents and derived
conversations as one tree for several releases, but neither README said so out loud. Both now open that
section by saying that the sidebar cannot show the relation and the dialog is the one place it is
drawn, and the npm description says it too.

A profile that had the old name linked has to link the new one: the bundle key in
`dsh.profile.bundles` and the dependency key in the profile's own `package.json` both change.

## 0.3.9

**Both dialogs now draw the same family tree.** The single conversation's dialog and the bulk one share
one renderer: a row per Session, and under every row a collapsible **子智能体 (n)** block followed by
a collapsible **派生对话 (n)** block holding that row's own direct children. A derived conversation
keeps its own subagents *and* its own derived conversations inside its own block, one step further in,
so a fork of a fork is nested where it belongs instead of appearing in a second list that only shares
a heading with its parent.

**The duplicated rows are gone.** 0.3.7 drew each family twice over, once per relation, each pass
walking the whole forest: a subagent hanging under a fork was listed both flat in the root's 子智能体
branch and again inside its real parent. One forest is now built once (`buildForest`) and drawn once
(`FamilyTree`), so every row is drawn by exactly one parent — which is what makes the shape readable.

**Every row's checkbox means its own subtree.** A row is ticked when everything below it is ticked,
mixed when only part of it is, and pressing it takes or clears that whole subtree; a block's checkbox
covers the rows the block lists. The old "selected roots plus excluded children" pair is gone: the
delete set is one set of ids, so the picture and the count can no longer drift apart.

**In the bulk dialog a child can now be ticked on its own.** Every ticked row whose parent is not
ticked is sent as a delete root of its own, carrying the ticked rows below it — so ticking a single
subagent deletes just that subagent, and ticking a parent takes its selected family with it.

**Each row carries its kind's glyph**: a document for a conversation, a robot head for the 子智能体
block and a person for a subagent, a chain for the 派生对话 block and a chat bubble for a derived
conversation — 16px outline paths, `fill: none`, `stroke: currentColor`, matching the icon set they
sit beside. Nothing else changed: the nesting is still the indentation alone, one step per level, with
no connectors and no guide lines.

## 0.3.7

**The connector lines are gone.** The tree's nesting is the indentation alone: one step per level, the
same reading the rest of the sidebar uses. A drawn guide line under every parent added nothing the
indent did not already say, and it made the rows busier than the list they sit in.

Everything else from 0.3.6 stands: row 1 is this conversation, row 2 is its own subagent branch, row 3
is the forked conversations with each fork's subagents inside it and a fork of a fork nested in its
parent's block.

## 0.3.6

**The picker is the family tree now, drawn as one.** 0.2.1's two flat lists could not say what the
reference layout says, so the dialog is drawn that way from the top down:

- row 1 is this conversation, carrying the whole family's checkbox and named as the sidebar names it;
- row 2 is one collapsible **子智能体 (n)** branch holding this conversation's own subagents;
- row 3 is one collapsible **派生对话 (n)** branch, and each fork inside it keeps *its own* subagent
  branch — so a fork of a fork is drawn inside its parent's block, indented one more step, instead of
  being listed beside it. A subagent that spawned a conversation keeps that conversation inside the
  subagent's own block for the same reason.
- Guide lines drop from each parent to the children it draws, and indent tracks the tree, so a level-3
  row reads as hanging off the level-2 row above it and not merely as "somewhere deeper".

**The layout came from the sketch, not the data model.** The Host still answers one deepest-first
list; the client arranges it into a tree and draws each branch as a *view* of that tree, indented from
the nearest ancestor the branch actually draws. Nothing is ever indented under a row that is not on
screen.

**Ticks are derived, not stored twice.** A row is in the delete set when it is a selected root or sits
beneath one. A subagent is a Session of its own, so a fork's checkbox reports the subagents under it
without claiming them for a second delete — which is what kept the footer's count honest.

## 0.3.5

**A group now shows its own nesting.** 0.3.4 arranged the family as one tree but then filtered it into
the two groups, and filtering flattened the tree: a level-2 child stayed indented under a level-1
parent the group did not draw, so nothing on screen said which level-1 child it belonged to.
`groupNodes` walks the arranged family in pre-order and counts each group's indent from the nearest
ancestor *that group draws*, so a parent is followed by its own children, one step in, and the next
family starts at the top of the column again. A group's checkbox, its root rows and the delete payload
are unchanged: a picked row still answers to the same root it did before.

**The family's read failures are reported, not swallowed.** The descendant list comes from two durable
sources, and either one failing used to be invisible — the dialog simply drew fewer rows, which is
indistinguishable from a conversation that genuinely has no children. `/inspect` now carries the
warnings it collected (a catalog that would not open, a branch that could not be read), and the
per-Session dialog prints them above the list.

## 0.3.4

**The per-Session picker is 0.2.1's layout again, with the lineage fixed.** 0.3.2 removed the two
collapsible groups to fix a nesting bug; that threw away a shape that was doing its job, so the groups
are back: one master row, then *subagent conversations* and *forked conversations*, each with its own
count, its own checkbox and its own disclosure caret, and every row keeps its title, its id tail and
its state badges.

**What actually changed is where a row's position comes from.** Both 0.2.1 and 0.3.2 drew rows in the
order the Host sent them, and the Host sends the family deepest-first because that is the order its
own delete walk wants. Splitting that into groups put a grandchild in one group and its parent in
another, where the grandchild became a top-level row and drew indented above the row it hangs under.
The whole family is now arranged once — every row follows the row it hangs under, with the depth
counted from the nearest row the picker actually draws — and only then split by relation, so each
group keeps its own order without ever inverting a parent and its child.

**Indentation is one step per level.** Rows are indented by the arranged depth alone (16px a level, the
same step the bulk dialog uses), where 0.2.1 added a fixed extra level for every row: a
one-level-deep child read as though it hung off something that was not there.

## 0.3.3

**Missing subagents in the per-Session dialog, fixed at the source.** The family was read from two
places, and the subagent half leaned on `ctx.subagents.listDescendants`, which walks that service's
own session store: when that lookup is unavailable, the call throws and *every* subagent disappears
from the dialog at once, leaving only the forked conversations the header lineage names. The catalog
is now read the way the Subagent runtime itself reads it — per parent, from that parent's own
`subagentCatalog` projection through `sessionQuery.observeSession` — and walked from the target
downwards. The service call is still made, merged by closest depth, so neither source is a single
point of failure. Observation leases are freed through `Symbol.dispose` in a `finally`: the lease has
no `release()`, and a walk that never disposed would pin every parent it read in the query cache.

**Nesting now comes from the right parent.** Because the walk descends through each parent's own
catalog, a subagent a *child conversation* spawned is listed under that child rather than under the
target, and the header lineage now descends through children the catalog did not produce too. So the
dialog draws one family per level:

```
母会话
  子代理
  子会话
    子会话 1 的子代理
  子会话 2
    子会话 2 的子代理
```

## 0.3.2

**The 子 / 母 label is gone.** The nesting reads from indentation alone, as it does in the rest of the
sidebar. A family shows its shape: one step of indent per level, parents above their own children.
The catalog still reports `hasChildren` and the family counts, so nothing else had to change.

**The per-Session picker draws the family as one tree.** It used to split the descendants into two
collapsible groups by relation — *subagent conversations* and *forked conversations* — and arrange
each group on its own. A grandchild whose parent landed in the other group was therefore drawn as a
top-level row, indented, above the row it actually hangs under. The family is now arranged as a whole
with the same rule the bulk view uses, so every row follows the row it hangs under and the
indentation is the nesting. The per-kind groups and their collapse controls went with it: the list is
one tree, and the master checkbox still clears or takes the whole family.

## 0.3.1

Four fixes to the bulk view, three of them visible on first use.

**The glyph's colour now matches its neighbours.** The control was drawn as the source SVG is
authored — a filled glyph — while the shipped product icon set is outline-only (`fill: none`,
`stroke: currentColor`, `strokeWidth: 1` on a 16px box). A filled path painting a 32-unit outline
shape rendered as a blob at 16px, so the button looked empty beside the search icon. The glyph is now
stroked in the icon set's own convention, with the stroke scaled for the halved viewBox.

**Every row carries its 子 / 母 mark.** A conversation with no children of its own in the list left
the mark blank. A row that is not a child now reads as 母 by default, so the three states are 母,
子, and 子母 for a child that has children of its own. The mark's cell is sized for two characters, so
子母 no longer shifts the title along.

**Names come from the Session, not from "untitled".** The title read was wrong: the folded snapshot
is `{ session, title: { title, … } }`, and the code read `value.title` — an object, which failed its
own string check, so every Session reported no title and both dialogs fell back to *untitled*. Rows
now resolve a display name the way the sidebar does: the durable title when the log carries one, else
the final segment of the project directory, else the id. That fixes the bulk list and the 0.2.1
per-Session dialog together, the latter including its subagent and forked children, which now read as
the project directory rather than *untitled* when they were never renamed.

**Lineage children can carry their own directory.** The descendant walk now passes each child's
`cwd` from its header, so a descendant that was never named falls back to its project directory
before falling back to its id.

## 0.3.0

One control beside the workspace search icon deletes many conversations at once.

**A bulk entry beside the search icon.** The sidebar's workspace header gains a trash control, drawn
from `deleting icon.svg`, immediately left of the search icon. It opens one dialog for every
conversation the Host knows.

**The list is grouped by Workspace and keeps lineages together.** Rows are sectioned by the Workspace
that owns the conversation's directory, in the registry's own order, with one "未归类" section for
conversations no Workspace owns. Inside a section, parents lead their children, indented by lineage
depth. Every row leads with the blue **子** / **母** mark: `母` for a conversation with children in
this list, `子` for one spawned as a subagent or forked off another, `子母` for both.

**Selection follows the family, per row.** Ticking a parent takes its whole family with it; ticking a
child selects it on its own. A child can be taken back off a ticked family without untick-ing the
parent, and the footer always states how many conversations the press will delete. The dialog carries
the same "stop unfinished work first" choice the single-Session dialog offers.

**API.** `GET /catalog` answers
`{ ok, workspaces: [{ key, workspaceId, title, path, sessions[] }], totals }`, and each session row
carries `id`, `kind` (`root` / `subagent` / `derived`), `depth`, `parentId`, `hasChildren`, `family`,
`subagents`, `derived`, `title`, `cwd`, `open`, `agent`, `running` and `activity`.
`POST /delete-batch` takes `{ roots: [{ sessionId, descendants? }], stop? }` and answers
`{ ok, roots, removed[], failed[] }` — one entry per root, so a failing root is reported without
aborting the rest.

**Where the control is mounted, and why.** `sidebar.workspaces` is a `single` slot, so a second
registrant would shadow the shipped browser instead of sitting beside it. The plugin therefore
registers in `sidebar.footer.action` (which renders nothing itself) and mounts its control into the
browsing region's own search slot through a portal and one `MutationObserver`, re-creating the
control whenever React re-renders that header. The insertion carries no authority: it only opens the
dialog, and the two Host routes above do all the work. If a future harness renames that slot's CSS
class, the control stops appearing and nothing else changes.

**Unchanged.** The per-Session "⋯" menu entry and its descendant picker behave exactly as in 0.2.1;
the bulk path calls the same delete for each selected conversation.

## 0.2.1

Deleting a conversation is a choice now, not a take-it-all.

**Pick what goes with it.** The confirmation dialog lists the session's whole family and lets you
choose:

- one **delete all** checkbox, with an indeterminate state when the selection is partial;
- one collapsible group per relation — *subagent conversations* and *forked conversations*;
- one checkbox per descendant, indented by lineage depth, labelled with its title and the tail of its
  id, and badged when it is open or still has work running.

Confirming posts exactly the ticked ids, and the button states how many conversations will go.
Unticked descendants survive as conversation roots.

**The family is complete and the selection is validated.** Descendants come from the header lineage
every Session carries (`SessionHeader.parentSession`) — which covers subagent sessions, forked
conversations, and the child Sessions Agent Teams provisions — unioned with the durable
`subagentCatalog` projection for children whose own header no longer reads. The Host validates the
client's selection against its own walk, so a request can only ever name Sessions in that lineage
(`400 unknown-descendant` otherwise). Omitting the field still means "all of them".

**A gate bug, fixed.** Running work was only checked for the target Session, but DSH's archive
admission answers per Session: a descendant's running turn or background job was invisible, so a child
could be deleted mid-run. Every Session in the delete set is now asked, the refusal names each busy
Session (`activeSessions` in the details, badges on the rows), and `stop: true` dispatches
`workspace/session-stop` for all of them.

**Shells no longer outlive their conversation.** Terminals belong to no admission family, and the
service only reaps them when the Agent is released — which can be long after the log is gone. Each
deleted Session's terminals are now closed, reported as `terminalsKilled`.

**API.** `GET /inspect` answers with `descendants: { count, subagents, derived, truncated,
maxDeletable, items[] }`, each item carrying `id`, `kind`, `depth`, `parentId`, `title`, `open`,
`agent`, `running` and its own `activity`. `POST /delete` takes `{ sessionId, stop?, descendants? }`
and answers with `kept`, `terminalsKilled` and `warnings` beside the per-Session reports. The
request-body ceiling is 64 KiB so a few hundred ids fit, and the 200-per-request cap applies to the
selection rather than to the whole family.

**Audited, deliberately unchanged.** Attachment blobs stay (content-addressed and shared; the service
has no reference counting), and the derived search index keeps reconciling itself.

## 0.2.0

- **Forked conversations are deleted with their source.** A descendant is now read from the header
  lineage every Session carries (`SessionHeader.parentSession`), which DSH writes for both
  relations: the Subagent runtime sets it with `origin: 'subagent'`, and a fork sets it with
  `isSeeded`. 0.1.0 walked only the subagent catalog, so a conversation forked off the deleted one
  survived.
- The confirmation dialog names what goes with the delete by kind — *N subagent conversations* and
  *N conversations forked off it* — so deleting a family is never silent.
- `/inspect` reports `descendants: { count, subagents, derived, ids, capped }`.
- Each descendant report in the delete response carries its `kind` (`subagent` / `derived`).
- The lineage walk is breadth-first with a visited set and a depth cap: DSH's own lineage traversal
  has no guard against a hand-edited `parentSession` cycle.

## 0.1.0

First release.

- Adds a **Delete conversation** row (order 500) to every session's `⋯` menu, with a confirmation
  dialog that states the session's real state before committing.
- Removes the session's artifact directory (every retained format generation), its workspace
  account, its archive/pin membership, and its projection-cache record, then emits
  `api-session/removed` so connected pages drop the row at once.
- Removes subagent descendants too, deepest first, collected before anything is deleted and capped
  at 200 sessions per delete.
- Gates on running work only (DSH's own `workspace/session-activity` admission), with a
  **Stop and delete** path that dispatches `workspace/session-stop` first.
- Deletes sessions the Host still holds open, instead of refusing them: measured on Windows, `rm`
  succeeds with the append handle open and later appends do not resurrect the file.
