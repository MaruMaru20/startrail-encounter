/* Startrail post-guide welcome hub. Local-play entry with reversible popup toggle. */
(() => {
    'use strict';
    const root = document.getElementById('xy-post-guide');
    if (!root) return;

    const completedKey = 'xingyu-raido-guide-completed-v2';
    const toggle = document.getElementById('xy-post-guide-toggle');
    const startButton = document.getElementById('xy-post-start');
    const startLabel = startButton?.querySelector('.xy-post-start-label');
    const feedback = document.getElementById('xy-post-start-feedback');
    let isOpen = false;
    let closeTimer = null;
    let isStarting = false;

    function hasCompletedGuide() {
        try { return localStorage.getItem(completedKey) === '1'; }
        catch (_) { return false; }
    }
    function focusables() {
        return [...root.querySelectorAll('button:not([disabled]),a[href],[tabindex]:not([tabindex="-1"])')]
            .filter(el => !el.hidden && el.getAttribute('aria-hidden') !== 'true');
    }
    function openPopup() {
        if (isOpen) return;
        isOpen = true;
        if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
        root.hidden = false;
        root.setAttribute('aria-hidden', 'false');
        toggle?.setAttribute('aria-expanded', 'true');
        toggle?.setAttribute('aria-label', '關閉接待站');
        document.body.classList.add('xy-post-guide-open');
        document.addEventListener('keydown', onKeydown, true);
        requestAnimationFrame(() => {
            if (!isOpen) return;
            root.classList.add('is-open');
            document.dispatchEvent(new CustomEvent('startrail:popup-opened'));
            toggle?.focus({ preventScroll: true });
        });
    }
    function closePopup() {
        if (!isOpen) return;
        isOpen = false;
        root.classList.remove('is-open');
        root.setAttribute('aria-hidden', 'true');
        toggle?.setAttribute('aria-expanded', 'false');
        toggle?.setAttribute('aria-label', '開啟接待站');
        document.body.classList.remove('xy-post-guide-open');
        document.removeEventListener('keydown', onKeydown, true);
        document.dispatchEvent(new CustomEvent('startrail:popup-closed'));
        closeTimer = setTimeout(() => {
            closeTimer = null;
            if (!isOpen) root.hidden = true;
        }, 450);
        toggle?.focus({ preventScroll: true });
    }
    function onKeydown(event) {
        if (!isOpen) return;
        if (event.key === 'Escape') {
            event.preventDefault();
            closePopup();
            return;
        }
        if (event.key !== 'Tab') return;
        const items = focusables();
        if (!items.length) { event.preventDefault(); return; }
        const first = items[0], last = items[items.length - 1];
        if (event.shiftKey && (document.activeElement === first || document.activeElement === toggle)) {
            event.preventDefault(); last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault(); toggle?.focus();
        }
    }
    toggle?.addEventListener('click', () => isOpen ? closePopup() : openPopup());

    function setStatus(value, state) {
        if (startLabel) startLabel.textContent = value;
        startButton?.classList.remove('is-starting', 'is-ready');
        if (state) startButton?.classList.add(state);
    }
    function beginPreload() {
        const pending = [];
        const detail = { waitUntil(promise) { if (promise?.then) pending.push(Promise.resolve(promise)); } };
        window.dispatchEvent(new CustomEvent('startrail:game-preload', { detail }));
        if (typeof window.startrailGamePreload === 'function') {
            try { detail.waitUntil(window.startrailGamePreload()); }
            catch (error) { console.error('[Startrail] 預載啟動失敗', error); }
        }
        return Promise.allSettled(pending);
    }
    async function startGame() {
        if (typeof window.startStartrailGame === 'function') {
            await window.startStartrailGame();
            return true;
        }
        if (window.XingYuGame && typeof window.XingYuGame.start === 'function') {
            await window.XingYuGame.start();
            return true;
        }
        const event = new CustomEvent('startrail:game-start', {
            cancelable: true, detail: { source: 'post-guide-start' }
        });
        window.dispatchEvent(event);
        return event.defaultPrevented;
    }
    startButton?.addEventListener('click', async () => {
        if (isStarting) return;
        isStarting = true;
        startButton.disabled = true;
        startButton.setAttribute('aria-busy', 'true');
        if (feedback) feedback.textContent = '';
        setStatus('已進入導航系統', 'is-starting');
        beginPreload();
        setTimeout(() => setStatus('入關文件準備中', 'is-starting'), 850);
        setTimeout(() => {
            setStatus('已準備完成', 'is-ready');
            window.dispatchEvent(new CustomEvent('startrail:game-preload-ready'));
        }, 1700);
        setTimeout(async () => {
            try {
                const started = await startGame();
                if (started) {
                    window.dispatchEvent(new CustomEvent('startrail:game-entered'));
                } else {
                    isStarting = false;
                    startButton.disabled = false;
                    startButton.setAttribute('aria-busy', 'false');
                    if (feedback) feedback.textContent = '遊戲啟動模組尚未接通，預載流程已完成。';
                }
            } catch (error) {
                console.error('[Startrail] 遊戲啟動失敗', error);
                isStarting = false;
                startButton.disabled = false;
                startButton.setAttribute('aria-busy', 'false');
                if (feedback) feedback.textContent = '遊戲啟動失敗，請稍後再試。';
            }
        }, 2500);
    });

    document.addEventListener('xingyu:guide-completed', openPopup);
    function syncFromSavedGuideState() { if (hasCompletedGuide()) openPopup(); }
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', syncFromSavedGuideState, { once: true });
    } else syncFromSavedGuideState();
    window.addEventListener('pageshow', syncFromSavedGuideState);
})();