'use strict';

const games = {
  watch: { rounds: 60, title: 'Beacon Watch', skill: 'Sustained attention', intro: 'Watch a stream of shapes. Press Space or tap Star only when you see a filled star (★). Keep watching when other shapes appear.', format: '60 symbols', short: 'Catch occasional stars in a continuous stream.' },
  deduction: { rounds: 10, title: 'Clue Chain', skill: 'Deductive reasoning', intro: 'Combine the clues to find the one statement that must be true. The people named in a clue can appear in either order. Tap an answer or press its arrow key.', format: '10 deductions', short: 'Link clues to find what must be true.' },
  gallery: { rounds: 12, title: 'Gallery Shift', skill: 'Visual memory', intro: 'Study the gallery wall. When two paintings trade places, can you spot the swap?', format: '12 self-paced walls', short: 'Spot the paintings that traded places.' },
  attention: { rounds: 24, title: 'Signal Switch', skill: 'Selective attention', intro: 'Use the four arrow keys. Follow the center arrow, follow the outer arrows, or reverse the center arrow according to the cue.', format: '24 signals', short: 'Follow the cue and tune out distractions.' },
  numbers: { title: 'Sum Theory', skill: 'Mental arithmetic', intro: 'Use ← for left higher, → for right higher, or ↓ for equal. Answer as many comparisons as you can in one minute.', format: '60 seconds', short: 'Find the greater value at a glance.' },
  route: { rounds: 10, title: 'Route Recall', skill: 'Sequence memory', intro: 'Study the route from left to right. Hide it, then enter each turn in order with the arrow keys or direction buttons.', format: '10 routes', short: 'Retrace a route from memory.' },
  shape: { rounds: 12, title: 'Shape Turn', skill: 'Spatial reasoning', intro: 'Imagine turning the first shape to face the second. Press ← if rotation alone can match it, or → if you would also need a mirror.', format: '12 shape pairs', short: 'Tell a rotation from a reflection.' },
  pattern: { rounds: 10, title: 'Pattern Step', skill: 'Number patterns', intro: 'Find the rule and choose the next number. Higher levels can weave together two sequences or use earlier terms to build the next one. Use the labeled arrow keys or tap an answer.', format: '10 patterns', short: 'Find the next number in the sequence.' },
  words: { rounds: 10, title: 'Word Sort', skill: 'Verbal classification', intro: 'Read the category and choose the word that belongs. Use the labeled arrow key or tap your choice.', format: '10 word pairs', short: 'Match a word to its category.' },
  pairs: { rounds: 4, title: 'Memory Postcards', skill: 'Associative memory', intro: 'Picture objects in a set of locations. Recall each object from its location, then revisit the game after at least 24 hours for a delayed test.', format: 'one recall set', short: 'Remember what you left where, even on a later visit.' },
  backspan: { rounds: 8, title: 'Reverse Span', skill: 'Working memory', intro: 'Study a sequence of digits. Hide it and enter the digits in reverse order. The sequence length adjusts to your answers.', format: '8 sequences', short: 'Hold a sequence in mind and reverse it.' },
  choice: { rounds: 16, title: 'Choice Flash', skill: 'Choice response speed', intro: 'Wait for the cue and press the key or button matching its center arrow. Aim for accuracy first. Your median time uses correct scored responses.', format: '16 signals', short: 'Respond to an unpredictable left or right cue.' },
  ...extraGames
};
const art = { wave:'The Great Wave', pearl:'Girl with a Pearl Earring', sun:'Sunflowers', apples:'The Basket of Apples', park:'A Sunday on La Grande Jatte', night:'The Starry Night', scream:'The Scream', wanderer:'Wanderer above the Sea of Fog', gothic:'American Gothic', sleeping:'The Sleeping Gypsy', temeraire:'The Fighting Temeraire' };
const main = document.querySelector('main');
const dialog = document.querySelector('dialog');
const game = document.querySelector('#game');
const historyKey = 'brainex.sessions.v1';
let dashboardLevel = 2;
let dashboardMetric = 'accuracy';
let dashboardGame = '';
const seconds = 60;
const arrows = ['↑', '→', '↓', '←'];
const keys = ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'];
const rules = ['Follow the center', 'Follow the outer arrows', 'Reverse the center'];
let session;
let timer;

let snapshot;
let playerToken;
let refreshVersion = 0;
let rolloverTimer;
const pendingPrefix = 'brainex.pending.';
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

function randomKey(bytes) {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), n => n.toString(16).padStart(2,'0')).join('');
}

async function api(path, body) {
  const headers = {Authorization: 'Bearer '+playerToken};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch('/api/'+path, {
    method: body === undefined ? 'GET' : 'POST', headers, body: JSON.stringify(body), cache: 'no-store'
  });
  if (!response.ok) throw new Error('Score service unavailable');
  return response.json();
}

async function refresh() {
  const version = ++refreshVersion;
  const next = await api('state?zone='+encodeURIComponent(zone));
  if (version !== refreshVersion) return;
  snapshot = next;
  render();
  clearTimeout(rolloverTimer);
  const midnight = new Date();
  midnight.setHours(24,0,0,100);
  const nextChange = Math.min(midnight-Date.now(), next.recallWaitMs || Infinity);
  rolloverTimer = setTimeout(load, Math.max(1000,nextChange));
}

function validLegacy(r) {
  return r && Object.hasOwn(games,r.id) && Number.isInteger(r.score) && r.score >= 0 &&
    Number.isInteger(r.total ?? 5) && r.score <= (r.total ?? 5) && Number.isSafeInteger(r.time);
}

async function load() {
  try {
    const preferred = Number(localStorage.getItem('brainex.minutes'));
    if (durations.includes(preferred)) minutes = preferred;
    playerToken = localStorage.getItem('brainex.player');
    if (!playerToken) {
      playerToken = randomKey(32);
      localStorage.setItem('brainex.player',playerToken);
    }
    const original = localStorage.getItem(historyKey);
    if (original !== null) {
      const legacy = JSON.parse(original);
      if (!Array.isArray(legacy)) throw new Error('Unreadable history');
      for (let i=0;i<legacy.length;i+=200) {
        const batch = legacy.slice(i,i+200).map((r,j) => ({...r,index:i+j})).filter(validLegacy);
        if (batch.length) await api('import',batch);
      }
      if (localStorage.getItem(historyKey) === original) localStorage.removeItem(historyKey);
    }
    for (const key of Object.keys(localStorage).filter(k => k.startsWith(pendingPrefix))) {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      await api('results',JSON.parse(raw));
      localStorage.removeItem(key);
    }
    await refresh();
  } catch {
    main.innerHTML = '<h1>Training room unavailable</h1><p>Check your connection and that browser storage is enabled. Your saved results can be retried.</p><button class="primary" data-load>Try again</button>';
  }
}

function thumbnail(id) {
  if (extraGames[id]) return '<div class="digits">'+extraGames[id].tiles.map(tile => '<b>'+tile+'</b>').join('')+'</div>';
  if (id === 'watch') return '<div class="signals"><b>◆</b><b>★</b><b>●</b></div>';
  if (id === 'deduction') return '<div class="digits"><b>A</b><b>≺</b><b>B</b></div>';
  if (id === 'gallery') return '<img class="small-frame first" src="assets/park.webp" alt=""><img class="small-frame second" src="assets/wave.webp" alt="">';
  if (id === 'attention') return '<div class="signals"><b>←</b><b>→</b><b>←</b></div>';
  if (id === 'route') return '<div class="route-strip"><b>↑</b><b>→</b><b>↓</b></div>';
  if (id === 'shape') return '<div class="shape-pair miniature">'+shapeGrid(shapeCells(0,0,false))+shapeGrid(shapeCells(0,1,false))+'</div>';
  if (id === 'pairs') return '<div class="postcard-stack"><div class="photo-card"><img src="assets/wave.webp" alt=""></div><div class="mail-card"><i class="stamp"></i><i class="postmark"></i><i class="address-lines"></i></div></div>';
  if (id === 'backspan') return '<div class="digits"><b>5</b><b>2</b><b>8</b></div>';
  if (id === 'choice') return '<div class="signals"><b>←</b><b>→</b></div>';
  if (id === 'words') return '<div class="sort-cards"><span class="sort-card oak"><i></i><b>Oak</b></span><span class="sort-card finch"><i>♫</i><b>Oboe</b></span></div>';
  if (id === 'pattern') return '<div class="digits"><b>3</b><b>6</b><b>?</b></div>';
  return '<div class="digits"><b>4</b><b>+</b><b>7</b></div>';
}
function cards() {
  return '<div class="cards">'+Object.entries(games).map(([id,g]) =>
    `<button class="card" data-start="${id}"><div class="thumb ${id}" aria-hidden="true">${thumbnail(id)}</div><div class="card-body"><span class="tag">${g.skill}</span><h3>${g.title}</h3><p>${g.short}</p><span class="launch" aria-hidden="true">↗</span></div></button>`).join('')+'</div>';
}
function accuracy(record) {
  const attempts = record.total ?? 5;
  return attempts ? Math.round(100 * record.score / attempts) : null;
}

function performanceNote(previous,latest) {
  if (latest.id === 'watch' && latest.watchLevels) return watchFeedback(latest.watchLevels);
  const pct = accuracy(latest);
  if (pct === null) return 'The timer ended before your first answer. Use the warm-ups to practice the three keys before starting the clock.';
  const total = latest.total ?? 5;
  let note = `You answered ${latest.score} of ${total} correctly (${pct}%).`;
  if (latest.recallMode) note += ' This was '+latest.recallMode.toLowerCase()+' recall.';
  if (previous && !latest.nextLevel && latest.id !== 'pairs') {
    const delta = pct - accuracy(previous);
    note += delta ? ` That’s ${Math.abs(delta)} percentage point${Math.abs(delta)===1?'':'s'} ${delta>0?'above':'below'} your previous ${games[latest.id].title} session.` :
      ' Your accuracy matched your previous session of this game.';
  }
  if (['attention','choice'].includes(latest.id) && Number.isFinite(latest.medianMs))
    note += ` Your median correct response took ${latest.medianMs} ms.`;
  if (latest.id === 'numbers' && latest.total !== undefined)
    note += ` You completed ${latest.score} correct comparisons in one minute.`;
  if (latest.score < total) {
    const tips = {
      gallery:'On the next wall, try naming the paintings row by row before the swap.',
      attention:'Read the rule before choosing an arrow, especially when the banner changes.',
      numbers:'Compare the tens first, then check the units before choosing a side.',
      route:'Try grouping the turns into pairs as you study the next route.',
      shape:'Pick one corner and follow its neighbors as you mentally turn the shape.',
      pattern:'Try writing the gaps between terms. If they do not repeat, compare the odd and even positions or combine the last two terms.',
      pairs:'Make a vivid image linking the object to the location. Try again on a later visit.',
      backspan:'Group the digits into pairs before reversing their order.',
      choice:'Wait for the cue and compare results using the same device and input method.',
      deduction:'Put the clues in order, then follow the links between the people in each answer.',
      words:'Read the category first, then check each word against it.'
    };
    note += ' '+(tips[latest.id] ?? games[latest.id].short);
  }
  return note;
}

function renderDashboard() {
  const stats = snapshot.dashboard[dashboardGame];
  const filtered = stats.recent.slice().reverse();
  const latest = filtered.at(-1);
  const {correct, attempts} = stats;
  const options = Object.entries(games).map(([id,g]) =>
    `<option value="${id}" ${id===dashboardGame?'selected':''}>${g.title}</option>`).join('');
  const title = dashboardGame ? games[dashboardGame].title : 'All games';
  const best = stats.best === null ? '—' : stats.best+'%';
  main.innerHTML = `<div class="dashboard-heading"><h1>Dashboard</h1><label>Game <select id="game-filter"><option value="">All games</option>${options}</select></label></div>
    <div class="stats dashboard-stats"><div class="stat">Sessions<strong>${stats.count}</strong></div>
    <div class="stat">Overall accuracy<strong>${attempts ? Math.round(100*correct/attempts)+'%' : '—'}</strong></div>
    <div class="stat">Best accuracy<strong>${best}</strong></div><div class="stat">Day streak<strong>${stats.streak}</strong></div></div>`;
  if (!latest) {
    main.insertAdjacentHTML('beforeend', `<div class="dashboard-primary"><div class="dashboard-panel"><h2>Your first result</h2>
      <p>Complete a scored session${dashboardGame?' of '+title:''} to see your accuracy, history, and feedback here.</p>
      ${dashboardGame ? '<button class="primary game-btn" data-start="'+dashboardGame+'">Play '+title+'</button>' : '<a class="link" href="#library">Choose a game →</a>'}</div><section class="dashboard-panel" id="comparison-panel"></section></div>`);
    renderBenchmark();
    return;
  }
  const gameStats = snapshot.dashboard[latest.id];
  main.insertAdjacentHTML('beforeend',`<div class="dashboard-primary"><section class="dashboard-panel" id="personal-panel"></section><section class="dashboard-panel" id="comparison-panel"></section></div>
    <section class="dashboard-panel feedback-panel"><span class="tag">Latest · ${games[latest.id].title}</span><h2>Performance feedback</h2>
    <p>${performanceNote(gameStats.previous,latest)}</p><button class="secondary" data-start="${latest.id}">Practice again →</button></section>
    <div class="section-head"><h2>Recent sessions</h2></div>${filtered.slice(-12).reverse().map(r =>
    `<div class="record"><span>${games[r.id].title}${r.recallMode ? ' · '+r.recallMode+' recall' : ''}<br><small class="quiet">${new Date(r.time).toLocaleString([], {month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'})}</small></span><b>${r.score} / ${r.total ?? 5}</b></div>`).join('')}`);
  main.querySelector('.dashboard-primary').after(main.querySelector('.dashboard-stats'));
  renderBenchmark();
  loadTimeline(latest);
}
main.addEventListener('change',e => {
  if (e.target.id === 'game-filter') {
    dashboardGame = e.target.value;
    renderDashboard();
    main.querySelector('#game-filter').focus();
  }
});

const durations = [10,20,30];
let minutes = 20;

function playTime(ms) {
  const seconds = Math.floor(ms/1000);
  return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
}

function nextDaily(offset = 0) {
  if (snapshot.activeMs >= minutes*60000) return null;
  return snapshot.rotation[(snapshot.played+offset)%snapshot.rotation.length];
}

function render() {
  const route = ['library','progress'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'training';
  if (!snapshot) return;
  document.querySelector('#days').textContent = snapshot.dashboard[''].streak;
  document.querySelectorAll('nav a').forEach(a => {
    const active = a.hash === '#'+route;
    a.classList.toggle('active',active);
    if (active) a.setAttribute('aria-current','page'); else a.removeAttribute('aria-current');
  });
  const date = new Date().toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric'});
  if (route === 'training') {
    const next = nextDaily();
    const options = durations.map(m => `<button data-minutes="${m}" aria-pressed="${m===minutes}">${m} min</button>`).join('');
    const steps = next ? [0,1,2].map(i => `<li>${games[nextDaily(i)].title}</li>`).join('') : '';
    main.innerHTML = `<div class="eye">${date}</div><h1>The Training Room</h1><section class="hero" aria-labelledby="feature-title"><div class="copy"><div class="meta">Daily training · ${snapshot.played} ${snapshot.played===1?'game':'games'} saved</div>
      <h2 id="feature-title">Today’s <em>session</em></h2>
      <div class="durations" role="group" aria-label="Daily goal">${options}</div>
      <progress value="${Math.min(snapshot.activeMs,minutes*60000)}" max="${minutes*60000}" aria-label="Daily progress"></progress>
      <div>${playTime(snapshot.activeMs)} of ${minutes}:00 played</div>
      ${next ? `<p>Only scored play counts. Finish each game to save your time.</p>
        <div class="meta">Up next</div>
        <ol class="daily-plan">${steps}</ol>
        <button class="primary" data-daily>${snapshot.played?'Resume':'Start'} daily session →</button>` :
        '<p>Daily goal reached. A new rotation arrives tomorrow.</p>'}
      ${snapshot.recall && next !== 'pairs' ? '<p><button class="secondary" data-start="pairs">Review earlier Memory Postcards</button></p>' : ''}
      </div><div class="wall" role="img" aria-label="A gallery wall displaying The Great Wave, Girl with a Pearl Earring, and Sunflowers"><img class="frame a" src="assets/wave.webp" alt=""><img class="frame b" src="assets/pearl.webp" alt=""><img class="frame c" src="assets/sun.webp" alt=""><i class="plate p1"></i><i class="plate p2"></i></div></section><section><div class="section-head"><h2>Game library</h2><a class="link" href="#library">View all games <span>↗</span></a></div>${cards()}</section>`;
  } else if (route === 'library') {
    main.innerHTML = '<div class="eye">'+Object.keys(games).length+' games</div><h1>Game Library</h1>'+cards();
  } else {
    renderDashboard();
  }
  document.title = {training:'Training Room',library:'Game Library',progress:'Dashboard'}[route]+' · Brainex.fit';
}
function shuffle(items) {
  const list = [...items];
  for (let i=list.length-1;i>0;i--) {
    const j = Math.floor(Math.random()*(i+1));
    [list[i],list[j]] = [list[j],list[i]];
  }
  return list;
}
function dailyClock() {
  if (!session?.day || session.activeSince == null) return;
  const now = performance.now();
  session.activeMs += now-session.activeSince;
  session.activeSince = now;
  const display = game.querySelector('#daily-time');
  const elapsed = session.baseMs + session.activeMs;
  if (display) display.textContent = elapsed >= minutes*60000 ? 'Goal reached · Finish this game' :
    playTime(elapsed)+' / '+minutes+':00';
}

function resetIdleTimer() {
  if (session?.activeSince == null || ['watch','numbers'].includes(session.id)) return;
  clearTimeout(session.idleTimer);
  session.idleTimer = setTimeout(pauseDaily,60000);
}

game.addEventListener('click',resetIdleTimer);
document.addEventListener('keydown',resetIdleTimer);

function stopDaily() {
  dailyClock();
  session.activeSince = null;
  clearInterval(session.dailyTimer);
  clearTimeout(session.idleTimer);
}

function resumeDaily() {
  if (!session.day || session.warmup || session.activeSince != null) return;
  session.activeSince = performance.now();
  resetIdleTimer();
  session.dailyTimer = setInterval(dailyClock,250);
  dailyClock();
}

function pauseDaily() {
  if (!dialog.open || session?.activeSince == null) return;
  stopDaily();
  if (session.id === 'watch') return watchPause();
  if (session.id === 'choice') return speedPause();
  session.pausedAt = performance.now();
  if (session.deadline) clearInterval(session.clock);
  game.hidden = true;
  dialog.insertAdjacentHTML('beforeend','<div id="break"><h2>Daily training paused</h2>'+button('Resume','resume')+'</div>');
  dialog.querySelector('#break button').focus();
}

dialog.addEventListener('click',e => {
  if (!e.target.closest('#break button')) return;
  const gap = performance.now()-session.pausedAt;
  session.pausedAt = null;
  dialog.querySelector('#break').remove();
  game.hidden = false;
  if (session.started != null) session.started += gap;
  if (session.deadline) {
    session.deadline += gap;
    session.clock = setInterval(tick,200);
  }
  resumeDaily();
  game.querySelector('input, .game-btn')?.focus();
});

function shell(label,title,body) {
  game.innerHTML = `<div class="game-top"><span class="eye">${label}</span><button class="close" data-action="close" aria-label="Close practice">×</button></div><h2 class="game-title" id="game-title">${title}</h2>${body}`;
  if (session.activeSince != null) {
    const clock = session.id === 'time' ? 'Daily training' : '<span id="daily-time"></span>';
    game.insertAdjacentHTML('afterbegin',`<div class="daily-clock">${clock}${button('Pause','pause',false)}</div>`);
    dailyClock();
  }
  dialog.setAttribute('aria-labelledby','game-title');
}
function button(label,action,primary=true) {
  return `<button class="${primary?'primary game-btn':'secondary'}" data-action="${action}">${label}</button>`;
}
function signalDeck() {
  const trials = [];
  for (const rule of rules) {
    for (let center = 0; center < arrows.length; center++) {
      for (const conflict of [false, true]) {
        const outer = conflict ? (center + 1 + Math.floor(Math.random() * 3)) % 4 : center;
        trials.push({ rule, center, outer });
      }
    }
  }
  return shuffle(trials);
}

function start(id, day = null) {
  clearTimers();
  session = {
    id, day, activeMs: 0, baseMs: snapshot.activeMs, warmup: true, answered: 0, score: 0, times: [], walls: [],
    level: 1, run: 0, bins: Array.from({length:4}, () => ({correct:0, attempts:0, times:[]})),
    usage: {}, pairs: [], signals: id === 'attention' ? signalDeck() : []
  };
  if (id === 'watch') {
    session.stream = watchDeck();
    session.bins.forEach(bin => Object.assign(bin,{targets:0,hits:0}));
  }
  shell(games[id].skill, games[id].title, `<p class="game-text">${games[id].intro}</p>
    ${id === 'pairs' && snapshot.recall ? '<p class="game-text">A set from an earlier visit is ready. After the warm-ups you’ll recall it without studying it again.</p>' : ''}
    <p class="game-text">Two unscored warm-ups, then ${games[id].format.toLowerCase()}. ${id === 'pairs' ? 'Your recall score sets the size of your next new deck.' : id === 'watch' ? 'Two detected stars speed up the stream. A missed star or false alarm slows it down.' : 'Two correct answers in a row raise the level. A miss lowers it.'}</p>
    ${button('Begin warm-up →', 'begin')}`);
  if (!dialog.open) dialog.showModal();
  game.querySelector('[data-action=begin]').focus();
}

function label() {
  if (session.warmup) return 'Warm-up ' + (session.answered + 1) + ' of 2 · Unscored';
  const suffix = ' · Level '+session.level;
  if (session.id === 'numbers') return 'Sum Theory · <span id="clock"></span>'+suffix;
  const limit = session.id === 'pairs' ? session.level+2 : games[session.id].rounds;
  return 'Round ' + (session.answered + 1) + ' of ' + limit + suffix;
}

function makeWall() {
  const size = session.warmup ? 4 : [4,6,8,9][session.level-1];
  // Break exposure-count ties at random, then randomize the selected paintings' positions.
  const candidates = shuffle(Object.keys(art)).sort((a,b) => (session.usage[a] || 0) - (session.usage[b] || 0));
  const original = shuffle(candidates.slice(0,size));
  original.forEach(id => { session.usage[id] = (session.usage[id] || 0) + 1; });
  if (!session.pairs.length || session.wall?.original.length !== size) {
    const pairs = [];
    for (let a = 0; a < size; a++) {
      for (let b = a + 1; b < size; b++) pairs.push([a,b]);
    }
    session.pairs = shuffle(pairs);
  }
  const pair = session.pairs.pop();
  const [a,b] = pair;
  const changed = [...original];
  [changed[a], changed[b]] = [changed[b], changed[a]];
  session.wall = { original, changed, pair };
  session.selected = [];
}

function board(order, reviewing = false) {
  const pick = session.phase === 'pick';
  return '<div class="board"'+(order.length === 4 ? ' style="grid-template-columns:repeat(2,1fr);max-width:445px"' : '')+'>'+order.map((id,i) => {
    const marked = reviewing && session.wall.pair.includes(i);
    return `<button class="tile${marked ? ' answer' : ''}" data-tile="${i}" ${pick ? 'aria-pressed="false"' : 'disabled'} aria-label="Position ${i+1}, ${art[id]}"><img src="assets/${id}.webp" alt=""></button>`;
  }).join('')+'</div>';
}

function showWall(phase) {
  session.phase = phase;
  const study = phase === 'study';
  shell(label(), study ? 'Study the wall' : 'Find the swap',
    `<p class="game-text">${study ? 'Remember where each painting hangs. Continue when you’re ready.' : 'Select the two paintings that changed places.'}</p>
    ${board(study ? session.wall.original : session.wall.changed)}
    ${study ? button('Ready for the swap →','swap') : ''}`);
  game.querySelector(study ? '[data-action=swap]' : '.tile').focus({preventScroll:true});
}

function startRoute() {
  const length = session.warmup ? 3 : 2 + session.level;
  session.route = Array.from({length}, () => Math.floor(Math.random()*4));
  session.steps = [];
  showRoute(true);
}

function showRoute(study) {
  session.phase = study ? 'study' : 'choose';
  const steps = session.route.map((direction,i) => {
    const entered = session.steps[i];
    const glyph = study ? arrows[direction] : entered === undefined ? '·' : arrows[entered];
    return `<b>${glyph}</b>`;
  }).join('');
  const controls = study ? button('Hide route and recall →','recall') :
    keys.map((key,i) => button(arrows[i]+' '+key.slice(5),key)).join('');
  shell(label(), study ? 'Study the route' : 'Retrace the route',
    `<p class="game-text">${study ? 'Read from left to right. Hide the route when you’re ready.' : 'Enter turn '+(session.steps.length+1)+' of '+session.route.length+'.'}</p>
    <div class="route-strip route-board">${steps}</div><div class="actions">${controls}</div>`);
  if (study) game.querySelector('[data-action=recall]').focus({preventScroll:true});
}

function answerDirection(key) {
  if (session.id === 'maze') return mazeMove(keys.indexOf(key));
  if (session.phase === 'waiting') {
    clearTimeout(timer);
    return submit(false);
  }
  if (session.id !== 'route') return submit(key === session.answer);
  session.steps.push(keys.indexOf(key));
  if (session.steps.length === session.route.length) {
    submit(session.steps.every((step,i) => step === session.route[i]));
  } else showRoute(false);
}

// Each tile arrangement is distinguishable from its mirror under all four rotations.
const silhouettes = [
  ['011','110','010'], ['100','100','110'], ['110','011','000'],
  ['110','110','100'], ['100','100','111','001']
];

function shapeCells(index,turns,mirror) {
  let points = silhouettes[index].flatMap((row,y) =>
    [...row].flatMap((cell,x) => cell === '1' ? [[mirror ? -x : x,y]] : []));
  for (let t=0;t<turns;t++) points = points.map(([x,y]) => [-y,x]);
  const xs = points.map(([x]) => x), ys = points.map(([,y]) => y);
  const left = Math.min(...xs), top = Math.min(...ys);
  const xOffset = Math.floor((4 - (Math.max(...xs)-left+1))/2);
  const yOffset = Math.floor((4 - (Math.max(...ys)-top+1))/2);
  return points.map(([x,y]) => (y-top+yOffset)*4 + x-left+xOffset);
}

function shapeGrid(cells) {
  const rows = Array.from({length:4},(_,y) =>
    Array.from({length:4},(_,x) => cells.includes(y*4+x) ? 'filled' : 'empty').join(', '));
  return `<div class="shape-grid" role="img" aria-label="Shape rows: ${rows.join('. ')}">${Array.from({length:16},(_,i) =>
    '<i class="'+(cells.includes(i) ? 'filled' : '')+'"></i>').join('')}</div>`;
}

function startShape() {
  if (session.warmup) session.mirror = session.answered === 1;
  else {
    if (!session.shapeTrials) session.shapeTrials = shuffle(Array.from({length:games.shape.rounds},(_,i) => i%2===0));
    session.mirror = session.shapeTrials[session.answered];
  }
  const pool = session.level < 3 ? [1,2] : [0,3,4];
  const index = pool[Math.floor(Math.random()*pool.length)];
  const first = Math.floor(Math.random()*4);
  const turns = [0,1,1,1+Math.floor(Math.random()*3)];
  const turn = turns[session.level-1];
  const second = (first + turn) % 4;
  session.answer = session.mirror ? 'ArrowRight' : 'ArrowLeft';
  session.phase = 'choose';
  const pair = shapeGrid(shapeCells(index,first,false))+shapeGrid(shapeCells(index,second,session.mirror));
  shell(label(), 'Shape Turn', `<p class="game-text">Can you rotate the first shape to match the second, or does it need a mirror?</p>
    <div class="shape-pair">${pair}</div><div class="actions">${button('← Rotation','ArrowLeft')}${button('→ Mirror','ArrowRight')}</div>`);
}

const wordGroups = {
  Trees: ['birch','cedar','maple','willow','spruce','elm'],
  Fabrics: ['linen','denim','velvet','silk','tweed','muslin'],
  Instruments: ['oboe','harp','violin','flute','cello','tuba'],
  Metals: ['copper','silver','iron','zinc','tin','nickel'],
  Birds: ['heron','wren','robin','finch','swift','raven'],
  Planets: ['Mars','Venus','Jupiter','Saturn','Neptune','Uranus']
};

const patternTiers = [
  ['count up','count down','scale up','scale down'],
  ['alternating steps','growing steps','alternating operations'],
  ['interleaved counts','sum of two','three-step cycle','zigzag'],
  ['interleaved accelerating','adjusted recurrence','paired gaps','accelerating gaps']
];

function patternInt(min,max) {
  return min + Math.floor(Math.random()*(max-min+1));
}

function generatePattern(rule) {
  const start = patternInt(2,11);
  const step = patternInt(2,5);
  const other = step + patternInt(1,4);
  const sign = Math.random()<0.5 ? -1 : 1;
  const phase = patternInt(0,1);
  const terms = [start];
  // Length includes the answer; show at least two full cycles for periodic rules.
  function extend(length,next) {
    while (terms.length < length) {
      const i = terms.length;
      terms.push(next(terms[i-1],i));
    }
  }
  switch (rule) {
    case 'count up':
      extend(5, n => n+step);
      break;
    case 'count down':
      terms[0] += step*4;
      extend(5, n => n-step);
      break;
    case 'scale up':
    case 'scale down': {
      const factor = patternInt(2,3);
      extend(5, n => n*factor);
      if (rule === 'scale down') terms.reverse();
      break;
    }
    case 'alternating steps':
      extend(7,(n,i) => n + ((i+phase)%2 ? step : sign*other));
      break;
    case 'growing steps':
      extend(6,(n,i) => n + sign*(step+i));
      break;
    case 'alternating operations':
      extend(7,(n,i) => (i+phase)%2 ? n*2 : n+other);
      break;
    case 'interleaved counts':
      terms.push(start+other*3);
      extend(8,(_,i) => terms[i-2]+(i%2 ? step : -other));
      break;
    case 'sum of two':
    case 'adjusted recurrence': {
      const adjustment = rule==='sum of two' ? 0 : sign*step;
      terms.push(start+other);
      extend(7,(n,i) => n+terms[i-2]+adjustment);
      break;
    }
    case 'three-step cycle': {
      const cycle = shuffle([step,-other,step+other]);
      extend(8,(n,i) => n+cycle[(i-1)%3]);
      break;
    }
    case 'zigzag':
      extend(7,(n,i) => n+sign*(i%2 ? 1 : -1)*(step+i));
      break;
    case 'interleaved accelerating':
      terms.push(start+other);
      extend(9,(_,i) => terms[i-2]+(i%2 ? -other : step*(i/2)));
      break;
    case 'paired gaps':
      extend(9,(n,i) => n + (i%2 ? step+Math.floor(i/2) : -other-Math.floor((i-1)/2)));
      break;
    case 'accelerating gaps': {
      let gap = other;
      extend(7,(n,i) => {
        const value = n+sign*gap;
        gap += step+i;
        return value;
      });
      break;
    }
    default:
      throw new Error('Unknown sequence rule');
  }
  const answer = terms.pop();
  const last = terms.at(-1), previous = terms.at(-2);
  const gap = last-previous, previousGap = previous-terms.at(-3);
  const candidates = shuffle([last+gap,last+previousGap,last+previous,last+2*gap-previousGap,
    answer+Math.abs(gap || step),answer-Math.abs(gap || step)]);
  // Nearby alternatives cover coincidences such as a repeated difference.
  const alternatives = [...new Set([...candidates,answer+1,answer-1,answer+2])].filter(n => n!==answer);
  return {terms,answer,alternatives};
}

function patternRound() {
  session.patternDecks ??= {};
  const level = session.level;
  let deck = session.patternDecks[level];
  if (!deck?.length) {
    deck = shuffle(patternTiers[level-1]);
    if (deck.at(-1) === session.lastPattern) [deck[0],deck[deck.length-1]] = [deck.at(-1),deck[0]];
    session.patternDecks[level] = deck;
  }
  session.lastPattern = deck.pop();
  const {terms,answer,alternatives} = generatePattern(session.lastPattern);
  const options = shuffle([answer,...alternatives.slice(0,Math.min(level,3))]);
  const controls = ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'];
  session.phase = 'choose';
  session.answer = controls[options.indexOf(answer)];
  shell(label(),games.pattern.title,`<p class="game-text">Which number comes next?</p><div class="puzzle choice-puzzle">${terms.join(' · ')} · ?</div>
    <div class="actions">${options.map((n,i) => button(arrows[keys.indexOf(controls[i])]+' '+n,controls[i])).join('')}</div>`);
}

function wordRound() {
  const pick = items => items[Math.floor(Math.random()*items.length)];
  if (!session.wordDeck?.length) session.wordDeck = shuffle(Object.keys(wordGroups));
  const category = session.wordDeck.pop();
  const right = pick(wordGroups[category]);
  const others = shuffle(Object.keys(wordGroups).filter(name => name !== category));
  const size = Math.min(4,session.level+1);
  const reverse = session.level === 4;
  const alternatives = reverse ? shuffle(wordGroups[category]).slice(0,size-1) : others.slice(0,size-1).map(group => pick(wordGroups[group]));
  const target = reverse ? pick(wordGroups[others[0]]) : right;
  const words = shuffle([target,...alternatives]);
  const controls = ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'];
  session.answer = controls[words.indexOf(target)];
  session.phase = 'choose';
  shell(label(), games.words.title, `<p class="game-text">${reverse ? 'Which word falls outside this category?' : 'Which word belongs in this category?'}</p><div class="puzzle choice-puzzle">${category}</div><div class="actions">${words.map((word,i) => button(arrows[keys.indexOf(controls[i])]+' '+word,controls[i])).join('')}</div>`);
}

// The packed location/object indices are stored for later retrieval; retain this ordering.
const locations = ['attic','balcony','cellar','dock','garden','hall','kitchen','loft','porch','shed','studio','tower','workshop','library','patio','barn'];
const objects = ['anchor','basket','bell','brush','candle','coin','drum','feather','helmet','kettle','ladder','lantern','mirror','ribbon','shell','spoon'];
function pairRound() {
  session.phase = 'study';
  if (session.warmup) {
    session.quiz = [session.answered === 0 ? 256 : 257];
  } else if (!session.quiz) {
    const due = snapshot.recall;
    const places = shuffle([...locations.keys()]);
    const items = shuffle([...objects.keys()]);
    session.deck = due ? due.deck : places.slice(0,session.level+2).map((place,i) => place*16+items[i]);
    session.level = session.deck.length-2;
    session.source = due?.entry;
    session.quiz = shuffle(session.deck);
    if (due) return recallPrompt();
  } else return recallPrompt();
  const study = session.warmup ? session.quiz : session.deck;
  shell(label(),'Remember the locations',`<p class="game-text">Picture each object in its location. You’ll be asked for the object.</p>
    <dl class="pairs-list">${study.map(n => { const [place,item] = pairNames(n); return '<div><dt>'+place+'</dt><dd>'+item+'</dd></div>'; }).join('')}</dl>
    ${button('Hide and recall →','memory-test')}`);
}

function pairNames(n) {
  if (n === 256) return ['beach','towel'];
  if (n === 257) return ['station','ticket'];
  return [locations[Math.floor(n/16)],objects[n%16]];
}

function spanRound() {
  const length = session.warmup ? 3 : 2 + session.level;
  session.digits = shuffle(Array.from({length:10},(_,i) => i)).slice(0,length).join('');
  session.phase = 'study';
  shell(label(),'Read the digits',`<p class="game-text">Keep the order in mind. You’ll enter the digits backwards.</p>
    <div class="puzzle choice-puzzle">${session.digits.split('').join(' · ')}</div>${button('Hide digits →','memory-test')}`);
}

function recallPrompt() {
  const span = session.id === 'backspan';
  const pair = span ? [] : pairNames(session.quiz[session.warmup ? 0 : session.answered]);
  session.solution = span ? [...session.digits].reverse().join('') : pair[1];
  const delayed = !session.warmup && session.source;
  session.phase = 'recall';
  shell(label(),span ? 'Reverse the sequence' : 'What was in the '+pair[0]+'?',
    `<form id="recall-form"><label for="recall-answer">${span ? 'Digits in reverse order' : delayed ? 'Recall the object from your earlier visit' : 'Name the object'}</label>
    <input id="recall-answer" ${span ? 'inputmode="numeric"' : ''} autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="40">
    <div class="actions"><button class="primary" type="submit">Check answer</button>
    <button class="secondary" type="button" data-action="skip-recall">Can’t recall</button></div></form>`);
  game.querySelector('input').focus();
}

function verdict(correct) {
  return `<p class="warmup-feedback ${correct ? 'right' : 'wrong'}" id="feedback" role="status">
        <svg class="verdict-icon" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
          <circle cx="50" cy="50" r="48" fill="currentColor"/>
          <path d="${correct ? 'M25 50 L43 68 L77 32' : 'M32 32 L68 68 M68 32 L32 68'}" fill="none" stroke="white" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>
        </svg><strong>${correct ? 'Correct' : 'Incorrect'}</strong></p>`;
}

function checkRecall(answer) {
  if (session.phase !== 'recall') return;
  stopDaily();
  session.phase = 'feedback';
  const clean = answer.toLowerCase().trim();
  session.recalled = (session.id === 'backspan' ? clean.replace(/\s+/g,'') : clean) === session.solution;
  if (session.warmup) return submit(session.recalled);
  shell(label(),games[session.id].title,
    `${verdict(session.recalled)}<p class="game-text">The answer was <strong>${session.solution}</strong>.</p>${button('Continue →','recall-next')}`);
  game.querySelector('[data-action=recall-next]').focus();
}

function speedRound() {
  resumeDaily();
  const directions = ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].slice(0,Math.min(4,session.level+1));
  const choices = directions.map(key => button(arrows[keys.indexOf(key)]+' '+key.slice(5),key)).join('');
  session.phase = 'waiting';
  shell(label(),'Choice Flash',`<p class="game-text">Wait for the arrow. An early press counts as a miss.</p>
    <div class="puzzle" aria-live="polite" id="speed-cue">·</div><div class="actions">${choices}</div>`);
  timer = setTimeout(() => {
    if (!dialog.open || session?.phase !== 'waiting' || document.hidden) return;
    session.answer = shuffle(directions)[0];
    const arrow = arrows[keys.indexOf(session.answer)];
    const outer = arrows[(keys.indexOf(session.answer)+2)%4];
    game.querySelector('#speed-cue').textContent = session.level === 4 ? outer+' '+arrow+' '+outer : arrow;
    session.started = performance.now();
    session.phase = 'choose';
  },650 + Math.random()*1100);
}

function speedPause() {
  clearTimeout(timer);
  stopDaily();
  session.phase = 'paused';
  shell(label(),'Choice Flash paused',button('Resume trial','speed-resume'));
}

function watchDeck() {
  const half = Array.from({length:30}, (_,i) => i < 6);
  return [...shuffle(half), ...shuffle(half)];
}

function watchPause() {
  if (!dialog.open || session?.id !== 'watch' || !['watch-gap','watch-cue'].includes(session.phase)) return;
  clearTimeout(timer);
  stopDaily();
  session.phase = 'paused';
  shell(label(),'Beacon Watch paused',button('Resume stream','watch-resume'));
}

function watchRespond() {
  if (session.phase === 'watch-cue' && performance.now() < session.cueEnd) session.responded = true;
}

function watchRound() {
  resumeDaily();
  const target = session.warmup ? session.answered === 0 : session.stream[session.answered];
  const symbol = target ? '★' : shuffle(['●','◆','▲','■'])[0];
  session.phase = 'watch-gap';
  session.responded = false;
  if (document.hidden || !document.hasFocus()) return watchPause();
  shell(label(),'Beacon Watch','<p class="game-text">Press Space or tap for a star (★). Let every other shape pass.</p><div class="puzzle watch-symbol" id="beacon"> </div>'+button('★  Star','watch-press'));
  timer = setTimeout(() => {
    if (!dialog.open || session?.phase !== 'watch-gap') return;
    if (document.hidden || !document.hasFocus()) return watchPause();
    game.querySelector('#beacon').textContent = symbol;
    session.phase = 'watch-cue';
    const duration = session.warmup ? 2500 : [1800,1500,1200,950][session.level-1];
    session.cueEnd = performance.now() + duration;
    timer = setTimeout(() => {
      if (!dialog.open || session?.phase !== 'watch-cue') return;
      if (document.hidden || !document.hasFocus()) return watchPause();
      if (!session.warmup && target) {
        const bin = session.bins[session.level-1];
        bin.targets++;
        if (session.responded) bin.hits++;
      }
      session.watchTarget = target;
      submit(target === session.responded);
    },duration);
  },250);
}

const clueRelations = [
  ['arrived before','arrived after'],
  ['finished ahead of','finished behind'],
  ['stood to the left of','stood to the right of']
];

function cluePuzzle(level) {
  const steps = level + 1;
  const names = shuffle(['Ada','Ben','Cleo','Dev','Elio','Faye','Gus','Hope','Iris','Jude']);
  const edges = Array.from({length:steps}, (_,i) => [i,i+1]);
  // The extra person branches off the chain. Their position relative to the
  // far end is undetermined, giving plausible alternatives at every level.
  const branch = steps + 1;
  const fork = patternInt(1,steps-1);
  edges.push([fork,branch]);
  const relation = shuffle(clueRelations)[0];
  const phrase = ([a,b]) => Math.random() < 0.5
    ? names[a]+' '+relation[0]+' '+names[b]
    : names[b]+' '+relation[1]+' '+names[a];
  const distractors = [];
  for (let i=fork+1; i<=steps; i++) {
    distractors.push(Math.random() < 0.5 ? [branch,i] : [i,branch]);
  }
  for (let i=2; i<=steps; i++) {
    for (let j=0; j<i-1; j++) {
      if (i !== steps || j !== 0) distractors.push([i,j]);
    }
  }
  const choices = shuffle([[0,steps], ...shuffle(distractors).slice(0,Math.min(level,3))]);
  return {clues:shuffle(edges).map(phrase), choices:choices.map(phrase),
    answer:choices.findIndex(([a,b]) => a === 0 && b === steps)};
}

function clueRound() {
  const puzzle = cluePuzzle(session.level);
  session.solution = puzzle.choices[puzzle.answer];
  const directions = ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'];
  session.answer = directions[puzzle.answer];
  session.phase = 'choose';
  shell(label(),'Clue Chain','<ul class="clue-list">'+puzzle.clues.map(c => '<li>'+c+'.</li>').join('')+
    '</ul><p class="game-text"><strong>Which statement must be true?</strong></p><div class="clue-options">'+
    puzzle.choices.map((c,i) => button(arrows[keys.indexOf(directions[i])]+' '+c,directions[i])).join('')+'</div>');
}

function watchFeedback(levels) {
  const targets = levels.reduce((n,b) => n+b.targets,0);
  const hits = levels.reduce((n,b) => n+b.hits,0);
  const misses = targets-hits;
  const falseAlarms = levels.reduce((n,b) => n+b.attempts-b.correct,0)-misses;
  return `You caught ${hits} of ${targets} stars. Missed stars: ${misses}. False alarms: ${falseAlarms}.`;
}

function nextRound() {
  if (session.id !== 'time') resumeDaily();
  if (extraGames[session.id]) return extraGames[session.id].round();
  if (session.id === 'watch') return watchRound();
  if (session.id === 'deduction') return clueRound();
  if (session.id === 'pairs') return pairRound();
  if (session.id === 'backspan') return spanRound();
  if (session.id === 'choice') return document.hidden ? speedPause() : speedRound();
  if (session.id === 'pattern') return patternRound();
  if (session.id === 'words') return wordRound();
  if (session.id === 'gallery') {
    makeWall();
    showWall('study');
    return;
  }
  if (session.id === 'route') {
    startRoute();
    return;
  }
  if (session.id === 'shape') {
    startShape();
    return;
  }
  let prompt, puzzle, choices;
  if (session.id === 'attention') {
    const warmups = [
      { rule: rules[1], center: 1, outer: 0 },
      { rule: rules[2], center: 3, outer: 2 }
    ];
    const { rule, center, outer } = (session.warmup ? warmups : session.signals)[session.answered];
    const changed = session.lastRule && session.lastRule !== rule;
    session.lastRule = rule;
    const tone = rule === rules[0] ? 'center' : rule === rules[1] ? 'outer' : 'reverse';
    prompt = `<p class="signal-rule ${tone}"><small>${changed ? 'Rule changed' : 'Current rule'}</small><strong>${rule}</strong></p>`;
    const flank = Array(session.level).fill(arrows[outer]).join(' ');
    puzzle = flank+' '+arrows[center]+' '+flank;
    session.answer = keys[rule === rules[1] ? outer : rule === rules[2] ? (center+2)%4 : center];
    choices = [['ArrowLeft','← Left'],['ArrowUp','↑ Up'],['ArrowDown','↓ Down'],['ArrowRight','→ Right']];
  } else {
    if (!session.outcomes?.length) session.outcomes = shuffle([-1,0,1,-1,0,1]);
    const outcome = session.outcomes.pop();
    const left = 6 + Math.floor(Math.random()*[10,25,55,95][session.level-1]);
    const right = left + outcome * (1 + Math.floor(Math.random()*4));
    const a = 1 + Math.floor(Math.random()*(left-1));
    const b = 1 + Math.floor(Math.random()*12);
    puzzle = `${a} + ${left-a} &nbsp;│&nbsp; ${right+b} − ${b}`;
    prompt = '<p class="game-text">Which side has the greater value?</p>';
    session.answer = left > right ? 'ArrowLeft' : left === right ? 'ArrowDown' : 'ArrowRight';
    choices = [['ArrowLeft','← Left'],['ArrowDown','↓ Equal'],['ArrowRight','→ Right']];
  }
  session.phase = 'choose';
  shell(label(), games[session.id].title, `${prompt}
    <div class="puzzle ${session.id === 'numbers' ? 'math' : 'signal-array'}">${puzzle}</div>
    <div class="actions">${choices.map(([key,text]) => button(text,key)).join('')}</div>`);
  session.started = performance.now();
  if (session.deadline) tick();
}

function clearTimers() {
  clearTimeout(timer);
  clearInterval(session?.clock);
  clearInterval(session?.dailyTimer);
  clearTimeout(session?.idleTimer);
}

function tick() {
  if (!dialog.open || !session?.deadline) return;
  const remaining = Math.ceil((session.deadline - performance.now()) / 1000);
  if (remaining <= 0) return finish();
  const clock = document.querySelector('#clock');
  if (clock) clock.textContent = remaining + ' s remaining';
}

function submit(correct) {
  clearTimeout(timer);
  if (session.deadline && performance.now() >= session.deadline) return finish();
  session.answered++;
  if (session.warmup) {
    const last = session.answered === 2;
    session.phase = 'ready';
    const next = last ? button('Start scored session →','scored') : button('Next warm-up →','begin');
    shell(games[session.id].title, last ? 'Warm-up complete' : 'Warm-up 1 of 2',
      `${verdict(correct)}
      ${(['pairs','backspan','deduction'].includes(session.id) || extraGames[session.id] && session.solution) ? '<p class="game-text">The answer was <strong>'+session.solution+'</strong>.</p>' : ''}
      ${last ? `<p class="game-text">Up next: ${games[session.id].format.toLowerCase()}.</p>` : ''}${next}`);
    const advance = game.querySelector('.game-btn');
    advance.setAttribute('aria-describedby','feedback');
    advance.focus();
    return;
  }
  const bin = session.bins[session.level-1];
  bin.attempts++;
  if (correct) {
    session.score++;
    bin.correct++;
    if (['attention','choice'].includes(session.id)) {
      const elapsed = performance.now()-session.started;
      session.times.push(elapsed);
      bin.times.push(elapsed);
    }
  }
  if (session.id === 'gallery') session.walls.push({...session.wall, correct});
  const complete = session.answered === (session.id === 'pairs' ? session.deck.length : games[session.id].rounds);
  if (session.id === 'pairs') {
    if (complete) {
      const rate = session.score/session.answered;
      if (rate >= 0.75) session.level = Math.min(4,session.level+1);
      else if (rate < 0.5) session.level = Math.max(1,session.level-1);
    }
  } else if (!correct) {
    session.run = 0;
    session.level = Math.max(1,session.level-1);
  } else if ((session.id !== 'watch' || session.watchTarget) && ++session.run === 2) {
    session.run = 0;
    session.level = Math.min(4,session.level+1);
  }
  if (complete) finish();
  else nextRound();
}

function medianMs(values) {
  if (!values.length) return null;
  const times = [...values].sort((a,b) => a-b);
  const mid = Math.floor(times.length/2);
  return Math.round(times.length%2 ? times[mid] : (times[mid-1]+times[mid])/2);
}

function finish() {
  stopDaily();
  clearTimers();
  session.deadline = 0;
  session.phase = 'done';
  const {id,score,answered} = session;
  const record = {id, score, total:answered, time:Date.now()};
  if (id === 'pattern') record.patternVersion = 2;
  record.nextLevel = session.level;
  record.levels = session.bins.map(({correct,attempts,times}) => ({correct,attempts,speed:medianMs(times)}));
  let detail = '';
  if (id === 'watch') {
    record.levels.forEach((bin,i) => Object.assign(bin,{targets:session.bins[i].targets,hits:session.bins[i].hits}));
    detail = watchFeedback(record.levels);
  }
  if (['attention','choice'].includes(id) && session.times.length) {
    record.medianMs = medianMs(session.times);
    detail = `Median response on correct signals: ${record.medianMs} ms. `;
  }
  if (id === 'pairs') {
    record.deck = session.deck;
    record.source = session.source;
    detail = session.source ? 'Delayed recall of an earlier set.' : 'Immediate recall. Return after 24 hours to test these same associations.';
  }
  if (id === 'numbers') detail = `${score} correct in 60 seconds. `;
  record.key = randomKey(16);
  if (session.day) {
    record.daily = session.day;
    record.activeMs = Math.min(86400000,Math.round(session.activeMs));
  }
  session.record = record;
  session.scoreText = `<p class="score">${answered ? score + ' / ' + answered : '0 answered'}</p><p class="game-text">${answered ? Math.round(100*score/answered)+'% accuracy.' : 'No answers submitted.'} ${detail} Next ${id==='pairs'?'new deck':'session'} starts at level ${record.nextLevel}. Warm-ups excluded.</p>`;
  saveResult();
}

async function saveResult() {
  const current = session;
  const {id,record} = current;
  const key = pendingPrefix+record.key;
  shell(games[id].title,'Session complete',current.scoreText+'<p role="status">Saving result…</p>');
  try {
    // Keep only unacknowledged writes across reloads.
    try { localStorage.setItem(key,JSON.stringify(record)); } catch { /* The server can still save it. */ }
    await api('results',record);
    localStorage.removeItem(key);
    await refresh();
  } catch {
    if (session === current) shell(games[id].title,'Session complete',current.scoreText+
      '<p role="status">Could not confirm the save. Retry to update your dashboard.</p>'+button('Retry save','retry'));
    return;
  }
  if (session !== current) return;
  const daily = current.day && current.day === snapshot.day;
  const next = daily && nextDaily();
  const message = daily ? playTime(snapshot.activeMs)+' of '+minutes+':00 saved. '+(next ? 'Keep going.' : 'Daily goal reached!') : 'Score saved in your dashboard.';
  current.summary = current.scoreText+`<p class="game-text">${message}</p><div class="actions">
    ${next ? button('Next: '+games[next].title+' →','daily-next') : current.day ? '' : button('Play again','again')}
    ${id==='gallery' ? button('Review walls','review',false) : ''}
    <a class="link" href="#progress" data-action="dashboard">Dashboard →</a>${button('Done','close',false)}</div>`;
  shell(games[id].title,'Session complete',current.summary);
}

function review(index, after = false) {
  clearTimeout(timer);
  session.reviewIndex = index;
  session.wall = session.walls[index];
  session.phase = 'review';
  shell('Wall '+(index+1)+' of '+session.walls.length, after ? 'After the swap' : 'Before the swap',
    `<p class="game-text">${session.wall.correct ? 'You found this pair.' : 'You missed this pair.'} Watch the outlined positions.</p>
    ${board(after ? session.wall.changed : session.wall.original,true)}
    <div class="actions">${button('Replay swap','replay',false)}${index>0 ? button('Previous wall','prev-wall',false) : ''}${index+1<session.walls.length ? button('Next wall','next-wall',false) : ''}${button('Results','summary')}</div>`);
  if (!after) timer = setTimeout(() => review(index,true),1100);
}

main.addEventListener('click',e => {
  const duration = e.target.closest('[data-minutes]');
  if (duration) {
    minutes = Number(duration.dataset.minutes);
    localStorage.setItem('brainex.minutes',minutes);
    render();
    main.querySelector('[data-minutes="'+minutes+'"]').focus();
    return;
  }
  if (e.target.closest('[data-load]')) return load();
  if (e.target.closest('[data-daily]')) {
    const next = nextDaily();
    if (next) start(next,snapshot.day);
    return;
  }
  const target = e.target.closest('[data-start]');
  if (target) start(target.dataset.start);
});
game.addEventListener('submit',e => {
  if (e.target.id !== 'recall-form') return;
  e.preventDefault();
  checkRecall(game.querySelector('input').value);
});
game.addEventListener('click',e => {
  if (e.target.closest('[data-action=dashboard]')) {
    dashboardGame = session.id;
    dialog.close();
    render();
    return;
  }
  const target = e.target.closest('button');
  if (!target || target.disabled) return;
  const action = target.dataset.action;
  if (action === 'close') dialog.close();
  else if (action === 'pause') pauseDaily();
  else if (action === 'retry') saveResult();
  else if (action === 'daily-next') {
    const next = nextDaily();
    if (next && session.day === snapshot.day) start(next,snapshot.day);
    else dialog.close();
  }
  else if (action === 'again') start(session.id);
  else if (action === 'begin') nextRound();
  else if (action === 'scored') {
    session.warmup = false;
    session.quiz = null;
    session.level = snapshot.dashboard[session.id].recent[0]?.nextLevel ?? 2;
    session.answered = 0;
    if (session.id === 'numbers') {
      session.outcomes = [];
      session.deadline = performance.now() + seconds*1000;
      session.clock = setInterval(tick,200);
    }
    nextRound();
  } else if (action === 'speed-resume') speedRound();
  else if (action === 'watch-resume') watchRound();
  else if (action === 'watch-press') watchRespond();
  else if (action === 'memory-test') recallPrompt();
  else if (action === 'skip-recall') checkRecall('');
  else if (action === 'recall-next') submit(session.recalled);
  else if (action === 'recall') showRoute(false);
  else if (action === 'swap') {
    target.disabled = true;
    game.querySelector('.board').classList.add('shutter');
    timer = setTimeout(() => showWall('pick'),480);
  } else if (target.hasAttribute('data-tile') && session.phase === 'pick') {
    const i = Number(target.dataset.tile);
    if (session.selected.includes(i)) session.selected = [];
    else session.selected.push(i);
    target.classList.toggle('selected',session.selected.includes(i));
    target.setAttribute('aria-pressed',String(session.selected.includes(i)));
    if (session.selected.length === 2) submit(session.selected.every(n => session.wall.pair.includes(n)));
  } else if (['choose','waiting'].includes(session.phase) && keys.includes(action)) {
    answerDirection(action);
  } else if (extraGames[session.id]) extraAction(action);
  else if (action === 'review') review(0);
  else if (action === 'replay') review(session.reviewIndex);
  else if (action === 'prev-wall') review(session.reviewIndex-1);
  else if (action === 'next-wall') review(session.reviewIndex+1);
  else if (action === 'summary') {
    clearTimeout(timer);
    session.phase = 'done';
    shell(games[session.id].title,'Session complete',session.summary);
  }
});
document.addEventListener('keydown',e => {
  if (game.hidden) return;
  if (dialog.open && session?.id === 'watch' && e.code === 'Space' && ['watch-gap','watch-cue'].includes(session.phase)) {
    if (e.target.closest('[data-action=close]')) return;
    e.preventDefault();
    if (!e.repeat) watchRespond();
    return;
  }
  if (e.repeat && dialog.open && session?.id === 'watch' && e.code === 'Space') { e.preventDefault(); return; }
  if (!dialog.open || !['choose','waiting'].includes(session?.phase) || e.altKey || e.metaKey || e.ctrlKey) return;
  if (!keys.includes(e.key) || !game.querySelector('[data-action="'+e.key+'"]')) return;
  e.preventDefault();
  if (!e.repeat) answerDirection(e.key);
});
dialog.addEventListener('close',() => {
  clearTimers();
  dialog.querySelector('#break')?.remove();
  game.hidden = false;
  session = null;
});
window.addEventListener('hashchange',() => { if (dialog.open) dialog.close(); render(); window.scrollTo(0,0); });
window.addEventListener('blur',pauseDaily);
window.addEventListener('blur',watchPause);
document.addEventListener('visibilitychange',() => {
  if (document.hidden) { pauseDaily(); watchPause(); }
  if (document.hidden && dialog.open && session?.id === 'choice' && ['waiting','choose'].includes(session.phase)) speedPause();
  if (!document.hidden && snapshot && !dialog.open) refresh().catch(() => {});
});
main.innerHTML = '<p role="status">Loading your training room…</p>';
load();
