# menu-architecture-compare

跨品牌飲料菜單架構分析與比對靜態網頁。資料來自 `data/brands.json`（須 **14** 個品牌，`brandCount` 與 `brands.length` 皆為 14）。

## 檔案

| 檔案 | 說明 |
|------|------|
| `index.html` | 頁面結構（繁中 UI） |
| `styles.css` | 淺色編輯風格、響應式版面 |
| `app.js` | 載入驗證、KPI、圖表、篩選排序、並排比較、品牌詳情抽屜 |
| `data/brands.json` | 品牌原始資料（由資料產出任務寫入，本頁不修改內容） |

## 本機預覽

需透過 HTTP 提供靜態檔（`fetch` 無法讀取 `file://`）：

```bash
cd /workspace
python3 -m http.server 8080
```

瀏覽器開啟 `http://localhost:8080/`。

## 功能摘要

- **KPI**：品牌數、品項總數、尺寸系統分布、價格帶分布、待確認標記數
- **SVG 圖表**：品項數長條、價格區間啞鈴圖、尺寸／客製化摘要
- **總表**：搜尋、價格帶／尺寸篩選、僅待確認、欄位排序
- **並排比較**：勾選 2～4 品牌
- **詳情抽屜**：已知欄位區塊 + 品項列表（若有）+ 原始 JSON
- 欄位含「待確認」時以標籤顯示，不捏造數值

## GitHub Pages

Repo 根目錄含 `.nojekyll`。將分支部署至 Pages 後，根路徑即可載入 `data/brands.json`。

## 手動驗收（UAT）

1. 確認 `data/brands.json` 存在且 `python3 -m json.tool data/brands.json` 通過。
2. 開啟首頁：頂部應顯示註記與產生時間，**不**出現紅色錯誤列。
3. KPI 區「品牌數」為 **14**。
4. 在搜尋框輸入某品牌名稱，表格只顯示符合列。
5. 勾選 2 個品牌：「並排比較」出現兩欄卡片；勾選第 5 個時無法再勾（最多 4）。
6. 點某列「檢視」：右側抽屜開啟，含 JSON；按 × 或 Esc 關閉。
7. 點表頭「品項數」：排序方向改變。
8. 勾選「僅顯示含待確認」：只留有待確認標記的品牌。

## PR 摘要（給開發交接）

**What changed**：新增靜態比對站 `index.html`、`styles.css`、`app.js`，更新 `README.md`。

**Why**：讓 PM／營運能以單一頁面比較 14 家飲料品牌菜單架構，並標示待確認欄位。

**How to test**：寫入完整 `data/brands.json` 後依上方 UAT 步驟操作。