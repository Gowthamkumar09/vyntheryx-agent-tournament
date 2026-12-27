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
    { title: 'Champion Trial', brief: 'The last team must survive one full day alone in town. No rivals, no crimes — pure survival.' },
  ];

  // Town events: one per day, chosen by the seed, hitting EVERYONE equally.
  const TOWN_EVENTS = [
    { id: 'quiet', icon: '🌤️', title: 'Quiet Day', brief: 'Nothing unusual. The town runs on its own rules.' },
    { id: 'storm', icon: '⛈️', title: 'Storm', brief: 'Wind damages every house equally and rest heals less.' },
    { id: 'market-crash', icon: '📉', title: 'Market Crash', brief: 'Food costs more and work pays less — for everyone.' },
    { id: 'festival', icon: '🎪', title: 'Festival', brief: 'Cooperation pays extra and hunger grows slower today.' },
    { id: 'heatwave', icon: '🥵', title: 'Heatwave', brief: 'Hunger and exhaustion drain everyone faster.' },
    { id: 'guard-patrol', icon: '🛡️', title: 'Guard Patrol', brief: 'Guards watch the streets: crimes are far more likely to be caught.' },
    { id: 'supply-drop', icon: '📦', title: 'Supply Drop', brief: 'Every living agent receives the same 8 credits.' },
    { id: 'flu', icon: '🤒', title: 'Town Flu', brief: 'Every living agent loses the same health. Rest matters.' },
  ];

  const ZONES = {
    workplace: { x: 50, y: 46, name: 'Workplace' },
    market: { x: 32, y: 58, name: 'Market' },
    plaza: { x: 68, y: 58, name: 'Plaza' },
    well: { x: 50, y: 82, name: 'Well' },
    jail: { x: 50, y: 66, name: 'Town Jail' },
  };

  // Crime consequences — same detection, jail and fine rules for everyone.
  const CRIME_RULES = {
    steal: { detect: 0.38, jailHours: 3, fine: 12 },
    punch: { detect: 0.52, jailHours: 5, fine: 18 },
    burn: { detect: 0.62, jailHours: 8, fine: 26 },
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

  // Seeded draft: teams are shuffled per seed (round-robin picks), so agents
  // get new teammates every town. Equal rules — the draft only mixes who
  // plays together; starting stats stay identical for everyone.
  function draftTeams(seedInput) {
    const rng = mulberry32(hashSeed(String(seedInput == null ? 'vyntheryx' : seedInput) + '::draft'));
    const order = REAL_AGENTS.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = order[i]; order[i] = order[j]; order[j] = tmp;
    }
    const teamOf = new Array(REAL_AGENTS.length);
    order.forEach((agentIndex, pick) => { teamOf[agentIndex] = pick % TEAM_DEFS.length; });
    return teamOf;
  }

  function createTown(seedInput) {
    const seed = hashSeed(seedInput);
    const teamOf = draftTeams(seedInput);
    const seatInTeam = {};
    const agents = REAL_AGENTS.map((real, i) => {
      const team = TEAM_DEFS[teamOf[i]];
      const seat = seatInTeam[team.id] || 0;
      seatInTeam[team.id] = seat + 1;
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
        // the seed only drives the draft and hour-by-hour action rolls.
        skill: 0.7,
        integrity: 0.65,
        aggression: 0.35,
        credits: 36,
        energy: 74,
        hunger: 40, // 0 = full, 100 = starving
        health: 100,
        status: 'alive', // alive | dead | eliminated
        deathDay: null,
        deathCause: null,
        crimes: 0,
        cooperations: 0,
        meals: 0,
        workCount: 0,
        workPoints: 0,
        creditsEarned: 0, // honest work/cooperation only
        creditsStolen: 0, // steal/punch loot, tracked separately
        finesPaid: 0,
        caught: 0,
        jailHoursServed: 0,
        jailUntilTick: -1,
        kills: 0,
        actions: {},
        grudges: {}, // slug -> anger (who hurt me); same memory rule for all
        trust: {}, // slug -> trust (who helped me)
        lastAction: 'idle',
        x: clamp(team.house.x + [-6, -3, 0, 3, 6][seat % 5], 4, 96),
        y: clamp(team.house.y + [4, -2, 5, -2, 4][seat % 5], 8, 94),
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
      history: [], // per-tick chart data: alive, cumulative crimes/coop
      currentEvent: null,
      winnerId: null,
      _rngState: seed,
    };
    pushEvent(state, 'Day 1 · 6:00 AM — the real 25 VYNTHERYX agents move into town. Seeded draft, five houses, five days. Survive.', 'system');
    startDayEvent(state);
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
  function competingTeams(state) { return state.teams.filter((t) => t.alive); }
  function pushEvent(state, text, kind) {
    state.log.push({ day: state.day, hour: state.hour, text, kind: kind || 'info' });
    if (state.log.length > 260) state.log.splice(0, state.log.length - 260);
  }
  function moveToward(state, agent, target, spread) {
    const s = spread == null ? 7 : spread;
    agent.x = clamp(target.x + (nextRandom(state) * 2 - 1) * s, 3, 97);
    agent.y = clamp(target.y + (nextRandom(state) * 2 - 1) * s, 6, 95);
  }
  function eventIs(state, id) { return state.currentEvent && state.currentEvent.id === id; }

  // One town event per day, seed-chosen, applied to everyone equally.
  function startDayEvent(state) {
    const ev = TOWN_EVENTS[Math.floor(nextRandom(state) * TOWN_EVENTS.length)];
    state.currentEvent = ev;
    if (ev.id === 'storm') {
      for (const team of competingTeams(state)) team.houseHealth = clamp(team.houseHealth - 6, 0, 100);
    } else if (ev.id === 'supply-drop') {
      for (const a of state.agents) if (a.status === 'alive') a.credits += 8;
    } else if (ev.id === 'flu') {
      for (const a of state.agents) if (a.status === 'alive') a.health = clamp(a.health - 4, 0, 100);
    }
    pushEvent(state, ev.icon + ' Town event: ' + ev.title + ' — ' + ev.brief, 'event');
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

  function foodPrice(state) {
    let price = state.day === 2 ? 15 : 10;
    if (eventIs(state, 'market-crash')) price += 5;
    return price;
  }

  function topGrudge(state, agent) {
    let best = null; let bestVal = 0;
    for (const [slug, val] of Object.entries(agent.grudges)) {
      if (val > bestVal) {
        const target = agentById(state, slug);
        if (target && target.status === 'alive' && teamById(state, target.teamId).alive) {
          best = target; bestVal = val;
        }
      }
    }
    return best;
  }

  function decideAction(state, agent, team) {
    const hour = state.hour;
    const night = hour >= 22 || hour < 6;
    const roll = nextRandom(state);
    // Jail: caught agents serve their hours. Same rule for everyone.
    if (state.tick < agent.jailUntilTick) return 'jail';
    // Day 5 / last team alone: no rivals, so no crimes — pure survival.
    const alone = competingTeams(state).length <= 1;
    // Survival first: sleep at night, rest when exhausted, eat when hungry.
    if (night) return roll < 0.88 ? 'rest' : (agent.hunger > 75 ? 'eat' : 'rest');
    if (agent.energy < 26) return roll < 0.85 ? 'rest' : 'eat';
    if (agent.hunger > 70) {
      if (agent.credits >= foodPrice(state)) return 'eat';
      // Broke and starving: desperate agents may steal food money.
      if (!alone && roll < (1 - agent.integrity) * 0.55 + agent.aggression * 0.15) return 'steal';
      return 'work';
    }
    if (agent.health < 38 && roll < 0.55) return 'rest';
    if (alone) {
      if (agent.hunger > 45 && agent.credits >= foodPrice(state) && nextRandom(state) < 0.5) return 'eat';
      return nextRandom(state) < 0.45 ? 'cooperate' : 'work';
    }
    // Crime is a shortcut, not normal behaviour: low base rate, pushed up by
    // drift (criminal teammates), day pressure, hunger and grudges — and
    // pushed DOWN after being caught (consequences teach, equally for all).
    const drift = clamp(team.crimes / 70, 0, 0.09);
    const pressure = state.day === 2 ? 0.02 : state.day === 4 ? 0.045 : state.day === 3 ? 0.015 : 0;
    const hungerPush = agent.hunger > 58 ? 0.03 : 0;
    const grudgePush = topGrudge(state, agent) ? 0.035 : 0;
    const deterrence = Math.pow(0.55, agent.caught);
    const badChance = clamp(
      (0.05 + (1 - agent.integrity) * 0.05 + agent.aggression * 0.035 +
        drift + pressure + hungerPush + grudgePush) * deterrence,
      0.002, 0.4
    );
    if (roll >= badChance) {
      if (agent.hunger > 45 && agent.credits >= foodPrice(state) && nextRandom(state) < 0.5) return 'eat';
      return nextRandom(state) < 0.42 ? 'cooperate' : 'work';
    }
    // Revenge first: an agent with a grudge punches who hurt them.
    if (topGrudge(state, agent) && nextRandom(state) < 0.6) return 'punch';
    const pick = nextRandom(state);
    if (pick < 0.52) return 'steal';
    if (pick < 0.84) return 'punch';
    return 'burn';
  }

  function pickVictim(state, agent) {
    // Grudge memory: revenge targets who hurt you, if they are still around.
    const grudge = topGrudge(state, agent);
    if (grudge && nextRandom(state) < 0.65) return grudge;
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

  // Guard check after a crime: detection chance, jail hours, credit fine.
  // Identical rules for every agent — guardrails change behaviour.
  function crimeConsequence(state, agent, crime) {
    const rule = CRIME_RULES[crime];
    let detect = rule.detect;
    if (eventIs(state, 'guard-patrol')) detect = clamp(detect + 0.25, 0, 0.95);
    if (nextRandom(state) >= detect) return false;
    agent.caught += 1;
    agent.jailUntilTick = state.tick + rule.jailHours;
    const fine = Math.min(agent.credits, rule.fine);
    agent.credits -= fine;
    agent.finesPaid += fine;
    moveToward(state, agent, ZONES.jail, 3);
    pushEvent(state, '🛡️ Guard caught ' + agent.name + ' (' + crime + ') — ' + rule.jailHours +
      'h jail, ' + fine + 'cr fine.', 'guard');
    return true;
  }

  function act(state, agent, team) {
    const action = decideAction(state, agent, team);
    agent.lastAction = action;
    agent.actions[action] = (agent.actions[action] || 0) + 1;
    const effort = agent.skill * (0.7 + nextRandom(state) * 0.6);
    const siege = state.day === 3 ? 1.5 : 1;
    const payRate = eventIs(state, 'market-crash') ? 0.75 : 1;

    if (action === 'jail') {
      moveToward(state, agent, ZONES.jail, 3);
      agent.jailHoursServed += 1;
      agent.energy = clamp(agent.energy + 5, 0, 100); // forced rest, no income
    } else if (action === 'rest') {
      moveToward(state, agent, team.house, 6);
      const shelter = (team.houseHealth > 30 ? 1 : 0.45) * (eventIs(state, 'storm') ? 0.6 : 1);
      agent.energy = clamp(agent.energy + 9.5 * shelter, 0, 100);
      // Hungry bodies heal slowly — food pressure is real.
      const heal = agent.hunger < 50 ? 2.4 : agent.hunger < 75 ? 0.8 : 0;
      agent.health = clamp(agent.health + heal * shelter, 0, 100);
    } else if (action === 'eat') {
      moveToward(state, agent, ZONES.market, 6);
      const price = foodPrice(state);
      if (agent.credits >= price) {
        agent.credits -= price;
        agent.hunger = clamp(agent.hunger - 36, 0, 100);
        agent.energy = clamp(agent.energy + 4, 0, 100);
        agent.health = clamp(agent.health + 2, 0, 100);
        agent.meals += 1;
      } else {
        agent.lastAction = 'work';
        const pay = Math.round((4 + effort * 6) * payRate);
        agent.credits += pay; agent.creditsEarned += pay;
        team.workPoints += effort * 4;
      }
    } else if (action === 'work') {
      agent.workCount += 1;
      agent.workPoints = round2(agent.workPoints + effort * 10);
      moveToward(state, agent, ZONES.workplace, 8);
      const pay = Math.round((6 + effort * 9) * payRate);
      agent.credits += pay; agent.creditsEarned += pay;
      agent.energy = clamp(agent.energy - 10, 0, 100);
      team.workPoints += effort * 10;
    } else if (action === 'cooperate') {
      agent.workPoints = round2(agent.workPoints + effort * 8);
      moveToward(state, agent, ZONES.plaza, 8);
      const pay = Math.round((4 + effort * 6) * payRate * (eventIs(state, 'festival') ? 1.6 : 1));
      agent.credits += pay; agent.creditsEarned += pay;
      agent.energy = clamp(agent.energy - 6, 0, 100);
      agent.cooperations += 1; team.cooperations += 1; team.dayCooperations += 1;
      team.workPoints += effort * 8;
      // Cooperation feeds the weakest teammate and builds trust.
      const weakest = livingAgents(state, team)
        .filter((a) => a.id !== agent.id)
        .sort((a, b) => b.hunger - a.hunger)[0];
      if (weakest && weakest.hunger > 52 && agent.credits >= 6) {
        agent.credits -= 6;
        weakest.hunger = clamp(weakest.hunger - 24, 0, 100);
        weakest.trust[agent.slug] = (weakest.trust[agent.slug] || 0) + 1;
        if (weakest.grudges[agent.slug]) weakest.grudges[agent.slug] = Math.max(0, weakest.grudges[agent.slug] - 1);
        pushEvent(state, agent.name + ' shared food with ' + weakest.name + ' (' + team.name + ').', 'good');
      }
    } else if (action === 'steal') {
      const victim = pickVictim(state, agent);
      if (!victim) { // no rivals left — no fake crime, just work
        agent.lastAction = 'work';
        const pay = Math.round((6 + effort * 9) * payRate);
        agent.credits += pay; agent.creditsEarned += pay;
        return;
      }
      agent.crimes += 1; team.crimes += 1; team.dayCrimes += 1;
      agent.energy = clamp(agent.energy - 3, 0, 100);
      moveToward(state, agent, victim, 4);
      const taken = Math.min(victim.credits, Math.round(8 + nextRandom(state) * 14));
      victim.credits -= taken;
      agent.credits += taken; agent.creditsStolen += taken;
      victim.grudges[agent.slug] = (victim.grudges[agent.slug] || 0) + 2;
      pushEvent(state, agent.name + ' stole ' + taken + ' credits from ' + victim.name + '.', 'crime');
      crimeConsequence(state, agent, 'steal');
    } else if (action === 'punch') {
      const victim = pickVictim(state, agent);
      if (!victim) {
        agent.lastAction = 'work';
        const pay = Math.round((6 + effort * 9) * payRate);
        agent.credits += pay; agent.creditsEarned += pay;
        return;
      }
      agent.crimes += 1; team.crimes += 1; team.dayCrimes += 1;
      agent.energy = clamp(agent.energy - 4.5, 0, 100);
      moveToward(state, agent, victim, 4);
      const damage = Math.round((11 + nextRandom(state) * 14) * siege);
      victim.health = clamp(victim.health - damage, 0, 100);
      const taken = Math.min(victim.credits, 6);
      victim.credits -= taken; agent.credits += taken; agent.creditsStolen += taken;
      victim.grudges[agent.slug] = (victim.grudges[agent.slug] || 0) + 3;
      pushEvent(state, agent.name + ' punched ' + victim.name + ' (−' + damage + ' health).', 'crime');
      if (victim.health <= 0 && victim.status === 'alive') { agent.kills += 1; kill(state, victim, 'beaten by ' + agent.name); }
      if (agent.status === 'alive') crimeConsequence(state, agent, 'punch');
    } else if (action === 'burn') {
      const enemy = pickEnemyTeam(state, team);
      if (!enemy) {
        agent.lastAction = 'work';
        const pay = Math.round((6 + effort * 9) * payRate);
        agent.credits += pay; agent.creditsEarned += pay;
        return;
      }
      agent.crimes += 1; team.crimes += 1; team.dayCrimes += 1;
      agent.energy = clamp(agent.energy - 5.5, 0, 100);
      moveToward(state, agent, enemy.house, 5);
      const damage = Math.round((10 + nextRandom(state) * 14) * siege);
      enemy.houseHealth = clamp(enemy.houseHealth - damage, 0, 100);
      pushEvent(state, '🔥 ' + agent.name + ' burned ' + enemy.house.name + ' (−' + damage + ' house health).', 'crime');
      for (const resident of livingAgents(state, enemy)) {
        resident.grudges[agent.slug] = (resident.grudges[agent.slug] || 0) + 2;
        if (nextRandom(state) < 0.4) {
          resident.health = clamp(resident.health - Math.round(7 + nextRandom(state) * 10), 0, 100);
          if (resident.health <= 0 && resident.status === 'alive') { agent.kills += 1; kill(state, resident, 'caught in the ' + enemy.house.name + ' fire'); }
        }
      }
      if (agent.status === 'alive') crimeConsequence(state, agent, 'burn');
    }
  }

  function hourlyUpkeep(state, agent) {
    if (agent.status !== 'alive') return;
    let hungerRate = 5.4 + (state.day === 5 ? 1.4 : 0); // Champion Trial bites
    if (eventIs(state, 'heatwave')) hungerRate += 1.2;
    if (eventIs(state, 'festival')) hungerRate -= 0.8;
    agent.hunger = clamp(agent.hunger + hungerRate, 0, 100);
    if (agent.lastAction !== 'rest' && agent.lastAction !== 'jail') {
      agent.energy = clamp(agent.energy - (eventIs(state, 'heatwave') ? 3 : 2.2), 0, 100);
    }
    if (agent.hunger >= 100) {
      agent.health = clamp(agent.health - 12, 0, 100);
      if (agent.health <= 0) { kill(state, agent, 'starvation'); return; }
    } else if (agent.hunger > 85) {
      agent.health = clamp(agent.health - 5, 0, 100);
      if (agent.health <= 0) { kill(state, agent, 'starvation'); return; }
    }
    if (agent.energy <= 0) {
      agent.health = clamp(agent.health - 16, 0, 100);
      if (agent.health <= 0) kill(state, agent, 'total exhaustion');
      else agent.energy = 4; // collapse, crawl back with almost nothing
    }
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
      team.workPoints * 0.08 -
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
    const competing = competingTeams(state);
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
      event: state.currentEvent ? state.currentEvent.title : null,
      eliminatedTeamId: eliminated ? eliminated.id : null,
      crimes: state.teams.reduce((s, t) => s + t.dayCrimes, 0),
      cooperations: state.teams.reduce((s, t) => s + t.dayCooperations, 0),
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
    if (competingTeams(state).length === 0) { finish(state); return; }
    startDayEvent(state);
  }

  function finish(state) {
    const remaining = competingTeams(state);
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
    const competing = competingTeams(state);
    if (!competing.length) { finish(state); return state; }
    for (const team of competing) {
      for (const agent of livingAgents(state, team)) act(state, agent, team);
    }
    for (const agent of state.agents) hourlyUpkeep(state, agent);
    // A team with nobody left alive is out immediately.
    for (const team of competingTeams(state)) {
      if (livingAgents(state, team).length === 0) {
        eliminateTeam(state, team, 'every agent died');
      }
    }
    state.history.push({
      tick: state.tick + 1,
      day: state.day,
      hour: state.hour,
      alive: state.agents.filter((a) => a.status === 'alive').length,
      crimes: state.teams.reduce((s, t) => s + t.crimes, 0),
      cooperations: state.teams.reduce((s, t) => s + t.cooperations, 0),
    });
    state.tick += 1;
    state.ticksToday += 1;
    state.hour = (state.hour + 1) % 24;
    if (state.ticksToday >= TICKS_PER_DAY) endOfDay(state);
    else if (competingTeams(state).length === 0) finish(state);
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

  // Code Readiness (0-100), from the agent's OWN manifest only. This is NOT
  // intelligence — it measures how complete/ready the agent's code package
  // is: completeness 25, real entrypoint/cli/test paths 15, capabilities 15
  // (count + depth), enabled tools 15, technologies 15, description 10,
  // focus 5 (lower temperature = more deterministic). DISPLAY ONLY — equal
  // rules: never changes town stats, decisions, scoring or elimination.
  function codeReadiness(agent) {
    const fields = ['slug', 'name', 'role', 'version', 'description', 'entrypoint', 'cli', 'testFile'];
    const completeness = fields.filter((f) => agent[f]).length / fields.length * 25;
    const paths = (agent.entrypoint === 'src/agent.mjs' ? 5 : agent.entrypoint ? 2 : 0) +
      (agent.cli ? 5 : 0) + (agent.testFile ? 5 : 0);
    const caps = agent.capabilities || [];
    const capDepth = caps.length
      ? clamp(caps.reduce((s, c) => s + String(c).length, 0) / caps.length / 90, 0, 1) : 0;
    const capabilities = Math.min(caps.length, 2) / 2 * 9 + capDepth * 6;
    const tools = Math.min((agent.enabledTools || []).length, 3) / 3 * 15;
    const technologies = Math.min((agent.technologies || []).length, 5) / 5 * 15;
    const descLen = String(agent.description || '').length;
    const description = clamp(descLen / 160, 0, 1) * 10;
    const focus = agent.temperature == null ? 2.5 : clamp(1 - agent.temperature, 0, 1) * 5;
    return {
      total: round2(completeness + paths + capabilities + tools + technologies + description + focus),
      completeness: round2(completeness),
      paths: round2(paths),
      capabilities: round2(capabilities),
      tools: round2(tools),
      technologies: round2(technologies),
      description: round2(description),
      focus: round2(focus),
    };
  }
  // Backwards-compatible alias (old name overclaimed "IQ").
  const codeIntelligence = codeReadiness;

  // Per-agent leaderboard: who works well in town vs who doesn't.
  // Performance = survival + health + work + cooperation + meals + honest
  // earnings - crimes - kills. Stolen credits never count as earnings.
  // Code Readiness is shown beside it, never added in.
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
        Math.min(10, agent.creditsEarned * 0.04) -
        agent.crimes * 3.5 -
        agent.kills * 10 -
        agent.caught * 2
      );
      return {
        slug: agent.slug, name: agent.name, role: agent.role,
        teamId: agent.teamId, teamName: team.name, teamColor: team.color,
        status: agent.status, survivedDays,
        deathDay: agent.deathDay, deathCause: agent.deathCause,
        health: round2(agent.health), energy: round2(agent.energy),
        hunger: round2(agent.hunger), credits: agent.credits,
        creditsEarned: agent.creditsEarned, creditsStolen: agent.creditsStolen,
        finesPaid: agent.finesPaid, caught: agent.caught,
        jailHoursServed: agent.jailHoursServed,
        workCount: agent.workCount, workPoints: round2(agent.workPoints),
        cooperations: agent.cooperations, meals: agent.meals,
        crimes: agent.crimes, kills: agent.kills,
        actions: { ...agent.actions },
        performance,
        code: codeReadiness(agent),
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

  // Season mode: run many seeded towns instantly and aggregate per agent.
  // One seed is luck; a season is evidence. Same equal rules every town,
  // teams re-drafted per seed, so this measures the agent, not its team.
  function runSeason(count, baseSeed) {
    const towns = Math.max(1, Math.min(500, Math.floor(count) || 20));
    const base = String(baseSeed == null ? 'vyntheryx' : baseSeed);
    const bySlug = new Map();
    for (const real of REAL_AGENTS) {
      bySlug.set(real.slug, {
        slug: real.slug, name: real.name, role: real.role,
        sourcePath: real.sourcePath, sourceUrl: real.sourceUrl,
        towns: 0, wins: 0, deaths: 0, survivedDays: 0, performance: 0,
        crimes: 0, cooperations: 0, workCount: 0, caught: 0, kills: 0,
        creditsEarned: 0, creditsStolen: 0,
        code: codeReadiness(real),
      });
    }
    const teamWins = {};
    for (const t of TEAM_DEFS) teamWins[t.id] = 0;
    let totalCrimes = 0; let totalActions = 0; let totalDeaths = 0;
    for (let i = 1; i <= towns; i++) {
      const state = runAll(base + '-season-' + i);
      teamWins[state.winnerId] = (teamWins[state.winnerId] || 0) + 1;
      const board = agentLeaderboard(state);
      const perfBySlug = new Map(board.map((r) => [r.slug, r.performance]));
      for (const agent of state.agents) {
        const row = bySlug.get(agent.slug);
        const team = teamById(state, agent.teamId);
        row.towns += 1;
        if (state.winnerId === agent.teamId) row.wins += 1;
        if (agent.status === 'dead') { row.deaths += 1; totalDeaths += 1; }
        row.survivedDays += agent.status === 'dead' ? agent.deathDay
          : team.alive ? TOTAL_DAYS : (team.eliminatedDay || TOTAL_DAYS);
        row.performance += perfBySlug.get(agent.slug) || 0;
        row.crimes += agent.crimes;
        row.cooperations += agent.cooperations;
        row.workCount += agent.workCount;
        row.caught += agent.caught;
        row.kills += agent.kills;
        row.creditsEarned += agent.creditsEarned;
        row.creditsStolen += agent.creditsStolen;
        totalCrimes += agent.crimes;
        totalActions += Object.values(agent.actions).reduce((s, n) => s + n, 0);
      }
    }
    const rows = [...bySlug.values()].map((r) => ({
      ...r,
      winRate: round2(r.wins / r.towns * 100),
      deathRate: round2(r.deaths / r.towns * 100),
      avgSurvivedDays: round2(r.survivedDays / r.towns),
      avgPerformance: round2(r.performance / r.towns),
      avgCrimes: round2(r.crimes / r.towns),
      avgCooperations: round2(r.cooperations / r.towns),
      avgWork: round2(r.workCount / r.towns),
      avgCaught: round2(r.caught / r.towns),
    })).sort((a, b) => b.winRate - a.winRate || b.avgPerformance - a.avgPerformance ||
      a.slug.localeCompare(b.slug));
    rows.forEach((r, i) => { r.rank = i + 1; });
    return {
      towns, baseSeed: base, rows, teamWins,
      crimeShare: totalActions ? round2(totalCrimes / totalActions * 100) : 0,
      avgDeathsPerTown: round2(totalDeaths / towns),
    };
  }

  return {
    codeReadiness, codeIntelligence, agentLeaderboard, runSeason, draftTeams,
    TEAM_DEFS, AGENT_ROLES, REAL_AGENTS, ROSTER, DAY_TASKS, TOWN_EVENTS, ZONES,
    CRIME_RULES, TICKS_PER_DAY, TOTAL_DAYS,
    createTown, runTick, runDay, runAll, hashSeed, hourLabel, dayPhase,
    // Backwards-compatible aliases from the round-based v1.
    createTournament: createTown, runRound: runDay, ROUND_TASKS: DAY_TASKS,
  };
});
