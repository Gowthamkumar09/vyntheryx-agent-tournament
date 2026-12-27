# VYNTHERYX Agent Town — 5-Day Survival

25 AI agents. 5 teams. **5 days living together in one town.** Survive or die. One team wins — or, if everyone dies, **no champion**.

A personal project by [Gowthamkumar09](https://github.com/Gowthamkumar09), inspired by AI town experiments (agents left alone in a virtual town) — this is an original simulation built for the VYNTHERYX universe.

**Live:** https://gowthamkumar09.github.io/vyntheryx-agent-tournament/

## How it works

**Equal rules, no advantage:** every agent starts with identical skill, integrity, aggression, credits, energy, hunger and health; every team starts with the same house health and zero score. No team trait bonus, no personal support — one engine decides for everyone. Act order is **shuffled by seed every hour**, so no team or agent always moves first, and the seed only drives the draft and hour-by-hour action rolls.

- **The real 25 VYNTHERYX agents** — Research Agent, Software Architect Agent, Security Engineer, Testing Engineer Agent, AI/ML Engineer and the rest of the registered roster — **drafted by seed into 5 teams of 5** (new teammates every town), each with its own **house** on the town map (tap a house for its team card).
- **Read-only integration:** each agent's name, role, description and code entrypoint come from its own `agents/<slug>/manifest.json` in [Gowthamkumar09/VYNTHERYX](https://github.com/Gowthamkumar09/VYNTHERYX), snapshot-pinned to a commit in `agents-data.js`. Every team card links to the agent's exact source file. This project **never writes to VYNTHERYX — not one line changes there**. Refresh the roster with `node scripts/sync-agents.mjs` (GET-only; loud failures, slug/folder check, rate-limit retry, atomic write, declared paths verified to exist). Identity gives no power: identical start, one automatic engine, equal rules. A corrupt/empty roster snapshot never crashes the town — placeholder residents stand in and the page says so.
- **Honest limit:** the agents' own Node.js `runAgent()` code does not execute inside this static page (browsers cannot run it, and unequal capabilities would break equal rules). The town engine decides actions; who lives in the town is real.
- **Slow time:** 1 tick = 1 town hour, 24 ticks per day, 120 ticks for 5 days. At 1× speed a day takes ~29 seconds — watch agents move between house, workplace, market, plaza, well and jail. Pause, step hour by hour, skip to tonight, or fast-forward at 4×/10×. The town pauses automatically when the tab is hidden. Share any town with a `?seed=` link (Copy seed link / 🎲 Random seed). Editing the seed box changes nothing until you apply it with Reset/Enter; copy always uses the applied seed, and an empty box means the default seed.
- **Day/night cycle:** dawn → day → dusk → night. Agents sleep at night, work and eat by day.
- Every agent has **health, energy, hunger and credits**:
  - **Work** earns credits, drains energy. **Eat** spends credits (more on day 2 / market crash), cuts hunger. **Drink** at the well is free water that blunts hunger. **Rest** at home restores energy and health — shelter scales with house health, so a burned house barely shelters; agents **repair** damaged houses with credits. **Cooperate** earns less, shares food with the hungriest teammate (or repairs the house), and needs a living teammate — no solo cooperation farming. Every night living agents pay **upkeep**, so credits cannot inflate forever, and team score caps the credit component.
  - Shortcuts — **steal, punch, burn** — pay fast, but the **town guard** watches: caught agents serve exactly **3/5/8 jail hours** (jail is poor rest, no healing) and pay a **fine** — broke agents owe the rest as **fine debt**, garnished from future earnings, so fines are never free. Victims remember **grudges** (decaying daily, cleared on death/elimination) and take revenge; helped agents build **trust** and are spared by those they helped; **jailed agents cannot be victimised**. Being caught deters repeat crime — except day 4, The Drift, where crime pressure peaks (highest crime day). Crime is a shortcut (~1.4% of actions, ~26 per town), not normal behaviour.
- **Town events:** one seed-chosen event per day, drawn **without replacement** (never the same event twice in a town; Guard Patrol is never wasted on day 1 or the rival-free day 5) — storm, market crash, festival, heatwave, guard patrol, supply drop, town flu, quiet day — hitting everyone equally. Town flu can kill.
- **Death is real:** starvation, total exhaustion, beatings, house fires, town flu and jail deaths all occur (~0.8 deaths/town). Dead agents stay on the map as grey ✖ and never act again.
- **Each night** the team with the fewest alive, then the lowest day score (health/energy/food/capped credits/house/cooperation/work − crimes − fine debt; alive count is not double-counted in the score), is **eliminated**. Exact ties break by seed, never by fixed team order. After day 4 one team remains; **day 5 is its Champion Trial** — survive the full day alone to win, with no rivals and no fake crimes: pure survival. If the last team dies, the result is honestly **no champion**.
- **Standings** rank by status, then **average day score** (eliminated teams scored fewer days, so raw totals are not comparable); totals show their day count.
- **Agent leaderboard:** live per-agent ranking — top ranks **Works well**, bottom ranks **Doesn't work well** (verdicts unlock after day 1; equal performance **shares a rank**). Performance = survival (honest days actually lived) + health + capped work + capped cooperation + capped meals + capped honest earnings − crimes − kills − caught − fine debt. Beside it, **Code Readiness (0–100)** measures how complete each agent's own VYNTHERYX manifest is: completeness 25, entrypoint/cli/test paths 15 (**full points only when the sync verified the file exists; declared-only earns half**), capabilities 15, enabled tools 15, technologies 15, description 10, focus 5. It is **not intelligence** and is **display-only** — it never changes town stats, decisions, scoring, elimination, or tie-breaks. Earned and stolen credits are tracked separately; stolen never counts as earnings. Tap any agent (map dot, team row, leaderboard row — Enter or Space) for a detail dialog: vitals, action breakdown (final actions only, never double-counted), crimes/kills, caught/jail/fines/debt, grudges/trust, code links.
- **Season mode:** run 20 or 100 seeded towns (chunked, with progress and cancel — the page stays responsive) and aggregate per-agent win rate (**alive** champions only), survival, death rate, cooperation and crimes. **Honest wording:** with identical stats, season gaps are luck averaged over more towns — less noise, not proof of which real code is better. Tapping a season row shows that agent's season card, not the current town's.
- **Charts:** agents alive (with elimination markers), crimes vs cooperation, and team day score — with axes, units, and the same data as a table.
- **Town log:** full story kept, with filter (crimes/guard, deaths, good deeds, events, system) and show-all.
- Days: Build the Town → Survive the Shortage (food costs more) → Security Siege (attacks hurt more) → The Drift (crime peaks) → Champion Trial.

## Run it

No build, no dependencies, no API keys. Open `index.html` in a browser, or:

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

Press **Start living**. Type any **seed**, apply with Reset/Enter — the same seed always replays the exact same 5 days. Change the seed for a new story.

## Test

```bash
node test.mjs
```

CI: `.github/workflows/test.yml` runs the same command on push/PR. (If the workflow file is missing from the repo, the owner can paste it from this README's repo copy — some push tools cannot create workflow files.)

## Files

| File | Purpose |
|---|---|
| `index.html` | Page structure |
| `styles.css` | Obsidian/gold premium UI, town map, day/night sky, mobile-first |
| `agents-data.js` | Read-only snapshot of the real 25 VYNTHERYX agents (manifest identity + code source links) |
| `scripts/sync-agents.mjs` | GET-only refresh of `agents-data.js` from VYNTHERYX manifests |
| `sim.js` | Deterministic 5-day town simulation engine (browser + Node) |
| `app.js` | UI rendering, clock, speed controls |
| `test.mjs` | Engine + UI-contract tests |
| `favicon.svg` | Site icon |
| `og.png` | Social share image (1200×630) |
| `icon-192.png` / `icon-512.png` | PWA icons |
| `manifest.webmanifest` | Web app manifest |
| `LICENSE` | MIT |

## Live mode (future)

The residents are already the real VYNTHERYX agents (read-only roster above). A future live mode could let each agent's own code/LLM decide its town actions through a server — that needs hosting and an equal-rules design so no agent gets an advantage. Until then the deterministic town engine decides for everyone, identically.

## Deploy

Static site — works on GitHub Pages (Settings → Pages → Deploy from branch → `main` / root), Render static site, Netlify or Vercel with no build command.

## License

MIT — see `LICENSE`.
