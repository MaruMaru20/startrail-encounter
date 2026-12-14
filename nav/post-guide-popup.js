/* Persistent post-guide hub. NAV remains interactive; no dismiss/close action. */
(() => {
    'use strict';

    const root = document.getElementById('xy-post-guide');
    if (!root) return;

    const completedKey = 'xingyu-raido-guide-completed-v2';
    const startButton = document.getElementById('xy-post-start');
    const startFeedback = document.getElementById('xy-post-start-feedback');
    const intelText = root.querySelector('[data-typewriter]');

    let isGuideReplaying = false;
    let typewriterStarted = false;
    let typewriterTimer = null;

    function hasCompletedGuide() {
        try {
            return localStorage.getItem(completedKey) === '1';
        } catch (_) {
            return false;
        }
    }

    function startIntelTypewriter() {
        if (!intelText || typewriterStarted) return;
        typewriterStarted = true;

        const fullText = intelText.getAttribute('aria-label') || intelText.textContent.trim();
        const characters = Array.from(fullText);
        let index = 0;

        intelText.textContent = '';
        intelText.classList.add('is-typing');

        const typeNext = () => {
            if (index < characters.length) {
                intelText.textContent += characters[index++];
                typewriterTimer = window.setTimeout(typeNext, 62);
                return;
            }
            typewriterTimer = null;
            intelText.classList.remove('is-typing');
        };

        typeNext();
    }

    function showPopup() {
        if (!hasCompletedGuide() || document.body.classList.contains('xy-world-route-active')) return;
        root.hidden = false;
        root.setAttribute('aria-hidden', 'false');
        root.classList.remove('is-suspended');
        root.classList.add('is-open');
        document.body.classList.add('xy-post-guide-open');
        startIntelTypewriter();
    }

    function startGuideReplay() {
        isGuideReplaying = true;
        document.body.classList.add('xy-guide-replaying');
        // 接待站保留在畫面上；引導人物與對話層會顯示在卡片前方。
        if (!document.body.classList.contains('xy-world-route-active')) showPopup();
    }

    function finishGuideReplay() {
        isGuideReplaying = false;
        document.body.classList.remove('xy-guide-replaying');
        if (!document.body.classList.contains('xy-world-route-active')) showPopup();
    }

    function routeChanged(event) {
        const route = event.detail?.route;
        if (route === 'world') {
            isGuideReplaying = false;
            document.body.classList.remove('xy-guide-replaying');
            root.setAttribute('aria-hidden', 'true');
            document.body.classList.remove('xy-post-guide-open');
            return;
        }
        if (route === 'main' && !isGuideReplaying && hasCompletedGuide()) {
            showPopup();
        }
    }

    startButton?.addEventListener('click', () => {
        if (!startFeedback) return;
        startFeedback.textContent = '遊戲入口尚未開放，開放後將從德維恩港啟程。';
    });

    document.addEventListener('xingyu:guide-restart', startGuideReplay);
    document.addEventListener('xingyu:guide-completed', finishGuideReplay);
    document.addEventListener('xingyu:route-change', routeChanged);

    function syncFromSavedGuideState() {
        if (hasCompletedGuide() && !isGuideReplaying &&
            !document.body.classList.contains('xy-world-route-active')) {
            showPopup();
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', syncFromSavedGuideState, { once: true });
    } else {
        syncFromSavedGuideState();
    }
    window.addEventListener('pageshow', syncFromSavedGuideState);
})();
