/* 機器人通關率：node bot.js [局數] */
'use strict';
const Core = require('./core.js');
const LEVELS = require('./levels.js');

const known = v => v === Core.FILLED ? 1 : v === Core.LOCKED ? -1 : 0;
const pick = (list, random) => list[Math.floor(random() * list.length)];

function unknownCells(view) {
  const out = [];
  view.cells.forEach((row, r) => row.forEach((v, c) => { if (v === Core.UNKNOWN) out.push([r, c]); }));
  return out;
}

// 預想幾步猜測時用：依單一列、欄的所有排法算機率，回傳分數最高的格子
function bestGuess(grid, view, random) {
  const n = view.size;
  const rows = grid.map((line, r) => Core.analyzeLine(line, view.rowClues[r]));
  const cols = grid.map((_, c) => Core.analyzeLine(grid.map(row => row[c]), view.colClues[c]));
  let best = -1, list = [];
  for (const [r, c] of unknownCells(view)) {
    if (grid[r][c] === -1) continue;
    const a = rows[r][c], b = cols[c][r];
    const score = (a === 0 || b === 0) ? 0 : Math.max(a, b);
    if (score > best) { best = score; list = []; }
    if (score === best) list.push([r, c]);
  }
  return pick(list, random);
}

const boardGrid = view => view.cells.map(row => row.map(known));

// 眼前最好用的粗略估算：這一行還要填幾格 ÷ 還有幾格未知
function simpleGuess(view, random) {
  const g = view.cells;
  const chance = (line, clue) => {
    const open = line.filter(v => v === Core.UNKNOWN).length;
    const need = clue.reduce((a, b) => a + b, 0) - line.filter(v => v === Core.FILLED).length;
    return open ? need / open : 0;
  };
  const rows = g.map((line, r) => chance(line, view.rowClues[r]));
  const cols = g.map((_, c) => chance(g.map(row => row[c]), view.colClues[c]));
  let best = -1, list = [];
  for (const [r, c] of unknownCells(view)) {
    const score = (!rows[r] || !cols[c]) ? 0 : Math.max(rows[r], cols[c]);
    if (score > best) { best = score; list = []; }
    if (score === best) list.push([r, c]);
  }
  return pick(list, random);
}

const BOTS = {
  亂選: () => (view, random) => pick(unknownCells(view), random),
  眼前最好: () => simpleGuess,
  預想幾步: () => {
    let notes = null;
    return (view, random) => {
      const grid = boardGrid(view);
      if (notes) notes.forEach((row, r) => row.forEach((v, c) => { if (v) grid[r][c] = v; }));
      notes = grid;
      const ready = () => unknownCells(view).filter(([r, c]) => grid[r][c] === 1);
      for (let step = 0; step < 3 && !ready().length; step++)
        Core.propagateOnce(grid, view.rowClues, view.colClues);
      const sure = ready();
      return sure.length ? sure[0] : bestGuess(grid, view, random);
    };
  },
};

function play(level, makeBot, random) {
  const game = Core.createGame(level);
  const bot = makeBot();
  while (game.status === 'playing') {
    const [r, c] = bot(game.view(), random);
    if (game.fill(r, c) === 'ignored') throw new Error('bot chose a used cell');
  }
  return game;
}

function measure(level, levelIndex, name, runs = 200) {
  let wins = 0, lives = 0;
  for (let i = 0; i < runs; i++) {
    const g = play(level, BOTS[name], Core.rng(levelIndex * 100000 + i + 1));
    if (g.status === 'won') { wins++; lives += g.lives; }
  }
  return { rate: wins / runs, avgLives: lives / runs };
}

if (require.main === module) {
  const runs = Number(process.argv[2]) || 200;
  console.log(`每關每種 ${runs} 局：通關率（平均剩餘命數，失敗算 0）`);
  console.log(['關', '大小', ...Object.keys(BOTS), '解題器'].join('\t'));
  LEVELS.forEach((level, i) => {
    const g = Core.createGame(level);
    const s = Core.solve(g.rowClues, g.colClues);
    const cells = Object.keys(BOTS).map(name => {
      const m = measure(level, i, name, runs);
      return `${(m.rate * 100).toFixed(1)}% (${m.avgLives.toFixed(2)})`;
    });
    console.log([i + 1, `${g.size}×${g.size}`, ...cells,
      s.solutions === 1 && s.lineSolvable ? '唯一解' : '不合格'].join('\t'));
  });
}

module.exports = { BOTS, play, measure };
