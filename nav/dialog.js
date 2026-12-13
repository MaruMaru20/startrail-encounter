// 星遇首頁角色引導；共用 NAV、登入及其他彈窗由 nav.js 管理。
const dialogTexts = [
    "你好~我是旅人部族的萊多",
    "歡迎來到我的城市",
    "現在就由我來引導你吧",
    "但其實．也沒啥好引導的",
    "不如就隨意逛逛吧．．．．．",
];

const dialogTextElement = document.getElementById("dialog-text");
const skipButton = document.getElementById("skip-button");
const container = document.querySelector("body[data-page='main'] > .container");
const person = document.querySelector("body[data-page='main'] > .person");
const guideBackground = document.querySelector("body[data-page='main'] > .main-dialog-background");
const yesButton = document.getElementById("yes-button");
const noButton = document.getElementById("no-button");
const dialogButtons = document.getElementById("dialog-buttons");

const typingSpeed = 100;
const GUIDE_COMPLETED_KEY = "xingyu-raido-guide-completed-v1";

function hasCompletedFirstGuide() {
    try { return localStorage.getItem(GUIDE_COMPLETED_KEY) === "1"; }
    catch (_) { return false; }
}

function markFirstGuideCompleted() {
    try { localStorage.setItem(GUIDE_COMPLETED_KEY, "1"); }
    catch (_) { /* Storage unavailable: current page state still remains completed. */ }
}
const GUIDE_EXIT_MS = 1750; // 與 mainstyle.css 角色離場時間一致，稍留緩衝。
let currentDialogIndex = 0;
let isSkipping = false;
let isResetting = false;
let isExiting = false;
let isEnded = false;
let typingTimer = null;
let activeTypingText = null; // 正在逐字顯示的句子；用於保護最後一句。
let advanceTimer = null;
let exitTimer = null;
let skipTimer = null;

function clearGuideTimers() {
    clearInterval(typingTimer);
    clearTimeout(advanceTimer);
    clearTimeout(exitTimer);
    clearTimeout(skipTimer);
    typingTimer = advanceTimer = exitTimer = skipTimer = null;
    activeTypingText = null;
}


/* Raido dialogue progressively warms the introduction page without blocking the guide. */
const guideScriptURL = document.currentScript?.src || location.href;
const guideBaseURL = new URL(".", guideScriptURL);
const worldPrefetchURLs = new Set();
const worldConnection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;

function scheduleWorldPrefetch(path, as, timeout = 1800) {
    const href = new URL(path, guideBaseURL).href;
    if (worldPrefetchURLs.has(href) ||
        document.querySelector('link[data-xy-world-prefetch][href="' + href + '"]')) return;
    worldPrefetchURLs.add(href);

    const appendHint = () => {
        if (document.hidden) return;
        const link = document.createElement("link");
        link.rel = "prefetch";
        link.href = href;
        if (as) link.as = as;
        link.fetchPriority = "low";
        link.dataset.xyWorldPrefetch = "true";
        document.head.append(link);
    };

    if ("requestIdleCallback" in window) {
        window.requestIdleCallback(appendHint, { timeout });
    } else {
        window.setTimeout(appendHint, Math.min(timeout, 500));
    }
}

function preloadWorldShell() {
    // First stage: the lightweight page shell and its render-critical resources.
    scheduleWorldPrefetch("world.html", "document");
    [
        ["world.css", "style"],
        ["world.js", "script"],
        ["nav.css", "style"],
        ["nav-a-plus.css", "style"],
        ["nav.js", "script"],
        ["offline-icons.css", "style"]
    ].forEach(([path, as]) => scheduleWorldPrefetch(path, as));
}

function preloadWorldMap() {
    // The map document contains large embedded art. Warm it only on suitable connections.
    const connectionType = String(worldConnection?.effectiveType || "").toLowerCase();
    const downlink = Number(worldConnection?.downlink || 0);
    const isMobile = matchMedia("(max-width: 700px)").matches ||
        /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

    if (worldConnection?.saveData ||
        /slow-2g|2g|3g/.test(connectionType) ||
        (downlink > 0 && downlink < 2) ||
        (navigator.deviceMemory && navigator.deviceMemory < 2) ||
        (isMobile && !worldConnection)) return;

    // Second stage: start the large map download after the conversation has progressed.
    scheduleWorldPrefetch("world-map.html", "document", 2600);
}

function preloadWorldForRaido(lineNumber) {
    if (lineNumber >= 1) preloadWorldShell();
    if (lineNumber >= 3) preloadWorldMap();
}

function typeText(text) {
    clearInterval(typingTimer);
    typingTimer = null;
    activeTypingText = text;
    preloadWorldForRaido(currentDialogIndex);
    dialogTextElement.textContent = "";
    let i = 0;
    typingTimer = setInterval(() => {
        if (isExiting || isEnded) {
            clearInterval(typingTimer);
            typingTimer = null;
            activeTypingText = null;
            return;
        }
        if (i < text.length) {
            dialogTextElement.textContent += text.charAt(i++);
        }
        // 最後一個字出現當下就標記完成，不需再多等一次 interval。
        if (i >= text.length) {
            clearInterval(typingTimer);
            typingTimer = null;
            activeTypingText = null;
        }
    }, typingSpeed);
}

function showNextDialog() {
    if (isSkipping || isResetting || isExiting || isEnded || advanceTimer !== null) return;

    // 最後一句尚未打完時：先補全，不會直接啟動離場動畫。
    // 下一次點擊，才允許 endDialog()。
    if (currentDialogIndex === dialogTexts.length && activeTypingText !== null) {
        clearInterval(typingTimer);
        typingTimer = null;
        dialogTextElement.textContent = activeTypingText;
        activeTypingText = null;
        return;
    }

    if (currentDialogIndex >= dialogTexts.length) {
        endDialog();
        return;
    }
    // 在排程時先更新索引，避免 300ms 內連點造成重複跳句。
    const text = dialogTexts[currentDialogIndex++];
    advanceTimer = setTimeout(() => {
        advanceTimer = null;
        if (!isSkipping && !isResetting && !isExiting && !isEnded) typeText(text);
    }, 300);
}

function skipDialog() {
    if (isExiting || isEnded || isSkipping) return;
    isSkipping = true;
    clearInterval(typingTimer);
    clearTimeout(advanceTimer);
    typingTimer = advanceTimer = null;
    activeTypingText = null;
    dialogTextElement.textContent = "好吧...";
    yesButton.disabled = true;
    noButton.disabled = true;
    dialogButtons.classList.add("hidden");
    skipTimer = setTimeout(endDialog, 1500);
}

function endDialog() {
    if (isExiting || isEnded) return;
    // 從這一刻起首次對話已完成；即使立刻切頁，也不會再次自動播放。
    markFirstGuideCompleted();
    isExiting = true;
    clearInterval(typingTimer);
    clearTimeout(advanceTimer);
    clearTimeout(skipTimer);
    typingTimer = advanceTimer = skipTimer = null;
    activeTypingText = null;
    dialogButtons.classList.add("hidden");
    // 不要立即使用 .hidden：先讓 CSS 播完整個透明淡出和角色翻轉右移。
    container.classList.add("xy-guide-exiting");
    guideBackground.classList.add("xy-guide-exiting");
    person.classList.add("xy-guide-exiting");
    exitTimer = setTimeout(() => {
        container.classList.add("hidden");
        guideBackground.classList.add("hidden");
        person.classList.add("hidden");
        container.classList.remove("xy-guide-exiting");
        guideBackground.classList.remove("xy-guide-exiting");
        person.classList.remove("xy-guide-exiting");
        isExiting = false;
        isEnded = true;
        exitTimer = null;
    }, GUIDE_EXIT_MS);
}

function resetDialog() {
    if (!hasCompletedFirstGuide() || isExiting || isResetting || !isEnded) return;
    clearGuideTimers();
    document.documentElement.classList.remove("xy-guide-already-completed");
    isExiting = false;
    isEnded = false;
    isResetting = true;
    isSkipping = false;
    currentDialogIndex = 0;

    [container, guideBackground, person].forEach(element => {
        element.classList.remove("xy-guide-exiting", "hidden");
    });
    // 清除舊的離場動畫後讓瀏覽器重新計算，回復 V19 原來的入場效果。
    void person.offsetWidth;
    dialogTextElement.textContent = "要重新聽對話嗎？";
    dialogButtons.classList.remove("hidden");
    yesButton.disabled = false;
    noButton.disabled = false;
}

function handleYesClick(event) {
    event.stopPropagation();
    if (!isResetting) return;
    yesButton.disabled = true;
    noButton.disabled = true;
    dialogButtons.classList.add("hidden");
    isResetting = false;
    showNextDialog();
}

function handleNoClick(event) {
    event.stopPropagation();
    if (!isResetting) return;
    yesButton.disabled = true;
    noButton.disabled = true;
    dialogButtons.classList.add("hidden");
    isResetting = false;
    skipDialog();
}

if (container && person && guideBackground && dialogTextElement && skipButton && dialogButtons && yesButton && noButton) {
    if (hasCompletedFirstGuide()) {
        // 首次引導已完成：返回主頁時保持收起，不因頁面重新載入而自動播放。
        isEnded = true;
        document.documentElement.classList.add("xy-guide-already-completed");
        [container, guideBackground, person].forEach(element => element.classList.add("hidden"));
    } else {
        showNextDialog();
    }
    // 全畫面推進引導：不要在容器上另掛 click，避免重複跳句。
    // NAV、表單、音樂、支持/原聲帶彈窗與任何原生互動控制都應保留自己的事件。
    document.addEventListener("click", event => {
        if (event.defaultPrevented || isSkipping || isResetting || isExiting || isEnded) return;
        if (event.target.closest(
            '#site-nav, #xingyu-auth, .wrapper, .xy-main-audio-control, #player, ' +
            '#dialog-buttons, #skip-button, .LinkThree, .xy-modal, .xy-modal-scrim, dialog, ' +
            'button, a, input, select, textarea, audio, video, [role="button"]'
        )) return;
        showNextDialog();
    });
    // 阻止萊多圖片被瀏覽器原生拖曳；不阻止點擊進入下一句。
    person.addEventListener("dragstart", event => event.preventDefault());
    yesButton.addEventListener("click", handleYesClick);
    noButton.addEventListener("click", handleNoClick);
    document.addEventListener("xingyu:guide-restart", () => {
        // 首次對話尚未完整結束前，NAV 的「引導」按鍵不執行任何動作。
        if (!hasCompletedFirstGuide() || isExiting) return;
        resetDialog();
    });
    skipButton.addEventListener("click", event => {
        event.stopPropagation();
        skipDialog();
    });
}
