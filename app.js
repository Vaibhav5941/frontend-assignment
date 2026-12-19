// "All work" dashboard. Data logic lives in js/data.js, icons in js/icons.js.
import {
  STATUS, STATUS_ORDER, PRIORITY_LABELS, PRIORITY_ORDER, BUCKET_LABELS,
  DEFAULT_FILTERS, loadData, makeOverloaded, buildModel, computeStats, clientStats,
  needsAttention, applyFilters, sortItems, relativeDue, formatShort, formatLong, formatFull,
  personName, personRole,
} from "./js/data.js";
import { icon } from "./js/icons.js";

const $ = (sel, root = document) => root.querySelector(sel);
const esc = (t) =>
  String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const smooth = () => (matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");

const PAGE_SIZE = 25;
const ATTN_STEP = 5;
const MODES = [
  { id: "normal", label: "Normal" },
  { id: "empty", label: "Empty" },
  { id: "overloaded", label: "Overloaded ×5" },
];

const state = {
  phase: "loading", // loading | ready | error
  error: null,
  base: null,
  mode: "normal",
  model: null,
  filters: { ...DEFAULT_FILTERS },
  page: 1,
  attnLimit: ATTN_STEP,
};

/* ------------------------------------------------------------------ helpers */

const hue = (initials) => {
  const people = state.model ? [...state.model.people.keys()] : [];
  const idx = people.indexOf(initials);
  return ((idx < 0 ? initials.charCodeAt(0) : idx) * 47 + 22) % 360;
};

function avatars(owners) {
  const m = state.model;
  const names = owners.map((o) => personName(m, o)).join(", ");
  return `<span class="avatars" role="img" aria-label="Owner${owners.length > 1 ? "s" : ""}: ${esc(names)}">${owners
    .map((o) => `<span class="av" style="--h:${hue(o)}" title="${esc(personName(m, o))}">${esc(o)}</span>`)
    .join("")}</span>`;
}

const statusBadge = (s) => `<span class="badge st-${s}">${icon(STATUS[s].icon, 13)}${STATUS[s].label}</span>`;
const prioBadge = (p) => `<span class="prio p-${p}">${PRIORITY_LABELS[p]}</span>`;

function dueBlock(i) {
  const rel = relativeDue(i);
  const lead = i._overdue ? icon("clock", 13) : "";
  return `<span class="due-date">${formatShort(i.due)}</span><span class="due-rel tone-${rel.tone}">${lead}${esc(rel.text)}</span>`;
}

const scopeItems = () =>
  state.filters.client ? state.model.items.filter((i) => i.client === state.filters.client) : state.model.items;

const isDefault = (keys) => keys.every((k) => state.filters[k] === DEFAULT_FILTERS[k]);
const FILTER_KEYS = ["client", "status", "priority", "owner", "type", "due"];

/* ------------------------------------------------------------------ model / modes */

function rebuildModel() {
  const { base, mode } = state;
  const raw = mode === "empty" ? [] : mode === "overloaded" ? makeOverloaded(base.items, 5) : base.items;
  state.model = buildModel(base, raw);
}

function setMode(mode, { resetFilters = true } = {}) {
  state.mode = mode;
  rebuildModel();
  if (resetFilters) state.filters = { ...DEFAULT_FILTERS };
  state.page = 1;
  state.attnLimit = ATTN_STEP;
  try {
    const url = new URL(location.href);
    if (mode === "normal") url.searchParams.delete("data");
    else url.searchParams.set("data", mode);
    history.replaceState(null, "", url);
  } catch { /* non-critical */ }
  buildFilterOptions();
  render();
}

/* ------------------------------------------------------------------ chrome */

function renderPreview() {
  const n = state.base?.items.length;
  const counts = { normal: n, empty: 0, overloaded: n == null ? null : n * 5 };
  $("#preview-bar").innerHTML = `
    <span class="pv-label">${icon("flask", 14)}Preview data<span class="pv-note"> · demo control, not a product feature</span></span>
    <div class="seg" role="radiogroup" aria-label="Dataset to preview">
      ${MODES.map(
        (m) => `<button type="button" role="radio" aria-checked="${state.mode === m.id}" data-mode="${m.id}"${state.phase !== "ready" ? " disabled" : ""}>${m.label}${
          counts[m.id] == null ? "" : `<span class="seg-n">${counts[m.id]}</span>`
        }</button>`
      ).join("")}
    </div>`;
}

function renderSidebar() {
  const box = $("#client-links");
  const m = state.model;
  $("#nav-all").setAttribute("aria-current", !state.filters.client ? "page" : "false");
  if (!m) { box.innerHTML = ""; return; }
  const stats = new Map(clientStats(m).map((c) => [c.name, c]));
  box.innerHTML = [...m.clients]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((c) => {
      const s = stats.get(c.name);
      const active = state.filters.client === c.name;
      return `<button type="button" class="nav-link nav-client" data-client="${esc(c.name)}" aria-current="${active ? "true" : "false"}">
        <span>${esc(c.name)}</span>
        <span class="nav-count${s.overdue ? " has-overdue" : ""}" title="${s.open} open${s.overdue ? `, ${s.overdue} overdue` : ""}">${s.open}</span>
      </button>`;
    })
    .join("");
}

function renderTopbar() {
  const m = state.model;
  $("#today-chip").innerHTML = state.base
    ? `${icon("calendar", 15)}<span class="chip-label">Today</span><strong>${formatLong(state.base.today)}</strong>`
    : "";
  const n = m ? needsAttention(m.items).length : 0;
  const bell = $("#bell");
  bell.innerHTML = `${icon("bell", 18)}${n ? `<span class="dot" aria-hidden="true">${n > 99 ? "99+" : n}</span>` : ""}`;
  bell.disabled = !n;
  bell.setAttribute("aria-label", n ? `${n} job${n > 1 ? "s" : ""} need attention. Jump to the list` : "Nothing needs attention");
  bell.title = n ? `${n} need attention` : "Nothing needs attention";
}

function renderHeader() {
  const el = $("#subtitle");
  const m = state.model;
  if (state.phase === "loading") el.textContent = "Loading work…";
  else if (state.phase === "error") el.textContent = "";
  else if (!m.items.length) el.textContent = `No jobs yet · ${m.clients.length} clients`;
  else {
    const s = computeStats(m.items);
    const nClients = new Set(m.items.map((i) => i.client)).size;
    el.textContent = `${s.total} jobs across ${nClients} clients · ${s.open} open`;
  }
}

/* ------------------------------------------------------------------ page states */

const skeleton = () => `
  <div class="skeleton" aria-hidden="true">
    <div class="sk-cards">${'<div class="sk sk-card"></div>'.repeat(5)}</div>
    <div class="sk sk-panel"></div>
    <div class="sk sk-rows">${'<div class="sk sk-row"></div>'.repeat(6)}</div>
  </div>`;

function errorState(err) {
  const file = location.protocol === "file:";
  return `<div class="state-card is-error" role="alert">
    <span class="state-icon">${icon("alert", 26)}</span>
    <h2>We couldn’t load the work data</h2>
    <p>${esc(err.message)}</p>
    ${file ? "<p class=\"hint\">This page is open from a file. Serve the folder over HTTP instead, e.g. <code>python3 -m http.server 8000</code>.</p>" : ""}
    <button class="btn btn-primary" type="button" id="retry">${icon("refresh", 16)}Try again</button>
  </div>`;
}

const emptyState = () => `<div class="state-card is-empty">
    <span class="state-icon">${icon("inbox", 26)}</span>
    <h2>No work in the tracker yet</h2>
    <p>New jobs will appear here, with overdue, blocked and urgent work pulled to the top.</p>
    <button class="btn btn-primary" type="button" data-set-mode="normal">${icon("layers", 16)}Load sample data</button>
  </div>`;

/* ------------------------------------------------------------------ render root */

function render() {
  renderPreview();
  renderSidebar();
  renderTopbar();
  renderHeader();
  const root = $("#state-root");
  const dash = $("#dashboard");
  $("#main").setAttribute("aria-busy", String(state.phase === "loading"));
  if (state.phase === "loading") { root.innerHTML = skeleton(); dash.hidden = true; return; }
  if (state.phase === "error") { root.innerHTML = errorState(state.error); dash.hidden = true; return; }
  if (!state.model.items.length) { root.innerHTML = emptyState(); dash.hidden = true; return; }
  root.innerHTML = "";
  dash.hidden = false;
  syncControls();
  renderSummary();
  renderAttention();
  renderClients();
  renderQueue();
}

/** Re-render everything that depends on filters except the search box (keeps typing smooth). */
function renderAll() {
  renderSidebar();
  syncControls();
  renderSummary();
  renderAttention();
  renderClients();
  renderQueue();
}

/* ------------------------------------------------------------------ summary */

const QUICK = {
  overdue: { status: "open", due: "overdue" },
  blocked: { status: "blocked", due: "" },
  today: { status: "open", due: "today" },
  in_progress: { status: "in_progress", due: "" },
  client_review: { status: "client_review", due: "" },
};

function quickActive(key) {
  const f = state.filters;
  const q = QUICK[key];
  return f.status === q.status && f.due === q.due && !f.priority && !f.owner && !f.type;
}

function renderSummary() {
  const s = computeStats(scopeItems());
  const scoped = state.filters.client;
  const cards = [
    { key: "overdue", label: "Overdue", value: s.overdue, sub: "past their due date", ic: "clock", tier: "alert" },
    { key: "blocked", label: "Blocked", value: s.blocked, sub: "stuck, needs unblocking", ic: "ban", tier: "alert" },
    { key: "today", label: "Due today", value: s.today, sub: "open, due today", ic: "calendar", tier: "warn" },
    { key: "in_progress", label: "In progress", value: s.byStatus.in_progress, sub: "being worked on", ic: "play", tier: "calm" },
    { key: "client_review", label: "Client review", value: s.byStatus.client_review, sub: "waiting on client", ic: "eye", tier: "calm" },
  ];
  const segs = STATUS_ORDER.filter((k) => s.byStatus[k] > 0);
  $("#summary").innerHTML = `
    ${cards
      .map(
        (c) => `<button type="button" class="stat tier-${c.tier} k-${c.key}${c.value === 0 ? " is-zero" : ""}" data-quick="${c.key}" aria-pressed="${quickActive(c.key)}">
          <span class="stat-top"><span class="stat-label">${c.label}</span>${icon(c.ic, 16)}</span>
          <span class="stat-value">${c.value}</span>
          <span class="stat-sub">${c.sub}</span>
        </button>`
      )
      .join("")}
    <div class="stat-mix">
      <div class="mix-total">
        <span class="stat-label">Total jobs${scoped ? ` · ${esc(scoped)}` : ""}</span>
        <span class="mix-num">${s.total}</span>
        <span class="stat-sub">${s.open} open · ${s.done} done</span>
      </div>
      <div class="mix-body">
        <div class="mix-bar" role="img" aria-label="${STATUS_ORDER.map((k) => `${STATUS[k].label} ${s.byStatus[k]}`).join(", ")}">
          ${segs.map((k) => `<span class="seg-${k}" style="flex:${s.byStatus[k]}"></span>`).join("")}
        </div>
        <ul class="mix-legend">
          ${STATUS_ORDER.map(
            (k) => `<li><button type="button" data-status="${k}" aria-pressed="${state.filters.status === k}" class="legend-btn">
              <span class="dot-${k}" aria-hidden="true"></span>${STATUS[k].label}<strong>${s.byStatus[k]}</strong></button></li>`
          ).join("")}
        </ul>
      </div>
    </div>`;
}

/* ------------------------------------------------------------------ attention */

function attnRow(a) {
  const i = a.item;
  const sev = a.keys.includes("blocked") ? "blocked" : a.keys.includes("overdue") ? "overdue" : "urgent";
  return `<li><button type="button" class="attn-row sev-${sev}" data-open="${esc(i.id)}" aria-haspopup="dialog">
    <span class="attn-title">${esc(i.title)}</span>
    <span class="attn-due"><span class="due-date">${formatShort(i.due)}</span>${i._overdue ? "" : `<span class="due-rel tone-${relativeDue(i).tone}">${esc(relativeDue(i).text)}</span>`}</span>
    <span class="attn-meta">${esc(i.client)} · ${esc(i.brand)} · ${esc(i.type)}</span>
    <span class="attn-owner">${avatars(i.owners)}</span>
    <span class="attn-foot">
      ${a.reasons.map((r) => `<span class="chip chip-${r.key}">${esc(r.label)}</span>`).join("")}
      ${a.keys.includes("blocked") ? "" : statusBadge(i.status)}
      <span class="attn-action">${esc(a.action)}${icon("arrowRight", 14)}</span>
    </span>
  </button></li>`;
}

function renderAttention() {
  const list = needsAttention(scopeItems());
  const count = (k) => list.filter((a) => a.keys.includes(k)).length;
  const shown = list.slice(0, state.attnLimit);
  const rest = list.length - shown.length;
  const el = $("#attention");
  el.innerHTML = `
    <div class="panel-head">
      <div>
        <h2 id="attn-title" tabindex="-1">${icon("alert", 18)}Needs attention<span class="pill pill-alert">${list.length}</span></h2>
        <p class="panel-sub">Most severe first. Each job is listed once.</p>
      </div>
      ${
        list.length
          ? `<ul class="attn-counts" aria-label="Breakdown">
              <li class="c-overdue"><strong>${count("overdue")}</strong> overdue</li>
              <li class="c-blocked"><strong>${count("blocked")}</strong> blocked</li>
              <li class="c-urgent"><strong>${count("urgent")}</strong> urgent</li>
              <li class="c-today"><strong>${count("today")}</strong> due today</li>
            </ul>`
          : ""
      }
    </div>
    ${
      list.length
        ? `<ul class="attn-list">${shown.map(attnRow).join("")}</ul>
           <div class="attn-more">
             ${rest > 0 ? `<button type="button" class="btn" id="attn-more">Show ${Math.min(rest, 10)} more <span class="muted">(${rest} hidden)</span></button>` : ""}
             ${state.attnLimit > ATTN_STEP ? `<button type="button" class="btn btn-ghost" id="attn-less">Show fewer</button>` : ""}
           </div>`
        : `<div class="mini-empty">${icon("check", 22)}<div><strong>Nothing needs attention</strong><p>No overdue, blocked or urgent work${state.filters.client ? ` for ${esc(state.filters.client)}` : ""}.</p></div></div>`
    }`;
}

/* ------------------------------------------------------------------ clients */

function renderClients() {
  const stats = clientStats(state.model);
  const max = Math.max(1, ...stats.map((c) => c.open));
  $("#clients").innerHTML = `
    <div class="panel-head">
      <div>
        <h2 id="clients-title">By client</h2>
        <p class="panel-sub">Ranked by open work. Select a client to filter.</p>
      </div>
    </div>
    <div class="cl-head" aria-hidden="true"><span>Client</span><span>Open</span><span>Overdue</span><span>Blocked</span></div>
    <ul class="cl-list">
      ${stats
        .map((c) => {
          const active = state.filters.client === c.name;
          return `<li><button type="button" class="cl-row" data-client="${esc(c.name)}" aria-pressed="${active}">
            <span class="cl-name"><strong>${esc(c.name)}</strong><span class="cl-brands">${esc(c.brands.join(" · "))}</span>
              <span class="cl-bar" aria-hidden="true"><span style="width:${(c.open / max) * 100}%"></span></span></span>
            <span class="cl-num"><span class="sr-only">Open: </span>${c.open}</span>
            <span class="cl-num${c.overdue ? " is-overdue" : " is-zero"}"><span class="sr-only">Overdue: </span>${c.overdue}</span>
            <span class="cl-num${c.blocked ? " is-blocked" : " is-zero"}"><span class="sr-only">Blocked: </span>${c.blocked}</span>
          </button></li>`;
        })
        .join("")}
    </ul>`;
}

/* ------------------------------------------------------------------ filters UI */

const opt = (v, l) => `<option value="${esc(v)}">${esc(l)}</option>`;

function buildFilterOptions() {
  const m = state.model;
  if (!m) return;
  $("#f-client").innerHTML = opt("", "All clients") + [...m.clients].sort((a, b) => a.name.localeCompare(b.name)).map((c) => opt(c.name, c.name)).join("");
  $("#f-status").innerHTML = opt("open", "Open work") + opt("all", "All statuses") + STATUS_ORDER.map((s) => opt(s, STATUS[s].label)).join("");
  $("#f-priority").innerHTML = opt("", "Any priority") + PRIORITY_ORDER.map((p) => opt(p, PRIORITY_LABELS[p])).join("");
  $("#f-owner").innerHTML = opt("", "Anyone") + m.owners.map((o) => opt(o, `${personName(m, o)}${m.people.has(o) ? "" : ""}`)).join("");
  $("#f-type").innerHTML = opt("", "All types") + m.types.map((t) => opt(t, t)).join("");
  $("#f-due").innerHTML = opt("", "Any due date") + ["overdue", "today", "week", "later"].map((b) => opt(b, BUCKET_LABELS[b])).join("");
  $("#f-sort").innerHTML = opt("due_asc", "Due: soonest") + opt("due_desc", "Due: latest") + opt("priority", "Priority");
}

function syncControls() {
  const f = state.filters;
  for (const k of [...FILTER_KEYS, "sort"]) {
    const el = $(`#f-${k}`);
    if (el && el.value !== f[k]) el.value = f[k];
  }
  const search = $("#f-search");
  if (search.value !== f.search) search.value = f.search;
}

function updateToolbarState() {
  const dirty = !isDefault(FILTER_KEYS) || state.filters.search !== "";
  $("#clear-filters").hidden = !dirty;
  const n = FILTER_KEYS.filter((k) => state.filters[k] !== DEFAULT_FILTERS[k]).length;
  const badge = $("#filters-count");
  badge.hidden = !n;
  badge.textContent = n;
}

/* ------------------------------------------------------------------ queue */

function rowHtml(i) {
  const flag = i._overdue ? "overdue" : i.status === "blocked" ? "blocked" : "";
  return `<tr class="trow${i.status === "done" ? " is-done" : ""}" role="row" data-flag="${flag}" data-open="${esc(i.id)}">
    <td class="c-task" role="cell">
      <button type="button" class="row-link" aria-haspopup="dialog">${esc(i.title)}</button>
      <span class="task-meta"><span class="mono">${esc(i.id)}</span><span>${esc(i.type)}</span></span>
    </td>
    <td class="c-client" role="cell"><span class="client-name">${esc(i.client)}</span><span class="brand-name">${esc(i.brand)}</span></td>
    <td class="c-status" role="cell">${statusBadge(i.status)}</td>
    <td class="c-priority" role="cell">${prioBadge(i.priority)}</td>
    <td class="c-owner" role="cell">${avatars(i.owners)}</td>
    <td class="c-due" role="cell">${dueBlock(i)}</td>
  </tr>`;
}

function renderQueue() {
  const f = state.filters;
  const all = state.model.items;
  const filtered = sortItems(applyFilters(all, f), f.sort);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  state.page = Math.min(Math.max(1, state.page), pages);
  updateToolbarState();

  const out = $("#queue-results");
  const sub = $("#queue-sub");

  if (!filtered.length) {
    sub.textContent = "0 jobs match";
    const q = f.search.trim();
    const wouldShowDone = f.status === "open" && applyFilters(all, { ...f, status: "all" }).length > 0;
    out.innerHTML = `<div class="state-card is-nomatch">
      <span class="state-icon">${icon("searchX", 26)}</span>
      <h2>No jobs match${q ? ` “${esc(q)}”` : " these filters"}</h2>
      <p>${state.model.items.length} jobs are in the tracker, but none fit${q ? " that search" : ""}${!isDefault(FILTER_KEYS) ? " with the filters applied" : ""}.</p>
      <div class="state-actions">
        <button class="btn btn-primary" type="button" id="reset-filters">Clear filters</button>
        ${wouldShowDone ? `<button class="btn" type="button" id="include-done">Include completed jobs</button>` : ""}
      </div>
    </div>`;
    return;
  }

  const start = (state.page - 1) * PAGE_SIZE;
  const pageItems = filtered.slice(start, start + PAGE_SIZE);
  const grouped = f.sort === "due_asc";
  const bucketCounts = {};
  if (grouped) for (const i of filtered) bucketCounts[i._bucket] = (bucketCounts[i._bucket] || 0) + 1;

  let last = null;
  const rows = pageItems
    .map((i) => {
      let head = "";
      if (grouped && i._bucket !== last) {
        last = i._bucket;
        head = `<tr class="group-row g-${last}" role="row"><td role="cell" colspan="6"><span class="group-label">${BUCKET_LABELS[last]}</span><span class="group-count">${bucketCounts[last]}</span></td></tr>`;
      }
      return head + rowHtml(i);
    })
    .join("");

  const total = all.length;
  sub.textContent = filtered.length === total ? `${total} jobs` : `${filtered.length} of ${total} jobs`;

  out.innerHTML = `
    <div class="table-wrap">
      <table class="work-table" role="table" aria-label="Work queue">
        <thead role="rowgroup"><tr role="row">
          <th role="columnheader" scope="col">Task</th>
          <th role="columnheader" scope="col">Client / brand</th>
          <th role="columnheader" scope="col">Status</th>
          <th role="columnheader" scope="col">Priority</th>
          <th role="columnheader" scope="col">Owner</th>
          <th role="columnheader" scope="col" class="th-due">Due</th>
        </tr></thead>
        <tbody role="rowgroup">${rows}</tbody>
      </table>
    </div>
    <nav class="pager" aria-label="Pagination">
      <span class="pager-range">Showing ${start + 1}–${start + pageItems.length} of ${filtered.length}</span>
      ${
        pages > 1
          ? `<div class="pager-btns">
              <button class="btn" type="button" data-page="${state.page - 1}" ${state.page === 1 ? "disabled" : ""}>${icon("chevronLeft", 16)}Previous</button>
              <span class="pager-page" aria-current="page">Page ${state.page} of ${pages}</span>
              <button class="btn" type="button" data-page="${state.page + 1}" ${state.page === pages ? "disabled" : ""}>Next${icon("chevronRight", 16)}</button>
            </div>`
          : ""
      }
    </nav>`;
}

/* ------------------------------------------------------------------ drawer */

function openDrawer(id) {
  const m = state.model;
  const i = m.items.find((x) => x.id === id);
  if (!i) return;
  const attn = needsAttention([i])[0];
  const rel = relativeDue(i);
  const dlg = $("#drawer");
  dlg.innerHTML = `
    <div class="drawer-inner">
      <header class="drawer-head">
        <div>
          <p class="mono drawer-id">${esc(i.id)}</p>
          <h2 id="drawer-title">${esc(i.title)}</h2>
        </div>
        <button class="icon-btn" type="button" data-close aria-label="Close details">${icon("x", 18)}</button>
      </header>
      <div class="drawer-body">
        <div class="drawer-badges">${statusBadge(i.status)}${prioBadge(i.priority)}</div>
        ${
          attn
            ? `<div class="drawer-attn sev-${attn.keys.includes("blocked") ? "blocked" : attn.keys.includes("overdue") ? "overdue" : "urgent"}">
                ${icon("alert", 18)}
                <div>
                  <strong>Needs attention</strong>
                  <p class="chips">${attn.reasons.map((r) => `<span class="chip chip-${r.key}">${esc(r.label)}</span>`).join("")}</p>
                  <p>Suggested next step: <strong>${esc(attn.action)}</strong></p>
                </div>
              </div>`
            : ""
        }
        <dl class="facts">
          <div><dt>Client</dt><dd>${esc(i.client)}</dd></div>
          <div><dt>Brand</dt><dd>${esc(i.brand)}</dd></div>
          <div><dt>Type</dt><dd>${esc(i.type)}</dd></div>
          <div><dt>Status</dt><dd>${statusBadge(i.status)}</dd></div>
          <div><dt>Priority</dt><dd>${prioBadge(i.priority)}</dd></div>
          <div><dt>Due date</dt><dd>${esc(formatLong(i.due))}<span class="due-rel tone-${rel.tone} inline">${i._overdue ? icon("clock", 13) : ""}${esc(rel.text)}</span></dd></div>
          <div><dt>${i.owners.length > 1 ? "Owners" : "Owner"}</dt><dd>
            <ul class="people">${i.owners
              .map(
                (o) => `<li><span class="av av-lg" style="--h:${hue(o)}" aria-hidden="true">${esc(o)}</span>
                  <span><strong>${esc(personName(m, o))}</strong>${personRole(m, o) ? `<span class="role">${esc(personRole(m, o))}</span>` : ""}</span></li>`
              )
              .join("")}</ul></dd></div>
        </dl>
      </div>
    </div>`;
  dlg.showModal();
}

/* ------------------------------------------------------------------ nav (mobile) */

function setNav(open) {
  const sb = $("#sidebar");
  sb.classList.toggle("is-open", open);
  $("#scrim").classList.toggle("is-on", open);
  $("#menu-btn").setAttribute("aria-expanded", String(open));
  document.body.classList.toggle("nav-open", open);
  if (open) $("#nav-all").focus();
}

/* ------------------------------------------------------------------ theme */

function setTheme(theme, persist = true) {
  document.documentElement.dataset.theme = theme;
  if (persist) try { localStorage.setItem("theme", theme); } catch { /* ignore */ }
  const dark = theme === "dark";
  const btn = $("#theme-btn");
  btn.innerHTML = icon(dark ? "sun" : "moon", 18);
  btn.setAttribute("aria-label", dark ? "Switch to light theme" : "Switch to dark theme");
  btn.title = dark ? "Switch to light theme" : "Switch to dark theme";
}

/* ------------------------------------------------------------------ actions */

function goTo(el, focus = true) {
  el.scrollIntoView({ behavior: smooth(), block: "start" });
  if (focus) el.focus({ preventScroll: true });
}

function resetFilters(keepClient = false) {
  const client = keepClient ? state.filters.client : "";
  state.filters = { ...DEFAULT_FILTERS, client };
  state.page = 1;
}

function selectClient(name) {
  state.filters = { ...DEFAULT_FILTERS, client: state.filters.client === name ? "" : name };
  state.page = 1;
  state.attnLimit = ATTN_STEP;
  renderAll();
}

function applyQuick(key) {
  if (quickActive(key)) resetFilters(true);
  else state.filters = { ...DEFAULT_FILTERS, client: state.filters.client, ...QUICK[key] };
  state.page = 1;
  renderAll();
  goTo($("#queue"), false);
}

function bindEvents() {
  // Preview switcher + shared delegated clicks
  document.addEventListener("click", (e) => {
    const t = e.target;
    const modeBtn = t.closest("[data-mode]");
    if (modeBtn && !modeBtn.disabled) return setMode(modeBtn.dataset.mode);
    const setBtn = t.closest("[data-set-mode]");
    if (setBtn) return setMode(setBtn.dataset.setMode);
    if (t.closest("#retry")) return init();

    const client = t.closest("[data-client]");
    if (client) {
      selectClient(client.dataset.client);
      setNav(false);
      return goTo($("#main"), false);
    }
    const quick = t.closest("[data-quick]");
    if (quick) return applyQuick(quick.dataset.quick);
    const legend = t.closest("[data-status]");
    if (legend) {
      const s = legend.dataset.status;
      state.filters = { ...DEFAULT_FILTERS, client: state.filters.client, status: state.filters.status === s ? "open" : s };
      state.page = 1;
      renderAll();
      return goTo($("#queue"), false);
    }
    if (t.closest("#attn-more")) { state.attnLimit += 10; renderAttention(); return $("#attn-more")?.focus(); }
    if (t.closest("#attn-less")) { state.attnLimit = ATTN_STEP; renderAttention(); return goTo($("#attention"), false); }

    const pageBtn = t.closest("[data-page]");
    if (pageBtn && !pageBtn.disabled) {
      state.page = Number(pageBtn.dataset.page);
      renderQueue();
      return goTo($("#queue"), false);
    }
    if (t.closest("#reset-filters") || t.closest("#clear-filters")) { resetFilters(false); return renderAll(); }
    if (t.closest("#include-done")) { state.filters.status = "all"; return renderAll(); }

    const opener = t.closest("[data-open]");
    if (opener) return openDrawer(opener.dataset.open);
    if (t.closest("[data-close]")) return $("#drawer").close();
  });

  $("#drawer").addEventListener("click", (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });

  $("#nav-all").addEventListener("click", () => {
    resetFilters(false);
    state.attnLimit = ATTN_STEP;
    renderAll();
    setNav(false);
    window.scrollTo({ top: 0, behavior: smooth() });
  });

  $("#menu-btn").addEventListener("click", () => setNav(!$("#sidebar").classList.contains("is-open")));
  $("#scrim").addEventListener("click", () => { setNav(false); $("#menu-btn").focus(); });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && $("#sidebar").classList.contains("is-open")) { setNav(false); $("#menu-btn").focus(); }
  });

  $("#theme-btn").addEventListener("click", () =>
    setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark"));

  $("#bell").addEventListener("click", () => {
    // Make sure the full attention list is in scope, then jump to it.
    if (state.filters.client) { state.filters.client = ""; renderAll(); }
    goTo($("#attn-title"));
  });

  // Filters
  $("#toolbar").addEventListener("submit", (e) => e.preventDefault());
  $("#f-search").addEventListener("input", (e) => {
    state.filters.search = e.target.value;
    state.page = 1;
    renderQueue();
  });
  for (const k of [...FILTER_KEYS, "sort"]) {
    $(`#f-${k}`).addEventListener("change", (e) => {
      state.filters[k] = e.target.value;
      state.page = 1;
      if (k === "client") state.attnLimit = ATTN_STEP;
      renderAll();
    });
  }
  $("#filters-toggle").addEventListener("click", (e) => {
    const open = !$("#toolbar").classList.contains("filters-open");
    $("#toolbar").classList.toggle("filters-open", open);
    e.currentTarget.setAttribute("aria-expanded", String(open));
  });
}

/* ------------------------------------------------------------------ init */

async function init() {
  state.phase = "loading";
  state.error = null;
  render();
  try {
    state.base = await loadData();
    const wanted = new URLSearchParams(location.search).get("data");
    state.mode = MODES.some((m) => m.id === wanted) ? wanted : "normal";
    state.phase = "ready";
    setMode(state.mode);
  } catch (err) {
    console.error(err);
    state.phase = "error";
    state.error = err;
    render();
  }
}

// Static chrome icons, theme, events — run once.
$("#menu-btn").innerHTML = icon("menu", 20);
$("#search-icon").innerHTML = icon("search", 16);
$("#filters-toggle-icon").innerHTML = icon("filter", 16);
setTheme(document.documentElement.dataset.theme || "light", false);
bindEvents();
init();
