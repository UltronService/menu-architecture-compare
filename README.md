# 跨品牌飲料菜單架構分析與比對

純靜態網頁，可自 `main` 分支根目錄直接發布至 GitHub Pages（已含 `.nojekyll`），無需建置步驟。

## 檔案結構

| 路徑 | 說明 |
|------|------|
| `data/brands.json` | 14 品牌完整菜單架構資料（唯一資料來源） |
| `index.html` | 頁面骨架 |
| `styles.css` | 樣式 |
| `app.js` | 讀取 JSON、指標、圖表、表格篩選、並排對照、品牌詳情 |

## `data/brands.json` 資料結構

- **頂層**：`generatedAt`、`brandCount`、`sourceImageCount`、`note`、`brands`（陣列，固定 14 筆）。
- **每品牌**：`brandName`、`brandNameConfirmed`、`categories[]`（`name` / `itemCount` / `notes`）、`totalItems`、`sizes`、`priceRange`、`sugarOptions`、`iceAndTempOptions`、`toppingsAndCustomizations`、`combosAndPromos`、`iconsAndAnnotations`、`architecturalHighlights`、`pending`。
- 圖面未印出或無法辨識的欄位保留原文並標「待確認」；前端以標籤顯示，**請勿在 JSON 中自行補造品項或價格**。

## 新增品牌（增量更新）

1. 在 `brands` 陣列**末尾**新增一筆物件（欄位與現有品牌相同）。
2. 將 `brandCount` 改為新總數。
3. 必要時更新 `generatedAt`、`sourceImageCount`、`note`。
4. 本機用靜態伺服器開啟頁面，確認指標列、比較表與圖表數量正確。

## 本機預覽

```bash
python3 -m http.server 8080
```

瀏覽器開啟 `http://127.0.0.1:8080/`。

## UAT 檢查（非工程）

1. 首頁總覽顯示品牌數 14、品項總數與待確認數。
2. 比較表搜尋「買五」可篩到相關促銷品牌。
3. 勾選 2～4 個品牌，並排區塊出現對照卡片。
4. 點任一品牌列，右側抽屜顯示分類橫條與待確認清單。