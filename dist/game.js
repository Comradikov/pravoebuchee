(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const categories = window.CATEGORIES;
  const colors = ['#deff75', '#a7e9ff', '#ebbcff'];
  const symbols = ['◆', '▲', '●'];
  const key = 'corruption-case-v1';
  const fmt = n => new Intl.NumberFormat('ru-RU').format(n);
  const clone = x => JSON.parse(JSON.stringify(x));
  const question = id => { const [c, q] = id.split('-').map(Number); return { category: categories[c], data: categories[c].questions[q], points: (q + 1) * 100 }; };
  const validId = id => /^[0-4]-[0-4]$/.test(id);
  const fresh = (names = ['Команда 1', 'Команда 2', 'Команда 3'], hp = 5000, seconds = 60) => ({version:1,names,maxHp:hp,hp,seconds,scores:[0,0,0],current:0,done:{},active:null});
  let state = fresh(), history = [], interval = null, deadline = null, toastTimeout, saveAvailable = true;
  function valid(s) {
    return s && s.version === 1 && Array.isArray(s.names) && s.names.length === 3 && s.names.every(n => typeof n === 'string' && n.trim() && n.length <= 24) && [3500,5000,6500,7500].includes(s.maxHp) && Number.isInteger(s.hp) && s.hp >= 0 && s.hp <= s.maxHp && [0,30,60,90].includes(s.seconds) && Array.isArray(s.scores) && s.scores.length === 3 && s.scores.every(n => Number.isInteger(n) && n >= 0 && n <= 7500) && [0,1,2].includes(s.current) && s.done && typeof s.done === 'object' && !Array.isArray(s.done) && Object.entries(s.done).every(([id,t])=>validId(id) && (t === null || [0,1,2].includes(t))) && (!s.active || (validId(s.active.id) && [0,1,2].includes(s.active.starter) && Number.isInteger(s.active.attempts) && s.active.attempts >= 0 && s.active.attempts <= 3 && typeof s.active.revealed === 'boolean' && typeof s.active.resolved === 'boolean' && Number.isInteger(s.active.remaining) && s.active.remaining >= 0 && s.active.remaining <= s.seconds));
  }
  try {
    const stored = JSON.parse(localStorage.getItem(key));
    if (stored && valid(stored.state)) { state = stored.state; history = Array.isArray(stored.history) ? stored.history.filter(valid).slice(-60) : []; }
  } catch { /* Недоступное или повреждённое хранилище не мешает игре. */ }
  function save() {
    try { localStorage.setItem(key, JSON.stringify({state, history})); }
    catch { saveAvailable = false; $('saveStatus').textContent = 'Автосохранение недоступно — не закрывайте вкладку'; }
  }
  function checkpoint() { syncTimer(); history.push(clone(state)); if(history.length > 60) history.shift(); }
  function finished() { return state.hp === 0 || Object.keys(state.done).length === 25; }
  function toast(message) { $('toast').textContent = message; $('toast').classList.add('visible'); clearTimeout(toastTimeout); toastTimeout = setTimeout(() => $('toast').classList.remove('visible'), 3400); }
  function render() {
    document.documentElement.style.setProperty('--team', colors[state.current]);
    $('teams').replaceChildren();
    state.names.forEach((name, i) => {
      const el = document.createElement('article'); el.className = 'team' + (state.current === i && !finished() ? ' active' : ''); el.style.setProperty('--team', colors[i]);
      el.innerHTML = '<div class="team-avatar"></div><div class="team-name"><strong></strong><small></small></div><div class="team-score"><strong></strong><small>очков</small></div>';
      el.querySelector('.team-avatar').textContent = symbols[i]; el.querySelector('.team-name strong').textContent = name;
      el.querySelector('.team-name small').textContent = finished() ? 'Игра завершена' : state.current === i ? 'Отвечает' : 'Ожидание хода';
      el.querySelector('.team-score strong').textContent = fmt(state.scores[i]); $('teams').append(el);
    });
    $('hpText').textContent = `${fmt(state.hp)} / ${fmt(state.maxHp)}`;
    $('hpFill').style.width = `${100 * state.hp / state.maxHp}%`;
    $('bossCard').classList.toggle('low-health', state.hp / state.maxHp <= .3);
    $('bossCard').classList.toggle('defeated', state.hp === 0);
    $('hpBar').setAttribute('aria-valuenow', state.hp); $('hpBar').setAttribute('aria-valuemax', state.maxHp);
    $('bossMood').textContent = state.hp === 0 ? 'Побеждён' : `Осталось ${Math.ceil(100 * state.hp / state.maxHp)}%`;
    $('currentTeam').textContent = finished() ? 'игра завершена' : state.names[state.current];
    $('completed').textContent = `${Object.keys(state.done).length} / 25 сыграно`;
    $('undoButton').disabled = !history.length;
    $('resumeButton').hidden = !state.active;
    $('resultsButton').hidden = !finished();
    $('board').replaceChildren();
    categories.forEach((category, c) => {
      const column = document.createElement('div'); column.className = 'category';
      const heading = document.createElement('div'); heading.className = 'category-heading';
      const icon = document.createElement('span');
      icon.className = 'category-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = category.icon;
      const title = document.createElement('h3');
      title.textContent = category.name;
      heading.append(icon, title);
      column.append(heading);
      category.questions.forEach((_, q) => {
        const id = `${c}-${q}`, used = Object.hasOwn(state.done, id), cell = document.createElement('button');
        cell.className = 'question-cell' + (used ? ' used' : ''); cell.dataset.question = id;
        cell.disabled = used || !!state.active || finished();
        cell.setAttribute('aria-label', `${category.name}, ${(q+1)*100} очков${used ? ', сыграно' : ''}`);
        if (used) { cell.textContent = state.done[id] === null ? '—' : '✓'; const name = document.createElement('small'); name.textContent = state.done[id] === null ? 'без ответа' : state.names[state.done[id]]; cell.append(name); }
        else cell.textContent = (q+1)*100;
        cell.addEventListener('click', () => choose(id)); column.append(cell);
      }); $('board').append(column);
    });
    if (!saveAvailable) $('saveStatus').textContent = 'Автосохранение недоступно — не закрывайте вкладку';
  }
  function syncTimer() {
    if (deadline !== null && state.active) state.active.remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
  }
  function pauseTimer() { syncTimer(); clearInterval(interval); interval = null; deadline = null; renderTimer(); save(); }
  function renderTimer() {
    const a = state.active; if (!a) return;
    $('timer').textContent = state.seconds ? `${String(Math.floor(a.remaining/60)).padStart(2,'0')}:${String(a.remaining%60).padStart(2,'0')}` : '∞';
    $('timer').classList.toggle('expired', !!state.seconds && a.remaining === 0);
    $('timerToggle').hidden = !state.seconds || a.resolved || a.revealed;
    $('timerToggle').textContent = interval ? 'Пауза' : a.remaining === 0 ? 'Ещё время' : 'Продолжить';
    $('timerHint').textContent = a.resolved || a.revealed ? 'Ответ открыт' : !state.seconds ? 'Без ограничения времени' : a.remaining === 0 ? 'Время вышло. Решение за ведущим.' : interval ? 'Время на обсуждение' : 'Таймер на паузе';
  }
  function startTimer() {
    const a = state.active; if (!a || a.resolved || a.revealed || !state.seconds || interval) { renderTimer(); return; }
    if(a.remaining === 0) a.remaining = state.seconds;
    deadline = Date.now() + a.remaining*1000;
    interval = setInterval(() => { syncTimer(); if (state.active.remaining === 0) { pauseTimer(); toast('Время вышло — ведущий оценивает ответ'); } renderTimer(); save(); }, 250);
    renderTimer();
  }
  function openQuestion(autoStart = false) {
    if(!state.active) return;
    renderQuestion(); if(!$('questionDialog').open) $('questionDialog').showModal();
    if(autoStart) startTimer();
  }
  function choose(id) {
    if(state.active || finished() || Object.hasOwn(state.done,id)) return;
    checkpoint(); state.active = {id,starter:state.current,attempts:0,revealed:false,resolved:false,remaining:state.seconds};
    save(); render(); openQuestion(true);
  }
  function renderQuestion() {
    const a = state.active; if(!a) return; const q = question(a.id);
    $('questionMeta').textContent = `${q.category.name} / ${q.points} очков`;
    $('questionText').textContent = q.data[0];
    $('answeringTeam').textContent = a.resolved ? 'Вопрос завершён' : `Отвечает: ${state.names[state.current]}`;
    $('attempts').textContent = a.resolved ? '' : `Попытка ${a.attempts+1} из 3`;
    $('answerPanel').hidden = !a.revealed;
    // Ответ не вставляется в документ до его открытия ведущим.
    $('answerText').textContent = a.revealed ? q.data[1] : '';
    $('answerNote').textContent = a.revealed ? q.data[2] : '';
    $('answerSource').hidden = !a.revealed || !q.data[3];
    if(a.revealed && q.data[3]) $('answerSource').href = q.data[3]; else $('answerSource').removeAttribute('href');
    $('awardPanel').hidden = a.resolved;
    $('awardTitle').textContent = `Кому начислить ${q.points} очков?`;
    $('awardTeams').replaceChildren();
    state.names.forEach((name, team) => {
      const button = document.createElement('button');
      button.className = 'award-button';
      button.style.setProperty('--team', colors[team]);
      const label = document.createElement('span'); label.textContent = name;
      const points = document.createElement('strong'); points.textContent = `+${q.points}`;
      button.append(label, points);
      button.disabled = a.resolved;
      button.addEventListener('click', () => judge(true, team));
      $('awardTeams').append(button);
    });
    $('revealButton').hidden = a.revealed; $('wrongButton').hidden = a.resolved;
    $('nextButton').hidden = !a.resolved;
    $('nextButton').textContent = finished() ? 'Итоги игры' : 'К вопросам';
    $('wrongButton').textContent = a.revealed || a.attempts === 2 ? 'Не засчитывать' : 'Неверно → перехват';
    $('questionHelp').textContent = a.resolved ? 'Сверьте ответ и обсудите его с командами.' : a.revealed ? 'Выберите команду, которой засчитываете ответ, или закройте вопрос без очков.' : 'Очки можно отдать любой команде: нажмите её название ниже. «Неверно» передаёт вопрос следующей команде.';
    renderTimer();
  }
  function reveal() { if(!state.active || state.active.revealed) return; checkpoint(); pauseTimer(); state.active.revealed = true; save(); renderQuestion(); render(); }
  function judge(correct, recipient) {
    const a = state.active; if(!a || a.resolved) return;
    if(correct && ![0,1,2].includes(recipient)) return;
    checkpoint(); pauseTimer(); const q = question(a.id);
    if(correct) {
      state.current = recipient;
      state.scores[state.current] += q.points; state.hp = Math.max(0, state.hp-q.points); state.done[a.id] = state.current; a.resolved = true; a.revealed = true;
      toast(`${state.names[state.current]}: +${q.points} очков`);
      $('damage').textContent = `−${q.points}`; $('damage').classList.remove('animate'); void $('damage').offsetWidth; $('damage').classList.add('animate'); $('bossCard').classList.add('hit'); setTimeout(() => $('bossCard').classList.remove('hit'),700);
    } else {
      a.attempts++;
      if(a.revealed || a.attempts === 3) { state.done[a.id] = null; state.current = (a.starter+1)%3; a.resolved = true; a.revealed = true; toast('Вопрос закрыт без очков'); }
      else { state.current = (state.current+1)%3; a.remaining = state.seconds; toast(`Перехват: ${state.names[state.current]}`); }
    }
    save(); render(); renderQuestion(); if(!a.resolved) startTimer();
  }
  function closeQuestion() { pauseTimer(); $('questionDialog').close(); render(); }
  function next() {
    if(!state.active?.resolved) return;
    pauseTimer(); state.active = null; save(); $('questionDialog').close(); render(); if(finished()) showResults();
  }
  function undo() {
    if(!history.length) return; pauseTimer(); state = history.pop(); save(); render();
    $('resultsDialog').close(); if(state.active) openQuestion(); else $('questionDialog').close(); toast('Последнее действие отменено');
  }
  function showResults() {
    if(!finished()) return;
    const won = state.hp === 0, max = Math.max(...state.scores), winners = state.names.filter((_,i)=>state.scores[i]===max);
    $('resultsTitle').textContent = won ? 'Куратор разоблачён' : 'Вопросы закончились';
    $('resultSymbol').textContent = won ? 'ПОБЕДА' : 'ИГРА ЗАВЕРШЕНА';
    $('resultsSubtitle').textContent = `${won ? 'Команды победили вместе. ' : 'Куратор остался в игре. '}${winners.length === 1 ? 'Первое место: ' + winners[0] + '.' : 'Ничья: ' + winners.join(', ') + '.'}`;
    $('ranking').replaceChildren();
    [...state.scores.keys()].sort((a,b)=>state.scores[b]-state.scores[a]).forEach(i => {
      const row = document.createElement('div'); row.className = 'ranking-row';
      const rank = document.createElement('span'); rank.textContent = String(1+state.scores.filter(s=>s>state.scores[i]).length).padStart(2,'0');
      const name = document.createElement('strong'); name.textContent = state.names[i]; const score = document.createElement('b'); score.textContent = fmt(state.scores[i]); row.append(rank,name,score); $('ranking').append(row);
    });
    $('resultStats').textContent = `Верных ответов: ${Object.values(state.done).filter(t=>t!==null).length} из ${Object.keys(state.done).length} сыгранных · Здоровье Куратора: ${fmt(state.hp)}`;
    if(!$('resultsDialog').open) $('resultsDialog').showModal();
  }
  function settings() {
    pauseTimer(); const form = $('settingsForm'); state.names.forEach((n,i)=>form.elements['team'+i].value=n); form.elements.hp.value=state.maxHp; form.elements.seconds.value=state.seconds;
    $('settingsDialog').showModal();
  }
  $('settingsForm').addEventListener('submit', e => {
    e.preventDefault(); const form = e.currentTarget; const names = [0,1,2].map(i=>form.elements['team'+i].value.trim());
    if(names.some(n=>!n)) { toast('Введите название каждой команды'); return; }
    pauseTimer(); state = fresh(names, Number(form.elements.hp.value),Number(form.elements.seconds.value)); history=[];
    document.querySelectorAll('dialog[open]').forEach(d=>d.close()); save(); render(); toast(`Первый ход: ${state.names[0]}`);
  });
  $('wrongButton').addEventListener('click',()=>judge(false));
  $('revealButton').addEventListener('click',reveal); $('nextButton').addEventListener('click',next);
  $('closeQuestion').addEventListener('click',closeQuestion); $('questionDialog').addEventListener('cancel',()=>pauseTimer());
  $('questionDialog').addEventListener('close',()=>{if(interval)pauseTimer();});
  $('resumeButton').addEventListener('click',()=>openQuestion()); $('timerToggle').addEventListener('click',()=>interval?pauseTimer():startTimer());
  $('undoButton').addEventListener('click',undo); $('settingsButton').addEventListener('click',settings);
  $('rulesButton').addEventListener('click',()=>{pauseTimer();$('rulesDialog').showModal();});
  $('resultsButton').addEventListener('click',showResults); $('playAgain').addEventListener('click',()=>{$('resultsDialog').close();settings();});
  document.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',()=>$(b.dataset.close).close()));
  $('fullscreenButton').addEventListener('click',async()=>{try {if(document.fullscreenElement) await document.exitFullscreen();else await document.documentElement.requestFullscreen();} catch {toast('Полный экран недоступен. Используйте F11 в браузере.');}});
  document.addEventListener('visibilitychange',()=>{if(document.hidden && interval) pauseTimer();});
  window.addEventListener('pagehide',()=>{syncTimer();save();});
  render(); save();
})();
