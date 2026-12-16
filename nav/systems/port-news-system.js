/* Startrail Port Bulletin V2.5: 開頭一條打完接下一條，滿三條後每 10 秒換一條。 */
(() => {
 'use strict';
 const entries = Array.isArray(window.STARTRAIL_PORT_NEWS) ? [...window.STARTRAIL_PORT_NEWS] : [];
 const list = document.getElementById('xy-post-intel-list');
 const popup = document.getElementById('xy-post-guide');
 if (!entries.length || !list || !popup) return;
 const MAX=3, INTERVAL=10000, TYPE_MS=45, LEAVE_MS=460, CHAIN_MS=500, KEY='startrail-port-bulletin-v3';
 let queueIndex=0, rows=[], open=false, updateTimer=null, typingTimer=null, typing=null;
 let nextAt=0, remaining=INTERVAL, initialized=false;

 function load() { try { const s=JSON.parse(localStorage.getItem(KEY)||'null'); return s&&typeof s==='object'?s:null; } catch(_) { return null; } }
 function save() {
  try { localStorage.setItem(KEY,JSON.stringify({queueIndex,rows:rows.map(r=>({id:r.entry.id,typed:r.typed,complete:r.complete})),remainingUpdate:remaining,savedAt:Date.now()})); } catch(_) {}
 }
 function clearTimers() { if(updateTimer!==null) clearTimeout(updateTimer); if(typingTimer!==null) clearTimeout(typingTimer); updateTimer=typingTimer=null; }
 function createRow(entry,typed=0,complete=false,entering=false) {
  const li=document.createElement('li'); li.className='xy-post-intel-item'+(entering?' is-entering':'')+(!complete?' is-typing':''); li.dataset.newsId=entry.id;
  const cat=document.createElement('span'); cat.className='xy-post-intel-category'; cat.textContent=entry.category;
  const p=document.createElement('p'); p.textContent=entry.content.slice(0,typed); li.append(cat,p); list.appendChild(li);
  const row={entry,li,p,typed,complete}; if(entering) requestAnimationFrame(()=>li.classList.remove('is-entering')); return row;
 }
 function typeStep() {
  if(!open||!typing) return;
  const r=typing; r.typed=Math.min(r.typed+1,r.entry.content.length); r.p.textContent=r.entry.content.slice(0,r.typed);
  if(r.typed>=r.entry.content.length) { r.complete=true; r.li.classList.remove('is-typing'); typing=null; save(); if(rows.length<MAX) schedule(CHAIN_MS); return; }
  typingTimer=setTimeout(typeStep,TYPE_MS);
 }
 function beginTyping(row) { if(typing&&typing!==row) { typing.complete=true; typing.li.classList.remove('is-typing'); } typing=row; if(open) typeStep(); }
 function addNext() {
  const entry=entries[queueIndex%entries.length]; queueIndex=(queueIndex+1)%entries.length;
  if(rows.length>=MAX) { const oldest=rows.shift(); oldest.li.classList.add('is-leaving'); setTimeout(()=>oldest.li.remove(),LEAVE_MS); }
  const row=createRow(entry,0,false,true); rows.push(row); beginTyping(row); save();
 }
 function schedule(delay=remaining) {
  if(!open) return; if(updateTimer!==null) clearTimeout(updateTimer);
  remaining=delay; nextAt=Date.now()+delay;
  updateTimer=setTimeout(()=>{updateTimer=null;if(!open)return;addNext();remaining=INTERVAL;schedule(INTERVAL);},delay);
 }
 function pause() {
  if(!open)return; remaining=Math.max(0,nextAt-Date.now()); open=false; clearTimers(); save();
 }
 function resume() { if(open)return; open=true; const busy=typing&&!typing.complete; if(busy) typeStep(); if(rows.length>=MAX) schedule(remaining); else if(!busy) schedule(CHAIN_MS); }
 function restore() {
  const state=load();
  if(state&&Array.isArray(state.rows)) {
   queueIndex=Number.isInteger(state.queueIndex)?state.queueIndex:0;
   const map=new Map(entries.map(e=>[e.id,e])), seen=new Set();
   for(const saved of state.rows.slice(-MAX)) {
    if(seen.has(saved.id))continue; const entry=map.get(saved.id); if(!entry)continue; seen.add(saved.id);
    const typed=Math.max(0,Math.min(Number(saved.typed)||0,entry.content.length)), complete=Boolean(saved.complete)||typed>=entry.content.length;
    const row=createRow(entry,typed,complete,false); rows.push(row);
    if(!complete) { if(typing){typing.complete=true;typing.li.classList.remove('is-typing');} typing=row; }
   }
   remaining=Number.isFinite(state.remainingUpdate)?Math.max(0,Math.min(state.remainingUpdate,INTERVAL)):INTERVAL;
  }
  if(!rows.length) { const first=entries[0]; queueIndex=1%entries.length; const row=createRow(first,0,false,false); rows.push(row); typing=row; }
  queueIndex=((queueIndex%entries.length)+entries.length)%entries.length; save();
 }
 function init() { if(initialized)return; initialized=true; restore(); if(!popup.hidden&&popup.classList.contains('is-open'))resume(); }
 document.addEventListener('startrail:popup-opened',resume);
 document.addEventListener('startrail:popup-closed',pause);
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
 window.addEventListener('pagehide',()=>{pause();save();});
})();