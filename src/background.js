/* 安居客看房标记助手 - 后台新房定时监控 & 商圈/地铁实时加载 Service Worker */

if (typeof importScripts === 'function') {
  importScripts('sz-catalog.js', 'storage.js');
}

((globalScope) => {
  'use strict';

  const Store = globalScope.AJKMarkerStorage;
  const ALARM_NAME = 'ajk-watch-heartbeat';
  const GEO_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 天
  const NOTIF_URL_MAP = new Map();
  let isCheckingBatch = false;

  function decodeHtmlEntities(str) {
    if (!str) return '';
    return str
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)))
      .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
  }

  function stripHtmlTags(html) {
    if (!html) return '';
    return decodeHtmlEntities(html.replace(/<[^>]+>/g, ' '))
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * 检测响应是否为安居客验证码/安全验证页（绝不绕过，直接提示用户手动验证）
   */
  function isCaptchaResponse(html, finalUrl = '', statusCode = 200) {
    if (statusCode === 403 || statusCode === 429) return true;
    if (/captcha|antispider|verify|callback\.58\.com/i.test(finalUrl)) return true;

    const hasNormalDom = /zu-itemmod|sub-items|elems-l/i.test(html);
    if (hasNormalDom) return false;

    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const pageTitle = titleMatch ? stripHtmlTags(titleMatch[1]) : '';
    if (/验证|安全校验|访问过于频繁|antispider|captcha/i.test(pageTitle)) {
      return true;
    }
    if (/请输入验证码|滑动完成拼图|安全验证|访问验证|ISDCaptcha/i.test(html)) {
      return true;
    }
    return false;
  }

  /**
   * 按 div 嵌套深度准确提取指定 class 的 div 内部 HTML
   */
  function extractDivInnerHtmlByClass(html, classKeyword) {
    const openRe = new RegExp(`<div\\b[^>]*class="[^"]*\\b${classKeyword}\\b[^"]*"[^>]*>`, 'i');
    const match = openRe.exec(html);
    if (!match) return '';
    const startIdx = match.index + match[0].length;
    let depth = 1;
    const tagRe = /<\/?div\b[^>]*>/gi;
    tagRe.lastIndex = startIdx;
    let t;
    while ((t = tagRe.exec(html))) {
      if (t[0].startsWith('</')) {
        depth--;
        if (depth === 0) {
          return html.slice(startIdx, t.index);
        }
      } else if (!t[0].endsWith('/>')) {
        depth++;
      }
    }
    return html.slice(startIdx, startIdx + 12000);
  }

  /**
   * 提取一段 HTML 中所有的 <a href="...">文本</a>
   */
  function extractLinks(fragment, baseOrigin) {
    const links = [];
    const re = /<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
    let m;
    while ((m = re.exec(fragment))) {
      const href = decodeHtmlEntities(m[1]).trim();
      const label = stripHtmlTags(m[2]);
      if (!href || !label || href.startsWith('javascript:') || href === '#') continue;
      let absUrl = '';
      try {
        absUrl = new URL(href, baseOrigin).href;
      } catch (_) {
        continue;
      }
      links.push({ label, href: absUrl });
    }
    return links;
  }

  /**
   * 从安居客区域页 HTML 中解析二级商圈列表（精准定位 .sub-items.sub-level2）
   */
  function parseSubAreasHtml(html, baseOrigin, parentSlug = '') {
    const block =
      extractDivInnerHtmlByClass(html, 'sub-level2') ||
      extractDivInnerHtmlByClass(html, 'sub-items');
    if (!block) return [];

    const rawLinks = extractLinks(block, baseOrigin);
    const items = [];
    const seen = new Set();

    for (const item of rawLinks) {
      if (item.label === '全部' || item.label === '不限') continue;
      const baseUrl = Store.stripFiltersFromLocationUrl(item.href, baseOrigin);
      const parsed = Store.parseFilterUrl(baseUrl, baseOrigin);
      if (parsed.channel !== 'fangyuan') continue;
      const slug = parsed.locationSegments.join('/');
      if (!slug || (parentSlug && slug.toLowerCase() === parentSlug.toLowerCase())) continue;
      if (seen.has(baseUrl)) continue;
      seen.add(baseUrl);
      items.push({
        label: item.label,
        slug,
        baseUrl,
      });
    }
    return items;
  }

  /**
   * 从安居客地铁总页（/ditie/）解析所有地铁线路（精准定位 .sub-items.sub-level1）
   */
  function parseSubwayLinesHtml(html, baseOrigin) {
    const filterZone =
      extractDivInnerHtmlByClass(html, 'sub-level1') ||
      extractDivInnerHtmlByClass(html, 'items-list') ||
      html.slice(0, 45000);

    const rawLinks = extractLinks(filterZone, baseOrigin);
    const items = [];
    const seen = new Set();

    for (const item of rawLinks) {
      if (item.label === '全部' || item.label === '不限') continue;
      const parsed = Store.parseFilterUrl(item.href, baseOrigin);
      if (!parsed.isSubway || !parsed.subwayLineCode || parsed.subwayStationCode) continue;
      const baseUrl = `${parsed.origin}/ditie/${parsed.subwayLineCode}/`;
      if (seen.has(baseUrl)) continue;
      seen.add(baseUrl);
      items.push({
        label: item.label,
        code: parsed.subwayLineCode,
        baseUrl,
      });
    }
    return items;
  }

  /**
   * 从某条地铁线页面 HTML 中解析该线路的所有地铁站（精准定位 .sub-items.sub-level2）
   */
  function parseSubwayStationsHtml(html, baseOrigin, lineBaseUrl = '') {
    const block =
      extractDivInnerHtmlByClass(html, 'sub-level2') ||
      extractDivInnerHtmlByClass(html, 'sub-items');
    if (!block) return [];

    const rawLinks = extractLinks(block, baseOrigin);
    const cleanLineBase = lineBaseUrl ? Store.stripFiltersFromLocationUrl(lineBaseUrl, baseOrigin) : '';
    const items = [];
    const seen = new Set();

    for (const item of rawLinks) {
      if (item.label === '全部' || item.label === '不限') continue;
      const parsed = Store.parseFilterUrl(item.href, baseOrigin);
      if (!parsed.isSubway || !parsed.subwayStationCode) continue;
      const baseUrl = Store.stripFiltersFromLocationUrl(item.href, baseOrigin);
      if (!baseUrl || (cleanLineBase && baseUrl === cleanLineBase)) continue;
      if (seen.has(baseUrl)) continue;
      seen.add(baseUrl);
      items.push({
        label: item.label,
        code: parsed.subwayStationCode,
        lineCode: parsed.subwayLineCode,
        baseUrl,
      });
    }
    return items;
  }

  /**
   * 按 div 嵌套深度准确提取指定 id 的 div 内部 HTML
   */
  function extractDivInnerHtmlById(html, idValue) {
    const openRe = new RegExp(`<div\\b[^>]*id="${idValue}"[^>]*>`, 'i');
    const match = openRe.exec(html);
    if (!match) return '';
    const startIdx = match.index + match[0].length;
    let depth = 1;
    const tagRe = /<\/?div\b[^>]*>/gi;
    tagRe.lastIndex = startIdx;
    let t;
    while ((t = tagRe.exec(html))) {
      if (t[0].startsWith('</')) {
        depth--;
        if (depth === 0) {
          return html.slice(startIdx, t.index);
        }
      } else if (!t[0].endsWith('/>')) {
        depth++;
      }
    }
    return html.slice(startIdx);
  }

  /**
   * 仅截取真实搜索结果区域（严格限定在 #list-content 内，并在分页栏与「为您推荐/周边推荐/猜你喜欢」处截断）
   * 避免安居客在结果较少时追加的周边/不符条件推荐房源或侧边栏广告混入盯盘结果
   */
  function extractRealResultsHtml(html) {
    if (!html || typeof html !== 'string') return '';

    // 1. 严格提取 #list-content 内部 HTML，绝不越界到侧边栏或页脚推荐区
    let section = extractDivInnerHtmlById(html, 'list-content') || html;

    // 2. 在分页栏或任何「推荐/猜你喜欢/周边/无结果」标记处立即截断
    const cutoffPatterns = [
      /<div\b[^>]*class="[^"]*(?:multi-page|page-content|recommend|guess-like|like-list|like-house|rec-list|rec-wrap|nearby-rec|no-result|not-found|zu-recommend|other-house)[^"]*"/i,
      /<div\b[^>]*id="[^"]*(?:recommend|guess|like-house|rec-box)[^"]*"/i,
      /(?:为您推荐|猜你喜欢|周边推荐|周边房源|推荐房源|精选推荐|相似房源|热推房源|没有找到符合|暂无符合条件)/,
    ];

    let earliestCut = section.length;
    for (const re of cutoffPatterns) {
      const m = re.exec(section);
      if (m && m.index < earliestCut) {
        earliestCut = m.index;
      }
    }

    return section.slice(0, earliestCut);
  }

  /**
   * 从卡片详情文本与标题中推断几室（roomCount）与租房类型（整租/合租）
   */
  function parseCardSpecs(chunk, title) {
    // 1. 解析 <p class="details-item ..."> 中的户型（如 3室1厅）与整租/合租标签
    const pMatches = chunk.match(/<p\b[^>]*class="[^"]*details-item[^"]*"[^>]*>[\s\S]*?<\/p>/gi) || [];
    const detailsText = pMatches.map((p) => stripHtmlTags(p)).join(' | ');

    let roomCount = null;
    let roomText = '';

    // 优先从详情行解析明文数字（排除私用区字体加密字符）
    if (detailsText && !/[\uE000-\uF8FF]/.test(detailsText)) {
      const dm = detailsText.match(/(\d+)\s*室(?:\s*(\d+)\s*厅)?/);
      if (dm) {
        roomCount = Number(dm[1]);
        roomText = dm[2] ? `${dm[1]}室${dm[2]}厅` : `${dm[1]}室`;
      }
    }

    // 若详情行未解析出（例如字体加密），回退从标题解析明确的几室/几房
    const cnNumMap = { 一: 1, 两: 2, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8 };
    if (roomCount === null && title) {
      const titleNumMatch = title.match(/([1-9])\s*[室房居](?:\s*([0-9])\s*厅)?/);
      if (titleNumMatch) {
        roomCount = Number(titleNumMatch[1]);
        roomText = titleNumMatch[2] ? `${titleNumMatch[1]}室${titleNumMatch[2]}厅` : `${titleNumMatch[1]}室`;
      } else {
        const titleCnMatch = title.match(/([一两二三四五六])[室房居]/);
        if (titleCnMatch && cnNumMap[titleCnMatch[1]]) {
          roomCount = cnNumMap[titleCnMatch[1]];
          roomText = `${roomCount}室`;
        } else if (/单间|单房|一居|开间/.test(title)) {
          roomCount = 1;
          roomText = '1室';
        }
      }
    }

    // 解析整租 / 合租
    let rentType = '';
    if (/整租/.test(detailsText)) {
      rentType = 'x1';
    } else if (/合租|单间/.test(detailsText)) {
      rentType = 'x2';
    } else if (/合租|单间|主卧出租|次卧出租/.test(title)) {
      rentType = 'x2';
    } else if (/整租/.test(title)) {
      rentType = 'x1';
    }

    // 解析面积（优先从明文详情行解析，回退到标题中的 XX平 / XX㎡）
    let areaNum = null;
    if (detailsText && !/[\uE000-\uF8FF]/.test(detailsText)) {
      areaNum = Store.parseAreaFromText(detailsText);
    }
    if (areaNum === null && title) {
      areaNum = Store.parseAreaFromText(title);
    }
    const areaText = areaNum !== null ? `${areaNum}㎡` : '';

    return {
      roomCount,
      roomText,
      rentType,
      areaNum,
      areaText,
      detailsText,
    };
  }

  /**
   * 从安居客租房列表 HTML 解析真实房源卡片列表（自动排除推荐/广告区）
   */
  function parseAnjukeListingsHtml(html, baseUrl = 'https://sz.zu.anjuke.com') {
    if (!html || typeof html !== 'string') return [];

    let origin = 'https://sz.zu.anjuke.com';
    try {
      origin = new URL(baseUrl).origin;
    } catch (_) {
      // 保留默认
    }

    const cleanHtml = extractRealResultsHtml(html);
    const parts = cleanHtml.split(/<div\b[^>]*class="[^"]*zu-itemmod[^"]*"/i);
    const results = [];
    const seen = new Set();

    for (let i = 1; i < parts.length; i++) {
      const chunk = parts[i].slice(0, 4500);

      // 过滤带推广/广告/推荐标记的卡片
      if (/\bdata-recommend="1"|\bclass="[^"]*(?:rec-item|ad-item|tuiguang)[^"]*"/i.test(chunk.slice(0, 300))) {
        continue;
      }

      const linkAttrMatch = chunk.match(/^[^>]*\blink="([^"]+)"/i);
      const hrefMatch = chunk.match(/href="([^"]*\/(?:fangyuan|gongyu)\/[^"]+)"/i);
      const rawUrl = (linkAttrMatch && decodeHtmlEntities(linkAttrMatch[1])) ||
        (hrefMatch && decodeHtmlEntities(hrefMatch[1])) || '';

      const houseId = Store.extractHouseIdFromUrl(rawUrl);
      if (!houseId || seen.has(houseId)) continue;
      seen.add(houseId);

      let title = '';
      const h3Match = chunk.match(/<h3\b[^>]*>([\s\S]*?)<\/h3>/i);
      if (h3Match) {
        const aTitleAttr = h3Match[1].match(/\btitle="([^"]+)"/i);
        const aInner = h3Match[1].match(/<a\b[^>]*>([\s\S]*?)<\/a>/i);
        if (aTitleAttr && aTitleAttr[1].trim()) {
          title = decodeHtmlEntities(aTitleAttr[1]).replace(/\s+/g, ' ').trim();
        } else if (aInner) {
          title = stripHtmlTags(aInner[1]);
        } else {
          title = stripHtmlTags(h3Match[1]);
        }
      }

      // 无真实标题的残缺卡片（如侧边小挂件/广告占位）直接丢弃
      if (!title || title.length < 2) continue;

      let price = '';
      let priceNum = null;
      const sideMatch = chunk.match(/class="[^"]*zu-side[^"]*"[\s\S]*?<strong[^>]*>([\s\S]*?)<\/strong>/i);
      if (sideMatch) {
        const rawPrice = stripHtmlTags(sideMatch[1]);
        if (rawPrice && !/[\uE000-\uF8FF]/.test(rawPrice)) {
          const numMatch = rawPrice.match(/\d+/);
          if (numMatch) {
            priceNum = Number(numMatch[0]);
            price = `${priceNum}元/月`;
          }
        }
      }

      let community = '';
      const addrMatch = chunk.match(/<address\b[^>]*>([\s\S]*?)<\/address>/i);
      if (addrMatch) {
        community = stripHtmlTags(addrMatch[1]);
      }

      const specs = parseCardSpecs(chunk, title);

      results.push({
        id: houseId,
        title,
        price,
        priceNum,
        community,
        roomCount: specs.roomCount,
        roomText: specs.roomText,
        rentType: specs.rentType,
        areaNum: specs.areaNum,
        areaText: specs.areaText,
        url: Store.normalizeHouseUrl(rawUrl, origin),
      });
    }

    return results;
  }

  function matchesPriceFilter(item, watch) {
    if (item.priceNum === null || !Number.isFinite(item.priceNum) || item.priceNum < 100) {
      return true;
    }
    let minStr = watch.minPrice !== undefined ? String(watch.minPrice).trim() : '';
    let maxStr = watch.maxPrice !== undefined ? String(watch.maxPrice).trim() : '';
    if (!minStr && !maxStr && watch.rentPreset) {
      const preset = (Store.RENT_PRESETS || []).find((p) => p.token === watch.rentPreset);
      if (preset) {
        minStr = preset.minPrice || '';
        maxStr = preset.maxPrice || '';
      }
    }
    const min = minStr !== '' ? Number(minStr) : null;
    const max = maxStr !== '' ? Number(maxStr) : null;
    if (min !== null && Number.isFinite(min) && item.priceNum < min) return false;
    if (max !== null && Number.isFinite(max) && item.priceNum > max) return false;
    return true;
  }

  /**
   * 重点小区高优先级严格匹配：
   * 1. 地址/小区名必须严格属于该重点小区（拦截「近XX小区」等无关房源）
   * 2. 支持多选房型（如同时选「三室 + 四室」：['fx3', 'fx4']）
   * 3. 严格校验整租/合租、租金区间、面积区间
   */
  function matchesPriorityCommunity(item, pc) {
    if (!item || !pc || !pc.name) return false;

    const targetNorm = pc.name.replace(/\s+/g, '').trim();
    const commNorm = (item.community || '').replace(/\s+/g, '').trim();
    if (!commNorm || !commNorm.includes(targetNorm)) {
      return false;
    }

    // 租金区间校验
    if (!matchesPriceFilter(item, pc)) return false;

    // 面积区间校验
    if (item.areaNum !== null && Number.isFinite(item.areaNum)) {
      const minA = pc.minArea !== '' && pc.minArea !== undefined ? Number(pc.minArea) : null;
      const maxA = pc.maxArea !== '' && pc.maxArea !== undefined ? Number(pc.maxArea) : null;
      if (minA !== null && Number.isFinite(minA) && minA > 0 && item.areaNum < minA) return false;
      if (maxA !== null && Number.isFinite(maxA) && maxA > 0 && item.areaNum > maxA) return false;
    }

    // 租房类型校验
    if (pc.rentType) {
      if (item.rentType && item.rentType !== pc.rentType) return false;
      if (pc.rentType === 'x1' && /(?:合租|单间出租|主卧招租|次卧招租)/.test(item.title || '')) return false;
    }

    // 多选房型严格校验（如 ['fx3', 'fx4']）
    const roomCodes = Array.isArray(pc.roomTypes) ? pc.roomTypes.filter((c) => /^fx[1-5]$/i.test(c)) : [];
    if (roomCodes.length > 0 && item.roomCount !== null) {
      const allowed = roomCodes.some((code) => {
        const num = Number(code.slice(2));
        return num === 5 ? item.roomCount >= 5 : item.roomCount === num;
      });
      if (!allowed) return false;
    }

    return true;
  }

  /**
   * 严格二次校验：房型 + 整租/合租 + 租金 + 所属商圈/区域
   * 彻底杜绝安居客混入的「周边推荐 / 两房 / 其他商圈」房源误报
   */
  function matchesWatchCriteria(item, watch, target) {
    // 1. 租金区间校验
    if (!matchesPriceFilter(item, watch)) return false;

    // 1.5 面积区间严格校验（㎡）
    if (item.areaNum !== null && Number.isFinite(item.areaNum)) {
      const minA = watch.minArea !== '' && watch.minArea !== undefined ? Number(watch.minArea) : null;
      const maxA = watch.maxArea !== '' && watch.maxArea !== undefined ? Number(watch.maxArea) : null;
      if (minA !== null && Number.isFinite(minA) && minA > 0 && item.areaNum < minA) return false;
      if (maxA !== null && Number.isFinite(maxA) && maxA > 0 && item.areaNum > maxA) return false;
    }

    // 2. 房型严格校验（fx1=1室, fx2=2室, fx3=3室, fx4=4室, fx5>=5室）
    if (watch.roomType) {
      const m = watch.roomType.match(/^fx([1-5])$/i);
      if (m) {
        const expected = Number(m[1]);
        if (item.roomCount !== null) {
          if (expected === 5) {
            if (item.roomCount < 5) return false;
          } else if (item.roomCount !== expected) {
            return false;
          }
        }
      }
    }

    // 3. 租房类型严格校验（x1=整租, x2=合租/单间）
    if (watch.rentType) {
      if (item.rentType && item.rentType !== watch.rentType) {
        return false;
      }
      if (watch.rentType === 'x1' && /(?:合租|单间出租|主卧招租|次卧招租)/.test(item.title || '')) {
        return false;
      }
    }

    // 4. 区域 / 二级商圈严格校验（针对 /fangyuan/ 区域及商圈监控，地铁监控不限地址文字）
    if (target && item.community) {
      const targetParsed = Store.parseFilterUrl(target.baseUrl || target.url);
      if (!targetParsed.isSubway && targetParsed.locationSegments.length > 0) {
        const slug = targetParsed.locationSegments[0];
        const addr = item.community;

        // 在深圳目录中查找对应的大区和二级商圈
        let expectedDistrict = '';
        let expectedSub = '';
        for (const d of (Store.SZ_DISTRICTS || [])) {
          if (d.slug === slug) {
            expectedDistrict = d.label;
            break;
          }
          const sub = (d.subAreas || []).find((s) => s.slug === slug);
          if (sub) {
            expectedDistrict = d.label;
            expectedSub = sub.label;
            break;
          }
        }

        // 先校验大区（如「福田」「罗湖」），跳过「布吉」这种在地址里写「龙岗-布吉」的特例
        if (expectedDistrict && expectedDistrict !== '布吉' && expectedDistrict !== '深圳周边') {
          const distCore = expectedDistrict.replace(/新区$/, '');
          if (!addr.includes(distCore)) {
            return false;
          }
        }

        // 再严格校验二级商圈（例如监控「笔架山」，地址写「福田-下沙」或「福田-赤尾」则直接过滤掉！）
        if (expectedSub && !/周边$/.test(expectedSub)) {
          // 兼容景田北/景田南在地址里可能只写「景田」、莲花北/莲花村可能写「莲花」、宝安中心区写「宝安中心」等情况
          const subCandidates = [expectedSub];
          const trimmed = expectedSub.replace(/(?:北|南|东|西|村|区|路|口岸|中心区)$/, '');
          if (trimmed.length >= 2 && trimmed !== expectedSub) {
            subCandidates.push(trimmed);
          }
          if (expectedSub.endsWith('中心区')) {
            subCandidates.push(expectedSub.replace(/区$/, ''));
          }
          const matchedSub = subCandidates.some((kw) => addr.includes(kw));
          if (!matchedSub) {
            return false;
          }
        }
      }
    }

    return true;
  }

  async function fetchHtmlWithSession(url) {
    const resp = await fetch(url, {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
      headers: {
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
    });
    const html = await resp.text();
    const finalUrl = resp.url || url;
    if (isCaptchaResponse(html, finalUrl, resp.status)) {
      return { ok: false, status: 'captcha', finalUrl, html };
    }
    if (!resp.ok) {
      return { ok: false, status: 'error', error: `HTTP ${resp.status}`, finalUrl };
    }
    return { ok: true, status: 'ok', finalUrl, html };
  }

  /**
   * 获取指定行政区的二级商圈列表（优先使用已校验的深圳内置目录，支持强制从安居客实时刷新）
   */
  async function handleFetchSubAreas({ origin = 'https://sz.zu.anjuke.com', districtSlug = '', forceRefresh = false }) {
    if (!districtSlug) return { ok: true, items: [], fromCache: true };

    const cacheKey = `subareas:${origin}:${districtSlug}`;
    if (!forceRefresh) {
      const cache = await Store.getGeoCache();
      const hit = cache[cacheKey];
      if (hit && Array.isArray(hit.items) && hit.items.length > 0 && (Date.now() - hit.updatedAt < GEO_CACHE_TTL_MS)) {
        return { ok: true, items: hit.items, fromCache: true };
      }
      if (origin === 'https://sz.zu.anjuke.com') {
        const builtin = (Store.SZ_DISTRICTS || []).find((d) => d.slug === districtSlug);
        if (builtin && Array.isArray(builtin.subAreas) && builtin.subAreas.length > 0) {
          return { ok: true, items: builtin.subAreas, fromCache: true };
        }
      }
    }

    const targetUrl = `${origin}/fangyuan/${districtSlug}/`;
    const res = await fetchHtmlWithSession(targetUrl);
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        openUrl: targetUrl,
        error: res.status === 'captcha'
          ? '安居客触发安全验证，点下方按钮打开该区域页面一次即可自动同步全部商圈'
          : (res.error || '加载商圈失败'),
      };
    }

    const items = parseSubAreasHtml(res.html, origin, districtSlug);
    if (items.length > 0) {
      await Store.saveGeoCacheEntry(cacheKey, items);
    }
    return { ok: true, items, fromCache: false, openUrl: targetUrl };
  }

  /**
   * 获取深圳地铁线路列表（优先内置完整20条线路目录，支持强制实时刷新）
   */
  async function handleFetchSubwayLines({ origin = 'https://sz.zu.anjuke.com', forceRefresh = false }) {
    const cacheKey = `subway_lines:${origin}`;
    if (!forceRefresh) {
      const cache = await Store.getGeoCache();
      const hit = cache[cacheKey];
      if (hit && Array.isArray(hit.items) && hit.items.length > 0 && (Date.now() - hit.updatedAt < GEO_CACHE_TTL_MS)) {
        return { ok: true, items: hit.items, fromCache: true };
      }
      if (origin === 'https://sz.zu.anjuke.com' && Array.isArray(Store.SZ_SUBWAY_LINES) && Store.SZ_SUBWAY_LINES.length > 0) {
        return { ok: true, items: Store.SZ_SUBWAY_LINES, fromCache: true };
      }
    }

    const targetUrl = `${origin}/ditie/`;
    const res = await fetchHtmlWithSession(targetUrl);
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        openUrl: targetUrl,
        error: res.status === 'captcha'
          ? '安居客触发安全验证，点下方按钮打开地铁找房页一次即可自动同步线路'
          : (res.error || '加载地铁线路失败'),
      };
    }

    const items = parseSubwayLinesHtml(res.html, origin);
    if (items.length > 0) {
      await Store.saveGeoCacheEntry(cacheKey, items);
    }
    return { ok: true, items, fromCache: false, openUrl: targetUrl };
  }

  /**
   * 获取指定地铁线路的所有站点（1-13号线及20号线秒开内置目录，其余6条线按需实时拉取并缓存）
   */
  async function handleFetchSubwayStations({ lineUrl, forceRefresh = false }) {
    if (!lineUrl) return { ok: true, items: [], fromCache: true };
    let origin = 'https://sz.zu.anjuke.com';
    try {
      origin = new URL(lineUrl).origin;
    } catch (_) {
      // 保留默认
    }
    const parsedLine = Store.parseFilterUrl(lineUrl, origin);
    const cleanUrl = Store.stripFiltersFromLocationUrl(lineUrl, origin);
    const cacheKey = `subway_stations:${cleanUrl}`;

    if (!forceRefresh) {
      const cache = await Store.getGeoCache();
      const hit = cache[cacheKey];
      if (hit && Array.isArray(hit.items) && hit.items.length > 0 && (Date.now() - hit.updatedAt < GEO_CACHE_TTL_MS)) {
        return { ok: true, items: hit.items, fromCache: true };
      }
      if (origin === 'https://sz.zu.anjuke.com' && parsedLine.subwayLineCode) {
        const builtin = (Store.SZ_SUBWAY_LINES || []).find((l) => l.code === parsedLine.subwayLineCode);
        if (builtin && Array.isArray(builtin.stations) && builtin.stations.length > 0) {
          return { ok: true, items: builtin.stations, fromCache: true };
        }
      }
    }

    const res = await fetchHtmlWithSession(cleanUrl);
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        openUrl: cleanUrl,
        error: res.status === 'captcha'
          ? '该线路需首次从安居客同步站点，点击右侧打开该线路页一次即可自动同步'
          : (res.error || '加载地铁站点失败'),
      };
    }

    const items = parseSubwayStationsHtml(res.html, origin, cleanUrl);
    if (items.length > 0) {
      await Store.saveGeoCacheEntry(cacheKey, items);
    }
    return { ok: true, items, fromCache: false, openUrl: cleanUrl };
  }

  async function updateBadgeCount() {
    if (typeof chrome === 'undefined' || !chrome.action) return;
    try {
      const alerts = await Store.getAlerts();
      const unread = alerts.filter((a) => a.unread);
      const unreadCount = unread.length;
      if (unreadCount > 0) {
        const hasHigh = unread.some((a) => a.priority === 'high');
        await chrome.action.setBadgeText({ text: unreadCount > 99 ? '99+' : String(unreadCount) });
        await chrome.action.setBadgeBackgroundColor({ color: hasHigh ? '#dc2626' : '#ef4444' });
      } else {
        await chrome.action.setBadgeText({ text: '' });
      }
    } catch (_) {
      // 忽略图标更新异常
    }
  }

  async function sendNotification(title, message, targetUrl, options = {}) {
    if (typeof chrome === 'undefined' || !chrome.notifications) return;
    const settings = await Store.getSettings();
    if (settings.enableNotifications === false) return;

    const notifId = `ajk_notif_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    if (targetUrl) {
      NOTIF_URL_MAP.set(notifId, targetUrl);
    }

    chrome.notifications.create(notifId, {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('icons/icon128.png'),
      title,
      message,
      priority: 2,
      requireInteraction: Boolean(options.requireInteraction),
    });
  }

  /**
   * 执行单个盯盘任务（支持包含多个二级商圈 / 多个地铁站点的多目标任务，跨目标自动去重）
   */
  async function checkSingleWatch(watchId, options = {}) {
    const watches = await Store.getWatches();
    const idx = watches.findIndex((w) => w.id === watchId);
    if (idx < 0) return { ok: false, error: '监控任务不存在' };

    const task = { ...watches[idx] };
    const targets = Store.getWatchTargets(task);
    if (targets.length === 0) return { ok: false, error: '该监控任务没有有效的区域或地铁链接' };

    const now = Date.now();
    const existingKnown = Array.isArray(task.knownIds) ? task.knownIds : [];
    const knownSet = new Set(existingKnown);
    const isBaselineInit = existingKnown.length === 0;
    const viewedHouses = await Store.getHouses();

    const allParsedIds = [];
    const seenInRun = new Set();
    const newItems = [];
    let totalFilteredCount = 0;

    try {
      for (let tIdx = 0; tIdx < targets.length; tIdx++) {
        const target = targets[tIdx];
        if (tIdx > 0) {
          await new Promise((r) => setTimeout(r, 1800));
        }

        const res = await fetchHtmlWithSession(target.url);
        if (!res.ok) {
          if (res.status === 'captcha') {
            const wasAlreadyCaptcha = task.lastStatus === 'captcha';
            task.lastCheckedAt = now;
            task.lastStatus = 'captcha';
            task.lastError = `检查「${target.label}」时安居客触发安全验证，请点击打开页面手动验证一次`;
            watches[idx] = task;
            await Store.saveWatches(watches);

            if (!wasAlreadyCaptcha || options.manual) {
              await sendNotification(
                '安居客监控需要手动验证',
                `监控「${task.name}」在检查「${target.label}」时遇到安全验证，点击打开页面验证一次即可恢复。`,
                target.url
              );
            }
            return { ok: false, status: 'captcha', error: task.lastError };
          }
          throw new Error(`${target.label}: ${res.error || '请求失败'}`);
        }

        const parsed = parseAnjukeListingsHtml(res.html, res.finalUrl);
        for (const item of parsed) {
          allParsedIds.push(item.id);
        }

        const filtered = parsed.filter((item) => matchesWatchCriteria(item, task, target));
        for (const item of filtered) {
          if (seenInRun.has(item.id)) continue;
          seenInRun.add(item.id);
          totalFilteredCount++;

          if (!isBaselineInit && !knownSet.has(item.id) && !viewedHouses[item.id]) {
            newItems.push({
              ...item,
              targetLabel: target.label,
            });
          }
        }
      }

      const uniqueKnown = Array.from(new Set([...allParsedIds, ...existingKnown])).slice(0, 1000);

      task.knownIds = uniqueKnown;
      task.lastCheckedAt = now;
      task.lastStatus = 'ok';
      task.lastError = '';
      task.lastFoundCount = totalFilteredCount;

      watches[idx] = task;
      await Store.saveWatches(watches);

      if (newItems.length > 0) {
        const existingAlerts = await Store.getAlerts();
        const existingAlertKeys = new Set(existingAlerts.map((a) => `${a.watchId}:${a.houseId}`));
        const priorityComms = await Store.getPriorityCommunities();

        const freshAlerts = [];
        let hasPriorityHit = false;
        for (const item of newItems) {
          const key = `${task.id}:${item.id}`;
          if (existingAlertKeys.has(key)) continue;
          const matchedPriority = priorityComms.find(
            (pc) => pc.enabled && matchesPriorityCommunity(item, pc)
          );
          if (matchedPriority) hasPriorityHit = true;

          freshAlerts.push({
            id: `al_${now}_${Math.random().toString(36).slice(2, 6)}`,
            priority: matchedPriority ? 'high' : 'normal',
            alertType: matchedPriority ? 'priority_comm' : 'new_house',
            watchId: task.id,
            watchName: matchedPriority
              ? `🎯 重点小区·${matchedPriority.name}`
              : (targets.length > 1 ? `${item.targetLabel}（${task.name}）` : task.name),
            houseId: item.id,
            title: item.title,
            price: item.price,
            roomText: item.roomText || '',
            areaText: item.areaText || '',
            rentType: item.rentType || '',
            community: item.community,
            url: item.url,
            discoveredAt: now,
            unread: true,
          });
        }

        if (freshAlerts.length > 0) {
          await Store.saveAlerts([...freshAlerts, ...existingAlerts]);
          await updateBadgeCount();

          const previewLines = freshAlerts
            .slice(0, 2)
            .map((a) => `${a.price ? `[${a.price}] ` : ''}${a.title}`)
            .join('\n');
          const suffix = freshAlerts.length > 2 ? `\n等共 ${freshAlerts.length} 套新房` : '';
          const clickUrl = freshAlerts.length === 1 ? freshAlerts[0].url : task.url;

          await sendNotification(
            hasPriorityHit
              ? `🔥【重点小区上新】发现 ${freshAlerts.length} 套新房！`
              : `发现 ${freshAlerts.length} 套新房 · ${task.name}`,
            `${previewLines}${suffix}`,
            clickUrl,
            { requireInteraction: hasPriorityHit }
          );
        }
      }

      return {
        ok: true,
        status: 'ok',
        isBaselineInit,
        targetCount: targets.length,
        totalCount: totalFilteredCount,
        newCount: newItems.length,
      };
    } catch (err) {
      task.lastCheckedAt = now;
      task.lastStatus = 'error';
      task.lastError = (err && err.message) || '网络请求失败';
      watches[idx] = task;
      await Store.saveWatches(watches);
      return { ok: false, status: 'error', error: task.lastError };
    }
  }

  async function runScheduledChecks(forceAll = false) {
    if (isCheckingBatch) return { ok: true, skipped: true };
    isCheckingBatch = true;

    let checkedCount = 0;
    let totalNew = 0;
    let captchaHit = false;

    try {
      const watches = await Store.getWatches();
      const now = Date.now();

      for (const task of watches) {
        if (!task.enabled) continue;
        const intervalMs = Math.max(5, Number(task.intervalMinutes || 15)) * 60 * 1000;
        const due = forceAll || !task.lastCheckedAt || (now - task.lastCheckedAt >= intervalMs - 15000);
        if (!due) continue;

        if (checkedCount > 0) {
          await new Promise((r) => setTimeout(r, 2500));
        }

        const res = await checkSingleWatch(task.id, { manual: forceAll });
        checkedCount++;
        if (res.newCount) totalNew += res.newCount;
        if (res.status === 'captcha') {
          captchaHit = true;
          break;
        }
      }
    } finally {
      isCheckingBatch = false;
    }

    return { ok: true, checkedCount, totalNew, captchaHit };
  }

  /**
   * 解析安居客租房详情页的在租状态（在租/已下架）与当前月租、面积、户型
   */
  function parseDetailPageStatusHtml(html, finalUrl = '', statusCode = 200, expectedUrl = '') {
    if (statusCode === 404 || statusCode === 410) {
      return { status: 'offline', priceNum: null, areaNum: null, roomText: '' };
    }
    if (expectedUrl && Store.isDetailPage(expectedUrl) && finalUrl && !Store.isDetailPage(finalUrl)) {
      if (!/captcha|antispider|verify|callback\.58\.com/i.test(finalUrl)) {
        return { status: 'offline', priceNum: null, areaNum: null, roomText: '' };
      }
    }

    const offlineRe = /该房源已下架|房源已下架|很抱歉，您查看的房源已下架|该房源已出租|该房源已过期|您查看的房源不存在|已成交|下架原因/;
    if (offlineRe.test(html)) {
      return { status: 'offline', priceNum: null, areaNum: null, roomText: '' };
    }

    // 提取详情页当前月租
    let priceNum = null;
    const pricePatterns = [
      /<span\b[^>]*class="[^"]*light[^"]*info-tag[^"]*"[^>]*>[\s\S]*?<em[^>]*>([\s\S]*?)<\/em>/i,
      /class="[^"]*house-info-zufang[^"]*"[\s\S]*?class="[^"]*price[^"]*"[\s\S]*?<(?:em|strong)[^>]*>([\s\S]*?)<\/(?:em|strong)>/i,
      /class="[^"]*price[^"]*"[^>]*>[\s\S]*?<(?:em|strong)[^>]*>([\s\S]*?)<\/(?:em|strong)>/i,
      /<meta\b[^>]*name="description"[^>]*content="[^"]*?(\d{3,6})\s*元\/月/i,
    ];
    for (const re of pricePatterns) {
      const m = html.match(re);
      if (m && m[1]) {
        const clean = stripHtmlTags(m[1]);
        const n = Store.parsePriceNumber(clean);
        if (n !== null) {
          priceNum = n;
          break;
        }
      }
    }

    // 顺便尝试补全面积与户型
    let areaNum = null;
    let roomText = '';
    const infoMatch = html.match(/class="[^"]*house-info-zufang[^"]*"[\s\S]{0,2500}/i);
    const infoText = infoMatch ? stripHtmlTags(infoMatch[0]) : '';
    if (infoText && !/[\uE000-\uF8FF]/.test(infoText)) {
      areaNum = Store.parseAreaFromText(infoText);
      const rm = infoText.match(/(\d+)\s*室(?:\s*(\d+)\s*厅)?/);
      if (rm) roomText = rm[2] ? `${rm[1]}室${rm[2]}厅` : `${rm[1]}室`;
    }

    return {
      status: 'active',
      priceNum,
      areaNum,
      roomText,
    };
  }

  /**
   * 检查单个「🎯 重点小区」的高优先级监控任务
   */
  async function checkSinglePriorityCommunity(pcId, options = {}) {
    const list = await Store.getPriorityCommunities();
    const idx = list.findIndex((p) => p.id === pcId);
    if (idx < 0) return { ok: false, error: '重点小区任务不存在' };

    const pc = { ...list[idx] };
    const now = Date.now();
    const targetUrl = pc.url || Store.buildPriorityCommunityUrl(pc);

    try {
      const res = await fetchHtmlWithSession(targetUrl);
      if (!res.ok) {
        if (res.status === 'captcha') {
          const wasCaptcha = pc.lastStatus === 'captcha';
          pc.lastCheckedAt = now;
          pc.lastStatus = 'captcha';
          pc.lastError = '安居客触发安全验证，请点击小区打开页面验证一次';
          list[idx] = pc;
          await Store.savePriorityCommunities(list);
          if (!wasCaptcha || options.manual) {
            await sendNotification(
              '重点小区监控需要手动验证',
              `重点小区「${pc.name}」触发安居客安全验证，点击打开页面滑块验证一次即可恢复高优盯盘。`,
              targetUrl
            );
          }
          return { ok: false, status: 'captcha', error: pc.lastError };
        }
        throw new Error(res.error || '请求失败');
      }

      const parsed = parseAnjukeListingsHtml(res.html, res.finalUrl);
      const matched = parsed.filter((item) => matchesPriorityCommunity(item, pc));
      const existingKnown = Array.isArray(pc.knownIds) ? pc.knownIds : [];
      const knownSet = new Set(existingKnown);
      const isBaselineInit = existingKnown.length === 0;
      const viewedHouses = await Store.getHouses();

      const newItems = isBaselineInit
        ? []
        : matched.filter((item) => !knownSet.has(item.id) && !viewedHouses[item.id]);

      pc.knownIds = Array.from(new Set([...matched.map((i) => i.id), ...existingKnown])).slice(0, 500);
      pc.lastCheckedAt = now;
      pc.lastStatus = 'ok';
      pc.lastError = '';
      pc.lastFoundCount = matched.length;
      list[idx] = pc;
      await Store.savePriorityCommunities(list);

      if (newItems.length > 0) {
        const existingAlerts = await Store.getAlerts();
        const existingKeys = new Set(existingAlerts.map((a) => `${a.watchId}:${a.houseId}`));
        const freshAlerts = [];

        for (const item of newItems) {
          const k = `pc:${pc.id}:${item.id}`;
          if (existingKeys.has(k)) continue;
          freshAlerts.push({
            id: `al_pc_${now}_${Math.random().toString(36).slice(2, 6)}`,
            priority: 'high',
            alertType: 'priority_comm',
            watchId: `pc:${pc.id}`,
            watchName: `🎯 重点小区·${pc.name}`,
            houseId: item.id,
            title: item.title,
            price: item.price,
            roomText: item.roomText || '',
            areaText: item.areaText || '',
            rentType: item.rentType || '',
            community: item.community || pc.name,
            url: item.url,
            discoveredAt: now,
            unread: true,
          });
        }

        if (freshAlerts.length > 0) {
          await Store.saveAlerts([...freshAlerts, ...existingAlerts]);
          await updateBadgeCount();

          const first = freshAlerts[0];
          const specInfo = [first.roomText, first.areaText, first.price].filter(Boolean).join(' · ');
          const msgBody = freshAlerts.length === 1
            ? `${specInfo ? `[${specInfo}]\n` : ''}${first.title}`
            : freshAlerts.slice(0, 2).map((a) => `${a.roomText || ''} ${a.price || ''} ${a.title}`.trim()).join('\n') +
              (freshAlerts.length > 2 ? `\n等共 ${freshAlerts.length} 套符合条件房源` : '');

          await sendNotification(
            `🔥【重点小区上新】${pc.name} 放出 ${freshAlerts.length} 套目标房源！`,
            msgBody,
            freshAlerts.length === 1 ? first.url : targetUrl,
            { requireInteraction: true }
          );
        }
      }

      return {
        ok: true,
        status: 'ok',
        isBaselineInit,
        totalCount: matched.length,
        newCount: newItems.length,
      };
    } catch (err) {
      pc.lastCheckedAt = now;
      pc.lastStatus = 'error';
      pc.lastError = (err && err.message) || '网络请求失败';
      list[idx] = pc;
      await Store.savePriorityCommunities(list);
      return { ok: false, status: 'error', error: pc.lastError };
    }
  }

  let isCheckingPriorityBatch = false;
  async function runPriorityCommunityChecks(forceAll = false) {
    if (isCheckingPriorityBatch) return { ok: true, skipped: true };
    isCheckingPriorityBatch = true;

    let checkedCount = 0;
    let totalNew = 0;
    let captchaHit = false;

    try {
      const list = await Store.getPriorityCommunities();
      const now = Date.now();

      for (const pc of list) {
        if (!pc.enabled) continue;
        const intervalMs = Math.max(5, Number(pc.intervalMinutes || 5)) * 60 * 1000;
        const due = forceAll || !pc.lastCheckedAt || (now - pc.lastCheckedAt >= intervalMs - 15000);
        if (!due) continue;

        if (checkedCount > 0) {
          await new Promise((r) => setTimeout(r, 1800));
        }

        const res = await checkSinglePriorityCommunity(pc.id, { manual: forceAll });
        checkedCount++;
        if (res.newCount) totalNew += res.newCount;
        if (res.status === 'captcha') {
          captchaHit = true;
          break;
        }
      }
    } finally {
      isCheckingPriorityBatch = false;
    }

    return { ok: true, checkedCount, totalNew, captchaHit };
  }

  /**
   * 检查所有「★ 有兴趣」房源的降价与下架状态
   */
  let isCheckingFavs = false;
  async function checkFavoriteHouses(forceAll = false) {
    if (isCheckingFavs) return { ok: true, skipped: true };
    isCheckingFavs = true;

    const FAV_CHECK_INTERVAL_MS = 60 * 60 * 1000; // 默认每60分钟检测一次
    let checked = 0;
    let dropped = 0;
    let offlineCount = 0;
    let captchaHit = false;

    try {
      const houses = await Store.getHouses();
      const now = Date.now();
      const favList = Object.values(houses).filter(
        (h) => h && h.status === 'favorite' && h.url && Store.isDetailPage(h.url)
      );

      for (const h of favList) {
        if (!forceAll && h.lastPriceCheckedAt && now - h.lastPriceCheckedAt < FAV_CHECK_INTERVAL_MS) {
          continue;
        }
        if (!forceAll && checked >= 10) break;

        if (checked > 0) {
          await new Promise((r) => setTimeout(r, 2200));
        }

        const res = await fetchHtmlWithSession(h.url);
        if (!res.ok) {
          if (res.status === 'captcha') {
            captchaHit = true;
            if (forceAll) {
              await sendNotification(
                '检测有兴趣房源时触发验证',
                `检测「${h.title}」遇到安居客安全验证，点击打开完成验证即可恢复。`,
                h.url
              );
            }
            break;
          }
          // HTTP 404/410 也视作已下架
          if (res.error === 'HTTP 404' || res.error === 'HTTP 410') {
            res.html = '';
            res.ok = true;
            res.statusCode = res.error === 'HTTP 404' ? 404 : 410;
          } else {
            continue;
          }
        }

        checked++;
        const parsed = parseDetailPageStatusHtml(
          res.html || '',
          res.finalUrl || h.url,
          res.statusCode || 200,
          h.url
        );

        const prevStatus = h.listingStatus || 'active';
        const prevPrice = Store.parsePriceNumber(h.priceNum ?? h.price);
        const existingAlerts = await Store.getAlerts();
        let alertsChanged = false;

        if (parsed.status === 'offline') {
          await Store.upsertHouse(h.id, h, {
            touchTime: false,
            incrementView: false,
            listingStatus: 'offline',
            lastPriceCheckedAt: now,
          });
          if (prevStatus !== 'offline') {
            offlineCount++;
            existingAlerts.unshift({
              id: `al_off_${now}_${Math.random().toString(36).slice(2, 6)}`,
              alertType: 'offline',
              watchId: 'fav_monitor',
              watchName: '★有兴趣房源动态',
              houseId: h.id,
              title: `⚠️ 已下架/出租：${h.title}`,
              price: h.price || '',
              roomText: h.roomText || '',
              areaText: h.areaNum ? `${h.areaNum}㎡` : '',
              community: h.community || '',
              url: h.url,
              discoveredAt: now,
              unread: true,
            });
            alertsChanged = true;
            await sendNotification(
              '有兴趣房源已下架/出租',
              `「${h.title}」（${h.community || ''} ${h.price || ''}）已下架或出租。`,
              h.url
            );
          }
        } else {
          const updateInfo = {
            ...h,
            price: parsed.priceNum ? `${parsed.priceNum}元/月` : h.price,
            priceNum: parsed.priceNum !== null ? parsed.priceNum : h.priceNum,
            areaNum: parsed.areaNum !== null ? parsed.areaNum : h.areaNum,
            roomText: parsed.roomText || h.roomText,
          };
          await Store.upsertHouse(h.id, updateInfo, {
            touchTime: false,
            incrementView: false,
            listingStatus: 'active',
            lastPriceCheckedAt: now,
          });

          if (prevPrice !== null && parsed.priceNum !== null && parsed.priceNum < prevPrice) {
            const diff = prevPrice - parsed.priceNum;
            dropped++;
            existingAlerts.unshift({
              id: `al_drop_${now}_${Math.random().toString(36).slice(2, 6)}`,
              alertType: 'price_drop',
              watchId: 'fav_monitor',
              watchName: '★有兴趣降价提醒',
              houseId: h.id,
              title: `📉 直降${diff}元！${h.title}`,
              price: `${prevPrice}→${parsed.priceNum}元/月`,
              roomText: updateInfo.roomText || '',
              areaText: updateInfo.areaNum ? `${updateInfo.areaNum}㎡` : '',
              community: h.community || '',
              url: h.url,
              discoveredAt: now,
              unread: true,
            });
            alertsChanged = true;
            await sendNotification(
              `📉 有兴趣房源直降 ${diff} 元！`,
              `${h.title}\n原价 ${prevPrice}元/月 → 现价 ${parsed.priceNum}元/月`,
              h.url
            );
          }
        }

        if (alertsChanged) {
          await Store.saveAlerts(existingAlerts);
          await updateBadgeCount();
        }
      }
    } finally {
      isCheckingFavs = false;
    }

    return { ok: true, checked, dropped, offline: offlineCount, captchaHit };
  }

  /**
   * 用户自己在浏览器中打开安居客列表页时，同步该页房源到所有匹配目标的监控任务基线
   */
  async function syncSeenIdsFromLiveTab(pageUrl, ids) {
    if (!pageUrl || !Array.isArray(ids) || ids.length === 0) return;
    const pageBase = Store.stripFiltersFromLocationUrl(pageUrl);
    const watches = await Store.getWatches();
    let changed = false;

    for (const task of watches) {
      const targets = Store.getWatchTargets(task);
      const matched = targets.some((t) => Store.stripFiltersFromLocationUrl(t.baseUrl || t.url) === pageBase);
      if (!matched) continue;

      const merged = Array.from(new Set([...ids, ...(task.knownIds || [])])).slice(0, 1000);
      if (merged.length !== (task.knownIds || []).length || task.lastStatus === 'captcha') {
        task.knownIds = merged;
        if (task.lastStatus === 'captcha') {
          task.lastStatus = 'ok';
          task.lastError = '';
        }
        changed = true;
      }
    }

    if (changed) {
      await Store.saveWatches(watches);
    }
  }

  function setupExtensionListeners() {
    if (typeof chrome === 'undefined' || !chrome.runtime) return;

    const ensureAlarm = () => {
      if (chrome.alarms) {
        chrome.alarms.create(ALARM_NAME, {
          delayInMinutes: 1,
          periodInMinutes: 5,
        });
      }
    };

    chrome.runtime.onInstalled.addListener(() => {
      ensureAlarm();
      updateBadgeCount();
    });

    chrome.runtime.onStartup.addListener(() => {
      ensureAlarm();
      updateBadgeCount();
    });

    ensureAlarm();
    updateBadgeCount();

    if (chrome.alarms) {
      chrome.alarms.onAlarm.addListener((alarm) => {
        if (alarm && alarm.name === ALARM_NAME) {
          // 高优先级：优先检查重点小区，再检查普通区域盯盘与收藏降价
          runPriorityCommunityChecks(false).then((pRes) => {
            if (pRes && pRes.captchaHit) return;
            return runScheduledChecks(false).then((res) => {
              if (!res || !res.captchaHit) {
                return checkFavoriteHouses(false);
              }
            });
          });
        }
      });
    }

    if (chrome.notifications) {
      chrome.notifications.onClicked.addListener((notifId) => {
        const targetUrl = NOTIF_URL_MAP.get(notifId);
        NOTIF_URL_MAP.delete(notifId);
        chrome.notifications.clear(notifId);
        if (targetUrl && chrome.tabs) {
          chrome.tabs.create({ url: targetUrl });
        }
      });
    }

    if (chrome.storage && chrome.storage.onChanged) {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area === 'local' && changes[Store.STORAGE_KEYS.ALERTS]) {
          updateBadgeCount();
        }
      });
    }

    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      if (!msg || !msg.type) return false;

      if (msg.type === 'CHECK_WATCH_NOW') {
        checkSingleWatch(msg.watchId, { manual: true })
          .then((res) => sendResponse(res))
          .catch((err) => sendResponse({ ok: false, error: err.message }));
        return true;
      }

      if (msg.type === 'CHECK_ALL_WATCHES') {
        runScheduledChecks(true)
          .then((res) => sendResponse(res))
          .catch((err) => sendResponse({ ok: false, error: err.message }));
        return true;
      }

      if (msg.type === 'CHECK_FAVORITES_NOW') {
        checkFavoriteHouses(true)
          .then((res) => sendResponse(res))
          .catch((err) => sendResponse({ ok: false, error: err.message }));
        return true;
      }

      if (msg.type === 'CHECK_PRIORITY_COMM_NOW') {
        checkSinglePriorityCommunity(msg.id, { manual: true })
          .then((res) => sendResponse(res))
          .catch((err) => sendResponse({ ok: false, error: err.message }));
        return true;
      }

      if (msg.type === 'CHECK_ALL_PRIORITY_COMMS') {
        runPriorityCommunityChecks(true)
          .then((res) => sendResponse(res))
          .catch((err) => sendResponse({ ok: false, error: err.message }));
        return true;
      }

      if (msg.type === 'OPEN_COMPARE_PAGE') {
        if (chrome.tabs && chrome.runtime && chrome.runtime.getURL) {
          chrome.tabs.create({ url: chrome.runtime.getURL('src/compare.html') });
        }
        sendResponse({ ok: true });
        return false;
      }

      if (msg.type === 'SYNC_PAGE_SEEN_IDS') {
        syncSeenIdsFromLiveTab(msg.url, msg.ids)
          .then(() => sendResponse({ ok: true }))
          .catch(() => sendResponse({ ok: false }));
        return true;
      }

      if (msg.type === 'FETCH_SUB_AREAS') {
        handleFetchSubAreas(msg)
          .then((res) => sendResponse(res))
          .catch((err) => sendResponse({ ok: false, error: err.message }));
        return true;
      }

      if (msg.type === 'FETCH_SUBWAY_LINES') {
        handleFetchSubwayLines(msg)
          .then((res) => sendResponse(res))
          .catch((err) => sendResponse({ ok: false, error: err.message }));
        return true;
      }

      if (msg.type === 'FETCH_SUBWAY_STATIONS') {
        handleFetchSubwayStations(msg)
          .then((res) => sendResponse(res))
          .catch((err) => sendResponse({ ok: false, error: err.message }));
        return true;
      }

      return false;
    });
  }

  setupExtensionListeners();

  globalScope.AJKMonitorEngine = {
    decodeHtmlEntities,
    stripHtmlTags,
    isCaptchaResponse,
    extractDivInnerHtmlByClass,
    extractRealResultsHtml,
    parseCardSpecs,
    parseSubAreasHtml,
    parseSubwayLinesHtml,
    parseSubwayStationsHtml,
    parseAnjukeListingsHtml,
    parseDetailPageStatusHtml,
    matchesPriceFilter,
    matchesPriorityCommunity,
    matchesWatchCriteria,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
