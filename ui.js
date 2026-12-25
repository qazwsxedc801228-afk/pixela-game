/* 畫面與觸控：只透過 Core 的介面操作遊戲 */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const canvas = $('board'), ctx = canvas.getContext('2d');
  const KEY = 'pixel-puzzle-v1';
  let game = null, index = 0, mode = 'fill', drag = null, layout = null, active = null;

  // 進度：best[i] 為第 i 關最佳星等；儲存失敗時只保留在記憶體
  let best = {};
  try { best = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(best)); } catch (e) {} };
  // 未完成的盤面
  const BOARD_KEY = KEY + '-boards';
  let boards = {};
  try { boards = JSON.parse(localStorage.getItem(BOARD_KEY)) || {}; } catch (e) {}
  const saveBoards = () => { try { localStorage.setItem(BOARD_KEY, JSON.stringify(boards)); } catch (e) {} };
  const stars = n => '★'.repeat(n) + '☆'.repeat(3 - n);

  function showHome() {
    game = null;
    $('play').hidden = true;
    $('home').hidden = false;
    const box = $('levels');
    box.textContent = '';
    LEVELS.forEach((level, i) => {
      const b = document.createElement('button');
      const open = i === 0 || best[i - 1];
      b.disabled = !open;
      // 過關前不顯示圖案名稱，保留驚喜
      b.textContent = `第 ${i + 1} 關 ${best[i] ? level.name + ' ' + stars(best[i]) : open ? '' : '未解鎖'}${boards[i] ? '（進行中）' : ''}`;
      b.dataset.level = i;
      b.onclick = () => start(i);
      box.appendChild(b);
    });
  }

  function start(i) {
    index = i;
    game = Core.createGame(LEVELS[i], boards[i]);
    drag = null;
    $('home').hidden = true;
    $('play').hidden = false;
    $('msg').textContent = '';
    setMode('fill');
    update();
    resize();
    window.scrollTo(0, 0);
    requestAd();
  }

  function setMode(m) {
    mode = m;
    $('modeFill').classList.toggle('on', m === 'fill');
    $('modeCross').classList.toggle('on', m === 'cross');
  }

  function update() {
    const playing = game.status === 'playing';
    $('title').textContent = `第 ${index + 1} 關`;
    $('lives').textContent = '♥'.repeat(game.lives) + '♡'.repeat(3 - game.lives);
    $('hint').textContent = !game.hints && playAd ? '看廣告換提示' : `提示（${game.hints}）`;
    $('hint').disabled = !playing || (!game.hints && !playAd);
    $('shield').textContent = game.shieldOn ? '護盾啟用中' : `護盾（${game.shields}）`;
    $('shield').disabled = !playing || !game.shields;
    const justEnded = !playing && $('result').hidden;
    $('result').hidden = playing;
    if (playing) boards[index] = game.snapshot(); else delete boards[index];
    saveBoards();
    if (!playing) {
      const won = game.status === 'won';
      $('resultText').textContent = won
        ? `過關！是「${LEVELS[index].name}」 ${stars(game.stars)}`
        : '失敗了，再試一次吧。';
      $('share').hidden = !won;
      $('next').hidden = !won || index === LEVELS.length - 1;
      if (won && !(best[index] >= game.stars)) { best[index] = game.stars; save(); }
    }
    draw();
    if (justEnded) $('result').scrollIntoView({ block: 'nearest' });
  }

  function resize() {
    if (!game) return;
    const n = game.size;
    const width = canvas.parentElement.clientWidth;
    const rowMax = Math.max(...game.rowClues.map(c => c.length));
    const colMax = Math.max(...game.colClues.map(c => c.length));
    const left = Math.max(36, rowMax * 16 + 8), top = Math.max(30, colMax * 16 + 8);
    // 高度也要限制，讓按鈕留在同一個畫面
    const cell = Math.floor(Math.min((width - left - 2) / n, Math.max(22, (window.innerHeight - top - 230) / n), 56));
    const w = left + cell * n + 2, h = top + cell * n + 2;
    const ratio = window.devicePixelRatio || 1;
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    canvas.style.margin = '0 auto';
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    layout = { n, cell, left, top, w, h };
    draw();
  }

  function draw() {
    if (!game || !layout) return;
    const { n, cell, left, top, w, h } = layout;
    const won = game.status === 'won';
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#fff';
    ctx.fillRect(left, top, cell * n, cell * n);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 13px system-ui, sans-serif';
    for (let k = 0; k < n; k++) {
      const rowDone = [...Array(n).keys()].every(c => game.cell(k, c) !== Core.UNKNOWN && game.cell(k, c) !== Core.NOTE);
      const colDone = [...Array(n).keys()].every(r => game.cell(r, k) !== Core.UNKNOWN && game.cell(r, k) !== Core.NOTE);
      ctx.fillStyle = rowDone ? '#b5b0a5' : '#222';
      game.rowClues[k].slice().reverse().forEach((v, i) =>
        ctx.fillText(v, left - 12 - i * 16, top + k * cell + cell / 2));
      ctx.fillStyle = colDone ? '#b5b0a5' : '#222';
      game.colClues[k].slice().reverse().forEach((v, i) =>
        ctx.fillText(v, left + k * cell + cell / 2, top - 12 - i * 16));
    }
    // 按住時標示目前的列與欄
    if (active && !won) {
      ctx.fillStyle = 'rgba(59,130,246,.14)';
      ctx.fillRect(0, top + active[0] * cell, left + n * cell, cell);
      ctx.fillRect(left + active[1] * cell, 0, cell, top + n * cell);
    }
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      const v = game.cell(r, c), x = left + c * cell, y = top + r * cell;
      if (v === Core.FILLED) {
        ctx.fillStyle = won ? LEVELS[index].color : '#2f2f36';
        ctx.fillRect(x, y, cell, cell);
      } else if ((v === Core.NOTE || v === Core.LOCKED) && !won) {
        ctx.strokeStyle = v === Core.NOTE ? '#3b82f6' : '#b5b0a5';
        ctx.lineWidth = 2;
        const m = cell * 0.3;
        ctx.beginPath();
        ctx.moveTo(x + m, y + m); ctx.lineTo(x + cell - m, y + cell - m);
        ctx.moveTo(x + cell - m, y + m); ctx.lineTo(x + m, y + cell - m);
        ctx.stroke();
      }
    }
    for (let k = 0; k <= n; k++) {
      ctx.strokeStyle = k % 5 === 0 || k === n ? '#777' : '#d5d1c7';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(left + k * cell + 0.5, top); ctx.lineTo(left + k * cell + 0.5, top + n * cell);
      ctx.moveTo(left, top + k * cell + 0.5); ctx.lineTo(left + n * cell, top + k * cell + 0.5);
      ctx.stroke();
    }
  }

  function cellAt(e) {
    const box = canvas.getBoundingClientRect();
    const r = Math.floor((e.clientY - box.top - layout.top) / layout.cell);
    const c = Math.floor((e.clientX - box.left - layout.left) / layout.cell);
    return r >= 0 && c >= 0 && r < layout.n && c < layout.n ? [r, c] : null;
  }

  function act(r, c) {
    if (drag.mode === 'cross') { game.cross(r, c, drag.value); update(); return; }
    const result = game.fill(r, c);
    if (result === 'wrong') { $('msg').textContent = '這格是空的，扣 1 命'; drag = null; }
    else if (result === 'shielded') { $('msg').textContent = '護盾擋下了這次錯誤'; drag = null; }
    else if (result === 'correct') $('msg').textContent = '';
    update();
  }

  canvas.addEventListener('pointerdown', e => {
    const at = game && game.status === 'playing' && cellAt(e);
    if (!at) return;
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, mode, start: at, axis: null, done: new Set([at.join()]),
             value: game.cell(...at) !== Core.NOTE };
    active = at;
    act(...at);
    draw();
  });
  canvas.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    const at = cellAt(e);
    if (!at) return;
    let [r, c] = at;
    const [sr, sc] = drag.start;
    if (!drag.axis) {
      if (r === sr && c === sc) return;
      drag.axis = Math.abs(c - sc) >= Math.abs(r - sr) ? 'row' : 'col';
    }
    if (drag.axis === 'row') r = sr; else c = sc;
    active = [r, c];
    draw();
    // 手指移動快時，補上中間跳過的格子
    const from = drag.axis === 'row' ? sc : sr, to = drag.axis === 'row' ? c : r;
    const step = Math.sign(to - from);
    for (let p = from + step; step && drag && p !== to + step; p += step) {
      const cell = drag.axis === 'row' ? [sr, p] : [p, sc];
      if (drag.done.has(cell.join())) continue;
      drag.done.add(cell.join());
      act(...cell);
    }
  });
  const end = () => { drag = null; active = null; draw(); };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);

  $('modeFill').onclick = () => setMode('fill');
  $('modeCross').onclick = () => setMode('cross');
  $('back').onclick = showHome;
  $('retry').onclick = () => start(index);
  $('next').onclick = () => start(index + 1);
  // 獎勵廣告（Ad Placement API）：有廣告可播時，beforeReward 才會給播放函式
  let playAd = null, adPending = false;
  function requestAd() {
    if (adPending || !game || game.status !== 'playing' || game.hints) return;
    adPending = true;
    let dismissed = false;
    adBreak({
      type: 'reward',
      name: 'extra-hint',
      beforeReward: show => { playAd = show; update(); },
      adViewed: () => { if (game && game.addHint()) $('msg').textContent = '獲得 1 次提示'; },
      adDismissed: () => { dismissed = true; $('msg').textContent = '廣告沒看完，沒有獲得提示'; },
      adBreakDone: () => {
        adPending = false;
        playAd = null;
        if (game) update();
        if (dismissed) setTimeout(requestAd, 0);
      },
    });
  }
  $('hint').onclick = () => {
    if (game.hints) {
      if (game.useHint()) { $('msg').textContent = '已幫你填好 1 格'; update(); requestAd(); }
    } else if (playAd) {
      const show = playAd;
      playAd = null;
      show();
    }
  };
  $('shield').onclick = () => { if (game.useShield()) { $('msg').textContent = '下一次填錯不扣命'; update(); } };
  $('share').onclick = async () => {
    const text = `我在「像素解謎」過了第 ${index + 1} 關 ${stars(game.stars)}`;
    const url = location.href.split(/[?#]/)[0];
    try {
      if (navigator.share) { await navigator.share({ title: '像素解謎', text, url }); return; }
    } catch (e) {
      if (e.name === 'AbortError') return;
    }
    try {
      await navigator.clipboard.writeText(`${text}\n${url}`);
      $('msg').textContent = '已複製分享文字';
    } catch (e) {
      $('msg').textContent = `${text} ${url}`;
    }
  };
  window.addEventListener('resize', resize);

  // 供自動測試讀取格子的畫面座標
  window.cellCenter = (r, c) => {
    const box = canvas.getBoundingClientRect();
    return { x: box.left + layout.left + (c + 0.5) * layout.cell, y: box.top + layout.top + (r + 0.5) * layout.cell };
  };
  showHome();
})();
