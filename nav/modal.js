/* XingYu shared modal system | One dialog for support, music and future panels. */
(() => {
  'use strict';
  if (window.XingYuModal?.open) return;
  const scriptURL = document.currentScript?.src || document.baseURI;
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
        {label:'Welcome to my world',file:'music/01.Welcome to my world.opus'},
        {label:'Sup beautiful day',file:'music/02.Sup beautiful day.opus'},
        {label:'Fight fighters',file:'music/03.Fight fighters.opus'},
        {label:'Darkness fall',file:'music/04.Darkness fall.opus'},
        {label:'Last fight',file:'music/05.Last fight.opus'},
        {label:'Happy pond',file:'music/06.Happy pond.opus'},
        {label:'Escape from the world',file:'music/00.Escape from the world.opus'}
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
      const audio = document.getElementById('audioPlayer') || document.getElementById('player');
      const message = body.querySelector('.xy-modal-message');
      if (!audio) {
        message.textContent = '找不到頁面上的音樂播放器。';
        return;
      }

      // 更新既有 <source>，保留播放器的音量與顯示狀態。
      const source = audio.querySelector('source') || audio;
      const src = new URL(item.file, scriptURL).href;
      message.textContent = '';
      if (source.src !== src) {
        source.src = src;
        audio.load();
      }
      audio.play().catch(error => {
        if (error.name !== 'AbortError' && activePanel === 'soundtrack' && message.isConnected) {
          message.textContent = '無法播放這首曲目，請再點一次。';
        }
      });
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
