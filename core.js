/* 遊戲邏輯與解題器：不使用 DOM / Canvas，瀏覽器與 Node 共用 */
(function (root) {
  'use strict';
  // 格子狀態：0 未知、1 已填色、2 玩家打叉（筆記）、3 鎖定打叉（系統確認是空格）
  const UNKNOWN = 0, FILLED = 1, NOTE = 2, LOCKED = 3;
  const LIVES = 3;

  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function lineClue(bits) {
    const out = [];
    let run = 0;
    for (const b of bits) {
      if (b) run++;
      else if (run) { out.push(run); run = 0; }
    }
    if (run) out.push(run);
    return out.length ? out : [0];
  }

  // 列出某長度、某提示的所有排法（位元遮罩）
  const cache = new Map();
  function patterns(n, clue) {
    const key = n + ':' + clue.join(',');
    let list = cache.get(key);
    if (list) return list;
    list = [];
    for (let m = 0; m < (1 << n); m++) {
      const bits = [];
      for (let i = 0; i < n; i++) bits.push((m >> i) & 1);
      if (lineClue(bits).join(',') === clue.join(',')) list.push(m);
    }
    cache.set(key, list);
    return list;
  }

  // line 內：1 = 填色、-1 = 空、0 = 未知。回傳每格填色機率，矛盾時回傳 null
  function analyzeLine(line, clue) {
    const n = line.length;
    let must = 0, ban = 0;
    for (let i = 0; i < n; i++) {
      if (line[i] === 1) must |= 1 << i;
      if (line[i] === -1) ban |= 1 << i;
    }
    const count = new Array(n).fill(0);
    let total = 0;
    for (const m of patterns(n, clue)) {
      if ((m & must) !== must || (m & ban)) continue;
      total++;
      for (let i = 0; i < n; i++) if (m & (1 << i)) count[i]++;
    }
    return total ? count.map(c => c / total) : null;
  }

  const lineCells = (n, k) => Array.from({ length: n }, (_, i) =>
    k < n ? [k, i] : [i, k - n]); // k < n 為列，其餘為欄

  // 掃過所有列、欄一次，把確定的格子寫進 grid。回傳是否有新結果
  function propagateOnce(grid, rowClues, colClues) {
    const n = grid.length;
    let changed = false;
    for (let k = 0; k < 2 * n; k++) {
      const cells = lineCells(n, k);
      const clue = k < n ? rowClues[k] : colClues[k - n];
      const p = analyzeLine(cells.map(([r, c]) => grid[r][c]), clue);
      if (!p) return null;
      cells.forEach(([r, c], i) => {
        if (grid[r][c] === 0 && (p[i] === 0 || p[i] === 1)) {
          grid[r][c] = p[i] ? 1 : -1;
          changed = true;
        }
      });
    }
    return changed;
  }

  const emptyGrid = n => Array.from({ length: n }, () => new Array(n).fill(0));

  // lineSolvable：只靠逐行推理能否解完；solutions：解的數量（最多數到 2）
  function solve(rowClues, colClues) {
    const n = rowClues.length;
    function settle(g) {
      let c;
      while ((c = propagateOnce(g, rowClues, colClues)) === true);
      return c !== null;
    }
    const first = emptyGrid(n);
    const ok = settle(first);
    const lineSolvable = ok && first.every(row => row.every(v => v !== 0));
    function count(g) {
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
        if (g[r][c] !== 0) continue;
        let total = 0;
        for (const v of [1, -1]) {
          const h = g.map(row => row.slice());
          h[r][c] = v;
          if (settle(h)) total += count(h);
          if (total >= 2) return total;
        }
        return total;
      }
      return 1;
    }
    return { lineSolvable, solutions: ok ? count(first) : 0 };
  }

  function createGame(level, saved) {
    const n = level.art.length;
    const solution = level.art.map(row => [...row].map(ch => ch === '#' ? 1 : 0));
    const rowClues = solution.map(lineClue);
    const colClues = solution.map((_, c) => lineClue(solution.map(row => row[c])));
    const cells = emptyGrid(n);
    let lives = LIVES, hints = 1, shields = 1, shieldOn = false, status = 'playing';

    function autoCross() {
      for (let k = 0; k < 2 * n; k++) {
        const line = lineCells(n, k);
        if (line.every(([r, c]) => !solution[r][c] || cells[r][c] === FILLED))
          line.forEach(([r, c]) => { if (cells[r][c] !== FILLED) cells[r][c] = LOCKED; });
      }
    }
    function checkWin() {
      if (solution.every((row, r) => row.every((v, c) => !v || cells[r][c] === FILLED)))
        status = 'won';
    }
    function reveal(r, c) {
      cells[r][c] = FILLED;
      autoCross();
      checkWin();
    }
    // 接續上次的盤面；資料不符（例如關卡改過）就重新開始
    const valid = saved && saved.lives > 0 && saved.lives <= LIVES &&
      Array.isArray(saved.cells) && saved.cells.length === n &&
      saved.cells.every((row, r) => Array.isArray(row) && row.length === n &&
        row.every((v, c) => [UNKNOWN, FILLED, NOTE, LOCKED].includes(v) &&
          (v !== FILLED || solution[r][c]) && (v !== LOCKED || !solution[r][c])));
    if (valid) {
      saved.cells.forEach((row, r) => row.forEach((v, c) => { cells[r][c] = v; }));
      ({ lives, hints, shields, shieldOn } = saved);
    }
    autoCross();

    return {
      snapshot: () => ({ cells: cells.map(row => row.slice()), lives, hints, shields, shieldOn }),
      size: n,
      rowClues,
      colClues,
      get lives() { return lives; },
      get hints() { return hints; },
      get shields() { return shields; },
      get shieldOn() { return shieldOn; },
      get status() { return status; },
      get stars() { return status === 'won' ? lives : 0; },
      cell: (r, c) => cells[r][c],

      // 回傳 'correct' | 'wrong' | 'shielded' | 'ignored'
      fill(r, c) {
        if (status !== 'playing' || cells[r][c] !== UNKNOWN) return 'ignored';
        if (solution[r][c]) { reveal(r, c); return 'correct'; }
        cells[r][c] = LOCKED;
        if (shieldOn) { shieldOn = false; return 'shielded'; }
        lives--;
        if (lives === 0) status = 'lost';
        return 'wrong';
      },
      // value 省略時切換；拖曳時可指定 true / false
      cross(r, c, value) {
        const v = cells[r][c];
        if (status !== 'playing' || v === FILLED || v === LOCKED) return false;
        const want = value === undefined ? v !== NOTE : value;
        cells[r][c] = want ? NOTE : UNKNOWN;
        return true;
      },
      // 看完廣告的獎勵：補 1 次提示
      addHint() {
        if (status !== 'playing' || hints) return false;
        hints = 1;
        return true;
      },
      useShield() {
        if (status !== 'playing' || !shields) return false;
        shields--;
        shieldOn = true;
        return true;
      },
      useHint(random = Math.random) {
        if (status !== 'playing' || !hints) return null;
        const open = [];
        for (let r = 0; r < n; r++) for (let c = 0; c < n; c++)
          if (solution[r][c] && cells[r][c] !== FILLED) open.push([r, c]);
        if (!open.length) return null;
        const [r, c] = open[Math.floor(random() * open.length)];
        hints--;
        reveal(r, c);
        return [r, c];
      },
      // 機器人能看到的資訊：提示數字與系統確認過的格子，不含答案和玩家筆記
      view() {
        return {
          size: n, rowClues, colClues,
          cells: cells.map(row => row.map(v => v === NOTE ? UNKNOWN : v)),
        };
      },
    };
  }

  const api = {
    UNKNOWN, FILLED, NOTE, LOCKED, LIVES, rng, lineClue, analyzeLine,
    propagateOnce, lineCells, solve, createGame,
  };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Core = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
