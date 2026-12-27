// ===== 上线前只需要改这里 =====
// 1) AD_UNIT_ID: 在抖音小游戏后台「商业化 -> 流量主 -> 广告管理」
//    创建激励视频广告位后，把广告位 ID 填到这里。
//    留空或保持占位值时，游戏内走模拟广告，不产生真实收入。
// 2) AppID 不写在这里，写在 project.config.json 的 appid 字段。
module.exports = {
  AD_UNIT_ID: 'YOUR_REWARDED_VIDEO_AD_UNIT_ID',
  // 模拟广告秒数（无真实广告位时使用）。正式体验为 30 秒；
  // 自己测试时可临时改成 3，提审前改回 30 或填好真实广告位 ID。
  SIMULATED_AD_SECONDS: 30,
  // 是否启用广告总开关（关掉后所有广告点位直接发奖励，仅供调试）
  ADS_ENABLED: true,
};
