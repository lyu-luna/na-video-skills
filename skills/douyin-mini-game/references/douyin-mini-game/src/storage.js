'use strict';
/** 存档：抖音 tt.setStorageSync/getStorageSync，浏览器降级 localStorage，Node 降级内存。 */
var memory = {};

function set(key, value) {
  try {
    if (typeof tt !== 'undefined' && tt && tt.setStorageSync) {
      tt.setStorageSync(key, value);
      return;
    }
  } catch (e) { /* fall through */ }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, JSON.stringify(value));
      return;
    }
  } catch (e) { /* fall through */ }
  memory[key] = value;
}

function get(key, fallback) {
  try {
    if (typeof tt !== 'undefined' && tt && tt.getStorageSync) {
      var v = tt.getStorageSync(key);
      return (v === '' || v === undefined || v === null) ? fallback : v;
    }
  } catch (e) { /* fall through */ }
  try {
    if (typeof localStorage !== 'undefined') {
      var raw = localStorage.getItem(key);
      return raw === null ? fallback : JSON.parse(raw);
    }
  } catch (e) { /* fall through */ }
  return key in memory ? memory[key] : fallback;
}

module.exports = { set: set, get: get };
