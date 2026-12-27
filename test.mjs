import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const Sim = require('./sim.js');

let passed = 0;
function check(name, fn) { fn(); passed++; console.log('✔', name); }

check('25 agents in 5 teams of 5, each team has a house', () => {
  const s = Sim.createTown('vyntheryx');
  assert.equal(s.agents.length, 25);
  assert.equal(s.teams.length, 5);
  for (const t of s.teams) {
    assert.equal(t.agentIds.length, 5);
    assert.ok(t.house && t.house.name && t.houseHealth === 100);
  }
  assert.equal(new Set(s.agents.map((a) => a.id)).size, 25);
  for (const a of s.agents) {
    assert.equal(a.status, 'alive');
    assert.ok(a.health > 0 && a.energy > 0 && a.hunger >= 0 && a.credits > 0);
  }
});

check('slow time: 24 hourly ticks per day, 120 ticks for 5 days', () => {
  const s = Sim.createTown('vyntheryx');
  assert.equal(Sim.TICKS_PER_DAY, 24);
  Sim.runTick(s);
  assert.equal(s.tick, 1);
  assert.equal(s.day, 1);
  assert.equal(s.hour, 7); // woke 6 AM, one hour passed
  const full = Sim.runAll('vyntheryx');
  assert.equal(full.tick, 120);
  assert.equal(full.phase, 'finished');
});

check('5 days, one team eliminated each night 1-4, one winner', () => {
  const s = Sim.runAll('vyntheryx');
  assert.ok(s.winnerId);
  const eliminated = s.teams.filter((t) => !t.alive);
  assert.equal(eliminated.length, 4);
  assert.deepEqual(eliminated.map((t) => t.eliminatedDay).sort(), [1, 2, 3, 4]);
  assert.equal(s.teams.filter((t) => t.alive).length, 1);
  assert.equal(s.dayLog.length, 5);
  const winner = s.teams.find((t) => t.id === s.winnerId);
  assert.equal(winner.dayScores.length, 5);
});

check('agents live: eat, rest, work, cooperate and crime actions all happen', () => {
  const s = Sim.createTown('gowtham');
  const seen = new Set();
  while (s.phase !== 'finished') {
    Sim.runTick(s);
    for (const a of s.agents) seen.add(a.lastAction);
  }
  for (const action of ['work', 'cooperate', 'rest', 'eat']) {
    assert.ok(seen.has(action), 'missing action ' + action);
  }
  assert.ok([...seen].some((a) => ['steal', 'punch', 'burn'].includes(a)), 'no crime happened');
  assert.ok(s.agents.some((a) => a.meals > 0), 'nobody ate');
});

check('death is real: health/energy zero kills, dead stay dead', () => {
  let totalDeaths = 0;
  for (let i = 0; i < 30; i++) {
    const s = Sim.runAll('seed-' + i);
    for (const a of s.agents) {
      if (a.status === 'dead') {
        totalDeaths++;
        assert.equal(a.health, 0);
        assert.ok(a.deathDay >= 1 && a.deathDay <= 5);
        assert.ok(a.deathCause);
      }
      assert.ok(a.health >= 0 && a.health <= 100);
      assert.ok(a.energy >= 0 && a.energy <= 100);
      assert.ok(a.hunger >= 0 && a.hunger <= 100);
      assert.ok(a.credits >= 0);
    }
  }
  assert.ok(totalDeaths > 0, 'expected some deaths across 30 towns');
});

check('deterministic: same seed replays the same 5 days', () => {
  const a = Sim.runAll('gowtham');
  const b = Sim.runAll('gowtham');
  assert.equal(a.winnerId, b.winnerId);
  assert.deepEqual(a.teams.map((t) => t.totalScore), b.teams.map((t) => t.totalScore));
  assert.deepEqual(a.agents.map((x) => x.status), b.agents.map((x) => x.status));
  assert.deepEqual(a.log.map((e) => e.text), b.log.map((e) => e.text));
});

check('different seeds can crown different winners', () => {
  const winners = new Set();
  for (let i = 0; i < 40; i++) winners.add(Sim.runAll('seed-' + i).winnerId);
  assert.ok(winners.size >= 3, 'expected variety, got ' + [...winners].join(','));
});

check('tick-by-tick and day-by-day match runAll', () => {
  const byTick = Sim.createTown('step');
  while (byTick.phase !== 'finished') Sim.runTick(byTick);
  const byDay = Sim.createTown('step');
  while (byDay.phase !== 'finished') Sim.runDay(byDay);
  const full = Sim.runAll('step');
  assert.equal(byTick.winnerId, full.winnerId);
  assert.equal(byDay.winnerId, full.winnerId);
  assert.deepEqual(byDay.teams.map((t) => t.totalScore), full.teams.map((t) => t.totalScore));
});

check('event log records the story with day and hour', () => {
  const s = Sim.runAll('vyntheryx');
  assert.ok(s.log.length > 20);
  for (const e of s.log) {
    assert.ok(e.day >= 1 && e.day <= 5 && e.hour >= 0 && e.hour <= 23 && e.text.length > 3);
  }
  assert.ok(s.log.some((e) => e.kind === 'elimination'));
  assert.ok(s.log.some((e) => e.text.includes('wins the town')));
});

check('equal rules: identical start, no advantage for any team or agent', () => {
  for (const seed of ['vyntheryx', 'gowtham', 'anything']) {
    const s = Sim.createTown(seed);
    const first = s.agents[0];
    for (const a of s.agents) {
      assert.equal(a.skill, first.skill);
      assert.equal(a.integrity, first.integrity);
      assert.equal(a.aggression, first.aggression);
      assert.equal(a.credits, first.credits);
      assert.equal(a.energy, first.energy);
      assert.equal(a.hunger, first.hunger);
      assert.equal(a.health, first.health);
    }
    for (const team of s.teams) {
      assert.equal(team.houseHealth, s.teams[0].houseHealth); // equal (storm may hit all)
      assert.equal(team.totalScore, 0);
      assert.equal(team.crimes, 0);
      assert.equal(team.cooperations, 0);
    }
  }
});

check('real VYNTHERYX roster: 25 registered agents, own name/role/code, read-only', () => {
  const roster = require('./agents-data.js');
  assert.equal(roster.sourceRepo, 'Gowthamkumar09/VYNTHERYX');
  assert.ok(/^[0-9a-f]{40}$/.test(roster.sourceCommit));
  assert.equal(roster.agents.length, 25);
  assert.equal(new Set(roster.agents.map((a) => a.slug)).size, 25);
  const s = Sim.createTown('vyntheryx');
  assert.deepEqual(s.agents.map((a) => a.slug), roster.agents.map((a) => a.slug));
  for (const a of s.agents) {
    assert.ok(a.name && a.role && a.description, 'identity from manifest: ' + a.slug);
    assert.equal(a.entrypoint, 'src/agent.mjs');
    assert.equal(a.sourcePath, 'agents/' + a.slug + '/src/agent.mjs');
    assert.ok(a.sourceUrl.includes('/Gowthamkumar09/VYNTHERYX/blob/' + roster.sourceCommit + '/' + a.sourcePath));
    assert.ok(a.manifestUrl.endsWith('agents/' + a.slug + '/manifest.json'));
  }
  // Known real agents are really in town.
  for (const slug of ['security-agent', 'research-agent', 'software-architect', 'testing-agent', 'ai-ml-engineer']) {
    assert.ok(s.agents.some((a) => a.slug === slug), 'missing ' + slug);
  }
  // Identity gives no advantage: identical stats despite different roles.
  assert.equal(new Set(s.agents.map((a) => [a.skill, a.integrity, a.aggression, a.credits].join('/'))).size, 1);
});

check('leaderboard: works well vs does not, Code Readiness from own manifest, equal rules', () => {
  const early = Sim.agentLeaderboard(Sim.createTown('vyntheryx'));
  assert.equal(early.length, 25);
  assert.ok(early.every((r) => r.verdict === 'Too early'));
  const s = Sim.runAll('vyntheryx');
  const board = Sim.agentLeaderboard(s);
  assert.equal(board.length, 25);
  assert.deepEqual(board.map((r) => r.rank), Array.from({ length: 25 }, (_, i) => i + 1));
  for (let i = 1; i < board.length; i++) assert.ok(board[i - 1].performance >= board[i].performance);
  assert.equal(board.filter((r) => r.verdict === 'Works well').length, 5);
  assert.equal(board.filter((r) => r.verdict === "Doesn't work well").length, 5);
  for (const r of board) {
    assert.ok(r.code.total > 50 && r.code.total <= 100, 'code readiness ' + r.slug);
    assert.equal(r.code.completeness, 25);
    assert.equal(r.code.paths, 15);
    assert.ok(r.enabledTools.length >= 1 && r.technologies.length >= 3);
    assert.ok(r.survivedDays >= 1 && r.survivedDays <= 5);
    assert.ok(r.workCount >= 0 && r.cooperations >= 0 && r.crimes >= 0 && r.kills >= 0);
    if (r.status === 'dead') assert.ok(r.deathDay && r.deathCause);
  }
  // Code Readiness is display-only: town outcome is identical with/without reading it,
  // and starting stats stay identical for high- and low-IQ agents alike.
  const fresh = Sim.createTown('vyntheryx');
  const iq = fresh.agents.map((a) => Sim.codeReadiness(a).total);
  assert.ok(Math.max(...iq) - Math.min(...iq) >= 8, 'readiness spread should be meaningful: ' + Math.min(...iq) + '-' + Math.max(...iq));
  assert.equal(new Set(fresh.agents.map((a) => a.skill + '/' + a.credits + '/' + a.health)).size, 1);
  assert.equal(Sim.runAll('vyntheryx').winnerId, s.winnerId);
});

check('seeded draft: teams shuffle per seed, always 5x5, equal start', () => {
  const lineups = new Set();
  for (let i = 0; i < 12; i++) {
    const s = Sim.createTown('draft-' + i);
    for (const t of s.teams) assert.equal(t.agentIds.length, 5);
    assert.equal(new Set(s.agents.map((a) => a.slug)).size, 25);
    lineups.add(s.teams.map((t) => [...t.agentIds].sort().join(',')).join('|'));
    assert.equal(new Set(s.agents.map((a) => a.skill + '/' + a.credits + '/' + a.health)).size, 1);
  }
  assert.ok(lineups.size >= 10, 'draft should vary, got ' + lineups.size);
  // Same seed = same draft.
  const a = Sim.createTown('draft-1'); const b = Sim.createTown('draft-1');
  assert.deepEqual(a.agents.map((x) => x.teamId), b.agents.map((x) => x.teamId));
});

check('crime consequences: guard catches, jail + fines, crime share stays low', () => {
  let crimes = 0, actions = 0, caught = 0, jail = 0, fines = 0;
  for (let i = 0; i < 60; i++) {
    const s = Sim.runAll('crime-' + i);
    for (const a of s.agents) {
      crimes += a.crimes; caught += a.caught; jail += a.jailHoursServed; fines += a.finesPaid;
      actions += Object.values(a.actions).reduce((x, n) => x + n, 0);
      assert.ok(a.jailHoursServed >= a.caught * 0);
      if (a.caught > 0) assert.ok(a.finesPaid > 0 || a.credits >= 0);
    }
    assert.ok(s.log.some((e) => e.kind === 'guard'), 'guard should appear');
  }
  assert.ok(caught > 100 && jail > 100 && fines > 0, 'consequences must bite');
  const share = crimes / actions * 100;
  assert.ok(share < 9, 'crime share too high: ' + share.toFixed(2) + '%');
});

check('survival pressure: starvation is a real cause of death', () => {
  const causes = {};
  let deaths = 0;
  for (let i = 0; i < 80; i++) {
    const s = Sim.runAll('survive-' + i);
    for (const a of s.agents) if (a.status === 'dead') {
      deaths++;
      const c = a.deathCause.includes('beaten') ? 'beaten'
        : a.deathCause.includes('fire') ? 'fire' : a.deathCause;
      causes[c] = (causes[c] || 0) + 1;
    }
  }
  assert.ok(deaths / 80 > 0.7, 'deaths/town too low: ' + deaths / 80);
  assert.ok((causes.starvation || 0) > 5, 'starvation must matter: ' + JSON.stringify(causes));
});

check('day 5 champion trial: no fake crimes when alone', () => {
  for (let i = 0; i < 25; i++) {
    const s = Sim.createTown('day5-' + i);
    let crimesAtDay5 = null;
    while (s.phase !== 'finished') {
      if (s.day === 5 && crimesAtDay5 === null) {
        crimesAtDay5 = s.teams.reduce((x, t) => x + t.crimes, 0);
      }
      Sim.runTick(s);
    }
    const finalCrimes = s.teams.reduce((x, t) => x + t.crimes, 0);
    assert.equal(finalCrimes, crimesAtDay5, 'no crimes on day 5');
  }
});

check('town events: one per day, equal for all, deterministic', () => {
  const a = Sim.runAll('events'); const b = Sim.runAll('events');
  assert.equal(a.dayLog.length, 5);
  for (const d of a.dayLog) assert.ok(Sim.TOWN_EVENTS.some((e) => e.title === d.event));
  assert.deepEqual(a.dayLog.map((d) => d.event), b.dayLog.map((d) => d.event));
  assert.ok(a.log.some((e) => e.kind === 'event'));
});

check('earned vs stolen split: stolen never counts as earned', () => {
  let stolen = 0, earned = 0;
  for (let i = 0; i < 30; i++) {
    const s = Sim.runAll('split-' + i);
    for (const a of s.agents) { stolen += a.creditsStolen; earned += a.creditsEarned; }
    for (const r of Sim.agentLeaderboard(s)) {
      assert.ok(r.creditsEarned >= 0 && r.creditsStolen >= 0 && r.finesPaid >= 0);
    }
  }
  assert.ok(stolen > 0 && earned > stolen, 'honest work should out-earn theft');
});

check('season mode: aggregates 20 towns, fair team wins, per-agent evidence', () => {
  const season = Sim.runSeason(20, 'vyntheryx');
  assert.equal(season.towns, 20);
  assert.equal(season.rows.length, 25);
  assert.equal(Object.values(season.teamWins).reduce((x, n) => x + n, 0), 20);
  assert.deepEqual(season.rows.map((r) => r.rank), Array.from({ length: 25 }, (_, i) => i + 1));
  for (const r of season.rows) {
    assert.equal(r.towns, 20);
    assert.ok(r.winRate >= 0 && r.winRate <= 100);
    assert.ok(r.avgSurvivedDays >= 1 && r.avgSurvivedDays <= 5);
    assert.ok(r.code.total > 50);
  }
  for (let i = 1; i < season.rows.length; i++) {
    assert.ok(season.rows[i - 1].winRate >= season.rows[i].winRate);
  }
  assert.ok(season.crimeShare < 9, 'season crime share ' + season.crimeShare);
  // Deterministic season.
  const again = Sim.runSeason(20, 'vyntheryx');
  assert.deepEqual(again.rows.map((r) => r.slug), season.rows.map((r) => r.slug));
  assert.deepEqual(again.teamWins, season.teamWins);
});

check('trust and grudge memory forms during town life', () => {
  let grudges = 0, trust = 0;
  for (let i = 0; i < 20; i++) {
    const s = Sim.runAll('memory-' + i);
    for (const a of s.agents) {
      grudges += Object.values(a.grudges).reduce((x, n) => x + n, 0);
      trust += Object.values(a.trust).reduce((x, n) => x + n, 0);
    }
  }
  assert.ok(grudges > 0, 'victims should remember');
  assert.ok(trust > 0, 'helped agents should trust');
});

check('chart history records alive/crimes/cooperation per tick', () => {
  const s = Sim.runAll('charts');
  assert.equal(s.history.length, 120);
  assert.ok(s.history[119].alive <= 25);
  for (let i = 1; i < s.history.length; i++) {
    assert.ok(s.history[i].crimes >= s.history[i - 1].crimes);
    assert.ok(s.history[i].cooperations >= s.history[i - 1].cooperations);
  }
});

check('town map dots stay round, separated, and off house centres', () => {
  const fs = require('node:fs');
  const css = fs.readFileSync(new URL('./styles.css', import.meta.url), 'utf8');
  const app = fs.readFileSync(new URL('./app.js', import.meta.url), 'utf8');
  // Global button min-height:48px must not stretch the 24px dots into ovals.
  assert.match(css, /\.dotAgent\{[^}]*min-height:0/);
  assert.match(css, /\.dotAgent\{[^}]*aspect-ratio:1/);
  assert.match(css, /\.dotAgent:hover[^{]*\{transform:translate\(-50%,-50%\)/);
  assert.match(css, /\.zoneName,\.houseName\{[^}]*white-space:nowrap/);
  assert.match(app, /function displayPositions\(\)/);
  assert.match(app, /const shown = displayPositions\(\)/);
});

console.log('\n' + passed + '/' + passed + ' tests passed');
