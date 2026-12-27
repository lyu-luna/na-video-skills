'use strict';
/**
 * 激励视频广告层。
 * - 抖音环境 + 已填真实广告位 ID：调用 tt.createRewardedVideoAd，
 *   仅当 onClose 回调 isEnded=true（完整观看）才发奖励。
 * - 无广告位 ID / 非抖音环境：走模拟广告（由表现层弹倒计时），
 *   秒数由 config.SIMULATED_AD_SECONDS 控制，默认 30 秒。
 * - 广告加载失败：不发奖励，返回 {rewarded:false, error}，由表现层提示。
 */
var config = require('../config.js');

function hasRealAdUnit() {
  return config.ADS_ENABLED &&
    config.AD_UNIT_ID &&
    config.AD_UNIT_ID.indexOf('YOUR_') !== 0;
}

function isDouyin() {
  return typeof tt !== 'undefined' && tt && typeof tt.createRewardedVideoAd === 'function';
}

var adInstance = null;
var pendingResolve = null;

function getAdInstance() {
  if (adInstance) return adInstance;
  adInstance = tt.createRewardedVideoAd({ adUnitId: config.AD_UNIT_ID });
  adInstance.onClose(function (res) {
    var resolve = pendingResolve;
    pendingResolve = null;
    if (resolve) resolve({ rewarded: !!(res && res.isEnded), simulated: false });
  });
  adInstance.onError(function (err) {
    var resolve = pendingResolve;
    pendingResolve = null;
    if (resolve) resolve({ rewarded: false, simulated: false, error: err });
  });
  return adInstance;
}

/**
 * @param {string} placement 广告点位：revive/restart/clear/shuffle/hint/double-coins
 * @param {object} hooks { onSimulate(seconds, placement) => Promise<boolean> }
 * @returns {Promise<{rewarded:boolean, simulated:boolean, error?:any}>}
 */
function showRewardedAd(placement, hooks) {
  hooks = hooks || {};
  if (!config.ADS_ENABLED) {
    return Promise.resolve({ rewarded: true, simulated: true, disabled: true });
  }
  if (isDouyin() && hasRealAdUnit()) {
    return new Promise(function (resolve) {
      pendingResolve = resolve;
      var ad = getAdInstance();
      ad.show().catch(function () {
        // 未预加载时先 load 再 show（弱网重试一次）
        ad.load().then(function () { return ad.show(); }).catch(function (err) {
          if (pendingResolve === resolve) pendingResolve = null;
          resolve({ rewarded: false, simulated: false, error: err });
        });
      });
    });
  }
  // 模拟广告：表现层负责倒计时 UI，完整看完才 resolve(true)
  if (typeof hooks.onSimulate === 'function') {
    return hooks.onSimulate(config.SIMULATED_AD_SECONDS, placement)
      .then(function (finished) {
        return { rewarded: !!finished, simulated: true };
      });
  }
  return Promise.resolve({ rewarded: false, simulated: true, error: 'no-simulate-ui' });
}

module.exports = {
  showRewardedAd: showRewardedAd,
  hasRealAdUnit: hasRealAdUnit,
  isDouyin: isDouyin,
};
