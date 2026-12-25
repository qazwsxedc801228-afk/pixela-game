/* 邏輯測試：node test.js */
'use strict';
const assert = require('node:assert');
const test = require('node:test');
const Core = require('./core.js');
const LEVELS = require('./levels.js');
const { measure } = require('./bot.js');

const cellsOf = (level, ch) => level.art.flatMap((row, r) => [...row].flatMap((v, c) => v === ch ? [[r, c]] : []));
const blanks = g => cellsOf(LEVELS[0], '.').filter(([r, c]) => g.cell(r, c) === Core.UNKNOWN);

test('10 關都有唯一解且可逐行推理', () => {
  assert.strictEqual(LEVELS.length, 10);
  LEVELS.forEach((level, i) => {
    assert.ok(level.art.every(row => row.length === level.art.length), `第 ${i + 1} 關尺寸`);
    const g = Core.createGame(level);
    assert.deepStrictEqual(Core.solve(g.rowClues, g.colClues), { lineSolvable: true, solutions: 1 }, `第 ${i + 1} 關`);
  });
});

test('填對全部格子就過關', () => {
  for (const level of LEVELS) {
    const g = Core.createGame(level);
    cellsOf(level, '#').forEach(([r, c]) => g.fill(r, c));
    assert.strictEqual(g.status, 'won');
    assert.strictEqual(g.stars, 3);
  }
});

test('錯 3 次失敗，護盾擋下 1 次', () => {
  const g = Core.createGame(LEVELS[0]);
  assert.ok(g.useShield());
  assert.strictEqual(g.fill(...blanks(g)[0]), 'shielded');
  assert.strictEqual(g.lives, 3);
  while (g.status === 'playing') g.fill(...blanks(g)[0]);
  assert.strictEqual(g.status, 'lost');
  assert.strictEqual(g.lives, 0);
});

test('提示只能用 1 次，打叉可取消', () => {
  const g = Core.createGame(LEVELS[0]);
  const [r, c] = g.useHint(() => 0);
  assert.strictEqual(g.cell(r, c), Core.FILLED);
  assert.strictEqual(g.useHint(), null);
  const at = blanks(g)[0];
  g.cross(...at);
  assert.strictEqual(g.view().cells[at[0]][at[1]], Core.UNKNOWN);
  g.cross(...at);
  assert.strictEqual(g.cell(...at), Core.UNKNOWN);
});

test('盤面可儲存與接續', () => {
  const a = Core.createGame(LEVELS[0]);
  a.fill(...blanks(a)[0]);
  const b = Core.createGame(LEVELS[0], a.snapshot());
  assert.deepStrictEqual(b.snapshot(), a.snapshot());
  assert.strictEqual(Core.createGame(LEVELS[0], { lives: 2, cells: [] }).lives, 3);
});

test('難度曲線（眼前最好）', () => {
  LEVELS.forEach((level, i) => {
    const [lo, hi] = i < 3 ? [0.9, 1] : i < 7 ? [0.6, 0.9] : [0.3, 0.7];
    const { rate } = measure(level, i, '眼前最好');
    assert.ok(rate >= lo && rate <= hi, `第 ${i + 1} 關 ${rate}`);
  });
});
