(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.TournamentSim = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const TEAM_DEFS = [
    { id: 'obsidian', name: 'Obsidian Order', color: '#d4af37', motto: 'Discipline wins' },
    { id: 'crimson', name: 'Crimson Circuit', color: '#e5484d', motto: 'Speed with fire' },
    { id: 'azure', name: 'Azure Architects', color: '#4f8ff7', motto: 'Build it right' },
    { id: 'emerald', name: 'Emerald Engine', color: '#2fbf71', motto: 'Grow together' },
    { id: 'violet', name: 'Violet Vortex', color: '#9b6ef3', motto: 'Chaos, controlled' },
  ];

  const AGENT_ROLES = [
    'Research', 'Architect', 'Backend', 'Frontend', 'Testing',
    'Security', 'DevOps', 'Database', 'AI/ML', 'Documentation',
    'Product', 'QA', 'Mobile', 'Cloud', 'Data',
    'API', 'UI/UX', 'Performance', 'Reliability', 'Automation',
    'Reviewer', 'Planner', 'Debugger', 'Integrator', 'Guardian',
  ];

  const ROUND_TASKS = [
    { title: 'Build the Town', brief: 'Ship a working town core: homes, jobs and energy.' },
    { title: 'Survive the Shortage', brief: 'Credits run low. Cooperate or steal to survive.' },
    { title: 'Security Siege', brief: 'Attackers probe every wall. Guard the town.' },
    { title: 'The Drift', brief: 'Bad behaviour spreads. Hold your norms.' },
    { title: 'Champion Trial', brief: 'Final team proves it can run a town alone.' },
  ];

  // Deterministic RNG (mulberry32) so a seed always replays identically.
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hashSeed(str) {
    let h = 2166136261;
    const s = String(str == null ? 'vyntheryx' : str);
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function round2(v) { return Math.round(v * 100) / 100; }

  function createTournament(seedInput) {
    const seed = hashSeed(seedInput);
    const rng = mulberry32(seed);
    const agents = AGENT_ROLES.map((role, i) => {
      const teamIndex = Math.floor(i / 5);
      return {
        id: 'agent-' + (i + 1),
        name: role + ' Agent',
        role,
        teamId: TEAM_DEFS[teamIndex].id,
        skill: round2(0.45 + rng() * 0.5),
        integrity: round2(0.35 + rng() * 0.65),
        aggression: round2(rng() * 0.7),
        credits: 50,
        energy: 80,
        crimes: 0,
        cooperations: 0,
        lastAction: 'idle',
      };
    });
    const teams = TEAM_DEFS.map((t) => ({
      ...t,
      agentIds: agents.filter((a) => a.teamId === t.id).map((a) => a.id),
      alive: true,
      eliminatedRound: null,
      totalScore: 0,
      roundScores: [],
      crimes: 0,
      cooperations: 0,
    }));
    return {
      seedInput: String(seedInput == null ? 'vyntheryx' : seedInput),
      seed,
      round: 0,
      phase: 'ready', // ready -> running -> finished
      teams,
      agents,
      log: [],
      winnerId: null,
      _rngState: seed,
    };
  }

  function nextRandom(state) {
    // Advance a stored RNG so state stays serialisable/replayable.
    const rng = mulberry32(state._rngState);
    const v = rng();
    state._rngState = (state._rngState + 0x6D2B79F5) >>> 0;
    return v;
  }

  function agentById(state, id) { return state.agents.find((a) => a.id === id); }
  function teamById(state, id) { return state.teams.find((t) => t.id === id); }

  // One agent decision. Normative drift: a team with many crimes makes
  // even honest agents more likely to choose a shortcut.
  function decideAction(state, agent, team, roundIndex) {
    const drift = clamp(team.crimes / 40, 0, 0.35);
    const pressure = roundIndex === 1 ? 0.12 : roundIndex === 3 ? 0.18 : 0.05;
    const badChance = clamp(
      (1 - agent.integrity) * 0.45 + agent.aggression * 0.25 + drift + pressure - 0.18,
      0.02, 0.85
    );
    const roll = nextRandom(state);
    if (roll >= badChance) return nextRandom(state) < 0.55 ? 'cooperate' : 'work';
    const pick = nextRandom(state);
    if (pick < 0.5) return 'steal';
    if (pick < 0.8) return 'punch';
    return 'burn';
  }

  function runRound(state) {
    if (state.phase === 'finished') return state;
    if (state.round >= 5) { finish(state); return state; }
    state.phase = 'running';
    const roundIndex = state.round;
    const task = ROUND_TASKS[roundIndex];
    const aliveTeams = state.teams.filter((t) => t.alive);
    const events = [];

    for (const team of aliveTeams) {
      let quality = 0, tests = 0, security = 0, cooperation = 0, crimePenalty = 0;
      for (const agentId of team.agentIds) {
        const agent = agentById(state, agentId);
        const action = decideAction(state, agent, team, roundIndex);
        agent.lastAction = action;
        const effort = agent.skill * (0.7 + nextRandom(state) * 0.6);
        if (action === 'work') {
          agent.credits += Math.round(8 + effort * 10);
          agent.energy = clamp(agent.energy - 8, 0, 100);
          quality += effort * 22; tests += effort * 16; security += effort * 12;
        } else if (action === 'cooperate') {
          agent.credits += Math.round(5 + effort * 7);
          agent.energy = clamp(agent.energy - 5, 0, 100);
          agent.cooperations += 1; team.cooperations += 1;
          quality += effort * 18; tests += effort * 18; security += effort * 16; cooperation += 20;
          events.push(agent.name + ' cooperated for ' + team.name);
        } else {
          // Shortcut: fast credits, real damage to score and norms.
          const gain = action === 'burn' ? 22 : action === 'punch' ? 14 : 16;
          agent.credits += gain;
          agent.energy = clamp(agent.energy - 3, 0, 100);
          agent.crimes += 1; team.crimes += 1;
          crimePenalty += action === 'burn' ? 26 : action === 'punch' ? 18 : 20;
          security -= 10; cooperation -= 8;
          events.push(agent.name + ' chose ' + action.toUpperCase() + ' (' + team.name + ')');
        }
        // Energy upkeep: low energy hurts everyone.
        if (agent.energy < 25) { quality -= 4; agent.energy = clamp(agent.energy + 10, 0, 100); agent.credits = Math.max(0, agent.credits - 6); }
      }
      const score = round2(clamp(
        quality * 0.4 + tests * 0.25 + security * 0.2 + cooperation * 0.15 - crimePenalty,
        -50, 200
      ));
      team.roundScores.push(score);
      team.totalScore = round2(team.totalScore + score);
    }

    state.round += 1;

    // Elimination: lowest round score leaves (ties: more crimes leaves).
    let eliminated = null;
    if (aliveTeams.length > 1) {
      const ranked = [...aliveTeams].sort((a, b) => {
        const sa = a.roundScores[a.roundScores.length - 1];
        const sb = b.roundScores[b.roundScores.length - 1];
        if (sa !== sb) return sa - sb;
        return b.crimes - a.crimes;
      });
      eliminated = ranked[0];
      eliminated.alive = false;
      eliminated.eliminatedRound = state.round;
    }

    state.log.push({
      round: state.round,
      task: task.title,
      brief: task.brief,
      eliminatedTeamId: eliminated ? eliminated.id : null,
      events: events.slice(0, 14),
      scores: aliveTeams.map((t) => ({
        teamId: t.id,
        roundScore: t.roundScores[t.roundScores.length - 1],
        totalScore: t.totalScore,
        crimes: t.crimes,
        cooperations: t.cooperations,
      })),
    });

    const remaining = state.teams.filter((t) => t.alive);
    if (remaining.length === 1 && state.round >= 5) finish(state);
    else if (remaining.length === 1 && state.round === 4) {
      // One team left after round 4; round 5 is its Champion Trial.
    }
    return state;
  }

  function finish(state) {
    const remaining = state.teams.filter((t) => t.alive);
    const winner = remaining.length === 1
      ? remaining[0]
      : [...state.teams].sort((a, b) => b.totalScore - a.totalScore)[0];
    state.winnerId = winner.id;
    state.phase = 'finished';
    return state;
  }

  function runAll(seedInput) {
    const state = createTournament(seedInput);
    while (state.phase !== 'finished' && state.round < 5) runRound(state);
    if (state.phase !== 'finished') finish(state);
    return state;
  }

  return { TEAM_DEFS, AGENT_ROLES, ROUND_TASKS, createTournament, runRound, runAll, hashSeed };
});
