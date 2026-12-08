/* 运行在 /ditu/ 主世界的轻量只读监听桥：被动读取安居客自身列表接口返回的面积字段，零额外请求 */
(() => {
  'use strict';

  if (window.__AJK_DITU_BRIDGE_INSTALLED__) return;
  window.__AJK_DITU_BRIDGE_INSTALLED__ = true;

  const ID_KEYS = ['prop_id', 'propId', 'propid', 'house_id', 'houseId', 'info_id', 'infoId', 'id'];
  const AREA_KEYS = ['area', 'acreage', 'house_area', 'houseArea', 'area_num', 'areaNum', 'room_area', 'roomArea', 'mianji', 'build_area'];

  function parseNumericArea(val) {
    if (val === null || val === undefined || val === '') return null;
    const m = String(val).match(/(\d+(?:\.\d+)?)/);
    if (!m) return null;
    const n = Number(m[1]);
    return Number.isFinite(n) && n >= 5 && n <= 2000 ? Math.round(n * 10) / 10 : null;
  }

  function extractAreasFromJson(data) {
    const map = {};
    let count = 0;

    function walk(node, depth) {
      if (!node || typeof node !== 'object' || depth > 7) return;
      if (Array.isArray(node)) {
        for (let i = 0; i < node.length; i++) {
          walk(node[i], depth + 1);
        }
        return;
      }

      let foundId = '';
      for (const k of ID_KEYS) {
        if (node[k] !== undefined && node[k] !== null) {
          const s = String(node[k]).trim();
          if (/^\d{6,14}$/.test(s)) {
            foundId = s;
            break;
          }
        }
      }

      if (foundId) {
        for (const ak of AREA_KEYS) {
          if (node[ak] !== undefined && node[ak] !== null) {
            const areaVal = parseNumericArea(node[ak]);
            if (areaVal !== null) {
              map[foundId] = areaVal;
              count++;
              break;
            }
          }
        }
      }

      for (const key of Object.keys(node)) {
        const val = node[key];
        if (val && typeof val === 'object') {
          walk(val, depth + 1);
        }
      }
    }

    walk(data, 0);
    return count > 0 ? map : null;
  }

  function inspectTextResponse(text) {
    if (!text || typeof text !== 'string' || text.length < 20) return;
    if (!/area|acreage|mianji|prop_id|propId|propid|house_id/i.test(text)) return;

    let jsonStr = text.trim();
    // 兼容 JSONP 响应格式 callback({...})
    if (!jsonStr.startsWith('{') && !jsonStr.startsWith('[')) {
      const start = jsonStr.indexOf('(');
      const end = jsonStr.lastIndexOf(')');
      if (start > 0 && end > start) {
        jsonStr = jsonStr.slice(start + 1, end).trim();
      }
    }
    if (!jsonStr.startsWith('{') && !jsonStr.startsWith('[')) return;

    try {
      const parsed = JSON.parse(jsonStr);
      const areas = extractAreasFromJson(parsed);
      if (areas) {
        window.postMessage({ source: 'ajk-ditu-bridge', type: 'HOUSE_AREAS', areas }, '*');
      }
    } catch (_) {
      // 非 JSON 忽略
    }
  }

  // 被动监听 XHR 响应
  const origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function (...args) {
    this.addEventListener('load', function () {
      try {
        if (this.responseType === '' || this.responseType === 'text') {
          inspectTextResponse(this.responseText);
        } else if (this.responseType === 'json' && this.response) {
          const areas = extractAreasFromJson(this.response);
          if (areas) {
            window.postMessage({ source: 'ajk-ditu-bridge', type: 'HOUSE_AREAS', areas }, '*');
          }
        }
      } catch (_) {
        // 绝不影响页面原有逻辑
      }
    });
    return origSend.apply(this, args);
  };

  // 被动监听 fetch 响应
  if (typeof window.fetch === 'function') {
    const origFetch = window.fetch;
    window.fetch = function (...args) {
      const promise = origFetch.apply(this, args);
      promise
        .then((resp) => {
          try {
            if (!resp || !resp.ok) return;
            const ct = (resp.headers && resp.headers.get('content-type')) || '';
            if (!/json|javascript|text/i.test(ct)) return;
            resp.clone().text().then(inspectTextResponse).catch(() => {});
          } catch (_) {
            // 忽略
          }
        })
        .catch(() => {});
      return promise;
    };
  }
})();
