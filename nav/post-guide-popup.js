/* Startrail post-guide welcome hub. Opens after Raido's guide exits. */
(() => {
    'use strict';

    const root = document.getElementById('xy-post-guide');
    if (!root) return;

    const completedKey = 'xingyu-raido-guide-completed-v2';
    const dismissButton = document.getElementById('xy-post-guide-dismiss');
    const startButton = document.getElementById('xy-post-start');
    const startFeedback = document.getElementById('xy-post-start-feedback');

    let isOpen = false;
    let previousFocus = null;
    let closeTimer = null;

    function hasCompletedGuide() {
        try {
            return localStorage.getItem(completedKey) === '1';
        } catch (_) {
            return false;
        }
    }

    function getFocusableElements() {
        return Array.from(root.querySelectorAll(
            'button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
        )).filter(element => !element.hidden && element.getAttribute('aria-hidden') !== 'true');
    }

    function openPopup() {
        if (isOpen) return;
        isOpen = true;
        previousFocus = document.activeElement;

        if (closeTimer !== null) {
            clearTimeout(closeTimer);
            closeTimer = null;
        }

        root.hidden = false;
        root.setAttribute('aria-hidden', 'false');
        document.body.classList.add('xy-post-guide-open');
        document.addEventListener('keydown', handleKeydown, true);

        requestAnimationFrame(() => {
            if (!isOpen) return;
            root.classList.add('is-open');
            dismissButton?.focus({ preventScroll: true });
        });
    }

    function closePopup() {
        if (!isOpen) return;
        isOpen = false;
        root.classList.remove('is-open');
        root.setAttribute('aria-hidden', 'true');
        document.body.classList.remove('xy-post-guide-open');
        document.removeEventListener('keydown', handleKeydown, true);

        closeTimer = window.setTimeout(() => {
            closeTimer = null;
            if (!isOpen) root.hidden = true;
        }, 450);

        const fallback = document.querySelector('#site-nav a[data-nav="guide"]');
        const target = previousFocus && previousFocus.isConnected &&
            !previousFocus.closest('.hidden') ? previousFocus : fallback;
        if (target && typeof target.focus === 'function') {
            target.focus({ preventScroll: true });
        }
    }

    function handleKeydown(event) {
        if (!isOpen) return;

        if (event.key === 'Escape') {
            event.preventDefault();
            closePopup();
            return;
        }

        if (event.key !== 'Tab') return;
        const focusables = getFocusableElements();
        if (!focusables.length) {
            event.preventDefault();
            root.focus();
            return;
        }

        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (event.shiftKey && (document.activeElement === first || document.activeElement === root)) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
        }
    }

    dismissButton?.addEventListener('click', closePopup);

    startButton?.addEventListener('click', () => {
        if (!startFeedback) return;
        startFeedback.textContent = '遊戲入口尚未接通，正式開放後將從這裡進入。';
    });

    // 正常完成與 SKIP 都會在萊多離場動畫結束後送出此事件。
    document.addEventListener('xingyu:guide-completed', openPopup);

    // 已完成過引導的旅人再次進入首頁時，直接顯示接待站。
    function syncFromSavedGuideState() {
        if (hasCompletedGuide()) openPopup();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', syncFromSavedGuideState, { once: true });
    } else {
        syncFromSavedGuideState();
    }

    // 從世界介紹頁返回首頁（包含 BFCache）時重新顯示接待站。
    window.addEventListener('pageshow', syncFromSavedGuideState);
})();
