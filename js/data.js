// Data layer: loading, validation, the 5x "overloaded" generator and every derived
// number the UI shows. Nothing here touches the DOM.

export const STATUS = {
  todo: { label: "To do", icon: "circle" },
  in_progress: { label: "In progress", icon: "play" },
  client_review: { label: "Client review", icon: "eye" },
  blocked: { label: "Blocked", icon: "ban" },
  done: { label: "Done", icon: "check" },
};
export const STATUS_ORDER = ["todo", "in_progress", "client_review", "blocked", "done"];

export const PRIORITY_LABELS = { urgent: "Urgent", high: "High", normal: "Normal", low: "Low" };
export const PRIORITY_RANK = { urgent: 3, high: 2, normal: 1, low: 0 };
export const PRIORITY_ORDER = ["urgent", "high", "normal", "low"];

export const BUCKET_LABELS = {
  overdue: "Overdue",
  today: "Due today",
  week: "Next 7 days",
  later: "Later",
  done: "Completed",
};
export const BUCKET_ORDER = ["overdue", "today", "week", "later", "done"];

/* ---------- dates (all UTC, day precision, so no timezone drift) ---------- */

export const dayNumber = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 864e5);
};
export const addDays = (iso, n) => new Date((dayNumber(iso) + n) * 864e5).toISOString().slice(0, 10);
const utcDate = (iso) => new Date(dayNumber(iso) * 864e5);

export const formatShort = (iso) =>
  utcDate(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
export const formatLong = (iso) =>
  utcDate(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
export const formatFull = (iso) =>
  utcDate(iso).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** Relative due text for an enriched item. */
export function relativeDue(item) {
  if (item.status === "done") return { text: "Completed", tone: "done" };
  const d = item._days;
  if (d < 0) return { text: `${-d}d overdue`, tone: "overdue" };
  if (d === 0) return { text: "Due today", tone: "today" };
  if (d === 1) return { text: "Tomorrow", tone: "soon" };
  return { text: `in ${d}d`, tone: "later" };
}

/* ---------- loading ---------- */

async function getJson(url) {
  let res;
  try {
    res = await fetch(url);
  } catch {
    throw new Error(`Could not reach ${url}.`);
  }
  if (!res.ok) throw new Error(`${url} responded with ${res.status} ${res.statusText}.`.trim());
  try {
    return await res.json();
  } catch {
    throw new Error(`${url} is not valid JSON.`);
  }
}

function validate(work, directory) {
  if (!work || typeof work.today !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(work.today))
    throw new Error("work-items.json: `today` must be a YYYY-MM-DD date.");
  if (!Array.isArray(work.items)) throw new Error("work-items.json: `items` must be an array.");
  if (!directory || !Array.isArray(directory.people) || !Array.isArray(directory.clients))
    throw new Error("people-and-clients.json: expected `people` and `clients` arrays.");
  work.items.forEach((it, n) => {
    const where = `work-items.json item ${it?.id ?? "#" + (n + 1)}`;
    for (const f of ["id", "title", "client", "brand", "type"])
      if (typeof it[f] !== "string" || !it[f]) throw new Error(`${where}: missing \`${f}\`.`);
    if (!(it.status in STATUS)) throw new Error(`${where}: unknown status "${it.status}".`);
    if (!(it.priority in PRIORITY_RANK)) throw new Error(`${where}: unknown priority "${it.priority}".`);
    if (!Array.isArray(it.owners)) throw new Error(`${where}: \`owners\` must be an array.`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(it.due ?? "")) throw new Error(`${where}: invalid due date.`);
  });
}

export async function loadData(base = "data/") {
  const [work, directory] = await Promise.all([
    getJson(base + "work-items.json"),
    getJson(base + "people-and-clients.json"),
  ]);
  validate(work, directory);
  return { today: work.today, items: work.items, people: directory.people, clients: directory.clients };
}

/* ---------- overloaded preview ---------- */

/**
 * Returns `factor` x the records: the originals untouched, followed by (factor - 1)
 * generated copies. Copies get fresh sequential IDs and a deterministic due-date shift
 * (-5..+9 days) so the larger set has realistic variety instead of identical rows.
 * Status, priority, owners, client, brand and type are carried over from real records.
 */
export function makeOverloaded(items, factor = 5) {
  const out = items.map((i) => ({ ...i, owners: [...i.owners] }));
  const taken = new Set(out.map((i) => i.id));
  const parse = (id) => /^(.*?)(\d+)$/.exec(id);
  let max = 0;
  for (const i of items) {
    const m = parse(i.id);
    if (m) max = Math.max(max, Number(m[2]));
  }
  let seq = max;
  for (let k = 1; k < factor; k++) {
    items.forEach((item, idx) => {
      const m = parse(item.id);
      let id = m ? `${m[1]}${++seq}` : `${item.id}-R${k}`;
      while (taken.has(id)) id = `${id}x`;
      taken.add(id);
      const shift = ((idx * 7 + k * 5) % 15) - 5;
      out.push({ ...item, id, owners: [...item.owners], due: addDays(item.due, shift) });
    });
  }
  return out;
}

/* ---------- model ---------- */

export function buildModel(base, rawItems) {
  const people = new Map(base.people.map((p) => [p.initials, p]));
  const todayNum = dayNumber(base.today);
  const items = rawItems.map((i) => {
    const days = dayNumber(i.due) - todayNum;
    const done = i.status === "done";
    const overdue = !done && days < 0;
    const bucket = done ? "done" : overdue ? "overdue" : days === 0 ? "today" : days <= 7 ? "week" : "later";
    const hay = [
      i.id, i.title, i.client, i.brand, i.type, STATUS[i.status].label, i.priority,
      ...i.owners, ...i.owners.map((o) => people.get(o)?.name ?? ""),
    ].join(" ").toLowerCase();
    return { ...i, _days: days, _overdue: overdue, _bucket: bucket, _hay: hay };
  });

  // Clients come from the directory; add any client that only appears in work items.
  const clients = base.clients.map((c) => ({ ...c }));
  for (const i of items) if (!clients.some((c) => c.name === i.client)) clients.push({ name: i.client, brands: [i.brand] });

  return {
    today: base.today,
    items,
    people,
    clients,
    types: [...new Set(items.map((i) => i.type))].sort(),
    owners: [...new Set([...base.people.map((p) => p.initials), ...items.flatMap((i) => i.owners)])],
  };
}

export const personName = (model, initials) => model.people.get(initials)?.name ?? initials;
export const personRole = (model, initials) => model.people.get(initials)?.role ?? "";

/* ---------- stats ---------- */

export function computeStats(items) {
  const byStatus = Object.fromEntries(STATUS_ORDER.map((s) => [s, 0]));
  let overdue = 0, today = 0;
  for (const i of items) {
    byStatus[i.status]++;
    if (i._bucket === "overdue") overdue++;
    if (i._bucket === "today") today++;
  }
  return {
    total: items.length,
    open: items.length - byStatus.done,
    done: byStatus.done,
    byStatus,
    overdue,
    blocked: byStatus.blocked,
    today,
  };
}

export function clientStats(model) {
  return model.clients
    .map((c) => {
      const its = model.items.filter((i) => i.client === c.name);
      const s = computeStats(its);
      return { ...c, open: s.open, overdue: s.overdue, blocked: s.blocked, total: s.total };
    })
    .sort((a, b) => b.open - a.open || b.overdue - a.overdue || a.name.localeCompare(b.name));
}

/* ---------- needs attention ---------- */

function actionFor(i, keys) {
  if (keys.includes("blocked")) return "Resolve the blocker";
  if (i.status === "client_review") return keys.includes("overdue") ? "Chase client approval" : "Follow up with client";
  if (i.status === "todo")
    return keys.includes("overdue") ? "Start now — already late" : keys.includes("today") ? "Start today" : "Schedule — urgent";
  return keys.includes("overdue") ? "Finish and ship" : keys.includes("today") ? "Finish today" : "Prioritise — urgent";
}

/** Each open job appears once, with every reason it qualifies. Most severe first. */
export function needsAttention(items) {
  const out = [];
  for (const i of items) {
    if (i.status === "done") continue;
    const reasons = [];
    if (i.status === "blocked") reasons.push({ key: "blocked", label: "Blocked" });
    if (i._days < 0) reasons.push({ key: "overdue", label: `${-i._days}d overdue` });
    if (i.priority === "urgent") reasons.push({ key: "urgent", label: "Urgent" });
    if (i._days === 0 && (i.priority === "urgent" || i.priority === "high"))
      reasons.push({ key: "today", label: i.priority === "high" ? "High · due today" : "Due today" });
    if (!reasons.length) continue;
    const keys = reasons.map((r) => r.key);
    let score = PRIORITY_RANK[i.priority] * 2;
    if (keys.includes("blocked")) score += 50;
    if (keys.includes("overdue")) score += 40 + Math.min(-i._days, 14);
    if (keys.includes("urgent")) score += 30;
    if (keys.includes("today")) score += 20;
    out.push({ item: i, reasons, keys, action: actionFor(i, keys), score });
  }
  return out.sort((a, b) => b.score - a.score || a.item._days - b.item._days || a.item.id.localeCompare(b.item.id));
}

/* ---------- filtering & sorting ---------- */

export const DEFAULT_FILTERS = Object.freeze({
  search: "", client: "", status: "open", priority: "", owner: "", type: "", due: "", sort: "due_asc",
});

export function applyFilters(items, f) {
  const tokens = f.search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return items.filter((i) => {
    if (f.client && i.client !== f.client) return false;
    if (f.status === "open") { if (i.status === "done") return false; }
    else if (f.status !== "all" && i.status !== f.status) return false;
    if (f.priority && i.priority !== f.priority) return false;
    if (f.owner && !i.owners.includes(f.owner)) return false;
    if (f.type && i.type !== f.type) return false;
    if (f.due && i._bucket !== f.due) return false;
    return tokens.every((t) => i._hay.includes(t));
  });
}

export function sortItems(items, sort) {
  const doneLast = (a, b) => (a.status === "done") - (b.status === "done");
  const byDue = (a, b) => a._days - b._days;
  const byPrio = (a, b) => PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority];
  const byId = (a, b) => a.id.localeCompare(b.id, undefined, { numeric: true });
  const cmp = {
    due_asc: (a, b) => doneLast(a, b) || byDue(a, b) || byPrio(a, b) || byId(a, b),
    due_desc: (a, b) => doneLast(a, b) || -byDue(a, b) || byPrio(a, b) || byId(a, b),
    priority: (a, b) => doneLast(a, b) || byPrio(a, b) || byDue(a, b) || byId(a, b),
  }[sort] ?? (() => 0);
  return [...items].sort(cmp);
}
