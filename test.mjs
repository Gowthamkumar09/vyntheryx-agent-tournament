import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const Sim = require('./sim.js');

let passed = 0;
function check(name, fn) { fn(); passed++; console.log('✔', name); }

check('25 agents in 5 teams of 5', () => {
  const s = Sim.createTournament('vyntheryx');
  assert.equal(s.agents.length, 25);
  assert.equal(s.teams.length, 5);
  for (const t of s.teams) assert.equal(t.agentIds.length, 5);
  assert.equal(new Set(s.agents.map((a) => a.id)).size, 25);
});

check('5 rounds, one elimination per round, one winner', () => {
  const s = Sim.runAll('vyntheryx');
  assert.equal(s.round, 5);
  assert.equal(s.phase, 'finished');
  assert.ok(s.winnerId);
  const eliminated = s.teams.filter((t) => !t.alive);
  assert.equal(eliminated.length, 4);
  assert.deepEqual(eliminated.map((t) => t.eliminatedRound).sort(), [1, 2, 3, 4]);
  assert.equal(s.teams.filter((t) => t.alive).length, 1);
  assert.equal(s.log.length, 5);
});

check('deterministic: same seed replays identically', () => {
  const a = Sim.runAll('gowtham');
  const b = Sim.runAll('gowtham');
  assert.equal(a.winnerId, b.winnerId);
  assert.deepEqual(a.teams.map((t) => t.totalScore), b.teams.map((t) => t.totalScore));
  assert.deepEqual(a.agents.map((x) => x.crimes), b.agents.map((x) => x.crimes));
});

check('different seeds can crown different winners', () => {
  const winners = new Set();
  for (let i = 0; i < 40; i++) winners.add(Sim.runAll('seed-' + i).winnerId);
  assert.ok(winners.size >= 3, 'expected variety, got ' + [...winners].join(','));
});

check('actions, credits and crimes are tracked', () => {
  const s = Sim.runAll('vyntheryx');
  for (const a of s.agents) {
    assert.ok(['work', 'cooperate', 'steal', 'punch', 'burn'].includes(a.lastAction));
    assert.ok(a.credits >= 0 && a.energy >= 0 && a.energy <= 100);
  }
  const totalCrimes = s.teams.reduce((n, t) => n + t.crimes, 0);
  const agentCrimes = s.agents.reduce((n, a) => n + a.crimes, 0);
  assert.equal(totalCrimes, agentCrimes);
});

check('step-by-step rounds match runAll', () => {
  const s = Sim.createTournament('step');
  while (s.phase !== 'finished' && s.round < 5) Sim.runRound(s);
  const full = Sim.runAll('step');
  assert.equal(s.winnerId, full.winnerId);
  assert.deepEqual(s.teams.map((t) => t.totalScore), full.teams.map((t) => t.totalScore));
});

console.log('\n' + passed + '/6 tests passed');
