/* One audio element API shared by the main guide and world introduction. */
(() => {
    'use strict';

    const player = document.getElementById('player');
    if (!player) return;

    const toggle = document.getElementById('xy-main-audio-toggle');

    function syncButton() {
        if (!toggle) return;
        const visible = !player.classList.contains('xy-audio-hidden');
        toggle.textContent = visible ? '♫ 隱藏播放器' : '♫ 顯示播放器';
        toggle.setAttribute('aria-expanded', String(visible));
    }

    function setVisible(visible) {
        player.classList.toggle('xy-audio-hidden', !visible);
        player.classList.toggle('xy-player-visible', !!visible);
        syncButton();
    }

    function toggleVisibility() {
        setVisible(player.classList.contains('xy-audio-hidden'));
    }

    player.volume = 0.35;
    toggle?.addEventListener('click', toggleVisibility);

    window.XingYuAudio = {
        player,
        setVisible,
        toggleVisibility,
        isVisible: () => !player.classList.contains('xy-audio-hidden')
    };

    syncButton();
})();
