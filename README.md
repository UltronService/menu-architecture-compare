# 跨品牌飲料菜單架構分析與比對

純靜態網頁，可自 `main` 分支根目錄直接發布至 GitHub Pages（已含 `.nojekyll`），無需建置步驟。

## 檔案結構

| 路徑 | 說明 |
|------|------|
| `data/brands.json` | 14 品牌完整菜單架構資料（跨品牌比對用） |
| `data/universal-template-spec.json` | 通用飲料菜單管理模板規格（8 模組、邊界案例、待確認清單） |
| `data/visual-architecture.json` | 14 品牌菜單視覺架構（5 種版型原型 A～E、配色／版面／圖像／糖冰視覺） |
| `data/data-structure-compare.json` | 14 品牌菜單內容資料結構（4 種類型 A～D、六維度矩陣、品牌卡片） |
| `index.html` | 頁面骨架（四頁籤：架構比對／模板規格／視覺架構／資料結構） |
| `styles.css` | 樣式 |
| `app.js` | 讀取 brands、指標、圖表、表格篩選、並排對照、品牌詳情、頁籤切換 |
| `template.js` | 讀取 universal-template-spec、模組展開、篩選與邊界案例區 |
| `visual.js` | 讀取 visual-architecture、版型卡片篩選、品牌視覺卡片、設計模式摘要 |
| `datastructure.js` | 讀取 data-structure-compare、類型卡片篩選、六維度矩陣、品牌結構卡片 |

## `data/brands.json` 資料結構

- **頂層**：`generatedAt`、`brandCount`、`sourceImageCount`、`note`、`brands`（陣列，固定 14 筆）。
- **每品牌**：`brandName`、`brandNameConfirmed`、`categories[]`（`name` / `itemCount` / `notes`）、`totalItems`、`sizes`、`priceRange`、`sugarOptions`、`iceAndTempOptions`、`toppingsAndCustomizations`、`combosAndPromos`、`iconsAndAnnotations`、`architecturalHighlights`、`pending`。
- 圖面未印出或無法辨識的欄位保留原文並標「待確認」；前端以標籤顯示，**請勿在 JSON 中自行補造品項或價格**。

## `data/universal-template-spec.json` 維護方式

- **用途**：驅動頂部頁籤「通用菜單模板規格」——8 大模組欄位說明、規則優先順序、8 則邊界案例、全站待確認清單。
- **來源**：僅依 14 品牌架構分析結果撰寫；**勿編造**品項、價格或品牌名（圖面未印名稱者維持「待確認」）。
- **更新步驟**：修改 JSON 後以 `python3 -c "import json; json.load(open('data/universal-template-spec.json'))"` 驗證語法；本機靜態伺服器開啟頁面，切換至模板規格頁籤確認模組數與篩選是否正常。
- **與 brands.json 關係**：兩檔獨立；比對頁仍只讀 `brands.json`，互不覆寫。

## `data/visual-architecture.json` 維護方式

- **用途**：驅動頂部頁籤「菜單視覺架構比對」——5 種視覺版型原型（A～E）、14 品牌視覺欄位、跨品牌分類標題／價格對齊／糖冰呈現分布摘要。
- **來源**：僅依負責人提供的原始菜單圖片分析；**勿編造**品牌細節（圖面未印名稱者維持「待確認」）。
- **頂層欄位**：`generatedAt`、`topic`、`sourceImageCount`、`brandCount`（14）、`note`、`analysisDimensions`、`archetypes[]`、`brands[]`。
- **每品牌**：`archetypeId`、`layout`、`colorAndStyle`、`imagery`、`categoryAndPrice`、`optionsAndIcons`、`distinctiveFeatures` 等，與架構比對的 `brands.json` 分開維護。
- **更新步驟**：修改 JSON 後驗證語法；本機靜態伺服器切換至視覺架構頁籤，確認 5 張版型卡、篩選與搜尋、14 張品牌卡與模式摘要表正常。
- **與其他資料關係**：不修改 `brands.json` 或 `universal-template-spec.json`；三檔各自對應一個頁籤。

## `data/data-structure-compare.json` 維護方式

- **用途**：驅動頂部頁籤「菜單內容資料結構比對」——4 種後台資料結構類型（A～D）、6 維度比較矩陣、14 品牌資料結構卡片與待確認清單。
- **來源**：僅依 `brands-analysis.json` 整理內容；**勿編造**品項、價格或品牌名（圖面未印名稱者維持「待確認」）。
- **頂層欄位**：`generatedAt`、`topic`、`source`、`brandCount`（14）、`analysisDimensions`、`structureTypes`、`comparisonMatrix`、`brands[]`、`mergedRowFinding`、`pending`。
- **更新步驟**：修改 JSON 後驗證語法；本機靜態伺服器切換至資料結構頁籤，確認 4 張類型卡、篩選／搜尋與矩陣列數正常。
- **與其他資料關係**：不修改 `brands.json`、`universal-template-spec.json` 或 `visual-architecture.json`；四檔各自對應一個頁籤。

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

**跨品牌架構比對**

1. 首頁總覽顯示品牌數 14、品項總數與待確認數。
2. 比較表搜尋「買五」可篩到相關促銷品牌。
3. 勾選 2～4 個品牌，並排區塊出現對照卡片。
4. 點任一品牌列，右側抽屜顯示分類橫條與待確認清單。

**通用菜單模板規格**

1. 頂部切換至「通用菜單模板規格」，可見規則優先順序三層卡片與 8 個模組。
2. 勾選「只看必填」後，欄位列表只剩必填標籤。
3. 搜尋「奶蓋」可找到相關欄位或邊界案例。
4. 待確認區塊以琥珀色標籤列出尚未確認項目。

**菜單視覺架構比對**

1. 切換至「菜單視覺架構比對」，可見 5 張版型 A～E 卡片與 14 品牌視覺卡。
2. 點選版型 D 卡片，品牌列表只剩 D 類；再點一次卡片可取消篩選。
3. 方向選「直式」、圖片選「插畫」，列表應縮小且無 Console 錯誤。
4. 搜尋「漸層」可找到糖冰色條相關品牌；底部三張表摘要分類標題、價格對齊與糖冰手法分布。

**菜單內容資料結構比對**

1. 切換至「菜單內容資料結構比對」，可見 4 張類型 A～D 卡片與下方矩陣。
2. 點選類型 B 卡片，矩陣與品牌卡應只剩 B 類品牌；再點一次可取消。
3. 計價維度選「L／瓶」、搜尋「回購」應可縮小列表且無 Console 錯誤。
4. 品牌卡六維度與「最關鍵差異」與 JSON 內容一致；底部待確認清單有琥珀標籤。