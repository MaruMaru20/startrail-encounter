/* XingYu common navigation | one source for main.html & world.html | UTF-8 */
(() => {
  'use strict';
  const mount = document.getElementById('site-nav');
  if (!mount) return;
  // 所有頁面的選單，只在這裡維護。新增頁面時增添一筆即可。
  // 網址一律相對於 nav.js 所在資料夾，不受目前頁面位於哪一層影響。
  const navBase = new URL('.', document.currentScript?.src || document.baseURI);
  const route = path => new URL(path, navBase).href;
  const pageId = document.body.dataset.page || '';
  const pageKey = new URL(location.href).pathname.replace(/\/$/, '').toLowerCase();
  const links = [
    { label: '引導', path: 'main.html#guide', key: 'guide', page: 'main' },
    { label: '介紹', path: 'world.html', key: 'world', page: 'world' },
    { label: '原聲帶', path: '#soundtrack', key: 'soundtrack' },
    { label: '支持', path: '#support', key: 'support' }
    // 未來新頁面範例：{ label: '最新消息', path: 'news.html', key: 'news', page: 'news' },
    // 子資料夾範例：{ label: '角色', path: 'characters/index.html', key: 'characters', page: 'characters' },
  ];
  const navLinks = links.map(link => {
    const target = link.key === 'support' || link.key === 'soundtrack' ? link.path : route(link.path);
    const current = link.page && (pageId === link.page ||
      (!pageId && new URL(target).pathname.toLowerCase() === pageKey));
    return `<a class="site-nav-link${current ? ' is-current' : ''}" href="${target}" data-nav="${link.key}"${current ? ' aria-current="page"' : ''}>${link.label}</a>`;
  }).join('');
  mount.innerHTML = `<header class="site-header">
    <a class="site-brand" href="${route('../index.html')}" aria-label="返回星遇入口頁"><img src="${route('img/LOGO4.webp')}" alt="星遇 LOGO"></a>
    <nav class="site-navigation" id="site-navigation" aria-label="主選單">${navLinks}
      <button class="btnLogin-popup site-register" type="button">預先註冊</button>
    </nav>
    <button class="site-menu-toggle" type="button" aria-controls="site-navigation" aria-expanded="false" aria-label="開啟導覽選單"><span aria-hidden="true">☰</span></button>
  </header>`;
  // NAV 的圖片、文字與連結不可拖曳；保留正常的點擊、鍵盤與焦點操作。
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
  matchMedia('(min-width: 769px)').addEventListener('change', e => { if(e.matches) toggleMenu(false); });

  // 同一份 nav.js 可供所有頁面使用，不依賴各頁重複貼上彈窗 HTML。
  let modalPromise;
  function ensureModal() {
    if (window.XingYuModal?.open) return Promise.resolve(window.XingYuModal);
    if (!modalPromise) modalPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = route('modal.js');
      script.async = true;
      script.onload = () => window.XingYuModal?.open ? resolve(window.XingYuModal) : reject(new Error('modal.js 無法初始化'));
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
      if (!auth) { console.error('星遇：本頁缺少登入／註冊表單 .wrapper，請將原版表單加入本頁。'); return; }
      window.XingYuModal?.close();
      auth.classList.remove('active');
      auth.classList.add('active-popup');
      auth.setAttribute('aria-hidden', 'false');
      auth.querySelector('.icon-close')?.focus();
    };
    const closeLogin = () => {
      if (!auth) return;
      auth.classList.remove('active-popup','active');
      auth.setAttribute('aria-hidden', 'true');
      loginTrigger?.focus();
    };
    loginTrigger?.addEventListener('click', () => {
      toggleMenu(false);
      if (auth?.classList.contains('active-popup')) closeLogin();
      else showLogin();
    });
    auth?.querySelector('.icon-close')?.addEventListener('click', closeLogin);
    auth?.querySelector('.register-link')?.addEventListener('click', e => { e.preventDefault(); auth.classList.add('active'); });
    auth?.querySelector('.login-link')?.addEventListener('click', e => { e.preventDefault(); auth.classList.remove('active'); });
    auth?.querySelectorAll('form').forEach(form => form.addEventListener('submit', event => { event.preventDefault(); console.info('星遇：目前表單僅提供前端介面，尚未串接註冊/登入服務。'); }));
    auth?.querySelectorAll('.form-box').forEach(form => {
      const pass = form.querySelector('input[type="password"]');
      const icon = form.querySelector('ion-icon[name="lock-closed"]');
      if (!pass || !icon) return;
      const change = () => { pass.type = pass.type === 'password' ? 'text' : 'password'; icon.setAttribute('name', pass.type === 'password' ? 'lock-closed' : 'lock-open-outline'); };
      icon.setAttribute('role', 'button'); icon.setAttribute('tabindex', '0'); icon.setAttribute('aria-label', '切換密碼顯示');
      icon.addEventListener('click',change);
      icon.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); change(); } });
    });
    const guide = mount.querySelector('[data-nav="guide"]');
    if (pageId === 'main') guide?.addEventListener('click', e => { e.preventDefault(); document.dispatchEvent(new CustomEvent('xingyu:guide-restart')); });
    menuLinks.forEach(link => {
      if (link.dataset.nav !== 'support' && link.dataset.nav !== 'soundtrack') return;
      link.addEventListener('click', e => {
        e.preventDefault(); toggleMenu(false); closeLoginWithoutFocus();
        // 點擊時確保共用彈窗模組存在；新頁面漏放 script 也能自動補載。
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
    function closeLoginWithoutFocus() { if(auth) {auth.classList.remove('active-popup','active');auth.setAttribute('aria-hidden','true');} }
    document.addEventListener('click', e => { if(auth?.classList.contains('active-popup') && !auth.contains(e.target) && !loginTrigger?.contains(e.target)) closeLoginWithoutFocus(); if (!mount.contains(e.target)) toggleMenu(false); });
    document.addEventListener('keydown', e => { if(e.key === 'Escape') { if(auth?.classList.contains('active-popup')) closeLogin(); else toggleMenu(false); } });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready, {once:true});
  else ready();
})();
