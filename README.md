# VYNTHERYX Agent Town — 5-Day Survival

25 AI agents. 5 teams. **5 days living together in one town.** Survive or die. One team wins.

A personal project by [Gowthamkumar09](https://github.com/Gowthamkumar09), inspired by AI town experiments (agents left alone in a virtual town) — this is an original simulation built for the VYNTHERYX universe.

**Live:** https://gowthamkumar09.github.io/vyntheryx-agent-tournament/

## How it works

**Equal rules, no advantage:** every agent starts with identical skill, integrity, aggression, credits, energy, hunger and health; every team starts with the same house health and zero score. No team trait bonus, no personal support — one engine decides for everyone, and the seed only drives hour-by-hour action rolls. The winner is decided only by actions and seed luck.

- **25 agents** (Research, Architect, Backend, Security, Testing, …) split into **5 teams of 5**, each with its own **house** on the town map.
- **Slow time:** 1 tick = 1 town hour, 24 ticks per day, 120 ticks for 5 days. At 1× speed a day takes ~29 seconds — watch agents move between house, workplace, market, plaza and well. Pause, step hour by hour, or fast-forward at 4×.
- **Day/night cycle:** dawn → day → dusk → night. Agents sleep at night, work and eat by day.
- Every agent has **health, energy, hunger and credits**:
  - **Work** earns credits, drains energy. **Eat** spends credits, kills hunger. **Rest** at home restores energy and health — less if your house was burned.
  - **Cooperate** earns less but shares food with the hungriest teammate.
  - Shortcuts — **steal, punch, burn** — pay fast, but crimes cut team score and spread *normative drift*: a criminal team makes its honest agents more likely to cheat.
- **Death is real:** starvation, total exhaustion, beatings and house fires kill. Dead agents stay on the map as grey ✖.
- **Each night** the team with the lowest survival score (fewest alive first, then health/energy/food/credits/house/cooperation − crimes) is **eliminated**. After day 4 one team remains; **day 5 is its Champion Trial** — survive the full day alone to win.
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
| `sim.js` | Deterministic 5-day town simulation engine (browser + Node) |
| `app.js` | UI rendering, clock, speed controls |
| `test.mjs` | Engine tests |

## Live mode (future)

This version is a deterministic simulation — safe, offline and replayable. A future live mode can plug real LLM agents into the same town, needs and elimination rules. The arena rules get tested here first; real agents enter after.

## Deploy

Static site — works on GitHub Pages (Settings → Pages → Deploy from branch → `main` / root), Render static site, Netlify or Vercel with no build command.
