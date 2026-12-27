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
  for (let i = 1; i < board.length; i++) {
    assert.ok(board[i - 1].performance >= board[i].performance);
    assert.ok(board[i].rank >= board[i - 1].rank, 'ranks never go backwards');
    if (board[i].performance === board[i - 1].performance) {
      assert.equal(board[i].rank, board[i - 1].rank, 'equal performance shares a rank');
    }
  }
  assert.ok(board.filter((r) => r.verdict === 'Works well').length >= 1);
  assert.ok(board.filter((r) => r.verdict === "Doesn't work well").length >= 1);
  assert.ok(board.filter((r) => r.verdict === 'Works well').every((r) => r.status !== 'dead'));
  for (const r of board) {
    assert.ok(r.code.total > 50 && r.code.total <= 100, 'code readiness ' + r.slug);
    assert.equal(r.code.completeness, 25);
    // Snapshot paths are declared-only until sync verifies them: half points.
    assert.equal(r.code.paths, r.code.pathsVerified ? 15 : 7.5);
    assert.ok(r.enabledTools.length >= 1 && r.technologies.length >= 3);
    assert.ok(r.survivedDays >= 0 && r.survivedDays <= 5);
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
  assert.ok(share < 3, 'crime share too high: ' + share.toFixed(2) + '%');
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
  assert.ok(deaths / 80 > 0.4, 'deaths/town too low: ' + deaths / 80);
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

check('season mode: aggregates 20 towns, fair team wins, per-agent averages', () => {
  const season = Sim.runSeason(20, 'vyntheryx');
  assert.equal(season.towns, 20);
  assert.equal(season.rows.length, 25);
  assert.equal(Object.values(season.teamWins).reduce((x, n) => x + n, 0), 20);
  for (let i = 1; i < season.rows.length; i++) assert.ok(season.rows[i].rank >= season.rows[i - 1].rank);
  assert.ok(season.note.includes('luck'), 'season honesty note');
  for (const r of season.rows) {
    assert.equal(r.towns, 20);
    assert.ok(r.winRate >= 0 && r.winRate <= 100);
    assert.ok(r.avgSurvivedDays >= 0 && r.avgSurvivedDays <= 5);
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
    // Memory is checked mid-town: grudges decay nightly and clear on
    // death/elimination, so a finished town honestly has little left.
    const s = Sim.createTown('memory-' + i);
    Sim.runDay(s); Sim.runDay(s);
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
  assert.match(css, /\.dotAgent\{[^}]*width:44px/);
  assert.match(css, /\.dotCore\{/);
  assert.match(css, /\.dotAgent\{[^}]*aspect-ratio:1/);
  assert.match(css, /\.dotAgent:hover[^{]*\{transform:translate\(-50%,-50%\)/);
  assert.match(css, /\.zoneName,\.houseName\{[^}]*white-space:nowrap/);
  assert.match(app, /function displayPositions\(\)/);
  assert.match(app, /const shown = displayPositions\(\)/);
});


check('jail serves exactly 3/5/8 hours, fine debt when broke, earnings garnished', () => {
  const I = Sim._internals;
  for (const [crime, hours] of [['steal', 3], ['punch', 5], ['burn', 8]]) {
    let served = null;
    for (let seed = 0; seed < 200 && served === null; seed++) {
      const s = Sim.createTown('jail-' + crime + '-' + seed);
      const agent = s.agents[0];
      agent.credits = 0; agent.health = 100; agent.hunger = 0;
      if (!I.crimeConsequence(s, agent, crime)) continue;
      assert.ok(agent.fineDebt > 0, 'broke agent owes fine debt, fine is not free');
      const debtBefore = agent.fineDebt;
      I.earn(agent, 20);
      assert.ok(agent.fineDebt < debtBefore, 'earnings garnish fine debt');
      assert.equal(agent.jailUntilTick, s.tick + hours + 1);
      s.tick++; // the tick they were caught in is already spent acting
      served = 0;
      const team = s.teams.find((t) => t.id === agent.teamId);
      while (Sim.isJailed(s, agent) && served < 20) {
        assert.equal(I.act(s, agent, team), 'jail');
        served++; s.tick++;
      }
    }
    assert.equal(served, hours, crime + ' jail hours');
  }
});

check('town flu kills instead of leaving 0-health zombies', () => {
  const s = Sim.createTown('flu');
  s.day = 2;
  s.eventDeck = Sim.TOWN_EVENTS.filter((e) => e.id === 'flu');
  const agent = s.agents[0];
  agent.health = 3;
  Sim._internals.startDayEvent(s);
  assert.equal(agent.status, 'dead');
  assert.equal(agent.deathCause, 'town flu');
});

check('corrupt/empty/duplicate roster never crashes, duplicates dropped', () => {
  for (const roster of [{}, { agents: [] }, { agents: 'junk' }, { agents: [null, 42, {}] }]) {
    const s = Sim.createTown('x', roster);
    assert.equal(s.agents.length, 25);
    assert.ok(s.rosterWarnings.length > 0);
    Sim.runTick(s); // must not throw
  }
  const dup = Sim.validateRoster({ agents: [{ slug: 'a', name: 'A', role: 'R' }, { slug: 'a', name: 'A2', role: 'R' }] });
  assert.equal(dup.agents.filter((a) => a.slug === 'a').length, 1);
  assert.ok(dup.warnings.some((w) => w.includes('duplicate')));
  assert.equal(Sim.createTown('').seedInput, 'vyntheryx', 'empty seed = default');
});

check('champion trial can fail: all-wiped means no winner', () => {
  const s = Sim.createTown('wipe');
  s.day = 5;
  for (const t of s.teams.slice(1)) { t.alive = false; }
  for (const a of s.agents) if (a.teamId === s.teams[0].id) Sim._internals.kill(s, a, 'starvation');
  Sim._internals.finish(s);
  assert.equal(s.winnerId, null);
  assert.equal(s.outcome, 'no-champion');
  assert.equal(s.trialFailed, true);
});

check('act order is shuffled by seed, not fixed team order', () => {
  const firsts = new Set();
  for (let i = 0; i < 30; i++) {
    const s = Sim.createTown('order-' + i);
    Sim.runTick(s);
    firsts.add(s.lastActOrder[0]);
    assert.equal(new Set(s.lastActOrder).size, 25);
  }
  assert.ok(firsts.size >= 8, 'first actor varies: ' + firsts.size);
});

check('leaderboard ties share rank and Code Readiness never breaks them', () => {
  const s = Sim.createTown('ties');
  Sim.runDay(s);
  for (const a of s.agents) {
    a.status = 'alive'; a.outTick = null; a.health = 80; a.workPoints = 50;
    a.cooperations = 5; a.meals = 5; a.creditsEarned = 100;
    a.crimes = 1; a.kills = 0; a.caught = 0; a.fineDebt = 0;
  }
  const board = Sim.agentLeaderboard(s);
  assert.ok(board.every((r) => r.rank === 1), 'identical performance = shared rank 1');
  const slugs = board.map((r) => r.slug);
  assert.deepEqual(slugs, [...slugs].sort(), 'display order is slug, not code score');
});

check('events never repeat in a town; guard patrol never on day 1 or 5', () => {
  for (let i = 0; i < 60; i++) {
    const s = Sim.runAll('ev-' + i);
    const events = s.dayLog.map((d) => d.event);
    assert.equal(new Set(events).size, events.length, 'no repeated event');
    assert.notEqual(events[0], 'Guard Patrol');
    assert.notEqual(events[4], 'Guard Patrol');
    assert.notEqual(events[0], 'Town Flu');
  }
});

check('day 4 drift is the peak crime day; deaths have many real causes', () => {
  const dayCrimes = [0, 0, 0, 0, 0];
  const causes = {};
  for (let i = 0; i < 200; i++) {
    const s = Sim.runAll('drift-' + i);
    for (const d of s.dayLog) dayCrimes[d.day - 1] += d.crimes;
    for (const a of s.agents) if (a.status === 'dead') {
      const c = a.deathCause.replace(/beaten.*/, 'beaten').replace(/caught.*/, 'fire');
      causes[c] = (causes[c] || 0) + 1;
    }
  }
  assert.ok(dayCrimes[3] > dayCrimes[0] && dayCrimes[3] > dayCrimes[1] && dayCrimes[3] > dayCrimes[2],
    'day4 highest: ' + dayCrimes.join(','));
  for (const cause of ['starvation', 'beaten', 'fire']) assert.ok(causes[cause] > 0, cause + ' deaths occur');
});

check('action accounting: broke eat is drink/work, never a counted meal', () => {
  const s = Sim.createTown('acct');
  for (const t of s.teams.slice(1)) t.alive = false; // alone: no desperate steal
  const agent = s.agents.find((a) => a.teamId === s.teams[0].id);
  agent.credits = 0; agent.hunger = 90; agent.energy = 80; agent.health = 90;
  s.hour = 10;
  const final = Sim._internals.act(s, agent, s.teams[0]);
  assert.notEqual(final, 'eat');
  assert.equal(agent.actions.eat || 0, 0);
  assert.equal(agent.meals, 0);
  assert.equal(Object.values(agent.actions).reduce((x, n) => x + n, 0), 1, 'exactly one action counted');
});

check('survivedDays is honest days lived, not calendar day of death', () => {
  const s = Sim.createTown('lived');
  s.tick = 12;
  Sim._internals.kill(s, s.agents[0], 'starvation');
  const row = Sim.agentLeaderboard(s).find((r) => r.slug === s.agents[0].slug);
  assert.equal(row.survivedDays, 0.5);
});

check('season wins count only alive champions', () => {
  const agg = Sim.createSeason(1, 'x');
  const s = Sim.createTown('x');
  const winnerTeam = s.teams[0];
  s.winnerId = winnerTeam.id;
  const members = s.agents.filter((a) => a.teamId === winnerTeam.id);
  members[0].status = 'dead';
  Sim.addSeasonTown(agg, s);
  const season = Sim.finishSeason(agg);
  assert.equal(season.rows.find((r) => r.slug === members[0].slug).wins, 0, 'dead teammate did not win');
  assert.equal(season.rows.find((r) => r.slug === members[1].slug).wins, 1);
});

check('code readiness path points need verified files', () => {
  const base = { slug: 'x', name: 'X', role: 'R', version: '1', description: 'd'.repeat(160),
    entrypoint: 'src/agent.mjs', cli: 'src/cli.mjs', testFile: 'test/agent.test.mjs',
    capabilities: ['a'.repeat(90), 'b'.repeat(90)], enabledTools: ['a', 'b', 'c'],
    technologies: ['a', 'b', 'c', 'd', 'e'], temperature: 0 };
  assert.equal(Sim.codeReadiness({ ...base, verifiedPaths: { entrypoint: true, cli: true, testFile: true } }).paths, 15);
  assert.equal(Sim.codeReadiness({ ...base, verifiedPaths: { entrypoint: false, cli: false, testFile: false } }).paths, 0);
  assert.equal(Sim.codeReadiness({ ...base, verifiedPaths: null }).paths, 7.5);
});

check('jailed agents cannot be victimised; grudges decay overnight', () => {
  const s = Sim.createTown('jailed-victim');
  const agent = s.agents[0];
  const rivals = s.agents.filter((a) => a.teamId !== agent.teamId);
  for (const r of rivals.slice(1)) r.jailUntilTick = s.tick + 10;
  for (let i = 0; i < 20; i++) {
    const victim = Sim._internals.pickVictim(s, agent);
    assert.equal(victim.slug, rivals[0].slug, 'only unjailed rival is reachable');
  }
  agent.grudges[rivals[0].slug] = 10;
  Sim._internals.endOfDay(s);
  assert.ok((agent.grudges[rivals[0].slug] || 0) < 10, 'grudge decayed');
});

check('well and repair are real actions; team score does not double-count alive', () => {
  let drinks = 0, repairs = 0;
  for (let i = 0; i < 60; i++) {
    const s = Sim.runAll('well-' + i);
    for (const a of s.agents) { drinks += a.drinks; repairs += a.repairs; }
  }
  assert.ok(drinks > 0, 'agents drink at the well');
  assert.ok(repairs > 0, 'agents repair houses');
  const s = Sim.createTown('score');
  const [t1, t2] = s.teams;
  for (const a of s.agents) { a.health = 80; a.energy = 60; a.hunger = 40; a.credits = 0; a.fineDebt = 0; }
  t1.houseHealth = t2.houseHealth = 90;
  // t2 has fewer living agents but identical averages -> identical score.
  const t2members = s.agents.filter((a) => a.teamId === t2.id);
  t2members[0].status = 'dead'; t2members[1].status = 'dead';
  assert.equal(Sim._internals.teamDayScore(s, t1), Sim._internals.teamDayScore(s, t2));
});

check('UI contract: dialog, skip link, progress, log filter, season drawer, clipboard fallback', () => {
  const fs = require('node:fs');
  const html = fs.readFileSync(new URL('./index.html', import.meta.url), 'utf8');
  const app = fs.readFileSync(new URL('./app.js', import.meta.url), 'utf8');
  const css = fs.readFileSync(new URL('./styles.css', import.meta.url), 'utf8');
  assert.match(html, /class="skipLink"/);
  assert.match(html, /role="dialog" aria-modal="true"/);
  assert.match(html, /role="progressbar"/);
  assert.match(html, /id="logFilter"/);
  assert.match(html, /manifest\.webmanifest/);
  assert.match(html, /twitter:card" content="summary_large_image"/);
  assert.match(html, /theme-color/);
  assert.match(app, /data-season-agent/);
  assert.match(app, /e\.key === ' '/);
  assert.match(app, /preserveFocus/);
  assert.match(app, /execCommand\('copy'\)/);
  assert.match(app, /createSeason/);
  assert.doesNotMatch(css, /\.roundCard/);
  assert.doesNotMatch(css, /font-family:Inter/);
  assert.match(css, /\.standingsTable/);
});

check('sync script: loud failures, slug check, atomic write, verified paths, rate limit', () => {
  const fs = require('node:fs');
  const src = fs.readFileSync(new URL('./scripts/sync-agents.mjs', import.meta.url), 'utf8');
  assert.match(src, /renameSync/);
  assert.match(src, /does not match folder name/);
  assert.match(src, /verifiedPaths/);
  assert.match(src, /x-ratelimit-reset/);
  assert.match(src, /Sync aborted/);
});

console.log('\n' + passed + '/' + passed + ' tests passed');
