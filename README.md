# ChatChat — Supabase 雙視窗多人聊天室 & 直白英文教練

一個專為 **2 人以上桌面／網頁即時交流與英文練習** 設計的開源聊天室應用。採用 **Supabase 全託管後端**（Realtime + Postgres + Storage + Edge Function），前端可直接部署在 **GitHub Pages**，**不需另外架設 Node.js 主機**，且 AI API Key 安全保存在 Supabase 後端共用。

---

## ✨ 主要功能

- **左右雙視窗對照（桌面寬螢幕最佳化）**：
  - **左視窗（💬 原聊天對話）**：維持乾淨的文字氣泡、圖片縮圖預覽（Lightbox 放大＋原圖下載）與檔案下載，支援拖曳與 `Ctrl+V` 貼上剪貼簿圖片。
  - **右視窗（✨ 逐句直白英文視窗）**：透過 Supabase Edge Function 共用後端 AI Key，自動將**中文翻譯成最直白簡單的英文**，並將**英文校正並優化成直白口語說法**，附上繁中解析與一鍵複製按鈕。
  - **雙向點擊定位**：點擊任一側的訊息或卡片，另一側會自動平滑捲動並高亮對應句子；手機窄螢幕自動切換為分頁顯示。
- **2 人以上即時同步（Supabase Realtime）**：
  - 即時新訊息與 AI 英文卡片同步（Postgres Changes）。
  - 即時線上成員列表（Presence）與輸入中提示（Broadcast）。
  - 支援多聊天室切換與自訂新增聊天室。
- **@提及、回覆與貼圖**：
  - 輸入 `@` 從選單挑選成員；被提及或被回覆時會標示訊息並跳出提示（限目前所在聊天室）。
  - 訊息旁的「↩ 回覆」可引用原文，點擊引用會跳回原訊息。
  - 點 🐕 開啟貼圖面板（柴柴、嘴砲兔、社畜貓三組），選擇貼圖即直接送出；圖檔在 `public/stickers/`，由 `scripts/build-stickers.js` 產生。
- **送出前預覽檢查**：輸入框點擊「✨ 檢查 / 翻譯」，送出前即可先看直白英文版並一鍵套用。

---

## 🛠️ Supabase 後端設定步驟（只需設定一次）

### 1. 建立資料表、Realtime 與檔案儲存空間
1. 登入 [Supabase](https://supabase.com/) 並建立一個新專案。
2. 進入專案左側 **SQL Editor** → **New query**。
3. 複製本專案 [`supabase/schema.sql`](supabase/schema.sql) 的全部內容貼上並點擊 **Run**。
   - 這會自動建立 `rooms`、`messages` 資料表、預設聊天室、Realtime 訂閱權限、RLS 安全規則，以及 20MB 上限的 `chat-uploads` Storage Bucket。

### 2. 部署 Edge Function 與設定共用 AI API Key
共有兩種方式可將共用 AI 金鑰安全存放在 Supabase 後端（不會暴露給瀏覽器或 GitHub）：

#### 方式 A：使用 Supabase CLI（推薦）
```bash
# 1. 登入與連結你的 Supabase 專案（可在 Project Settings -> General 找到 Reference ID）
npx supabase login
npx supabase link --project-ref <你的_PROJECT_REF>

# 2. 設定後端共用的 AI API Key（擇一設定 Gemini 或 OpenAI）
# 若使用 Google Gemini（推薦）：
npx supabase secrets set AI_PROVIDER=gemini GEMINI_API_KEY=你的_GEMINI_API_KEY

# 若使用 OpenAI 或相容 API：
# npx supabase secrets set AI_PROVIDER=openai OPENAI_API_KEY=你的_KEY OPENAI_BASE_URL=https://api.openai.com/v1 AI_MODEL=gpt-4o-mini

# 3. 部署 english-coach Edge Function
npx supabase functions deploy english-coach --no-verify-jwt
```
> **說明**：加上 `--no-verify-jwt` 可同時相容新版 `sb_publishable_...` 與傳統 JWT `anon` 金鑰呼叫。

#### 方式 B：使用 Supabase Dashboard 網頁操作
1. 進入 **Edge Functions** → 建立名為 `english-coach` 的 Function，貼上 [`supabase/functions/english-coach/index.ts`](supabase/functions/english-coach/index.ts) 的程式碼並部署（若專案使用新版 publishable key，請關閉 Enforce JWT Verification）。
2. 進入 **Edge Functions** → **Secrets**（或 Project Settings → Edge Functions Secrets），新增：
   - `AI_PROVIDER`：`gemini`（或 `openai`）
   - `GEMINI_API_KEY`：你的 Gemini 金鑰（或設定 `OPENAI_API_KEY`）

---

## 🌐 啟用 GitHub Pages 並邀請朋友聊天

本專案已內建 [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml)：

1. 到你的 GitHub 倉庫（`https://github.com/FredChang/ChatChat`）→ **Settings** → **Pages**。
2. 在 **Build and deployment** → **Source** 選擇 **GitHub Actions**。
3. 稍候約 1 分鐘，即可在該頁面看到你的公開網址（例如 `https://fredchang.github.io/ChatChat/`）。
4. 打開網址後：
   - 點擊「⚙️ 連線設定」，填入 Supabase **Project Settings → API** 中的 **Project URL** 與 **anon public key**（可放心公開於前端搭配 RLS 使用）。
   - 或直接將這兩個公開連線值填入 [`public/config.js`](public/config.js) 後 push 到 GitHub，所有人打開網址就會自動連線。
5. 設定好後，點右上角 **「🔗 邀請好友」** 即可複製一鍵連線網址給朋友！

### 💡 當作桌面應用使用（免額外打包）
在 Windows Edge 或 Chrome 打開聊天室網址後，點瀏覽器右上角選單 → **「應用程式」→「將此網站安裝為應用程式」**，即可釘選在工作列與桌面，以獨立雙視窗視窗運作。

---

## 🧪 本機預覽與測試

```bash
# 本機靜態預覽（http://localhost:3000）
npm start

# 執行單元與設定檔完整性測試
npm test
```

---

## 📁 專案結構

```text
├── .github/workflows/
│   └── deploy-pages.yml               # 自動部署 public/ 至 GitHub Pages
├── public/
│   ├── index.html                     # 雙視窗聊天室前端頁面
│   ├── styles.css                     # 雙視窗 RWD 樣式
│   ├── config.js                      # 可選填的公開 Supabase URL / Anon Key
│   ├── coachUtils.js                  # 中英文偵測、檔名與圖片安全過濾共用模組
│   └── app.js                         # Supabase Realtime、Storage 與雙視窗同步邏輯
├── supabase/
│   ├── schema.sql                     # Postgres 資料表、Realtime、RLS 與 Storage 設定
│   └── functions/english-coach/
│       └── index.ts                   # 保護共用 AI API Key 的 Edge Function
├── scripts/
│   └── dev-server.js                  # 零相依本機靜態預覽伺服器
└── tests/
    ├── coachUtils.test.js             # 工具函式與安全過濾測試
    └── supabaseArtifacts.test.js      # GitHub Pages 相對路徑與 Supabase 設定檢查
```
