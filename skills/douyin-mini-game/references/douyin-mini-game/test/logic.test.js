'use strict';
/** 无头逻辑测试：node test/logic.test.js */
const assert = require('assert');
const logic = require('../src/logic.js');

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log('ok - ' + name);
}

// 1) 全部 100 关：按生成器规划的派车顺序模拟，必须通关
check('100 levels solvable via planned solution', function () {
  for (let level = 1; level <= 100; level++) {
    const gen = logic.generateLevel(level);
    const state = logic.createGame(level);
    assert.strictEqual(state.passengers.length, gen.passengers.length);
    gen.solution.forEach(function (col) {
      const res = logic.dispatch(state, col);
      assert.ok(res.ok, 'level ' + level + ' dispatch col ' + col + ' failed: ' + res.reason);
    });
    assert.strictEqual(state.status, 'won', 'level ' + level + ' not won, idx=' + state.passengerIdx + '/' + state.passengers.length);
    assert.strictEqual(state.passengerIdx, state.passengers.length);
  }
});

// 2) 难度阶梯关键节点
check('difficulty ladder milestones', function () {
  assert.strictEqual(logic.levelSpec(1).colors, 2);
  assert.strictEqual(logic.levelSpec(2).colors, 3);
  const s3 = logic.levelSpec(3);
  assert.strictEqual(s3.colors, 4);
  assert.strictEqual(s3.rows, 10);
  assert.strictEqual(logic.levelSpec(6).colors, 5);
  assert.ok(logic.levelSpec(8).capacities.indexOf(6) !== -1);
  assert.strictEqual(logic.levelSpec(11).frozen.length, 1);
  assert.strictEqual(logic.levelSpec(11).frozen[0].layers, 1);
  assert.strictEqual(logic.levelSpec(16).colors, 6);
  assert.ok(logic.levelSpec(21).capacities.indexOf(10) !== -1);
  assert.strictEqual(logic.levelSpec(26).frozen[0].layers, 2);
  assert.ok(logic.levelSpec(31).mysteryRate > 0);
  assert.strictEqual(logic.levelSpec(36).colors, 7);
  assert.ok(logic.levelSpec(41).lockedRate > 0);
  assert.strictEqual(logic.levelSpec(51).frozen.length, 2);
  assert.ok(logic.levelSpec(61).frozen.every(function (f) { return f.layers === 2; }));
  assert.ok(logic.levelSpec(81).frozen.every(function (f) { return f.layers === 3; }));
  // 冻结列不相邻、至少 2 列初始可用
  for (let level = 11; level <= 100; level++) {
    const frozen = logic.levelSpec(level).frozen;
    assert.ok(4 - frozen.length >= 2, 'level ' + level + ' too many frozen');
    if (frozen.length === 2) {
      assert.ok(Math.abs(frozen[0].col - frozen[1].col) > 1, 'level ' + level + ' frozen adjacent');
    }
  }
  // 第 3 关总量：4 列 x 10 辆 x 4 座 = 160 名乘客
  assert.strictEqual(logic.createGame(3).totalPassengers, 160);
});

// 3) 冻结列规则：不能派车；相邻列驶离 3 辆融一层
check('frozen column thaw rule', function () {
  const state = logic.createGame(11);
  const frozenCol = state.spec.frozen[0].col;
  assert.strictEqual(logic.canDispatch(state, frozenCol).reason, 'frozen');
  assert.strictEqual(logic.dispatch(state, frozenCol).ok, false);
  // 构造相邻列车辆满员驶离：直接模拟 3 次相邻驶离的解冻结算
  const adj = frozenCol === 0 ? 1 : frozenCol - 1;
  for (let i = 0; i < 3; i++) {
    state.bays[0] = { id: 9000 + i, color: 0, capacity: 1, filled: 0, originCol: adj, mystery: false, revealed: true, unlockAt: 0 };
    state.passengers[state.passengerIdx] = 0;
    logic.processBoarding(state);
  }
  assert.strictEqual(state.frozen[frozenCol].layers, 0, 'one layer should melt after 3 adjacent departures');
  assert.strictEqual(state.frozen[frozenCol].progress, 0);
});

// 4) 失败与复活：卡位全满且队首无同色车 -> failed；复活 +1 卡位 -> playing
check('fail and revive', function () {
  const state = logic.createGame(3);
  const front = logic.frontPassenger(state);
  const other = (front + 1) % state.spec.colors;
  state.bays = [0, 1, 2, 3].map(function (i) {
    return { id: 8000 + i, color: other, capacity: 4, filled: 1, originCol: 0, mystery: false, revealed: true, unlockAt: 0 };
  });
  logic.processBoarding(state);
  assert.strictEqual(state.status, 'failed');
  logic.propRevive(state);
  assert.strictEqual(state.bays.length, 5);
  assert.strictEqual(state.status, 'playing');
});

// 5) 道具：清除队首组、打乱不丢车、提示返回可派列
check('props clear/shuffle/hint', function () {
  const state = logic.createGame(5);
  const before = state.passengerIdx;
  const cleared = logic.propClear(state);
  assert.ok(cleared >= 1 && cleared <= 6);
  assert.ok(state.passengerIdx >= before + cleared);
  const vehicleCount = state.columns.reduce(function (n, c) { return n + c.length; }, 0);
  logic.propShuffle(state, function () { return 0.42; });
  assert.strictEqual(state.columns.reduce(function (n, c) { return n + c.length; }, 0), vehicleCount);
  const hint = logic.propHint(state);
  assert.ok(hint === -1 || logic.canDispatch(state, hint).ok);
});

// 6) 神秘车与锁定车在后期关卡确实出现
check('mystery and locked vehicles appear', function () {
  let mystery = 0;
  let locked = 0;
  for (let level = 41; level <= 100; level++) {
    logic.generateLevel(level).columns.forEach(function (col) {
      col.forEach(function (v) {
        if (v.mystery) mystery++;
        if (v.unlockAt > 0) locked++;
      });
    });
  }
  assert.ok(mystery > 0, 'no mystery vehicles');
  assert.ok(locked > 0, 'no locked vehicles');
});

console.log('\nAll ' + passed + ' test groups passed.');
