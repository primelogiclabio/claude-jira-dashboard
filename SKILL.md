---
name: jira-dashboard
description: Morning snapshot of Jira tickets (new and recently updated on the tracked projects, plus the user's own open tickets) in a Jira dashboard artifact on claude.ai, refreshed through the Atlassian connector, with a reviewed mark that keeps unreviewed tickets as a backlog, a "What you missed" overlay on the first open each day, and a flag for tickets to discuss. Use whenever the user asks to refresh, update, start or show their Jira dashboard, set up, change or turn off its refresh schedule, mark dashboard tickets reviewed or asks what they haven't reviewed, flags tickets for discussion or asks what's flagged, or asks what's new in Jira or which tickets came in or changed since yesterday; the scheduled refresh task runs it too.
---

# Jira dashboard

A claude.ai artifact page that saves the user searching Jira by hand each morning. It has four tabs:
- **New Tickets**: tickets created on the tracked projects since the previous refresh day (see Refreshing).
- **Recent**: tickets on the tracked projects updated in that same window, leaving out the ones on New Tickets.
- **My Tickets**: open tickets assigned to the user, on any project.
- **Flagged**: every ticket the user flagged for discussion, with its note, until they unflag it.

On New Tickets and Recent the user marks each ticket reviewed. A ticket they haven't reviewed stays on its tab after later refreshes, marked with the day it came in, so nothing slips by. A reviewed ticket drops off at the next refresh, and comes back on Recent if it's updated again.

On any tab the user can flag a ticket to bring up with others, with an optional short note. Flags live only in the dashboard's database, never in Jira, and no refresh changes them.

The page is built from `template.html` in this skill's folder, a complete HTML page. Its rows aren't in the page's code: they're in the artifact's own database, which the page shows live and Claude writes with the artifact tools (below).

A refresh happens three ways, all following the same rules:
- the scheduled task runs this skill on the refresh schedule, if the user set one up (there's none by default);
- the user asks Claude in chat;
- the user presses **Refresh** on the page, or saves the ticket types, and the page queries Jira itself through the user's Atlassian connector.

## Setup

Each dashboard keeps its own Jira site and projects in its database:
- **Jira site:** `refresh/main.site`, set when the dashboard is started (below).
- **Tracked projects:** `settings/main.projects`, else `refresh/main.projects`. The page's **Settings › Projects** changes them.

These values are fixed for now; later they become plugin options. The page keeps its own copy of the caps and of the window with no schedule, so change them there too.

- Row cap per search: 25 (New Tickets, Recent and My Tickets each)
- Carried-over cap: 50 unreviewed tickets per tab from earlier windows
- Scheduled task id: `jira-dashboard-refresh`

## What it needs

- **The Atlassian connector**, Atlassian's own MCP server, set up on the user's account. Its tool names carry a per-account prefix (`mcp__<id>__searchJiraIssuesUsingJql`), so look for the tool by its last part. If `searchJiraIssuesUsingJql` isn't there, write nothing: say the dashboard needs the Atlassian connector and that it's added under **Settings › Connectors** on claude.ai. In a scheduled run there's no one to ask, so stop there.
- **Artifact tools with a database**, which Claude Code sessions have: either set in Artifact tools, below. Chat artifacts on claude.ai have no database: without either set, say the dashboard is refreshed from Claude Code, and change nothing.
- **The desktop app's scheduled-tasks tools** (`create_scheduled_task`, `update_scheduled_task`, `delete_scheduled_task`, `list_scheduled_tasks`) for the scheduled refresh. Without them, refresh anyway and leave the schedule as it is.

## Artifact tools

A session has one of two sets of artifact tools: `Artifact` and `ArtifactData`, or the claude-artifacts server's tools (`list_artifacts`, `read_artifact`, `publish_files` and the `db_` tools, whose names may carry a prefix). The steps below name the operation; this is how each one is done:

| Operation | `Artifact` / `ArtifactData` | claude-artifacts |
|---|---|---|
| Find the dashboard | `Artifact` `list` | `list_artifacts` with `query` "Jira Dashboard" |
| Read the page | `Artifact` `read` | `read_artifact`; `get_artifact` gives its live version |
| Publish a new page | `Artifact` publish with `title`, `icon`, `description` and `capabilities` | `publish_files` with `title` and `icon`, then `read_declaration` and `declare_capabilities` with the same capabilities |
| Republish the page | `Artifact` publish to the dashboard's `url`, after a read | `get_artifact` and `list_files`, then `publish_files` with `slug` and `base_version` |
| Read a document or a collection | `ArtifactData` `get` (`collection`, `doc_id`) or `list` (`collection`) | `db_get` (`path`, such as `tabs/new`) or `db_list` (`collection`) |
| Write in one batch | `ArtifactData` `batch`, up to 50 `writes`, each with `if_version` | one `db_write` with up to 50 `ops`, each with `ifVersion`; all or none apply. Its `update` fails on a missing document: use `set`, or `merge` to add fields |

Either way, pin every write to an existing document to the `version` last read, and remove a field by writing it as `{"__delete__": true}` in an update or merge.

## Finding the dashboard

The dashboard is the artifact the user points at, by link or by name ("my Jira dashboard"), or the one already in play in the conversation. Otherwise, find it among the user's artifacts (Artifact tools, above) and take the one titled **Jira Dashboard**. If there's more than one, ask which. If there's none and the user asks for one, start one (below). A scheduled run that finds none stops without creating one.

## The data

A schedule is `{days, time}`: `days` lists weekday numbers as cron counts them (0 Sunday to 6 Saturday), and `time` is `"HH:MM"` in 24-hour local time. Weekdays at 8:00 is `{"days": [1, 2, 3, 4, 5], "time": "08:00"}`.

A row is `{key, summary, type, status, statusCategory, assignee, created, updated, url}`:
- `statusCategory` is Jira's category name: `To Do`, `In Progress` or `Done`
- `assignee` is the display name, or `null` when unassigned
- `url` is `<root URL>/browse/<key>`; search results carry no URL
- on New Tickets and Recent, also `seen`: ISO timestamp of the refresh where the ticket first came in, and `carried: true` on rows kept from an earlier window

Documents:
- `refresh/main`:
  - `at`: ISO timestamp of the last refresh
  - `since`: ISO timestamp where that refresh's window started
  - `site`: the Jira root URL
  - `projects`: the tracked project keys
  - `schedule`, present once the scheduled task exists: the schedule it runs on
- `tabs/new` and `tabs/recent`, one document per tab:
  - `rows`: this window's tickets (up to the row cap, most recently created first on New Tickets, most recently updated first on Recent), then the carried ones, newest `seen` first
  - `total`: how many tickets matched this window's search, which can be more than the window's rows
  - `carried`: how many rows came from earlier windows
  - `dropped`: the carried rows this refresh dropped, newest `seen` first, or `[]`. Each is a row (with `seen`, without `carried`) plus `reason`: `cap` (past the carried-over cap), `project` (its project isn't tracked any more), `settings` (the tab's types or statuses leave it out) or `gone` (the recheck didn't return it). Reviewed rows, and Recent rows now on New Tickets, aren't drops.
  - `jql`: the query, for display, with the window start as an absolute date
  - `issueTypes`, `statuses` and `ignoreStatuses`: the tab settings the refresh used
- `tabs/mine`: `rows`, `total`, `jql`, `issueTypes`, `statuses` and `ignoreStatuses`, with no review marks
- `tabs/flagged`: `rows`, the current row of each flagged ticket as of the last refresh (rows a one-off re-read added since included), and `at`; not a tab of its own, it feeds the Flagged tab
- `reviews/<KEY>`, one document per reviewed ticket, written by the page (or by Claude when asked): `reviewedAt`, and `updated`, the ticket's `updated` when it was reviewed. A row counts as reviewed when its review exists and the row's `updated` isn't later than the review's.
- `flags/<KEY>`, one document per ticket flagged for discussion, written by the page (or by Claude when asked): `flaggedAt`, `note` (up to 200 characters, `""` when there's none) and `row`, a copy of the ticket's row (without `seen` or `carried`) from when it was flagged. The Flagged tab shows the freshest copy: the row with the latest `updated` among the tabs and `tabs/flagged`, else `row`.
- `types/main`, written only when the types and statuses are read from Jira:
  - `types`: the issue types across the tracked projects, each `{name, subtask}`, sorted by name
  - `statuses`: the statuses across the tracked projects, each `{name, category}` with `category` `To Do`, `In Progress` or `Done`, sorted by name
  - `projects`: the project keys they were read for
  - `at`: ISO timestamp of when they were read
- `lists/projects`, written when the types and statuses are read: `projects`, every Jira project the user can see, each `{key, name}`, sorted by key, and `at`. The page's **Settings › Projects** offers these.
- `settings/main`, written by the page's **Settings** (or by Claude when asked):
  - `projects`, optional: the project keys New Tickets and Recent search; missing means the ones in `refresh/main.projects`
  - `tabs`: per-tab settings, `{new, recent, mine}`, each `{issueTypes, statuses, ignoreStatuses}`: the ticket types and the statuses the tab shows (empty means every one). `ignoreStatuses` is the older form, the statuses a tab hid; it applies only while `statuses` is empty, and the page empties it on its next save of that tab. A tab with no entry uses the older top-level `issueTypes` for New Tickets and Recent, and every type for My Tickets, and shows every status.
  - `issueTypes`, from before per-tab settings: the types New Tickets and Recent included
  - `schedule`, optional: the refresh schedule the user picked, or `null` once they've asked to turn the scheduled refresh off; either takes effect when Claude applies it (below)
  - `typesRequested`, optional: ISO timestamp of a **Re-read types and statuses** click made where the page couldn't reach Jira
  - `updatedAt`: ISO timestamp of the last change to the tab settings

A tab is one document, not one per ticket, because a batch takes at most 50 writes and a refresh must replace the whole tab at once. Reviews and flags are one document per ticket so a click never rewrites a tab and a refresh never rewrites a review or a flag.

## Refreshing

1. **Find the window.** Get the current local time with its offset from the shell (`date -Iseconds`, or `Get-Date -Format o` in PowerShell). With a schedule (`refresh/main.schedule`), the window starts at the schedule's time on the previous refresh day, the last day before today in its `days`: for weekdays at 8:00, Friday's 8:00 for a Monday, or for a Saturday or Sunday run. With no schedule, it starts at 00:00 on the previous weekday (Monday to Friday): Friday's for a Monday or a weekend refresh. If `refresh/main` has an `at` older than that, start at `at` instead, so a missed run loses nothing. If its `at` is today (local time) and its `since` is earlier than the start worked out, start at that `since`: a refresh later the same day keeps the same start, so it never empties the tabs or shrinks a catch-up window, whose tickets would otherwise turn carried and could push older unreviewed ones past the carried-over cap. `<N>` below is the minutes from the window start to now, rounded up; relative minutes don't depend on the time zone in the user's Jira profile, which absolute JQL dates do.
2. **Read the current state.** `get` `settings/main`, `types/main`, `lists/projects`, `tabs/new` and `tabs/recent`, and `list` `reviews` and `flags`. The tracked projects are `settings/main.projects`, else `refresh/main.projects`. Work out each tab's settings from `settings/main.tabs` (see The data for a tab with no entry). Types and statuses rarely change, so read them from Jira only when `types/main` doesn't exist, has no `statuses`, its `projects` differ from the tracked projects, or `settings/main.typesRequested` is later than `types/main.at`. To read them, through the connector's `executeRead`:
   - for each tracked project, `listJiraProjectIssueTypesMetadata` with `projectIdOrKey` set to the key; merge the types by name, keeping each one's `subtask` flag
   - for each tracked project, `listJiraStatuses` with `mode` `project` and `projectKey` set to the key; merge the statuses by name, mapping each `category` (`new`, `indeterminate`, `done`) to `To Do`, `In Progress` or `Done`
   - once, `listJiraProjects` with `maxResults` 100 (and `startAt` for more pages), keeping each project's `key` and `name`, for `lists/projects`
3. **Apply a schedule change.** If `settings/main.schedule` differs from `refresh/main.schedule` and the task exists (`list_scheduled_tasks`), `update_scheduled_task` `jira-dashboard-refresh` with the cron expression for it: `<minute> <hour> * * <days>`, such as `0 8 * * 1,2,3,4,5`, and use the new schedule from here on. If it's `null`, turn the scheduled refresh off (The scheduled refresh, below) and refresh with no schedule. If it's a schedule and no task exists, offer to set one up; don't create it unasked. The app refuses changes to scheduled tasks in a run nobody is watching, so a scheduled run skips this step, and so does a session without the scheduled-tasks tools; the page keeps showing the change as waiting until the user asks Claude to apply it.
4. **Search**, three times, with `searchJiraIssuesUsingJql`, `cloudId` the Jira root URL, `fields` `["summary", "issuetype", "status", "created", "updated", "assignee"]`, `maxResults` the row cap and `searchResultMode` `all` (which also returns `totalCount`). Each tab's `<filter>` is `AND issuetype in ("Customer Bug", "Internal Bug")` when its settings name types, then `AND status in ("In Progress", "In Review")` when they name statuses, or else `AND status not in ("Paused", "Draft")` when they still have an older `ignoreStatuses` list, each name in double quotes; either part is left out when empty. New Tickets ends `ORDER BY created DESC`, so the row cap keeps the newest tickets; Recent and My Tickets end `ORDER BY updated DESC`. `<tracked projects>` is the keys, each in double quotes too, such as `"OPS", "CF"`: some keys, like CF, are JQL reserved words and fail unquoted.
   - New Tickets: `project in (<tracked projects>) <filter> AND created >= -<N>m`
   - Recent: `project in (<tracked projects>) <filter> AND updated >= -<N>m AND created < -<N>m`, which keeps this window's new tickets out
   - My Tickets: `assignee = currentUser() AND statusCategory != Done <filter>`

   Then **recheck** the tickets these searches didn't return but the dashboard still shows, so they don't keep an old look: the old New and Recent rows that aren't reviewed, and every flagged ticket (`flags`), leaving out any key the three searches returned. Search for them by key, 100 keys at a time: `key in ("OPS-142", "CB-7") ORDER BY updated DESC` with the same `fields` and `maxResults` 100. Jira skips keys that no longer exist instead of failing, so a key it doesn't return is gone or hidden from the user. If this search fails anyway, carry rows over as they were, skip `tabs/flagged` in step 6, and go on.
5. **Build the tabs.** Make rows from each search in the order Jira returned them. Give each New and Recent row a `seen`: the one it had on either tab before, or now. Then carry over the backlog:
   - **New Tickets**: this window's rows, then the old New rows that aren't reviewed and aren't among them, with `carried: true`.
   - **Recent**: this window's rows minus any ticket now on New Tickets, then the old Recent rows that aren't reviewed and aren't on either list, with `carried: true`.
   - A carried row takes its ticket's current fields, from any of the three searches or the recheck, and keeps its `seen`. Drop one the recheck didn't return (`gone`).
   - Drop carried rows whose project isn't tracked any more (`project`; the key's prefix gives the project), or whose type or status the tab's settings now leave out (`settings`), so a project removed, a status no longer shown, or a ticket moved into a status the tab doesn't show clears its row too.
   - Then order the carried rows left newest `seen` first, keep at most the carried-over cap per tab, and drop the rest (`cap`). The cap comes last, so rows dropped for other reasons don't take its places.
   - Keep each dropped row with its reason for the tab's `dropped` (The data, above), so the page can say what went and why.
   - Write each tab's `jql` for display with the window start as an absolute local date, `"yyyy-MM-dd HH:mm"` in place of `-<N>m`. Don't build Jira search links: the page shows the query as text only.
6. **Write**, in one batch on the dashboard (Artifact tools, above):
   - `set` `tabs/new` and `tabs/recent` with `rows`, `total`, `carried`, `dropped`, `jql`, `issueTypes`, `statuses` and `ignoreStatuses`
   - `set` `tabs/mine` with `rows`, `total`, `jql`, `issueTypes`, `statuses` and `ignoreStatuses`
   - unless the recheck failed: `set` `tabs/flagged` with `rows`, each flagged ticket's current row (from the searches or the recheck, without `seen` or `carried`), and `at` (now)
   - `set` `refresh/main` with `at` (now), `since` (the window start), `site`, `projects` (the tracked projects this refresh searched), and `schedule` (the one the task now runs on) when the task exists
   - only if the types and statuses were read from Jira: `set` `types/main` with `types`, `statuses`, `projects` and `at` (now), and `lists/projects` with `projects` and `at`
   - `delete` the `reviews` documents whose ticket is now on neither New Tickets nor Recent, at most 40 per refresh; the next refresh deletes the rest

   Pass each read document's `version` as `if_version`; leave it out only for a document that doesn't exist yet. If the batch is refused because a document changed in between (say the user ticked a review), read again and redo steps 5 and 6. Never write `settings/main` during a refresh, except to clear its `schedule` when turning the scheduled refresh off: a re-read request is done once `types/main.at` is later than it, and a schedule change once `refresh/main.schedule` matches it. Never write or delete `flags` during a refresh either: a flag stays until the user unflags it.
7. **Report.** On demand, reply with the counts per tab, how many tickets are left to review, up to five of them (key, summary, status) and the page's link. Mention when a `total` is more than the rows shown, and when a tab dropped carried tickets: how many and why, and that flagging one keeps it on the Flagged tab. A scheduled run writes and ends with one line: the counts, how many to review, how many dropped if any, and the new schedule if it changed.

Never republish the page to refresh it. Its code changes only when the user asks for a change to the page itself.

## Reviewing

The page's **Reviewed** checkbox on each New Tickets and Recent row sets or deletes `reviews/<KEY>`, and **Mark all reviewed** does it for every unreviewed row on the tab. In chat:
- "Mark OPS-142 reviewed": `set` `reviews/OPS-142` with `reviewedAt` (now) and `updated` (the row's `updated`), with the `if_version` if it already exists. "Not reviewed" or "unmark": `delete` it.
- "What haven't I reviewed?": list the rows on New Tickets and Recent that don't count as reviewed, carried ones with the day they came in.
- "Mark everything reviewed": one `batch` of `set`s for the unreviewed rows (at most 50 per batch).

There's no need to refresh after a review change; the page shows it at once.

## Flagging for discussion

The page's flag button next to each row's key, on every tab, sets or deletes `flags/<KEY>`. Flagging opens a note box under the row's summary right away, for why it's flagged; **Skip** or Esc keeps the flag without a note. A note shows under its ticket's summary on every tab. The **Flagged** tab lists the flags, most recently flagged first, with **Add note** or **Edit note** to change each one. In chat:
- "Flag OPS-142 for discussion", with or without a note ("…: ask who owns it"): take its row from a tab, else read the ticket with the connector's `getJiraIssue` (`cloudId` the Jira root URL) and build the row as a refresh would. `set` `flags/OPS-142` with `flaggedAt` (now), `note` (or `""`) and `row`. If it's already flagged, change only its note.
- "Note on OPS-142: …" or "change the note": `update` `flags/OPS-142` with `note` and its `if_version`. Keep a note to 200 characters.
- "Unflag OPS-142": `delete` it; its note goes with it.
- "Update OPS-142", or the page's ↻ on a Flagged row: re-read that one ticket (`key in ("OPS-142")`, `maxResults` 1) and put its row into `tabs/flagged`'s `rows` in place of any old one, with `update` and its `if_version` (or `set` when it doesn't exist). If Jira doesn't return it, say it may be deleted or hidden from the user, and leave the flag.
- "What's flagged?" or "what's up for discussion?": list the flags newest first, each with key, summary, status and note. Take the status from the tabs' row when the ticket is on one; otherwise it's from `row`, so say it's as of when it was flagged.
- "Clear the flags", say after the meeting: confirm first, naming how many and that their notes go too, then one `batch` of `delete`s (at most 50 per batch).

As with reviews, the page shows a change at once; no refresh is needed.

## The scheduled refresh

There's no scheduled refresh unless the user wants one: without it, the dashboard refreshes when they press **Refresh** or ask Claude. When there is one, a desktop-app scheduled task, `jira-dashboard-refresh`, runs a refresh on the schedule. It runs while the Claude desktop app is open; a run missed while the app was closed happens when it next opens. A plugin can't ship a scheduled task, and none is made by default, so Claude creates it only when the user asks ("set up the morning refresh"):

1. `create_scheduled_task` with `taskId` `jira-dashboard-refresh`, `title` "Jira dashboard refresh", the cron expression for the schedule (`settings/main.schedule` if it's set; otherwise ask for the days and time, suggesting weekdays at 8:00), and a self-contained prompt: refresh the Jira dashboard at the dashboard's URL by following this skill's **Refreshing** steps, read from this SKILL.md's full path; it's an unattended run, so ask nothing, and if something needed is missing, write nothing and say why in the last message.
2. Run a refresh, so `refresh/main.schedule` records the schedule and the page shows the next run.
3. Tell the user it runs while the desktop app is open, and that a missed run happens when it next opens.

When the user asks in chat to change the schedule, do step 3 of Refreshing straight away: `update_scheduled_task`, then `update` `refresh/main.schedule` (and `settings/main.schedule`, if set, to match) with their `if_version`.

When the user asks to turn it off ("stop the morning refresh", "I don't want a schedule"), or `settings/main.schedule` is `null` from the page's **Turn off scheduled refresh**: `delete_scheduled_task` `jira-dashboard-refresh` if it exists, then `update` `refresh/main` and `settings/main` with `schedule: {"__delete__": true}` and their `if_version`, so neither holds a schedule. Refreshes then use the window with no schedule. A scheduled run can't delete tasks, so it leaves this for a chat.

## Tab settings

Each tab has its own settings: the ticket types and the statuses it shows. A list of statuses to show, rather than to hide, because a site can have dozens of statuses and a tab usually wants a few of them. The page's **Settings › Tab settings** picks a tab, offers the types (types and sub-tasks) and statuses (by category) in pickers, with **Select all** per group, and saves that tab's choice as `settings/main.tabs.<tab>`, then refreshes. The statuses offered are the tracked projects' from `types/main`, plus any the tab's rows show, since My Tickets spans other projects. So on My Tickets, another project's status appears only while a row has it: once a show list leaves it out, it can be added back by name in chat. A status added to a workflow later isn't shown until it's added to the list. **Re-read types and statuses** reads them from Jira at once; where the page can't reach Jira, it sets `settings/main.typesRequested` instead, so the next refresh reads them. When the user asks in chat to re-read them, read them now (step 2 of Refreshing) and `set` `types/main` with its `if_version`; no full refresh is needed.

When the user asks in chat to search other projects ("add WEB to the dashboard", "only track OPS"), match the keys or names to `lists/projects`, ask when unclear, `update` `settings/main.projects` with its `if_version` (or `set` it), and refresh: the refresh reads the new projects' types and statuses.

When the user asks in chat to change a tab's settings ("only bugs on New Tickets", "only In Progress and In Review on My Tickets", "hide Paused on My Tickets", "show every type again"):
1. Work out which tab they mean, and match their words to names in `types/main` or the tab's rows. Ask when the tab or the names aren't clear.
2. `update` `settings/main` with `tabs: {<tab>: {issueTypes, statuses, ignoreStatuses: []}}` and `updatedAt`, with its `if_version`; nested objects merge, so other tabs keep theirs. `set` it if it doesn't exist yet. Every type or every status again is an empty `issueTypes` or `statuses`. To hide a status, take it out of `statuses`; when the tab shows every status, set `statuses` to every status offered for the tab (above), less the ones to hide, start from an older `ignoreStatuses` list the same way, and say that a status added later stays hidden until it's added.
3. Refresh, or offer to, since the change applies at the next refresh.

## The page

The page shows:
- **Header:** the pixel character from skill-buddy, "Jira Dashboard", the Jira site and tracked projects, when it was refreshed (`refresh/main.at`) and, if there's a schedule, the next scheduled refresh, and a **Refresh** button.
- **Theme switch:** Auto, Light or Dark. Auto follows claude.ai's theme; each device remembers its own choice in browser storage.
- **Tabs:** New Tickets, Recent, My Tickets and Flagged. New Tickets and Recent count the tickets left to review; My Tickets counts its tickets; Flagged counts its flags, once there are any.
- **Summary**, for the tab shown: how many tickets ("6 new tickets since Fri 8:00", "4 tickets updated since Fri 8:00", "12 open tickets assigned to you", "3 tickets flagged for discussion"), how many to review and from earlier days, and the split by project and by status category.
- **Rows**, by default most recently created first on New Tickets and most recently updated first on Recent and My Tickets, carried ones after:
  - on New Tickets and Recent, a **Reviewed** checkbox; reviewed rows are dimmed, and carried ones have a "from Fri" chip
  - key, linked to the ticket, then a flag button, filled when the ticket is flagged, with the note in its tooltip. Flagging opens a note box under the summary ("Why flag it? (optional)"), with Save and Skip.
  - summary, and a flagged ticket's note under it, with **Edit note**
  - type
  - status, coloured by its category: grey for To Do, blue for In Progress, green for Done
  - assignee, or "Unassigned"
  - created (New Tickets), updated (Recent, My Tickets) or flagged (Flagged), as a day and time
- **Flagged tab:** the flags, most recently flagged first, each with its note and **Add note** or **Edit note** under the summary; editing is a text box with Save and Cancel (Enter and Esc). Each row has a ↻ button, where the page can use the connector, that re-reads just that ticket. A ticket not read from Jira since it was flagged shows as it was then, with an "as of Tue" chip, and one Jira didn't return on ↻ says so. It has no review marks or query.
- **Sorting:** each column heading sorts the rows by it: A to Z first (the date column newest first, Status by category, To Do first), a second click reverses, a third goes back to the default order, as does **Default order** beside the caption, which names the sort in use. Carried rows mix in once sorted, and rows with no value go last either way. On narrow screens the headings show as a row of sort buttons above the cards. It changes nothing in the data; each device remembers the sort per tab in browser storage.
- **Project and assignee view:** two menus above the rows, "All projects" and "All assignees" by default, that show one project's rows, or one assignee's (or Unassigned), or both. The assignee menu shows once the rows have more than one assignee, so not on My Tickets. They change nothing in the data; each device remembers its choices per tab in browser storage.
- **Layout:** a **List / By type** switch above the rows, List by default. By type puts the rows in one section per ticket type, A to Z ("No type" last), each keeping the list's order and headed by the type, its row count and, on New Tickets and Recent, how many are left to review. A section's heading collapses or expands it, and **Collapse all** / **Expand all** does every section. It changes nothing in the data; each device remembers the layout and the collapsed types per tab in browser storage.
- **Mark all reviewed** above the rows on New Tickets and Recent, while any are left; with one project or assignee shown, it marks only the rows shown ("Mark all APP reviewed", "Mark all shown reviewed"), collapsed sections included, and its tooltip says how many.
- **Dropped tickets:** on New Tickets and Recent, when the last refresh dropped carried rows (`dropped`), a banner above the rows says how many and why ("3 tickets dropped off New Tickets at the last refresh: 2 past the 50 carried-over limit, 1 from a project no longer tracked. Flag one to keep it."). **Show them** lists each with its key, a flag button, status, reason and summary; flagging one opens its note box there. **×** hides it on this device until a later refresh drops more: `jira-dashboard-drops-hidden-<tab>` in browser storage holds that refresh's `at`.
- **More than fit:** "25 of 40 shown". There are no links to Jira searches; each tab's query shows as text under its rows, and ticket keys link to their tickets.
- **Nothing there:** "No new tickets since Fri 8:00", "No open tickets assigned to you", and so on.
- **Pickers** in Settings show the chosen items as chips with × to remove them, and **Choose…** opens a panel with a filter box and the options in aligned columns, grouped. In Tab settings each group has **Select all**, or **Clear** once all its options are ticked, acting on the options the filter shows. The Projects picker has none, since each tracked project costs Jira reads and goes into every query.
- **What you missed:** the first time the page opens each day on a device, an overlay lists three groups, each shown only when it has tickets:
  - New Tickets and Recent rows not reviewed whose `seen` is after the last visit ("new tickets to review");
  - the unreviewed ones from before it, with their "from Tue" chip ("still waiting from before");
  - My Tickets rows whose `updated` is after the last visit ("of your tickets changed"), which includes the user's own changes.

  Each group shows up to five rows (key, status, tab, summary) and "+ N more", with a **Show on <tab>** button that opens its tab. **Got it**, Esc or a click on the backdrop closes it. It opens at once with the rows the dashboard has. If `refresh/main.at` is before today, the page refreshes behind it (below), saying "Checking Jira for newer changes…", and what that brings joins it. With nothing to list it stays closed, and a later open that day can still show it. The last visit and the day it last showed are per-device browser storage (`jira-dashboard-last-visit`, `jira-dashboard-missed-day`). With storage blocked, the start of today stands in for the last visit, and the overlay shows on each load. It's the dashboard's reminder, because a scheduled run can't send a desktop notification: Claude Code's `PushNotification` doesn't send from one.
- **Before the first refresh:** a short notice to ask Claude to refresh the dashboard; a tab that a newer page added and no refresh has filled yet says it fills at the next refresh.
- **Settings**, collapsed:
  - **Refresh schedule:** the schedule the task runs on, or "No scheduled refresh" with no days ticked and no time; day checkboxes and a time, and Save schedule; **Turn off scheduled refresh** (or **Clear schedule** when one is saved but not set up yet), which saves `null`, with **Keep it** to undo. A saved change or turn-off shows as waiting until the user asks Claude to apply it.
  - **Projects:** a picker over every project from `lists/projects`, the tracked ones chosen, and Save projects (which also refreshes, reading the new projects' types and statuses first). Until the list is read, only the tracked projects show, with a button to load it.
  - **Tab settings:** a tab picker, then pickers for that tab's ticket types (types and sub-tasks) and statuses to show (by category), Save (which also refreshes), Clear all, when the types and statuses were read, and **Re-read types and statuses**. A tab that still has an older hide list opens with every other status ticked and a note that Save switches it to showing the ticked ones.
- **Footer:** "jira-dashboard" and the plugin version the page was built from, so the user can tell which page is published. It's in `template.html` (`id="page-version"`) and must match `.claude-plugin/plugin.json`; `dev/build-preview.ps1` stops if they differ. When asked which version a dashboard runs, read the page and give that footer's version.

The page's own refresh follows the same Refreshing steps, except that it can't change the scheduled task, writes the three tabs, `tabs/flagged` and then `refresh/main` (`at` and `since` only) one at a time since a page has no batch, and leaves deleting old reviews to Claude's refreshes. Like Claude's, it never changes flags. It reads `site` from `refresh/main`, and the tracked projects from `settings/main.projects` or else `refresh/main.projects`, so a dashboard needs one refresh by Claude before the page's **Refresh** works. When the tracked projects differ from `types/main.projects`, it reads the types, statuses and project list first. It also refreshes once by itself when it opens and `refresh/main.at` is before today. It waits until the tabs, settings, types, reviews and flags have loaded, so the "What you missed" overlay can include today's tickets. Where the page can't use the connector (not allowed, not set up, or opened outside claude.ai), it says so and the button stays a way to try again.

## Starting one

1. Copy `template.html` from this skill's folder into the session's scratchpad (or the working directory) as `jira-dashboard.html`. It's a complete page, ready to publish: change nothing in it unless the user asked for a change.
2. Publish it as a new page (Artifact tools, above):
   - `title`: `Jira Dashboard`
   - `icon`: `dashboard`
   - `description`, where the tool takes one: "New, recently updated and my own Jira tickets, with a review backlog."
   - `capabilities`: `{"db": {"rules": [{"path": "", "read": "admin", "write": "admin"}]}, "mcp": {"servers": [{"server": "Atlassian MCP", "tools": ["searchJiraIssuesUsingJql", "executeRead"]}]}}`

   The `db` rule keeps the rows to the owner and anyone they make an Editor, even if the page is shared. The `mcp` entry lets the page query Jira through the viewer's own Atlassian connector; claude.ai asks the viewer to allow it the first time. `server` is the connector's name on the user's claude.ai account, which may differ on another account.
3. Settle the Jira site and the projects to track:
   - **Site:** list the sites with the connector's `getAccessibleAtlassianResources`. Take the only one, or ask which when there are several. Use its URL, such as `https://example.atlassian.net`.
   - **Projects:** ask which projects New Tickets and Recent should track. To help, offer the projects of the user's recent tickets (`assignee = currentUser() OR reporter = currentUser()`, updated in the last 90 days) or the list from `listJiraProjects`.
   - `set` `settings/main` with `projects`. The first refresh writes `site` and `projects` into `refresh/main`.
4. Run a first refresh (above), then give the user the link, and offer to set up a scheduled refresh; there's none unless they want one.

## Changing the page itself

Only when the user asks for a feature or a look the page doesn't have:
1. Read the current page, make the change in a copy of it (or in `template.html`, when working in this skill's repo), and republish it to the same dashboard (Artifact tools, above).
2. Leave the capabilities as they are, so the database rules and connector access carry over: with `Artifact`, omit `capabilities`; the claude-artifacts tools keep the declaration on a republish.
3. Keep the data fields above, so existing rows still show.
