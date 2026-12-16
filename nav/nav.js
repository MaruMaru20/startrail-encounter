/* XingYu common navigation | NAV A+ markup | shared by main.html & world.html | UTF-8 */
(() => {
  'use strict';
  const mount = document.getElementById('site-nav');
  if (!mount) return;

  // 共用選單資料只在此處維護；路徑以 nav.js 所在資料夾為基準。
  const navBase = new URL('.', document.currentScript?.src || document.baseURI);
  const route = path => new URL(path, navBase).href;

  // 自動載入同資料夾的 A+ 樣式；不必另外下載或手動修改 HTML。
  if (!document.querySelector('link[data-xy-nav-a-plus]')) {
    const theme = document.createElement('link');
    theme.rel = 'stylesheet';
    theme.href = route('nav-a-plus.css');
    theme.dataset.xyNavAPlus = 'true';
    document.head.append(theme);
  }
  const pageId = document.body.dataset.page || '';
  const inShell = window.parent !== window;

  // 沒有透過 index.html（外層 shell）開啟時，自動改由 shell 載入本頁，音樂才能跨頁不中斷。
  if (!inShell && (pageId === 'main' || pageId === 'world')) {
    const inner = new URL(location.href).pathname.split('/').slice(-2).join('/');
    location.replace(route('../index.html') + '?page=' + encodeURIComponent(inner) + location.hash);
    return;
  }

  // 與外層 shell 的音樂核心溝通（postMessage；本機 file:// 也可用）
  const audioCmd = (action, extra) => {
    if (inShell) window.parent.postMessage(Object.assign({ type: 'xingyu:audio', action }, extra), '*');
  };
  const pageKey = new URL(location.href).pathname.replace(/\/$/, '').toLowerCase();

  const links = [
    { label: '引導', symbol: '✧', path: 'main.html#guide', key: 'guide', page: 'main' },
    { label: '介紹', symbol: '◇', path: 'world.html', key: 'world', page: 'world' },
    { label: '原聲帶', symbol: '♫', path: '#soundtrack', key: 'soundtrack' },
    { label: '支持', symbol: '✦', path: '#support', key: 'support' }
  ];

  const navLinks = links.map(link => {
    const target = link.key === 'support' || link.key === 'soundtrack'
      ? link.path : route(link.path);
    const current = link.page && (pageId === link.page ||
      (!pageId && new URL(target).pathname.toLowerCase() === pageKey));
    return `<li><a class="site-nav-link${current ? ' is-current' : ''}"
      href="${target}" data-nav="${link.key}"${current ? ' aria-current="page"' : ''}>
      <span class="site-nav-symbol" aria-hidden="true">${link.symbol}</span>${link.label}</a></li>`;
  }).join('');

  mount.innerHTML = `<header class="site-header">
    <div class="site-header-inner">
      <a class="site-brand" href="${route(inShell ? '../entry.html' : '../index.html')}" aria-label="返回星遇入口頁">
        <img src="${route('img/LOGO4.webp')}" alt="星遇 LOGO" width="1536" height="1024" decoding="async" fetchpriority="high"
          onerror="this.style.display='none';this.nextElementSibling.style.display='inline'">
        <span class="site-brand-fallback">星遇</span>
      </a>
      <div class="site-navigation" id="site-navigation">
        <div class="site-constellation" aria-hidden="true">
          <svg viewBox="0 0 660 56" preserveAspectRatio="none">
            <defs><linearGradient id="xy-nav-trail" x1="0" x2="1">
              <stop offset="0" stop-color="#a8e8f0" stop-opacity="0"/>
              <stop offset=".48" stop-color="#a8e8f0"/>
              <stop offset="1" stop-color="#c9baff" stop-opacity="0"/>
            </linearGradient></defs>
            <path d="M22 35 L118 20 L218 35 L330 16 L438 34 L542 19 L638 35"/>
            <path class="flow" d="M22 35 L118 20 L218 35 L330 16 L438 34 L542 19 L638 35"/>
            <g fill="#c9e9ff"><circle cx="118" cy="20" r="1.7"/><circle cx="330" cy="16" r="1.8"/><circle cx="542" cy="19" r="1.7"/></g>
          </svg>
        </div>
        <div class="site-constellation-orbit" aria-hidden="true">
          <svg viewBox="0 0 660 56" preserveAspectRatio="none">
            <defs>
              <linearGradient id="xy-nav-star-tail" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stop-color="#a8e8f0" stop-opacity="0"/>
                <stop offset="1" stop-color="#a8e8f0" stop-opacity=".95"/>
              </linearGradient>
              <filter id="xy-nav-star-blur" x="-100%" y="-100%" width="300%" height="300%">
                <feGaussianBlur stdDeviation="2.2"/>
              </filter>
            </defs>
            <g class="xy-moving-celestial">
              <animateMotion dur="10s" repeatCount="indefinite" rotate="auto" calcMode="spline"
                keyTimes="0;0.083333;0.166667;0.25;0.333333;0.416667;0.5;0.583333;0.666667;0.75;0.833333;0.916667;1"
                keySplines="0.42 0 0.58 1;0.42 0 0.58 1;0.42 0 0.58 1;0.42 0 0.58 1;0.42 0 0.58 1;0.42 0 0.58 1;0.42 0 0.58 1;0.42 0 0.58 1;0.42 0 0.58 1;0.42 0 0.58 1;0.42 0 0.58 1;0.42 0 0.58 1"
                path="M22 35 L118 20 L218 35 L330 16 L438 34 L542 19 L638 35 L542 19 L438 34 L330 16 L218 35 L118 20 L22 35"/>
              <g class="xy-celestial-pulse">
                <animate attributeName="opacity"
                  values=".3;.9;.65;1;.7;.95;.3;.95;.7;1;.65;.9;.3"
                  dur="10s" repeatCount="indefinite"/>
                <animateTransform attributeName="transform" type="scale"
                  values=".75 .75;1.05 1.05;.85 .85;1.15 1.15;.9 .9;1.05 1.05;.75 .75;1.05 1.05;.9 .9;1.15 1.15;.85 .85;1.05 1.05;.75 .75"
                  dur="10s" repeatCount="indefinite"/>
                <path class="xy-star-tail" d="M -18 0 Q -9 -1.8 -2 0"/>
                <circle class="xy-star-halo" cx="0" cy="0" r="5.2"/>
                <circle class="xy-star-core" cx="0" cy="0" r="2.1"/>
              </g>
            </g>
          </svg>
        </div>
        <nav class="site-nav-primary" aria-label="主選單">
          <ul class="site-nav-list">${navLinks}</ul>
        </nav>
        <button class="btnLogin-popup site-register" type="button">
          <span class="site-register-spark" aria-hidden="true">✧</span>預先註冊
        </button>
      </div>
      <button class="site-menu-toggle" type="button" aria-controls="site-navigation"
        aria-expanded="false" aria-label="開啟導覽選單"><span aria-hidden="true">☰</span></button>
    </div>
  </header>`;

  // 導覽列內的圖片、文字與按鈕不可拖曳；保留點擊、鍵盤及焦點操作。
  mount.querySelectorAll('a, img, button').forEach(element => {
    element.setAttribute('draggable', 'false');
  });
  mount.addEventListener('dragstart', event => event.preventDefault());

  const menu = mount.querySelector('.site-navigation');
  const toggle = mount.querySelector('.site-menu-toggle');
  const toggleMenu = open => {
    menu.classList.toggle('is-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? '關閉導覽選單' : '開啟導覽選單');
    toggle.querySelector('span').textContent = open ? '×' : '☰';
  };
  toggle.addEventListener('click', () => toggleMenu(!menu.classList.contains('is-open')));
  mount.querySelectorAll('a').forEach(a => a.addEventListener('click', () => toggleMenu(false)));
  matchMedia('(min-width: 701px)').addEventListener('change', event => {
    if (event.matches) toggleMenu(false);
  });

  // 原聲帶由最外層 iframe shell 持有；跨頁切換不會重建 Audio。
  // 回報 NAV 底部位置，讓 ♫ 圖示固定在 NAV BAR 正下方。
  const reportPage = () => {
    const header = mount.querySelector('.site-header');
    const bottom = header ? header.getBoundingClientRect().bottom : NaN;
    audioCmd('page', { hasNav: true, navBottom: bottom });
  };
  reportPage();
  addEventListener('load', reportPage);
  addEventListener('resize', reportPage, { passive: true });
  if (window.ResizeObserver) {
    const header = mount.querySelector('.site-header');
    if (header) new ResizeObserver(reportPage).observe(header);
  }
  // 若瀏覽器擋下自動播放，使用者在頁面上的第一次點擊會補播背景音樂。
  document.addEventListener('pointerdown', () => audioCmd('gesture'), { capture: true, passive: true });

  // 支持彈窗使用既有共用彈窗模組。
  let modalPromise = null;
  function ensureModal() {
    if (window.XingYuModal?.open) return Promise.resolve(window.XingYuModal);
    if (!modalPromise) modalPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = route('modal.js');
      script.async = true;
      script.onload = () => window.XingYuModal?.open
        ? resolve(window.XingYuModal)
        : reject(new Error('modal.js 無法初始化'));
      script.onerror = () => reject(new Error('找不到 ' + script.src));
      document.head.append(script);
    }).catch(error => { modalPromise = null; throw error; });
    return modalPromise;
  }

  const ready = () => {
    const auth = document.getElementById('xingyu-auth') || document.querySelector('.wrapper');
    const loginTrigger = mount.querySelector('.site-register');
    const menuLinks = mount.querySelectorAll('[data-nav]');

    const showLogin = () => {
      if (!auth) {
        console.error('星遇：本頁缺少登入／註冊表單 .wrapper，請將原版表單加入本頁。');
        return;
      }
      window.XingYuModal?.close();
      auth.classList.remove('active');
      auth.classList.add('active-popup');
      auth.setAttribute('aria-hidden', 'false');
      auth.querySelector('.icon-close')?.focus();
    };
    const closeLogin = () => {
      if (!auth) return;
      auth.classList.remove('active-popup', 'active');
      auth.setAttribute('aria-hidden', 'true');
      loginTrigger?.focus();
    };
    const closeLoginWithoutFocus = () => {
      if (auth) {
        auth.classList.remove('active-popup', 'active');
        auth.setAttribute('aria-hidden', 'true');
      }
    };

    loginTrigger?.addEventListener('click', () => {
      toggleMenu(false);
      if (auth?.classList.contains('active-popup')) closeLogin();
      else showLogin();
    });
    auth?.querySelector('.icon-close')?.addEventListener('click', closeLogin);
    auth?.querySelector('.register-link')?.addEventListener('click', event => {
      event.preventDefault(); auth.classList.add('active');
    });
    auth?.querySelector('.login-link')?.addEventListener('click', event => {
      event.preventDefault(); auth.classList.remove('active');
    });
    auth?.querySelectorAll('form').forEach(form => form.addEventListener('submit', event => {
      event.preventDefault();
      console.info('星遇：目前表單僅提供前端介面，尚未串接註冊/登入服務。');
    }));
    auth?.querySelectorAll('.form-box').forEach(form => {
      const pass = form.querySelector('input[type="password"]');
      const icon = form.querySelector('ion-icon[name="lock-closed"]');
      if (!pass || !icon) return;
      const change = () => {
        pass.type = pass.type === 'password' ? 'text' : 'password';
        icon.setAttribute('name', pass.type === 'password' ? 'lock-closed' : 'lock-open-outline');
      };
      icon.setAttribute('role', 'button');
      icon.setAttribute('tabindex', '0');
      icon.setAttribute('aria-label', '切換密碼顯示');
      icon.addEventListener('click', change);
      icon.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault(); change();
        }
      });
    });

    const guide = mount.querySelector('[data-nav="guide"]');
    if (pageId === 'main') guide?.addEventListener('click', event => {
      event.preventDefault();
      document.dispatchEvent(new CustomEvent('xingyu:guide-restart'));
    });

    menuLinks.forEach(link => {
      if (link.dataset.nav !== 'support' && link.dataset.nav !== 'soundtrack') return;
      link.addEventListener('click', event => {
        event.preventDefault();
        toggleMenu(false);
        closeLoginWithoutFocus();
        if (link.dataset.nav === 'soundtrack') {
          window.XingYuModal?.close?.();
          if (inShell) { audioCmd('reveal'); return; }
          const notice = document.createElement('div');
          notice.className = 'xy-modal-load-error';
          notice.setAttribute('role', 'alert');
          notice.textContent = '請從 index.html 開啟網站，原聲帶播放器才能使用。';
          document.body.append(notice);
          setTimeout(() => notice.remove(), 4500);
          return;
        }
        ensureModal().then(modal => modal.open(link.dataset.nav, link)).catch(error => {
          console.error('XingYu：共用彈窗載入失敗', error);
          const notice = document.createElement('div');
          notice.className = 'xy-modal-load-error';
          notice.setAttribute('role', 'alert');
          notice.textContent = '彈窗載入失敗，請確認 nav/modal.js 已部署。';
          document.body.append(notice);
          setTimeout(() => notice.remove(), 4500);
        });
      });
    });

    document.addEventListener('click', event => {
      if (auth?.classList.contains('active-popup') &&
          !auth.contains(event.target) && !loginTrigger?.contains(event.target)) closeLogin();
      if (!mount.contains(event.target)) toggleMenu(false);
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        if (auth?.classList.contains('active-popup')) closeLogin();
        else toggleMenu(false);
      }
    });
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', ready, { once: true });
  } else {
    ready();
  }
})();