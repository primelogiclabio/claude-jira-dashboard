// Local stand-in for window.claude so template.html can be previewed outside claude.ai.
// window.__previewState: 'full' (default) | 'none' (no refresh yet) | 'empty' | 'slow' | 'oldtabs' (only tabs/new exists)
//   | 'noschedule' (no scheduled refresh set up) | 'legacyhide' (New Tickets saved with the older list of statuses to hide)
//   | 'stale' (last refreshed yesterday: the page refreshes on open, behind the "What you missed" overlay) | 'stalefail' (that refresh fails)
//   | 'nothingmissed' (everything reviewed and nothing changed since the last visit: no overlay)
//   | 'drops' (the last refresh dropped tickets from New Tickets, and the next one drops more)
(() => {
  const mode = window.__previewState || 'full';
  const now = Date.now();
  const H = 3600000;
  const iso = (msAgo) => new Date(now - msAgo).toISOString();
  const mk = (key, summary, type, status, statusCategory, assignee, createdAgo, updatedAgo, extra) => ({
    key, summary, type, status, statusCategory, assignee,
    created: iso(createdAgo * H), updated: iso(updatedAgo * H), url: 'https://example.atlassian.net/browse/' + key, ...extra,
  });
  const since = iso(49 * H);
  const seenNow = iso(0.8 * H);
  // Every ticket here is made up; keep real tickets, names and workflows out of this file.
  // Saved in update order, as older tabs were: APP-99 was created first but updated last, so the page's
  // default order (newest created first) moves it down, and sorting by Key puts it before APP-401.
  const newRows = [
    mk('APP-99', 'Remember the last report filter per user', 'Story', 'To Do', 'To Do', 'Priya Raman', 20, 0.5, { seen: seenNow }),
    mk('APP-412', 'Saved filters disappear after signing out and back in', 'Bug', 'In Progress', 'In Progress', 'Priya Raman', 3, 1, { seen: seenNow }),
    mk('APP-411', 'Move the nightly build to the new base image', 'Task', 'To Do', 'To Do', 'Tomás Ortega', 8, 3, { seen: seenNow }),
    mk('WEB-88', 'Resume large file uploads after a dropped connection', 'Sub-task', 'In Progress', 'In Progress', null, 13, 2, { seen: seenNow }),
    mk('APP-401', 'CSV export times out on large reports', 'Bug', 'Blocked', 'To Do', 'Mei Chen', 80, 60, { seen: iso(72 * H), carried: true }),
  ];
  const byKey = (k) => newRows.find((x) => x.key === k);
  const recentRows = [
    mk('APP-350', 'Sign-in page shows an old error after a password change', 'Bug', 'In Review', 'In Progress', 'Jonas Becker', 400, 5, { seen: seenNow }),
    mk('WEB-70', 'Show upload progress for each file', 'Sub-task', 'In Review', 'In Progress', 'Aisha Bello', 300, 9, { seen: seenNow }),
  ];
  const mineRows = [
    mk('APP-300', 'Speed up the dashboard summary query', 'Task', 'In Progress', 'In Progress', 'You', 500, 20),
    mk('APP-290', 'Fix the password reset link in emails', 'Sub-task', 'In Review', 'In Progress', 'You', 600, 30),
  ];
  const jql = (q) => 'https://example.atlassian.net/issues/?jql=' + encodeURIComponent(q);
  const docs = {
    'refresh/main': { at: seenNow, since, site: 'https://example.atlassian.net', projects: ['APP', 'WEB'], schedule: { days: [1, 2, 3, 4, 5], time: '08:00' } },
    'types/main': {
      at: iso(50 * H), projects: ['APP', 'WEB'],
      types: [['Bug', false], ['Task', false], ['Story', false], ['Sub-task', true]].map(([name, subtask]) => ({ name, subtask })),
      statuses: [['To Do', 'To Do'], ['Blocked', 'To Do'], ['Backlog', 'To Do'], ['In Progress', 'In Progress'], ['In Review', 'In Progress'], ['Done', 'Done']].map(([name, category]) => ({ name, category })),
    },
    'tabs/new': { rows: newRows, total: 4, carried: 1, issueTypes: [], searchUrl: jql('project in (APP, WEB) AND created >= "2026-10-30 08:00" ORDER BY updated DESC') },
    'tabs/recent': { rows: recentRows, total: 2, carried: 0, issueTypes: [], searchUrl: jql('project in (APP, WEB) AND updated >= "2026-10-30 08:00" ORDER BY updated DESC') },
    'tabs/mine': { rows: mineRows, total: 2, searchUrl: jql('assignee = currentUser() AND statusCategory != Done ORDER BY updated DESC') },
    // APP-411 reviewed and unchanged since; WEB-88 reviewed but updated after, so it reads as not reviewed.
    'reviews/APP-411': { reviewedAt: iso(2 * H), updated: byKey('APP-411').updated },
    'reviews/WEB-88': { reviewedAt: iso(4 * H), updated: iso(5 * H) },
    // Flags: APP-401 (on New) and APP-300 (on My Tickets) show their tab rows; OPS-17 is on no tab, so it shows its saved copy.
    'flags/APP-401': { flaggedAt: iso(20 * H), note: 'Blocked for a week: who owns the export service now?', row: { ...byKey('APP-401') } },
    'flags/APP-300': { flaggedAt: iso(6 * H), note: '', row: { ...mineRows[0] } },
    'flags/OPS-17': { flaggedAt: iso(120 * H), note: "Raise at Thursday's planning", row: mk('OPS-17', 'Rotate the staging database credentials', 'Task', 'To Do', 'To Do', 'Mei Chen', 300, 130) },
  };
  if (mode === 'none') for (const k of Object.keys(docs)) if (!k.startsWith('types/')) delete docs[k];
  if (mode === 'empty') { docs['tabs/new'] = { ...docs['tabs/new'], rows: [], total: 0, carried: 0 }; }
  if (mode === 'oldtabs') { delete docs['tabs/recent']; delete docs['tabs/mine']; }
  if (mode === 'noschedule') { const { schedule, ...rest } = docs['refresh/main']; docs['refresh/main'] = rest; }
  if (mode === 'legacyhide') {
    docs['settings/main'] = { tabs: { new: { issueTypes: [], ignoreStatuses: ['Blocked'] } } };
    docs['tabs/new'] = { ...docs['tabs/new'], rows: newRows.filter((x) => !x.carried), carried: 0, ignoreStatuses: ['Blocked'] };
  }
  // The last visit, for the "What you missed" overlay: 22 hours ago by default, so all three of its groups show.
  let lastVisit = iso(22 * H);
  // 'stalefail': the same, but Jira doesn't answer, so the overlay keeps the old rows and says so.
  if (mode === 'stalefail') window.__mcpFail = 'server_unavailable';
  if (mode === 'stale' || mode === 'stalefail') {
    const y = new Date(now);
    y.setDate(y.getDate() - 1);
    y.setHours(9, 0, 0, 0);
    docs['refresh/main'] = { ...docs['refresh/main'], at: y.toISOString(), since: new Date(y.getTime() - 24 * H).toISOString() };
    for (const p of ['tabs/new', 'tabs/recent']) docs[p] = { ...docs[p], rows: docs[p].rows.map((x) => (x.carried ? x : { ...x, seen: y.toISOString() })) };
    lastVisit = new Date(y.getTime() + H).toISOString();
  }
  if (mode === 'nothingmissed') {
    for (const x of newRows.concat(recentRows)) docs['reviews/' + x.key] = { reviewedAt: iso(0.2 * H), updated: x.updated };
    lastVisit = iso(0.5 * H);
  }
  // 'drops': the last refresh dropped one ticket for each reason, so the banner shows on New Tickets. New Tickets also
  // carries tickets the next refresh drops: OPS-5 (OPS isn't tracked), APP-205 (Jira won't return it), APP-206 (Paused,
  // which the tab no longer shows), and 52 more, which with the others carried go past the carried-over limit.
  const recheckable = [];
  if (mode === 'drops') {
    const old = (key, summary, status, hoursAgo) => mk(key, summary, 'Task', status, 'To Do', null, hoursAgo + 10, hoursAgo, { seen: iso(hoursAgo * H) });
    const more = Array.from({ length: 52 }, (_, i) => old('APP-' + (500 + i), 'Backlog ticket ' + (i + 1), 'To Do', 30 + i));
    const odd = [old('OPS-5', 'Renew the build server certificate', 'To Do', 26), old('APP-205', 'Old import job retries forever', 'To Do', 27), old('APP-206', 'Draft a retention policy for logs', 'Paused', 28)];
    recheckable.push(...more, odd[0], odd[2]);
    const statuses = ['To Do', 'Blocked', 'Backlog', 'In Progress', 'In Review', 'Done'];
    docs['settings/main'] = { tabs: { new: { issueTypes: [], statuses } } };
    docs['tabs/new'] = {
      ...docs['tabs/new'], statuses,
      rows: docs['tabs/new'].rows.concat(odd.concat(more).map((x) => ({ ...x, carried: true }))),
      carried: 1 + odd.length + more.length,
      dropped: [
        { ...old('APP-150', 'Retire the old export endpoint', 'To Do', 200), reason: 'cap' },
        { ...old('CF-12', 'Update the vendor contact list', 'To Do', 60), reason: 'project' },
        { ...old('APP-180', 'Spike: try the new chart library', 'Paused', 90), reason: 'settings' },
        { ...old('APP-170', 'Duplicate of APP-160', 'To Do', 120), reason: 'gone' },
      ],
    };
  }
  window.__mockDocs = docs;

  // Browser storage is blocked in local previews, so the page gets an in-memory stand-in, seeded with the last visit.
  // Choices last until reload. 'drops' marks the overlay as shown today, so it stays shut.
  const today = new Date(now);
  const store = new Map([['jira-dashboard-last-visit', lastVisit]]);
  if (mode === 'drops') store.set('jira-dashboard-missed-day', today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0'));
  window.__mockStorage = store;
  try {
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      value: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); } },
    });
  } catch (e) { /* keep the browser's own storage */ }

  const meta = { fromCache: false, hasPendingWrites: false };
  const snap = (path) => ({ id: path.split('/').pop(), exists: path in docs, data: () => docs[path], metadata: meta });
  const docListeners = {}, colListeners = {};
  const colSnap = (name) => {
    const list = Object.keys(docs).filter((p) => p.startsWith(name + '/')).map(snap);
    return { docs: list, size: list.length, empty: !list.length, metadata: meta, docChanges: () => [] };
  };
  const emit = (path) => {
    (docListeners[path] || []).forEach((fn) => fn(snap(path)));
    const col = path.split('/')[0];
    (colListeners[col] || []).forEach((fn) => fn(colSnap(col)));
  };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const docRef = (path) => ({
    onSnapshot(next) { (docListeners[path] = docListeners[path] || []).push(next); if (mode !== 'slow') setTimeout(() => next(snap(path)), 150); return () => {}; },
    get: async () => snap(path),
    set: async (data) => { await wait(120); docs[path] = { ...data }; emit(path); },
    update: async (data) => { if (!(path in docs)) throw { code: 'invalid_argument', message: 'missing' }; await wait(120); docs[path] = { ...docs[path], ...data }; emit(path); },
    delete: async () => { await wait(120); delete docs[path]; emit(path); },
  });
  const db = {
    doc: docRef,
    collection: (name) => ({
      doc: (id) => docRef(name + '/' + id),
      onSnapshot(next) { (colListeners[name] = colListeners[name] || []).push(next); if (mode !== 'slow') setTimeout(() => next(colSnap(name)), 150); return () => {}; },
    }),
  };
  const user = { canEdit: async () => true };

  // Stand-in for the Atlassian connector: made-up issues in the connector's payload shape, by query.
  const asIssue = (r) => ({ key: r.key, fields: { summary: r.summary, issuetype: { name: r.type }, status: { name: r.status, statusCategory: { name: r.statusCategory } }, assignee: r.assignee ? { displayName: r.assignee } : null, created: r.created.replace('Z', '-0000'), updated: r.updated.replace('Z', '-0000') } });
  window.__mcpCalls = [];
  const mcp = {
    callTool: async (server, tool, input) => {
      window.__mcpCalls.push({ server, tool, input });
      await wait(250);
      if (window.__mcpFail) throw { code: window.__mcpFail, message: 'mock failure', server };
      if (tool === 'executeRead' && input.name === 'listJiraProjects') return { payload: { data: { total: 3, values: [{ key: 'APP', name: 'Application' }, { key: 'OPS', name: 'Operations' }, { key: 'WEB', name: 'Web portal' }] } } };
      if (tool === 'executeRead' && input.name === 'listJiraStatuses') return { payload: { data: { statuses: [{ name: 'Open', category: 'new' }, { name: 'Building', category: 'indeterminate' }, { name: 'Closed', category: 'done' }] } } };
      if (tool === 'executeRead') return { payload: { data: { issueTypes: [{ name: 'Bug', subtask: false }, { name: 'Task', subtask: false }] } } };
      const q = input.jql;
      let list;
      // Re-reads by key answer from how the tickets look now: APP-350 has been paused and OPS-17 started; unknown keys are skipped.
      if (q.startsWith('key in')) {
        if (window.__mcpFailKeyIn) throw { code: 'tool_error', message: 'mock key search failure', server };
        const now = Object.fromEntries(newRows.concat(recentRows, mineRows, recheckable).map((x) => [x.key, x]));
        now['APP-350'] = { ...recentRows[0], status: 'Paused', statusCategory: 'To Do', updated: iso(1.5 * H) };
        now['OPS-17'] = mk('OPS-17', 'Rotate the staging database credentials', 'Task', 'In Progress', 'In Progress', 'Mei Chen', 300, 4);
        list = [...q.matchAll(/"([^"]+)"/g)].map((m) => now[m[1]]).filter(Boolean);
      } else if (q.includes('currentUser()')) list = mineRows.concat([mk('APP-280', 'Clarify the empty state on the reports page', 'Task', 'To Do', 'To Do', 'You', 700, 1)]);
      // Recent: WEB-70 again, plus APP-401 (carried on New) updated since, and a fresh one.
      else if (q.includes('updated >=')) list = [recentRows[1], { ...byKey('APP-401'), status: 'In Progress', statusCategory: 'In Progress', updated: iso(0.5 * H) }, mk('APP-360', 'Archive old report exports', 'Task', 'Backlog', 'To Do', null, 200, 2)];
      // New Tickets, newest created first: a fresh one, then two from before.
      else list = [mk('APP-413', 'Add a dark mode to the admin pages', 'Story', 'To Do', 'To Do', 'Sam Okafor', 0.4, 0.3), byKey('APP-412'), byKey('APP-411')];
      return { payload: { data: { totalCount: list.length, isLast: true, issues: list.map(asIssue) } } };
    },
  };
  window.claude = { use: async (name) => (name === 'db' ? db : name === 'user' ? user : name === 'mcp' && !window.__noMcp ? mcp : null) };
})();
