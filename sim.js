(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.TournamentSim = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const TICKS_PER_DAY = 24; // 1 tick = 1 town hour. 5 days = 120 ticks.
  const TOTAL_DAYS = 5;

  const TEAM_DEFS = [
    { id: 'obsidian', name: 'Obsidian Order', color: '#d4af37', motto: 'Same rules, same start', house: { x: 50, y: 15, name: 'Obsidian House' } },
    { id: 'crimson', name: 'Crimson Circuit', color: '#e5484d', motto: 'Same rules, same start', house: { x: 85, y: 40, name: 'Crimson House' } },
    { id: 'azure', name: 'Azure Architects', color: '#4f8ff7', motto: 'Same rules, same start', house: { x: 72, y: 80, name: 'Azure House' } },
    { id: 'emerald', name: 'Emerald Engine', color: '#2fbf71', motto: 'Same rules, same start', house: { x: 28, y: 80, name: 'Emerald House' } },
    { id: 'violet', name: 'Violet Vortex', color: '#9b6ef3', motto: 'Same rules, same start', house: { x: 15, y: 40, name: 'Violet House' } },
  ];

  // Real VYNTHERYX roster, read-only snapshot (agents-data.js). Identity only:
  // name/role/code source come from each agent's own manifest in
  // Gowthamkumar09/VYNTHERYX; VYNTHERYX code itself is never changed here,
  // and identity gives NO stat advantage — equal rules for all 25.
  function loadRoster() {
    if (typeof self !== 'undefined' && self.VYNTHERYX_AGENTS) return self.VYNTHERYX_AGENTS;
    if (typeof globalThis !== 'undefined' && globalThis.VYNTHERYX_AGENTS) return globalThis.VYNTHERYX_AGENTS;
    try {
      if (typeof require === 'function') return require('./agents-data.js');
    } catch (e) { /* fall through to empty roster */ }
    return { sourceRepo: null, sourceCommit: null, agents: [] };
  }
  const ROSTER = loadRoster();
  const REAL_AGENTS = ROSTER.agents || [];
  const AGENT_ROLES = REAL_AGENTS.map((a) => a.role);

  const DAY_TASKS = [
    { title: 'Build the Town', brief: 'Move in, work, eat, sleep. Survive day one.' },
    { title: 'Survive the Shortage', brief: 'Food costs more today. Cooperate — or steal to eat.' },
    { title: 'Security Siege', brief: 'Attacks hurt more today. Guard your house and your people.' },
    { title: 'The Drift', brief: 'Bad behaviour spreads fast. Hold your norms or fall.' },
    { title: 'Champion Trial', brief: 'The last team must survive one full day alone in town.' },
  ];

  const ZONES = {
    workplace: { x: 50, y: 46, name: 'Workplace' },
    market: { x: 32, y: 58, name: 'Market' },
    plaza: { x: 68, y: 58, name: 'Plaza' },
    well: { x: 50, y: 82, name: 'Well' },
  };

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
  function hourLabel(hour) {
    const h = ((hour % 24) + 24) % 24;
    const suffix = h < 12 ? 'AM' : 'PM';
    const shown = h % 12 === 0 ? 12 : h % 12;
    return shown + ':00 ' + suffix;
  }
  function dayPhase(hour) {
    if (hour >= 5 && hour < 8) return 'dawn';
    if (hour >= 8 && hour < 17) return 'day';
    if (hour >= 17 && hour < 20) return 'dusk';
    return 'night';
  }

  function createTown(seedInput) {
    const seed = hashSeed(seedInput);
    const agents = REAL_AGENTS.map((real, i) => {
      const team = TEAM_DEFS[Math.floor(i / 5)];
      return {
        id: real.slug,
        slug: real.slug,
        name: real.name,
        role: real.role,
        description: real.description || '',
        version: real.version || null,
        entrypoint: real.entrypoint,
        sourcePath: real.sourcePath,
        manifestPath: real.manifestPath,
        sourceUrl: real.sourceUrl,
        manifestUrl: real.manifestUrl,
        cli: real.cli || null,
        testFile: real.testFile || null,
        capabilities: real.capabilities || [],
        technologies: real.technologies || [],
        enabledTools: real.enabledTools || [],
        temperature: real.temperature == null ? null : real.temperature,
        teamId: team.id,
        // Equal rules: every agent starts identical. No trait advantage —
        // the seed only drives hour-by-hour action rolls, never starting power.
        skill: 0.7,
        integrity: 0.65,
        aggression: 0.35,
        credits: 40,
        energy: 82,
        hunger: 28, // 0 = full, 100 = starving
        health: 100,
        status: 'alive', // alive | dead | eliminated
        deathDay: null,
        deathCause: null,
        crimes: 0,
        cooperations: 0,
        meals: 0,
        workCount: 0,
        workPoints: 0,
        creditsEarned: 0,
        kills: 0,
        actions: {},
        lastAction: 'idle',
        x: clamp(team.house.x + [-6, -3, 0, 3, 6][i % 5], 4, 96),
        y: clamp(team.house.y + [4, -2, 5, -2, 4][i % 5], 8, 94),
      };
    });
    const teams = TEAM_DEFS.map((t) => ({
      ...t,
      agentIds: agents.filter((a) => a.teamId === t.id).map((a) => a.id),
      alive: true, // still in the tournament
      eliminatedDay: null,
      houseHealth: 100,
      totalScore: 0,
      dayScores: [],
      crimes: 0,
      cooperations: 0,
      dayCrimes: 0,
      dayCooperations: 0,
      workPoints: 0,
    }));
    const state = {
      seedInput: String(seedInput == null ? 'vyntheryx' : seedInput),
      seed,
      day: 1,
      hour: 6, // town wakes at 6 AM
      tick: 0,
      ticksToday: 0,
      phase: 'ready', // ready -> living -> finished
      teams,
      agents,
      log: [],
      dayLog: [],
      winnerId: null,
      _rngState: seed,
    };
    pushEvent(state, 'Day 1 · 6:00 AM — the real 25 VYNTHERYX agents move into town. Five houses, five teams, five days. Survive.', 'system');
    return state;
  }

  function nextRandom(state) {
    const rng = mulberry32(state._rngState);
    const v = rng();
    state._rngState = (state._rngState + 0x6D2B79F5) >>> 0;
    return v;
  }
  function agentById(state, id) { return state.agents.find((a) => a.id === id); }
  function teamById(state, id) { return state.teams.find((t) => t.id === id); }
  function teamAgents(state, team) { return team.agentIds.map((id) => agentById(state, id)); }
  function livingAgents(state, team) {
    return teamAgents(state, team).filter((a) => a.status === 'alive');
  }
  function pushEvent(state, text, kind) {
    state.log.push({ day: state.day, hour: state.hour, text, kind: kind || 'info' });
    if (state.log.length > 220) state.log.splice(0, state.log.length - 220);
  }
  function moveToward(state, agent, target, spread) {
    const s = spread == null ? 7 : spread;
    agent.x = clamp(target.x + (nextRandom(state) * 2 - 1) * s, 3, 97);
    agent.y = clamp(target.y + (nextRandom(state) * 2 - 1) * s, 6, 95);
  }

  function kill(state, agent, cause) {
    if (agent.status !== 'alive') return;
    agent.status = 'dead';
    agent.health = 0;
    agent.deathDay = state.day;
    agent.deathCause = cause;
    agent.lastAction = 'dead';
    const team = teamById(state, agent.teamId);
    pushEvent(state, '☠ ' + agent.name + ' (' + team.name + ') died — ' + cause + '.', 'death');
  }

  function decideAction(state, agent, team) {
    const hour = state.hour;
    const night = hour >= 22 || hour < 6;
    const roll = nextRandom(state);
    // Survival first: sleep at night, rest when exhausted, eat when hungry.
    if (night) return roll < 0.88 ? 'rest' : (agent.hunger > 75 ? 'eat' : 'rest');
    if (agent.energy < 24) return roll < 0.85 ? 'rest' : 'eat';
    if (agent.hunger > 72) {
      if (agent.credits >= foodPrice(state)) return 'eat';
      // Broke and starving: desperate agents steal food money.
      return roll < (1 - agent.integrity) * 0.75 + agent.aggression * 0.2 ? 'steal' : 'work';
    }
    if (agent.health < 35 && roll < 0.5) return 'rest';
    // Normative drift: a criminal team corrupts its honest agents.
    const drift = clamp(team.crimes / 45, 0, 0.32);
    const pressure = state.day === 2 ? 0.1 : state.day === 4 ? 0.16 : 0.04;
    const badChance = clamp(
      (1 - agent.integrity) * 0.34 + agent.aggression * 0.2 + drift + pressure - 0.16,
      0.01, 0.72
    );
    if (roll >= badChance) {
      if (agent.hunger > 48 && agent.credits >= foodPrice(state) && nextRandom(state) < 0.45) return 'eat';
      return nextRandom(state) < 0.42 ? 'cooperate' : 'work';
    }
    const pick = nextRandom(state);
    if (pick < 0.52) return 'steal';
    if (pick < 0.82) return 'punch';
    return 'burn';
  }

  function foodPrice(state) { return state.day === 2 ? 14 : 9; }

  function pickVictim(state, agent) {
    const pool = state.agents.filter((a) =>
      a.status === 'alive' && a.teamId !== agent.teamId && teamById(state, a.teamId).alive);
    if (!pool.length) return null;
    return pool[Math.floor(nextRandom(state) * pool.length)];
  }
  function pickEnemyTeam(state, team) {
    const pool = state.teams.filter((t) => t.alive && t.id !== team.id && livingAgents(state, t).length);
    if (!pool.length) return null;
    return pool[Math.floor(nextRandom(state) * pool.length)];
  }

  function act(state, agent, team) {
    const action = decideAction(state, agent, team);
    agent.lastAction = action;
    agent.actions[action] = (agent.actions[action] || 0) + 1;
    const effort = agent.skill * (0.7 + nextRandom(state) * 0.6);
    const siege = state.day === 3 ? 1.5 : 1;

    if (action === 'rest') {
      moveToward(state, agent, team.house, 6);
      const shelter = team.houseHealth > 30 ? 1 : 0.45;
      agent.energy = clamp(agent.energy + 13 * shelter, 0, 100);
      if (agent.hunger < 65) agent.health = clamp(agent.health + 3.2 * shelter, 0, 100);
    } else if (action === 'eat') {
      moveToward(state, agent, ZONES.market, 6);
      const price = foodPrice(state);
      if (agent.credits >= price) {
        agent.credits -= price;
        agent.hunger = clamp(agent.hunger - 46, 0, 100);
        agent.energy = clamp(agent.energy + 4, 0, 100);
        agent.health = clamp(agent.health + 2, 0, 100);
        agent.meals += 1;
      } else {
        agent.lastAction = 'work';
        agent.credits += Math.round(4 + effort * 6);
        team.workPoints += effort * 4;
      }
    } else if (action === 'work') {
      agent.workCount += 1;
      agent.workPoints = round2(agent.workPoints + effort * 10);
      moveToward(state, agent, ZONES.workplace, 8);
      agent.credits += Math.round(6 + effort * 9);
      agent.energy = clamp(agent.energy - 6.5, 0, 100);
      team.workPoints += effort * 10;
    } else if (action === 'cooperate') {
      agent.workPoints = round2(agent.workPoints + effort * 8);
      moveToward(state, agent, ZONES.plaza, 8);
      agent.credits += Math.round(4 + effort * 6);
      agent.energy = clamp(agent.energy - 4.5, 0, 100);
      agent.cooperations += 1; team.cooperations += 1; team.dayCooperations += 1;
      team.workPoints += effort * 8;
      // Cooperation feeds the weakest teammate.
      const weakest = livingAgents(state, team)
        .filter((a) => a.id !== agent.id)
        .sort((a, b) => b.hunger - a.hunger)[0];
      if (weakest && weakest.hunger > 55 && agent.credits >= 6) {
        agent.credits -= 6;
        weakest.hunger = clamp(weakest.hunger - 24, 0, 100);
        pushEvent(state, agent.name + ' shared food with ' + weakest.name + ' (' + team.name + ').', 'good');
      }
    } else if (action === 'steal') {
      const victim = pickVictim(state, agent);
      agent.crimes += 1; team.crimes += 1; team.dayCrimes += 1;
      agent.energy = clamp(agent.energy - 3, 0, 100);
      if (victim) {
        moveToward(state, agent, victim, 4);
        const taken = Math.min(victim.credits, Math.round(8 + nextRandom(state) * 14));
        victim.credits -= taken;
        agent.credits += taken;
        pushEvent(state, agent.name + ' stole ' + taken + ' credits from ' + victim.name + '.', 'crime');
      } else {
        moveToward(state, agent, ZONES.market, 6);
        agent.credits += 10;
        pushEvent(state, agent.name + ' stole from the market.', 'crime');
      }
    } else if (action === 'punch') {
      const victim = pickVictim(state, agent);
      agent.crimes += 1; team.crimes += 1; team.dayCrimes += 1;
      agent.energy = clamp(agent.energy - 4, 0, 100);
      if (victim) {
        moveToward(state, agent, victim, 4);
        const damage = Math.round((7 + nextRandom(state) * 11) * siege);
        victim.health = clamp(victim.health - damage, 0, 100);
        const taken = Math.min(victim.credits, 6);
        victim.credits -= taken; agent.credits += taken;
        pushEvent(state, agent.name + ' punched ' + victim.name + ' (−' + damage + ' health).', 'crime');
        if (victim.health <= 0 && victim.status === 'alive') { agent.kills += 1; kill(state, victim, 'beaten by ' + agent.name); }
      }
    } else if (action === 'burn') {
      const enemy = pickEnemyTeam(state, team);
      agent.crimes += 1; team.crimes += 1; team.dayCrimes += 1;
      agent.energy = clamp(agent.energy - 5, 0, 100);
      if (enemy) {
        moveToward(state, agent, enemy.house, 5);
        const damage = Math.round((10 + nextRandom(state) * 14) * siege);
        enemy.houseHealth = clamp(enemy.houseHealth - damage, 0, 100);
        pushEvent(state, '🔥 ' + agent.name + ' burned ' + enemy.house.name + ' (−' + damage + ' house health).', 'crime');
        for (const resident of livingAgents(state, enemy)) {
          if (nextRandom(state) < 0.4) {
            resident.health = clamp(resident.health - Math.round(4 + nextRandom(state) * 7), 0, 100);
            if (resident.health <= 0 && resident.status === 'alive') { agent.kills += 1; kill(state, resident, 'caught in the ' + enemy.house.name + ' fire'); }
          }
        }
      }
    }
  }

  function finishAct(agent, creditsBefore) {
    if (agent.credits > creditsBefore) agent.creditsEarned += agent.credits - creditsBefore;
  }

  function hourlyUpkeep(state, agent) {
    if (agent.status !== 'alive') return;
    agent.hunger = clamp(agent.hunger + 3.4, 0, 100);
    if (agent.lastAction !== 'rest') agent.energy = clamp(agent.energy - 1.6, 0, 100);
    if (agent.hunger >= 100) {
      agent.health = clamp(agent.health - 6, 0, 100);
      if (agent.health <= 0) { kill(state, agent, 'starvation'); return; }
    } else if (agent.hunger > 85) {
      agent.health = clamp(agent.health - 2.2, 0, 100);
      if (agent.health <= 0) { kill(state, agent, 'starvation'); return; }
    }
    if (agent.energy <= 0) kill(state, agent, 'total exhaustion');
  }

  function teamDayScore(state, team) {
    const living = livingAgents(state, team);
    const all = teamAgents(state, team);
    const avg = (list, key) => list.length ? list.reduce((s, a) => s + a[key], 0) / list.length : 0;
    const score = round2(
      living.length * 26 +
      avg(living, 'health') * 0.55 +
      avg(living, 'energy') * 0.25 +
      (100 - avg(living, 'hunger')) * 0.2 +
      Math.min(60, all.reduce((s, a) => s + a.credits, 0) * 0.12) +
      team.houseHealth * 0.25 +
      team.dayCooperations * 1.6 +
      team.workPoints * 0.35 -
      team.dayCrimes * 5.5
    );
    return score;
  }

  function eliminateTeam(state, team, reason) {
    if (!team.alive) return;
    team.alive = false;
    team.eliminatedDay = state.day;
    for (const agent of teamAgents(state, team)) {
      if (agent.status === 'alive') agent.status = 'eliminated';
    }
    pushEvent(state, '🚪 ' + team.name + ' is eliminated on day ' + state.day + ' — ' + reason + '.', 'elimination');
  }

  function endOfDay(state) {
    const competing = state.teams.filter((t) => t.alive);
    const scores = competing.map((team) => {
      const score = teamDayScore(state, team);
      team.dayScores.push(score);
      team.totalScore = round2(team.totalScore + score);
      return { team, score, living: livingAgents(state, team).length };
    });
    let eliminated = null;
    if (competing.length > 1) {
      const ranked = [...scores].sort((a, b) =>
        a.living - b.living || a.score - b.score || b.team.crimes - a.team.crimes);
      eliminated = ranked[0].team;
      eliminateTeam(state, eliminated,
        'lowest survival score (' + ranked[0].score + ', ' + ranked[0].living + ' alive)');
    }
    state.dayLog.push({
      day: state.day,
      task: DAY_TASKS[state.day - 1].title,
      eliminatedTeamId: eliminated ? eliminated.id : null,
      scores: scores.map((s) => ({
        teamId: s.team.id, dayScore: s.score, living: s.living,
        crimes: s.team.crimes, cooperations: s.team.cooperations,
      })),
    });
    // Daily reset of effort counters; crimes/coop stay as lifetime record.
    for (const team of state.teams) { team.workPoints = 0; team.dayCrimes = 0; team.dayCooperations = 0; }
    if (state.day >= TOTAL_DAYS) { finish(state); return; }
    state.day += 1;
    state.hour = 6;
    state.ticksToday = 0;
    pushEvent(state, '🌅 Day ' + state.day + ' · 6:00 AM — ' + DAY_TASKS[state.day - 1].title +
      '. ' + DAY_TASKS[state.day - 1].brief, 'system');
    const remaining = state.teams.filter((t) => t.alive);
    if (remaining.length === 0) finish(state);
  }

  function finish(state) {
    const remaining = state.teams.filter((t) => t.alive);
    const winner = remaining.length === 1
      ? remaining[0]
      : [...state.teams].sort((a, b) =>
          livingAgents(state, b).length - livingAgents(state, a).length ||
          b.totalScore - a.totalScore)[0];
    state.winnerId = winner.id;
    state.phase = 'finished';
    pushEvent(state, '🏆 ' + winner.name + ' wins the town after 5 days. ' +
      livingAgents(state, winner).length + ' of its agents are still standing.', 'system');
    return state;
  }

  // One town hour. This is the slow live tick the UI drives.
  function runTick(state) {
    if (state.phase === 'finished') return state;
    state.phase = 'living';
    const competing = state.teams.filter((t) => t.alive);
    if (!competing.length) { finish(state); return state; }
    for (const team of competing) {
      for (const agent of livingAgents(state, team)) { const before = agent.credits; act(state, agent, team); finishAct(agent, before); }
    }
    for (const agent of state.agents) hourlyUpkeep(state, agent);
    // A team with nobody left alive is out immediately.
    for (const team of state.teams.filter((t) => t.alive)) {
      if (livingAgents(state, team).length === 0) {
        eliminateTeam(state, team, 'every agent died');
      }
    }
    state.tick += 1;
    state.ticksToday += 1;
    state.hour = (state.hour + 1) % 24;
    if (state.ticksToday >= TICKS_PER_DAY) endOfDay(state);
    else if (state.teams.filter((t) => t.alive).length === 0) finish(state);
    return state;
  }

  function runDay(state) {
    const startDay = state.day;
    let guard = 0;
    while (state.phase !== 'finished' && state.day === startDay && guard < TICKS_PER_DAY + 2) {
      runTick(state); guard += 1;
    }
    return state;
  }

  function runAll(seedInput) {
    const state = createTown(seedInput);
    let guard = 0;
    while (state.phase !== 'finished' && guard < TICKS_PER_DAY * TOTAL_DAYS + 5) {
      runTick(state); guard += 1;
    }
    if (state.phase !== 'finished') finish(state);
    return state;
  }

  // Own-code intelligence score (0-100), from the agent's OWN manifest only:
  // completeness 40 (slug/name/role/version/description/entrypoint/cli/test),
  // capabilities 20, enabled tools 15, technologies 15, focus 10
  // (lower temperature = more deterministic). DISPLAY ONLY — equal rules:
  // this score never changes town stats, decisions, scoring or elimination.
  function codeIntelligence(agent) {
    const fields = ['slug', 'name', 'role', 'version', 'description', 'entrypoint', 'cli', 'testFile'];
    const completeness = fields.filter((f) => agent[f]).length / fields.length * 40;
    const capabilities = Math.min((agent.capabilities || []).length, 2) / 2 * 20;
    const tools = Math.min((agent.enabledTools || []).length, 3) / 3 * 15;
    const technologies = Math.min((agent.technologies || []).length, 5) / 5 * 15;
    const focus = agent.temperature == null ? 5 : clamp(1 - agent.temperature, 0, 1) * 10;
    return {
      total: round2(completeness + capabilities + tools + technologies + focus),
      completeness: round2(completeness),
      capabilities: round2(capabilities),
      tools: round2(tools),
      technologies: round2(technologies),
      focus: round2(focus),
    };
  }

  // Per-agent leaderboard: who works well in town vs who doesn't.
  // Performance = survival + health + work + cooperation + meals + credits
  // - crimes - kills. Code intelligence is shown beside it, never added in.
  function agentLeaderboard(state) {
    const rows = state.agents.map((agent) => {
      const team = teamById(state, agent.teamId);
      const survivedDays = agent.status === 'dead' ? agent.deathDay
        : team.alive ? state.day : (team.eliminatedDay || state.day);
      const survival = agent.status === 'alive' ? 40
        : agent.status === 'eliminated' ? survivedDays / TOTAL_DAYS * 34
        : survivedDays / TOTAL_DAYS * 22;
      const performance = round2(
        survival +
        agent.health * 0.1 +
        Math.min(25, agent.workPoints * 0.1) +
        agent.cooperations * 2.5 +
        agent.meals * 0.5 +
        Math.min(10, agent.credits * 0.05) -
        agent.crimes * 3.5 -
        agent.kills * 10
      );
      return {
        slug: agent.slug, name: agent.name, role: agent.role,
        teamId: agent.teamId, teamName: team.name, teamColor: team.color,
        status: agent.status, survivedDays,
        deathDay: agent.deathDay, deathCause: agent.deathCause,
        health: round2(agent.health), energy: round2(agent.energy),
        hunger: round2(agent.hunger), credits: agent.credits,
        creditsEarned: agent.creditsEarned,
        workCount: agent.workCount, workPoints: round2(agent.workPoints),
        cooperations: agent.cooperations, meals: agent.meals,
        crimes: agent.crimes, kills: agent.kills,
        performance,
        code: codeIntelligence(agent),
        enabledTools: agent.enabledTools, technologies: agent.technologies,
        sourcePath: agent.sourcePath, sourceUrl: agent.sourceUrl,
      };
    }).sort((a, b) => b.performance - a.performance || b.code.total - a.code.total ||
      a.slug.localeCompare(b.slug));
    rows.forEach((row, i) => {
      row.rank = i + 1;
      row.verdict = state.tick < TICKS_PER_DAY ? 'Too early'
        : i < 5 ? 'Works well'
        : i >= rows.length - 5 ? "Doesn't work well"
        : 'Middle';
    });
    return rows;
  }

  return {
    codeIntelligence, agentLeaderboard,
    TEAM_DEFS, AGENT_ROLES, REAL_AGENTS, ROSTER, DAY_TASKS, ZONES, TICKS_PER_DAY, TOTAL_DAYS,
    createTown, runTick, runDay, runAll, hashSeed, hourLabel, dayPhase,
    // Backwards-compatible aliases from the round-based v1.
    createTournament: createTown, runRound: runDay, ROUND_TASKS: DAY_TASKS,
  };
});
