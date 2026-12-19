# All work: "What do I do first?"

A redesign of the studio work tracker's **All work** screen. It is still plain HTML, CSS and JavaScript (ES modules) with no build step and no dependencies, so it deploys as a static site.

| Light | Dark |
|---|---|
| ![Desktop, light](docs/desktop-light.png) | ![Desktop, dark](docs/desktop-dark.png) |

| Phone | Phone, detail sheet | Empty state | Overloaded (250) |
|---|---|---|---|
| ![Phone](docs/mobile-390-light.png) | ![Detail](docs/mobile-drawer.png) | ![Empty](docs/state-empty.png) | ![Overloaded](docs/state-overloaded.png) |

## Submission note

### The 3 questions (at 10 am)

1. **What needs my attention right now?** Overdue, blocked and urgent work, and anything high priority due today.
2. **What is happening across all clients?** How much is in progress, waiting on the client, blocked or done, and which client carries the most open work.
3. **What should I work on next?** The nearest deadlines, and who owns each job.

### How each is answered in under 5 seconds

- **Q1:** the first row of the page is six counts. *Overdue* and *Blocked* are double width, tinted and in a large numeral. Below them, **Needs attention** lists every qualifying job exactly once (a job that is both blocked and overdue shows two chips, not two rows), most severe first, each with a plain-language next step ("Chase client approval", "Resolve the blocker"). The bell in the top bar shows the same count and jumps to the list.
- **Q2:** the *In progress* and *Client review* cards, a one-line status bar (To do / In progress / Client review / Blocked / Done, with counts) and a **By client** panel ranked by open work, with overdue and blocked counts per client.
- **Q3:** the work queue is sorted by due date and split into **Overdue / Due today / Next 7 days / Later / Completed**, so the order of work is visible without reading dates. Every row shows owner avatars and a relative due date ("3d overdue", "Tomorrow").

### What I removed, and why

- **The ID column.** It is now a small mono line under the title (the ID is still searchable). It was the faintest column and the least useful one for deciding what to do.
- **The Type column.** It moved under the title for the same reason, so the table fits a laptop width without horizontal scrolling.
- **Completed jobs from the default view.** Done work no longer competes with live work. It is one select away (*Status → Done / All statuses*) and still counted in the status bar.
- **The Shoots / Post / Deliveries / Admin / Hiring sidebar links.** They went nowhere in this app. The first three are covered by a data-driven *Type* filter; Admin and Hiring have no data on this screen, so I removed them instead of shipping dead links.
- **Avatar / profile menu.** There is no sign-in or user data in the repo, and I did not want to invent a person. The bell and theme toggle are the only controls in the top bar, and both do something.

### What I grouped, and why

- **Client + brand** share one cell (client, with the brand beneath). They are one idea to a producer.
- **Status, priority and due date** carry the visual weight: coloured badges with icons (not colour alone), an urgent priority pill, and a red stripe on overdue rows.
- **Rows grouped by due bucket** (the headers above) so deadline pressure is read as bands.
- **Counts that answer a question are also its filter.** Clicking *Overdue*, *Blocked*, *Due today*, *In progress*, *Client review*, a legend item or a client applies that filter to the queue. Clicking again clears it.

### What I moved, and why

- The **queue moved from first to last.** It was the whole page; now attention and totals come first and the full table is the place you go to search and filter.
- **Filters moved out of the sidebar.** The client list stays in the sidebar as navigation (with open counts and a red count where work is overdue). Everything else sits in one toolbar directly above the table, with a Filters button on phones.
- **Detail moved into a drawer**, which is a side panel on desktop and a bottom sheet on phones. It shows every field, resolves owner initials to names and roles from `people-and-clients.json`, and repeats the "why this needs attention" reasons.

## The three data states

A dashed **Preview data** bar at the top is a demo control, not a product feature. It also reads `?data=normal|empty|overloaded` from the URL, so a state can be linked directly.

| State | What it does |
|---|---|
| **Normal** | The 50 jobs from `data/work-items.json`. |
| **Empty** | An empty list, with the dashboard replaced by an empty state and a *Load sample data* action. The bell is disabled and the client list still shows (from `people-and-clients.json`) with zero counts. |
| **Overloaded** | Exactly 5 x the data (250). The 50 originals are kept unchanged; 200 more are generated in `makeOverloaded()` (`js/data.js`) from the real records, each with a fresh sequential ID (`WRD-151` to `WRD-350`) and a deterministic due-date shift of -5 to +9 days, so the larger set is not 5 identical copies. Status, priority, owners, client, brand and type are carried over. |

Empty data and "no results" are different screens. A search or filter that matches nothing shows *No jobs match...* with *Clear filters* (and *Include completed jobs* when only done work would match). The empty dataset never shows that screen. Loading shows a skeleton, and a failed fetch or invalid JSON shows an error state with *Try again*.

The queue is paginated (25 per page) so 250 records stay fast and usable.

## Filters

Search (title, ID, client, brand, type, owner initials and owner name), client, status, priority, owner, type, due bucket and sort (due soonest / latest, priority). They all combine, and *Clear filters* resets them. The default status is *Open work* (done hidden). Counts, Needs attention and the client panel all derive from the data; nothing is hard-coded.

## Technologies

HTML, CSS (custom properties as design tokens, `color-mix` for tints) and vanilla JavaScript ES modules. The detail drawer is a native `<dialog>`, which gives focus trapping and Esc to close. Icons are inline SVG (Lucide-style paths, no dependency). Fonts are Inter, Newsreader and JetBrains Mono from Google Fonts, with system fallbacks. I kept the original warm paper look and serif/sans pairing, and added a separate warm-charcoal dark palette (not an inversion).

I stayed with plain JS rather than React/Vite. The screen is one view, and no build step means the "no install" run instructions still work and the deploy is just static files.

## Run it locally

```bash
python3 -m http.server 8000
# or: npx serve .
```

Open http://localhost:8000. (Opening `index.html` directly will not load the data, because browsers block `fetch` from `file://`. The page shows a message explaining that.)

## Deploy on Vercel

1. Push this folder to your own GitHub repo (made from the template).
2. In Vercel choose **Add New > Project** and import the repo.
3. Framework Preset: **Other**. Leave Build Command and Output Directory empty, and keep the Root Directory as the repo root.
4. Click **Deploy**. Every push to the main branch redeploys.

Or from the terminal: `npx vercel --prod` in this folder.

## Accessibility and responsiveness

- Works from 360px to wide desktops, with no horizontal page overflow. Below 820px the table becomes cards; below 1100px the sidebar becomes a menu.
- Light and dark themes (saved in `localStorage`, defaulting to the OS setting). Text contrast is at least 4.5:1 in both themes (checked).
- Status never relies on colour alone (icon + label). Controls are real buttons and selects with visible focus rings. Table semantics are kept on the card layout. Animations respect `prefers-reduced-motion`.

## How I used AI tools

I used Claude (Anthropic's coding assistant) to build this. I gave it the brief and the repo, and it read the data, proposed the design (the three questions, what to cut and group), and wrote the code. I reviewed the result against the brief. Claude also ran the app in a headless browser and checked its own work. Expected counts (overdue, blocked, filter results, 250 records, unique IDs and so on) were computed separately from the raw JSON rather than copied from the UI, and I ran 49 checks covering filters in combination, search, sorting, the drawer, all three states, the error state, theme switching and overflow at 360 to 1440px. I have not tested it on real phones or in browsers other than Chromium.

---

# Original brief

## Frontend assignment: "What do I do first?"

This repo is a working copy of one screen from a production studio's work tracker: **All work**, a list of 50 jobs across 5 clients. Every item has the same visual weight, so the late and blocked work hides among the rest.

![The starting screen](docs/starting-screen.png)

All names, clients and brands in this repo are made up.

## Your task

**1. Decide what matters (in your notes).** Write down the 3 questions a person opening this screen at 10 am most wants answered.

**2. Redesign the screen so each of those questions can be answered in under 5 seconds.** You may remove, group, hide behind a click, or reorder anything. You may not drop information the person needs.

**3. Build it here.** Change this page in place: HTML/CSS/JS, or move it to React or any framework you like. It must:

- work on a laptop screen and a phone screen, in light and dark themes
- read the real data from `data/` (filters must work on the data, not on a hard-coded mockup)
- show three states: normal, empty (no data), and overloaded (5x the normal data)

**Time:** about 5 hours in total. Take up to 5 days.

**AI tools are allowed.** Add a short note on how you used them.

## Run it

No install needed. From this folder:

```bash
python3 -m http.server 8000
# or: npx serve .
```

Then open http://localhost:8000. (Opening `index.html` directly won't load the data, because browsers block `fetch` from `file://`.)

## The data

- `data/work-items.json`: `today` (treat this as the current date) and the 50 `items`. Each has `id`, `title`, `client`, `brand`, `type`, `status` (`todo`, `in_progress`, `client_review`, `blocked`, `done`), `priority` (`low`, `normal`, `high`, `urgent`), `owners` (initials) and `due` (YYYY-MM-DD).
- `data/people-and-clients.json`: who the initials belong to, and each client's brands.

You may add fields if your design needs them; say which and why.

## How to submit

1. Click **Use this template** (or fork) to make your own copy, and work there. Please don't open pull requests against this repo.
2. Commit as you go: we read your commit history to see how the design changed.
3. Deploy it (Vercel, Netlify or GitHub Pages) and send us:
   - the link to your repo
   - the live link
   - a short note (max 1 page): your 3 questions, and what you removed, grouped and moved, and why.

## What we look at

- **Clarity and hierarchy:** the 3 questions are answerable at a glance; late work is obvious without reading.
- **What you cut or grouped, and why:** clear reasons tied to what the person needs.
- **Built page quality:** the live link works on phone and laptop, with real data and both themes.
- **States and real data:** empty and overloaded states handled well.
- **Consistency:** the same spacing, type sizes and colours throughout.
#   f r o n t e n d - a s s i g n m e n t  
 