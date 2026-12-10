# 星遇 XingYu｜共用 NAV 重構版（UTF-8）

## 這次解決的核心問題
原本 main.html、world.html 分別維護 Header、選項與 RWD，因此它們看起來像兩套不同導覽列。本版兩頁只保留 `<div id="site-nav"></div>`，均由**同一份 nav.js** 建立 Header，**同一份 nav.css** 控制外觀和響應式排版。修改後兩頁一起生效，並且保留頁面各自的主要內容。

## 如何安裝
1. **備份**既有網站的 `nav/` 目錄。
2. 將此資料夾根目錄下 `main.html`、`world.html`、`mainstyle.css`、`world.css`、`world-ui-legacy.css`、`nav.css`、`nav.js`、`dialog.js`、`world.js` 複製到網站現有 `nav/` 目錄。請保持相同相對路徑。
3. 保留你網站的 `img/`、`music/`、`dialog-box.png` 等既有素材（這次上傳的檔案**未包含**它們）。
4. 舊的 `register.js` 不再被改版 main.html 引用；舊的 `navbar.html` 是獨立片段，也不再是此版的生效來源，請勿用它覆蓋導覽列。
5. 原始上傳的 10 個檔案備份在 `original_sources/`。入口頁 `../index.html` 和入口 BALL/ENTER 動畫未修改。

## 修改要改哪個檔案？
| 要改什麼 | 只需編輯 |
|---|---|
| LOGO、選單名稱、連結目的地、選單順序 | `nav.js` 中的 `links` 及 `.site-brand` |
| NAV 背景、文字、間距、高度、RWD、漢堡選單 | `nav.css` |
| 支持、登入註冊、音樂面板的開關事件 | `nav.js` |
| 主頁萊多引導對話 | `dialog.js` |
| 世界介紹角色旋轉及內容 | `world.js` / `world.css` |
| 首頁其他視覺排版 | `mainstyle.css` |

## 原版差異與原因
1. **一個 NAV 來源**：原版 main、world 各自有 Header；新版由 `nav.js` 注入相同 HTML，避免漏改。
2. **統一 RWD**：原版 `left:-60px`、導航 `margin-left:300px/130px`、`gap:140px`、手機 `right:125px` 等固定值容易溢出；新版採 Flexbox + `clamp()`，並在 ≤768px 切換漢堡選單。
3. **一致選單**：目前共用「引導／介紹／原聲帶／支持／預先註冊」。首頁的「原聲帶」連到介紹頁 `world.html#soundtrack`；介紹頁點擊直接開音樂面板；「引導」在首頁重開原本對話。
4. **共用互動**：登入、註冊切換、支持清單、原聲帶面板、Escape 關閉、外部點擊關閉及選單展開收合改由 `nav.js` 管理，不再每頁寫一套。
5. **內容邏輯分離**：`register.js` 的首頁對話抽成 `dialog.js`，不再混在登入／NAV 事件中。
6. **修復密碼欄位 ID 衝突**：不再重複使用 `id="UserPw"`、`id="Pwhide"`，每個表單的顯示密碼行為各自處理。
7. **原始美術保留**：沿用 `img/nav.png`、`img/LOGO4.png`、角色及背景圖，未設計新圖檔；支持彈窗、音樂面板以可視區中央定位，減少固定 left/top 造成的 RWD 問題。
8. **檔名大小寫**：原版上傳 `WORLD.JS`，但 world.html 引入 `world.js`；新版統一採小寫檔名。

## 驗證與限制
- 已完成 `node --check` 驗證 nav.js、dialog.js、world.js 語法，以及 HTML 靜態檢查（兩頁均只有一個 NAV 掛載點且載入同一份 nav.js / nav.css）。
- 此環境的瀏覽器自動化存取頁面被限制，因此**無法聲稱已實際跑過所有尺寸的操作測試**。請實際在 2560／1440／1024／768／425／375／320px 測試選單、登入、支持及原聲帶。
- 表單 `action="#"` 仍是前端展示，**沒有真正的帳號後端**；支持連結原本是空網址，須填入真實網址才能使用。
- 缺少圖片／音訊素材，完整的視覺測試需在原專案目錄進行；音樂播放亦受瀏覽器政策限制。
- `music.html` 是你原本獨立音樂測試頁，放在包內備份，沒有接入新共用 NAV。

## 後續新增頁面：共用導覽的擴充方式（重要）
**這份 NAV 是站內多頁共用的元件，不是兩個頁面各自一份。**

1. 複製 `新增頁面範本.html` 成 `news.html`（同層）或建立子資料夾內頁。
2. 在新頁 `<body data-page="news">` 設定頁面代號；只放 `<div id="site-nav"></div>`，不要再複製 Header HTML。
3. 在新頁載入 `nav.css` 與 `nav.js`。若新頁在子資料夾，請使用 `../nav.css` 與 `../nav.js`，依實際相對位置調整。
4. **僅在 `nav.js` 的 `links` 陣列**新增 `{ label:'最新消息', path:'news.html', key:'news', page:'news' }`。所有引用 `nav.js` 的頁面會同步出現新選項，並可自動標示當前頁面。
5. 網站根目錄 `index.html` 為入口頁，**沒有納入**此導覽元件。只有需要顯示 NAV 的內頁才引用。

### 連結與互動的設計原則
- `nav.js` 會以自身實際網址為路徑基準建立完整連結，因此即使新增 `characters/detail.html`，選單仍會指向正確的 `main.html`、`world.html`。
- 主頁「引導」使用頁面自身事件；世界頁「原聲帶」使用頁面自身播放器。從其他新頁點擊時，會先跳到對應頁面並開啟該功能。
- 支持與註冊的視窗目前仍放在 `main.html` / `world.html`，新頁若未放該視窗，會導回 `main.html#support` 或 `main.html#register`，不會出現無反應按鈕。**這是現階段的擴充相容設計，尚非所有彈窗內容都抽成單一元件。**
- 若未來要讓每個新頁直接原地開啟支持／註冊面板，下一階段可將彈窗本體也提取為共用元件。這次先不改登入表單外觀與展示型功能。
- `data-page` 是識別目前分頁的方式；新增頁面時保持每個代號唯一。

### 上線前注意
- 需使用本機網頁伺服器或網站託管環境測試；目前僅完成靜態、語法驗證，尚未驗證完整真實畫面。
- 若網站有 CDN 快取，新版 `nav.js` / `nav.css` 上線後請清除快取或加上版本查詢參數。
- 新增多個欄位會讓桌面導覽列變長；請檢查 769–1024px 的空間，必要時提前切換漢堡選單，或依資訊架構加入下拉選單。


## 本次追加：實際美術素材（2026-11-19）
已將你提供的 10 個圖片原檔放在 `img/`，包含 NAV 使用的 `nav.png`、`LOGO4.png`，首頁 `bg.png`、介紹頁 `p-bg.png`、`door.png`、`Read bar.png`，以及其餘備用素材。未重繪或變更圖片內容。

**尚需補上的資源**：角色展示圖片（如 `img/Raido1.png`、`img/Ihwaz.png`）、首頁引導人物 `img/Raido lk.png`、對話框 `dialog-box.png`、音樂 `music/` 等未隨本次上傳，這個 ZIP 因此不是所有頁面素材齊全的完整網站。`kemono.gif` 與現有 HTML 引用的 `img/kemono.png` 並非同名，請依實際用途決定是否調整。
請把 ZIP 內容放入網站的 `nav/` 資料夾；不要將 `img/` 放到站點根目錄，除非同時修改相對路徑。入口 `index.html` 未動。
