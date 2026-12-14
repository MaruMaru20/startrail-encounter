
(() => {
  const header = document.querySelector('#site-nav .site-header');
  const frame = document.querySelector('#atlas');
  const loading = document.querySelector('#atlas-loading');
  const sync = () => document.documentElement.style.setProperty('--bar-height', header.offsetHeight + 'px');
  sync();

  // The iframe load event fires after its embedded map document and image
  // resources have loaded. Do not inspect contentDocument: local-file mode
  // can treat sibling file URLs as opaque origins.
  frame?.addEventListener('load', () => {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      frame.classList.add('is-ready');
      loading?.classList.add('is-hidden');
    }));
  });

  new ResizeObserver(sync).observe(header);
  function toggleAudio() {
    if (window.XingYuAudio?.toggleVisibility) {
      window.XingYuAudio.toggleVisibility();
      return;
    }
    document.getElementById('player')?.classList.toggle('xy-audio-hidden');
  }
  document.addEventListener('keydown', e => {
    if (!e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 's' && !e.target.closest('input,textarea,select,[contenteditable]')) toggleAudio();
  });
  window.addEventListener('message', e => {
    if (e.source !== frame.contentWindow) return;
    if (e.data === 'world:audio') toggleAudio();
    if (e.data === 'world:focus') {
      document.querySelector('.site-menu-toggle[aria-expanded="true"]')?.click();
      document.querySelector('#xingyu-auth.active-popup .icon-close')?.click();
    }
  });
})();
