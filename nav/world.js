
(() => {
  const header = document.querySelector('#site-nav .site-header');
  const frame = document.querySelector('#atlas');
  const sync = () => document.documentElement.style.setProperty('--bar-height', header.offsetHeight + 'px');
  sync();
  new ResizeObserver(sync).observe(header);
  function toggleAudio() {
    document.getElementById('audioPlayer').classList.toggle('xy-player-visible');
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
