const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

// Minimal DOM adapter: exercises the actual event handlers and saved game state.
// It does not replace a browser layout/accessibility check.
function game(saved) {
  class Element {
    constructor() { this.children=[]; this.handlers={}; this.hidden=false; this.style={setProperty(){}}; this.classList={add(){},remove(){},toggle(){}}; this.dataset={}; this.selectors={}; this.open=false; }
    addEventListener(event, fn) { this.handlers[event]=fn; }
    querySelector(selector) { return this.selectors[selector] ??= new Element(); }
    append(...children) { this.children.push(...children); }
    replaceChildren() { this.children=[]; }
    setAttribute() {} removeAttribute() {}
    showModal() { this.open=true; } close() { this.open=false; this.handlers.close?.(); }
    click() { if(!this.disabled) this.handlers.click?.(); }
  }
  const elements={}; const get=id=>elements[id]??=new Element();
  get('settingsForm').elements=Object.fromEntries(['team0','team1','team2','hp','seconds'].map(k=>[k,{value:''}]));
  let stored = saved ? JSON.stringify(saved) : null, now=100000, timer=null;
  const context=vm.createContext({console,Intl,window:{addEventListener(){}},document:{getElementById:get,documentElement:new Element(),createElement:()=>new Element(),querySelectorAll:()=>[],addEventListener(){}},localStorage:{getItem:()=>stored,setItem:(_,v)=>stored=v},setTimeout:()=>1,clearTimeout(){},setInterval:fn=>{timer=fn;return 1;},clearInterval:()=>timer=null,Date:class extends Date {static now(){return now;}}});
  for(const f of ['questions.js','game.js']) vm.runInContext(fs.readFileSync(path.join(__dirname,'../dist',f),'utf8'),context,{filename:f});
  return {get,award:team=>get('awardTeams').children[team ?? JSON.parse(stored).state.current].click(),click:id=>get(id).click(),state:()=>JSON.parse(stored).state,snapshot:()=>JSON.parse(stored),choose:(c,q)=>get('board').children[c].children[q+1].click(),advance:ms=>{now+=ms;timer?.();},newGame(hp='5000',seconds='60'){get('settingsButton').click();get('settingsForm').elements.hp.value=hp;get('settingsForm').elements.seconds.value=seconds;get('settingsForm').handlers.submit({preventDefault(){},currentTarget:get('settingsForm')});}};
}

test('25 questions; correct answer scores, damages and keeps turn; cannot score twice',()=>{
  const g=game(); assert.equal(g.get('board').children.length,5);g.choose(0,0);g.award();g.award();
  assert.deepEqual(g.state().scores,[100,0,0]);assert.equal(g.state().hp,4900);assert.equal(g.state().current,0);assert.equal(g.state().done['0-0'],0);
  g.click('nextButton');g.choose(0,0);assert.equal(g.state().active,null);
});
test('wrong answer passes same question to next team; third team can steal',()=>{
  const g=game();g.choose(1,4);g.advance(10000);g.click('wrongButton');assert.equal(g.state().active.id,'1-4');assert.equal(g.state().active.remaining,60);assert.equal(g.state().current,1);
  g.click('wrongButton');g.award();assert.deepEqual(g.state().scores,[0,0,500]);assert.equal(g.state().current,2);assert.equal(g.state().hp,4500);
});
test('three errors close question and rotate from original selecting team',()=>{
  const g=game();g.choose(0,1);for(let i=0;i<3;i++)g.click('wrongButton');assert.equal(g.state().done['0-1'],null);assert.equal(g.state().current,1);assert.equal(g.state().hp,5000);assert.equal(g.state().active.resolved,true);
});
test('revealing answer disables steal; undo restores unrevealed attempt',()=>{
  const g=game();g.choose(2,2);assert.equal(g.get('answerText').textContent,'');g.click('revealButton');assert.ok(g.get('answerText').textContent.length);g.click('wrongButton');assert.equal(g.state().active.resolved,true);assert.equal(g.state().current,1);
  g.click('undoButton');assert.equal(g.state().current,0);assert.equal(g.state().active.resolved,false);g.click('undoButton');assert.equal(g.state().active.revealed,false);assert.equal(g.get('answerText').textContent,'');
});
test('undo damage restores HP, scores and playable question',()=>{
  const g=game();g.choose(3,4);g.award();g.click('nextButton');g.click('undoButton');assert.equal(g.state().hp,5000);assert.deepEqual(g.state().scores,[0,0,0]);assert.deepEqual(g.state().done,{});assert.equal(g.state().active.id,'3-4');assert.equal(g.state().active.resolved,false);
});
test('timer expiry does not score or transfer; pause and reload preserve remaining time',()=>{
  const g=game();g.choose(0,0);g.advance(15000);g.click('closeQuestion');assert.equal(g.state().active.remaining,45);g.advance(999000);assert.equal(g.state().active.remaining,45);
  const loaded=game(g.snapshot());loaded.click('resumeButton');assert.equal(loaded.get('timer').textContent,'00:45');loaded.click('timerToggle');loaded.advance(46000);assert.equal(loaded.state().current,0);assert.deepEqual(loaded.state().done,{});assert.equal(loaded.state().active.remaining,0);
});
test('HP clamps at zero; results include ties; board is locked',()=>{
  const g=game();g.newGame('3500');for(const [c,q] of [[0,4],[1,4],[2,4],[3,4],[4,4],[0,3],[1,3],[2,3]]) {g.choose(c,q);g.award();g.click('nextButton');}
  assert.equal(g.state().hp,0);assert.equal(g.get('resultsDialog').open,true);g.choose(4,0);assert.equal(g.state().active,null);
});
test('all questions exhausted while boss lives ends game with a tie',()=>{
  const g=game();for(let c=0;c<5;c++)for(let q=0;q<5;q++){g.choose(c,q);for(let i=0;i<3;i++)g.click('wrongButton');g.click('nextButton');}
  assert.equal(g.state().hp,5000);assert.equal(Object.keys(g.state().done).length,25);assert.equal(g.get('resultsDialog').open,true);assert.match(g.get('resultsSubtitle').textContent,/Ничья/);
});
test('new game resets scores, questions and undo; no timer mode works',()=>{
  const g=game();g.choose(4,4);g.award();g.click('nextButton');g.newGame('6500','0');assert.equal(g.state().hp,6500);assert.deepEqual(g.state().scores,[0,0,0]);assert.deepEqual(g.state().done,{});assert.equal(g.get('undoButton').disabled,true);g.choose(0,0);assert.equal(g.get('timer').textContent,'∞');g.advance(100000);assert.equal(g.state().active.remaining,0);
});
test('corrupt persisted state falls back to a fresh playable game',()=>{
  const g=game({state:{version:1,names:'invalid'},history:[]});assert.equal(g.state().hp,5000);g.choose(0,0);assert.equal(g.state().active.id,'0-0');
});

test('host awards an off-turn team; question ownership, next turn and undo stay consistent',()=>{
  const g=game();g.choose(0,3);g.award(2);
  assert.deepEqual(g.state().scores,[0,0,400]);assert.equal(g.state().current,2);assert.equal(g.state().done['0-3'],2);assert.equal(g.state().hp,4600);
  g.click('nextButton');g.click('undoButton');assert.deepEqual(g.state().scores,[0,0,0]);assert.equal(g.state().current,0);assert.equal(g.state().hp,5000);
  g.award(1);assert.deepEqual(g.state().scores,[0,400,0]);assert.equal(g.state().done['0-3'],1);
});
test('all three recipients remain available after reveal and reload; repeated click cannot duplicate points',()=>{
  const g=game();g.choose(1,4);g.click('wrongButton');g.click('revealButton');
  const loaded=game(g.snapshot());loaded.click('resumeButton');assert.equal(loaded.get('awardTeams').children.length,3);
  const button=loaded.get('awardTeams').children[0];button.click();button.click();
  assert.deepEqual(loaded.state().scores,[500,0,0]);assert.equal(loaded.state().hp,4500);assert.equal(loaded.state().done['1-4'],0);assert.equal(loaded.get('awardPanel').hidden,true);
});
