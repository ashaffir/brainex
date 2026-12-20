'use strict';

const extraGames = {
  nback: {
    title: 'Dual N-Back', skill: 'Working memory', tiles: ['♪','2','■'],
    short: 'Track a tone and a moving square.',
    intro: 'Remember each square and tone. Compare the newest pair with the pair N steps back. Choose what matches. Pitch labels let you play without sound.',
    rounds: 12, format: '12 comparisons', round: nbackRound
  },
  color: {
    title: 'Color Conflict', skill: 'Inhibitory control', tiles: ['R','G','B'],
    short: 'Name the ink and ignore the word.',
    intro: 'Choose the color of the ink, even when the word names another color. Use the labeled arrows or tap.',
    rounds: 20, format: '20 colors', round: colorRound
  },
  tower: {
    title: 'Tower Planner', skill: 'Planning', tiles: ['▂','▄','▆'],
    short: 'Move a tower in the fewest steps.',
    intro: 'Move the whole stack from A to C. Select a peg, then a destination. Only the top disk moves and it must fit on a larger disk or an empty peg. Stay within the move limit.',
    rounds: 3, format: '3 towers', round: towerRound
  },
  cashier: {
    title: 'Mental Cashier', skill: 'Mental arithmetic', tiles: ['$','−','%'],
    short: 'Work out the change after discounts.',
    intro: 'Add the prices, apply any discount to the whole bill, then choose the change due.',
    rounds: 10, format: '10 purchases', round: cashierRound
  },
  faces: {
    title: 'Face & Name', skill: 'Associative memory', tiles: ['☺','+','A'],
    short: 'Put a name to a familiar face.',
    intro: 'Study the portraits and names. Hide them, then identify the person shown.',
    rounds: 6, format: '6 introductions', round: facesRound
  },
  missing: {
    title: 'Missing Object', skill: 'Visual memory', tiles: ['◆','?','★'],
    short: 'Find what vanished from the shelf.',
    intro: 'Study the objects. One will disappear and the others will move. Pick the missing item.',
    rounds: 8, format: '8 shelves', round: missingRound
  },
  rule: {
    title: 'Rule Breaker', skill: 'Cognitive flexibility', tiles: ['●','≠','▲'],
    short: 'Infer a changing rule from examples.',
    intro: 'The accepted cards share one feature. Use the rejected cards to rule out other features. Pick the new card that fits. The rule changes between rounds.',
    rounds: 10, format: '10 sorts', round: ruleRound
  },
  divided: {
    title: 'Divided Attention', skill: 'Divided attention', tiles: ['★','+','7'],
    short: 'Track stars while solving a sum.',
    intro: 'Watch both sides. Decide whether the sum is even or odd while watching for a star in the symbol stream. After the stream, report both.',
    rounds: 12, format: '12 streams', round: dividedRound
  },
  builder: {
    title: 'Word Builder', skill: 'Verbal fluency', tiles: ['A','B','C'],
    short: 'Rebuild a scrambled word from a clue.',
    intro: 'Use every letter once to spell the word that fits the clue. Tap letters or type. Backspace removes the last letter and Enter checks your answer.',
    rounds: 8, format: '8 words', round: builderRound
  },
  maze: {
    title: 'Maze Runner', skill: 'Spatial memory', tiles: ['↑','→','↓'],
    short: 'Navigate a hidden maze from memory.',
    intro: 'Study the open squares between the dot and the flag. Hide the walls and use the arrows to reach the flag. Hitting a wall or leaving the grid ends the round.',
    rounds: 5, format: '5 mazes', round: mazeRound
  },
  time: {
    title: 'Time Sense', skill: 'Time estimation', tiles: ['◷','…','?'],
    short: 'Estimate an interval without a clock.',
    intro: 'Start the timer, then stop when you think the requested time has passed. Your margin for error gets smaller as you advance.',
    rounds: 6, format: '6 intervals', round: timeRound
  },
  logic: {
    title: 'Logic Grid', skill: 'Logical reasoning', tiles: ['✓','×','?'],
    short: 'Match people to items using clues.',
    intro: 'Each person owns exactly one different item. Use the clues to fill the grid. Select a cell to assign that item and move any conflicting checks. Check the complete grid to score.',
    rounds: 5, format: '5 grids', round: logicRound
  }
};

function challenge(prompt,body,actions) {
  shell(label(),games[session.id].title,
    `<p class="game-text">${prompt}</p><div class="challenge ${session.id}-board">${body}</div><div class="actions">${actions}</div>`);
}

function choose(prompt,body,options,correct) {
  session.phase = 'choose';
  session.answer = keys[options.indexOf(correct)];
  session.solution = correct;
  challenge(prompt,body,options.map((value,i) => button(arrows[i]+' '+value,keys[i])).join(''));
}

function study(prompt,body,recall) {
  session.phase = 'study';
  session.reveal = recall;
  challenge(prompt,body,button('Hide and recall →','reveal'));
}

let toneContext;
function tone(pitch) {
  if (!window.AudioContext) return;
  try {
    toneContext ??= new AudioContext();
    if (toneContext.state === 'suspended') toneContext.resume().catch(() => {});
    const source = toneContext.createOscillator();
    const gain = toneContext.createGain();
    const now = toneContext.currentTime;
    source.frequency.value = [330,494,740][pitch];
    gain.gain.setValueAtTime(0.08,now);
    gain.gain.exponentialRampToValueAtTime(0.001,now+0.4);
    source.connect(gain).connect(toneContext.destination);
    source.start();
    source.stop(now+0.41);
  } catch { /* The pitch label remains available. */ }
}

function nbackRound(continuing = false) {
  if (!continuing && (!session.answered || session.warmup)) session.history = [];
  const n = session.level;
  const past = session.history.at(-n);
  const pick = (size,old) => old != null && Math.random() < 0.4 ? old :
    shuffle(Array.from({length:size},(_,i) => i).filter(i => i !== old))[0];
  const square = pick(9,past?.square);
  const pitch = pick(3,past?.pitch);
  session.history.push({square,pitch});
  tone(pitch);
  const board = `<div class="cells">${Array.from({length:9},(_,i) => `<span class="${i===square?'lit':''}"></span>`).join('')}</div>
    ${['Low','Middle','High'][pitch]} tone`;
  if (!past) {
    session.phase = 'listen';
    challenge(`Remember pair ${session.history.length} of ${n}.`,board,button('Next pair →','listen'));
  } else {
    const options = ['Neither','Square','Tone','Both'];
    choose(`What matches ${n} step${n===1?'':'s'} back?`,board,options,
      options[Number(square===past.square)+2*Number(pitch===past.pitch)]);
  }
}

function colorRound() {
  const colors = {Red:'#be2525',Blue:'#1547ad',Green:'#13743a',Purple:'#80248e'};
  const options = Object.keys(colors).slice(0,Math.min(4,session.level+1));
  const ink = shuffle(options)[0];
  const word = Math.random() < 0.6+0.1*session.level ? shuffle(options.filter(c => c!==ink))[0] : ink;
  const flank = session.level === 4 ? shuffle(options)[0] : '';
  choose('Which ink color is used for the center word?',
    `<div class="ink" style="color:${colors[ink]}"><small>${flank}</small>${word}<small>${flank}</small></div>`,options,ink);
}

function towerRound() {
  const size = session.level+1;
  session.pegs = [Array.from({length:size},(_,i) => size-i),[],[]];
  session.left = 2**size-1;
  session.peg = null;
  session.phase = 'tower';
  showTower();
}

function showTower() {
  const pegs = session.pegs.map((disks,i) => {
    const selected = session.peg===i;
    const invalid = session.peg == null ? !disks.length :
      !selected && disks.at(-1) < session.pegs[session.peg].at(-1);
    return `<button data-action="peg-${i}" aria-pressed="${selected}" ${invalid?'disabled':''}>
      <span>${disks.map(d => `<b style="width:${20+d*16}%">${d}</b>`).join('')}</span>${'ABC'[i]}</button>`;
  });
  challenge(`Move the stack to C · ${session.left} moves left`,pegs.join(''),button('Give up','give-up',false));
}

function moveDisk(i) {
  if (session.peg == null) session.peg = i;
  else {
    if (i !== session.peg) {
      session.pegs[i].push(session.pegs[session.peg].pop());
      if (!--session.left) return submit(session.pegs[2].length === session.level+1);
    }
    session.peg = null;
  }
  showTower();
}

function cashierRound() {
  const discount = [0,0,10,shuffle([15,20,25])[0]][session.level-1];
  const prices = Array.from({length:session.level+1},() => patternInt(2,9)*100+(session.level>1?patternInt(0,4)*20:0));
  const bill = prices.reduce((sum,p) => sum+p,0)*(100-discount)/100;
  const paid = Math.ceil((bill+100)/1000)*1000;
  const money = cents => '$'+(cents/100).toFixed(2);
  const change = paid-bill;
  const offsets = session.level===1 ? [100,200,300,-100] : [10,20,50,100,-50,-100];
  const options = shuffle([0,...shuffle(offsets).slice(0,3)]).map(d => money(change+d));
  choose('How much change is due?',`${prices.map(money).join(' + ')}<br>${discount?discount+'% off · ':''}Paid ${money(paid)}`,options,money(change));
}

const firstNames = ['Ada','Sam','Mia','Ben','Lou','Raj','Kai','Eva','Jo','Max','Zoe','Ivy','Ali','Leo','Kim','Ana'];
function portrait(i) {
  const skin = ['#f3c59f','#c98957','#87543d','#e2a577'][i%4];
  const hair = ['#462d23','#a34122','#332f38','#eab449'][Math.floor(i/4)];
  const glasses = i%3 ? '' : '<g fill="none" stroke="#302838" stroke-width="2"><circle cx="31" cy="40" r="9"/><circle cx="59" cy="40" r="9"/><path d="M40 40h10"/></g>';
  return `<svg viewBox="0 0 90 90" role="img" aria-label="Portrait ${i+1}">
    <rect width="90" height="90" rx="15" fill="#f7ebd6"/>
    <ellipse cx="45" cy="40" rx="${30+i%5}" ry="37" fill="${hair}"/>
    <circle cx="45" cy="106" r="37" fill="${['#276558','#a5433b','#41538b'][i%3]}"/>
    <ellipse cx="45" cy="43" rx="${24+i%5}" ry="30" fill="${skin}"/>
    <path d="M16 35Q20 -6 58 9Q75 14 74 37L${24+i*3} 22Z" fill="${hair}"/>
    <circle cx="31" cy="40" r="3"/><circle cx="59" cy="40" r="3"/>${glasses}
    <path d="M35 56Q45 ${60+i%5*2} 55 56" stroke="#572d26" stroke-width="3" fill="none"/></svg>`;
}

function facesRound() {
  const names = shuffle(firstNames).slice(0,session.level+2);
  const faces = shuffle([...firstNames.keys()]).slice(0,names.length);
  const i = patternInt(0,names.length-1);
  study('Remember each name.',names.map((name,j) => `<div>${portrait(faces[j])}${name}</div>`).join(''),() =>
    choose('Who is this?',portrait(faces[i]),shuffle([names[i],...shuffle(names.filter(n => n!==names[i])).slice(0,3)]),names[i]));
}

function missingRound() {
  const pool = shuffle(['Apple','Key','Book','Bell','Cup','Leaf','Star','Heart','Moon','Fish','Sun','Boat','Pear','Hat','Clock','Ball']);
  const shelf = pool.slice(0,4+session.level*2);
  const symbols = {Apple:'🍎',Key:'🔑',Book:'📘',Bell:'🔔',Cup:'☕',Leaf:'🍃',Star:'⭐',Heart:'❤️',Moon:'🌙',Fish:'🐟',Sun:'☀️',Boat:'⛵',Pear:'🍐',Hat:'🎩',Clock:'⏰',Ball:'⚽'};
  const draw = items => items.map(item => `<div><span aria-hidden="true">${symbols[item]}</span>${item}</div>`).join('');
  const [lost,...rest] = shuffle(shelf);
  study('Study the shelf.',draw(shelf),() => choose('Which object disappeared?',draw(rest),shuffle([lost,...pool.slice(-3)]),lost));
}

function ruleRound() {
  const traits = [['Red','Blue','Green','Gold'],['circle','square','star','heart'],['1','2','3','4'],['solid','striped','dotted','plain']].slice(0,Math.min(4,session.level+1));
  const index = shuffle([...traits.keys()].filter(i => i!==session.lastTrait))[0];
  session.lastTrait = index;
  const values = traits.map(shuffle);
  const card = (offset,match) => values.map((row,i) => row[i===index ? (match?0:1+offset%3) : offset%4]).join(' · ');
  const answer = card(2,true);
  const distractors = [0,1,3].map(offset => values.map((row,i) =>
    i===index ? row[1+offset%3] : row[(offset+i)%4]).join(' · '));
  const options = shuffle([answer,...distractors]);
  choose('Which card belongs with the accepted pair?',
    `<strong>Accepted</strong><br>${card(0,true)}<br>${card(1,true)}<br><strong>Rejected</strong><br>${card(2,false)}`,options,answer);
}

function dividedRound() {
  const a = patternInt(1,session.level*9);
  const b = patternInt(2,session.level*8);
  const length = session.level+3;
  const star = Math.random() < 0.5 ? patternInt(0,length-1) : -1;
  const options = ['Even + star','Even only','Odd + star','Odd only'];
  session.phase = 'stream';
  let frame = 0;
  function advance() {
    if (game.hidden) {
      timer = setTimeout(advance,200);
      return;
    }
    if (frame === length) {
      choose('Was the sum even or odd? Did a star appear?','Stream complete',options,options[(a+b)%2*2+Number(star<0)]);
      return;
    }
    const symbol = frame === star ? '★' : shuffle(['◆','●','▲','■'])[0];
    challenge('Check the sum and watch for a star (★).',`<span>${a} + ${b}</span><span>${symbol}</span>`,'');
    frame++;
    timer = setTimeout(advance,850-100*session.level);
  }
  advance();
}

const anagrams = [
  ['bird','Feathered animal'],['rain','Water from clouds'],['king','Male monarch'],['frog','Pond jumper'],
  ['lamp','Bedside light'],['cake','Birthday dessert'],['milk','Dairy drink'],['boat','Small watercraft'],
  ['moon','Earth’s satellite'],['shoe','Footwear'],['snow','Frozen flakes'],['book','Bound pages'],
  ['piano','Keyboard instrument'],['lemon','Sour yellow fruit'],['horse','Animal with hooves'],['chair','Single seat'],
  ['ocean','Vast salt water'],['tiger','Striped cat'],['cloud','White puff in the sky'],['bread','Baked loaf'],
  ['train','Rail transport'],['grape','Fruit on a vine'],['brush','Painting tool'],['clock','Timekeeper'],
  ['garden','Plot of flowers'],['rocket','Space vehicle'],['forest','Wooded area'],['silver','Precious gray metal'],
  ['winter','Coldest season'],['bridge','River crossing'],['planet','World in orbit'],['island','Land surrounded by water'],
  ['candle','Wax light'],['orange','Citrus fruit and color'],['castle','Fortified home'],['mirror','Reflective glass'],
  ['lantern','Portable light'],['compass','Direction finder'],['diamond','Hard gemstone'],['library','Book collection'],
  ['rainbow','Arc of colors'],['volcano','Lava source'],['penguin','Flightless polar bird'],['balloon','Inflatable decoration'],
  ['pyramid','Egyptian monument'],['kitchen','Room for cooking'],['bicycle','Two-wheeled transport'],['blanket','Warm bed covering']
];

function builderRound() {
  const [word,clue] = shuffle(anagrams.filter(([w]) => w.length === session.level+3 && !session.usage[w]))[0];
  session.usage[word] = true;
  session.solution = word;
  session.clue = clue;
  session.letters = shuffle(word);
  if (session.letters.join('')===word) session.letters.push(session.letters.shift());
  session.chosen = [];
  session.phase = 'spell';
  showWord();
}

function showWord() {
  const {letters,chosen,clue} = session;
  const tiles = letters.map((letter,i) =>
    `<button data-action="letter-${i}" ${chosen.includes(i)?'disabled':''}>${letter}</button>`).join('');
  challenge(clue,`<div aria-live="polite">${chosen.map(i => letters[i]).join('') || '…'}</div>${tiles}`,
    button('Undo','undo',false)+button('Give up','give-up',false)+(chosen.length===letters.length ? button('Check word','spell') : ''));
}

document.addEventListener('keydown',e => {
  if (!dialog.open || game.hidden || session?.phase!=='spell' || e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
  if (e.key==='Enter' && e.target.closest('button')) return;
  const i = session.letters.findIndex((c,i) => c===e.key.toLowerCase() && !session.chosen.includes(i));
  if (i<0 && !['Enter','Backspace'].includes(e.key)) return;
  e.preventDefault();
  extraAction(i>=0 ? 'letter-'+i : e.key==='Enter' ? 'spell' : 'undo');
});

function neighbor(cell,direction,size) {
  const x = cell%size+[0,1,0,-1][direction];
  const y = Math.floor(cell/size)+[-1,0,1,0][direction];
  return x<0 || x>=size || y<0 || y>=size ? -1 : y*size+x;
}

function mazeRound() {
  const size = session.level+3;
  const open = new Set([0]);
  // Carve a connected path, keeping the longest branch as the destination.
  let path = [0];
  function carve(route) {
    if (route.length>path.length) path = route;
    for (const d of shuffle([0,1,2,3])) {
      const next = neighbor(route.at(-1),d,size);
      if (next<0 || open.has(next)) continue;
      const adjacent = keys.filter((_,i) => open.has(neighbor(next,i,size)));
      if (adjacent.length!==1) continue;
      open.add(next);
      carve([...route,next]);
    }
  }
  carve(path);
  session.maze = {size,open,position:0,goal:path.at(-1)};
  showMaze(true);
}

function showMaze(studying) {
  const {size,open,goal,position} = session.maze;
  const cells = Array.from({length:size*size},(_,i) =>
    `<span class="${studying && !open.has(i)?'lit':''}">${i===position?'●':i===goal?'⚑':''}</span>`).join('');
  const grid = `<div class="cells" style="--size:${size}">${cells}</div>`;
  if (studying) return study('Memorize a route through the white squares.',grid,() => showMaze(false));
  session.phase = 'choose';
  challenge('Reach the flag without touching a hidden wall.',grid,
    keys.map((key,i) => button(arrows[i]+' '+key.slice(5),key)).join(''));
}

function mazeMove(direction) {
  const maze = session.maze;
  maze.position = neighbor(maze.position,direction,maze.size);
  if (!maze.open.has(maze.position)) return submit(false);
  if (maze.position===maze.goal) return submit(true);
  showMaze(false);
}

function timeRound() {
  session.target = patternInt(2,3+session.level);
  session.margin = [0.8,0.6,0.45,0.3][session.level-1];
  session.phase = 'estimate';
  challenge('Stop within ±'+session.margin+' seconds.',session.target+' seconds',button('Start timer','estimate'));
}

function permutations(items) {
  if (!items.length) return [[]];
  return items.flatMap(item => permutations(items.filter(i => i!==item)).map(rest => [item,...rest]));
}

function logicRound() {
  const size = session.level+2;
  const names = shuffle(firstNames).slice(0,size);
  const pets = shuffle(['Cat','Dog','Bee','Owl','Fox','Hen']).slice(0,size);
  const solution = shuffle([...pets.keys()]);
  // Eliminate alternative assignments until exactly one grid satisfies the clues.
  const clues = [];
  let remaining = permutations(solution);
  const excluded = names.map(() => []);
  while (remaining.length>1) {
    const other = remaining.find(row => row.some((pet,i) => pet!==solution[i]));
    const i = shuffle([...names.keys()].filter(i => other[i]!==solution[i]))[0];
    excluded[i].push(other[i]);
    remaining = remaining.filter(row => row[i]!==other[i]);
  }
  for (const [i,row] of excluded.entries()) {
    if (!row.length) continue;
    const possible = pets.filter((_,j) => !row.includes(j));
    clues.push(possible.length <= row.length
      ? names[i]+' → '+possible.join(' or ')
      : names[i]+' excludes '+row.map(j => pets[j]).join(', '));
  }
  session.grid = {names,pets,clues,solution,picks:Array(size).fill(null)};
  session.solution = names.map((name,i) => name+' → '+pets[solution[i]]).join(', ');
  session.phase = 'grid';
  showLogic();
}

function showLogic() {
  const {names,pets,clues,picks} = session.grid;
  const rows = names.map((name,i) => `<tr><th>${name}</th>${pets.map((pet,j) =>
    `<td><button data-action="cell-${i}-${j}" aria-label="${name} owns ${pet}" aria-pressed="${picks[i]===j}">${picks[i]===j?'✓':'·'}</button></td>`).join('')}</tr>`).join('');
  challenge(clues.join('<br>'),`<table><thead><tr><th></th>${pets.map(p => '<th>'+p+'</th>').join('')}</tr></thead><tbody>${rows}</tbody></table>`,
    button('Give up','give-up',false)+(picks.includes(null)?'':button('Check grid','check')));
}

function extraAction(action) {
  const [type,a,b] = action.split('-');
  if (action==='give-up') return submit(false);
  if (action==='listen') return nbackRound(true);
  if (action==='reveal') return session.reveal();
  if (type==='peg') return moveDisk(Number(a));
  if (action==='estimate') {
    resumeDaily();
    challenge('Stop when the interval is up.',session.target+' seconds',button('Stop','stop'));
    session.started = performance.now();
    game.querySelector('[data-action=stop]').focus();
  }
  if (action==='stop') {
    const elapsed = (performance.now()-session.started)/1000;
    session.solution = session.target+' s. You stopped at '+elapsed.toFixed(2)+' s';
    const correct = Math.abs(elapsed-session.target)<=session.margin;
    if (session.warmup) return submit(correct);
    stopDaily();
    session.phase = 'feedback';
    shell(label(),'Time Sense',verdict(correct)+'<p>'+session.solution+'.</p>'+button('Continue →','elapsed'));
    session.recalled = correct;
  }
  if (action==='elapsed') return submit(session.recalled);
  if (type==='letter' || action==='undo') {
    if (type==='letter') session.chosen.push(Number(a));
    else session.chosen.pop();
    showWord();
  }
  if (action==='spell' && session.chosen.length===session.letters.length)
    return submit(session.chosen.map(i => session.letters[i]).join('')===session.solution);
  if (type==='cell') {
    const {picks} = session.grid;
    const previous = picks.indexOf(Number(b));
    if (previous>=0) picks[previous] = null;
    if (previous!==Number(a)) picks[a] = Number(b);
    showLogic();
  }
  if (action==='check') return submit(session.grid.picks.every((p,i) => p===session.grid.solution[i]));
}
