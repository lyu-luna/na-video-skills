'use strict';
/**
 * 仅特效音，无背景音乐。用 WebAudio 合成短音效，无音频文件、包体小。
 * 抖音环境尝试 tt.createWebAudioContext，浏览器用 AudioContext，
 * 都不可用时静默失败，绝不影响游戏。
 */
var ctx = null;
var enabled = true;

function ensureCtx() {
  if (ctx) return ctx;
  try {
    if (typeof tt !== 'undefined' && tt && tt.createWebAudioContext) {
      ctx = tt.createWebAudioContext();
    } else if (typeof AudioContext !== 'undefined') {
      ctx = new AudioContext();
    } else if (typeof webkitAudioContext !== 'undefined') {
      ctx = new webkitAudioContext();
    }
  } catch (e) { ctx = null; }
  return ctx;
}

function tone(freq, dur, type, gainValue, delay) {
  if (!enabled) return;
  var ac = ensureCtx();
  if (!ac) return;
  try {
    if (ac.state === 'suspended' && ac.resume) ac.resume();
    var t0 = ac.currentTime + (delay || 0);
    var osc = ac.createOscillator();
    var gain = ac.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    gain.gain.setValueAtTime(gainValue || 0.08, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  } catch (e) { /* 静默 */ }
}

var sfx = {
  tap: function () { tone(660, 0.07, 'sine', 0.05); },
  dispatch: function () { tone(440, 0.1, 'triangle', 0.07); tone(587, 0.12, 'triangle', 0.06, 0.06); },
  board: function () { tone(880, 0.06, 'sine', 0.04); },
  depart: function () { tone(784, 0.16, 'triangle', 0.08); tone(1047, 0.2, 'triangle', 0.07, 0.1); },
  thaw: function () { tone(1568, 0.12, 'sine', 0.05); tone(2093, 0.14, 'sine', 0.04, 0.07); },
  blocked: function () { tone(220, 0.12, 'sine', 0.06); },
  win: function () { [523, 659, 784, 1047].forEach(function (f, i) { tone(f, 0.22, 'triangle', 0.08, i * 0.12); }); },
  fail: function () { tone(392, 0.2, 'sine', 0.06); tone(330, 0.28, 'sine', 0.06, 0.16); },
  reward: function () { tone(1047, 0.12, 'sine', 0.07); tone(1319, 0.16, 'sine', 0.07, 0.09); },
};

module.exports = {
  sfx: sfx,
  setEnabled: function (v) { enabled = !!v; },
  isEnabled: function () { return enabled; },
};
