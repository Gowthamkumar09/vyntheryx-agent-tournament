# VYNTHERYX Agent Town — 5-Day Survival

25 AI agents. 5 teams. **5 days living together in one town.** Survive or die. One team wins.

A personal project by [Gowthamkumar09](https://github.com/Gowthamkumar09), inspired by AI town experiments (agents left alone in a virtual town) — this is an original simulation built for the VYNTHERYX universe.

**Live:** https://gowthamkumar09.github.io/vyntheryx-agent-tournament/

## How it works

**Equal rules, no advantage:** every agent starts with identical skill, integrity, aggression, credits, energy, hunger and health; every team starts with the same house health and zero score. No team trait bonus, no personal support — one engine decides for everyone, and the seed only drives hour-by-hour action rolls. The winner is decided only by actions and seed luck.

- **The real 25 VYNTHERYX agents** — Research Agent, Software Architect Agent, Security Engineer, Testing Engineer Agent, AI/ML Engineer and the rest of the registered roster — split into **5 teams of 5**, each with its own **house** on the town map.
- **Read-only integration:** each agent's name, role, description and code entrypoint come from its own `agents/<slug>/manifest.json` in [Gowthamkumar09/VYNTHERYX](https://github.com/Gowthamkumar09/VYNTHERYX), snapshot-pinned to a commit in `agents-data.js`. Every team card links to the agent's exact source file. This project **never writes to VYNTHERYX — not one line changes there**. Refresh the roster with `node scripts/sync-agents.mjs` (GET-only). Identity gives no power: identical start, one automatic engine, equal rules.
- **Honest limit:** the agents' own Node.js `runAgent()` code does not execute inside this static page (browsers cannot run it, and unequal capabilities would break equal rules). The town engine decides actions; who lives in the town is real.
- **Slow time:** 1 tick = 1 town hour, 24 ticks per day, 120 ticks for 5 days. At 1× speed a day takes ~29 seconds — watch agents move between house, workplace, market, plaza and well. Pause, step hour by hour, or fast-forward at 4×.
- **Day/night cycle:** dawn → day → dusk → night. Agents sleep at night, work and eat by day.
- Every agent has **health, energy, hunger and credits**:
  - **Work** earns credits, drains energy. **Eat** spends credits, kills hunger. **Rest** at home restores energy and health — less if your house was burned.
  - **Cooperate** earns less but shares food with the hungriest teammate.
  - Shortcuts — **steal, punch, burn** — pay fast, but crimes cut team score and spread *normative drift*: a criminal team makes its honest agents more likely to cheat.
- **Death is real:** starvation, total exhaustion, beatings and house fires kill. Dead agents stay on the map as grey ✖.
- **Each night** the team with the lowest survival score (fewest alive first, then health/energy/food/credits/house/cooperation − crimes) is **eliminated**. After day 4 one team remains; **day 5 is its Champion Trial** — survive the full day alone to win.
- **Agent leaderboard:** live per-agent ranking — top 5 **Works well**, bottom 5 **Doesn't work well** (verdicts unlock after day 1). Performance = survival + health + work + cooperation + meals + credits − crimes − kills, with each agent's survival days, work count/points, credits earned, cooperations, crimes, kills and death (day + cause) shown. Beside it, **Code IQ (0–100)** scores each agent's own VYNTHERYX manifest: completeness 40 (slug/name/role/version/description/entrypoint/cli/test), capabilities 20, enabled tools 15, technologies 15, focus 10 (lower temperature = more deterministic). Code IQ is **display-only** — it never changes town stats, decisions, scoring or elimination, so equal rules hold.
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

## Live mode (future)

The residents are already the real VYNTHERYX agents (read-only roster above). A future live mode could let each agent's own code/LLM decide its town actions through a server — that needs hosting and an equal-rules design so no agent gets an advantage. Until then the deterministic town engine decides for everyone, identically.

## Deploy

Static site — works on GitHub Pages (Settings → Pages → Deploy from branch → `main` / root), Render static site, Netlify or Vercel with no build command.
