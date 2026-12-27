# VYNTHERYX Agent Tournament

25 AI agents. 5 teams. 5 rounds. One team eliminated every round. One winner.

A personal project by [Gowthamkumar09](https://github.com/Gowthamkumar09), inspired by AI town experiments (agents left alone in a virtual town) — this is an original simulation built for the VYNTHERYX universe.

## How it works

- **25 agents** (Research, Architect, Backend, Security, Testing, …) are split into **5 teams of 5**.
- **5 rounds**, each with a town task: Build the Town → Survive the Shortage → Security Siege → The Drift → Champion Trial.
- Every agent chooses each round: **work** or **cooperate** to earn credits honestly, or take a shortcut — **steal, punch, burn** — for fast credits.
- Team score = **quality + tests + security + cooperation − crime penalties**.
- **Normative drift:** a team with many crimes makes even its honest agents more likely to cheat.
- Lowest round score is **eliminated**. After round 4 one team remains; round 5 is its Champion Trial.

## Run it

No build, no dependencies, no API keys. Open `index.html` in a browser, or:

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

Type any **seed** — the same seed always replays the exact same tournament. Change the seed for a new story.

## Test

```bash
node test.mjs
```

## Files

| File | Purpose |
|---|---|
| `index.html` | Page structure |
| `styles.css` | Obsidian/gold premium UI, mobile-first |
| `sim.js` | Deterministic simulation engine (browser + Node) |
| `app.js` | UI rendering and controls |
| `test.mjs` | Engine tests |

## Live mode (future)

This version is a deterministic simulation — safe, offline and replayable. A future live mode can plug real LLM agents into the same scoring, drift and elimination rules. The arena rules get tested here first; real agents enter after.

## Deploy

Static site — works on GitHub Pages (Settings → Pages → Deploy from branch → `main` / root), Render static site, Netlify or Vercel with no build command.
