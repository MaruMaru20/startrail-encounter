'use strict';

(() => {
  // ===== 頁面及素材設定 =====
  const NEXT_PAGE = 'nav/main.html';
  const arrivalPoster = new Image();
  arrivalPoster.src = 'nav/desert-city/static-scene.webp';
  const arrivalPosterReady = arrivalPoster.decode().catch(() => {});
  const TRANSITION_MS = 2860;

  // 背景原圖為 1920 × 1408；下方有地板。
  // SKY_BOTTOM_SOURCE_Y 為「原圖上，天空結束的 Y 座標」；在取得實際原圖後可精準調整。
  const SCENE = {
    width: 1920,
    height: 1408,
    skyBottomSourceY: 760, // 暫定值，約原圖高度 54%；不是已驗證的地板分界
  };

  const METEOR_SETTINGS = {
    desktopInterval: [1250, 2300], // 生成間隔（毫秒）
    mobileInterval: [1900, 3100],
    speed: [160, 290],            // CSS px/秒，比舊版 680–1250 慢
    length: [55, 140],           // CSS px
    width: [0.8, 1.6],
    angleDegrees: [118, 145],    // 0=右，90=下；往左下緩慢滑落
    maxDesktop: 6,
    maxMobile: 3,
  };

  const enterButton = document.getElementById('submitButton');
  const meteorContainer = document.getElementById('meteor-layer');
  const status = document.getElementById('entry-status');
  const ballLayer = document.querySelector('.ball-layer');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const mobileScreen = window.matchMedia('(max-width: 768px)');
  let entering = false;

  // ball.webp 尚未隨檔案提供；若使用者尚未放入，不留下壞圖示。
  if (ballLayer) ballLayer.addEventListener('error', () => { ballLayer.hidden = true; });

  const random = (min, max) => min + Math.random() * (max - min);

  function createMeteorShower(container) {
    if (!container) return;
    const canvas = document.createElement('canvas');
    canvas.className = 'meteor-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    container.replaceChildren(canvas);
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    let width = 0, height = 0, skyBottom = 0, dpr = 1;
    let animationId = 0, lastFrame = 0, untilNext = 0;
    let meteors = [];

    function resize() {
      const r = container.getBoundingClientRect();
      width = Math.max(1, r.width);
      height = Math.max(1, r.height);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // 與 CSS object-fit: cover 同步：先依原圖比例放大，再裁掉超出的部分。
      const scale = Math.max(width / SCENE.width, height / SCENE.height);
      const renderedH = SCENE.height * scale;
      const offsetY = (height - renderedH) / 2;
      skyBottom = Math.max(0, Math.min(height, offsetY + SCENE.skyBottomSourceY * scale));
    }

    function spawnDelay() {
      const [min, max] = mobileScreen.matches
        ? METEOR_SETTINGS.mobileInterval
        : METEOR_SETTINGS.desktopInterval;
      return random(min, max);
    }

    function spawnMeteor() {
      const limit = mobileScreen.matches ? METEOR_SETTINGS.maxMobile : METEOR_SETTINGS.maxDesktop;
      if (meteors.length >= limit || skyBottom < 35) return;
      const angle = random(...METEOR_SETTINGS.angleDegrees) * Math.PI / 180;
      const length = random(...METEOR_SETTINGS.length) * (mobileScreen.matches ? 0.8 : 1);
      // 只從頂部出現，不從右側或地板生成。
      meteors.push({
        x: random(width * 0.1, width * 1.05),
        y: -random(4, 36),
        dx: Math.cos(angle), dy: Math.sin(angle),
        speed: random(...METEOR_SETTINGS.speed) * (mobileScreen.matches ? 0.85 : 1),
        length,
        thickness: random(...METEOR_SETTINGS.width),
        opacity: random(0.5, 0.9),
        age: 0,
      });
    }

    function drawMeteor(m) {
      const tailX = m.x - m.dx * m.length;
      const tailY = m.y - m.dy * m.length;
      const fadeIn = Math.min(1, m.age / 0.6);
      const edgeFade = Math.min(1, Math.max(0, skyBottom - m.y) / 48);
      const alpha = m.opacity * fadeIn * edgeFade;
      if (alpha <= 0) return;

      const gradient = ctx.createLinearGradient(tailX, tailY, m.x, m.y);
      gradient.addColorStop(0, 'rgba(169,205,255,0)');
      gradient.addColorStop(0.65, 'rgba(187,216,255,0.28)');
      gradient.addColorStop(1, 'rgba(255,255,255,1)');

      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = gradient;
      ctx.globalAlpha = alpha * 0.16;
      ctx.lineWidth = m.thickness * 4;
      ctx.beginPath(); ctx.moveTo(tailX, tailY); ctx.lineTo(m.x, m.y); ctx.stroke();
      ctx.globalAlpha = alpha;
      ctx.lineWidth = m.thickness;
      ctx.beginPath(); ctx.moveTo(tailX, tailY); ctx.lineTo(m.x, m.y); ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(m.x, m.y, Math.max(0.7, m.thickness * 0.68), 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    function frame(now) {
      if (document.hidden || reducedMotion.matches) { animationId = 0; return; }
      const delta = lastFrame ? Math.min((now - lastFrame) / 1000, 0.05) : 0;
      lastFrame = now;
      untilNext -= delta * 1000;
      if (untilNext <= 0) { spawnMeteor(); untilNext = spawnDelay(); }

      ctx.clearRect(0, 0, width, height);
      ctx.save();
      // 流星只畫在天空範圍；超過這條線的部分被裁掉，不會飛到地板。
      ctx.beginPath(); ctx.rect(0, 0, width, skyBottom); ctx.clip();
      for (const meteor of meteors) {
        meteor.x += meteor.dx * meteor.speed * delta;
        meteor.y += meteor.dy * meteor.speed * delta;
        meteor.age += delta;
        drawMeteor(meteor);
      }
      ctx.restore();
      meteors = meteors.filter(m => m.y < skyBottom && m.x > -m.length && m.age < 12);
      animationId = requestAnimationFrame(frame);
    }

    function stop() {
      if (animationId) cancelAnimationFrame(animationId);
      animationId = 0;
      lastFrame = 0;
      ctx.clearRect(0, 0, width, height);
    }
    function start() {
      stop();
      meteors = [];
      if (document.hidden || reducedMotion.matches) return;
      untilNext = 200; // 進站後約 0.2 秒開始第一顆流星
      animationId = requestAnimationFrame(frame);
    }
    function onVisibility() { if (document.hidden) stop(); else start(); }
    function onResize() { resize(); start(); }

    resize(); start();
    document.addEventListener('visibilitychange', onVisibility);
    reducedMotion.addEventListener('change', start);
    mobileScreen.addEventListener('change', start);
    window.addEventListener('resize', onResize, { passive: true });
  }

  // 純 Canvas 星空穿梭：星點由視野中心向外延伸，光暈由 CSS 接手。
  const page = document.querySelector('.entrance-page');
  const warpCanvas = document.getElementById('warp-canvas');
  let warpAnimationId = 0;
  let navigateTimer = 0;
  let warpStartedAt = 0;
  let warpStars = [];

  function beginWarp() {
    if (!warpCanvas) return;
    const ctx = warpCanvas.getContext('2d', { alpha: true });
    if (!ctx) return;
    const rect = warpCanvas.getBoundingClientRect();
    const w = Math.max(1, rect.width), h = Math.max(1, rect.height);
    const dpr = Math.min(2, devicePixelRatio || 1);
    warpCanvas.width = Math.round(w * dpr);
    warpCanvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // 光球外緣實測：ball.webp (1920×1408) 的圓心約 (904, 583)。
    // 依 BALL 圖片本身的 object-fit: cover 及 object-position 裁切計算，
    // 不再使用依 RWD 猜測的像素偏移。Mobile L/M/S 自然跟隨 --ball-shift-x。
    const BALL_CENTER = { x: 904, y: 583 };
    const imageW = ballLayer?.naturalWidth || SCENE.width;
    const imageH = ballLayer?.naturalHeight || SCENE.height;
    const imageScale = Math.max(w / imageW, h / imageH);
    const renderedW = imageW * imageScale;
    const renderedH = imageH * imageScale;
    // 與 style.css 的 object-position: calc(50% + var(--ball-shift-x)) center 一致。
    const shiftX = parseFloat(getComputedStyle(document.documentElement)
      .getPropertyValue('--ball-shift-x')) || 0;
    const centerX = (w - renderedW) / 2 + shiftX + BALL_CENTER.x * imageScale;
    const centerY = (h - renderedH) / 2 + BALL_CENTER.y * imageScale;
    // Canvas 星點、霧光、白色閃光共用相同中心，CSS 不再額外位移 Canvas。
    page?.style.setProperty('--warp-center-x', `${centerX}px`);
    page?.style.setProperty('--warp-center-y', `${centerY}px`);
    const count = (mobileScreen.matches ? 75 : 160);
    const maxR = Math.hypot(w, h) * 0.7;
    warpStars = Array.from({length:count}, () => ({
      angle: Math.random() * Math.PI * 2,
      radius: Math.random() * maxR * 0.5 + 3,
      weight: 0.45 + Math.random() * 1.4,
      alpha: 0.35 + Math.random() * 0.6
    }));
    warpStartedAt = performance.now();
    let previousTime = warpStartedAt;

    function draw(now) {
      const elapsed = Math.min(1, (now - warpStartedAt) / TRANSITION_MS);
      const dt = Math.min((now - previousTime) / 1000, 0.05);
      previousTime = now;
      ctx.clearRect(0, 0, w, h);
      if (elapsed > 0.96) return;
      // 0~0.5s 集氣；0.5~2.4s 加速穿梭；最後由光幕接手。
      const phase = Math.max(0, (elapsed - 0.13) / 0.7);
      const acceleration = 25 + phase * phase * 1650;
      const streak = 2 + phase * phase * Math.min(175, Math.max(w,h)*0.21);
      const mist = ctx.createRadialGradient(centerX,centerY,0,centerX,centerY,Math.max(w,h)*0.50);
      mist.addColorStop(0, `rgba(170,220,255,${0.04+phase*0.20})`);
      mist.addColorStop(1, 'rgba(170,220,255,0)');
      ctx.fillStyle = mist; ctx.fillRect(0,0,w,h);
      for (const star of warpStars) {
        const move = acceleration * dt * (0.35 + star.weight);
        star.radius += move;
        if (star.radius > maxR) star.radius = 2 + Math.random()*16;
        const ux = Math.cos(star.angle), uy = Math.sin(star.angle);
        const x2 = centerX + ux * star.radius, y2 = centerY + uy * star.radius;
        const x1 = x2 - ux * streak * star.weight, y1 = y2 - uy * streak * star.weight;
        const grad = ctx.createLinearGradient(x1,y1,x2,y2);
        grad.addColorStop(0,'rgba(120,177,255,0)');
        grad.addColorStop(1, `rgba(240,250,255,${star.alpha})`);
        ctx.strokeStyle = grad; ctx.lineWidth = star.weight * (mobileScreen.matches ? .7 : 1);
        ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();
      }
      if (elapsed > 0.42) {
        const halo = ctx.createRadialGradient(centerX, centerY, 0, centerX, centerY, 60 + phase*180);
        halo.addColorStop(0, `rgba(255,255,255,${Math.min(.75,(elapsed-.42)*1.1)})`);
        halo.addColorStop(.2, `rgba(182,222,255,${Math.min(.35,(elapsed-.42)*.55)})`);
        halo.addColorStop(1, 'rgba(128,180,255,0)');
        ctx.fillStyle = halo;ctx.fillRect(0,0,w,h);
      }
      warpAnimationId = requestAnimationFrame(draw);
    }
    warpAnimationId = requestAnimationFrame(draw);
  }

  if (enterButton) {
    enterButton.addEventListener('click', () => {
      if (entering) return;
      entering = true;
      enterButton.disabled = true;
      // 外層 shell 持有唯一的 Audio；在這次點擊（使用者手勢）中開始背景音樂。
      // 用 postMessage，本機 file:// 開啟時也能運作。
      if (window.parent !== window) {
        window.parent.postMessage({ type: 'xingyu:audio', action: 'start-bgm', restart: true }, '*');
      }
      page?.classList.add('is-warping');
      if (status) status.textContent = '正在穿越星空，前往星遇的世界';
      if (!reducedMotion.matches) beginWarp();
      try { sessionStorage.setItem('xingyu-arrival', '1'); } catch (_) {}
      navigateTimer = window.setTimeout(async () => {
        await arrivalPosterReady;
        if (entering) window.location.assign(NEXT_PAGE);
      }, reducedMotion.matches ? 240 : TRANSITION_MS);
    });
  }

  if (window.parent !== window) {
    window.parent.postMessage({ type: 'xingyu:audio', action: 'page', hasNav: false }, '*');
  }

  createMeteorShower(meteorContainer);
  window.addEventListener('pageshow', (event) => {
    if (!event.persisted) return;
    entering = false;
    if (enterButton) enterButton.disabled = false;
    document.documentElement.classList.remove('is-entering');
    page?.classList.remove('is-warping');
    if (warpAnimationId) cancelAnimationFrame(warpAnimationId);
    if (navigateTimer) clearTimeout(navigateTimer);
    if (status) status.textContent = '';
  });
})();
