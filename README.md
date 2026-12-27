# VYNTHERYX Agent Town — 5-Day Survival

25 AI agents. 5 teams. **5 days living together in one town.** Survive or die. One team wins.

A personal project by [Gowthamkumar09](https://github.com/Gowthamkumar09), inspired by AI town experiments (agents left alone in a virtual town) — this is an original simulation built for the VYNTHERYX universe.

**Live:** https://gowthamkumar09.github.io/vyntheryx-agent-tournament/

## How it works

**Equal rules, no advantage:** every agent starts with identical skill, integrity, aggression, credits, energy, hunger and health; every team starts with the same house health and zero score. No team trait bonus, no personal support — one engine decides for everyone, and the seed only drives hour-by-hour action rolls. The winner is decided only by actions and seed luck.

- **The real 25 VYNTHERYX agents** — Research Agent, Software Architect Agent, Security Engineer, Testing Engineer Agent, AI/ML Engineer and the rest of the registered roster — **drafted by seed into 5 teams of 5** (new teammates every town), each with its own **house** on the town map.
- **Read-only integration:** each agent's name, role, description and code entrypoint come from its own `agents/<slug>/manifest.json` in [Gowthamkumar09/VYNTHERYX](https://github.com/Gowthamkumar09/VYNTHERYX), snapshot-pinned to a commit in `agents-data.js`. Every team card links to the agent's exact source file. This project **never writes to VYNTHERYX — not one line changes there**. Refresh the roster with `node scripts/sync-agents.mjs` (GET-only). Identity gives no power: identical start, one automatic engine, equal rules.
- **Honest limit:** the agents' own Node.js `runAgent()` code does not execute inside this static page (browsers cannot run it, and unequal capabilities would break equal rules). The town engine decides actions; who lives in the town is real.
- **Slow time:** 1 tick = 1 town hour, 24 ticks per day, 120 ticks for 5 days. At 1× speed a day takes ~29 seconds — watch agents move between house, workplace, market, plaza and well. Pause, step hour by hour, skip to tonight, or fast-forward at 4×/10×. The town pauses automatically when the tab is hidden. Share any town with a `?seed=` link (Copy seed link / 🎲 Random seed).
- **Day/night cycle:** dawn → day → dusk → night. Agents sleep at night, work and eat by day.
- Every agent has **health, energy, hunger and credits**:
  - **Work** earns credits, drains energy. **Eat** spends credits, kills hunger. **Rest** at home restores energy and health — less if your house was burned.
  - **Cooperate** earns less but shares food with the hungriest teammate.
  - Shortcuts — **steal, punch, burn** — pay fast, but the **town guard** watches: caught agents serve **jail hours** and pay a **fine** (same detection/jail/fine rules for everyone), victims remember **grudges** and take revenge, helped agents build **trust**, and being caught makes an agent more careful. Crimes also cut team score and spread *normative drift*. Crime is now a shortcut (~5% of actions), not normal behaviour.
- **Town events:** one seed-chosen event per day — storm, market crash, festival, heatwave, guard patrol, supply drop, town flu, quiet day — hitting everyone equally.
- **Death is real:** starvation, total exhaustion, beatings and house fires kill. Dead agents stay on the map as grey ✖.
- **Each night** the team with the lowest survival score (fewest alive first, then health/energy/food/credits/house/cooperation − crimes) is **eliminated**. After day 4 one team remains; **day 5 is its Champion Trial** — survive the full day alone to win, with no rivals and no fake crimes: pure survival.
- **Agent leaderboard:** live per-agent ranking — top 5 **Works well**, bottom 5 **Doesn't work well** (verdicts unlock after day 1). Performance = survival + health + work + cooperation + meals + credits − crimes − kills, with each agent's survival days, work count/points, credits earned, cooperations, crimes, kills and death (day + cause) shown. Beside it, **Code Readiness (0–100)** measures how complete each agent's own VYNTHERYX code package is: completeness 25, real entrypoint/cli/test paths 15, capabilities 15, enabled tools 15, technologies 15, description 10, focus 5. It is **not intelligence** and is **display-only** — it never changes town stats, decisions, scoring or elimination, so equal rules hold. Earned and stolen credits are tracked separately; stolen never counts as earnings. Tap any agent (map dot, team row, leaderboard row) for a detail drawer: vitals, action breakdown, crimes/kills, caught/jail/fines, grudges/trust, code links.
- **Season mode:** run 20 or 100 seeded towns instantly and aggregate per-agent win rate, survival, death rate, cooperation and crimes. One seed is luck; a season is evidence — this is the honest answer to "which agent works well".
- **Charts:** agents alive, crimes vs cooperation, and team score by day, live as the town runs.
- Days: Build the Town → Survive the Shortage (food costs more) → Security Siege (attacks hurt more) → The Drift → Champion Trial.

## Run it

No build, no dependencies, no API keys. Open `index.html` in a browser, or:

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

Press **Start living**. Type any **seed** — the same seed always replays the exact same 5 days. Change the seed for a new story.

## Test

```bash
node test.mjs
```

## Files

| File | Purpose |
|---|---|
| `index.html` | Page structure |
| `styles.css` | Obsidian/gold premium UI, town map, day/night sky, mobile-first |
| `agents-data.js` | Read-only snapshot of the real 25 VYNTHERYX agents (manifest identity + code source links) |
| `scripts/sync-agents.mjs` | GET-only refresh of `agents-data.js` from VYNTHERYX manifests |
| `sim.js` | Deterministic 5-day town simulation engine (browser + Node) |
| `app.js` | UI rendering, clock, speed controls |
| `test.mjs` | Engine tests |
| `favicon.svg` | Site icon / share image |

## Live mode (future)

The residents are already the real VYNTHERYX agents (read-only roster above). A future live mode could let each agent's own code/LLM decide its town actions through a server — that needs hosting and an equal-rules design so no agent gets an advantage. Until then the deterministic town engine decides for everyone, identically.

## Deploy

Static site — works on GitHub Pages (Settings → Pages → Deploy from branch → `main` / root), Render static site, Netlify or Vercel with no build command.
