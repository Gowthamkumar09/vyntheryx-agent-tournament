(function () {
  'use strict';
  const Sim = window.TournamentSim;
  const $ = (id) => document.getElementById(id);
  let state = Sim.createTown($('seed').value);
  let timer = null;
  let speed = 1; // 1x = 1 town hour every 1.2s (a day ≈ 29s). 4x = fast-forward.
  const TICK_MS = { 1: 1200, 4: 300 };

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

  function renderTown() {
    const phase = Sim.dayPhase(state.hour);
    const town = $('town');
    town.dataset.phase = phase;
    const sunLeft = 6 + ((state.hour - 6 + 24) % 24) / 24 * 88;
    const isNight = phase === 'night';
    let html = '<div class="skyBody" style="left:' + sunLeft + '%">' + (isNight ? '🌙' : '☀️') + '</div>';
    for (const [key, zone] of Object.entries(Sim.ZONES)) {
      const icon = { workplace: '🏭', market: '🛒', plaza: '🌳', well: '⛲' }[key];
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
    for (const agent of state.agents) {
      const team = state.teams.find((t) => t.id === agent.teamId);
      const dead = agent.status !== 'alive';
      html += '<div class="dotAgent' + (dead ? ' dead' : '') + '" style="left:' + agent.x + '%;top:' + agent.y +
        '%;--team:' + team.color + '" title="' + esc(agent.name + ' (' + team.name + ') · ' +
        (dead ? agent.status : agent.lastAction + ' · health ' + Math.round(agent.health) +
          ' · energy ' + Math.round(agent.energy) + ' · hunger ' + Math.round(agent.hunger)) +
        ' · code: ' + agent.sourcePath) + '">' +
        (dead ? '✖' : esc(agent.name[0])) + '</div>';
    }
    town.innerHTML = html;
  }

  function render() {
    renderTown();
    const task = Sim.DAY_TASKS[Math.min(state.day, 5) - 1];
    $('clock').textContent = state.phase === 'finished'
      ? '🏁 After 5 days'
      : 'Day ' + state.day + ' of 5 · ' + Sim.hourLabel(state.hour) + ' · ' + Sim.dayPhase(state.hour);
    $('dayTask').textContent = task.title + ' — ' + task.brief;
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
    $('speed').textContent = 'Speed ' + speed + '×';

    const winner = state.teams.find((t) => t.id === state.winnerId);
    $('winner').hidden = !winner;
    if (winner) {
      $('winner').innerHTML = '<div class="trophy">🏆</div><h2>' + esc(winner.name) + ' wins the town</h2>' +
        '<p class="sub">' + esc(winner.motto) + ' · ' + living(winner).length + '/5 agents standing' +
        ' · Total score ' + winner.totalScore + ' · Crimes ' + winner.crimes +
        ' · Cooperations ' + winner.cooperations + '</p>';
    }

    $('teams').innerHTML = state.teams.map((team) => {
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
            return '<div class="agent deadRow"><span>✖ ' + esc(a.name) + '</span>' +
              '<span class="meta">' + (a.status === 'dead'
                ? 'died day ' + a.deathDay + ' · ' + esc(a.deathCause || '')
                : 'eliminated') + '</span></div>' + codeLine;
          }
          return '<div class="agent"><span>' + esc(a.name) +
            ' <span class="action ' + a.lastAction + '">' + a.lastAction + '</span></span>' +
            '<span class="meta">' + a.credits + 'cr</span></div>' + codeLine +
            '<div class="vitals">' +
            vitalBar('❤', a.health, 'hp') +
            vitalBar('⚡', a.energy, 'en') +
            vitalBar('🍞', a.hunger, 'hu', true) +
            '</div>';
        }).join('') + '</article>';
    }).join('');

    $('standings').innerHTML = [...state.teams]
      .sort((a, b) => {
        const rank = (t) => state.winnerId === t.id ? 99 : t.alive ? 50 : t.eliminatedDay;
        return rank(b) - rank(a) || b.totalScore - a.totalScore;
      })
      .map((t) => '<tr><td><span class="dot" style="background:' + t.color + '"></span>' + esc(t.name) + '</td>' +
        '<td>' + (state.winnerId === t.id ? '🏆 Champion' : t.alive ? 'In town' : 'Out day ' + t.eliminatedDay) + '</td>' +
        '<td>' + living(t).length + '/5</td>' +
        '<td><b>' + t.totalScore + '</b></td><td>' + t.crimes + '</td><td>' + t.cooperations + '</td>' +
        '<td>' + (t.dayScores.join(' · ') || '—') + '</td></tr>').join('');

    const board = Sim.agentLeaderboard(state);
    const nameList = (rows) => rows.map((r) => esc(r.name)).join(', ') || '—';
    $('leaderSummary').innerHTML = state.tick < Sim.TICKS_PER_DAY
      ? '<div class="leaderCard"><h3>⏳ Too early</h3><p>Verdicts unlock after day 1. Code IQ is already visible below.</p></div>'
      : '<div class="leaderCard good"><h3>✅ Works well</h3><p>' + nameList(board.slice(0, 5)) + '</p></div>' +
        '<div class="leaderCard bad"><h3>⚠️ Doesn\'t work well</h3><p>' + nameList(board.slice(-5).reverse()) + '</p></div>';
    $('leaderboard').innerHTML = board.map((r) => {
      const verdictCls = r.verdict === 'Works well' ? 'good' : r.verdict === 'Middle' ? 'mid' : r.verdict === 'Too early' ? 'early' : 'bad';
      const death = r.status === 'dead' ? '☠ day ' + r.deathDay + ' · ' + esc(r.deathCause || '')
        : r.status === 'eliminated' ? 'Out day ' + r.survivedDays : 'Alive';
      return '<tr class="' + verdictCls + '"><td>' + r.rank + '</td>' +
        '<td><span class="dot" style="background:' + r.teamColor + '"></span><b>' + esc(r.name) + '</b>' +
        '<div class="codeSource">' + esc(r.role) + ' · ' + esc(r.teamName) + ' · <a href="' + esc(r.sourceUrl) +
        '" target="_blank" rel="noopener">' + esc(r.sourcePath) + '</a></div>' +
        '<div class="codeSource">Tools: ' + esc(r.enabledTools.join(', ') || 'none') + '</div></td>' +
        '<td><span class="verdict ' + verdictCls + '">' + esc(r.verdict) + '</span></td>' +
        '<td><b>' + r.performance + '</b></td>' +
        '<td title="Completeness ' + r.code.completeness + ' · Capabilities ' + r.code.capabilities +
        ' · Tools ' + r.code.tools + ' · Technologies ' + r.code.technologies + ' · Focus ' + r.code.focus +
        '"><b>' + r.code.total + '</b>/100</td>' +
        '<td>' + r.survivedDays + 'd · ❤' + Math.round(r.health) + '</td>' +
        '<td>' + r.workCount + '× · ' + Math.round(r.workPoints) + 'pts<div class="codeSource">+' + r.creditsEarned + 'cr earned</div></td>' +
        '<td>' + r.cooperations + '</td>' +
        '<td>' + r.crimes + (r.kills ? ' · ☠' + r.kills + ' kills' : '') + '</td>' +
        '<td>' + death + '</td></tr>';
    }).join('');

    const entries = [...state.log].reverse().slice(0, 60);
    $('log').innerHTML = entries.length
      ? entries.map((e) => '<div class="logRow ' + e.kind + '"><span class="logTime">D' + e.day + ' ' +
          Sim.hourLabel(e.hour) + '</span><span>' + esc(e.text) + '</span></div>').join('')
      : '<p class="sub">Nothing yet. Press Start living.</p>';
  }

  function stopTimer() { if (timer) { clearInterval(timer); timer = null; } }
  function startTimer() {
    stopTimer();
    timer = setInterval(() => {
      Sim.runTick(state);
      render();
      if (state.phase === 'finished') { stopTimer(); render(); }
    }, TICK_MS[speed]);
  }

  $('playPause').addEventListener('click', () => {
    if (timer) { stopTimer(); render(); return; }
    startTimer(); render();
  });
  $('speed').addEventListener('click', () => {
    speed = speed === 1 ? 4 : 1;
    if (timer) startTimer();
    render();
  });
  $('step').addEventListener('click', () => { stopTimer(); Sim.runTick(state); render(); });
  $('reset').addEventListener('click', () => {
    stopTimer();
    state = Sim.createTown($('seed').value);
    render();
  });
  $('seed').addEventListener('change', () => {
    stopTimer();
    state = Sim.createTown($('seed').value);
    render();
  });

  render();
})();
