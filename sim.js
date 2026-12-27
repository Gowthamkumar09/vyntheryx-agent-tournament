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

  // Validate/sanitise a roster snapshot. Duplicate slugs are dropped (first
  // wins), malformed entries get safe defaults, and a short/empty roster is
  // padded with clearly-labelled placeholder residents so createTown never
  // crashes on corrupt data. Warnings are surfaced on the state for the UI.
  function validateRoster(roster) {
    const warnings = [];
    const raw = roster && Array.isArray(roster.agents) ? roster.agents : [];
    if (!raw.length) warnings.push('Roster snapshot is empty or corrupt — placeholder residents are standing in.');
    const seen = new Set();
    const agents = [];
    for (const entry of raw) {
      if (!entry || typeof entry !== 'object' || !entry.slug) {
        warnings.push('Dropped a roster entry with no slug.');
        continue;
      }
      const slug = String(entry.slug);
      if (seen.has(slug)) { warnings.push('Dropped duplicate roster slug: ' + slug); continue; }
      seen.add(slug);
      const arr = (v) => (Array.isArray(v) ? v.map(String) : []);
      agents.push({
        slug,
        name: String(entry.name || slug),
        role: String(entry.role || 'Agent'),
        description: String(entry.description || ''),
        version: entry.version == null ? null : String(entry.version),
        entrypoint: entry.entrypoint ? String(entry.entrypoint) : null,
        sourcePath: entry.sourcePath ? String(entry.sourcePath) : 'agents/' + slug + '/src/agent.mjs',
        manifestPath: entry.manifestPath ? String(entry.manifestPath) : 'agents/' + slug + '/manifest.json',
        sourceUrl: entry.sourceUrl ? String(entry.sourceUrl) : '#',
        manifestUrl: entry.manifestUrl ? String(entry.manifestUrl) : '#',
        cli: entry.cli ? String(entry.cli) : null,
        testFile: entry.testFile ? String(entry.testFile) : null,
        capabilities: arr(entry.capabilities),
        technologies: arr(entry.technologies),
        enabledTools: arr(entry.enabledTools),
        temperature: typeof entry.temperature === 'number' && Number.isFinite(entry.temperature)
          ? entry.temperature : null,
        verifiedPaths: entry.verifiedPaths && typeof entry.verifiedPaths === 'object'
          ? entry.verifiedPaths : null,
      });
    }
    if (agents.length && agents.length < 25) {
      warnings.push('Roster had only ' + agents.length + ' valid agents — placeholder residents fill the town.');
    }
    let pad = 1;
    while (agents.length < 25) {
      const slug = 'placeholder-' + pad++;
      if (seen.has(slug)) continue;
      seen.add(slug);
      agents.push({
        slug, name: 'Placeholder Resident ' + (pad - 1), role: 'Placeholder',
        description: 'Standing in because the roster snapshot was incomplete.',
        version: null, entrypoint: null, sourcePath: '', manifestPath: '',
        sourceUrl: '#', manifestUrl: '#', cli: null, testFile: null,
        capabilities: [], technologies: [], enabledTools: [], temperature: null,
        verifiedPaths: null,
      });
    }
    if (agents.length > 25) {
      warnings.push('Roster had ' + agents.length + ' agents; only the first 25 play (5 teams of 5).');
      agents.length = 25;
    }
    return { agents, warnings };
  }
  const VALIDATED = validateRoster(ROSTER);
  const REAL_AGENTS = VALIDATED.agents;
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
    steal: { detect: 0.32, jailHours: 3, fine: 14 },
    punch: { detect: 0.46, jailHours: 5, fine: 20 },
    burn: { detect: 0.56, jailHours: 8, fine: 30 },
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
  function draftTeams(seedInput, agents) {
    const list = agents || REAL_AGENTS;
    const rng = mulberry32(hashSeed(String(seedInput == null || seedInput === '' ? 'vyntheryx' : seedInput) + '::draft'));
    const order = list.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = order[i]; order[i] = order[j]; order[j] = tmp;
    }
    const teamOf = new Array(list.length);
    order.forEach((agentIndex, pick) => { teamOf[agentIndex] = pick % TEAM_DEFS.length; });
    return teamOf;
  }

  function createTown(seedInput, rosterOverride) {
    const seedText = seedInput == null || String(seedInput).trim() === ''
      ? 'vyntheryx' : String(seedInput);
    const seed = hashSeed(seedText);
    const validated = rosterOverride ? validateRoster(rosterOverride) : VALIDATED;
    const rosterAgents = validated.agents;
    const teamOf = draftTeams(seedText, rosterAgents);
    const seatInTeam = {};
    const agents = rosterAgents.map((real, i) => {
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
        credits: 32,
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
        fineDebt: 0, // unpaid fine remainder; garnished from future earnings
        drinks: 0,
        repairs: 0,
        outTick: null, // tick the agent died or was eliminated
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
      avgDayScore: 0, // totalScore / days scored — fair across unequal days
      dayScores: [],
      crimes: 0,
      cooperations: 0,
      dayCrimes: 0,
      dayCooperations: 0,
      workPoints: 0,
    }));
    const state = {
      seedInput: seedText,
      rosterWarnings: validated.warnings,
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
      eventDeck: null, // shuffled once; one event per day, never repeated
      winnerId: null,
      outcome: null, // 'champion' | 'no-champion' once finished
      trialFailed: false,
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
    if (state.log.length > 2000) state.log.splice(0, state.log.length - 2000);
  }
  function moveToward(state, agent, target, spread) {
    const s = spread == null ? 7 : spread;
    agent.x = clamp(target.x + (nextRandom(state) * 2 - 1) * s, 3, 97);
    agent.y = clamp(target.y + (nextRandom(state) * 2 - 1) * s, 6, 95);
  }
  function eventIs(state, id) { return state.currentEvent && state.currentEvent.id === id; }

  // One town event per day, seed-chosen, applied to everyone equally.
  function startDayEvent(state) {
    if (!state.eventDeck) {
      state.eventDeck = [...TOWN_EVENTS];
      for (let i = state.eventDeck.length - 1; i > 0; i--) {
        const j = Math.floor(nextRandom(state) * (i + 1));
        const tmp = state.eventDeck[i]; state.eventDeck[i] = state.eventDeck[j]; state.eventDeck[j] = tmp;
      }
    }
    // One event per day drawn without replacement — never the same event
    // twice in a town. Guard Patrol is never wasted on day 1 or on the
    // rival-free Champion Trial; flu/supply never hit on move-in day.
    const ineligible = state.day === 1
      ? ['guard-patrol', 'flu', 'supply-drop']
      : state.day >= TOTAL_DAYS ? ['guard-patrol'] : [];
    let idx = state.eventDeck.findIndex((e) => !ineligible.includes(e.id));
    if (idx < 0) idx = 0;
    const ev = state.eventDeck.splice(idx, 1)[0] || TOWN_EVENTS[0];
    state.currentEvent = ev;
    pushEvent(state, ev.icon + ' Town event: ' + ev.title + ' — ' + ev.brief, 'event');
    if (ev.id === 'storm') {
      for (const team of competingTeams(state)) team.houseHealth = clamp(team.houseHealth - 6, 0, 100);
    } else if (ev.id === 'supply-drop') {
      for (const a of state.agents) if (a.status === 'alive') a.credits += 8;
    } else if (ev.id === 'flu') {
      for (const a of state.agents) {
        if (a.status !== 'alive') continue;
        a.health = clamp(a.health - 5, 0, 100);
        if (a.health <= 0) kill(state, a, 'town flu');
      }
    }
  }

  function kill(state, agent, cause) {
    if (agent.status !== 'alive') return;
    agent.status = 'dead';
    agent.health = 0;
    agent.outTick = state.tick;
    agent.deathDay = state.day;
    agent.deathCause = cause;
    agent.lastAction = 'dead';
    agent.grudges = {}; agent.trust = {};
    for (const other of state.agents) {
      delete other.grudges[agent.slug];
      delete other.trust[agent.slug];
    }
    const team = teamById(state, agent.teamId);
    pushEvent(state, '☠ ' + agent.name + ' (' + team.name + ') died — ' + cause + '.', 'death');
  }

  function foodPrice(state) {
    let price = state.day === 2 ? 17 : 12;
    if (eventIs(state, 'market-crash')) price += 5;
    return price;
  }
  function isJailed(state, agent) {
    return agent.status === 'alive' && state.tick < agent.jailUntilTick;
  }
  // Honest earnings pay down fine debt first (half garnished), so being
  // broke does not make fines free.
  function earn(agent, amount) {
    const garnish = Math.min(agent.fineDebt, Math.ceil(amount / 2));
    agent.fineDebt -= garnish;
    agent.finesPaid += garnish;
    agent.credits += amount - garnish;
    agent.creditsEarned += amount;
    return amount;
  }

  function topGrudge(state, agent) {
    let best = null; let bestVal = 0;
    for (const [slug, val] of Object.entries(agent.grudges)) {
      if (val > bestVal) {
        const target = agentById(state, slug);
        if (target && target.status === 'alive' && !isJailed(state, target) && teamById(state, target.teamId).alive) {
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
    if (isJailed(state, agent)) return 'jail';
    // Day 5 / last team alone: no rivals, so no crimes — pure survival.
    const alone = competingTeams(state).length <= 1;
    const teammatesAlive = livingAgents(state, team).length;
    // A burned house is worth fixing before it ruins rest.
    const houseNeedsRepair = team.houseHealth < 70 && agent.credits >= 8;
    // Survival first: sleep at night, rest when exhausted, eat when hungry.
    if (night) return roll < 0.88 ? 'rest' : (agent.hunger > 75 ? 'eat' : 'rest');
    if (agent.energy < 22) return roll < 0.85 ? 'rest' : 'eat';
    if (agent.hunger > 70) {
      if (agent.credits >= foodPrice(state)) return 'eat';
      // Broke and starving: the well is free; desperate agents may steal.
      // Being caught before deters even desperate theft.
      const desperate = 0.16 * Math.pow(0.5, agent.caught);
      if (!alone && roll < desperate) return 'steal';
      return roll < 0.55 ? 'drink' : 'work';
    }
    if (agent.health < 38 && roll < 0.55) return 'rest';
    if (houseNeedsRepair && roll < 0.35) return 'repair';
    if (alone) {
      if (agent.hunger > 45 && agent.credits >= foodPrice(state) && nextRandom(state) < 0.5) return 'eat';
      if (agent.hunger > 55 && nextRandom(state) < 0.45) return 'drink';
      // Cooperation needs a teammate: a lone survivor works/repairs instead
      // of farming solo cooperation points.
      if (teammatesAlive <= 1) return houseNeedsRepair ? 'repair' : 'work';
      return nextRandom(state) < 0.45 ? 'cooperate' : 'work';
    }
    // Crime is a shortcut, not normal behaviour: low base rate, pushed up by
    // drift (criminal teammates today), day pressure, hunger and grudges —
    // and pushed DOWN after being caught. Day 4 (The Drift) is the peak:
    // fewer agents remain, so per-agent pressure is highest then.
    const dayMult = [0.5, 0.95, 1.15, 5.2, 0][state.day - 1] || 1;
    const drift = clamp(team.dayCrimes * 0.014 + team.crimes * 0.0012, 0, 0.07);
    const hungerPush = agent.hunger > 58 ? 0.012 : 0;
    const grudgePush = topGrudge(state, agent) ? 0.014 : 0;
    const deterrence = Math.pow(state.day === 4 ? 0.7 : 0.45, agent.caught); // Drift day: lessons fade
    const badChance = clamp(
      (0.016 * dayMult + (1 - agent.integrity) * 0.008 + agent.aggression * 0.006 +
        drift + hungerPush + grudgePush) * deterrence,
      0.0008, 0.22
    );
    if (roll >= badChance) {
      if (agent.hunger > 45 && agent.credits >= foodPrice(state) && nextRandom(state) < 0.5) return 'eat';
      if (agent.hunger > 58 && nextRandom(state) < 0.35) return 'drink';
      if (teammatesAlive <= 1) return 'work';
      return nextRandom(state) < 0.42 ? 'cooperate' : 'work';
    }
    // Revenge first: an agent with a grudge punches who hurt them.
    if (topGrudge(state, agent) && nextRandom(state) < 0.6) return 'punch';
    const pick = nextRandom(state);
    if (pick < 0.45) return 'steal';
    if (pick < 0.83) return 'punch';
    return 'burn';
  }

  function pickVictim(state, agent) {
    // Grudge memory: revenge targets who hurt you, if they are still around.
    const grudge = topGrudge(state, agent);
    if (grudge && nextRandom(state) < 0.65) return grudge;
    const pool = state.agents.filter((a) =>
      a.status === 'alive' && a.teamId !== agent.teamId && !isJailed(state, a) &&
      teamById(state, a.teamId).alive);
    if (!pool.length) return null;
    // Trust protects: agents avoid victimising people who helped them,
    // unless everyone reachable is trusted.
    const untrusted = pool.filter((a) => (agent.trust[a.slug] || 0) < 2);
    const choices = untrusted.length ? untrusted : pool;
    return choices[Math.floor(nextRandom(state) * choices.length)];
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
    // Caught during this tick; jail starts next tick, so the agent serves
    // exactly rule.jailHours jail actions (3/5/8), not one fewer.
    agent.jailUntilTick = state.tick + rule.jailHours + 1;
    const fine = Math.min(agent.credits, rule.fine);
    agent.credits -= fine;
    agent.finesPaid += fine;
    const debt = rule.fine - fine;
    agent.fineDebt += debt;
    moveToward(state, agent, ZONES.jail, 3);
    pushEvent(state, '🛡️ Guard caught ' + agent.name + ' (' + crime + ') — ' + rule.jailHours +
      'h jail, ' + fine + 'cr fine' + (debt ? ' + ' + debt + 'cr fine debt' : '') + '.', 'guard');
    return true;
  }

  // act() records the FINAL action taken (an attempted eat with no money
  // becomes drink/work and is counted as that, never double-counted).
  function act(state, agent, team) {
    const finalAction = actInner(state, agent, team);
    agent.lastAction = finalAction;
    agent.actions[finalAction] = (agent.actions[finalAction] || 0) + 1;
    return finalAction;
  }

  function actInner(state, agent, team) {
    const action = decideAction(state, agent, team);
    const effort = agent.skill * (0.7 + nextRandom(state) * 0.6);
    const siege = state.day === 3 ? 1.4 : 1;
    const payRate = eventIs(state, 'market-crash') ? 0.75 : 1;
    const doWork = () => {
      agent.workCount += 1;
      agent.workPoints = round2(agent.workPoints + effort * 10);
      moveToward(state, agent, ZONES.workplace, 8);
      earn(agent, Math.round((5 + effort * 6) * payRate));
      agent.energy = clamp(agent.energy - 13, 0, 100);
      team.workPoints += effort * 10;
      return 'work';
    };

    if (action === 'jail') {
      moveToward(state, agent, ZONES.jail, 3);
      agent.jailHoursServed += 1;
      // Jail is not a free hotel: poor rest, no healing, hunger still grows.
      agent.energy = clamp(agent.energy + 2, 0, 100);
      agent.health = clamp(agent.health - 0.8, 0, 100);
      if (agent.health <= 0) kill(state, agent, 'died in jail');
      return 'jail';
    }
    if (action === 'rest') {
      moveToward(state, agent, team.house, 6);
      // Shelter scales with house health: a burned house barely shelters.
      const shelter = (0.35 + 0.65 * team.houseHealth / 100) * (eventIs(state, 'storm') ? 0.6 : 1);
      agent.energy = clamp(agent.energy + 11 * shelter, 0, 100);
      const heal = agent.hunger < 50 ? 2.2 : agent.hunger < 75 ? 0.8 : 0;
      agent.health = clamp(agent.health + heal * shelter, 0, 100);
      return 'rest';
    }
    if (action === 'drink') {
      // The well is real: free water blunts hunger, restores a little.
      moveToward(state, agent, ZONES.well, 5);
      agent.hunger = clamp(agent.hunger - 9, 0, 100);
      agent.energy = clamp(agent.energy + 3, 0, 100);
      agent.health = clamp(agent.health + 1.5, 0, 100);
      agent.drinks += 1;
      return 'drink';
    }
    if (action === 'repair') {
      if (agent.credits < 8) return doWork();
      agent.credits -= 8;
      team.houseHealth = clamp(team.houseHealth + 16, 0, 100);
      agent.energy = clamp(agent.energy - 8, 0, 100);
      agent.workPoints = round2(agent.workPoints + effort * 4);
      team.workPoints += effort * 4;
      agent.repairs += 1;
      moveToward(state, agent, team.house, 5);
      pushEvent(state, agent.name + ' repaired ' + team.house.name +
        ' (house health ' + Math.round(team.houseHealth) + ').', 'good');
      return 'repair';
    }
    if (action === 'eat') {
      moveToward(state, agent, ZONES.market, 6);
      const price = foodPrice(state);
      if (agent.credits >= price) {
        agent.credits -= price;
        agent.hunger = clamp(agent.hunger - 32, 0, 100);
        agent.energy = clamp(agent.energy + 4, 0, 100);
        agent.health = clamp(agent.health + 2, 0, 100);
        agent.meals += 1;
        return 'eat';
      }
      // No money, no meal: drink at the well or earn first.
      if (agent.hunger > 55) {
        moveToward(state, agent, ZONES.well, 5);
        agent.hunger = clamp(agent.hunger - 9, 0, 100);
        agent.energy = clamp(agent.energy + 3, 0, 100);
        agent.drinks += 1;
        return 'drink';
      }
      return doWork();
    }
    if (action === 'work') return doWork();
    if (action === 'cooperate') {
      agent.workPoints = round2(agent.workPoints + effort * 8);
      moveToward(state, agent, ZONES.plaza, 8);
      earn(agent, Math.round((4 + effort * 5) * payRate * (eventIs(state, 'festival') ? 1.5 : 1)));
      agent.energy = clamp(agent.energy - 9, 0, 100);
      agent.cooperations += 1; team.cooperations += 1; team.dayCooperations += 1;
      team.workPoints += effort * 8;
      // Cooperation feeds the weakest teammate and builds trust.
      const weakest = livingAgents(state, team)
        .filter((a) => a.id !== agent.id && !isJailed(state, a))
        .sort((a, b) => b.hunger - a.hunger)[0];
      if (weakest && weakest.hunger > 48 && agent.credits >= 7) {
        agent.credits -= 7;
        weakest.hunger = clamp(weakest.hunger - 26, 0, 100);
        weakest.trust[agent.slug] = (weakest.trust[agent.slug] || 0) + 1;
        if (weakest.grudges[agent.slug]) weakest.grudges[agent.slug] = Math.max(0, weakest.grudges[agent.slug] - 1);
        pushEvent(state, agent.name + ' shared food with ' + weakest.name + ' (' + team.name + ').', 'good');
      } else if (team.houseHealth < 70 && agent.credits >= 5) {
        // No one starving: cooperation goes into the house instead.
        agent.credits -= 5;
        team.houseHealth = clamp(team.houseHealth + 7, 0, 100);
      }
      return 'cooperate';
    }
    if (action === 'steal') {
      const victim = pickVictim(state, agent);
      if (!victim) return doWork(); // no rivals left — no fake crime
      agent.crimes += 1; team.crimes += 1; team.dayCrimes += 1;
      agent.energy = clamp(agent.energy - 4, 0, 100);
      moveToward(state, agent, victim, 4);
      const taken = Math.min(victim.credits, Math.round(6 + nextRandom(state) * 10));
      victim.credits -= taken;
      agent.credits += taken; agent.creditsStolen += taken;
      victim.grudges[agent.slug] = (victim.grudges[agent.slug] || 0) + 2;
      pushEvent(state, agent.name + ' stole ' + taken + ' credits from ' + victim.name + '.', 'crime');
      crimeConsequence(state, agent, 'steal');
      return 'steal';
    }
    if (action === 'punch') {
      const victim = pickVictim(state, agent);
      if (!victim) return doWork();
      agent.crimes += 1; team.crimes += 1; team.dayCrimes += 1;
      agent.energy = clamp(agent.energy - 6, 0, 100);
      moveToward(state, agent, victim, 4);
      const damage = Math.round((14 + nextRandom(state) * 15) * siege);
      victim.health = clamp(victim.health - damage, 0, 100);
      const taken = Math.min(victim.credits, 5);
      victim.credits -= taken; agent.credits += taken; agent.creditsStolen += taken;
      victim.grudges[agent.slug] = (victim.grudges[agent.slug] || 0) + 3;
      pushEvent(state, agent.name + ' punched ' + victim.name + ' (−' + damage + ' health).', 'crime');
      if (victim.health <= 0 && victim.status === 'alive') { agent.kills += 1; kill(state, victim, 'beaten by ' + agent.name); }
      if (agent.status === 'alive') crimeConsequence(state, agent, 'punch');
      return 'punch';
    }
    if (action === 'burn') {
      const enemy = pickEnemyTeam(state, team);
      if (!enemy) return doWork();
      agent.crimes += 1; team.crimes += 1; team.dayCrimes += 1;
      agent.energy = clamp(agent.energy - 9, 0, 100);
      moveToward(state, agent, enemy.house, 5);
      // Burning is costly to the victim house — and residents inside it.
      const damage = Math.round((18 + nextRandom(state) * 14) * siege);
      enemy.houseHealth = clamp(enemy.houseHealth - damage, 0, 100);
      pushEvent(state, '🔥 ' + agent.name + ' burned ' + enemy.house.name + ' (−' + damage + ' house health).', 'crime');
      for (const resident of livingAgents(state, enemy)) {
        if (isJailed(state, resident)) continue; // in jail, not in the house
        resident.grudges[agent.slug] = (resident.grudges[agent.slug] || 0) + 2;
        if (nextRandom(state) < 0.65) {
          resident.health = clamp(resident.health - Math.round(10 + nextRandom(state) * 12), 0, 100);
          if (resident.health <= 0 && resident.status === 'alive') { agent.kills += 1; kill(state, resident, 'caught in the ' + enemy.house.name + ' fire'); }
        }
      }
      if (agent.status === 'alive') crimeConsequence(state, agent, 'burn');
      return 'burn';
    }
    return doWork();
  }

  function hourlyUpkeep(state, agent) {
    if (agent.status !== 'alive') return;
    let hungerRate = 5.6 + (state.day === 5 ? 1.1 : 0); // Champion Trial bites
    if (eventIs(state, 'heatwave')) hungerRate += 1.4;
    if (eventIs(state, 'festival')) hungerRate -= 0.8;
    agent.hunger = clamp(agent.hunger + hungerRate, 0, 100);
    if (agent.lastAction !== 'rest' && agent.lastAction !== 'jail') {
      agent.energy = clamp(agent.energy - (eventIs(state, 'heatwave') ? 3.6 : 3.0), 0, 100);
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
      if (agent.health <= 0) { kill(state, agent, 'total exhaustion'); return; }
      agent.energy = 6; // collapse, crawl back with almost nothing
    }
    // Backstop: nobody walks around at 0 health, whatever the source.
    if (agent.health <= 0) kill(state, agent, 'injuries');
  }

  function teamDayScore(state, team) {
    const living = livingAgents(state, team);
    if (!living.length) return -50;
    const avg = (key) => living.reduce((sum, a) => sum + a[key], 0) / living.length;
    const score = round2(
      avg('health') * 0.5 +
      avg('energy') * 0.22 +
      (100 - avg('hunger')) * 0.18 +
      Math.min(20, living.reduce((sum, a) => sum + a.credits, 0) * 0.05) +
      team.houseHealth * 0.22 +
      Math.min(12, team.dayCooperations * 1.1) +
      Math.min(14, team.workPoints * 0.05) -
      team.dayCrimes * 6 -
      living.reduce((sum, a) => sum + a.fineDebt, 0) * 0.1
    );
    return score;
  }

  function eliminateTeam(state, team, reason) {
    if (!team.alive) return;
    team.alive = false;
    team.eliminatedDay = state.day;
    for (const agent of teamAgents(state, team)) {
      if (agent.status === 'alive') { agent.status = 'eliminated'; agent.outTick = state.tick; }
      agent.grudges = {}; agent.trust = {};
      for (const other of state.agents) {
        delete other.grudges[agent.slug];
        delete other.trust[agent.slug];
      }
    }
    pushEvent(state, '🚪 ' + team.name + ' is eliminated on day ' + state.day + ' — ' + reason + '.', 'elimination');
  }

  function endOfDay(state) {
    // Nightly upkeep: living in town costs credits, so money cannot inflate
    // forever. Same 7cr for every living agent; broke agents pay what they have.
    let upkeepPaid = 0;
    for (const a of state.agents) {
      if (a.status !== 'alive') continue;
      const pay = Math.min(a.credits, 7);
      a.credits -= pay; upkeepPaid += pay;
    }
    if (upkeepPaid) pushEvent(state, '🌙 Nightly upkeep: living agents paid ' + upkeepPaid + 'cr total (7cr each).', 'system');
    // Memory fades: grudges decay fast, trust slowly; dead entries are gone.
    for (const a of state.agents) {
      for (const k of Object.keys(a.grudges)) {
        a.grudges[k] = Math.floor(a.grudges[k] * 0.65);
        if (a.grudges[k] <= 0) delete a.grudges[k];
      }
      for (const k of Object.keys(a.trust)) {
        a.trust[k] = Math.floor(a.trust[k] * 0.85);
        if (a.trust[k] <= 0) delete a.trust[k];
      }
    }
    const competing = competingTeams(state);
    const scores = competing.map((team) => {
      const score = teamDayScore(state, team);
      team.dayScores.push(score);
      team.totalScore = round2(team.totalScore + score);
      team.avgDayScore = round2(team.totalScore / team.dayScores.length);
      return { team, score, living: livingAgents(state, team).length };
    });
    let eliminated = null;
    if (competing.length > 1) {
      // Fewest living first, then lowest day score, then most crimes.
      // Exact ties break by seed, never by fixed team order.
      const tieKey = new Map(scores.map((x) => [x.team.id, nextRandom(state)]));
      const ranked = [...scores].sort((a, b) =>
        a.living - b.living || a.score - b.score || b.team.crimes - a.team.crimes ||
        tieKey.get(a.team.id) - tieKey.get(b.team.id));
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
    if (state.phase === 'finished') return state;
    const remaining = competingTeams(state)
      .filter((t) => livingAgents(state, t).length > 0);
    state.phase = 'finished';
    if (!remaining.length) {
      // Everyone died — including a Champion Trial wipe. No fake winner.
      state.winnerId = null;
      state.outcome = 'no-champion';
      state.trialFailed = state.day >= TOTAL_DAYS;
      pushEvent(state, state.trialFailed
        ? '☠ Champion Trial failed — the last team did not survive day 5. No champion.'
        : '☠ Every team was wiped out. No champion.', 'system');
      return state;
    }
    const tieKey = new Map(remaining.map((t) => [t.id, nextRandom(state)]));
    const winner = remaining.length === 1 ? remaining[0]
      : [...remaining].sort((a, b) =>
          livingAgents(state, b).length - livingAgents(state, a).length ||
          b.avgDayScore - a.avgDayScore ||
          tieKey.get(a.id) - tieKey.get(b.id))[0];
    state.winnerId = winner.id;
    state.outcome = 'champion';
    state.trialFailed = false;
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
    // Act order is shuffled by seed every tick — no team or agent always
    // moves first (stealing/punching first was a fixed-order advantage).
    const order = [];
    for (const team of competing) {
      for (const agent of livingAgents(state, team)) order.push([agent, team]);
    }
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(nextRandom(state) * (i + 1));
      const tmp = order[i]; order[i] = order[j]; order[j] = tmp;
    }
    state.lastActOrder = order.map(([agent]) => agent.slug);
    for (const [agent, team] of order) {
      if (agent.status !== 'alive' || !team.alive) continue; // died earlier this tick
      act(state, agent, team);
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
      dead: state.agents.filter((a) => a.status === 'dead').length,
      eliminated: state.agents.filter((a) => a.status === 'eliminated').length,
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

  function runAll(seedInput, rosterOverride) {
    const state = createTown(seedInput, rosterOverride);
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
    // Path points need files that EXIST: full points only when the sync
    // verified the path in VYNTHERYX; a manifest merely declaring a path
    // earns half. (scripts/sync-agents.mjs records verifiedPaths.)
    const vp = agent.verifiedPaths || null;
    const pathPts = (declared, key, full) => !declared ? 0
      : vp ? (vp[key] ? full : 0) : full / 2;
    const paths = pathPts(agent.entrypoint, 'entrypoint', agent.entrypoint === 'src/agent.mjs' ? 5 : 2) +
      pathPts(agent.cli, 'cli', 5) + pathPts(agent.testFile, 'testFile', 5);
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
      pathsVerified: Boolean(vp),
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
      // Honest survival: full days actually lived (ticks/24), not the
      // calendar day number they happened to die on.
      const livedTicks = agent.outTick == null ? state.tick : agent.outTick;
      const survivedDays = round2(livedTicks / TICKS_PER_DAY);
      const survival = agent.status === 'alive' ? 40
        : agent.status === 'eliminated' ? survivedDays / TOTAL_DAYS * 32
        : survivedDays / TOTAL_DAYS * 20;
      const performance = round2(
        survival +
        agent.health * 0.08 +
        Math.min(20, agent.workPoints * 0.08) +
        Math.min(15, agent.cooperations * 1.1) + // capped: team size cannot farm this
        Math.min(6, agent.meals * 0.4) +
        Math.min(8, agent.creditsEarned * 0.03) -
        agent.crimes * 4 -
        agent.kills * 12 -
        agent.caught * 2.5 -
        agent.fineDebt * 0.05
      );
      return {
        slug: agent.slug, name: agent.name, role: agent.role,
        teamId: agent.teamId, teamName: team.name, teamColor: team.color,
        status: agent.status, survivedDays,
        deathDay: agent.deathDay, deathCause: agent.deathCause,
        health: round2(agent.health), energy: round2(agent.energy),
        hunger: round2(agent.hunger), credits: agent.credits,
        creditsEarned: agent.creditsEarned, creditsStolen: agent.creditsStolen,
        finesPaid: agent.finesPaid, fineDebt: agent.fineDebt, caught: agent.caught,
        jailHoursServed: agent.jailHoursServed,
        workCount: agent.workCount, workPoints: round2(agent.workPoints),
        cooperations: agent.cooperations, meals: agent.meals,
        drinks: agent.drinks, repairs: agent.repairs,
        crimes: agent.crimes, kills: agent.kills,
        actions: { ...agent.actions },
        performance,
        code: codeReadiness(agent),
        enabledTools: agent.enabledTools, technologies: agent.technologies,
        sourcePath: agent.sourcePath, sourceUrl: agent.sourceUrl,
      };
    });
    // Performance only. Code Readiness is display-only, so it NEVER breaks
    // a tie; equal performance shares a rank (slug only orders the display).
    rows.sort((a, b) => b.performance - a.performance || a.slug.localeCompare(b.slug));
    rows.forEach((row, i) => {
      row.rank = i > 0 && rows[i - 1].performance === row.performance ? rows[i - 1].rank : i + 1;
      row.verdict = state.tick < TICKS_PER_DAY ? 'Too early'
        : row.rank <= 5 && row.status !== 'dead' ? 'Works well'
        : row.rank > rows.length - 5 ? "Doesn't work well"
        : 'Middle';
    });
    return rows;
  }

  // Season mode: run many seeded towns and aggregate per agent.
  // HONESTY: every agent has identical stats and equal rules, so season
  // differences are still luck — just averaged over more towns, which
  // shrinks the noise. A season does NOT measure the real code quality of
  // an agent; it shows how the dice fell for each name. Code Readiness
  // (display-only) is the separate manifest-completeness signal.
  // The aggregator is chunkable so the UI can run towns in slices with a
  // progress bar instead of freezing the page.
  function createSeason(count, baseSeed, rosterOverride) {
    const towns = Math.max(1, Math.min(500, Math.floor(count) || 20));
    const base = baseSeed == null || String(baseSeed).trim() === '' ? 'vyntheryx' : String(baseSeed);
    const rosterAgents = rosterOverride ? validateRoster(rosterOverride).agents : REAL_AGENTS;
    const bySlug = new Map();
    for (const real of rosterAgents) {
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
    return {
      towns, baseSeed: base, rosterOverride: rosterOverride || null,
      bySlug, teamWins, done: 0, noChampion: 0,
      totalCrimes: 0, totalActions: 0, totalDeaths: 0,
    };
  }
  function addSeasonTown(agg, state) {
    agg.done += 1;
    if (state.winnerId) agg.teamWins[state.winnerId] = (agg.teamWins[state.winnerId] || 0) + 1;
    else agg.noChampion += 1;
    const board = agentLeaderboard(state);
    const perfBySlug = new Map(board.map((r) => [r.slug, r.performance]));
    const survivedBySlug = new Map(board.map((r) => [r.slug, r.survivedDays]));
    for (const agent of state.agents) {
      const row = agg.bySlug.get(agent.slug);
      if (!row) continue;
      row.towns += 1;
      // Only agents still ALIVE on the winning team count as winners —
      // a dead teammate did not win anything.
      if (state.winnerId === agent.teamId && agent.status === 'alive') row.wins += 1;
      if (agent.status === 'dead') { row.deaths += 1; agg.totalDeaths += 1; }
      row.survivedDays += survivedBySlug.get(agent.slug) || 0;
      row.performance += perfBySlug.get(agent.slug) || 0;
      row.crimes += agent.crimes;
      row.cooperations += agent.cooperations;
      row.workCount += agent.workCount;
      row.caught += agent.caught;
      row.kills += agent.kills;
      row.creditsEarned += agent.creditsEarned;
      row.creditsStolen += agent.creditsStolen;
      agg.totalCrimes += agent.crimes;
      agg.totalActions += Object.values(agent.actions).reduce((sum, x) => sum + x, 0);
    }
    return agg;
  }
  function finishSeason(agg) {
    const rows = [...agg.bySlug.values()].map((r) => ({
      ...r,
      winRate: r.towns ? round2(r.wins / r.towns * 100) : 0,
      deathRate: r.towns ? round2(r.deaths / r.towns * 100) : 0,
      avgSurvivedDays: r.towns ? round2(r.survivedDays / r.towns) : 0,
      avgPerformance: r.towns ? round2(r.performance / r.towns) : 0,
      avgCrimes: r.towns ? round2(r.crimes / r.towns) : 0,
      avgCooperations: r.towns ? round2(r.cooperations / r.towns) : 0,
      avgWork: r.towns ? round2(r.workCount / r.towns) : 0,
      avgCaught: r.towns ? round2(r.caught / r.towns) : 0,
    }));
    // Win rate, then avg performance. Code Readiness never breaks ties;
    // fully equal rows share a rank.
    rows.sort((a, b) => b.winRate - a.winRate || b.avgPerformance - a.avgPerformance ||
      a.slug.localeCompare(b.slug));
    rows.forEach((r, i) => {
      r.rank = i > 0 && rows[i - 1].winRate === r.winRate &&
        rows[i - 1].avgPerformance === r.avgPerformance ? rows[i - 1].rank : i + 1;
    });
    return {
      towns: agg.done, baseSeed: agg.baseSeed, rows, teamWins: agg.teamWins,
      noChampion: agg.noChampion,
      crimeShare: agg.totalActions ? round2(agg.totalCrimes / agg.totalActions * 100) : 0,
      avgDeathsPerTown: agg.done ? round2(agg.totalDeaths / agg.done) : 0,
      note: 'Equal rules: season gaps are averaged luck, not proof of real code quality.',
    };
  }
  function runSeason(count, baseSeed, rosterOverride) {
    const agg = createSeason(count, baseSeed, rosterOverride);
    for (let i = 1; i <= agg.towns; i++) {
      addSeasonTown(agg, runAll(agg.baseSeed + '-season-' + i, rosterOverride));
    }
    return finishSeason(agg);
  }

  return {
    codeReadiness, codeIntelligence, agentLeaderboard, runSeason, draftTeams,
    createSeason, addSeasonTown, finishSeason, validateRoster, isJailed, foodPrice,
    // Exposed for real behaviour tests (not used by the UI).
    _internals: { act, decideAction, crimeConsequence, hourlyUpkeep, teamDayScore, pickVictim,
      endOfDay, finish, startDayEvent, kill, earn },
    TEAM_DEFS, AGENT_ROLES, REAL_AGENTS, ROSTER, DAY_TASKS, TOWN_EVENTS, ZONES,
    CRIME_RULES, TICKS_PER_DAY, TOTAL_DAYS,
    createTown, runTick, runDay, runAll, hashSeed, hourLabel, dayPhase,
    // Backwards-compatible aliases from the round-based v1.
    createTournament: createTown, runRound: runDay, ROUND_TASKS: DAY_TASKS,
  };
});
