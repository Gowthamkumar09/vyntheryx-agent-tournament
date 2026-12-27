(function () {
  'use strict';
  const Sim = window.TournamentSim;
  const $ = (id) => document.getElementById(id);
  let state = Sim.createTournament($('seed').value);
  let timer = null;

  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function teamAgents(team) { return state.agents.filter((a) => a.teamId === team.id); }
  function maxScore() { return Math.max(1, ...state.teams.map((t) => Math.abs(t.totalScore))); }

  function render() {
    $('progressBar').style.width = (state.round / 5 * 100) + '%';
    const alive = state.teams.filter((t) => t.alive).length;
    $('status').textContent = state.phase === 'finished'
      ? 'Tournament finished. Reset to replay the same seed, or change the seed for a new story.'
      : state.round === 0
        ? 'Ready. Same seed = same tournament, every replay.'
        : 'Round ' + state.round + ' of 5 done · ' + alive + ' team' + (alive === 1 ? '' : 's') + ' alive.';
    $('runRound').disabled = state.phase === 'finished';
    $('runRound').textContent = state.round >= 4 ? '▶ Run Champion Trial' : '▶ Run round ' + (state.round + 1);

    const winner = state.teams.find((t) => t.id === state.winnerId);
    $('winner').hidden = !winner;
    if (winner) {
      $('winner').innerHTML = '<div class="trophy">🏆</div><h2>' + esc(winner.name) + ' wins</h2>' +
        '<p class="sub">' + esc(winner.motto) + ' · Total score ' + winner.totalScore +
        ' · Crimes ' + winner.crimes + ' · Cooperations ' + winner.cooperations + '</p>';
    }

    $('teams').innerHTML = state.teams.map((team) => {
      const agents = teamAgents(team);
      const credits = agents.reduce((s, a) => s + a.credits, 0);
      const energy = Math.round(agents.reduce((s, a) => s + a.energy, 0) / agents.length);
      const badge = state.winnerId === team.id
        ? '<span class="badge win">CHAMPION</span>'
        : team.alive ? '<span class="badge alive">ALIVE</span>'
        : '<span class="badge out">OUT · R' + team.eliminatedRound + '</span>';
      return '<article class="team' + (team.alive ? '' : ' eliminated') + (state.winnerId === team.id ? ' champion' : '') +
        '" style="--team:' + team.color + '">' +
        '<div class="teamHead"><div><div class="teamName">' + esc(team.name) + '</div>' +
        '<div class="motto">' + esc(team.motto) + '</div></div>' + badge + '</div>' +
        '<div class="stats"><span>Score <b>' + team.totalScore + '</b></span>' +
        '<span>Credits <b>' + credits + '</b></span><span>Energy <b>' + energy + '</b></span>' +
        '<span>Crimes <b>' + team.crimes + '</b></span><span>Coop <b>' + team.cooperations + '</b></span></div>' +
        '<div class="bar"><div style="width:' + Math.max(2, Math.abs(team.totalScore) / maxScore() * 100) + '%"></div></div>' +
        agents.map((a) =>
          '<div class="agent"><span>' + esc(a.name) + '</span>' +
          '<span class="meta"><span class="action ' + a.lastAction + '">' + a.lastAction + '</span>' +
          ' · ' + a.credits + 'cr · ' + a.energy + '⚡' + (a.crimes ? ' · ' + a.crimes + '✖' : '') + '</span></div>'
        ).join('') + '</article>';
    }).join('');

    $('standings').innerHTML = [...state.teams]
      .sort((a, b) => b.totalScore - a.totalScore)
      .map((t) => '<tr><td><span class="dot" style="background:' + t.color + '"></span>' + esc(t.name) + '</td>' +
        '<td>' + (state.winnerId === t.id ? '🏆 Champion' : t.alive ? 'Alive' : 'Out round ' + t.eliminatedRound) + '</td>' +
        '<td><b>' + t.totalScore + '</b></td><td>' + t.crimes + '</td><td>' + t.cooperations + '</td>' +
        '<td>' + (t.roundScores.join(' · ') || '—') + '</td></tr>').join('');

    $('log').innerHTML = state.log.length ? [...state.log].reverse().map((entry) => {
      const elim = state.teams.find((t) => t.id === entry.eliminatedTeamId);
      return '<article class="roundCard"><h3>Round ' + entry.round + ' — ' + esc(entry.task) + '</h3>' +
        '<p class="brief">' + esc(entry.brief) + '</p>' +
        (elim ? '<p class="elim">Eliminated: ' + esc(elim.name) + '</p>' : '<p>No elimination — Champion Trial.</p>') +
        (entry.events.length ? '<ul>' + entry.events.map((e) => '<li>' + esc(e) + '</li>').join('') + '</ul>' : '') +
        '</article>';
    }).join('') : '<p class="sub">No rounds yet. Press Run round.</p>';
  }

  function stopAuto() { if (timer) { clearInterval(timer); timer = null; $('auto').textContent = 'Auto play'; } }

  $('runRound').addEventListener('click', () => { Sim.runRound(state); render(); });
  $('auto').addEventListener('click', () => {
    if (timer) { stopAuto(); return; }
    $('auto').textContent = '⏸ Pause';
    timer = setInterval(() => {
      Sim.runRound(state); render();
      if (state.phase === 'finished') stopAuto();
    }, 1400);
  });
  $('reset').addEventListener('click', () => {
    stopAuto();
    state = Sim.createTournament($('seed').value);
    render();
  });
  $('seed').addEventListener('change', () => { stopAuto(); state = Sim.createTournament($('seed').value); render(); });

  render();
})();
