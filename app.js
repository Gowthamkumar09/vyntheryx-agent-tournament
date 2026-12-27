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
  let selectedSeasonSlug = null;
  let lastSeason = null;
  let seasonRun = null; // {agg, next, cancelled} while a season runs in chunks
  let logFilter = 'all';
  let logShowAll = false;
  let winnerShownFor = null;
  let announcedDay = 1;
  let drawerReturnFocus = null;
  let drawerHash = '';
  // Render efficiency: heavy sections only re-render when their data changes.
  const rendered = { log: '', teams: '', standings: '', leaderboard: '', charts: '', winner: '' };

  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function teamAgents(team) { return state.agents.filter((a) => a.teamId === team.id); }
  function living(team) { return teamAgents(team).filter((a) => a.status === 'alive'); }
  function maxScore() { return Math.max(1, ...state.teams.map((t) => Math.max(0, t.avgDayScore))); }
  const VITAL_NAMES = { '❤': 'Health', '⚡': 'Energy', '🍞': 'Hunger' };
  function vitalBar(label, value, cls, invert) {
    const v = Math.max(0, Math.min(100, Math.round(value)));
    const danger = invert ? v >= 80 : v <= 25;
    const name = VITAL_NAMES[label] || label;
    return '<span class="vital' + (danger ? ' danger' : '') + '">' + label +
      ' <span class="vbar" role="meter" aria-label="' + name + '" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + v +
      '"><span class="vfill ' + cls + '" style="width:' + v + '%"></span></span>' + v + '</span>';
  }
  function initials(name) {
    const words = String(name).replace(/[^A-Za-z ]/g, ' ').split(' ').filter(Boolean);
    if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
    return String(name).slice(0, 2).toUpperCase();
  }
  // Re-rendering must not destroy keyboard focus: remember what was focused
  // (by agent/team/id) and restore it after the DOM rebuild.
  function preserveFocus(fn) {
    const active = document.activeElement;
    const key = active && active !== document.body ? {
      cls: active.classList && active.classList.contains('dotAgent') ? '.dotAgent'
        : active.classList && active.classList.contains('agentRow') ? '.agentRow'
        : active.classList && active.classList.contains('agentBtn') ? '.agentBtn' : '',
      agent: active.dataset && active.dataset.agent,
      seasonAgent: active.dataset && active.dataset.seasonAgent,
      team: active.dataset && active.dataset.team,
      id: active.id || null,
    } : null;
    fn();
    if (!key || document.activeElement === active) return;
    let el = null;
    if (key.agent) el = document.querySelector(key.cls + '[data-agent="' + CSS.escape(key.agent) + '"]');
    else if (key.seasonAgent) el = document.querySelector('[data-season-agent="' + CSS.escape(key.seasonAgent) + '"]');
    else if (key.team) el = document.querySelector('[data-team="' + CSS.escape(key.team) + '"]');
    else if (key.id) el = document.getElementById(key.id);
    if (el && !el.disabled) el.focus({ preventScroll: true });
  }
  function announce(text) { $('announcer').textContent = text; }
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
          const d = (dx / 6.4) ** 2 + (dy / 9.5) ** 2;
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
          const d = (dx / 7.6) ** 2 + (dy / 6.8) ** 2;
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
      html += '<button type="button" class="house' + (team.alive ? '' : ' out') + '" data-team="' + esc(team.id) +
        '" style="left:' + team.house.x + '%;top:' + team.house.y + '%;--team:' + team.color +
        '" aria-label="' + esc(team.house.name + ', house health ' + Math.round(team.houseHealth) +
        ' of 100. Tap to jump to the ' + team.name + ' card') + '" title="' + esc(team.house.name) +
        ' · house health ' + Math.round(team.houseHealth) + '/100 — tap for team card">' +
        '<span class="houseIcon">' + (burned ? '🔥' : '🏠') + '</span>' +
        '<span class="houseName">' + esc(team.name.split(' ')[0]) + ' ' + Math.round(team.houseHealth) + '</span>' +
        '<span class="houseHp"><span style="width:' + Math.round(team.houseHealth) + '%"></span></span></button>';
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
        '<span class="dotCore">' + (dead ? '✖' : jailed ? '⛓' : esc(initials(agent.name))) + '</span></button>';
    }
    town.innerHTML = html;
  }

  function chartSvg(title, series, opts) {
    const o = opts || {};
    const W = 320; const H = 110; const PADL = 30; const PADR = 8; const PADT = 10; const PADB = 22;
    const allPts = series.flatMap((x) => x.points);
    const maxX = Math.max(24, ...allPts.map((pt) => pt[0]));
    let top = o.maxY != null ? o.maxY : Math.max(1, ...allPts.map((pt) => pt[1]));
    let bottom = Math.min(0, ...allPts.map((pt) => pt[1]));
    if (top === bottom) top = bottom + 1;
    const X = (v) => PADL + v / maxX * (W - PADL - PADR);
    const Y = (v) => PADT + (top - v) / (top - bottom) * (H - PADT - PADB);
    const lines = series.map((x) => {
      if (x.points.length < 2) return '';
      const pts = x.points.map((pt) => X(pt[0]).toFixed(1) + ',' + Y(pt[1]).toFixed(1)).join(' ');
      return '<polyline points="' + pts + '" fill="none" stroke="' + x.color +
        '" stroke-width="2.5" stroke-linejoin="round"/>';
    }).join('');
    // Elimination markers on the alive chart: where a team left town.
    const markers = (o.markers || []).map((m) =>
      '<line x1="' + X(m.x).toFixed(1) + '" y1="' + PADT + '" x2="' + X(m.x).toFixed(1) +
      '" y2="' + (H - PADB) + '" stroke="#e5484d" stroke-dasharray="3 3" stroke-width="1"/>' +
      '<text x="' + (X(m.x) + 2).toFixed(1) + '" y="' + (PADT + 8) + '" class="chartAxis">' + esc(m.label) + '</text>').join('');
    const axes =
      '<line x1="' + PADL + '" y1="' + Y(bottom) + '" x2="' + (W - PADR) + '" y2="' + Y(bottom) + '" class="chartLine"/>' +
      '<line x1="' + PADL + '" y1="' + PADT + '" x2="' + PADL + '" y2="' + Y(bottom) + '" class="chartLine"/>' +
      '<text x="2" y="' + (PADT + 4) + '" class="chartAxis">' + Math.round(top) + '</text>' +
      '<text x="2" y="' + Y(bottom) + '" class="chartAxis">' + Math.round(bottom) + '</text>' +
      [1, 2, 3, 4, 5].map((d) => '<text x="' + X(d * 24).toFixed(1) + '" y="' + (H - 6) +
        '" class="chartAxis" text-anchor="middle">D' + d + '</text>').join('');
    const legend = series.map((x) =>
      '<span class="chartLegend"><span class="dot" style="background:' + x.color + '"></span>' +
      esc(x.label) + ' <b>' + (x.points.length ? x.points[x.points.length - 1][1] : 0) +
      (o.unit ? ' ' + esc(o.unit) : '') + '</b></span>').join('');
    const summary = title + '. ' + series.map((x) => x.label + ' now ' +
      (x.points.length ? x.points[x.points.length - 1][1] : 0) + (o.unit ? ' ' + o.unit : '')).join(', ') + '.';
    return '<div class="chart"><h3>' + esc(title) + (o.unit ? ' (' + esc(o.unit) + ')' : '') + '</h3>' +
      '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(summary) + '">' +
      axes + markers + lines + '</svg>' +
      '<div class="chartLegends">' + legend + '</div></div>';
  }

  function renderCharts() {
    const h = state.history;
    if (h.length < 2) {
      setHtml('charts', 'charts',
        '<p class="sub">Charts appear once the town starts living — alive agents, crimes vs cooperation, team scores.</p>');
      return;
    }
    const elimMarkers = state.teams.filter((t) => t.eliminatedDay)
      .map((t) => ({ x: t.eliminatedDay * 24, label: t.name.split(' ')[0] + ' out' }));
    const tableRows = state.dayLog.map((d) =>
      '<tr><td>Day ' + d.day + '</td><td>' + esc(d.task) + '</td><td>' + esc(d.event || '—') +
      '</td><td>' + d.crimes + '</td><td>' + d.cooperations + '</td><td>' +
      (d.eliminatedTeamId ? esc((state.teams.find((t) => t.id === d.eliminatedTeamId) || {}).name || d.eliminatedTeamId) : '—') +
      '</td></tr>').join('');
    const html =
      chartSvg('Agents alive', [{ label: 'Alive', color: '#2fbf71', points: h.map((pt) => [pt.tick, pt.alive]) }],
        { maxY: 25, unit: 'agents', markers: elimMarkers }) +
      chartSvg('Crimes vs cooperation (cumulative)', [
        { label: 'Crimes', color: '#e5484d', points: h.map((pt) => [pt.tick, pt.crimes]) },
        { label: 'Cooperation', color: '#d4af37', points: h.map((pt) => [pt.tick, pt.cooperations]) },
      ], { unit: 'actions' }) +
      chartSvg('Team day score', state.teams.map((t) => ({
        label: t.name.split(' ')[0], color: t.color,
        points: t.dayScores.map((score, i) => [(i + 1) * 24, Math.round(score)]),
      })), { unit: 'points/day' }) +
      '<details class="chartTable"><summary>Chart data as a table (per day)</summary>' +
      '<div class="tableWrap"><table><thead><tr><th>Day</th><th>Task</th><th>Event</th>' +
      '<th>Crimes</th><th>Cooperation</th><th>Eliminated</th></tr></thead><tbody>' +
      (tableRows || '<tr><td colspan="6">No finished day yet.</td></tr>') +
      '</tbody></table></div></details>';
    setHtml('charts', 'charts', html);
  }

  function render() { preserveFocus(renderInner); }
  function renderInner() {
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
    $('dayProgress').setAttribute('aria-valuenow', Math.round(state.ticksToday / Sim.TICKS_PER_DAY * 100));
    $('totalProgress').setAttribute('aria-valuenow', Math.round(state.tick / (Sim.TICKS_PER_DAY * Sim.TOTAL_DAYS) * 100));
    if (state.day !== announcedDay && state.phase !== 'finished') {
      announcedDay = state.day;
      announce('Day ' + state.day + ': ' + task.title + '. ' +
        state.teams.filter((t) => t.alive).length + ' teams still in town.');
    }
    const aliveTeams = state.teams.filter((t) => t.alive).length;
    const aliveAgents = state.agents.filter((a) => a.status === 'alive').length;
    const deadAgents = state.agents.filter((a) => a.status === 'dead').length;
    const rosterNote = state.rosterWarnings && state.rosterWarnings.length
      ? ' ⚠ ' + state.rosterWarnings.join(' ') : '';
    $('status').textContent = (state.phase === 'finished'
      ? (state.winnerId
        ? 'Town finished. ' + deadAgents + ' agents died. Reset to replay the same seed, or change the seed for a new story.'
        : 'Town finished with NO champion — everyone died. Reset to replay, or change the seed.')
      : state.tick === 0
        ? 'Ready. Press Start living — agents live hour by hour for 5 days. Same seed = same story.'
        : aliveTeams + ' teams in town · ' + aliveAgents + ' agents alive · ' + deadAgents + ' dead.') + rosterNote;
    $('playPause').textContent = timer ? '⏸ Pause' : state.tick === 0 ? '▶ Start living' : '▶ Keep living';
    $('playPause').disabled = state.phase === 'finished';
    $('step').disabled = state.phase === 'finished';
    $('skipTonight').disabled = state.phase === 'finished';
    $('speed').disabled = state.phase === 'finished'; // no speed to change after the end
    $('speed').textContent = 'Speed ' + speed + '×';
    // Screen readers: announce only when paused/finished, not every tick.
    $('log').setAttribute('aria-live', timer ? 'off' : 'polite');

    const winner = state.teams.find((t) => t.id === state.winnerId);
    const finished = state.phase === 'finished';
    $('winner').hidden = !finished;
    if (finished) {
      const board = Sim.agentLeaderboard(state);
      const top = board[0];
      const cardKey = state.seedInput + '|' + (state.winnerId || 'none') + '|' + deadAgents;
      if (rendered.winner !== cardKey) {
        rendered.winner = cardKey;
        $('winner').innerHTML = winner
          ? '<div class="trophy">🏆</div><h2>' + esc(winner.name) + ' wins the town</h2>' +
            '<p class="sub">Result card · seed <b>' + esc(state.seedInput) + '</b> · ' +
            living(winner).length + '/5 agents standing · ' + deadAgents + ' died in town' +
            ' · Crimes ' + winner.crimes + ' · Cooperations ' + winner.cooperations + '</p>' +
            '<p class="sub">⭐ Top agent: <b>' + esc(top.name) + '</b> (' + esc(top.teamName) +
            ', performance ' + top.performance + ')</p>'
          : '<div class="trophy">☠</div><h2>No champion — the town wiped out</h2>' +
            '<p class="sub">Result card · seed <b>' + esc(state.seedInput) + '</b> · ' +
            (state.trialFailed ? 'The Champion Trial failed: the last team did not survive day 5.'
              : 'Every team died before a champion could be crowned.') +
            ' ' + deadAgents + ' agents died in town.</p>';
        $('winner').innerHTML +=
          '<div class="btns center"><button id="copyResult" type="button">📋 Copy result</button>' +
          '<button id="copySeed2" type="button">🔗 Copy seed link</button></div>';
        $('copyResult').addEventListener('click', (e) => copyText(winner
          ? '🏆 ' + winner.name + ' wins VYNTHERYX Agent Town (seed "' + state.seedInput + '") — ' +
            living(winner).length + '/5 standing, ' + deadAgents + ' died, top agent ' + top.name +
            '. Play: ' + seedLink()
          : '☠ No champion in VYNTHERYX Agent Town (seed "' + state.seedInput + '") — everyone died. Play: ' + seedLink(), e.currentTarget));
        $('copySeed2').addEventListener('click', (e) => copyText(seedLink(), e.currentTarget));
      }
      if (winnerShownFor !== cardKey) {
        winnerShownFor = cardKey;
        announce(winner ? winner.name + ' wins the town.' : 'No champion. Everyone died.');
        $('winner').scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    } else { rendered.winner = ''; winnerShownFor = null; }

    setHtml('teams', 'teams', state.teams.map((team) => {
      const agents = teamAgents(team);
      const credits = agents.reduce((s, a) => s + a.credits, 0);
      const badge = state.winnerId === team.id
        ? '<span class="badge win">CHAMPION</span>'
        : team.alive ? '<span class="badge alive">IN TOWN · ' + living(team).length + '/5 alive</span>'
        : '<span class="badge out">OUT · DAY ' + team.eliminatedDay + '</span>';
      return '<article id="team-' + esc(team.id) + '" class="team' + (team.alive ? '' : ' eliminated') + (state.winnerId === team.id ? ' champion' : '') +
        '" style="--team:' + team.color + '">' +
        '<div class="teamHead"><div><div class="teamName">' + esc(team.name) + '</div>' +
        '<div class="motto">' + esc(team.motto) + ' · ' + esc(team.house.name) + ' ' + Math.round(team.houseHealth) + '🏠</div></div>' + badge + '</div>' +
        '<div class="stats"><span>Avg/day <b>' + team.avgDayScore + '</b></span><span>Total <b>' + team.totalScore + '</b></span>' +
        '<span>Credits <b>' + credits + '</b></span>' +
        '<span>Crimes <b>' + team.crimes + '</b></span><span>Coop <b>' + team.cooperations + '</b></span></div>' +
        '<div class="bar" role="meter" aria-label="Average day score" aria-valuemin="0" aria-valuemax="' + Math.round(maxScore()) +
        '" aria-valuenow="' + Math.max(0, Math.round(team.avgDayScore)) + '"><div style="width:' +
        Math.max(0, Math.min(100, team.avgDayScore / maxScore() * 100)) + '%"></div></div>' +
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
        return rank(b) - rank(a) || b.avgDayScore - a.avgDayScore;
      })
      .map((t) => '<tr><td data-label="Team"><span class="dot" style="background:' + t.color + '"></span>' + esc(t.name) + '</td>' +
        '<td data-label="Status">' + (state.winnerId === t.id ? '🏆 Champion' : t.alive ? 'In town' : 'Out day ' + t.eliminatedDay) + '</td>' +
        '<td data-label="Alive">' + living(t).length + '/5</td>' +
        '<td data-label="Avg/day"><b>' + t.avgDayScore + '</b></td>' +
        '<td data-label="Total">' + t.totalScore + ' (' + t.dayScores.length + 'd)</td>' +
        '<td data-label="Crimes">' + t.crimes + '</td><td data-label="Coop">' + t.cooperations + '</td>' +
        '<td data-label="Day scores">' + (t.dayScores.join(' · ') || '—') + '</td></tr>').join(''));

    const board = Sim.agentLeaderboard(state);
    const nameList = (rows) => rows.map((r) => esc(r.name)).join(', ') || '—';
    $('leaderSummary').innerHTML = state.tick < Sim.TICKS_PER_DAY
      ? '<div class="leaderCard"><h3>⏳ Too early</h3><p>Verdicts unlock after day 1. Code Readiness is already visible below — a Season averages the luck over more towns.</p></div>'
      : '<div class="leaderCard good"><h3>✅ Works well</h3><p>' + nameList(board.filter((r) => r.verdict === 'Works well')) + '</p></div>' +
        '<div class="leaderCard bad"><h3>⚠️ Doesn\'t work well</h3><p>' + nameList(board.filter((r) => r.verdict === "Doesn't work well").reverse()) + '</p></div>';
    setHtml('leaderboard', 'leaderboard', board.map((r) => {
      const verdictCls = r.verdict === 'Works well' ? 'good' : r.verdict === 'Middle' ? 'mid' : r.verdict === 'Too early' ? 'early' : 'bad';
      const death = r.status === 'dead' ? '☠ day ' + r.deathDay + ' · ' + esc(r.deathCause || '')
        : r.status === 'eliminated' ? 'Eliminated (' + r.survivedDays + 'd lived)' : 'Alive';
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
        '<td data-label="Survival">' + r.survivedDays + 'd lived · ❤' + Math.round(r.health) + '</td>' +
        '<td data-label="Work">' + r.workCount + '× · ' + Math.round(r.workPoints) + 'pts' +
        '<div class="codeSource">+' + r.creditsEarned + 'cr earned' +
        (r.creditsStolen ? ' · ' + r.creditsStolen + 'cr stolen' : '') + '</div></td>' +
        '<td data-label="Coop">' + r.cooperations + '</td>' +
        '<td data-label="Crimes">' + r.crimes + (r.kills ? ' · ☠' + r.kills + ' kills' : '') +
        (r.caught ? '<div class="codeSource">caught ' + r.caught + '× · jail ' + r.jailHoursServed + 'h · fines ' + r.finesPaid + 'cr</div>' : '') + '</td>' +
        '<td data-label="Death">' + death + '</td></tr>';
    }).join(''));

    const filtered = logFilter === 'all' ? state.log
      : state.log.filter((e) => logFilter === 'crime' ? (e.kind === 'crime' || e.kind === 'guard')
        : logFilter === 'death' ? (e.kind === 'death' || e.kind === 'elimination')
        : e.kind === logFilter);
    const entries = [...filtered].reverse();
    const shownEntries = logShowAll ? entries : entries.slice(0, 60);
    $('logCount').textContent = 'Showing ' + shownEntries.length + ' of ' + entries.length + ' entries' +
      (logFilter !== 'all' ? ' (filtered)' : '') + '.';
    $('logToggle').textContent = logShowAll ? 'Show latest 60' : 'Show all (' + entries.length + ')';
    setHtml('log', 'log', shownEntries.length
      ? shownEntries.map((e) => '<div class="logRow ' + e.kind + '"><span class="logTime">D' + e.day + ' ' +
          Sim.hourLabel(e.hour) + '</span><span>' + esc(e.text) + '</span></div>').join('')
      : '<p class="sub">Nothing here yet for this filter.</p>');

    if (selectedSlug && !$('drawer').hidden) renderDrawer(selectedSlug);
  }

  // --- Agent detail drawer (tap dot / team row / leaderboard row) ---
  function renderDrawer(slug) {
    const agent = state.agents.find((a) => a.slug === slug);
    if (!agent) return;
    const hash = slug + '|' + state.tick + '|' + agent.health + '|' + agent.credits;
    if (drawerHash === hash) return;
    const active = document.activeElement;
    if (drawerHash && drawerHash.split('|')[0] === slug && active &&
        $('drawerBody').contains(active)) return; // reading a link: don't rebuild under focus
    drawerHash = hash;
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
      '<div><h3 id="drawerTitle">' + esc(agent.name) + '</h3><p class="sub small">' + esc(agent.role) + ' · ' +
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
      '<span>Fines <b>' + agent.finesPaid + 'cr</b></span><span>Fine debt <b>' + agent.fineDebt + 'cr</b></span>' +
      '<span>Meals <b>' + agent.meals + '</b></span><span>Well drinks <b>' + agent.drinks + '</b></span>' +
      '<span>Repairs <b>' + agent.repairs + '</b></span><span></span>' +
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
    selectedSlug = slug; selectedSeasonSlug = null; drawerHash = '';
    drawerReturnFocus = document.activeElement;
    $('drawer').hidden = false;
    $('drawerBackdrop').hidden = false;
    renderDrawer(slug);
    $('drawerClose').focus();
  }
  function openSeasonDrawer(slug) {
    // Season rows show SEASON aggregates, never the current town's agent.
    if (!lastSeason) return;
    const r = lastSeason.rows.find((x) => x.slug === slug);
    if (!r) return;
    selectedSeasonSlug = slug; selectedSlug = null; drawerHash = 'season|' + slug;
    drawerReturnFocus = document.activeElement;
    $('drawer').hidden = false;
    $('drawerBackdrop').hidden = false;
    $('drawerBody').innerHTML =
      '<div class="drawerHead"><div><h3 id="drawerTitle">' + esc(r.name) + ' — season</h3>' +
      '<p class="sub small">' + esc(r.role) + ' · ' + r.towns + ' towns · rank #' + r.rank + '</p></div></div>' +
      '<div class="drawerGrid">' +
      '<span>Win rate (alive) <b>' + r.winRate + '%</b></span><span>Avg performance <b>' + r.avgPerformance + '</b></span>' +
      '<span>Avg survival <b>' + r.avgSurvivedDays + 'd</b></span><span>Death rate <b>' + r.deathRate + '%</b></span>' +
      '<span>Avg coop <b>' + r.avgCooperations + '</b></span><span>Avg crimes <b>' + r.avgCrimes + '</b></span>' +
      '<span>Avg work <b>' + r.avgWork + '</b></span><span>Avg caught <b>' + r.avgCaught + '</b></span>' +
      '<span>Code Readiness <b>' + r.code.total + '/100</b></span><span></span></div>' +
      '<p class="sub small">Equal rules: season gaps are averaged luck, not proof of real code quality. ' +
      'Code Readiness is display-only manifest completeness.</p>' +
      '<p class="sub small"><a href="' + esc(r.sourceUrl) + '" target="_blank" rel="noopener">Own code: ' +
      esc(r.sourcePath) + '</a></p>';
    $('drawerClose').focus();
  }
  function closeDrawer() {
    selectedSlug = null; selectedSeasonSlug = null; drawerHash = '';
    $('drawer').hidden = true;
    $('drawerBackdrop').hidden = true;
    if (drawerReturnFocus && document.contains(drawerReturnFocus)) drawerReturnFocus.focus();
    drawerReturnFocus = null;
  }
  document.addEventListener('click', (e) => {
    if (e.target.closest('a')) return;
    const seasonTarget = e.target.closest('[data-season-agent]');
    if (seasonTarget) { openSeasonDrawer(seasonTarget.dataset.seasonAgent); return; }
    const houseTarget = e.target.closest('[data-team]');
    if (houseTarget) {
      const card = document.getElementById('team-' + houseTarget.dataset.team);
      if (card) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    const target = e.target.closest('[data-agent]');
    if (target) openDrawer(target.dataset.agent);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('drawer').hidden) { closeDrawer(); return; }
    if (e.key === 'Tab' && !$('drawer').hidden) {
      const focusables = [...$('drawer').querySelectorAll('button, a[href]')].filter((el) => !el.disabled);
      if (!focusables.length) return;
      const first = focusables[0]; const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      return;
    }
    if ((e.key === 'Enter' || e.key === ' ') && e.target.classList &&
        e.target.classList.contains('agentRow')) {
      e.preventDefault();
      if (e.target.dataset.seasonAgent) openSeasonDrawer(e.target.dataset.seasonAgent);
      else if (e.target.dataset.agent) openDrawer(e.target.dataset.agent);
    }
  });
  $('drawerClose').addEventListener('click', closeDrawer);
  $('drawerBackdrop').addEventListener('click', closeDrawer);

  // --- Season mode (chunked: the page stays responsive, with progress) ---
  function renderSeason(season) {
    lastSeason = season;
    const teamLine = Sim.TEAM_DEFS.map((t) =>
      '<span class="chip"><span class="dot" style="background:' + t.color + '"></span>' +
      esc(t.name.split(' ')[0]) + ' ' + (season.teamWins[t.id] || 0) + ' wins</span>').join(' ');
    $('seasonStatus').innerHTML = season.towns + ' towns · crime share <b>' + season.crimeShare +
      '%</b> of actions · avg deaths/town <b>' + season.avgDeathsPerTown + '</b>' +
      (season.noChampion ? ' · <b>' + season.noChampion + '</b> town(s) had no champion' : '') +
      '<br>' + teamLine +
      '<br>Equal rules: these gaps are averaged luck, not proof of real code quality.';
    $('seasonResults').innerHTML =
      '<div class="tableWrap"><table class="leaderTable seasonTable">' +
      '<thead><tr><th>#</th><th>Agent</th><th>Win rate (alive)</th><th>Avg performance</th><th>Avg survival</th>' +
      '<th>Death rate</th><th>Avg coop</th><th>Avg crimes</th><th>Code Readiness</th></tr></thead><tbody>' +
      season.rows.map((r) => '<tr class="' + (r.rank <= 5 ? 'good' : r.rank > 20 ? 'bad' : '') +
        ' agentRow" data-season-agent="' + esc(r.slug) + '" tabindex="0">' +
        '<td data-label="#">' + r.rank + '</td>' +
        '<td data-label="Agent"><b>' + esc(r.name) + '</b><div class="codeSource">' + esc(r.role) + '</div></td>' +
        '<td data-label="Win rate (alive)"><b>' + r.winRate + '%</b> (' + r.wins + '/' + r.towns + ')</td>' +
        '<td data-label="Avg performance">' + r.avgPerformance + '</td>' +
        '<td data-label="Avg survival">' + r.avgSurvivedDays + 'd</td>' +
        '<td data-label="Death rate">' + r.deathRate + '%</td>' +
        '<td data-label="Avg coop">' + r.avgCooperations + '</td>' +
        '<td data-label="Avg crimes">' + r.avgCrimes + '</td>' +
        '<td data-label="Code Readiness">' + r.code.total + '/100</td></tr>').join('') +
      '</tbody></table></div>' +
      '<p class="legend">More towns = less noise, but with identical stats the ranking is still luck. ' +
      'Code Readiness beside it is display-only manifest completeness — it never changes a town. ' +
      'Tap a row for that agent\'s season card.</p>';
  }
  function runSeasonUi(count) {
    if (seasonRun) return;
    const agg = Sim.createSeason(count, state.seedInput);
    seasonRun = { agg, next: 1, cancelled: false };
    $('season20').disabled = true; $('season100').disabled = true;
    $('seasonCancel').hidden = false;
    $('seasonProgressWrap').hidden = false;
    const stepChunk = () => {
      if (!seasonRun || seasonRun.cancelled) {
        seasonRun = null;
        $('season20').disabled = false; $('season100').disabled = false;
        $('seasonCancel').hidden = true; $('seasonProgressWrap').hidden = true;
        $('seasonStatus').textContent = 'Season cancelled.';
        return;
      }
      const end = Math.min(agg.towns, seasonRun.next + 4); // 5 towns per slice
      for (; seasonRun.next <= end; seasonRun.next++) {
        Sim.addSeasonTown(agg, Sim.runAll(agg.baseSeed + '-season-' + seasonRun.next));
      }
      const pct = Math.round(agg.done / agg.towns * 100);
      $('seasonProgress').style.width = pct + '%';
      $('seasonProgressWrap').setAttribute('aria-valuenow', pct);
      $('seasonStatus').textContent = 'Running season… ' + agg.done + '/' + agg.towns + ' towns';
      if (agg.done < agg.towns) { setTimeout(stepChunk, 0); return; }
      seasonRun = null;
      $('season20').disabled = false; $('season100').disabled = false;
      $('seasonCancel').hidden = true; $('seasonProgressWrap').hidden = true;
      renderSeason(Sim.finishSeason(agg));
    };
    setTimeout(stepChunk, 30);
  }
  $('season20').addEventListener('click', () => runSeasonUi(20));
  $('season100').addEventListener('click', () => runSeasonUi(100));
  $('seasonCancel').addEventListener('click', () => { if (seasonRun) seasonRun.cancelled = true; });

  // --- Controls ---
  // The APPLIED seed (state.seedInput) is the truth for links/results.
  // Editing the box alone changes nothing until Reset/Enter applies it;
  // an empty box means the default seed, shown back in the box.
  function seedLink() {
    const url = new URL(window.location.href);
    url.searchParams.set('seed', state.seedInput);
    return url.toString();
  }
  function syncUrlSeed() {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('seed', state.seedInput);
      window.history.replaceState(null, '', url.toString());
    } catch (e) { /* file:// may refuse history writes; the town still works */ }
  }
  function copyText(text, button) {
    const feedback = (msg) => {
      const el = $('copyFeedback');
      if (el) el.textContent = msg;
      announce(msg);
      if (button) {
        const original = button.textContent;
        button.textContent = '✓ Copied';
        setTimeout(() => { button.textContent = original; }, 1600);
      }
    };
    const fallback = () => {
      // Clipboard API is unavailable on file:// and some mobile browsers:
      // select-from-textarea copy, then show the text if even that fails.
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      ta.remove();
      if (ok) feedback('Copied: ' + text);
      else {
        const el = $('copyFeedback');
        if (el) el.textContent = 'Copy failed — copy manually: ' + text;
        announce('Copy failed. The text is shown on the page to copy manually.');
      }
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => feedback('Copied: ' + text), fallback);
    } else fallback();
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
    $('seed').value = state.seedInput; // empty box -> default seed, visible
    announcedDay = 1;
    for (const k of Object.keys(rendered)) rendered[k] = '';
    syncUrlSeed();
    render();
  }

  $('playPause').addEventListener('click', () => {
    if (timer) { stopTimer(); render(); return; }
    startTimer(); render();
  });
  $('speed').addEventListener('click', () => {
    if (state.phase === 'finished') return;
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
  $('seed').addEventListener('keydown', (e) => { if (e.key === 'Enter') resetTown(); });
  $('seed').addEventListener('input', () => {
    const edited = $('seed').value.trim();
    $('seedHint').textContent = edited && edited !== state.seedInput
      ? 'Seed edited — press Reset / replay (or Enter) to apply. Copy still uses "' + state.seedInput + '".'
      : '';
  });
  $('randomSeed').addEventListener('click', () => {
    $('seed').value = 'town-' + Math.random().toString(36).slice(2, 8);
    resetTown();
  });
  $('copySeed').addEventListener('click', (e) => copyText(seedLink(), e.currentTarget));
  $('logFilter').addEventListener('change', () => { logFilter = $('logFilter').value; rendered.log = ''; render(); });
  $('logToggle').addEventListener('click', () => { logShowAll = !logShowAll; rendered.log = ''; render(); });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && timer) {
      stopTimer();
      render();
      $('status').textContent = 'Paused (tab hidden). Press Keep living to continue.';
    }
  });

  render();
})();
