import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {add,createMatch,load,save,W,H} from '../../src/engine.ts';

test('deploying selects workers and queues production, pause freezes simulation, and a saved expedition reloads and replays',async()=>{
 const n=new Map(), persisted=new Map(), painted=new Set(), rectangles=[], strokes=new Set(), paintColors=new Set();
 const ctx=new Proxy({
  fillText(t){painted.add(t);},
  stroke(){strokes.add(this.lineWidth);},
  fillRect(){paintColors.add(this.fillStyle);},
  strokeRect(){rectangles.push(this.strokeStyle);}
 },{get(o,k){return o[k]??(()=>{});}});
 class Item {
  constructor(tag='div'){this.tagName=tag.toUpperCase();this.children=[];this.style={};this.classes=new Set();this.classList={add:k=>this.classes.add(k),remove:k=>this.classes.delete(k),toggle:(k,v)=>v?this.classes.add(k):this.classes.delete(k)};}
  set innerHTML(s){this.html=s;parse(s);}
  get innerHTML(){return this.html??"";}
  replaceChildren(...x){this.children=x;}
  append(...x){this.children.push(...x);}
  getContext(){return ctx;}
  getBoundingClientRect(){return {left:0,top:0,width:W,height:H};}
  setPointerCapture(id){this.pointer=id;}
  focus(){this.focused=true;}
  click(){if(!this.disabled)this.onclick?.();}
 }
 const parse=s=>{for(const [,tag,id] of s.matchAll(/<(\w+)[^>]*?\bid="([^"]+)"/g))n.set(id,new Item(tag));};
 const page=readFileSync(new URL('../../index.html',import.meta.url),'utf8');parse(page);
 const $=id=>{assert.ok(n.has(id),id);return n.get(id);};
 $('overlay').innerHTML=page.slice(page.indexOf('<div id="overlay">')+'<div id="overlay">'.length,page.indexOf('id="continue"')+35);
 $('difficulty').value='standard';
 globalThis.HTMLSelectElement=class extends Item{};
 globalThis.document={getElementById:id=>n.get(id),createElement:tag=>new Item(tag)};
 globalThis.window={};
 globalThis.localStorage={getItem:k=>persisted.get(k)??null,setItem:(k,v)=>persisted.set(k,v)};
 let frame;globalThis.requestAnimationFrame=fn=>{frame=fn;};
 let now=performance.now();
 const advanceFrame=()=>frame(now+=160);
 await import('../../src/main.ts');
 const command=word=>{const b=$('commands').children.find(x=>x.textContent.startsWith(word));assert.ok(b,word);b.click();};
 const canvas=$('map'), pointer=(x,y,button=0)=>({clientX:x,clientY:y,button,pointerId:1});
 $('replay').click();advanceFrame();
 assert.match($('status').textContent,/Play a match before replaying/);
 $('pause').click();assert.equal($('pause').textContent,'Pause');
 $('continue').click();advanceFrame();
 assert.match($('status').textContent,/No valid save/);
 persisted.set('cinder-save','{broken');
 $('continue').click();frame(now+=160);
 assert.match($('status').textContent,/No valid save/);
 assert.equal($('overlay').classes.has('hidden'),false);
 $('start').click();assert.ok($('overlay').classes.has('hidden'));
 $('workers').click();assert.match($('selection').textContent,/units selected/);
 command('Move / interact');canvas.onpointerdown(pointer(16,16));assert.ok(canvas.focused);
 command('Build pylon');assert.match($('status').textContent,/Place pylon/);
 window.onkeydown({target:canvas,key:'Escape'});assert.doesNotMatch($('status').textContent,/Place pylon/);
 $('home').click();assert.equal($('selection').textContent,'Core');command('Train worker');
 assert.match($('details').textContent,/Queue: worker/);
 for(let i=0;i<28;i++)frame(now+=160);
 $('save').click();const tick=()=>load(persisted.get('cinder-save')).tick;
 const before=tick();assert.ok(before>0);
 $('pause').click();for(let i=0;i<4;i++)frame(now+=160);$('save').click();assert.equal(tick(),before);
 $('restart').click();assert.equal($('overlay').classes.has('hidden'),false);
 $('continue').click();assert.ok($('overlay').classes.has('hidden'));
 $('replay').click();frame(now+=160);assert.equal($('save').disabled,true);
 for(let i=0;i<100&&!$('status').textContent.includes('REPLAY COMPLETE');i++)frame(now+=160);
 assert.match($('status').textContent,/REPLAY COMPLETE/);
 const finished=load(persisted.get('cinder-save'));
 finished.winner=0;
 persisted.set('cinder-save',save(finished));
 $('load').click();frame(now+=160);
 assert.match($('overlay').innerHTML,/EXPEDITION REPORT.*Signal secured/);
 assert.equal($('overlay').classes.has('hidden'),false);
 assert.equal(load(persisted.get('cinder-last')).winner,0);
 $('watch').click();frame(now+=160);
 assert.ok($('overlay').classes.has('hidden'));
 assert.equal($('save').disabled,true);
 finished.winner=1;
 persisted.set('cinder-save',save(finished));
 $('load').click();frame(now+=160);
 assert.match($('overlay').innerHTML,/EXPEDITION REPORT.*Signal lost/);
 $('retry').click();
 assert.match($('overlay').innerHTML,/id="start"/);
 $('start').click();
 $('save').click();
 const fresh=load(persisted.get('cinder-save'));
 const worker=fresh.entities.find(e=>e.team===0&&e.kind==='worker');
 assert.ok(worker);
 const lo=pointer(worker.x-.4,worker.y-.4), hi=pointer(worker.x+.4,worker.y+.4);
 canvas.onpointerdown(lo);canvas.onpointermove(hi);canvas.onpointercancel();canvas.onpointerup(hi);
 assert.equal($('selection').textContent,'No selection');
 canvas.onpointerdown(lo);canvas.onpointermove(hi);canvas.onpointerup({...hi,shiftKey:true});
 assert.match($('selection').textContent,/Worker|worker|units selected/);
 canvas.onpointerdown(pointer(worker.x+2,worker.y+2,2));
 $('save').click();
 assert.ok(load(persisted.get('cinder-save')).log.some(e=>(e.command??e.c??e).type==='order'));
 let contexts=0;const heard=[];
 class AudioMock {
  constructor(){contexts++;}
  currentTime=0;
  destination={};
  async resume(){}
  createOscillator(){
   return {frequency:{setValueAtTime:hz=>heard.push(hz),exponentialRampToValueAtTime(){}},connect(){},start(){},stop(){}};
  }
  createGain(){return {gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){}};}
 }
 globalThis.AudioContext=AudioMock;
 $('audio').click();
 assert.equal($('audio').textContent,'Sound on');
 assert.deepEqual(heard,[360]);
 $('audio').click();
 assert.equal($('audio').textContent,'Sound off');
 assert.deepEqual(heard,[360]);
 $('audio').click();
 assert.deepEqual(heard,[360,360]);
 assert.equal(contexts,1);

 // Check actual input dispatch and canvas feedback against observed save changes.
 const input=(key,target=canvas)=>window.onkeydown({key,target});
 input('w',new HTMLSelectElement('select'));assert.notEqual($('selection').textContent,'4 units selected');
 input('1');assert.equal($('selection').textContent,'Dart');
 $('army').click();assert.equal($('selection').textContent,'Dart');
 input('a');assert.match($('status').textContent,/Attack-move/);
 input('Escape');input('Escape');assert.match($('status').textContent,/PAUSED/);
 input('s');
 canvas.onpointerdown(pointer(5,8));
 assert.match($('status').textContent,/PAUSED/);
 $('pause').click();
 let suppressed=false;
 canvas.oncontextmenu({preventDefault(){suppressed=true;}});
 assert.ok(suppressed);
 canvas.onpointerdown(pointer(5,8,1));
 canvas.onpointerup(pointer(5,8));
 assert.equal($('selection').textContent,'Dart');
 const pick=(x,y)=>{canvas.onpointerdown(pointer(x,y));canvas.onpointerup(pointer(x,y));};
 pick(3,15);assert.equal($('selection').textContent,'Foundry');
 assert.ok($('commands').children.some(b=>b.textContent.includes('mortar')&&b.textContent.includes('25 gas')));
 input('w');assert.match($('selection').textContent,/units selected/);
 command('Build pylon');canvas.onpointermove(pointer(8,9));advanceFrame();
 canvas.onpointermove(pointer(30,17));advanceFrame();
 assert.ok(rectangles.includes('#fff2a8')&&rectangles.includes('#c36b68'),'placement indicates visible or hidden ground');
 pick(8,9);
 $('save').click();
 const build=load(persisted.get('cinder-save')).entities.find(e=>e.kind==='pylon'&&e.team===0);
 assert.ok(build && build.progress<1);
 pick(8,9);assert.match($('details').textContent,/Building/);
 command('Cancel last');$('save').click();
 assert.ok(!load(persisted.get('cinder-save')).entities.some(e=>e.id===build.id));

 const currentWorker=load(persisted.get('cinder-save')).entities.find(e=>e.id===worker.id);
 pick(currentWorker.x,currentWorker.y);
 assert.equal($('selection').textContent,'Worker');
 command('Attack-move');pick(8,10);advanceFrame();assert.ok($('selection').textContent.includes('Worker'));
 command('Stop [S]');$('save').click();
 assert.equal(load(persisted.get('cinder-save')).entities.find(e=>e.id===worker.id).order,undefined);
 canvas.onpointerdown(pointer(4,7));
 canvas.onpointermove(pointer(7,12));
 advanceFrame();
 assert.ok(rectangles.includes('#b5ffee'),'drag selection is visibly outlined');
 canvas.onpointercancel();
 $('replay-speed').click();assert.equal($('replay-speed').textContent,'Replay 1×');
 $('replay-speed').click();assert.equal($('replay-speed').textContent,'Replay 8×');

 // A validated paused save can exercise the uncommon drawing states without AI timing.
 const display=createMatch('training');
 const own=display.entities.find(e=>e.kind==='worker'&&e.team===0);
 own.cargo=4;
 own.order={mode:'move',x:12,y:10,path:[],retry:0};
 display.nodes[0].amount=0;
 add(display,'pylon',0,8,9,.4);
 const cannon=add(display,'mortar',0,11,10);cannon.cooldown=1.8;
 const gun=add(display,'sentry',0,11,11);gun.cooldown=.8;
 const guard=add(display,'bulwark',1,12,10);guard.cooldown=.8;
 add(display,'dart',1,23,15).cooldown=.8;
 add(display,'dart',0,28,15);
 display.explored[0][2*W+20]=1;
 display.tick=99;
 persisted.set('cinder-save',save(display));
 $('load').click();pick(own.x,own.y);$('pause').click();
 advanceFrame();
 assert.ok(painted.has('HOLLOW ARRAY'));
 assert.ok(strokes.has(4)&&strokes.has(1.5),'visible mortar and sentry fire cues');
 assert.ok(painted.has('ORE 0'));
 assert.ok(paintColors.has('#050b10b8'),'previously explored ground has its own fog treatment');
 $('pause').click();
 advanceFrame();
 assert.ok(load(persisted.get('cinder-save')).tick>=100,'autosave runs at the 100-tick boundary');

 const normalStorage=localStorage.setItem;
 localStorage.setItem=()=>{throw Error('quota unavailable');};
 $('save').click();assert.match($('status').textContent,/Save storage unavailable/);
 localStorage.setItem=normalStorage;
 const legacy=createMatch('training',0,'classic');
 persisted.set('cinder-save',save(legacy));$('load').click();advanceFrame();
 assert.doesNotMatch($('economy').innerHTML,/GAS/);

 // A browser audio failure should explain itself without blocking a saved match.
 // The original context is already initialized, so model a device error on resume.
 const resume=AudioMock.prototype.resume;
 AudioMock.prototype.resume=function(){ throw Error('audio device unavailable'); };
 $('audio').click();
 $('audio').click();
 advanceFrame();
 assert.match($('status').textContent,/Audio unavailable; visual play remains active/);
 AudioMock.prototype.resume=resume;
 assert.equal($('overlay').classes.has('hidden'),true);
});
