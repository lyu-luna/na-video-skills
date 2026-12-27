'use strict';
/**
 * 乘客车辆消消乐 - 抖音小游戏入口（原生 JS + Canvas）
 * 玩法逻辑在 src/logic.js，广告在 src/ads.js，存档在 src/storage.js。
 * 上线前填：project.config.json 的 appid、config.js 的 AD_UNIT_ID。
 */
const logic = require('./src/logic.js');
const ads = require('./src/ads.js');
const storage = require('./src/storage.js');
const audio = require('./src/audio.js');
const config = require('./config.js');

const W = 750;
const H = 1334;

// ---------- 画布初始化（抖音 / 浏览器双环境） ----------
let canvas;
let viewW = W;
let viewH = H;
let dpr = 1;
if (typeof tt !== 'undefined' && tt && tt.createCanvas) {
  canvas = tt.createCanvas();
  const info = tt.getSystemInfoSync ? tt.getSystemInfoSync() : {};
  viewW = info.windowWidth || W;
  viewH = info.windowHeight || H;
  dpr = info.pixelRatio || 1;
} else if (typeof document !== 'undefined') {
  canvas = document.createElement('canvas');
  document.body.style.margin = '0';
  document.body.appendChild(canvas);
  viewW = window.innerWidth;
  viewH = window.innerHeight;
  dpr = window.devicePixelRatio || 1;
}
canvas.width = viewW * dpr;
canvas.height = viewH * dpr;
if (canvas.style) {
  canvas.style.width = viewW + 'px';
  canvas.style.height = viewH + 'px';
}
const ctx = canvas.getContext('2d');
const scale = Math.min(viewW / W, viewH / H);
const offsetX = (viewW - W * scale) / 2;
const offsetY = (viewH - H * scale) / 2;

// ---------- 可选平台能力：登录 / 分享（失败静默） ----------
if (typeof tt !== 'undefined' && tt && tt.login) {
  try { tt.login({ success: function () {}, fail: function () {} }); } catch (e) {}
}
function shareGame() {
  if (typeof tt !== 'undefined' && tt && tt.shareAppMessage) {
    try {
      tt.shareAppMessage({
        title: '同色乘客上同色小火车，你能过第几关？',
        success: function () {},
        fail: function () {},
      });
      return;
    } catch (e) {}
  }
  toast('分享功能在抖音内可用');
}

// ---------- 存档与状态 ----------
const save = storage.get('passenger-train-save', { level: 1, maxLevel: 1, coins: 0, sfx: true, seenIntros: {} });
audio.setEnabled(save.sfx !== false);
let state = logic.createGame(save.level || 1);
let modal = null;          // {type, ...}
let toastMsg = '';
let toastUntil = 0;
let hintCol = -1;
let particles = [];
let hitAreas = [];
let adBusy = false;
let winRewardClaimed = false;
let winCoins = 0;

function persist() {
  save.level = state.level;
  save.maxLevel = Math.max(save.maxLevel || 1, state.level);
  storage.set('passenger-train-save', save);
}
function toast(msg) {
  toastMsg = msg;
  toastUntil = Date.now() + 2200;
}
function startLevel(level) {
  state = logic.createGame(level);
  hintCol = -1;
  winRewardClaimed = false;
  winCoins = 0;
  persist();
  const intro = state.spec.intro;
  if (intro && !save.seenIntros[level]) {
    save.seenIntros[level] = true;
    persist();
    modal = { type: 'intro', text: intro };
  } else {
    modal = null;
  }
}

// ---------- 广告流程 ----------
const PLACEMENT_LABEL = {
  revive: '复活并增加 1 个卡位',
  restart: '重新开始本关',
  clear: '清除队首一组乘客',
  shuffle: '打乱车辆顺序',
  hint: '获得一步提示',
  'double-coins': '金币翻倍',
};
function simulateAd(seconds, placement) {
  return new Promise(function (resolve) {
    modal = {
      type: 'sim-ad',
      placement: placement,
      endsAt: Date.now() + seconds * 1000,
      total: seconds,
      resolve: resolve,
    };
  });
}
function runAd(placement, onReward) {
  if (adBusy) return;
  adBusy = true;
  ads.showRewardedAd(placement, { onSimulate: simulateAd }).then(function (res) {
    adBusy = false;
    if (modal && modal.type === 'sim-ad') modal = null;
    if (res.rewarded) {
      audio.sfx.reward();
      onReward();
    } else if (res.error && !res.simulated) {
      toast('广告加载失败，请稍后再试');
    } else {
      toast('完整看完广告才能获得奖励哦');
    }
    checkEnd();
  });
}

// ---------- 游戏动作 ----------
function consumeEvents() {
  state.events.forEach(function (ev) {
    if (ev.type === 'dispatch') audio.sfx.dispatch();
    if (ev.type === 'board') {
      audio.sfx.board();
      spawnParticles(120 + ev.bay * 150, 430, logic.COLORS[ev.color].body, 3);
    }
    if (ev.type === 'depart') {
      audio.sfx.depart();
      spawnParticles(120 + ev.bay * 150, 400, '#f2c94c', 10);
    }
    if (ev.type === 'thaw-layer') {
      audio.sfx.thaw();
      toast(ev.layersLeft > 0 ? '融化一层冰！还剩 ' + ev.layersLeft + ' 层' : '冰全部融化，这一列可以派车啦');
    }
    if (ev.type === 'clear' || ev.type === 'shuffle' || ev.type === 'revive') audio.sfx.reward();
  });
  state.events = [];
}
function checkEnd() {
  consumeEvents();
  if (state.status === 'won' && !modal) {
    winCoins = 50 + state.level * 2;
    if (!winRewardClaimed) {
      save.coins = (save.coins || 0) + winCoins;
      winRewardClaimed = true;
      save.maxLevel = Math.max(save.maxLevel || 1, Math.min(100, state.level + 1));
      persist();
    }
    audio.sfx.win();
    modal = { type: 'win' };
  } else if (state.status === 'failed' && !modal) {
    audio.sfx.fail();
    modal = { type: 'fail' };
  }
}
function tapColumn(col) {
  const check = logic.canDispatch(state, col);
  if (!check.ok) {
    audio.sfx.blocked();
    if (check.reason === 'frozen') toast('这一列被冻住了，让相邻列开走 3 辆车融一层冰');
    else if (check.reason === 'locked') toast('锁定车：再驶离 ' + (state.columns[col][0].unlockAt - state.departed) + ' 辆车解锁');
    else if (check.reason === 'bays-full') toast('卡位满了，先让一辆车坐满发车');
    return;
  }
  hintCol = -1;
  logic.dispatch(state, col);
  checkEnd();
}
function useProp(kind) {
  if (state.status !== 'playing' && kind !== 'revive') return;
  runAd(kind, function () {
    if (kind === 'clear') logic.propClear(state);
    if (kind === 'shuffle') logic.propShuffle(state);
    if (kind === 'hint') {
      hintCol = logic.propHint(state);
      toast(hintCol >= 0 ? '提示：派第 ' + (hintCol + 1) + ' 列的车' : '暂时没有好走的车，试试清除或打乱');
    }
    if (kind === 'revive') {
      logic.propRevive(state);
      modal = null;
    }
  });
}
function confirmRestart() {
  modal = { type: 'confirm-restart' };
}
function doRestart() {
  modal = null;
  runAd('restart', function () { startLevel(state.level); });
}

// ---------- 绘制工具 ----------
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function text(str, x, y, size, color, align, bold) {
  ctx.fillStyle = color || '#4a5568';
  ctx.font = (bold ? 'bold ' : '') + size + 'px sans-serif';
  ctx.textAlign = align || 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}
function button(x, y, w, h, label, action, opts) {
  opts = opts || {};
  ctx.fillStyle = opts.fill || '#ffffff';
  rr(x, y, w, h, h / 2);
  ctx.fill();
  ctx.strokeStyle = opts.stroke || '#e2e8f0';
  ctx.lineWidth = 2;
  ctx.stroke();
  text(label, x + w / 2, y + h / 2, opts.size || 28, opts.color || '#4a5568', 'center', true);
  if (opts.adBadge) {
    ctx.fillStyle = '#f5a26b';
    rr(x + w - 58, y - 12, 62, 30, 15);
    ctx.fill();
    text('广告', x + w - 27, y + 3, 20, '#ffffff', 'center', true);
  }
  hitAreas.push({ x: x, y: y, w: w, h: h, action: action });
}
function spawnParticles(x, y, color, n) {
  for (let i = 0; i < n; i++) {
    particles.push({
      x: x + (Math.random() - 0.5) * 70,
      y: y + (Math.random() - 0.5) * 30,
      vx: (Math.random() - 0.5) * 1.6,
      vy: -1 - Math.random() * 1.6,
      life: 50 + Math.random() * 30,
      color: color,
      r: 4 + Math.random() * 5,
    });
  }
}

/** 统一小火车图标：所有车辆同一模板，只换颜色与座位徽标 */
function drawTrain(x, y, w, h, vehicle, opts) {
  opts = opts || {};
  const mystery = vehicle.mystery && !vehicle.revealed;
  const c = mystery
    ? { body: '#cbd5e0', dark: '#a0aec0', soft: '#edf2f7' }
    : logic.COLORS[vehicle.color];
  ctx.save();
  if (opts.alpha !== undefined) ctx.globalAlpha = opts.alpha;
  // 阴影
  ctx.fillStyle = 'rgba(0,0,0,0.08)';
  ctx.beginPath();
  ctx.ellipse(x + w / 2, y + h - 4, w * 0.42, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  // 车身
  ctx.fillStyle = c.body;
  rr(x, y + h * 0.22, w, h * 0.62, 26);
  ctx.fill();
  ctx.strokeStyle = c.dark;
  ctx.lineWidth = 3;
  ctx.stroke();
  // 车顶与烟囱
  ctx.fillStyle = c.dark;
  rr(x + w * 0.58, y + h * 0.06, w * 0.34, h * 0.24, 14);
  ctx.fill();
  rr(x + w * 0.12, y, w * 0.14, h * 0.26, 7);
  ctx.fill();
  // 车窗
  ctx.fillStyle = '#ffffff';
  rr(x + w * 0.63, y + h * 0.12, w * 0.24, h * 0.15, 8);
  ctx.fill();
  // 圆脸
  ctx.beginPath();
  ctx.arc(x + w * 0.36, y + h * 0.52, w * 0.21, 0, Math.PI * 2);
  ctx.fillStyle = '#fff7ed';
  ctx.fill();
  if (mystery) {
    text('?', x + w * 0.36, y + h * 0.53, w * 0.3, '#a0aec0', 'center', true);
  } else {
    ctx.fillStyle = '#3d4451';
    ctx.beginPath();
    ctx.arc(x + w * 0.29, y + h * 0.49, 4.5, 0, Math.PI * 2);
    ctx.arc(x + w * 0.43, y + h * 0.49, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#3d4451';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x + w * 0.36, y + h * 0.55, w * 0.07, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
    ctx.fillStyle = 'rgba(242,167,195,0.75)';
    ctx.beginPath();
    ctx.arc(x + w * 0.22, y + h * 0.58, 6, 0, Math.PI * 2);
    ctx.arc(x + w * 0.50, y + h * 0.58, 6, 0, Math.PI * 2);
    ctx.fill();
  }
  // 座位徽标
  ctx.fillStyle = '#ffffff';
  rr(x + w - 64, y + h * 0.30, 56, 32, 16);
  ctx.fill();
  ctx.strokeStyle = c.dark;
  ctx.lineWidth = 2;
  ctx.stroke();
  text(vehicle.filled + '/' + vehicle.capacity, x + w - 36, y + h * 0.30 + 17, 22, c.dark, 'center', true);
  // 车轮
  ctx.fillStyle = '#4a5568';
  [0.22, 0.52, 0.80].forEach(function (p) {
    ctx.beginPath();
    ctx.arc(x + w * p, y + h * 0.88, w * 0.075, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.arc(x + w * p, y + h * 0.88, w * 0.032, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#4a5568';
  });
  ctx.restore();
}

/** 可爱乘客：Q 版比例、腮红、发型随序号变化 */
function drawPassenger(x, y, r, colorId, idx, alpha) {
  const c = logic.COLORS[colorId];
  ctx.save();
  ctx.globalAlpha = alpha === undefined ? 1 : alpha;
  const bob = Math.sin(Date.now() / 500 + idx * 1.3) * 2;
  y += bob;
  // 身体（衣服颜色）
  ctx.fillStyle = c.body;
  rr(x - r * 0.72, y + r * 0.55, r * 1.44, r * 1.15, r * 0.55);
  ctx.fill();
  // 头
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = '#ffe3c2';
  ctx.fill();
  // 发型
  ctx.fillStyle = ['#6b4f35', '#3d4451', '#8a6d4b', '#54423a'][idx % 4];
  ctx.beginPath();
  ctx.arc(x, y - r * 0.18, r * 0.96, Math.PI * 1.02, Math.PI * 1.98);
  ctx.fill();
  if (idx % 3 === 0) { // 小揪揪
    ctx.beginPath();
    ctx.arc(x + r * 0.62, y - r * 0.82, r * 0.3, 0, Math.PI * 2);
    ctx.fill();
  }
  // 眼睛与腮红
  ctx.fillStyle = '#3d4451';
  ctx.beginPath();
  ctx.arc(x - r * 0.34, y + r * 0.08, r * 0.1, 0, Math.PI * 2);
  ctx.arc(x + r * 0.34, y + r * 0.08, r * 0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(242,167,195,0.8)';
  ctx.beginPath();
  ctx.arc(x - r * 0.58, y + r * 0.34, r * 0.17, 0, Math.PI * 2);
  ctx.arc(x + r * 0.58, y + r * 0.34, r * 0.17, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#3d4451';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(x, y + r * 0.28, r * 0.22, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();
  ctx.restore();
}

function draw() {
  hitAreas = [];
  ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * offsetX, dpr * offsetY);
  // 干净低饱和背景：淡天蓝到草绿
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#eef7fb');
  grad.addColorStop(0.55, '#f7fbf3');
  grad.addColorStop(1, '#e9f5e4');
  ctx.fillStyle = grad;
  ctx.fillRect(-offsetX / scale, -offsetY / scale, W + offsetX * 2 / scale, H + offsetY * 2 / scale);

  // 顶栏
  text('第 ' + state.level + ' 关', 90, 56, 34, '#3d4451', 'center', true);
  if (state.level > 1) button(18, 32, 48, 48, '‹', function () { startLevel(state.level - 1); }, { size: 34 });
  if (state.level < Math.min(100, save.maxLevel || 1)) button(150, 32, 48, 48, '›', function () { startLevel(state.level + 1); }, { size: 34 });
  text('🪙 ' + (save.coins || 0), 330, 56, 30, '#b7791f', 'center', true);
  button(470, 32, 76, 48, audio.isEnabled() ? '音效开' : '音效关', function () {
    audio.setEnabled(!audio.isEnabled());
    save.sfx = audio.isEnabled();
    persist();
  }, { size: 22 });
  button(556, 32, 76, 48, '分享', shareGame, { size: 24 });
  button(642, 32, 76, 48, '规则', function () { modal = { type: 'rules' }; }, { size: 24 });

  // 进度
  const remain = state.passengers.length - state.passengerIdx;
  text('还剩 ' + remain + ' 位乘客', W / 2, 118, 26, '#718096');
  ctx.fillStyle = '#e2e8f0';
  rr(90, 140, W - 180, 12, 6);
  ctx.fill();
  ctx.fillStyle = '#7fc98a';
  const ratio = state.totalPassengers ? state.passengerIdx / state.totalPassengers : 0;
  if (ratio > 0) { rr(90, 140, (W - 180) * ratio, 12, 6); ctx.fill(); }

  // 乘客队列：队首高亮，后面渐隐
  text('乘客排队（队首先上车）', 40, 196, 24, '#a0aec0', 'left');
  for (let i = 0; i < 10; i++) {
    const idx = state.passengerIdx + i;
    if (idx >= state.passengers.length) break;
    const x = 86 + i * 66;
    const y = 268;
    const r = i === 0 ? 34 : 27;
    if (i === 0) {
      ctx.strokeStyle = '#f5a26b';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(x, y + 12, 52, 0, Math.PI * 2);
      ctx.stroke();
    }
    drawPassenger(x, y, r, state.passengers[idx], idx, i < 4 ? 1 : Math.max(0.25, 1 - (i - 3) * 0.14));
  }

  // 卡位
  const bayCount = state.bays.length;
  const bayW = bayCount > 4 ? 132 : 156;
  const bayGap = (W - bayW * bayCount) / (bayCount + 1);
  for (let i = 0; i < bayCount; i++) {
    const x = bayGap + i * (bayW + bayGap);
    const y = 372;
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    rr(x, y, bayW, 150, 24);
    ctx.fill();
    ctx.strokeStyle = '#dbe7dd';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 7]);
    ctx.stroke();
    ctx.setLineDash([]);
    const v = state.bays[i];
    if (v) drawTrain(x + 6, y + 18, bayW - 12, 112, v);
    else text('卡位', x + bayW / 2, y + 76, 24, '#c3cfc6');
  }

  // 车辆队列 4 列
  const colW = 164;
  const colGap = (W - colW * 4) / 5;
  for (let c = 0; c < 4; c++) {
    const x = colGap + c * (colW + colGap);
    const y = 590;
    const col = state.columns[c];
    const frozen = state.frozen[c];
    const isFrozen = frozen && frozen.layers > 0;
    if (hintCol === c) {
      ctx.strokeStyle = '#f2c94c';
      ctx.lineWidth = 5;
      rr(x - 6, y - 10, colW + 12, 252, 28);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    rr(x, y, colW, 238, 24);
    ctx.fill();
    if (col.length === 0) {
      text('已发完', x + colW / 2, y + 112, 26, '#c3cfc6');
    } else {
      if (col[1]) drawTrain(x + 16, y + 96, colW - 32, 92, col[1], { alpha: 0.45 });
      drawTrain(x + 8, y + 16, colW - 16, 112, col[0]);
      text('还有 ' + col.length + ' 辆', x + colW / 2, y + 212, 24, '#718096');
      const head = col[0];
      if (logic.isLocked(state, head)) {
        ctx.fillStyle = 'rgba(61,68,81,0.55)';
        rr(x + 8, y + 16, colW - 16, 112, 24);
        ctx.fill();
        text('🔒 再驶离 ' + (head.unlockAt - state.departed) + ' 辆解锁', x + colW / 2, y + 72, 22, '#ffffff', 'center', true);
      }
    }
    if (isFrozen) {
      ctx.fillStyle = 'rgba(168,216,240,0.55)';
      rr(x, y, colW, 238, 24);
      ctx.fill();
      ctx.strokeStyle = 'rgba(125,179,239,0.9)';
      ctx.lineWidth = 3;
      ctx.stroke();
      // 裂纹随解冻进度增加
      ctx.strokeStyle = 'rgba(255,255,255,0.95)';
      ctx.lineWidth = 2.5;
      for (let k = 0; k < frozen.progress; k++) {
        ctx.beginPath();
        ctx.moveTo(x + 30 + k * 48, y + 24);
        ctx.lineTo(x + 52 + k * 48, y + 84);
        ctx.lineTo(x + 36 + k * 48, y + 138);
        ctx.stroke();
      }
      ctx.fillStyle = '#5f96d9';
      rr(x + colW / 2 - 78, y + 150, 156, 40, 20);
      ctx.fill();
      text('❄×' + frozen.layers + ' 解冻 ' + frozen.progress + '/3', x + colW / 2, y + 171, 23, '#ffffff', 'center', true);
    }
    (function (colIdx, hx, hy) {
      hitAreas.push({ x: hx, y: hy, w: colW, h: 238, action: function () { tapColumn(colIdx); } });
    })(c, x, y);
  }

  // 道具栏（全部看广告使用）
  const props = [
    { kind: 'clear', label: '清除' },
    { kind: 'shuffle', label: '打乱' },
    { kind: 'hint', label: '提示' },
  ];
  props.forEach(function (p, i) {
    button(40 + i * 176, 880, 156, 72, p.label, function () { useProp(p.kind); }, { adBadge: true, size: 30 });
  });
  button(568, 880, 142, 72, '重开', confirmRestart, { adBadge: true, size: 30 });

  text('抵制不良游戏，拒绝盗版游戏。注意自我保护，谨防受骗上当。', W / 2, 1010, 21, '#a8b8ab');
  text('适度游戏益脑，沉迷游戏伤身。合理安排时间，享受健康生活。', W / 2, 1042, 21, '#a8b8ab');
  if (!ads.hasRealAdUnit()) {
    text('（当前为模拟广告，填入真实广告位 ID 后生效）', W / 2, 1086, 20, '#c9b458');
  }

  // 粒子
  particles = particles.filter(function (p) { return p.life > 0; });
  particles.forEach(function (p) {
    p.x += p.vx; p.y += p.vy; p.life--;
    ctx.globalAlpha = Math.min(1, p.life / 40);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  });

  if (toastMsg && Date.now() < toastUntil) {
    ctx.fillStyle = 'rgba(61,68,81,0.88)';
    const tw = Math.min(680, toastMsg.length * 27 + 56);
    rr((W - tw) / 2, 1108, tw, 58, 29);
    ctx.fill();
    text(toastMsg, W / 2, 1138, 25, '#ffffff');
  }

  if (modal) drawModal();
}

function drawModal() {
  hitAreas = hitAreas.filter(function () { return false; }); // 弹窗期间屏蔽底层点击
  ctx.fillStyle = 'rgba(61,68,81,0.45)';
  ctx.fillRect(-offsetX / scale, -offsetY / scale, W + offsetX * 2 / scale, H + offsetY * 2 / scale);
  const mw = 560;
  const mh = modal.type === 'rules' ? 760 : 470;
  const x = (W - mw) / 2;
  const y = (H - mh) / 2 - 60;
  ctx.fillStyle = '#ffffff';
  rr(x, y, mw, mh, 36);
  ctx.fill();
  const cx = W / 2;

  if (modal.type === 'intro') {
    text('第 ' + state.level + ' 关', cx, y + 76, 40, '#3d4451', 'center', true);
    wrapText(modal.text, cx, y + 170, 470, 32, 46, '#4a5568');
    button(cx - 130, y + mh - 116, 260, 76, '开始', function () { modal = null; }, { fill: '#7fc98a', color: '#ffffff', stroke: '#7fc98a' });
  } else if (modal.type === 'rules') {
    text('玩法规则', cx, y + 64, 38, '#3d4451', 'center', true);
    const lines = [
      '· 乘客排队，只有队首能上同色车',
      '· 中间 4 个卡位，下方每列只能派队首车',
      '· 小火车 4/6/10 座，坐满自动发车',
      '· 卡位全满且队首无同色车 = 失败',
      '· 冻结列：相邻列开走 3 辆融一层冰',
      '· 神秘车派入卡位才揭晓颜色',
      '· 锁定车要等足够车辆驶离后解锁',
      '· 道具/复活/重开：看完广告获得',
      '· 难度阶梯：颜色 2→7 种，冰层 1→3 层',
    ];
    lines.forEach(function (line, i) {
      text(line, x + 52, y + 140 + i * 56, 27, '#4a5568', 'left');
    });
    button(cx - 130, y + mh - 116, 260, 76, '知道了', function () { modal = null; }, { fill: '#7fc98a', color: '#ffffff', stroke: '#7fc98a' });
  } else if (modal.type === 'confirm-restart') {
    text('重新开始本关？', cx, y + 84, 38, '#3d4451', 'center', true);
    wrapText('看完一段广告后，本关将重新开始。当前进度不会保留。', cx, y + 170, 450, 29, 44, '#718096');
    button(cx - 240, y + mh - 130, 220, 76, '取消', function () { modal = null; }, {});
    button(cx + 20, y + mh - 130, 220, 76, '看广告重开', doRestart, { fill: '#f5a26b', color: '#ffffff', stroke: '#f5a26b', size: 27 });
  } else if (modal.type === 'fail') {
    text('差一点点', cx, y + 80, 42, '#3d4451', 'center', true);
    wrapText('卡位满了，队首乘客没有同色车。看广告复活，增加 1 个卡位继续。', cx, y + 172, 460, 29, 44, '#718096');
    button(cx - 190, y + 268, 380, 78, '看广告复活', function () { useProp('revive'); }, { fill: '#7fc98a', color: '#ffffff', stroke: '#7fc98a' });
    button(cx - 190, y + 362, 380, 68, '看广告重开本关', confirmRestart, { size: 27 });
  } else if (modal.type === 'win') {
    text('过关啦 🎉', cx, y + 80, 44, '#3d4451', 'center', true);
    text('获得 🪙 ' + winCoins, cx, y + 158, 34, '#b7791f', 'center', true);
    if (state.level < 100) {
      button(cx - 190, y + 214, 380, 78, '下一关', function () { startLevel(state.level + 1); }, { fill: '#7fc98a', color: '#ffffff', stroke: '#7fc98a' });
    } else {
      text('100 关全部通关，你是调度大师！', cx, y + 240, 28, '#4a5568');
    }
    button(cx - 190, y + 308, 380, 68, '看广告金币翻倍', function () {
      runAd('double-coins', function () {
        save.coins = (save.coins || 0) + winCoins;
        persist();
        toast('金币已翻倍 +' + winCoins);
        modal = null;
        if (state.level < 100) startLevel(state.level + 1);
      });
    }, { size: 27 });
    button(cx - 190, y + 390, 380, 60, '再玩一次（看广告）', confirmRestart, { size: 25 });
  } else if (modal.type === 'sim-ad') {
    const left = Math.max(0, Math.ceil((modal.endsAt - Date.now()) / 1000));
    text('模拟广告', cx, y + 80, 40, '#3d4451', 'center', true);
    text(PLACEMENT_LABEL[modal.placement] || '获得奖励', cx, y + 146, 29, '#718096');
    text(String(left), cx, y + 252, 96, '#f5a26b', 'center', true);
    text('完整看完才获得奖励', cx, y + 332, 25, '#a0aec0');
    button(cx - 110, y + mh - 104, 220, 64, '提前关闭', function () {
      const resolve = modal.resolve;
      modal = null;
      resolve(false);
    }, { size: 26 });
    if (left <= 0) {
      const resolve = modal.resolve;
      modal = null;
      resolve(true);
    }
  }
}

function wrapText(str, cx, startY, maxWidth, size, lineHeight, color) {
  ctx.font = size + 'px sans-serif';
  const chars = str.split('');
  let line = '';
  let y = startY;
  chars.forEach(function (ch) {
    if (ctx.measureText(line + ch).width > maxWidth && line) {
      text(line, cx, y, size, color);
      line = ch;
      y += lineHeight;
    } else {
      line += ch;
    }
  });
  if (line) text(line, cx, y, size, color);
}

// ---------- 输入 ----------
function handleTap(clientX, clientY) {
  const x = (clientX - offsetX) / scale;
  const y = (clientY - offsetY) / scale;
  for (let i = hitAreas.length - 1; i >= 0; i--) {
    const a = hitAreas[i];
    if (x >= a.x && x <= a.x + a.w && y >= a.y && y <= a.y + a.h) {
      audio.sfx.tap();
      a.action();
      return;
    }
  }
}
if (typeof tt !== 'undefined' && tt && tt.onTouchStart) {
  tt.onTouchStart(function (e) {
    const t = e.touches && e.touches[0];
    if (t) handleTap(t.clientX, t.clientY);
  });
} else if (canvas.addEventListener) {
  canvas.addEventListener('click', function (e) { handleTap(e.clientX, e.clientY); });
  canvas.addEventListener('touchstart', function (e) {
    const t = e.touches && e.touches[0];
    if (t) handleTap(t.clientX, t.clientY);
  });
}

// ---------- 主循环 ----------
function loop() {
  draw();
  if (typeof requestAnimationFrame !== 'undefined') requestAnimationFrame(loop);
  else setTimeout(loop, 33);
}
startLevel(save.level || 1);
loop();
