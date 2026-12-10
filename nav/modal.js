/* XingYu shared modal system | One dialog for support, music and future panels. */
(() => {
  'use strict';
  if (window.XingYuModal?.open) return;
  const panels = {
    support: {
      title: 'Links',
      kind: 'links',
      // 未提供正式社群網址，因此保留顯示但不製造假連結；設定 url 後會變成可點擊連結。
      items: [
        {label:'TWITTER',url:''}, {label:'TWITCH',url:''},
        {label:'PATREON',url:''}, {label:'TRELLO',url:''},
        {label:'INSTAGRAM',url:''}, {label:'NEOCITIES',url:''}
      ]
    },
    soundtrack: {
      title: '原聲帶',
      kind: 'tracks',
      items: [
        {label:'Welcome to my world',file:'music/01.Welcome to my world.mp3'},
        {label:'Sup beautiful day',file:'music/02.Sup beautiful day.mp3'},
        {label:'Fight fighters',file:'music/03.Fight fighters.mp3'},
        {label:'Darkness fall',file:'music/04.Darkness fall.mp3'},
        {label:'Last fight',file:'music/05.Last fight.mp3'},
        {label:'Happy pond',file:'music/06.Happy pond.mp3'},
        {label:'Escape from the world',file:'music/00.Escape from the world.mp3'}
      ]
    }
  };
  let dialog, scrim, body, title, lastTrigger, activePanel = null, closeTimer = null;
  const escapeHTML = text => String(text).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function init() {
    if(dialog) return;
    scrim = document.createElement('div');
    scrim.className = 'xy-modal-scrim';
    scrim.hidden = true;
    document.body.append(scrim);
    scrim.addEventListener('click', close);
    dialog = document.createElement('dialog');
    dialog.className = 'xy-modal';
    dialog.setAttribute('aria-labelledby','xy-modal-title');
    dialog.innerHTML = `<div class="xy-modal-head"><h2 id="xy-modal-title"></h2><button type="button" class="xy-modal-close" aria-label="關閉視窗">×</button></div><div class="xy-modal-body"></div>`;
    document.body.append(dialog);
    body = dialog.querySelector('.xy-modal-body'); body.setAttribute('tabindex', '0'); body.setAttribute('aria-label', '彈窗內容，可上下滑動查看全部項目'); title = dialog.querySelector('#xy-modal-title');
    dialog.querySelector('.xy-modal-close').addEventListener('click', close);
    dialog.addEventListener('click', e => { if(e.target === dialog) close(); });
    dialog.addEventListener('close', () => {dialog.classList.remove('is-visible'); scrim.hidden = true; activePanel=null; lastTrigger?.focus();});
    body.addEventListener('click', e => {
      const track = e.target.closest('[data-track]');
      if (!track) return;
      const item = panels.soundtrack.items[Number(track.dataset.track)];
      if(!item) return;
      let audio = document.getElementById('xy-shared-audio');
      if (!audio) {
        audio = document.createElement('audio');
        audio.id = 'xy-shared-audio';
        audio.controls = true;
        audio.className = 'xy-shared-audio';
        body.append(audio);
      }
      const script = Array.from(document.scripts).find(el => /(?:^|\/)modal\.js(?:[?#]|$)/.test(el.src));
      const src = new URL(item.file, script ? new URL('.', script.src) : document.baseURI);
      audio.src = src.href; audio.volume = .4; audio.load();
      audio.play().catch(() => { body.querySelector('.xy-modal-message').textContent='請點選播放器上的播放鍵。'; });
      body.querySelectorAll('[data-track]').forEach(b=>b.classList.toggle('is-selected',b===track));
    });
  }
  function open(key, trigger) {
    if(!panels[key]) return;
    init();
    if (dialog.open && activePanel === key && !dialog.classList.contains('is-closing')) { close(); return; }
    // 切換不同面板時保留同一個 dialog，不觸發 close 事件來清除新狀態。
    // 正在關閉的面板若被新 NAV 點擊中斷，取消關閉計時器並直接切換。
    if (closeTimer !== null) { clearTimeout(closeTimer); closeTimer = null; }
    const wasOpen = dialog.open;
    dialog.classList.remove('is-closing');
    if (!wasOpen) dialog.classList.remove('is-visible');
    lastTrigger = trigger || null;
    activePanel = key;
    // 切離原聲帶時，不要讓已移除的 audio 持續播放。
    const previousAudio = body.querySelector('#xy-shared-audio');
    if (previousAudio) { previousAudio.pause(); previousAudio.removeAttribute('src'); previousAudio.load(); }
    title.textContent=panels[key].title;
    dialog.dataset.kind=panels[key].kind || 'links';
    body.replaceChildren();
    const list=document.createElement('div'); list.className='xy-modal-list';
    panels[key].items?.forEach((item,i)=>{
      let el;
      if(panels[key].kind==='tracks') {
        el=document.createElement('button'); el.type='button'; el.dataset.track=String(i);
      } else if(item.url && /^https?:\/\//i.test(item.url)) {
        el=document.createElement('a'); el.href=item.url; el.target='_blank';el.rel='noopener noreferrer';
      } else {
        el=document.createElement('span'); el.classList.add('is-unlinked');el.title='尚未設定連結';
      }
      el.classList.add('xy-modal-item');el.textContent=item.label;list.append(el);
    });
    body.append(list);
    const message=document.createElement('p');message.className='xy-modal-message';message.setAttribute('aria-live','polite');body.append(message);
    scrim.hidden = false;
    if (!wasOpen) dialog.show();
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (dialog.open && activePanel === key && !dialog.classList.contains('is-closing')) {
        dialog.classList.add('is-visible');
      }
    }));
  }
  function close(){
    if(!dialog?.open || dialog.classList.contains('is-closing')) return;
    dialog.classList.remove('is-visible');
    dialog.classList.add('is-closing');
    closeTimer = window.setTimeout(() => { closeTimer = null; if(dialog.open)dialog.close(); dialog.classList.remove('is-closing'); }, 280);
  }
  // 以後新增共用彈窗：XingYuModal.register('key',{title,kind:'links',items:[...]})
  window.XingYuModal={open,close,register(key,config){ if(!/^[a-z][a-z0-9-]*$/.test(key))throw new Error('Invalid panel key'); panels[key]=config; }};
})();
