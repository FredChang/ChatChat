# ChatChat — 雙視窗多人即時聊天室 & 直白英文教練

一個專為 **2 人以上即時交流與英文練習** 設計的開源聊天室應用。採用**左右雙視窗對照設計**：

- **左視窗（原聊天對話）**：維持乾淨的即時對話流，支援文字、圖片預覽（可拖曳與 `Ctrl+V` 貼圖）與各類檔案安全下載。
- **右視窗（逐句直白英文視窗）**：透過 API Key 即時分析左邊每一句對話：
  - **中文內容** → 自動翻譯成**最直白、口語、簡單的英文（Plain & Simple）**。
  - **英文／中英夾雜內容** → 自動提供**文法校正（Corrected）**並優化成**更直白簡單的英文說法**，附上繁體中文解析與重點句型。

---

## ✨ 主要功能

- **左右雙視窗 & 雙向點擊定位**：
  - 左欄專注溝通與傳檔（純傳圖/傳檔不佔右欄版面）；右欄逐句對照呈現直白英文與複製按鈕。
  - 點擊任一側的訊息或英文卡片，另一側會自動平滑捲動並高亮對應句子。
  - 手機窄螢幕自動切換成「💬 原聊天室」／「✨ 直白英文視窗」分頁。
- **多人即時聊天（WebSocket / Socket.IO）**：支援 2 人以上同時在線、顯示線上成員清單、輸入中提示（Typing Indicator），並支援自訂與切換多個聊天室。
- **文字、圖片與檔案傳輸**：
  - 支援點擊上傳、拖曳檔案至視窗、以及 `Ctrl+V` 直接貼上剪貼簿截圖。
  - 圖片支援聊天室內即時縮圖預覽與點擊放大（Lightbox）及原圖下載。
  - 一般檔案（含 `.svg` 等）透過安全的下載標頭（`Content-Disposition: attachment` 與 `X-Content-Type-Options: nosniff`）提供下載。
- **彈性 API Key 設定 & 送出前預覽**：
  - 支援 **Google Gemini API**（推薦）與 **OpenAI / 相容 API**（OpenAI、Groq、OpenRouter 等），可由使用者在網頁右上角自行輸入（僅存於瀏覽器 `localStorage`），也可由架設者在伺服器 `.env` 統一設定。
  - 輸入欄提供「✨ 檢查 / 翻譯」按鈕，可在送出前先將中文草稿翻成直白英文，或先校正英文草稿後一鍵套用。

---

## 🚀 快速開始（本機執行）

需求環境：**Node.js >= 18**

```bash
# 1. 安裝相依套件
npm install

# 2. （選填）複製環境變數範本並填入預設 API Key
cp .env.example .env

# 3. 啟動伺服器
npm start
```

啟動後在瀏覽器開啟 `http://localhost:3000`（若要讓同區域網路的另一位朋友連線，可用您的區網 IP，例如 `http://192.168.x.x:3000`）。

### 執行自動化測試

```bash
npm test
```

---

## 🔑 API Key 設定方式

本專案提供兩種設定方式，擇一或並用皆可：

1. **使用者端設定（推薦多人各自使用自己的額度）**：
   進入聊天室後點擊右上角 **「🔑 API Key」**，選擇 `Google Gemini` 或 `OpenAI / 相容 API` 並貼上 Key。該 Key 僅儲存在您自己的瀏覽器 `localStorage` 中，不會寫入資料庫或 GitHub。
2. **伺服器端設定（`.env`）**：
   在專案根目錄建立 `.env`（參考 `.env.example`）：
   ```env
   PORT=3000
   AI_PROVIDER=gemini
   GEMINI_API_KEY=你的_GEMINI_API_KEY
   ```
   `.gitignore` 已預設忽略 `.env`、`uploads/`（保留 `.gitkeep`）與 `data/`（保留 `.gitkeep`），確保您上傳到 GitHub 時不會外洩任何金鑰或聊天記錄。

---

## ☁️ 上傳到 GitHub 與雲端部署

### 1. 上傳至 GitHub

```bash
git init
git add .
git commit -m "feat: dual-pane ChatChat multi-user chatroom with AI English coach"
git branch -M main
git remote add origin https://github.com/<你的帳號>/<你的倉庫名稱>.git
git push -u origin main
```

### 2. 讓遠端朋友一起聊天（免費/簡易部署建議）

因為聊天室需要長期運行的 WebSocket 與檔案上傳後端，GitHub Pages 僅支援靜態網頁，建議將此 GitHub 倉庫直接連接至支援 Node.js 的雲端平台（皆支援從 GitHub 自動部署）：

- **Render / Railway / Zeabur / Fly.io**：
  - Build Command：`npm install`
  - Start Command：`npm start`
  - 若需伺服器端預設 AI Key，於平台的 Environment Variables 加入 `GEMINI_API_KEY`（或 `OPENAI_API_KEY`）即可。

---

## 📁 專案結構

```text
├── public/
│   ├── index.html      # 雙視窗聊天室前端介面
│   ├── styles.css      # 雙視窗 RWD 響應式樣式
│   └── app.js          # Socket.IO 連線、傳檔、雙視窗同步定位與排隊 AI 校正
├── src/
│   ├── server.js       # Express + Socket.IO + Multer 檔案上傳伺服器
│   ├── aiCoach.js      # 中英文偵測與 Gemini / OpenAI 直白翻譯校正串接
│   ├── storage.js      # 聊天室與訊息歷史儲存
│   └── config.js       # 環境變數設定讀取
├── tests/
│   ├── aiCoach.test.js # AI 翻譯/校正模組單元測試
│   └── server.test.js  # 多人 WebSocket、雙向分析、傳檔安全與端點整合測試
├── .env.example        # 環境變數範本
├── .gitignore          # 排除 node_modules、.env、執行期上傳檔與資料
└── package.json
```
