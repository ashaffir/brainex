'use strict';

const measures = {
  accuracy: {name:'Accuracy', unit:'%', delta:'percentage points'},
  hitRate: {name:'Stars detected', unit:'%', delta:'percentage points'},
  falseAlarmRate: {name:'False alarms', unit:'%', delta:'percentage points'},
  speed: {name:'Correct-response time', unit:' ms', delta:'ms'},
  correct: {name:'Correct per minute', unit:'/min', delta:'correct/min'}
};

function dayKey(time) {
  const date = new Date(time);
  return Date.UTC(date.getFullYear(),date.getMonth(),date.getDate());
}

function dayLabel(day) {
  return new Date(day).toLocaleDateString(undefined,{month:'short',day:'numeric',timeZone:'UTC'});
}

function medianOf(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a,b) => a-b);
  const middle = Math.floor(sorted.length/2);
  return (sorted[middle]+sorted[Math.floor((sorted.length-1)/2)])/2;
}

function sessionPoints(rows,measure,level) {
  return rows.map(r => {
    const result = r.bins ? r.bins[level-1] : r;
    let value = result.speed;
    let count = result.correct;
    if (measure === 'accuracy') {
      count = result.attempts;
      value = count ? 100*result.correct/count : null;
    } else if (measure === 'hitRate') {
      count = result.targets;
      value = count ? 100*result.hits/count : null;
    } else if (measure === 'falseAlarmRate') {
      count = result.attempts-result.targets;
      const correctRejections = result.correct-result.hits;
      value = count ? 100*(count-correctRejections)/count : null;
    } else if (measure === 'correct') {
      count = 1;
      value = result.correct;
    }
    return {day:dayKey(r.time),value,count,correct:result.correct,level:r.level,attempts:r.attempts};
  });
}

function summarize(points,measure) {
  const scored = points.filter(p => p.value != null);
  const count = scored.reduce((n,p) => n+p.count,0);
  let value = null;
  if (scored.length) {
    if (measure === 'speed') value = medianOf(scored.map(p => p.value));
    else value = scored.reduce((sum,p) => sum+p.value*p.count,0)/count;
  }
  return {value,count};
}

function practiceDays(points,measure) {
  const groups = new Map();
  for (const point of points) {
    if (!groups.has(point.day)) groups.set(point.day,[]);
    groups.get(point.day).push(point);
  }
  return [...groups].map(([day,sessions]) => {
    const attempts = sessions.reduce((n,p) => n+p.attempts,0);
    const level = attempts && sessions[0].level !== undefined
      ? sessions.reduce((n,p) => n+p.attempts*(p.level ?? 0),0)/attempts : null;
    return {day,sessions,level,...summarize(sessions,measure)};
  });
}

function numberText(value) {
  return String(Number(value.toFixed(1)));
}

function describeTrend(days,measure) {
  const valid = days.filter(d => d.value != null);
  if (valid.length < 6) return ['Too early to establish a trend',valid.length+' of 6 comparable practice days available.'];
  const six = valid.slice(-6);
  const first = summarize(six.slice(0,3).flatMap(d => d.sessions),measure);
  const last = summarize(six.slice(3).flatMap(d => d.sessions),measure);
  if (measure !== 'correct' && Math.min(first.count,last.count)<10) {
    return ['Too early to establish a trend','Each three-day group needs at least 10 measured answers for this comparison.'];
  }
  const metric = measures[measure];
  const diff = Number((last.value-first.value).toFixed(1));
  let headline = 'Holding steady';
  if (diff) headline = ((['speed','falseAlarmRate'].includes(measure) ? diff<0 : diff>0) ? 'Improving' : 'Declining')+' on this measure';
  return [headline,`Earlier three practice days: ${numberText(first.value)}${metric.unit}. Recent three: ${numberText(last.value)}${metric.unit}. This describes your recorded performance over those days.`];
}

function timelinePlot(days,key,title,unit,min,max) {
  const earliest = days[0].day, latest = days.at(-1).day;
  const x = day => earliest===latest ? 50 : 1+98*(day-earliest)/(latest-earliest);
  const y = value => 94 - 84*(value-min)/(max-min);
  let lines = '', markers = '', previous = null;
  for (const day of days) {
    if (day[key] == null) { previous=null; continue; }
    if (previous) lines += `<line class="data-line" x1="${x(previous.day)}%" x2="${x(day.day)}%" y1="${y(previous[key])}" y2="${y(day[key])}"/>`;
    markers += `<circle cx="${x(day.day)}%" cy="${y(day[key])}" r="4"><title>${dayLabel(day.day)} · ${numberText(day[key])}${unit}</title></circle>`;
    previous=day;
  }
  const ticks = [max,(min+max)/2,min];
  return `<figure class="timeline-plot plot-${key}"><figcaption>${title}</figcaption><div class="plot-body">
    <div class="plot-scale">${ticks.map(t => '<span>'+numberText(t)+'</span>').join('')}</div>
    <svg height="104" role="img" aria-label="${title}. Daily values are available in the chart data table.">
    ${ticks.map(t => `<line x1="0" x2="100%" y1="${y(t)}" y2="${y(t)}" class="plot-grid"/>`).join('')}${lines}${markers}</svg></div></figure>`;
}

async function loadTimeline(latest) {
  const panel = document.querySelector('#personal-panel');
  panel.textContent = 'Loading progress…';
  try {
    const {timeline} = await api('comparison?game='+encodeURIComponent(latest.id));
    if (!panel.isConnected) return;
    const adaptive = latest.nextLevel != null;
    const options = latest.id === 'watch' ? ['hitRate','falseAlarmRate'] : ['accuracy'];
    if (['attention','choice'].includes(latest.id)) options.push('speed');
    if (latest.id==='numbers' && !adaptive && latest.total!==undefined) options.push('correct');
    const levels = [1,2,3,4].filter(n => timeline.some(r => r.bins?.[n-1].attempts>0));
    if (!levels.includes(dashboardLevel)) dashboardLevel = levels[0] ?? 1;
    if (!options.includes(dashboardMetric)) dashboardMetric = options[0];
    function draw() {
      const measure = dashboardMetric, metric = measures[measure];
      const points = sessionPoints(timeline,measure,dashboardLevel);
      const days = practiceDays(points,measure);
      if (!days.length) { panel.textContent='Complete a session to start your timeline.'; return; }
      const [headline,detail] = describeTrend(days,measure);
      const measured = points.filter(p => p.value != null);
      let change = 'Another comparable session will show your latest change.';
      if (measured.length >= 2) {
        const diff = Number((measured.at(-1).value-measured.at(-2).value).toFixed(1));
        change = diff ? (diff>0?'+':'')+diff+' '+metric.delta+' versus the previous measured session.' : 'No change from the previous measured session.';
      }
      const max = metric.unit==='%' ? 100 : Math.max(1,...days.map(d => Math.ceil(d.value || 0)));
      panel.innerHTML = `<span class="tag">${games[latest.id].title}${latest.recallMode?' · '+latest.recallMode+' recall':''}</span>
        <h2>Your progress over time</h2><div class="timeline-controls"><label>Measure <select id="metric-select">${options.map(k => '<option value="'+k+'" '+(k===measure?'selected':'')+'>'+measures[k].name+'</option>').join('')}</select></label>
        ${levels.length ? '<label>Training level <select id="level-select">'+levels.map(n => '<option '+(n===dashboardLevel?'selected':'')+'>'+n+'</option>').join('')+'</select></label>' : ''}</div>
        <h3 class="trend-headline">${headline}</h3><p>${detail}</p>
        ${timelinePlot(days,'value',metric.name+(adaptive?' · level '+dashboardLevel:' · fixed format'),metric.unit,0,max)}
        ${adaptive ? timelinePlot(days,'level','Average difficulty played · all rounds','',1,4) : '<p class="quiet">These sessions used the fixed format. Adaptive sessions record difficulty.</p>'}
        <div class="time-ends plot-dates ${days.length===1?'single-date':''}"><span>${dayLabel(days[0].day)}</span>${days.length>1?'<span>'+dayLabel(days.at(-1).day)+'</span>':''}</div>
        <p><b>Latest session change</b> · ${change}</p>
        <details><summary>Chart data · ${points.length} sessions</summary><p>Showing up to 60 sessions of this format. Each point is one practice day. ${latest.id === 'watch' ? 'Stars detected is the percentage of stars you responded to. False alarms is the percentage of other symbols you responded to. Both use the selected level.' : 'Accuracy pools the answers at the selected level. Response time uses the median of session medians.'}</p>
        <table class="timeline-table"><thead><tr><th>Date</th><th>${metric.name}</th><th>Measured</th>${adaptive?'<th>Avg. level</th>':''}</tr></thead><tbody>${days.map(d => '<tr><td>'+new Date(d.day).toLocaleDateString(undefined,{timeZone:'UTC'})+'</td><td>'+(d.value==null?'—':numberText(d.value)+metric.unit)+'</td><td>'+d.count+'</td>'+(adaptive?'<td>'+(d.level==null?'—':numberText(d.level))+'</td>':'')+'</tr>').join('')}</tbody></table></details>`;
      panel.querySelectorAll('select').forEach(select => {
        select.onchange = () => {
          if (select.id==='metric-select') dashboardMetric=select.value;
          else dashboardLevel=Number(select.value);
          draw();
          panel.querySelector('#'+select.id).focus();
        };
      });
    }
    draw();
  } catch {
    if (panel.isConnected) {
      panel.innerHTML = '<p>Could not load the timeline.</p><button class="secondary">Retry</button>';
      panel.querySelector('button').onclick = () => loadTimeline(latest);
    }
  }
}

// Whitehall II, supplementary Table A: male complete cases, written semantic fluency.
const fluencyGroups = {
  '50–54': {n:1246,mean:17.14,sd:3.80},
  '55–59': {n:852,mean:16.39,sd:3.93}
};
const fluencyDialog = document.querySelector('#fluency-test');
const fluencyBody = document.querySelector('#fluency-body');
let fluencyRun;

function renderBenchmark() {
  const panel = document.querySelector('#comparison-panel');
  const saved = snapshot.benchmark;
  let result = '';
  if (saved) {
    const ref = fluencyGroups[saved.band];
    const max = Math.max(30,saved.score+2);
    const diff = Number((saved.score-ref.mean).toFixed(2));
    result = `<section class="fluency-result"><span class="tag">Men aged ${saved.band} · ${ref.n.toLocaleString()} participants</span>
      <h3>You named ${saved.score} distinct animals</h3><p>Group mean ${ref.mean.toFixed(2)}. Your count was ${Math.abs(diff).toFixed(2)} names ${diff>=0?'above':'below'} that mean.</p>
      <div class="reference-axis" role="img" aria-label="Your score ${saved.score}. Mean ${ref.mean}, standard deviation ${ref.sd}.">
        <i class="reference-band" style="left:${100*(ref.mean-ref.sd)/max}%;width:${200*ref.sd/max}%"></i>
        <i class="reference-mean" style="left:${100*ref.mean/max}%"></i><i class="reference-you" style="left:${100*saved.score/max}%"></i></div>
      <div class="time-ends"><span>0</span><span>${max} names</span></div>
      <p class="plot-legend"><b>● You</b> · │ Group mean · Shaded band: mean ± one standard deviation (${(ref.mean-ref.sd).toFixed(2)}–${(ref.mean+ref.sd).toFixed(2)})</p>
      <small>Self-scored on ${new Date(saved.time).toLocaleDateString()}. Repeating this task can raise scores through practice.</small></section>`;
  }
  panel.innerHTML = `<span class="tag">Written animal fluency</span><h2>Your age-group comparison</h2>
    ${result || '<p>Take a one-minute pen-and-paper benchmark to place your score beside published results for men in your age band.</p>'}
    <button class="primary game-btn" data-benchmark>${saved?'Repeat benchmark':'Take the benchmark'} →</button>
    <p class="quiet">Age-group standing is unavailable for the training games. This comparison applies only to the written benchmark.</p>
    <details><summary>Research and scoring</summary>
    <p>Whitehall II tested written animal naming in English for one minute. Among male UK civil servants who completed all five cognitive tests, men aged 50–54 averaged 17.14 names (SD 3.80); men aged 55–59 averaged 16.39 (SD 3.93). The authors published means and standard deviations, which support a comparison with the mean. They did not report percentile cutoffs in this table. Home administration and self-scoring may affect comparability.</p>
    <a href="https://doi.org/10.1136/bmj.d7622">Study and procedure</a> · <a href="https://www.ebi.ac.uk/europepmc/webservices/rest/PMC3281313/supplementaryFiles">Supplementary Table A (ZIP)</a></details>`;
  panel.querySelector('[data-benchmark]').onclick = openFluency;
}

function fluencyScreen(title,body) {
  fluencyBody.innerHTML = `<div class="game-top"><span class="eye">Written animal fluency</span><button type="button" class="close" aria-label="Close benchmark">×</button></div><h2 class="game-title" id="fluency-title">${title}</h2>${body}`;
  fluencyBody.querySelector('.close').onclick = () => fluencyDialog.close();
}

function openFluency() {
  fluencyRun = {key:randomKey(16)};
  fluencyScreen('Get a pen and paper',`<p class="game-text">When you press Start, write as many different animal names in English as you can in one minute. Work unaided, without rehearsing. Stop at zero. Keep the timer visible and sound on for the end tone.</p>
    <form><label>Male reference group <select name="band" required><option value="">Choose your age band</option>${Object.keys(fluencyGroups).map(b => '<option '+(snapshot.benchmark?.band===b?'selected':'')+'>'+b+'</option>').join('')}</select></label>
    <p class="quiet">Only your final count and age band are saved.</p><button class="primary game-btn">Start 60 seconds</button></form>`);
  fluencyBody.querySelector('form').onsubmit = e => {
    e.preventDefault();
    fluencyRun.band = e.target.elements.band.value;
    beginFluency();
  };
  fluencyDialog.showModal();
}

function beginFluency() {
  const run = fluencyRun;
  run.deadline = performance.now()+60000;
  fluencyScreen('Write animal names', '<p>Stop writing when the timer reaches zero.</p><p class="score" role="timer">60 s</p>');
  // Schedule the stop tone on the audio clock, independently of UI repaints.
  try {
    const ctx = new AudioContext();
    run.audio = ctx;
    ctx.resume().then(() => {
      if (run!==fluencyRun || !fluencyDialog.open) return;
      const start = ctx.currentTime+Math.max(0,(run.deadline-performance.now())/1000);
      const tone = ctx.createOscillator(), gain = ctx.createGain();
      gain.gain.value = 0.10;
      tone.connect(gain).connect(ctx.destination);
      tone.start(start); tone.stop(start+0.4);
    }).catch(() => {});
  } catch { /* The visible timer also signals the end. */ }
  run.timer = setInterval(() => {
    const remaining = Math.ceil((run.deadline-performance.now())/1000);
    if (remaining > 0) fluencyBody.querySelector('[role=timer]').textContent = remaining+' s';
    else { clearInterval(run.timer); scoreFluency(run); }
  },100);
}

function scoreFluency(run) {
  fluencyScreen('Stop writing',`<form><p>Count the different valid animal names you wrote before time ran out. Count repeats and singular/plural variants of the same name once. Exclude non-animals and anything added afterward.</p>
    <label>Your count <input name="score" type="number" min="0" max="999" step="1" required></label>
    <button class="primary game-btn">Save and compare</button><p role="status"></p></form>`);
  const form = fluencyBody.querySelector('form');
  form.elements.score.focus();
  form.onsubmit = async e => {
    e.preventDefault();
    const score = Number(form.elements.score.value);
    const submit = form.querySelector('button');
    submit.disabled = true;
    form.elements.score.disabled = true;
    try {
      await api('fluency',{band:run.band,key:run.key,score});
      await refresh();
      if (run===fluencyRun && fluencyDialog.open) fluencyDialog.close();
    } catch {
      form.querySelector('[role=status]').textContent = 'Could not confirm the save. Retry to see your result.';
      submit.disabled = false;
    }
  };
}
fluencyDialog.addEventListener('close',() => {
  clearInterval(fluencyRun?.timer);
  fluencyRun?.audio?.close().catch(() => {});
  fluencyRun = null;
});
window.addEventListener('hashchange',() => { if (fluencyDialog.open) fluencyDialog.close(); });
