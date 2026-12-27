'use strict';
/**
 * 乘客车辆消消乐 - 纯逻辑层（无平台依赖，可在 Node 中测试）
 *
 * 规则：
 * - 乘客排队，只有队首能上同色车；中间 4 个卡位（复活可临时 +1）。
 * - 下方 4 列车辆队列，每列只能派队首车，派走后下一辆顶上。
 * - 车辆 4/6/10 座，坐满自动驶离并释放卡位。
 * - 冻结列整列不能派车；相邻列每满员驶离 1 辆，攒 1 点解冻进度，
 *   攒满 3 点融化 1 层冰，冰层全部融化后该列恢复可选。
 * - 神秘车颜色隐藏，派入卡位后揭晓；锁定车需累计驶离达到门槛后解锁。
 * - 4 个卡位全满且队首乘客无同色车可上 => 失败（可看广告复活 +1 卡位）。
 *
 * 可解性保证（构造法）：
 * 关卡生成时先规划一组合法派车“波次”：每波派入卡位的车辆，其座位
 * 总数恰好等于该波生成的乘客数，乘客颜色与车辆颜色一一对应并交错
 * 排列。因此按规划顺序派车必然能把全部乘客送走。生成器同时模拟
 * 冻结解冻与锁定解锁，只从当时可派的列中选车。test/logic.test.js
 * 会对全部 100 关执行规划解并断言通关。
 */

var COLORS = [
  { id: 0, name: '红', body: '#ef7d7d', dark: '#d95f5f', soft: '#fde3e3' },
  { id: 1, name: '蓝', body: '#7db3ef', dark: '#5f96d9', soft: '#e1eefc' },
  { id: 2, name: '黄', body: '#f2c94c', dark: '#dda92e', soft: '#fdf3d7' },
  { id: 3, name: '绿', body: '#7fc98a', dark: '#5cab6a', soft: '#e2f4e5' },
  { id: 4, name: '紫', body: '#b79ced', dark: '#9a7ede', soft: '#efe9fc' },
  { id: 5, name: '橙', body: '#f5a26b', dark: '#e8894a', soft: '#fdeadd' },
  { id: 6, name: '粉', body: '#f2a7c3', dark: '#e58bab', soft: '#fde8f0' },
];

function mulberry32(seed) {
  var a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 100 关难度阶梯：一次只加一个新规则 */
function levelSpec(level) {
  var spec = {
    level: level,
    colors: 2,
    columns: 4,
    rows: 2,
    capacities: [4],
    waveSize: 1,
    frozen: [],          // [{col, layers}]
    mysteryRate: 0,
    lockedRate: 0,
    intro: null,
  };
  if (level === 1) { spec.columns = 2; spec.rows = 2; spec.intro = '点下方小火车派车，队首乘客会上同色车，坐满就发车！'; }
  if (level === 2) { spec.colors = 3; spec.columns = 3; spec.rows = 3; spec.waveSize = 2; spec.intro = '3 种颜色啦，派车前先看队首乘客的颜色。'; }
  if (level >= 3) { spec.colors = 4; spec.rows = 10; spec.waveSize = 3; }
  if (level === 3) spec.intro = '每列 10 辆车！4 个卡位要规划好顺序，别把卡位堵满。';
  if (level >= 6) spec.colors = 5;
  if (level === 6) spec.intro = '新增第 5 种颜色。';
  if (level >= 8) spec.capacities = [4, 4, 6];
  if (level === 8) spec.intro = '6 座小车厢登场，座位徽标看清楚。';
  if (level >= 11) spec.frozen = [{ col: level % 4, layers: 1 }];
  if (level === 11) spec.intro = '有一列小火车被冻住了！相邻列每开走 1 辆车攒 1 点解冻进度，攒满 3 点融化一层冰。';
  if (level >= 16) spec.colors = 6;
  if (level === 16) spec.intro = '新增第 6 种颜色。';
  if (level >= 21) spec.capacities = [4, 4, 6, 6, 10];
  if (level === 21) spec.intro = '10 座长列车登场，装满它很解压，但要留够同色乘客。';
  if (level >= 26) spec.frozen = [{ col: level % 4, layers: 2 }];
  if (level === 26) spec.intro = '冰层变厚了：2 层冰，需要相邻列开走 6 辆车。';
  if (level >= 31) spec.mysteryRate = 0.15;
  if (level === 31) spec.intro = '神秘车登场：颜色派入卡位后才揭晓，留一个卡位容错。';
  if (level >= 36) spec.colors = 7;
  if (level === 36) spec.intro = '7 种颜色全部登场。';
  if (level >= 41) spec.lockedRate = 0.12;
  if (level === 41) spec.intro = '锁定车登场：要等足够多车辆驶离后才会解锁。';
  if (level >= 51) spec.frozen = (level % 2 === 0)
    ? [{ col: 0, layers: 1 }, { col: 2, layers: 1 }]
    : [{ col: 1, layers: 1 }, { col: 3, layers: 1 }];
  if (level === 51) spec.intro = '两列同时冻结！先让中间的车开走来解冻。';
  if (level >= 61) spec.frozen = spec.frozen.map(function (f) { return { col: f.col, layers: 2 }; });
  if (level === 61) spec.intro = '双列 2 层冰，解冻节奏要算好。';
  if (level >= 81) spec.frozen = spec.frozen.map(function (f) { return { col: f.col, layers: 3 }; });
  if (level === 81) spec.intro = '3 层厚冰！这是给高手的关卡，道具别省。';
  if (level > 3) spec.rows = 10 + Math.min(4, Math.floor((level - 3) / 25));
  if (level >= 16) spec.waveSize = 4;
  return spec;
}

function shuffle(arr, rand) {
  for (var i = arr.length - 1; i > 0; i--) {
    var j = Math.floor(rand() * (i + 1));
    var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
  }
  return arr;
}

/** 生成一关：返回 {spec, passengers:[colorId], columns:[[vehicle]], solution:[col,...]} */
function generateLevel(level) {
  var spec = levelSpec(level);
  var rand = mulberry32(level * 2654435761 % 4294967296);
  var vid = 0;
  var columns = [];
  for (var c = 0; c < 4; c++) {
    var col = [];
    if (c < spec.columns) {
      var prevColor = -1;
      for (var r = 0; r < spec.rows; r++) {
        var color = Math.floor(rand() * spec.colors);
        if (color === prevColor && rand() < 0.7) color = (color + 1 + Math.floor(rand() * (spec.colors - 1))) % spec.colors;
        prevColor = color;
        col.push({
          id: vid++,
          color: color,
          capacity: spec.capacities[Math.floor(rand() * spec.capacities.length)],
          filled: 0,
          originCol: c,
          mystery: rand() < spec.mysteryRate,
          revealed: false,
          unlockAt: (rand() < spec.lockedRate && r >= 2) ? r * 3 : 0,
        });
      }
    }
    columns.push(col);
  }

  // 构造法规划：模拟派车波次，生成与之对应的乘客队列
  var pointers = [0, 0, 0, 0];
  var frozenState = [0, 0, 0, 0];   // 剩余冰层
  var thawProgress = [0, 0, 0, 0];
  spec.frozen.forEach(function (f) { frozenState[f.col] = f.layers; });
  var departed = 0;
  var passengers = [];
  var solution = [];
  var totalVehicles = spec.columns * spec.rows;
  var planned = 0;

  function headAvailable(c) {
    if (pointers[c] >= columns[c].length) return false;
    if (frozenState[c] > 0) return false;
    if (columns[c][pointers[c]].unlockAt > departed) return false;
    return true;
  }
  function adjacentToFrozen(c) {
    return (c > 0 && frozenState[c - 1] > 0) || (c < 3 && frozenState[c + 1] > 0);
  }

  while (planned < totalVehicles) {
    var wave = [];
    var usedCols = {};
    var guard = 0;
    while (wave.length < Math.min(spec.waveSize, totalVehicles - planned) && guard++ < 50) {
      var candidates = [];
      for (var c2 = 0; c2 < 4; c2++) if (headAvailable(c2)) candidates.push(c2);
      if (!candidates.length) break;
      // 优先派相邻冻结列的车来解冻；优先不同列，增加颜色交错
      candidates.sort(function (a, b) {
        var sa = (adjacentToFrozen(a) ? 2 : 0) + (usedCols[a] ? 0 : 1) + rand() * 0.5;
        var sb = (adjacentToFrozen(b) ? 2 : 0) + (usedCols[b] ? 0 : 1) + rand() * 0.5;
        return sb - sa;
      });
      var pick = candidates[0];
      wave.push(columns[pick][pointers[pick]]);
      solution.push(pick);
      usedCols[pick] = true;
      pointers[pick]++;
      planned++;
    }
    if (!wave.length) {
      // 理论上不会发生（至少 2 列初始可用、相邻列车辆足够解冻）；
      // 兜底：强制融化一层冰或解锁一辆车，保证生成不死锁。
      var thawed = false;
      for (var c3 = 0; c3 < 4; c3++) {
        if (frozenState[c3] > 0 && pointers[c3] < columns[c3].length) {
          frozenState[c3]--; thawed = true; break;
        }
      }
      if (!thawed) {
        for (var c4 = 0; c4 < 4; c4++) {
          if (pointers[c4] < columns[c4].length) {
            columns[c4][pointers[c4]].unlockAt = departed; break;
          }
        }
      }
      continue;
    }
    // 本波乘客：颜色与车辆座位一一对应，交错排列
    var tokens = [];
    wave.forEach(function (v) {
      for (var i = 0; i < v.capacity; i++) tokens.push(v.color);
    });
    shuffle(tokens, rand);
    passengers = passengers.concat(tokens);
    // 本波车辆全部满员驶离，结算解冻进度
    wave.forEach(function (v) {
      departed++;
      [-1, 1].forEach(function (d) {
        var n = v.originCol + d;
        if (n >= 0 && n < 4 && frozenState[n] > 0) {
          thawProgress[n]++;
          if (thawProgress[n] >= 3) { thawProgress[n] = 0; frozenState[n]--; }
        }
      });
    });
  }

  return { spec: spec, passengers: passengers, columns: columns, solution: solution };
}

/** 创建对局状态 */
function createGame(level) {
  var gen = generateLevel(level);
  var frozen = [null, null, null, null];
  gen.spec.frozen.forEach(function (f) {
    frozen[f.col] = { layers: f.layers, progress: 0 };
  });
  return {
    level: level,
    spec: gen.spec,
    passengers: gen.passengers.slice(),
    passengerIdx: 0,
    columns: gen.columns.map(function (col) {
      return col.map(function (v) {
        return {
          id: v.id, color: v.color, capacity: v.capacity, filled: 0,
          originCol: v.originCol, mystery: v.mystery, revealed: !v.mystery,
          unlockAt: v.unlockAt,
        };
      });
    }),
    frozen: frozen,
    bays: [null, null, null, null],
    departed: 0,
    totalPassengers: gen.passengers.length,
    status: 'playing', // playing | won | failed
    revived: false,
    events: [],
  };
}

function frontPassenger(state) {
  return state.passengerIdx < state.passengers.length
    ? state.passengers[state.passengerIdx] : null;
}

function isLocked(state, vehicle) {
  return vehicle && vehicle.unlockAt > state.departed;
}

function canDispatch(state, col) {
  if (state.status !== 'playing') return { ok: false, reason: 'not-playing' };
  var head = state.columns[col][0];
  if (!head) return { ok: false, reason: 'empty' };
  if (state.frozen[col] && state.frozen[col].layers > 0) return { ok: false, reason: 'frozen' };
  if (isLocked(state, head)) return { ok: false, reason: 'locked' };
  if (state.bays.indexOf(null) === -1) return { ok: false, reason: 'bays-full' };
  return { ok: true };
}

/** 队首乘客自动上车；满员驶离并结算解冻。事件写入 state.events 供表现层播放。 */
function processBoarding(state) {
  while (true) {
    var color = frontPassenger(state);
    if (color === null) break;
    var bayIdx = -1;
    for (var i = 0; i < state.bays.length; i++) {
      var v = state.bays[i];
      if (v && v.color === color && v.filled < v.capacity) { bayIdx = i; break; }
    }
    if (bayIdx === -1) break;
    var vehicle = state.bays[bayIdx];
    vehicle.filled++;
    state.passengerIdx++;
    state.events.push({ type: 'board', bay: bayIdx, color: color });
    if (vehicle.filled >= vehicle.capacity) {
      state.bays[bayIdx] = null;
      state.departed++;
      state.events.push({ type: 'depart', bay: bayIdx, color: vehicle.color, originCol: vehicle.originCol });
      [-1, 1].forEach(function (d) {
        var n = vehicle.originCol + d;
        if (n >= 0 && n < 4 && state.frozen[n] && state.frozen[n].layers > 0) {
          state.frozen[n].progress++;
          state.events.push({ type: 'thaw-progress', col: n, progress: state.frozen[n].progress });
          if (state.frozen[n].progress >= 3) {
            state.frozen[n].progress = 0;
            state.frozen[n].layers--;
            state.events.push({ type: 'thaw-layer', col: n, layersLeft: state.frozen[n].layers });
          }
        }
      });
    }
  }
  updateStatus(state);
}

function updateStatus(state) {
  if (state.passengerIdx >= state.passengers.length) {
    state.status = 'won';
    return;
  }
  var color = frontPassenger(state);
  var hasBay = state.bays.indexOf(null) !== -1;
  var hasMatch = state.bays.some(function (v) {
    return v && v.color === color && v.filled < v.capacity;
  });
  if (!hasBay && !hasMatch) state.status = 'failed';
  else if (state.status === 'failed') state.status = 'playing';
}

/** 派一列的队首车进卡位 */
function dispatch(state, col) {
  var check = canDispatch(state, col);
  if (!check.ok) return check;
  var vehicle = state.columns[col].shift();
  vehicle.revealed = true;
  var bayIdx = state.bays.indexOf(null);
  state.bays[bayIdx] = vehicle;
  state.events.push({ type: 'dispatch', col: col, bay: bayIdx, color: vehicle.color, mystery: vehicle.mystery });
  processBoarding(state);
  return { ok: true, bay: bayIdx };
}

/** 道具：清除队首一组同色乘客（最多 6 人） */
function propClear(state) {
  var color = frontPassenger(state);
  if (color === null) return 0;
  var n = 0;
  while (frontPassenger(state) === color && n < 6) { state.passengerIdx++; n++; }
  state.events.push({ type: 'clear', color: color, count: n });
  processBoarding(state);
  return n;
}

/** 道具：打乱每列剩余车辆顺序（冻结列不打乱，避免破坏解冻规划感） */
function propShuffle(state, rand) {
  rand = rand || Math.random;
  state.columns.forEach(function (col, c) {
    if (state.frozen[c] && state.frozen[c].layers > 0) return;
    shuffle(col, rand);
  });
  state.events.push({ type: 'shuffle' });
}

/** 道具：提示下一步派哪列（返回列号，-1 表示无建议） */
function propHint(state) {
  var color = frontPassenger(state);
  var best = -1, bestScore = -1;
  for (var c = 0; c < 4; c++) {
    if (!canDispatch(state, c).ok) continue;
    var head = state.columns[c][0];
    var score = 0;
    if (head.color === color && !head.mystery) score += 10;
    if ((c > 0 && state.frozen[c - 1] && state.frozen[c - 1].layers > 0) ||
        (c < 3 && state.frozen[c + 1] && state.frozen[c + 1].layers > 0)) score += 3;
    if (head.mystery) score += 1;
    if (score > bestScore) { bestScore = score; best = c; }
  }
  return best;
}

/** 复活：临时增加 1 个卡位 */
function propRevive(state) {
  state.bays.push(null);
  state.revived = true;
  state.status = 'playing';
  state.events.push({ type: 'revive', bays: state.bays.length });
  updateStatus(state);
}

module.exports = {
  COLORS: COLORS,
  levelSpec: levelSpec,
  generateLevel: generateLevel,
  createGame: createGame,
  frontPassenger: frontPassenger,
  isLocked: isLocked,
  canDispatch: canDispatch,
  dispatch: dispatch,
  processBoarding: processBoarding,
  propClear: propClear,
  propShuffle: propShuffle,
  propHint: propHint,
  propRevive: propRevive,
};
