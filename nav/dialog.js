// 星遇首頁角色引導；共用 NAV、登入及其他彈窗由 nav.js 管理。
const dialogTexts = [
    "[廣播]",
    "你好~我是旅人部族的萊多",
    "德維恩港的導遊",
    "路標已接入系統",
    "接下來. .就由白牙指引你. . . .",
    "到達目的地後我會在門內與你匯合",
    "旅途平安",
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
const GUIDE_COMPLETED_KEY = "xingyu-raido-guide-completed-v2";

function hasCompletedFirstGuide() {
    try { return localStorage.getItem(GUIDE_COMPLETED_KEY) === "1"; }
    catch (_) { return false; }
}

function markFirstGuideCompleted() {
    try { localStorage.setItem(GUIDE_COMPLETED_KEY, "1"); }
    catch (_) { /* Storage unavailable: current page state still remains completed. */ }
}

// 萊多訊號雜訊只在首次進入主頁時播放一次；重新聽引導不重播。
let raidoSignalTimer = null;
let raidoSignalActive = false;
function finishRaidoSignal() {
    if (!person || !raidoSignalActive) return;
    raidoSignalActive = false;
    clearTimeout(raidoSignalTimer);
    raidoSignalTimer = null;
    person.removeEventListener("animationend", handleRaidoSignalAnimationEnd);
    person.classList.remove("xy-raido-signal-intro");
    person.classList.add("xy-raido-signal-done");
}
function handleRaidoSignalAnimationEnd(event) {
    if (event.target !== person) return;
    if (event.animationName !== "xyRaidoSignalIn" && event.animationName !== "xyRaidoReducedIn") return;
    finishRaidoSignal();
}
function startRaidoInitialSignal() {
    if (!person || hasCompletedFirstGuide() || person.classList.contains("xy-raido-signal-done")) return;
    raidoSignalActive = true;
    person.addEventListener("animationend", handleRaidoSignalAnimationEnd);
    person.classList.add("xy-raido-signal-intro");
    // 動畫事件若因瀏覽器背景分頁而未送達，仍確保狀態能收尾。
    raidoSignalTimer = setTimeout(finishRaidoSignal, 3200);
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
    const connectionType = String(worldConnection?.effectiveType || "").toLowerCase();
    const downlink = Number(worldConnection?.downlink || 0);
    const isMobile = matchMedia("(max-width: 700px)").matches ||
        /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

    if (worldConnection?.saveData ||
        /slow-2g|2g|3g/.test(connectionType) ||
        (downlink > 0 && downlink < 2) ||
        (navigator.deviceMemory && navigator.deviceMemory < 2) ||
        (isMobile && !worldConnection)) return;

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
    markFirstGuideCompleted();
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
    markFirstGuideCompleted();
    // 若玩家很快跳過，先結束訊號動畫，再交給角色離場動畫接手。
    finishRaidoSignal();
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
        // 首次引導離場完成後，通知首頁接待站顯示；跳過流程也會走到這裡。
        document.dispatchEvent(new CustomEvent("xingyu:guide-completed", {
            detail: { source: "raido-guide" }
        }));
    }, GUIDE_EXIT_MS);
}

// 導航離開主頁時立即鎖定已完成狀態，避免 BFCache 還原舊 DOM，
// 讓已關閉的萊多對話短暫重新出現，再被尚未完成的離場計時器隱藏。
function hideCompletedGuideImmediately() {
    clearGuideTimers();
    clearTimeout(raidoSignalTimer);
    raidoSignalTimer = null;
    raidoSignalActive = false;
    person.classList.remove("xy-raido-signal-intro", "xy-guide-exiting");
    person.classList.add("xy-raido-signal-done", "hidden");
    [container, guideBackground].forEach(element => {
        element.classList.remove("xy-guide-exiting");
        element.classList.add("hidden");
    });
    dialogButtons.classList.add("hidden");
    yesButton.disabled = true;
    noButton.disabled = true;
    document.documentElement.classList.add("xy-guide-already-completed");
    isSkipping = false;
    isResetting = false;
    isExiting = false;
    isEnded = true;
    currentDialogIndex = dialogTexts.length;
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
        isEnded = true;
        document.documentElement.classList.add("xy-guide-already-completed");
        [container, guideBackground, person].forEach(element => element.classList.add("hidden"));
    } else {
        // 新版對話首次上線使用獨立完成標記，避免舊版測試留下的 v1 標記
        // 把新版首次自動引導直接判定為已完成。
        try {
            startRaidoInitialSignal();
        } catch (error) {
            // 雜訊特效失敗不能阻斷主要引導流程。
            console.warn("萊多訊號特效初始化失敗，改以正常角色顯示。", error);
            person.classList.remove("xy-raido-signal-intro");
        }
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
    // 點擊「介紹」立即結束首次自動引導；不只記錄完成，也先隱藏當前 DOM，
    // 避免從介紹頁按返回時，BFCache 把尚未關閉的引導畫面短暫還原。
    document.addEventListener("click", event => {
        const introLink = event.target.closest('#site-nav a[data-nav="world"]');
        if (introLink && !hasCompletedFirstGuide()) {
            markFirstGuideCompleted();
            hideCompletedGuideImmediately();
        }
    }, true);

    // 離開主頁（包含進入 BFCache）時同步鎖定畫面；重新整理不算離開引導，
    // 因此首次引導尚未完成時，重新整理仍會從頭播放。
    window.addEventListener("pagehide", () => {
        const navType = performance.getEntriesByType("navigation")[0]?.type;
        if (navType === "reload") return;
        if (!hasCompletedFirstGuide()) markFirstGuideCompleted();
        hideCompletedGuideImmediately();
    });

    // BFCache 返回、瀏覽器前進/返回或頁面恢復時，再以儲存狀態校正一次，
    // 確保已完成的引導不會閃現；NAV 手動重聽仍由 xingyu:guide-restart 控制。
    window.addEventListener("pageshow", () => {
        if (hasCompletedFirstGuide()) hideCompletedGuideImmediately();
    });

    // 阻止萊多圖片被瀏覽器原生拖曳；不阻止點擊進入下一句。
    person.addEventListener("dragstart", event => event.preventDefault());
    yesButton.addEventListener("click", handleYesClick);
    noButton.addEventListener("click", handleNoClick);
    document.addEventListener("xingyu:guide-restart", () => {
        // 首次對話尚未完成前，NAV 的「引導」按鍵無效。
        if (!hasCompletedFirstGuide() || isExiting) return;
        resetDialog();
    });
    skipButton.addEventListener("click", event => {
        event.stopPropagation();
        skipDialog();
    });
}
