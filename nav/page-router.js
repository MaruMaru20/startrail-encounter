/* Same-document route switch for main.html <-> world.html.
   The parent document and its single audio element remain alive while the map iframe changes. */
(() => {
    'use strict';

    if (document.body?.dataset.page !== 'main') return;

    const scriptURL = document.currentScript?.src || document.baseURI;
    const navBase = new URL('.', scriptURL);
    const mainURL = new URL('main.html#guide', navBase);
    const worldURL = new URL('world.html', navBase);
    const mapURL = new URL('world-map.html', navBase);

    const routePanel = document.getElementById('xy-world-route');
    const frame = document.getElementById('atlas');
    const loading = document.getElementById('atlas-loading');
    if (!routePanel || !frame || !loading) return;

    let activeRoute = 'main';
    let mapRequested = false;

    function closeMobileMenu() {
        const menu = document.getElementById('site-navigation');
        const toggle = document.querySelector('.site-menu-toggle');
        menu?.classList.remove('is-open');
        if (toggle) {
            toggle.setAttribute('aria-expanded', 'false');
            toggle.setAttribute('aria-label', '開啟導覽選單');
            const icon = toggle.querySelector('span');
            if (icon) icon.textContent = '☰';
        }
    }

    function updateNav(route) {
        const activeKey = route === 'world' ? 'world' : 'guide';
        document.querySelectorAll('#site-nav [data-nav]').forEach(link => {
            const current = link.dataset.nav === activeKey;
            link.classList.toggle('is-current', current);
            if (current) link.setAttribute('aria-current', 'page');
            else link.removeAttribute('aria-current');
        });
    }

    function requestMap() {
        if (mapRequested) return;
        mapRequested = true;
        loading.classList.remove('is-hidden');
        frame.classList.remove('is-ready');
        frame.src = mapURL.href;
    }

    function showWorld({ push = true } = {}) {
        if (activeRoute === 'world') return;
        activeRoute = 'world';

        if (push) {
            history.pushState({ ...(history.state || {}), xyShell: true, xyRoute: 'world' }, '', worldURL.href);
        }

        routePanel.hidden = false;
        routePanel.setAttribute('aria-hidden', 'false');
        document.body.classList.add('xy-world-route-active');
        document.title = '德維恩港｜星遇';
        updateNav('world');
        closeMobileMenu();
        requestMap();
        document.dispatchEvent(new CustomEvent('xingyu:route-change', { detail: { route: 'world' } }));
    }

    function showMain({ push = true, restartGuide = false } = {}) {
        if (activeRoute === 'main' && !restartGuide) return;
        activeRoute = 'main';

        if (push) {
            history.pushState({ ...(history.state || {}), xyShell: true, xyRoute: 'main' }, '', mainURL.href);
        }

        document.body.classList.remove('xy-world-route-active');
        routePanel.hidden = true;
        routePanel.setAttribute('aria-hidden', 'true');
        document.title = '星遇';
        updateNav('main');
        closeMobileMenu();

        // Mark replay first so the popup does not flash back on the same route-change.
        if (restartGuide) {
            document.dispatchEvent(new CustomEvent('xingyu:guide-restart'));
        }
        document.dispatchEvent(new CustomEvent('xingyu:route-change', { detail: { route: 'main' } }));
    }

    document.addEventListener('click', event => {
        const link = event.target.closest('a[href]');
        if (!link) return;

        const isWorldLink = link.matches('#site-nav a[data-nav="world"], #xy-post-guide a.xy-post-world-link') ||
            new URL(link.href, location.href).pathname === worldURL.pathname;

        if (isWorldLink) {
            event.preventDefault();
            event.stopPropagation();
            event.stopImmediatePropagation();
            showWorld();
            return;
        }

        if (activeRoute === 'world' && link.matches('#site-nav a[data-nav="guide"]')) {
            event.preventDefault();
            event.stopPropagation();
            event.stopImmediatePropagation();
            showMain({ restartGuide: true });
        }
    }, true);

    function patchWorldMapInteractions() {
        let mapDocument;
        try {
            mapDocument = frame.contentDocument;
        } catch (_) {
            return;
        }

        const pins = mapDocument?.getElementById('pins');
        if (!pins || pins.dataset.xyPointerFix === '1') return;

        // The map's drag handler listens on #viewport. Keep pin clicks out of that
        // pointerdown bubble path so a tiny hand movement cannot turn a click into a drag.
        const style = mapDocument.createElement('style');
        style.id = 'xy-world-map-pointer-fix';
        style.textContent = [
            '#pins { pointer-events: auto !important; }',
            '#pins.off { pointer-events: none !important; }',
            '#pins .pin { pointer-events: auto !important; touch-action: manipulation; cursor: pointer; }',
            '#pins.off .pin { pointer-events: none !important; }'
        ].join(String.fromCharCode(10));
        mapDocument.head.append(style);

        pins.addEventListener('pointerdown', event => {
            if (!event.target.closest?.('.pin')) return;
            event.stopPropagation();
            // The original map also uses this signal to close the mobile NAV/auth overlay.
            try { frame.contentWindow.parent.postMessage('world:focus', '*'); } catch (_) {}
        });

        pins.dataset.xyPointerFix = '1';
    }

    frame.addEventListener('load', () => {
        patchWorldMapInteractions();
        requestAnimationFrame(() => requestAnimationFrame(() => {
            frame.classList.add('is-ready');
            loading.classList.add('is-hidden');
        }));
    });

    window.addEventListener('popstate', () => {
        const shouldShowWorld = location.pathname.replace(/\/$/, '').toLowerCase() ===
            worldURL.pathname.replace(/\/$/, '').toLowerCase();
        if (shouldShowWorld) showWorld({ push: false });
        else showMain({ push: false });
    });

    window.addEventListener('message', event => {
        if (event.source !== frame.contentWindow) return;
        if (event.data === 'world:audio') window.XingYuAudio?.toggleVisibility();
        if (event.data === 'world:focus') {
            closeMobileMenu();
            document.querySelector('#xingyu-auth.active-popup .icon-close')?.click();
        }
    });

    document.addEventListener('keydown', event => {
        if (activeRoute !== 'world' || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
        if (event.key.toLowerCase() !== 's') return;
        if (event.target.closest('input,textarea,select,[contenteditable]')) return;
        window.XingYuAudio?.toggleVisibility();
    });

    history.replaceState({ ...(history.state || {}), xyShell: true, xyRoute: 'main' }, '', location.href);
})();
