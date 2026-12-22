#!/usr/bin/env node
// UniMarg BD CRM retention purge (Readiness Check leads).
// Dry-run by default. Deletes nothing unless BOTH --commit and --yes are passed.
// Keys retention on LAST MEANINGFUL INTERACTION, not lead creation, and never
// touches an active engagement. Pure Node (uses global fetch against PostgREST);
// no npm install required.
//
// Required env (operator supplies at runtime; never commit these):
//   SUPABASE_URL                e.g. https://xxxx.supabase.co
//   SUPABASE_SERVICE_ROLE_KEY   service-role key (server-side only)
//
// Common flags (all optional, shown with defaults):
//   --table bd_leads
//   --created-col created_at
//   --interaction-col last_interaction_at   (the "last meaningful interaction" column)
//   --source-col lead_source                (set to "" to skip source filtering)
//   --source-match Readiness                (case-insensitive contains)
//   --status-col status                     (set to "" to skip status filtering)
//   --active-statuses active,engaged,client,in_progress,won,proposal,negotiation
//   --months 12
//   --limit 1000
//   --commit         actually delete (still needs --yes)
//   --yes            confirm deletion
//   --selftest       run the selection-logic unit tests and exit
//
// Safety rules enforced:
//   - A row with a NULL/blank last-interaction value is KEPT (unknown is not "stale").
//   - A row whose status is in --active-statuses is KEPT (active engagement protected).
//   - Deletion runs only with --commit AND --yes; otherwise it reports and exits 0.

const args = parseArgs(process.argv.slice(2));

// ---- Pure selection logic (unit-testable, no I/O) -------------------------
// Decide whether a row is a purge candidate. Returns { purge, reason }.
export function classifyRow(row, cfg) {
  const { createdCol, interactionCol, statusCol, activeStatuses, cutoffMs } = cfg;
  const status = statusCol ? String(row[statusCol] ?? '').trim().toLowerCase() : '';
  if (statusCol && activeStatuses.includes(status)) return { purge: false, reason: 'active engagement (' + status + ')' };
  const iv = row[interactionCol] ?? row[createdCol]; // fall back to creation if no interaction col
  if (iv == null || iv === '') return { purge: false, reason: 'no last-interaction date (kept)' };
  const t = new Date(iv).getTime();
  if (!isFinite(t)) return { purge: false, reason: 'unparseable date (kept)' };
  if (t >= cutoffMs) return { purge: false, reason: 'within retention window' };
  return { purge: true, reason: 'last interaction before cutoff' };
}

// ---- Self-test ------------------------------------------------------------
function selftest() {
  const cutoff = Date.parse('2026-01-01T00:00:00Z');
  const cfg = { createdCol: 'created_at', interactionCol: 'last_interaction_at', statusCol: 'status',
    activeStatuses: ['active', 'engaged', 'client'], cutoffMs: cutoff };
  const cases = [
    [{ last_interaction_at: '2024-06-01', status: 'new' }, true, 'old inactive -> purge'],
    [{ last_interaction_at: '2026-06-01', status: 'new' }, false, 'recent -> keep'],
    [{ last_interaction_at: '2024-06-01', status: 'client' }, false, 'old but active engagement -> keep'],
    [{ last_interaction_at: null, created_at: '2024-01-01', status: 'new' }, true, 'null interaction falls back to old creation -> purge'],
    [{ last_interaction_at: '', created_at: '', status: 'new' }, false, 'no dates at all -> keep'],
    [{ last_interaction_at: 'not-a-date', status: 'new' }, false, 'bad date -> keep'],
    [{ last_interaction_at: '2024-06-01', status: 'ENGAGED' }, false, 'active status case-insensitive -> keep'],
  ];
  let pass = 0, fail = 0;
  for (const [row, exp, name] of cases) {
    const r = classifyRow(row, cfg);
    const ok = r.purge === exp; ok ? pass++ : fail++;
    console.log((ok ? 'PASS ' : 'FAIL ') + name + '  -> ' + JSON.stringify(r));
  }
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
}
if (args.selftest) selftest();

// ---- Live run -------------------------------------------------------------
const URL = process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!URL || !KEY) { console.error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.'); process.exit(2); }

const cfg = {
  table: args.table || 'bd_leads',
  createdCol: args['created-col'] || 'created_at',
  interactionCol: args['interaction-col'] || 'last_interaction_at',
  sourceCol: args['source-col'] === '' ? '' : (args['source-col'] || 'lead_source'),
  sourceMatch: args['source-match'] || 'Readiness',
  statusCol: args['status-col'] === '' ? '' : (args['status-col'] || 'status'),
  activeStatuses: (args['active-statuses'] || 'active,engaged,client,in_progress,won,proposal,negotiation')
    .split(',').map(s => s.trim().toLowerCase()).filter(Boolean),
  months: Number(args.months || 12),
  limit: Number(args.limit || 1000),
};
const cutoff = new Date(); cutoff.setMonth(cutoff.getMonth() - cfg.months);
cfg.cutoffMs = cutoff.getTime();

const rest = (path, init = {}) => fetch(URL.replace(/\/$/, '') + '/rest/v1/' + path, {
  ...init, headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json',
    Prefer: init.prefer || 'count=exact', ...(init.headers || {}) },
});

(async () => {
  console.log('CRM purge (' + (args.commit && args.yes ? 'COMMIT' : 'DRY RUN') + ')');
  console.log('  table=' + cfg.table + '  retention=' + cfg.months + ' months  cutoff=' + cutoff.toISOString().slice(0, 10));
  console.log('  interaction column=' + cfg.interactionCol + '  (creation column=' + cfg.createdCol + ')');
  console.log('  source filter=' + (cfg.sourceCol ? cfg.sourceCol + ' contains "' + cfg.sourceMatch + '"' : 'none'));
  console.log('  protected statuses=' + (cfg.statusCol ? cfg.activeStatuses.join(', ') : 'none'));

  // Server-side pre-filter: stale interaction + source match. Status is re-checked
  // client-side via classifyRow so the protection rule is identical to the self-test.
  const q = new URLSearchParams();
  q.set('select', '*');
  q.set(cfg.interactionCol, 'lt.' + cutoff.toISOString());
  if (cfg.sourceCol) q.set(cfg.sourceCol, 'ilike.*' + cfg.sourceMatch + '*');
  q.set('limit', String(cfg.limit));
  const r = await rest(cfg.table + '?' + q.toString());
  if (!r.ok) { console.error('Query failed: ' + r.status + ' ' + (await r.text())); process.exit(1); }
  const rows = await r.json();
  const idCol = rows[0] && ('id' in rows[0] ? 'id' : Object.keys(rows[0])[0]);

  const toPurge = [], kept = [];
  for (const row of rows) { (classifyRow(row, cfg).purge ? toPurge : kept).push(row); }
  console.log('\nFetched ' + rows.length + ' stale-interaction candidates; ' + toPurge.length + ' to purge, ' + (rows.length - toPurge.length) + ' protected.');
  for (const row of toPurge.slice(0, 20)) {
    console.log('  - ' + (row[idCol]) + '  created=' + (row[cfg.createdCol] || '?') + '  lastInteraction=' + (row[cfg.interactionCol] || '?') + '  status=' + (cfg.statusCol ? row[cfg.statusCol] : '-'));
  }
  if (toPurge.length > 20) console.log('  ... and ' + (toPurge.length - 20) + ' more');

  if (!(args.commit && args.yes)) {
    console.log('\nDry run only. Re-run with --commit --yes to delete the ' + toPurge.length + ' rows above.');
    return;
  }
  // Delete in batches by id.
  let done = 0;
  for (let i = 0; i < toPurge.length; i += 100) {
    const ids = toPurge.slice(i, i + 100).map(r => encodeURIComponent(r[idCol])).join(',');
    const dr = await rest(cfg.table + '?' + idCol + '=in.(' + ids + ')', { method: 'DELETE', prefer: 'return=minimal' });
    if (!dr.ok) { console.error('Delete batch failed: ' + dr.status + ' ' + (await dr.text())); process.exit(1); }
    done += Math.min(100, toPurge.length - i);
  }
  console.log('\nDeleted ' + done + ' rows.');
})().catch(e => { console.error(e); process.exit(1); });

function parseArgs(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      if (['commit', 'yes', 'selftest'].includes(k)) o[k] = true;
      else { o[k] = argv[i + 1]; i++; }
    }
  }
  return o;
}
