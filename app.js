(function () {
  'use strict';
  const Sim = window.TournamentSim;
  const $ = (id) => document.getElementById(id);

  // Shareable seed: ?seed=... in the URL wins on load.
  const urlSeed = new URLSearchParams(window.location.search).get('seed');
  if (urlSeed) $('seed').value = urlSeed;

  let state = Sim.createTown($('seed').value);
  let timer = null;
  let speed = 1; // 1x = 1 town hour / 1.2s. 4x fast, 10x very fast.
  const TICK_MS = { 1: 1200, 4: 300, 10: 120 };
  const SPEEDS = [1, 4, 10];
  let selectedSlug = null;
  // Render efficiency: heavy sections only re-render when their data changes.
  const rendered = { log: '', teams: '', standings: '', leaderboard: '', charts: '' };

  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function teamAgents(team) { return state.agents.filter((a) => a.teamId === team.id); }
  function living(team) { return teamAgents(team).filter((a) => a.status === 'alive'); }
  function maxScore() { return Math.max(1, ...state.teams.map((t) => Math.abs(t.totalScore))); }
  function vitalBar(label, value, cls, invert) {
    const v = Math.round(value);
    const danger = invert ? v >= 80 : v <= 25;
    return '<span class="vital' + (danger ? ' danger' : '') + '">' + label +
      ' <span class="vbar"><span class="vfill ' + cls + '" style="width:' + Math.max(0, Math.min(100, v)) + '%"></span></span>' + v + '</span>';
  }
  function setHtml(id, key, html) {
    if (rendered[key] === html) return;
    rendered[key] = html;
    $(id).innerHTML = html;
  }

  // Display-only layout: keep dots round, separated, and off house/zone
  // centres + labels. Simulation positions and rules are untouched.
  function displayPositions() {
    const pts = state.agents.map((a) => ({ slug: a.slug, x: a.x, y: a.y }));
    const anchors = [
      ...state.teams.map((t) => t.house),
      ...Object.values(Sim.ZONES),
    ];
    const clampPt = (p) => {
      p.x = Math.min(96, Math.max(4, p.x));
      p.y = Math.min(93, Math.max(7, p.y));
    };
    for (let iter = 0; iter < 90; iter++) {
      for (const p of pts) {
        for (const a of anchors) {
          let dx = p.x - a.x; let dy = p.y - a.y;
          const d = (dx / 5.2) ** 2 + (dy / 8.5) ** 2;
          if (d < 1) {
            if (d < 0.0001) { dx = 0; dy = 1; }
            const scale = 1.02 / Math.sqrt(Math.max(d, 0.0001));
            p.x = a.x + dx * scale;
            p.y = a.y + dy * scale;
            clampPt(p);
          }
        }
      }
      for (let i = 0; i < pts.length; i++) {
        for (let j = i + 1; j < pts.length; j++) {
          const a = pts[i]; const b = pts[j];
          let dx = b.x - a.x; let dy = b.y - a.y;
          const d = (dx / 4.4) ** 2 + (dy / 5.6) ** 2;
          if (d < 1) {
            if (d < 0.0001) { dx = 1; dy = 0.35; }
            const push = (1.02 / Math.sqrt(Math.max(d, 0.0001)) - 1) / 2;
            a.x -= dx * push; a.y -= dy * push;
            b.x += dx * push; b.y += dy * push;
            clampPt(a); clampPt(b);
          }
        }
      }
    }
    return new Map(pts.map((p) => [p.slug, p]));
  }

  function renderTown() {
    const phase = Sim.dayPhase(state.hour);
    const town = $('town');
    town.dataset.phase = phase;
    const sunLeft = 6 + ((state.hour - 6 + 24) % 24) / 24 * 88;
    const isNight = phase === 'night';
    let html = '<div class="skyBody" style="left:' + sunLeft + '%">' + (isNight ? '🌙' : '☀️') + '</div>';
    for (const [key, zone] of Object.entries(Sim.ZONES)) {
      const icon = { workplace: '🏭', market: '🛒', plaza: '🌳', well: '⛲', jail: '🛡️' }[key];
      html += '<div class="zone" style="left:' + zone.x + '%;top:' + zone.y + '%">' +
        '<span class="zoneIcon">' + icon + '</span><span class="zoneName">' + esc(zone.name) + '</span></div>';
    }
    for (const team of state.teams) {
      const burned = team.houseHealth <= 30;
      html += '<div class="house' + (team.alive ? '' : ' out') + '" style="left:' + team.house.x +
        '%;top:' + team.house.y + '%;--team:' + team.color + '" title="' + esc(team.house.name) +
        ' · house health ' + Math.round(team.houseHealth) + '">' +
        '<span class="houseIcon">' + (burned ? '🔥' : '🏠') + '</span>' +
        '<span class="houseName">' + esc(team.name.split(' ')[0]) + '</span>' +
        '<span class="houseHp"><span style="width:' + Math.round(team.houseHealth) + '%"></span></span></div>';
    }
    const shown = displayPositions();
    for (const agent of state.agents) {
      const team = state.teams.find((t) => t.id === agent.teamId);
      const dead = agent.status !== 'alive';
      const jailed = agent.status === 'alive' && state.tick < agent.jailUntilTick;
      const pos = shown.get(agent.slug);
      html += '<button type="button" class="dotAgent' + (dead ? ' dead' : '') + (jailed ? ' jailed' : '') +
        '" data-agent="' + esc(agent.slug) + '" style="left:' + pos.x.toFixed(2) + '%;top:' + pos.y.toFixed(2) +
        '%;--team:' + team.color + '" aria-label="' + esc(agent.name + ' details') + '" title="' +
        esc(agent.name + ' (' + team.name + ') · ' +
        (dead ? agent.status : agent.lastAction + ' · health ' + Math.round(agent.health) +
          ' · energy ' + Math.round(agent.energy) + ' · hunger ' + Math.round(agent.hunger)) +
        ' — tap for details') + '">' +
        (dead ? '✖' : jailed ? '⛓' : esc(agent.name[0])) + '</button>';
    }
    town.innerHTML = html;
  }

  function chartSvg(title, series, maxY) {
    const W = 320; const H = 90; const PAD = 6;
    const maxX = Math.max(24, ...series.flatMap((s) => s.points.map((p) => p[0])));
    const top = Math.max(1, maxY || Math.max(...series.flatMap((s) => s.points.map((p) => p[1]))));
    const lines = series.map((s) => {
      if (s.points.length < 2) return '';
      const pts = s.points.map((p) =>
        (PAD + p[0] / maxX * (W - PAD * 2)).toFixed(1) + ',' +
        (H - PAD - p[1] / top * (H - PAD * 2)).toFixed(1)).join(' ');
      return '<polyline points="' + pts + '" fill="none" stroke="' + s.color +
        '" stroke-width="2.5" stroke-linejoin="round"/>';
    }).join('');
    const legend = series.map((s) =>
      '<span class="chartLegend"><span class="dot" style="background:' + s.color + '"></span>' +
      esc(s.label) + ' <b>' + (s.points.length ? s.points[s.points.length - 1][1] : 0) + '</b></span>').join('');
    return '<div class="chart"><h3>' + esc(title) + '</h3>' +
      '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(title) + '">' + lines + '</svg>' +
      '<div class="chartLegends">' + legend + '</div></div>';
  }

  function renderCharts() {
    const h = state.history;
    const html = h.length < 2
      ? '<p class="sub">Charts appear once the town starts living — alive agents, crimes vs cooperation, team scores.</p>'
      : chartSvg('Agents alive', [{ label: 'Alive', color: '#2fbf71', points: h.map((p) => [p.tick, p.alive]) }], 25) +
        chartSvg('Crimes vs cooperation (total)', [
          { label: 'Crimes', color: '#e5484d', points: h.map((p) => [p.tick, p.crimes]) },
          { label: 'Cooperation', color: '#d4af37', points: h.map((p) => [p.tick, p.cooperations]) },
        ]) +
        chartSvg('Team score by day', state.teams.map((t) => ({
          label: t.name.split(' ')[0], color: t.color,
          points: t.dayScores.map((score, i) => [(i + 1) * 24, Math.round(score)]),
        })));
    setHtml('charts', 'charts', html);
  }

  function render() {
    renderTown();
    renderCharts();
    const task = Sim.DAY_TASKS[Math.min(state.day, 5) - 1];
    $('clock').textContent = state.phase === 'finished'
      ? '🏁 After 5 days'
      : 'Day ' + state.day + ' of 5 · ' + Sim.hourLabel(state.hour) + ' · ' + Sim.dayPhase(state.hour);
    $('dayTask').textContent = task.title + ' — ' + task.brief;
    $('townEvent').textContent = state.currentEvent
      ? state.currentEvent.icon + ' ' + state.currentEvent.title + ' — ' + state.currentEvent.brief
      : '';
    $('dayBar').style.width = (state.ticksToday / Sim.TICKS_PER_DAY * 100) + '%';
    $('totalBar').style.width = (state.tick / (Sim.TICKS_PER_DAY * Sim.TOTAL_DAYS) * 100) + '%';
    const aliveTeams = state.teams.filter((t) => t.alive).length;
    const aliveAgents = state.agents.filter((a) => a.status === 'alive').length;
    const deadAgents = state.agents.filter((a) => a.status === 'dead').length;
    $('status').textContent = state.phase === 'finished'
      ? 'Town finished. ' + deadAgents + ' agents died. Reset to replay the same seed, or change the seed for a new story.'
      : state.tick === 0
        ? 'Ready. Press Start living — agents live hour by hour for 5 days. Same seed = same story.'
        : aliveTeams + ' teams in town · ' + aliveAgents + ' agents alive · ' + deadAgents + ' dead.';
    $('playPause').textContent = timer ? '⏸ Pause' : state.tick === 0 ? '▶ Start living' : '▶ Keep living';
    $('playPause').disabled = state.phase === 'finished';
    $('step').disabled = state.phase === 'finished';
    $('skipTonight').disabled = state.phase === 'finished';
    $('speed').textContent = 'Speed ' + speed + '×';
    // Screen readers: announce only when paused/finished, not every tick.
    $('log').setAttribute('aria-live', timer ? 'off' : 'polite');

    const winner = state.teams.find((t) => t.id === state.winnerId);
    $('winner').hidden = !winner;
    if (winner) {
      const board = Sim.agentLeaderboard(state);
      const top = board[0];
      $('winner').innerHTML = '<div class="trophy">🏆</div><h2>' + esc(winner.name) + ' wins the town</h2>' +
        '<p class="sub">Result card · seed <b>' + esc(state.seedInput) + '</b> · ' +
        living(winner).length + '/5 agents standing · ' + deadAgents + ' died in town' +
        ' · Crimes ' + winner.crimes + ' · Cooperations ' + winner.cooperations + '</p>' +
        '<p class="sub">⭐ Top agent: <b>' + esc(top.name) + '</b> (' + esc(top.teamName) +
        ', performance ' + top.performance + ')</p>' +
        '<div class="btns center"><button id="copyResult" type="button">📋 Copy result</button>' +
        '<button id="copySeed2" type="button">🔗 Copy seed link</button></div>';
      $('copyResult').addEventListener('click', () => copyText(
        '🏆 ' + winner.name + ' wins VYNTHERYX Agent Town (seed "' + state.seedInput + '") — ' +
        living(winner).length + '/5 standing, ' + deadAgents + ' died, top agent ' + top.name +
        '. Play: ' + seedLink()));
      $('copySeed2').addEventListener('click', () => copyText(seedLink()));
    }

    setHtml('teams', 'teams', state.teams.map((team) => {
      const agents = teamAgents(team);
      const credits = agents.reduce((s, a) => s + a.credits, 0);
      const badge = state.winnerId === team.id
        ? '<span class="badge win">CHAMPION</span>'
        : team.alive ? '<span class="badge alive">IN TOWN · ' + living(team).length + '/5 alive</span>'
        : '<span class="badge out">OUT · DAY ' + team.eliminatedDay + '</span>';
      return '<article class="team' + (team.alive ? '' : ' eliminated') + (state.winnerId === team.id ? ' champion' : '') +
        '" style="--team:' + team.color + '">' +
        '<div class="teamHead"><div><div class="teamName">' + esc(team.name) + '</div>' +
        '<div class="motto">' + esc(team.motto) + ' · ' + esc(team.house.name) + ' ' + Math.round(team.houseHealth) + '🏠</div></div>' + badge + '</div>' +
        '<div class="stats"><span>Score <b>' + team.totalScore + '</b></span>' +
        '<span>Credits <b>' + credits + '</b></span>' +
        '<span>Crimes <b>' + team.crimes + '</b></span><span>Coop <b>' + team.cooperations + '</b></span></div>' +
        '<div class="bar"><div style="width:' + Math.max(2, Math.abs(team.totalScore) / maxScore() * 100) + '%"></div></div>' +
        agents.map((a) => {
          const codeLine = '<div class="codeSource" title="' + esc(a.description || '') + '">' +
            esc(a.role) + ' · <a href="' + esc(a.sourceUrl) + '" target="_blank" rel="noopener">' +
            esc(a.sourcePath) + '</a></div>';
          if (a.status !== 'alive') {
            return '<button type="button" class="agent agentBtn deadRow" data-agent="' + esc(a.slug) + '"><span>✖ ' + esc(a.name) + '</span>' +
              '<span class="meta">' + (a.status === 'dead'
                ? 'died day ' + a.deathDay + ' · ' + esc(a.deathCause || '')
                : 'eliminated') + '</span></button>' + codeLine;
          }
          const jailed = state.tick < a.jailUntilTick;
          return '<button type="button" class="agent agentBtn" data-agent="' + esc(a.slug) + '"><span>' + esc(a.name) +
            ' <span class="action ' + a.lastAction + '">' + (jailed ? '⛓ jail' : a.lastAction) + '</span></span>' +
            '<span class="meta">' + a.credits + 'cr</span></button>' + codeLine +
            '<div class="vitals">' +
            vitalBar('❤', a.health, 'hp') +
            vitalBar('⚡', a.energy, 'en') +
            vitalBar('🍞', a.hunger, 'hu', true) +
            '</div>';
        }).join('') + '</article>';
    }).join(''));

    setHtml('standings', 'standings', [...state.teams]
      .sort((a, b) => {
        const rank = (t) => state.winnerId === t.id ? 99 : t.alive ? 50 : t.eliminatedDay;
        return rank(b) - rank(a) || b.totalScore - a.totalScore;
      })
      .map((t) => '<tr><td><span class="dot" style="background:' + t.color + '"></span>' + esc(t.name) + '</td>' +
        '<td>' + (state.winnerId === t.id ? '🏆 Champion' : t.alive ? 'In town' : 'Out day ' + t.eliminatedDay) + '</td>' +
        '<td>' + living(t).length + '/5</td>' +
        '<td><b>' + t.totalScore + '</b></td><td>' + t.crimes + '</td><td>' + t.cooperations + '</td>' +
        '<td>' + (t.dayScores.join(' · ') || '—') + '</td></tr>').join(''));

    const board = Sim.agentLeaderboard(state);
    const nameList = (rows) => rows.map((r) => esc(r.name)).join(', ') || '—';
    $('leaderSummary').innerHTML = state.tick < Sim.TICKS_PER_DAY
      ? '<div class="leaderCard"><h3>⏳ Too early</h3><p>Verdicts unlock after day 1. Code Readiness is already visible below — or run a Season for real evidence.</p></div>'
      : '<div class="leaderCard good"><h3>✅ Works well</h3><p>' + nameList(board.slice(0, 5)) + '</p></div>' +
        '<div class="leaderCard bad"><h3>⚠️ Doesn\'t work well</h3><p>' + nameList(board.slice(-5).reverse()) + '</p></div>';
    setHtml('leaderboard', 'leaderboard', board.map((r) => {
      const verdictCls = r.verdict === 'Works well' ? 'good' : r.verdict === 'Middle' ? 'mid' : r.verdict === 'Too early' ? 'early' : 'bad';
      const death = r.status === 'dead' ? '☠ day ' + r.deathDay + ' · ' + esc(r.deathCause || '')
        : r.status === 'eliminated' ? 'Out day ' + r.survivedDays : 'Alive';
      return '<tr class="' + verdictCls + ' agentRow" data-agent="' + esc(r.slug) + '" tabindex="0">' +
        '<td data-label="#">' + r.rank + '</td>' +
        '<td data-label="Agent"><span class="dot" style="background:' + r.teamColor + '"></span><b>' + esc(r.name) + '</b>' +
        '<div class="codeSource">' + esc(r.role) + ' · ' + esc(r.teamName) + ' · <a href="' + esc(r.sourceUrl) +
        '" target="_blank" rel="noopener">' + esc(r.sourcePath) + '</a></div>' +
        '<div class="codeSource">Tools: ' + esc(r.enabledTools.join(', ') || 'none') + '</div></td>' +
        '<td data-label="Verdict"><span class="verdict ' + verdictCls + '">' + esc(r.verdict) + '</span></td>' +
        '<td data-label="Performance"><b>' + r.performance + '</b></td>' +
        '<td data-label="Code Readiness" title="Completeness ' + r.code.completeness + ' · Paths ' + r.code.paths +
        ' · Capabilities ' + r.code.capabilities + ' · Tools ' + r.code.tools +
        ' · Technologies ' + r.code.technologies + ' · Description ' + r.code.description +
        ' · Focus ' + r.code.focus + '"><b>' + r.code.total + '</b>/100</td>' +
        '<td data-label="Survival">' + r.survivedDays + 'd · ❤' + Math.round(r.health) + '</td>' +
        '<td data-label="Work">' + r.workCount + '× · ' + Math.round(r.workPoints) + 'pts' +
        '<div class="codeSource">+' + r.creditsEarned + 'cr earned' +
        (r.creditsStolen ? ' · ' + r.creditsStolen + 'cr stolen' : '') + '</div></td>' +
        '<td data-label="Coop">' + r.cooperations + '</td>' +
        '<td data-label="Crimes">' + r.crimes + (r.kills ? ' · ☠' + r.kills + ' kills' : '') +
        (r.caught ? '<div class="codeSource">caught ' + r.caught + '× · jail ' + r.jailHoursServed + 'h · fines ' + r.finesPaid + 'cr</div>' : '') + '</td>' +
        '<td data-label="Death">' + death + '</td></tr>';
    }).join(''));

    const entries = [...state.log].reverse().slice(0, 60);
    setHtml('log', 'log', entries.length
      ? entries.map((e) => '<div class="logRow ' + e.kind + '"><span class="logTime">D' + e.day + ' ' +
          Sim.hourLabel(e.hour) + '</span><span>' + esc(e.text) + '</span></div>').join('')
      : '<p class="sub">Nothing yet. Press Start living.</p>');

    if (selectedSlug && !$('drawer').hidden) renderDrawer(selectedSlug);
  }

  // --- Agent detail drawer (tap dot / team row / leaderboard row) ---
  function renderDrawer(slug) {
    const agent = state.agents.find((a) => a.slug === slug);
    if (!agent) return;
    const team = state.teams.find((t) => t.id === agent.teamId);
    const row = Sim.agentLeaderboard(state).find((r) => r.slug === slug);
    const readiness = Sim.codeReadiness(agent);
    const actions = Object.entries(agent.actions).sort((a, b) => b[1] - a[1])
      .map(([k, v]) => '<span class="chip">' + esc(k) + ' ×' + v + '</span>').join(' ') || '—';
    const grudges = Object.entries(agent.grudges).filter(([, v]) => v > 0)
      .sort((a, b) => b[1] - a[1]).slice(0, 3)
      .map(([s, v]) => { const o = state.agents.find((a) => a.slug === s); return esc(o ? o.name : s) + ' (' + v + ')'; })
      .join(', ') || 'none';
    const trust = Object.entries(agent.trust).sort((a, b) => b[1] - a[1]).slice(0, 3)
      .map(([s, v]) => { const o = state.agents.find((a) => a.slug === s); return esc(o ? o.name : s) + ' (' + v + ')'; })
      .join(', ') || 'none';
    $('drawerBody').innerHTML =
      '<div class="drawerHead"><span class="dot big" style="background:' + team.color + '"></span>' +
      '<div><h3>' + esc(agent.name) + '</h3><p class="sub small">' + esc(agent.role) + ' · ' +
      esc(team.name) + ' · ' + (agent.status === 'alive'
        ? (state.tick < agent.jailUntilTick ? '⛓ in jail' : 'alive · ' + esc(agent.lastAction))
        : agent.status === 'dead' ? '☠ died day ' + agent.deathDay + ' · ' + esc(agent.deathCause || '')
        : 'eliminated') + '</p></div></div>' +
      '<p class="sub small">' + esc(agent.description) + '</p>' +
      '<div class="vitals">' + vitalBar('❤', agent.health, 'hp') + vitalBar('⚡', agent.energy, 'en') +
      vitalBar('🍞', agent.hunger, 'hu', true) + '<span class="vital">💰 ' + agent.credits + 'cr</span></div>' +
      '<div class="drawerGrid">' +
      '<span>Rank <b>#' + row.rank + '</b></span><span>Performance <b>' + row.performance + '</b></span>' +
      '<span>Code Readiness <b>' + readiness.total + '/100</b></span><span>Verdict <b>' + esc(row.verdict) + '</b></span>' +
      '<span>Work <b>' + agent.workCount + '×</b></span><span>Coop <b>' + agent.cooperations + '</b></span>' +
      '<span>Earned <b>' + agent.creditsEarned + 'cr</b></span><span>Stolen <b>' + agent.creditsStolen + 'cr</b></span>' +
      '<span>Crimes <b>' + agent.crimes + '</b></span><span>Kills <b>' + agent.kills + '</b></span>' +
      '<span>Caught <b>' + agent.caught + '×</b></span><span>Jail <b>' + agent.jailHoursServed + 'h</b></span>' +
      '<span>Fines <b>' + agent.finesPaid + 'cr</b></span><span>Meals <b>' + agent.meals + '</b></span>' +
      '</div>' +
      '<p class="sub small"><b>Actions:</b> ' + actions + '</p>' +
      '<p class="sub small"><b>Grudges:</b> ' + grudges + '<br><b>Trusts:</b> ' + trust + '</p>' +
      '<p class="sub small"><b>Tools:</b> ' + esc(agent.enabledTools.join(', ') || 'none') +
      '<br><b>Technologies:</b> ' + esc(agent.technologies.join(', ') || '—') + '</p>' +
      '<p class="sub small"><a href="' + esc(agent.sourceUrl) + '" target="_blank" rel="noopener">Own code: ' +
      esc(agent.sourcePath) + '</a> · <a href="' + esc(agent.manifestUrl) +
      '" target="_blank" rel="noopener">manifest.json</a></p>';
  }
  function openDrawer(slug) {
    selectedSlug = slug;
    $('drawer').hidden = false;
    $('drawerBackdrop').hidden = false;
    renderDrawer(slug);
  }
  function closeDrawer() {
    selectedSlug = null;
    $('drawer').hidden = true;
    $('drawerBackdrop').hidden = true;
  }
  document.addEventListener('click', (e) => {
    const target = e.target.closest('[data-agent]');
    if (target && !e.target.closest('a')) openDrawer(target.dataset.agent);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeDrawer();
    if (e.key === 'Enter' && e.target.classList && e.target.classList.contains('agentRow')) {
      openDrawer(e.target.dataset.agent);
    }
  });
  $('drawerClose').addEventListener('click', closeDrawer);
  $('drawerBackdrop').addEventListener('click', closeDrawer);

  // --- Season mode ---
  function runSeasonUi(count) {
    $('seasonStatus').textContent = 'Running ' + count + ' towns…';
    $('season20').disabled = true; $('season100').disabled = true;
    // Let the status paint before the synchronous simulation runs.
    setTimeout(() => {
      const season = Sim.runSeason(count, $('seed').value || 'vyntheryx');
      const teamLine = Sim.TEAM_DEFS.map((t) =>
        '<span class="chip"><span class="dot" style="background:' + t.color + '"></span>' +
        esc(t.name.split(' ')[0]) + ' ' + (season.teamWins[t.id] || 0) + ' wins</span>').join(' ');
      $('seasonStatus').innerHTML = season.towns + ' towns · crime share <b>' + season.crimeShare +
        '%</b> of actions · avg deaths/town <b>' + season.avgDeathsPerTown + '</b><br>' + teamLine;
      $('seasonResults').innerHTML =
        '<div class="tableWrap"><table class="leaderTable seasonTable">' +
        '<thead><tr><th>#</th><th>Agent</th><th>Win rate</th><th>Avg performance</th><th>Avg survival</th>' +
        '<th>Death rate</th><th>Avg coop</th><th>Avg crimes</th><th>Code Readiness</th></tr></thead><tbody>' +
        season.rows.map((r) => '<tr class="' + (r.rank <= 5 ? 'good' : r.rank > 20 ? 'bad' : '') +
          ' agentRow" data-agent="' + esc(r.slug) + '" tabindex="0">' +
          '<td data-label="#">' + r.rank + '</td>' +
          '<td data-label="Agent"><b>' + esc(r.name) + '</b><div class="codeSource">' + esc(r.role) + '</div></td>' +
          '<td data-label="Win rate"><b>' + r.winRate + '%</b> (' + r.wins + '/' + r.towns + ')</td>' +
          '<td data-label="Avg performance">' + r.avgPerformance + '</td>' +
          '<td data-label="Avg survival">' + r.avgSurvivedDays + 'd</td>' +
          '<td data-label="Death rate">' + r.deathRate + '%</td>' +
          '<td data-label="Avg coop">' + r.avgCooperations + '</td>' +
          '<td data-label="Avg crimes">' + r.avgCrimes + '</td>' +
          '<td data-label="Code Readiness">' + r.code.total + '/100</td></tr>').join('') +
        '</tbody></table></div>' +
        '<p class="legend">Top 5 over a season = works well with evidence. Bottom 5 = doesn\'t. ' +
        'Code Readiness beside it is display-only — it never changes a town.</p>';
      $('season20').disabled = false; $('season100').disabled = false;
    }, 30);
  }
  $('season20').addEventListener('click', () => runSeasonUi(20));
  $('season100').addEventListener('click', () => runSeasonUi(100));

  // --- Controls ---
  function seedLink() {
    const url = new URL(window.location.href);
    url.searchParams.set('seed', $('seed').value || 'vyntheryx');
    return url.toString();
  }
  function syncUrlSeed() {
    const url = new URL(window.location.href);
    url.searchParams.set('seed', $('seed').value || 'vyntheryx');
    window.history.replaceState(null, '', url.toString());
  }
  function copyText(text) {
    const done = () => { $('status').textContent = 'Copied: ' + text; };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, () => { $('status').textContent = text; });
    } else { $('status').textContent = text; }
  }
  function stopTimer() { if (timer) { clearInterval(timer); timer = null; } }
  function startTimer() {
    stopTimer();
    timer = setInterval(() => {
      Sim.runTick(state);
      if (state.phase === 'finished') stopTimer();
      render();
    }, TICK_MS[speed]);
  }
  function resetTown() {
    stopTimer();
    closeDrawer();
    state = Sim.createTown($('seed').value);
    for (const k of Object.keys(rendered)) rendered[k] = '';
    syncUrlSeed();
    render();
  }

  $('playPause').addEventListener('click', () => {
    if (timer) { stopTimer(); render(); return; }
    startTimer(); render();
  });
  $('speed').addEventListener('click', () => {
    speed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
    if (timer) startTimer();
    render();
  });
  $('step').addEventListener('click', () => { stopTimer(); Sim.runTick(state); render(); });
  $('skipTonight').addEventListener('click', () => {
    stopTimer();
    Sim.runDay(state);
    render();
  });
  $('reset').addEventListener('click', resetTown);
  $('seed').addEventListener('change', resetTown);
  $('randomSeed').addEventListener('click', () => {
    $('seed').value = 'town-' + Math.random().toString(36).slice(2, 8);
    resetTown();
  });
  $('copySeed').addEventListener('click', () => copyText(seedLink()));

  // Pause automatically when the tab is hidden — no silent fast-forward.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && timer) {
      stopTimer();
      render();
      $('status').textContent = 'Paused (tab hidden). Press Keep living to continue.';
    }
  });

  render();
})();
