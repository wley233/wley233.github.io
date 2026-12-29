/* A single four-bit mask drives rendering, rotation and connectivity: N E S W. */
(function (root) {
  'use strict';
  const DIRECTIONS = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  function rotate(mask, turns = 1) {
    turns = ((turns % 4) + 4) % 4;
    return ((mask << turns) | (mask >> (4 - turns))) & 15;
  }
  function neighbor(index, direction, size) {
    const x = index % size + DIRECTIONS[direction][0];
    const y = Math.floor(index / size) + DIRECTIONS[direction][1];
    return x >= 0 && x < size && y >= 0 && y < size ? y * size + x : -1;
  }
  function inspect(masks, size, source) {
    const connected = new Set([source]), queue = [source];
    let loose = 0;
    masks.forEach((mask, index) => {
      for (let d = 0; d < 4; d++) {
        if (!(mask & (1 << d))) continue;
        const next = neighbor(index, d, size);
        if (next < 0 || !(masks[next] & (1 << ((d + 2) % 4)))) loose++;
      }
    });
    for (let head = 0; head < queue.length; head++) {
      const index = queue[head];
      for (let d = 0; d < 4; d++) {
        const next = neighbor(index, d, size);
        if ((masks[index] & (1 << d)) && next >= 0 &&
            (masks[next] & (1 << ((d + 2) % 4))) && !connected.has(next)) {
          connected.add(next); queue.push(next);
        }
      }
    }
    return { connected, loose, won: connected.size === masks.length && loose === 0 };
  }
  function generate(size, random = Math.random) {
    const source = Math.floor(size / 2) * size + Math.floor(size / 2);
    const solution = Array(size * size).fill(0), visited = new Set([source]), active = [source];
    while (active.length) {
      // Mix frontier growth and depth-first growth for branches and long runs.
      const slot = random() < .45 ? active.length - 1 : Math.floor(random() * active.length);
      const index = active[slot], options = [];
      for (let d = 0; d < 4; d++) {
        const next = neighbor(index, d, size);
        if (next >= 0 && !visited.has(next)) options.push([d, next]);
      }
      if (!options.length) { active.splice(slot, 1); continue; }
      const [d, next] = options[Math.floor(random() * options.length)];
      solution[index] |= 1 << d; solution[next] |= 1 << ((d + 2) % 4);
      visited.add(next); active.push(next);
    }
    const turns = solution.map(() => Math.floor(random() * 4));
    const masks = solution.map((mask, i) => rotate(mask, turns[i]));
    // A degenerate random source must never yield a completed starting board.
    if (inspect(masks, size, source).won) {
      const index = solution.findIndex(mask => rotate(mask) !== mask);
      turns[index]++; masks[index] = rotate(solution[index], turns[index]);
    }
    const devices = solution.map((mask, i) => i !== source && (mask & (mask - 1)) === 0 ? i : -1).filter(i => i >= 0);
    return { size, source, solution, masks, turns, devices };
  }
  const core = { rotate, neighbor, inspect, generate };
  if (typeof module !== 'undefined' && module.exports) module.exports = core;
  if (!root.document) return;

  const $ = id => document.getElementById(id);
  let puzzle, masks, turns, locked, history, cells, moves, hints, startedAt, elapsed, won, lockMode = false;
  let hintTimeout;
  const formatTime = seconds => String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
  function seconds() { return elapsed + (startedAt === null ? 0 : Math.floor((Date.now() - startedAt) / 1000)); }
  function startClock() { if (startedAt === null && !won) startedAt = Date.now(); }
  function bestTime(value) {
    const key = 'netwalk-best-v2-' + puzzle.size;
    try {
      const previous = Number(localStorage.getItem(key));
      if (value !== undefined && (!previous || value < previous)) localStorage.setItem(key, String(value));
      const best = Number(localStorage.getItem(key));
      $('best').textContent = best > 0 && Number.isFinite(best) ? formatTime(best) : '--:--';
    } catch { $('best').textContent = '--:--'; }
  }
  function announce(text) { $('status').textContent = text; }
  function svg(mask, index) {
    const endpoints = [[32, 0], [64, 32], [32, 64], [0, 32]];
    const paths = endpoints.map(([x, y], d) => mask & (1 << d) ? '<path class="wire" d="M32 32 L' + x + ' ' + y + '"/>' : '').join('');
    let icon = '<circle class="node" cx="32" cy="32" r="4"/>';
    if (index === puzzle.source) icon = '<rect class="device-body" x="22" y="20" width="20" height="24" rx="4"/><path d="M27 27h10M27 33h10M27 39h4" fill="none" stroke="currentColor" stroke-width="2"/>';
    else if (puzzle.devices.includes(index)) icon = '<rect class="device-body" x="21" y="22" width="22" height="17" rx="3"/><path d="M32 39v5m-7 0h14" stroke="currentColor" stroke-width="2.5"/>';
    // Wires rotate; device icons remain upright.
    return '<svg viewBox="0 0 64 64" aria-hidden="true"><g class="wires">' + paths + '</g>' + icon + '</svg><span class="lock-mark" aria-hidden="true"></span>';
  }
  function buildBoard() {
    $('board').replaceChildren(); $('board').style.setProperty('--size', puzzle.size);
    cells = masks.map((_, index) => {
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'cell'; button.dataset.index = index;
      button.tabIndex = index === puzzle.source ? 0 : -1;
      button.innerHTML = svg(puzzle.solution[index], index);
      $('board').append(button); return button;
    });
  }
  function update() {
    const state = inspect(masks, puzzle.size, puzzle.source);
    cells.forEach((cell, i) => {
      cell.classList.toggle('connected', state.connected.has(i));
      cell.classList.toggle('server', i === puzzle.source);
      cell.classList.toggle('locked', locked[i]);
      cell.querySelector('.wires').style.transform = 'rotate(' + turns[i] * 90 + 'deg)';
      cell.querySelector('.lock-mark').textContent = locked[i] ? '▪' : '';
      const kind = i === puzzle.source ? '服务器' : puzzle.devices.includes(i) ? '终端' : '线路';
      const directions = ['上', '右', '下', '左'].filter((_, d) => masks[i] & (1 << d)).join('、');
      cell.setAttribute('aria-label', '第' + (Math.floor(i / puzzle.size) + 1) + '行第' + (i % puzzle.size + 1) + '列，' + kind + '，接口' + directions + '，' + (state.connected.has(i) ? '已通电' : '未连接') + (locked[i] ? '，已锁定' : ''));
      cell.setAttribute('aria-disabled', String(won || locked[i]));
    });
    $('devices').textContent = puzzle.devices.filter(i => state.connected.has(i)).length;
    $('totalDevices').textContent = ' / ' + puzzle.devices.length;
    $('moves').textContent = moves; $('undo').disabled = history.length === 0 || won; $('hint').disabled = won;
    $('nodeCount').textContent = String(state.connected.size).padStart(2, '0') + ' / ' + masks.length + ' 节点';
    const percent = Math.floor(state.connected.size / masks.length * 100);
    $('progressFill').style.width = percent + '%'; $('progress').setAttribute('aria-valuenow', percent);
    $('networkState').textContent = state.won ? '全网在线' : '正在连接';
    if (state.won && !won) {
      elapsed = seconds(); startedAt = null; won = true;
      $('time').textContent = formatTime(elapsed);
      $('board').classList.add('won'); $('win').hidden = false;
      $('winText').textContent = '用时 ' + formatTime(elapsed) + '，旋转 ' + moves + ' 次。' + (hints ? '使用了 ' + hints + ' 次提示，本局不计入最佳成绩。' : '每一条线路，都找到了它的方向。');
      if (!hints) bestTime(Math.max(1, elapsed));
      $('undo').disabled = true; $('hint').disabled = true;
      cells.forEach(cell => cell.setAttribute('aria-disabled', 'true'));
      announce('连接完成！所有节点已通电，没有悬空接口。');
    }
    return state;
  }
  function reset(fresh = false, size = puzzle ? puzzle.size : 5) {
    clearTimeout(hintTimeout);
    if (fresh || !puzzle) puzzle = generate(size);
    masks = puzzle.masks.slice(); turns = puzzle.turns.slice(); locked = masks.map(() => false);
    history = []; moves = 0; hints = 0; elapsed = 0; startedAt = null; won = false;
    $('time').textContent = '00:00'; $('win').hidden = true; $('board').classList.remove('won');
    lockMode = false; $('lockMode').setAttribute('aria-pressed', 'false');
    document.querySelectorAll('[data-size]').forEach(button => button.setAttribute('aria-pressed', String(Number(button.dataset.size) === puzzle.size)));
    $('boardSize').textContent = 'NETWORK / ' + puzzle.size + ' × ' + puzzle.size;
    buildBoard(); bestTime(); update(); announce('点击任意线路，开始连接。边缘不会绕回另一侧。');
  }
  function turn(index, amount = 1) {
    if (won) return;
    if (locked[index]) { announce('这格已锁定。右键、L 键或锁定模式可以解锁。'); return; }
    startClock(); history.push({ index, turn: turns[index], locked: locked[index], moves });
    turns[index] += amount; masks[index] = rotate(puzzle.solution[index], turns[index]); moves++;
    announce('线路已旋转。接通服务器的线路会实时变绿。'); update();
  }
  function toggleLock(index) {
    if (won) return;
    history.push({ index, turn: turns[index], locked: locked[index], moves }); locked[index] = !locked[index];
    announce(locked[index] ? '线路已锁定，旋转操作不会改变它。' : '线路已解锁。'); update();
  }
  $('board').addEventListener('click', event => {
    const cell = event.target.closest('.cell'); if (!cell) return;
    const index = Number(cell.dataset.index);
    cells.forEach(button => button.tabIndex = button === cell ? 0 : -1);
    if (lockMode) toggleLock(index); else turn(index, event.shiftKey ? -1 : 1);
  });
  $('board').addEventListener('contextmenu', event => {
    const cell = event.target.closest('.cell'); if (!cell) return; event.preventDefault(); toggleLock(Number(cell.dataset.index));
  });
  $('board').addEventListener('keydown', event => {
    const cell = event.target.closest('.cell'); if (!cell) return;
    const index = Number(cell.dataset.index);
    const direction = ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'].indexOf(event.key);
    if (direction >= 0) {
      event.preventDefault(); const next = neighbor(index, direction, puzzle.size);
      if (next >= 0) { cells[index].tabIndex = -1; cells[next].tabIndex = 0; cells[next].focus(); }
    } else if (event.key.toLowerCase() === 'l') { event.preventDefault(); toggleLock(index); }
  });
  $('newGame').addEventListener('click', () => reset(true));
  $('playAgain').addEventListener('click', () => { reset(true); cells[puzzle.source].focus(); });
  $('restart').addEventListener('click', () => reset());
  document.querySelectorAll('[data-size]').forEach(button => button.addEventListener('click', () => {
    if (Number(button.dataset.size) !== puzzle.size) reset(true, Number(button.dataset.size));
  }));
  $('lockMode').addEventListener('click', () => {
    lockMode = !lockMode; $('lockMode').setAttribute('aria-pressed', String(lockMode));
    announce(lockMode ? '锁定模式：点击格子即可锁定或解锁，再点此按钮退出。' : '旋转模式：点击线路，顺时针旋转。');
  });
  $('undo').addEventListener('click', () => {
    if (!history.length || won) return;
    const previous = history.pop(); turns[previous.index] = previous.turn; locked[previous.index] = previous.locked;
    masks[previous.index] = rotate(puzzle.solution[previous.index], previous.turn); moves = previous.moves;
    update(); announce('已撤销上一步。');
  });
  $('hint').addEventListener('click', () => {
    if (won) return;
    const connected = inspect(masks, puzzle.size, puzzle.source).connected;
    const wrong = masks.map((mask, i) => mask !== puzzle.solution[i] ? i : -1).filter(i => i >= 0);
    const index = wrong.find(i => connected.has(i) && !locked[i]) ?? wrong.find(i => !locked[i]);
    if (index === undefined) { announce('需要调整的线路已被锁定，请先解锁一部分格子。'); return; }
    hints++; startClock(); history.push({ index, turn: turns[index], locked: locked[index], moves });
    let amount = 1; while (rotate(masks[index], amount) !== puzzle.solution[index]) amount++;
    turns[index] += amount; masks[index] = puzzle.solution[index]; moves++;
    cells.forEach(cell => cell.classList.remove('hinted')); clearTimeout(hintTimeout);
    cells[index].classList.add('hinted'); hintTimeout = setTimeout(() => cells[index]?.classList.remove('hinted'), 2200);
    announce('已将第' + (Math.floor(index / puzzle.size) + 1) + '行第' + (index % puzzle.size + 1) + '列转到参考方向。本局使用提示，不计入最佳成绩。'); update();
  });
  setInterval(() => { if (startedAt !== null) $('time').textContent = formatTime(seconds()); }, 250);
  reset(true);
})(typeof globalThis !== 'undefined' ? globalThis : this);
