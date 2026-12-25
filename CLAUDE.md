# 像素解謎

規則見 `RULES.md`。邏輯在 `core.js`（不可使用 DOM），畫面在 `ui.js`。介面文字一律用繁體中文。

## 每次修改後必須全部通過

    node test.js
    node e2e.js

`e2e.js` 需要 Playwright。改過關卡後另外執行 `node bot.js`，檢查通關率。
