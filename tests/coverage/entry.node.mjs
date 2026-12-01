import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {load,W,H} from '../../src/engine.ts';

test('deploying selects workers and queues production, pause freezes simulation, and a saved expedition reloads and replays',async()=>{
 const n=new Map(), persisted=new Map(), painted=new Set();
 const ctx=new Proxy({fillText(t){painted.add(t);}},{get(o,k){return o[k]??(()=>{});}});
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
 await import('../../src/main.ts');
 const command=word=>{const b=$('commands').children.find(x=>x.textContent.startsWith(word));assert.ok(b,word);b.click();};
 const canvas=$('map'), pointer=(x,y,button=0)=>({clientX:x,clientY:y,button,pointerId:1});
 $('continue').click();let now=performance.now();frame(now+=160);
 assert.match($('status').textContent,/No valid save/);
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
});
