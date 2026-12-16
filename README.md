# 星遇｜Startrail · Encounter

用 Three.js 打造的 3D 開放世界探索遊戲官網。遊戲尚未實裝，目前是入口、主頁（2.5D 場景與萊多引導）和世界介紹頁。

## 開啟方式

完整解壓縮後，在 `startrail-encounter` 資料夾雙擊 `index.html`，開啟後點 ENTER。網站可以直接用本機檔案模式開啟，不需要架伺服器。

- 主頁背景在支援 WebGL 2 的瀏覽器中顯示 2.5D 場景的景深圖層和飛船。
- 停用 WebGL，或系統開啟「減少動態效果」時，改顯示 2.5D 場景合成的靜態背景。
- ENTER 轉場期間會先準備靜態圖。主頁先顯示靜態圖，2.5D 首幀完成後以相同取景淡入。
- 註冊與登入目前只有前端介面，尚未串接服務。

## 架構

```
index.html          外層 shell：iframe + 全站唯一的音樂播放器
├─ player-shell.js / .css
└─ iframe 載入的內頁
   ├─ entry.html    入口（流星、ENTER、星空穿梭轉場）← script.js / style.css
   ├─ nav/main.html 主頁（2.5D 場景、萊多引導、接待站、港口情報）
   └─ nav/world.html 世界介紹（內嵌 world-map.html 地圖）
```

- **音樂**：只有 `index.html` 擁有 `<audio>`，內頁換頁不會中斷。內頁用 `postMessage` 控制播放器，本機 `file://` 開啟也能運作。
  - 進站時播放器關閉，只播背景音樂；點 NAV「原聲帶」才在 NAV 下方顯示 ♫ 並展開。
  - 播放器是半透明毛玻璃，可按住 ♫ 或標題列拖曳，雙擊 ♫ 回到預設位置。
  - 直接開 `nav/main.html` 或 `nav/world.html` 會自動改由 `index.html` 載入。
- **NAV**：`nav/nav.js` 統一產生，主頁與介紹頁共用，不要在各頁重複維護 Header。
- **2.5D 場景**：頁面實際只載入 `nav/desert-city/homepage.bundle.js`（圖片已內嵌）和 `static-scene.webp`。`nav/desert-city` 裡的其餘檔案是 bundle 的原始碼與素材。
- **世界地圖**：`nav/world-map.html` 的圖片以 base64 內嵌在檔案中，`nav/img` 裡同名的圖是它的原始檔。

## 更新履歷

### 2026-12-17
- 清理專案：移除沒有任何頁面使用的舊圖、重複的音樂檔 `music(original)/`、舊播放器頁 `nav/music.html`，以及共用彈窗裡已停用的原聲帶清單。
- `README.md` 與 `離線複核說明.md` 合併為本檔。
- 原聲帶改為 iframe 外層共用播放器：跨頁不中斷、毛玻璃透明、可拖曳。
  - 新增外層 `index.html`（`player-shell.js`／`.css`），原入口頁改名為 `entry.html`。
  - 修正本機 `file://` 開啟時播放器載入失敗。
  - 移除入口、主頁、介紹頁各自的 `<audio>`；介紹頁 S 鍵改為開關共用播放器。
  - LOGO 在 shell 內回到 `entry.html`，避免重複載入第二個播放器。
  - 修正「支持」彈窗因變數未宣告而無法開啟。

### 2026-12-16
- 整合港口情報動態播報與入口開關。

### 2026-12-14
- 新增全螢幕接待站（引導結束後的歡迎中心），並調整彈窗尺寸與透明度。
- 套用本機複核過的 V4 引導與 NAV 更新。
- 修正萊多首次引導與雜訊顯影效果。

### 2026-12-12
- 整合星遇 WORLD V5.21 角色地圖與共用導覽列。

### 2026-12-11
- 整合 2.5D 離線首頁，並修正載入畫面。2.5D 版以星遇 V4（`cb3dfef`）為基準。
- 瘦身計畫 V1–V4：縮減專案檔案大小。
- 匯入星遇專案初始版本。
