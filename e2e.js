/* 手機模擬測試：node e2e.js（需要 playwright） */
'use strict';
const assert = require('node:assert');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium, devices } = require('playwright');
const LEVELS = require('./levels.js');

const url = pathToFileURL(path.join(__dirname, 'index.html')).href;
const cellsOf = (i, ch) => LEVELS[i].art.flatMap((row, r) => [...row].flatMap((v, c) => v === ch ? [[r, c]] : []));
const text = (page, sel) => page.locator(sel).innerText();

async function tapCell(page, [r, c]) {
  const p = await page.evaluate(([r, c]) => window.cellCenter(r, c), [r, c]);
  await page.touchscreen.tap(p.x, p.y);
}
// 已自動打叉或填好的格子，點了不會有作用
async function solve(page, i) {
  for (const at of cellsOf(i, '#')) await tapCell(page, at);
}

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ ...devices['iPhone 13'], defaultBrowserType: undefined });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => {
    navigator.share = async data => { window.shared = data; };
  });
  // 不連到 Google，用假的廣告介面模擬「看完廣告」
  await page.route('**/pagead/**', route => route.abort());
  await page.addInitScript(() => {
    window.adsbygoogle = { push: o => {
      if (o.type === 'reward') o.beforeReward(() => { o.adViewed(); o.adBreakDone(); });
    } };
  });
  await page.goto(url);
  let count = 0;
  const step = async (name, fn) => { await fn(); count++; console.log('通過', name); };

  await step('開局', async () => {
    assert.strictEqual(await page.locator('#levels button').count(), 10);
    assert.strictEqual(await page.locator('#levels button:enabled').count(), 1);
    await page.tap('[data-level="0"]');
    assert.strictEqual(await text(page, '#lives'), '♥♥♥');
  });
  await step('道具（護盾）', async () => {
    await page.tap('#shield');
    await tapCell(page, cellsOf(0, '.')[0]);
    assert.strictEqual(await text(page, '#lives'), '♥♥♥');
    assert.ok(await page.locator('#shield').isDisabled());
  });
  await step('離開後接續盤面', async () => {
    await page.reload();
    await page.tap('[data-level="0"]');
    assert.ok(await page.locator('#shield').isDisabled());
  });
  await step('失敗與重玩', async () => {
    await page.tap('#back');
    await page.tap('[data-level="0"]');
    // 第 1 格已被護盾鎖定，所以點 4 格
    for (const at of cellsOf(0, '.').slice(0, 4)) await tapCell(page, at);
    assert.match(await text(page, '#resultText'), /失敗/);
    await page.tap('#retry');
    assert.strictEqual(await text(page, '#lives'), '♥♥♥');
  });
  await step('提示', async () => {
    await page.tap('#hint');
    assert.strictEqual(await text(page, '#hint'), '看廣告換提示');
    await page.tap('#hint');
    assert.strictEqual(await text(page, '#hint'), '提示（1）');
  });
  await step('過關', async () => {
    await solve(page, 0);
    assert.match(await text(page, '#resultText'), /過關/);
  });
  await step('分享', async () => {
    await page.tap('#share');
    const shared = await page.evaluate(() => window.shared);
    assert.match(shared.text, /第 1 關/);
    assert.ok(!shared.text.includes(LEVELS[0].name), '分享不透露圖案');
  });
  await step('拖曳填色', async () => {
    await page.tap('#next');
    const a = await page.evaluate(() => window.cellCenter(2, 0));
    const b = await page.evaluate(() => window.cellCenter(2, 4));
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 2 });
    await page.mouse.up();
    assert.strictEqual(await text(page, '#lives'), '♥♥♥');
    await solve(page, 1);
    assert.match(await text(page, '#resultText'), /過關/);
  });
  await step('全部關卡、進度保存、版面寬度', async () => {
    for (let i = 2; i < 10; i++) {
      await page.tap('#next');
      const fits = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
      assert.ok(fits, `第 ${i + 1} 關超出畫面`);
      await solve(page, i);
      assert.match(await text(page, '#resultText'), /過關/, `第 ${i + 1} 關`);
    }
    await page.reload();
    assert.strictEqual(await page.locator('#levels button:enabled').count(), 10);
  });
  assert.deepStrictEqual(errors, []);
  console.log(`全部通過（${count} 項）`);
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
