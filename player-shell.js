/* 星遇｜全站唯一音樂核心（外層 iframe shell）
 * - 只有這一頁擁有 <audio>，內頁換頁不會中斷音樂。
 * - 內頁一律用 postMessage 溝通（本機 file:// 開啟時，跨 frame 直接存取會被瀏覽器擋下）。
 * - 進站時播放器為關閉（連 ♫ 圖示都隱藏），只播背景音樂；
 *   點 NAV「原聲帶」後才顯示 ♫ 圖示（位於 NAV BAR 下方）並展開面板。
 */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const frame = $('xy-app-frame');
  const audio = $('xy-global-audio');
  const dock = $('xy-audio-dock');
  const launch = $('xy-audio-launch');
  const panel = $('xy-audio-panel');
  const close = $('xy-audio-close');
  const play = $('xy-audio-play');
  const prev = $('xy-audio-prev');
  const next = $('xy-audio-next');
  const select = $('xy-audio-track');
  const seek = $('xy-audio-seek');
  const volume = $('xy-audio-volume');
  const state = $('xy-audio-state');
  const current = $('xy-audio-current');
  const duration = $('xy-audio-duration');

  const tracks = [
    { title: 'Escape from the world', file: 'nav/music/00.Escape from the world.opus' },
    { title: 'Welcome to my world', file: 'nav/music/01.Welcome to my world.opus' },
    { title: 'Sup beautiful day', file: 'nav/music/02.Sup beautiful day.opus' },
    { title: 'Fight fighters', file: 'nav/music/03.Fight fighters.opus' },
    { title: 'Darkness fall', file: 'nav/music/04.Darkness fall.opus' },
    { title: 'Last fight', file: 'nav/music/05.Last fight.opus' },
    { title: 'Happy pond', file: 'nav/music/06.Happy pond.opus' }
  ];
  const KEY = 'xingyu-global-audio-v2';
  const NAV_GAP = 10;          // ♫ 圖示與 NAV BAR 底部的距離
  const FALLBACK_TOP = 92;     // 量不到 NAV 時的預設位置
  const POS_KEY = 'xingyu-audio-dock-pos-v1';

  let trackIndex = 0;
  let seeking = false;
  let lastSaved = 0;
  let wantPlaying = false;     // 使用者已開始聽音樂（被自動播放限制擋下時，等下一次點擊再補播）
  let revealed = false;        // 本次進站是否已點過「原聲帶」
  let pageHasNav = false;      // 目前 iframe 內頁是否有 NAV（入口 ENTER 頁沒有）

  const timeText = n => {
    n = Number.isFinite(n) && n > 0 ? n : 0;
    return `${Math.floor(n / 60)}:${String(Math.floor(n % 60)).padStart(2, '0')}`;
  };
  const setUI = playing => {
    play.textContent = playing ? 'Ⅱ' : '▶';
    play.setAttribute('aria-label', playing ? '暫停' : '播放');
  };
  const save = force => {
    const now = Date.now();
    if (!force && now - lastSaved < 1500) return;
    lastSaved = now;
    try {
      localStorage.setItem(KEY, JSON.stringify({ trackIndex, time: audio.currentTime || 0, volume: audio.volume }));
    } catch (_) {}
  };

  /* ---------- 顯示控制 ---------- */
  function syncDock() {
    dock.hidden = !(revealed && pageHasNav);
  }
  function showPanel(open) {
    panel.hidden = !open;
    launch.setAttribute('aria-expanded', String(open));
    if (open) requestAnimationFrame(fitPanel);
  }
  function reveal() {          // NAV「原聲帶」：顯示 ♫ 圖示並展開面板
    revealed = true;
    pageHasNav = true;
    syncDock();
    showPanel(true);
  }
  let navBottomPx = FALLBACK_TOP - NAV_GAP;
  let userPos = null;          // 使用者拖曳後的位置 {x,y}；未拖曳前跟著 NAV 走
  try { userPos = JSON.parse(sessionStorage.getItem(POS_KEY) || 'null'); } catch (_) {}

  function clampPos(x, y) {
    const w = launch.offsetWidth || 48, h = launch.offsetHeight || 48;
    const minY = Math.round(navBottomPx + 4);           // 不蓋到 NAV BAR
    return {
      x: Math.min(Math.max(6, x), innerWidth - w - 6),
      y: Math.min(Math.max(minY, y), innerHeight - h - 6)
    };
  }
  function fitPanel() {        // 面板放不下時翻到左側／上方（用目標位置計算，不受動畫影響）
    const r = { left: parseFloat(dock.style.left) || 14, top: parseFloat(dock.style.top) || FALLBACK_TOP };
    const pw = Math.min(340, innerWidth - 28), ph = panel.hidden ? 330 : panel.offsetHeight;
    dock.classList.toggle('flip-x', r.left + pw > innerWidth - 6);
    dock.classList.toggle('flip-y', r.top + 60 + ph > innerHeight - 6 && r.top - ph - 12 > navBottomPx);
  }
  function applyPos() {
    if (userPos) {
      const p = clampPos(userPos.x, userPos.y);
      dock.style.left = `${p.x}px`;
      dock.style.top = `${p.y}px`;
    } else {
      dock.style.left = '';
      dock.style.top = `${Math.round(navBottomPx + NAV_GAP)}px`;
    }
    fitPanel();
  }
  function placeDock(navBottom) {
    navBottomPx = Number.isFinite(navBottom) && navBottom > 0 ? navBottom : FALLBACK_TOP - NAV_GAP;
    applyPos();
  }

  /* ---------- 按壓拖曳（♫ 圖示或面板標題列） ---------- */
  const DRAG_THRESHOLD = 6;    // 移動超過 6px 才算拖曳，否則視為點擊
  let drag = null, suppressClick = false;
  function dragStart(e) {
    if (e.button !== undefined && e.button !== 0) return;
    if (e.target.closest('#xy-audio-close')) return;   // × 按鈕維持原本功能
    const r = dock.getBoundingClientRect();
    drag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, ox: r.left, oy: r.top, moved: false, el: e.currentTarget };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function dragMove(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      drag.moved = true;
      dock.classList.add('is-dragging');
      document.body.classList.add('xy-dragging');
    }
    e.preventDefault();
    userPos = clampPos(drag.ox + dx, drag.oy + dy);
    applyPos();
  }
  function dragEnd(e) {
    if (!drag || e.pointerId !== drag.id) return;
    if (drag.moved) {
      suppressClick = true;                            // 拖完放開不要觸發開／關
      setTimeout(() => { suppressClick = false; }, 0);
      try { sessionStorage.setItem(POS_KEY, JSON.stringify(userPos)); } catch (_) {}
    }
    try { drag.el.releasePointerCapture(drag.id); } catch (_) {}
    drag = null;
    dock.classList.remove('is-dragging');
    document.body.classList.remove('xy-dragging');
  }
  [launch, panel.querySelector('.xy-audio-head')].forEach(handle => {
    handle.addEventListener('pointerdown', dragStart);
    handle.addEventListener('pointermove', dragMove);
    handle.addEventListener('pointerup', dragEnd);
    handle.addEventListener('pointercancel', dragEnd);
  });
  // 雙擊 ♫ 圖示：回到 NAV 下方的預設位置
  launch.addEventListener('dblclick', () => {
    userPos = null;
    try { sessionStorage.removeItem(POS_KEY); } catch (_) {}
    applyPos();
  });
  addEventListener('resize', applyPos, { passive: true });

  /* ---------- 播放 ---------- */
  function setTrack(i, autoplay = false, resume = 0) {
    trackIndex = (i + tracks.length) % tracks.length;
    select.value = String(trackIndex);
    audio.src = new URL(tracks[trackIndex].file, location.href).href;
    audio.addEventListener('loadedmetadata', function ready() {
      audio.removeEventListener('loadedmetadata', ready);
      if (resume > 0 && Number.isFinite(audio.duration)) {
        audio.currentTime = Math.min(resume, Math.max(0, audio.duration - 0.25));
      }
    });
    audio.load();
    if (autoplay) start();
    save(true);
  }
  function start() {
    wantPlaying = true;
    const p = audio.play();
    if (p && p.catch) p.catch(err => {
      // 自動播放被擋：不彈出播放器，等使用者下一次點擊頁面時再補播。
      if (err && err.name === 'NotAllowedError') state.textContent = '點擊頁面即可播放';
      else state.textContent = '音樂檔案無法載入';
      setUI(false);
    });
  }
  function pause() {
    wantPlaying = false;
    audio.pause();
  }
  function toggle() { audio.paused ? start() : pause(); }
  function retryIfBlocked() { if (wantPlaying && audio.paused) start(); }

  /* ---------- 直接開內頁時，由 shell 載入該頁 ---------- */
  const ALLOWED_PAGES = ['nav/main.html', 'nav/world.html'];
  const requested = new URLSearchParams(location.search).get('page');
  if (requested && ALLOWED_PAGES.includes(requested)) {
    frame.src = requested + location.hash;
    history.replaceState(null, '', location.pathname);
    wantPlaying = true;          // 背景音樂：等第一次點擊時開始
  }

  /* ---------- 還原上次狀態（不自動播放） ---------- */
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (_) {}
  if (saved && Number.isInteger(saved.trackIndex) && saved.trackIndex >= 0 && saved.trackIndex < tracks.length) {
    trackIndex = saved.trackIndex;
  }
  audio.volume = saved && Number.isFinite(saved.volume) ? Math.max(0, Math.min(1, saved.volume)) : 0.35;
  volume.value = String(audio.volume);
  setTrack(trackIndex, false, saved && Number.isFinite(saved.time) ? saved.time : 0);
  showPanel(false);
  syncDock();
  placeDock(NaN);

  /* ---------- 面板事件 ---------- */
  launch.addEventListener('click', () => { if (!suppressClick) showPanel(panel.hidden); });
  close.addEventListener('click', () => showPanel(false));
  play.addEventListener('click', toggle);
  prev.addEventListener('click', () => setTrack(trackIndex - 1, !audio.paused || wantPlaying));
  next.addEventListener('click', () => setTrack(trackIndex + 1, !audio.paused || wantPlaying));
  select.addEventListener('change', () => setTrack(Number(select.value), true));
  volume.addEventListener('input', () => { audio.volume = Number(volume.value); save(true); });
  seek.addEventListener('input', () => {
    seeking = true;
    if (Number.isFinite(audio.duration)) audio.currentTime = audio.duration * Number(seek.value) / 1000;
  });
  seek.addEventListener('change', () => { seeking = false; save(true); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') showPanel(false); });

  audio.addEventListener('play', () => { state.textContent = '正在播放'; setUI(true); });
  audio.addEventListener('pause', () => { if (!wantPlaying) state.textContent = '已暫停'; setUI(false); save(true); });
  audio.addEventListener('ended', () => setTrack(trackIndex + 1, true));
  audio.addEventListener('error', () => { state.textContent = '音樂檔案無法載入'; setUI(false); });
  audio.addEventListener('loadedmetadata', () => { duration.textContent = timeText(audio.duration); });
  audio.addEventListener('timeupdate', () => {
    current.textContent = timeText(audio.currentTime);
    duration.textContent = timeText(audio.duration);
    if (!seeking && Number.isFinite(audio.duration) && audio.duration > 0) {
      seek.value = String(Math.round(audio.currentTime / audio.duration * 1000));
    }
    save(false);
  });

  /* ---------- 內頁指令（postMessage） ---------- */
  // 本機 file:// 開啟時 origin 為 "null"，因此改以「訊息來源必須是本頁的 iframe」判斷。
  const trusted = event => event.source === frame.contentWindow &&
    (event.origin === location.origin || location.protocol === 'file:');

  function handle(data) {
    if (!data || typeof data !== 'object' || data.type !== 'xingyu:audio') return;
    switch (data.action) {
      case 'start-bgm':                          // ENTER：開始背景音樂（已在播就不重來）
        if (audio.paused) { if (data.restart) setTrack(0, true); else start(); }
        break;
      case 'gesture': retryIfBlocked(); break;   // 內頁有點擊：補播被擋下的音樂
      case 'reveal': reveal(); retryIfBlocked(); break;
      case 'page':                               // 內頁載入／縮放時回報 NAV 位置
        pageHasNav = !!data.hasNav;
        if (!pageHasNav) showPanel(false);
        placeDock(Number(data.navBottom));
        syncDock();
        break;
      case 'play': start(); break;
      case 'pause': pause(); break;
      case 'toggle': toggle(); break;
      case 'show': reveal(); break;
      case 'hide': showPanel(false); break;
      case 'toggle-ui': if (dock.hidden || panel.hidden) reveal(); else showPanel(false); break;
    }
  }
  window.addEventListener('message', event => { if (trusted(event)) handle(event.data); });
  // 外層自己的點擊也算使用者手勢
  document.addEventListener('pointerdown', retryIfBlocked, true);
  window.addEventListener('pagehide', () => save(true));

  window.XingYuAudio = {
    play: start, pause, toggle,
    selectTrack: i => setTrack(i, true),
    show: reveal, hide: () => showPanel(false),
    handle
  };
})();
