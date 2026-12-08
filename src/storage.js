((globalScope) => {
  'use strict';

  const Catalog = globalScope.AJKSzCatalog || {
    ORIGIN: 'https://sz.zu.anjuke.com',
    RENT_PRESETS: [{ label: '全部', token: '', minPrice: '', maxPrice: '' }],
    ROOM_TYPES: [
      { value: '', label: '全部' },
      { value: 'fx1', label: '一室' },
      { value: 'fx2', label: '二室' },
      { value: 'fx3', label: '三室' },
      { value: 'fx4', label: '四室' },
      { value: 'fx5', label: '五室及以上' },
    ],
    RENT_TYPES: [
      { value: '', label: '全部' },
      { value: 'x1', label: '整租' },
      { value: 'x2', label: '合租/单间' },
    ],
    HOUSE_TYPES: [{ value: '', label: '不限房屋类型' }],
    ORIENTATIONS: [{ value: '', label: '不限朝向' }],
    SZ_DISTRICTS: [],
    SZ_SUBWAY_LINES: [],
  };

  const STORAGE_KEYS = {
    HOUSES: 'ajk_houses_v1',
    SETTINGS: 'ajk_settings_v1',
    WATCHES: 'ajk_watches_v1',
    ALERTS: 'ajk_alerts_v1',
    GEO_CACHE: 'ajk_geo_cache_v1',
    DITU_COMMS: 'ajk_ditu_comms_v1',
    PRIORITY_COMMS: 'ajk_priority_comms_v1',
  };

  const DEFAULT_SETTINGS = {
    hideViewed: false,
    hideRejected: false,
    dimViewed: true,
    collapseDuplicates: false,
    autoMarkOnClick: true,
    enableNotifications: true,
    listMinArea: '',
    listMaxArea: '',
    dituHideGray: false,
    dituOnlyFav: false,
    dituOnlyNew: false,
    dituOnlyPriority: false,
    dituMinBuildYear: 0,
    dituMaxDistanceKm: 0,
    dituMinArea: '',
    dituMaxArea: '',
    dituWorkAnchor: null, // { name, lat, lng }
    dituSidebarOnlyUnviewed: false,
    dituSidebarOnlyWhole: false,
    dituSidebarPriceSort: false,
    dituSidebarAreaSort: false,
  };

  const VISIT_STAGES = [
    { value: '', label: '未联系' },
    { value: 'todo', label: '待联系' },
    { value: 'scheduled', label: '已约看' },
    { value: 'visited', label: '已实看' },
    { value: 'negotiating', label: '谈价中' },
  ];

  /**
   * 从文本（详情栏或标题）解析房屋面积（平米，忽略私用区字体加密字符）
   */
  function parseAreaFromText(text) {
    if (!text || typeof text !== 'string') return null;
    const strict = text.match(/(\d+(?:\.\d+)?)\s*(?:平米|平方米|㎡|m²|平)/i);
    if (strict) {
      const val = Number(strict[1]);
      if (Number.isFinite(val) && val >= 5 && val <= 2000) {
        return Math.round(val * 10) / 10;
      }
    }
    return null;
  }

  /**
   * 从价格文本提取纯数字月租（如 "5500元/月" -> 5500）
   */
  function parsePriceNumber(text) {
    if (text === null || text === undefined || text === '') return null;
    if (typeof text === 'number') {
      return Number.isFinite(text) && text >= 100 && text <= 200000 ? Math.round(text) : null;
    }
    const str = String(text);
    if (/[\uE000-\uF8FF]/.test(str)) return null;
    const m = str.match(/(\d{3,6})/);
    if (!m) return null;
    const n = Number(m[1]);
    return Number.isFinite(n) && n >= 100 && n <= 200000 ? n : null;
  }

  /**
   * 构造中介「一房多发」疑似同套指纹：
   * 同小区核心名 + 同户型 + 同面积（四舍五入）+ 相近月租（±200元桶）
   */
  function buildDuplicateKey({ community, roomText, areaNum, priceNum }) {
    const rawComm = (community || '').trim();
    if (!rawComm) return '';
    // 列表页地址形如 "园岭新村 福田 园岭 | 笋岗西路2057号"，取首段小区名
    const commCore = rawComm.split(/[\s|｜\-－,，]+/)[0].trim();
    if (!commCore || commCore.length < 2) return '';

    const roomMatch = String(roomText || '').match(/(\d+)\s*室(?:\s*(\d+)\s*厅)?/);
    const roomKey = roomMatch ? `${roomMatch[1]}s${roomMatch[2] || ''}` : '';
    const pNum = parsePriceNumber(priceNum);
    const hasArea = areaNum !== null && areaNum !== undefined && Number.isFinite(Number(areaNum)) && Number(areaNum) >= 5;

    if (hasArea && roomKey && pNum) {
      const areaBucket = Math.round(Number(areaNum));
      const priceBucket = Math.round(pNum / 200) * 200;
      return `dup:${commCore}|${roomKey}|a${areaBucket}|p${priceBucket}`;
    }
    if (hasArea && pNum) {
      const areaBucket = Math.round(Number(areaNum));
      const priceBucket = Math.round(pNum / 200) * 200;
      return `dup:${commCore}|a${areaBucket}|p${priceBucket}`;
    }
    if (roomKey && pNum) {
      const priceBucket = Math.round(pNum / 100) * 100;
      return `dup:${commCore}|${roomKey}|p${priceBucket}`;
    }
    return '';
  }

  const STATUS_META = {
    viewed: {
      key: 'viewed',
      label: '已看过',
      icon: '✓',
      shortText: '✓ 已看过',
      description: '已浏览过这套房源',
    },
    favorite: {
      key: 'favorite',
      label: '有兴趣',
      icon: '★',
      shortText: '★ 有兴趣',
      description: '有兴趣 / 重点备选房源',
    },
    rejected: {
      key: 'rejected',
      label: '已排除',
      icon: '✕',
      shortText: '✕ 已排除',
      description: '不合适 / 已排除',
    },
  };

  // 安居客真实筛选段 Token（含 px3, fx1~5, x1~2, dt76, s3441, zj101, tj1, lx1~10, tw1~10, mt1, dtf1, p2, v1, l1, qhy1, jg1, vr1）
  const FILTER_TOKEN_RE = /^(px\d+|fx\d+|x\d+|dt\d+|s\d+|zj\d+|tj\d+|lx\d+|tw\d+|mt\d+|dtf\d+|p\d+|l\d+|v\d+|qhy\d+|jg\d+|vr\d+|c\d+|z\d+|g\d+|b\d+|f\d+)$/i;

  const hasChromeStorage =
    typeof chrome !== 'undefined' &&
    chrome.storage &&
    chrome.storage.local;

  const getOriginFallback = () => {
    try {
      if (typeof location !== 'undefined' && location.origin && location.origin.startsWith('http')) {
        return location.origin;
      }
    } catch (_) {
      // Service worker 中忽略
    }
    return Catalog.ORIGIN || 'https://sz.zu.anjuke.com';
  };

  function simpleHash(str) {
    let hash = 2166136261;
    for (let i = 0; i < str.length; i++) {
      hash ^= str.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(36);
  }

  function extractHouseIdFromUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return null;

    let decoded = rawUrl.trim();
    try {
      decoded = decodeURIComponent(decoded);
    } catch (_) {
      // 保留原始字符串
    }

    const fyMatch = decoded.match(/\/fangyuan\/([A-Za-z]?\d{5,})(?:\.html)?(?:[/?#]|$)/i);
    if (fyMatch) return `fy:${fyMatch[1]}`;

    const gyMatch = decoded.match(/\/gongyu\/(?:detail\/)?([A-Za-z]?\d{5,})(?:\.html)?(?:[/?#]|$)/i);
    if (gyMatch) return `gy:${gyMatch[1]}`;

    try {
      const parsed = new URL(rawUrl, getOriginFallback());
      const paramNames = ['house_id', 'houseId', 'infoId', 'infoid', 'fangyuan_id', 'id'];
      for (const name of paramNames) {
        const val = parsed.searchParams.get(name);
        if (val && /^[A-Za-z]?\d{5,}$/.test(val)) {
          return `id:${val}`;
        }
      }
      const redirectParams = ['target', 'url', 'redirect', 'jumpUrl'];
      for (const name of redirectParams) {
        const nested = parsed.searchParams.get(name);
        if (nested && nested !== rawUrl) {
          const nestedId = extractHouseIdFromUrl(nested);
          if (nestedId) return nestedId;
        }
      }
    } catch (_) {
      // 忽略非法 URL
    }

    return null;
  }

  function isDetailPage(url) {
    const targetUrl = url || (typeof location !== 'undefined' ? location.href : '');
    try {
      const u = new URL(targetUrl);
      return (
        /\/fangyuan\/[A-Za-z]?\d{5,}(?:\.html)?(?:\/|$)/i.test(u.pathname) ||
        /\/gongyu\/(?:detail\/)?[A-Za-z]?\d{5,}(?:\.html)?(?:\/|$)/i.test(u.pathname)
      );
    } catch (_) {
      return false;
    }
  }

  function isListingPage(url) {
    const targetUrl = url || (typeof location !== 'undefined' ? location.href : '');
    try {
      const u = new URL(targetUrl);
      if (!/(^|\.)zu\.anjuke\.com$/i.test(u.hostname)) return false;
      if (isDetailPage(targetUrl)) return false;
      return /^\/(?:fangyuan|ditie|gongyu)(?:\/|$)/i.test(u.pathname) || u.pathname === '/';
    } catch (_) {
      return false;
    }
  }

  function normalizeHouseUrl(rawUrl, baseOrigin) {
    if (!rawUrl) return '';
    try {
      const u = new URL(rawUrl, baseOrigin || getOriginFallback());
      if (/\/(?:fangyuan|gongyu)\//.test(u.pathname)) {
        return `${u.origin}${u.pathname}`;
      }
      return u.href;
    } catch (_) {
      return rawUrl;
    }
  }

  function isFilterSegment(seg) {
    if (!seg) return false;
    // 二级商圈 slug 含 `-q-`（如 futian-q-yuanlingdb），不是筛选段
    if (/-q-/i.test(seg)) return false;
    const parts = seg.split('-').filter(Boolean);
    if (parts.length === 0) return false;
    return parts.every((token) => FILTER_TOKEN_RE.test(token));
  }

  /**
   * 解析安居客列表页 URL 中的位置（区域/二级商圈 或 地铁线/地铁站）、租金、房型、类型与更多筛选
   */
  function parseFilterUrl(rawUrl, baseOrigin) {
    const fallback = {
      origin: baseOrigin || Catalog.ORIGIN || 'https://sz.zu.anjuke.com',
      channel: 'fangyuan',
      locationSegments: [],
      subwayLineCode: '',
      subwayStationCode: '',
      filterTokens: [],
      roomType: '',
      rentType: '',
      rentPreset: '',
      houseType: '',
      orientation: '',
      nearSubway: false,
      hasElevator: false,
      minPrice: '',
      maxPrice: '',
      isSubway: false,
    };

    if (!rawUrl || typeof rawUrl !== 'string') return fallback;

    try {
      const u = new URL(rawUrl, baseOrigin || getOriginFallback());
      const segments = u.pathname.split('/').filter(Boolean);
      const channel = ['fangyuan', 'ditie', 'gongyu'].includes((segments[0] || '').toLowerCase())
        ? segments[0].toLowerCase()
        : 'fangyuan';
      const rest = segments[0] && segments[0].toLowerCase() === channel ? segments.slice(1) : segments;

      let filterTokens = [];
      let locationSegments = [...rest];

      if (locationSegments.length > 0 && isFilterSegment(locationSegments[locationSegments.length - 1])) {
        filterTokens = locationSegments.pop().split('-').filter(Boolean);
      }

      const findToken = (re) => (filterTokens.find((t) => re.test(t)) || '').toLowerCase();

      const subwayLineCode = findToken(/^dt\d+$/i);
      const subwayStationCode = findToken(/^s\d+$/i);
      const roomType = findToken(/^fx[1-5]$/i);
      const rentType = findToken(/^x[12]$/i);
      const zjToken = findToken(/^zj\d+$/i);
      const rentPreset = zjToken ? `${zjToken}-tj1` : '';
      const houseType = findToken(/^lx\d+$/i);
      const orientation = findToken(/^tw\d+$/i);
      const nearSubway = Boolean(findToken(/^mt1$/i));
      const hasElevator = Boolean(findToken(/^dtf1$/i));

      const rawMin = u.searchParams.get('from_price');
      const rawMax = u.searchParams.get('to_price');
      const cleanNum = (v) => {
        if (v === null || v === undefined || v === '' || v === 'NaN') return '';
        const n = Number(v);
        return Number.isFinite(n) && n >= 0 ? String(Math.round(n)) : '';
      };

      const isSubway = channel === 'ditie' || Boolean(subwayLineCode);

      return {
        origin: u.origin,
        channel: isSubway ? 'ditie' : channel,
        locationSegments: isSubway ? [] : locationSegments,
        subwayLineCode,
        subwayStationCode,
        filterTokens,
        roomType,
        rentType,
        rentPreset,
        houseType,
        orientation,
        nearSubway,
        hasElevator,
        minPrice: cleanNum(rawMin),
        maxPrice: cleanNum(rawMax),
        isSubway,
      };
    } catch (_) {
      return fallback;
    }
  }

  /**
   * 去除筛选条件与分页，提取纯粹的位置规范 URL：
   * - 区域/商圈：https://sz.zu.anjuke.com/fangyuan/futian-q-yuanlingdb/
   * - 地铁线/站：https://sz.zu.anjuke.com/ditie/dt76-s3441/ （或 /ditie/dt76/）
   */
  function stripFiltersFromLocationUrl(rawUrl, baseOrigin) {
    if (!rawUrl) return '';
    try {
      const parsed = parseFilterUrl(rawUrl, baseOrigin);
      if (parsed.isSubway) {
        const subTokens = [parsed.subwayLineCode, parsed.subwayStationCode].filter(Boolean);
        return subTokens.length > 0
          ? `${parsed.origin}/ditie/${subTokens.join('-')}/`
          : `${parsed.origin}/ditie/`;
      }
      const parts = [parsed.channel, ...parsed.locationSegments].filter(Boolean);
      return `${parsed.origin}/${parts.join('/')}/`;
    } catch (_) {
      return rawUrl;
    }
  }

  /**
   * 根据位置基础链接 + 租金/房型/类型/更多条件，构造安居客真实格式并强制按最新发布(px3)排序的第1页 URL
   */
  function buildWatchUrl(baseUrl, options = {}) {
    const parsed = parseFilterUrl(baseUrl || `${Catalog.ORIGIN}/fangyuan/`);
    const origin = options.origin || parsed.origin || Catalog.ORIGIN;

    let isSubway = parsed.isSubway;
    let channel = isSubway ? 'ditie' : (parsed.channel || 'fangyuan');
    let locationSegments = [...parsed.locationSegments];
    let subwayLineCode = options.subwayLineCode !== undefined ? options.subwayLineCode : parsed.subwayLineCode;
    let subwayStationCode = options.subwayStationCode !== undefined ? options.subwayStationCode : parsed.subwayStationCode;

    if (options.districtSlug !== undefined) {
      isSubway = false;
      channel = 'fangyuan';
      locationSegments = options.districtSlug ? [options.districtSlug.trim()] : [];
      subwayLineCode = '';
      subwayStationCode = '';
    } else if (subwayLineCode) {
      isSubway = true;
      channel = 'ditie';
      locationSegments = [];
    }

    // 保留其他未管理扩展 token（如来源 tab），移除将重写的 token
    const managedRe = /^(px\d+|p\d+|fx\d+|x\d+|dt\d+|s\d+|zj\d+|tj\d+|lx\d+|tw\d+|mt\d+|dtf\d+)$/i;
    const extraTokens = parsed.filterTokens.filter((t) => !managedRe.test(t));

    const roomType = options.roomType !== undefined ? options.roomType : parsed.roomType;
    const rentType = options.rentType !== undefined ? options.rentType : parsed.rentType;
    const houseType = options.houseType !== undefined ? options.houseType : parsed.houseType;
    const orientation = options.orientation !== undefined ? options.orientation : parsed.orientation;
    const nearSubway = options.nearSubway !== undefined ? Boolean(options.nearSubway) : parsed.nearSubway;
    const hasElevator = options.hasElevator !== undefined ? Boolean(options.hasElevator) : parsed.hasElevator;

    const minPrice = options.minPrice !== undefined ? String(options.minPrice).trim() : parsed.minPrice;
    const maxPrice = options.maxPrice !== undefined ? String(options.maxPrice).trim() : parsed.maxPrice;
    const hasCustomPrice = minPrice !== '' || maxPrice !== '';
    const rentPreset = hasCustomPrice
      ? ''
      : (options.rentPreset !== undefined ? options.rentPreset : parsed.rentPreset);

    // 严格按安居客真实顺序拼装筛选段：px3 -> fx -> x -> dt -> s -> zj-tj1 -> lx -> tw -> mt1 -> dtf1
    const tokens = ['px3'];
    if (roomType) tokens.push(roomType);
    if (rentType) tokens.push(rentType);
    if (isSubway && subwayLineCode) tokens.push(subwayLineCode);
    if (isSubway && subwayStationCode) tokens.push(subwayStationCode);
    if (rentPreset) {
      for (const p of rentPreset.split('-').filter(Boolean)) {
        tokens.push(p);
      }
    }
    if (houseType) tokens.push(houseType);
    if (orientation) tokens.push(orientation);
    if (!isSubway && nearSubway) tokens.push('mt1');
    if (hasElevator) tokens.push('dtf1');

    for (const t of extraTokens) {
      if (!tokens.includes(t)) tokens.push(t);
    }

    const pathParts = isSubway
      ? ['ditie', tokens.join('-')]
      : [channel, ...locationSegments, tokens.join('-')].filter(Boolean);

    const url = new URL(`${origin}/${pathParts.join('/')}/`);

    try {
      const origUrl = new URL(baseUrl || `${origin}/fangyuan/`);
      for (const [k, v] of origUrl.searchParams.entries()) {
        if (k === 'from_price' || k === 'to_price' || k === 'p' || k === 'page') continue;
        url.searchParams.set(k, v);
      }
    } catch (_) {
      // 忽略
    }

    if (hasCustomPrice) {
      url.searchParams.set('from_price', minPrice !== '' ? minPrice : '0');
      if (maxPrice !== '') {
        url.searchParams.set('to_price', maxPrice);
      }
    }

    return url.href;
  }

  /**
   * 尝试将 URL 匹配为可读的深圳位置名称（如 福田·园岭、9号线·泥岗）
   */
  function resolveLocationLabel(rawUrl) {
    const parsed = parseFilterUrl(rawUrl);
    if (parsed.isSubway) {
      const line = Catalog.SZ_SUBWAY_LINES.find((l) => l.code === parsed.subwayLineCode);
      if (line) {
        if (parsed.subwayStationCode && Array.isArray(line.stations)) {
          const st = line.stations.find((s) => s.code === parsed.subwayStationCode);
          if (st) return `${line.label}·${st.label}`;
        }
        return line.label;
      }
      return parsed.subwayLineCode ? `地铁 ${parsed.subwayLineCode}` : '深圳地铁';
    }

    const slug = parsed.locationSegments.join('/');
    if (!slug) return '全部深圳';
    for (const d of Catalog.SZ_DISTRICTS) {
      if (d.slug === slug) return `整个${d.label}`;
      const sub = (d.subAreas || []).find((s) => s.slug === slug);
      if (sub) return `${d.label}·${sub.label}`;
    }
    return slug;
  }

  function getWatchTargets(watch) {
    if (watch && Array.isArray(watch.targets) && watch.targets.length > 0) {
      return watch.targets;
    }
    if (watch && watch.url) {
      return [{ label: watch.name || resolveLocationLabel(watch.url), baseUrl: stripFiltersFromLocationUrl(watch.url), url: watch.url }];
    }
    return [];
  }

  function formatWatchSummary(watch) {
    const parts = [];
    if (watch.minPrice || watch.maxPrice) {
      const min = watch.minPrice || '0';
      const max = watch.maxPrice ? `${watch.maxPrice}元` : '不限';
      parts.push(`${min}-${max}`);
    } else if (watch.rentPreset) {
      const preset = Catalog.RENT_PRESETS.find((r) => r.token === watch.rentPreset);
      parts.push(preset ? preset.label : '指定租金段');
    } else {
      parts.push('租金不限');
    }

    const roomObj = Catalog.ROOM_TYPES.find((r) => r.value === (watch.roomType || ''));
    if (roomObj && roomObj.value) parts.push(roomObj.label);
    const rentObj = Catalog.RENT_TYPES.find((r) => r.value === (watch.rentType || ''));
    if (rentObj && rentObj.value) parts.push(rentObj.label);
    const houseObj = Catalog.HOUSE_TYPES.find((r) => r.value === (watch.houseType || ''));
    if (houseObj && houseObj.value) parts.push(houseObj.label);
    const orientObj = Catalog.ORIENTATIONS.find((r) => r.value === (watch.orientation || ''));
    if (orientObj && orientObj.value) parts.push(orientObj.label);
    if (watch.nearSubway) parts.push('近地铁');
    if (watch.hasElevator) parts.push('电梯房');
    if (watch.minArea || watch.maxArea) {
      const aMin = watch.minArea || '0';
      const aMax = watch.maxArea ? `${watch.maxArea}㎡` : '不限';
      parts.push(watch.minArea && !watch.maxArea ? `${watch.minArea}㎡以上` : `${aMin}-${aMax}`);
    }

    return parts.join(' · ');
  }

  function formatRelativeTime(timestamp) {
    if (!timestamp) return '';
    const diff = Date.now() - timestamp;
    const min = Math.floor(diff / 60000);
    if (min < 1) return '刚刚';
    if (min < 60) return `${min}分钟前`;
    const hour = Math.floor(min / 60);
    if (hour < 24) return `${hour}小时前`;
    const day = Math.floor(hour / 24);
    if (day < 30) return `${day}天前`;
    const d = new Date(timestamp);
    return `${d.getMonth() + 1}/${d.getDate()}`;
  }

  function formatFullTime(timestamp) {
    if (!timestamp) return '';
    const d = new Date(timestamp);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  async function getStorageValue(key, fallback) {
    if (hasChromeStorage) {
      return new Promise((resolve) => {
        chrome.storage.local.get([key], (res) => {
          if (chrome.runtime && chrome.runtime.lastError) {
            resolve(fallback);
            return;
          }
          resolve(res[key] !== undefined ? res[key] : fallback);
        });
      });
    }
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) {
      return fallback;
    }
  }

  async function setStorageValue(key, value) {
    if (hasChromeStorage) {
      return new Promise((resolve) => {
        chrome.storage.local.set({ [key]: value }, () => resolve());
      });
    }
    try {
      localStorage.setItem(key, JSON.stringify(value));
      if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
        window.dispatchEvent(new CustomEvent('ajk-local-storage-change', { detail: { key, value } }));
      }
    } catch (_) {
      // 忽略
    }
  }

  async function getHouses() {
    const data = await getStorageValue(STORAGE_KEYS.HOUSES, {});
    return data && typeof data === 'object' ? data : {};
  }

  async function saveHouses(houses) {
    await setStorageValue(STORAGE_KEYS.HOUSES, houses);
  }

  async function getSettings() {
    const saved = await getStorageValue(STORAGE_KEYS.SETTINGS, {});
    return { ...DEFAULT_SETTINGS, ...(saved || {}) };
  }

  async function saveSettings(partial) {
    const current = await getSettings();
    const next = { ...current, ...partial };
    await setStorageValue(STORAGE_KEYS.SETTINGS, next);
    return next;
  }

  async function upsertHouse(houseId, info = {}, options = {}) {
    if (!houseId) return null;
    const houses = await getHouses();
    const existing = houses[houseId];
    const now = Date.now();

    const nextStatus = options.status || (existing ? existing.status : 'viewed');
    const nextPriceText = info.price || (existing && existing.price) || '';
    const parsedPriceNum =
      info.priceNum !== undefined && info.priceNum !== null
        ? parsePriceNumber(info.priceNum)
        : parsePriceNumber(nextPriceText);
    const prevPriceNum = existing ? parsePriceNumber(existing.priceNum ?? existing.price) : null;
    const finalPriceNum = parsedPriceNum !== null ? parsedPriceNum : prevPriceNum;
    const initialPriceNum =
      (existing && existing.initialPriceNum) ||
      prevPriceNum ||
      finalPriceNum ||
      null;

    let priceHistory = existing && Array.isArray(existing.priceHistory) ? [...existing.priceHistory] : [];
    if (finalPriceNum !== null) {
      const lastHist = priceHistory[priceHistory.length - 1];
      if (!lastHist || lastHist.priceNum !== finalPriceNum) {
        priceHistory.push({ priceNum: finalPriceNum, at: now });
        if (priceHistory.length > 20) priceHistory = priceHistory.slice(-20);
      }
    }

    const priceDrop =
      initialPriceNum !== null && finalPriceNum !== null
        ? initialPriceNum - finalPriceNum
        : (existing && existing.priceDrop) || 0;

    const areaNum =
      info.areaNum !== undefined && info.areaNum !== null
        ? Number(info.areaNum)
        : (existing && existing.areaNum !== undefined ? existing.areaNum : parseAreaFromText(info.title || ''));

    const record = {
      id: houseId,
      status: nextStatus,
      title: info.title || (existing && existing.title) || '未命名房源',
      price: nextPriceText || (finalPriceNum ? `${finalPriceNum}元/月` : ''),
      priceNum: finalPriceNum,
      initialPriceNum,
      priceDrop,
      priceHistory,
      areaNum: Number.isFinite(areaNum) ? areaNum : null,
      roomText: info.roomText || (existing && existing.roomText) || '',
      rentType: info.rentType || (existing && existing.rentType) || '',
      buildDate: info.buildDate || (existing && existing.buildDate) || '',
      community: info.community || (existing && existing.community) || '',
      url: normalizeHouseUrl(info.url || (existing && existing.url) || ''),
      note: options.note !== undefined ? options.note : (existing && existing.note) || '',
      visitStage: options.visitStage !== undefined ? options.visitStage : ((existing && existing.visitStage) || ''),
      rating: options.rating !== undefined ? Number(options.rating) : ((existing && existing.rating) || 0),
      listingStatus: options.listingStatus !== undefined ? options.listingStatus : ((existing && existing.listingStatus) || 'active'),
      lastPriceCheckedAt: options.lastPriceCheckedAt !== undefined ? options.lastPriceCheckedAt : ((existing && existing.lastPriceCheckedAt) || 0),
      firstViewedAt: (existing && existing.firstViewedAt) || now,
      lastViewedAt: options.touchTime === false && existing ? existing.lastViewedAt : now,
      viewCount: options.incrementView
        ? ((existing && existing.viewCount) || 0) + 1
        : ((existing && existing.viewCount) || 1),
    };

    houses[houseId] = record;
    await saveHouses(houses);
    return record;
  }

  async function removeHouse(houseId) {
    if (!houseId) return;
    const houses = await getHouses();
    if (houses[houseId]) {
      delete houses[houseId];
      await saveHouses(houses);
    }
  }

  async function clearAllHouses() {
    await saveHouses({});
  }

  async function getGeoCache() {
    const cache = await getStorageValue(STORAGE_KEYS.GEO_CACHE, {});
    return cache && typeof cache === 'object' ? cache : {};
  }

  async function saveGeoCacheEntry(cacheKey, items) {
    if (!cacheKey || !Array.isArray(items) || items.length === 0) return;
    const cache = await getGeoCache();
    cache[cacheKey] = {
      updatedAt: Date.now(),
      items,
    };
    await setStorageValue(STORAGE_KEYS.GEO_CACHE, cache);
  }

  /* ==================== 新房盯盘任务管理 ==================== */

  async function getWatches() {
    const list = await getStorageValue(STORAGE_KEYS.WATCHES, []);
    return Array.isArray(list) ? list : [];
  }

  async function saveWatches(watches) {
    await setStorageValue(STORAGE_KEYS.WATCHES, watches);
  }

  async function upsertWatch(watchInput) {
    const watches = await getWatches();
    const now = Date.now();
    const id = watchInput.id || `w_${now}_${Math.random().toString(36).slice(2, 7)}`;
    const idx = watches.findIndex((w) => w.id === id);
    const existing = idx >= 0 ? watches[idx] : null;

    const minPrice = watchInput.minPrice !== undefined ? String(watchInput.minPrice).trim() : (existing ? existing.minPrice : '');
    const maxPrice = watchInput.maxPrice !== undefined ? String(watchInput.maxPrice).trim() : (existing ? existing.maxPrice : '');
    const rentPreset = (minPrice || maxPrice)
      ? ''
      : (watchInput.rentPreset !== undefined ? watchInput.rentPreset : (existing ? (existing.rentPreset || '') : ''));
    const roomType = watchInput.roomType !== undefined ? watchInput.roomType : (existing ? existing.roomType : '');
    const rentType = watchInput.rentType !== undefined ? watchInput.rentType : (existing ? existing.rentType : '');
    const houseType = watchInput.houseType !== undefined ? watchInput.houseType : (existing ? (existing.houseType || '') : '');
    const orientation = watchInput.orientation !== undefined ? watchInput.orientation : (existing ? (existing.orientation || '') : '');
    const nearSubway = watchInput.nearSubway !== undefined ? Boolean(watchInput.nearSubway) : Boolean(existing && existing.nearSubway);
    const hasElevator = watchInput.hasElevator !== undefined ? Boolean(watchInput.hasElevator) : Boolean(existing && existing.hasElevator);
    const minArea = watchInput.minArea !== undefined ? String(watchInput.minArea).trim() : (existing ? (existing.minArea || '') : '');
    const maxArea = watchInput.maxArea !== undefined ? String(watchInput.maxArea).trim() : (existing ? (existing.maxArea || '') : '');

    const filterOpts = {
      minPrice,
      maxPrice,
      rentPreset,
      roomType,
      rentType,
      houseType,
      orientation,
      nearSubway,
      hasElevator,
    };

    let rawTargets = [];
    if (Array.isArray(watchInput.targets) && watchInput.targets.length > 0) {
      rawTargets = watchInput.targets;
    } else if (watchInput.baseUrl || watchInput.url) {
      const singleUrl = buildWatchUrl(watchInput.baseUrl || watchInput.url, {
        districtSlug: watchInput.districtSlug,
        ...filterOpts,
      });
      rawTargets = [{
        label: watchInput.name || resolveLocationLabel(singleUrl),
        baseUrl: stripFiltersFromLocationUrl(singleUrl),
      }];
    } else if (existing) {
      rawTargets = getWatchTargets(existing);
    }

    const dedupTargets = [];
    const seenBase = new Set();
    for (const t of rawTargets) {
      const base = stripFiltersFromLocationUrl(t.baseUrl || t.url);
      if (!base || seenBase.has(base)) continue;
      seenBase.add(base);
      const finalUrl = buildWatchUrl(base, filterOpts);
      dedupTargets.push({
        label: (t.label || resolveLocationLabel(base)).trim(),
        baseUrl: base,
        url: finalUrl,
      });
    }

    const primaryUrl = (dedupTargets[0] && dedupTargets[0].url) || (existing && existing.url) || '';
    const prevSignature = existing
      ? getWatchTargets(existing).map((t) => t.url).sort().join('|')
      : '';
    const nextSignature = dedupTargets.map((t) => t.url).sort().join('|');
    const targetsChanged = existing && prevSignature !== nextSignature;

    const autoName =
      dedupTargets.length > 1
        ? `${dedupTargets.slice(0, 2).map((t) => t.label).join(' / ')}${dedupTargets.length > 2 ? ` 等${dedupTargets.length}处` : ''}`
        : (dedupTargets[0] && dedupTargets[0].label) || '新房监控';

    const record = {
      id,
      name: (watchInput.name && watchInput.name.trim()) || autoName,
      url: primaryUrl,
      targets: dedupTargets,
      minPrice,
      maxPrice,
      rentPreset,
      roomType,
      rentType,
      houseType,
      orientation,
      nearSubway,
      hasElevator,
      minArea,
      maxArea,
      intervalMinutes: Math.max(5, Number(watchInput.intervalMinutes || (existing && existing.intervalMinutes) || 15)),
      enabled: watchInput.enabled !== undefined ? Boolean(watchInput.enabled) : (existing ? existing.enabled : true),
      createdAt: (existing && existing.createdAt) || now,
      lastCheckedAt: targetsChanged ? 0 : ((existing && existing.lastCheckedAt) || 0),
      lastStatus: targetsChanged ? 'pending' : ((existing && existing.lastStatus) || 'pending'),
      lastError: targetsChanged ? '' : ((existing && existing.lastError) || ''),
      lastFoundCount: targetsChanged ? 0 : ((existing && existing.lastFoundCount) || 0),
      knownIds: targetsChanged ? [] : (watchInput.knownIds || (existing && existing.knownIds) || []),
    };

    if (idx >= 0) {
      watches[idx] = record;
    } else {
      watches.unshift(record);
    }

    await saveWatches(watches);
    return record;
  }

  async function deleteWatch(watchId) {
    const watches = await getWatches();
    await saveWatches(watches.filter((w) => w.id !== watchId));
  }

  /* ==================== 地图找房：小区看房状态管理 ==================== */

  async function getDituCommunities() {
    const data = await getStorageValue(STORAGE_KEYS.DITU_COMMS, {});
    return data && typeof data === 'object' ? data : {};
  }

  async function saveDituCommunities(mapObj) {
    await setStorageValue(STORAGE_KEYS.DITU_COMMS, mapObj || {});
  }

  async function upsertDituCommunity(commKey, updater) {
    if (!commKey) return null;
    const all = await getDituCommunities();
    const prev = all[commKey] || {
      key: commKey,
      id: '',
      name: '',
      buildDate: '',
      excluded: false,
      note: '',
      seenHouseIds: [],
      snapshots: {},
      newByFilter: {},
      updatedAt: Date.now(),
    };
    const next = typeof updater === 'function' ? updater(prev) : { ...prev, ...updater };
    next.updatedAt = Date.now();
    all[commKey] = next;
    await saveDituCommunities(all);
    return next;
  }

  /* ==================== 重点小区高优先级盯盘管理 ==================== */

  /**
   * 构造重点小区的安居客关键词检索监控链接（按最新发布 px3 排序）
   * 若只选了1种房型则直接拼入URL；若多选了多种房型（如三室+四室）则在URL不限房型，由后台严格二次校验所有选中房型！
   */
  function buildPriorityCommunityUrl(commConfig) {
    const origin = (commConfig && commConfig.origin) || Catalog.ORIGIN || 'https://sz.zu.anjuke.com';
    const name = (commConfig && commConfig.name ? commConfig.name : '').trim();
    const roomTypes = Array.isArray(commConfig && commConfig.roomTypes)
      ? commConfig.roomTypes.filter((r) => /^fx[1-5]$/i.test(r))
      : [];
    const rentType = (commConfig && commConfig.rentType) || '';
    const minPrice = commConfig && commConfig.minPrice !== undefined ? String(commConfig.minPrice).trim() : '';
    const maxPrice = commConfig && commConfig.maxPrice !== undefined ? String(commConfig.maxPrice).trim() : '';

    const tokens = ['px3'];
    if (roomTypes.length === 1) tokens.push(roomTypes[0]);
    if (rentType) tokens.push(rentType);

    const url = new URL(`${origin}/fangyuan/${tokens.join('-')}/`);
    if (name) url.searchParams.set('kw', name);
    if (minPrice !== '' || maxPrice !== '') {
      url.searchParams.set('from_price', minPrice !== '' ? minPrice : '0');
      if (maxPrice !== '') url.searchParams.set('to_price', maxPrice);
    }
    return url.href;
  }

  function formatPrioritySummary(pc) {
    const parts = [];
    const rooms = Array.isArray(pc.roomTypes) ? pc.roomTypes : [];
    if (rooms.length > 0) {
      const labels = rooms
        .map((code) => {
          const obj = Catalog.ROOM_TYPES.find((r) => r.value === code);
          return obj ? obj.label : code;
        })
        .filter(Boolean);
      parts.push(labels.join('/'));
    } else {
      parts.push('不限房型');
    }
    if (pc.rentType === 'x1') parts.push('整租');
    else if (pc.rentType === 'x2') parts.push('合租');
    if (pc.minPrice || pc.maxPrice) {
      parts.push(`${pc.minPrice || '0'}-${pc.maxPrice ? `${pc.maxPrice}元` : '不限'}`);
    }
    if (pc.minArea || pc.maxArea) {
      parts.push(pc.minArea && !pc.maxArea ? `${pc.minArea}㎡+` : `${pc.minArea || '0'}-${pc.maxArea || '不限'}㎡`);
    }
    return parts.join(' · ');
  }

  async function getPriorityCommunities() {
    const list = await getStorageValue(STORAGE_KEYS.PRIORITY_COMMS, []);
    return Array.isArray(list) ? list : [];
  }

  async function savePriorityCommunities(list) {
    await setStorageValue(STORAGE_KEYS.PRIORITY_COMMS, Array.isArray(list) ? list : []);
  }

  async function upsertPriorityCommunity(input) {
    const list = await getPriorityCommunities();
    const now = Date.now();
    const cleanName = (input.name || '').trim();
    if (!cleanName) return null;

    const existingIdx = list.findIndex(
      (item) =>
        (input.id && item.id === input.id) ||
        (input.commId && item.commId && item.commId === input.commId) ||
        item.name.replace(/\s+/g, '') === cleanName.replace(/\s+/g, '')
    );
    const existing = existingIdx >= 0 ? list[existingIdx] : null;

    const roomTypes = Array.isArray(input.roomTypes)
      ? Array.from(new Set(input.roomTypes.filter((r) => /^fx[1-5]$/i.test(r))))
      : (existing && Array.isArray(existing.roomTypes) ? existing.roomTypes : ['fx3', 'fx4']);

    const nextConfig = {
      id: (existing && existing.id) || input.id || `pc_${now}_${Math.random().toString(36).slice(2, 6)}`,
      commId: input.commId || (existing && existing.commId) || '',
      name: cleanName,
      origin: input.origin || (existing && existing.origin) || Catalog.ORIGIN || 'https://sz.zu.anjuke.com',
      roomTypes,
      rentType: input.rentType !== undefined ? input.rentType : (existing ? existing.rentType : 'x1'),
      minPrice: input.minPrice !== undefined ? String(input.minPrice).trim() : (existing ? existing.minPrice : ''),
      maxPrice: input.maxPrice !== undefined ? String(input.maxPrice).trim() : (existing ? existing.maxPrice : ''),
      minArea: input.minArea !== undefined ? String(input.minArea).trim() : (existing ? existing.minArea : ''),
      maxArea: input.maxArea !== undefined ? String(input.maxArea).trim() : (existing ? existing.maxArea : ''),
      intervalMinutes: Math.max(5, Number(input.intervalMinutes || (existing && existing.intervalMinutes) || 5)),
      enabled: input.enabled !== undefined ? Boolean(input.enabled) : (existing ? existing.enabled : true),
      createdAt: (existing && existing.createdAt) || now,
      lastCheckedAt: existing ? existing.lastCheckedAt : 0,
      lastStatus: existing ? existing.lastStatus : 'pending',
      lastError: existing ? existing.lastError : '',
      lastFoundCount: existing ? existing.lastFoundCount : 0,
      knownIds: input.knownIds || (existing && existing.knownIds) || [],
    };
    nextConfig.url = buildPriorityCommunityUrl(nextConfig);

    // 条件变更时重置检查时间戳但保留已有 knownIds（防把老房误报成新房）
    if (existing && existing.url !== nextConfig.url) {
      nextConfig.lastCheckedAt = 0;
      nextConfig.lastStatus = 'pending';
    }

    if (existingIdx >= 0) {
      list[existingIdx] = nextConfig;
    } else {
      list.unshift(nextConfig);
    }

    await savePriorityCommunities(list);
    return nextConfig;
  }

  async function deletePriorityCommunity(idOrName) {
    const list = await getPriorityCommunities();
    const norm = String(idOrName || '').replace(/\s+/g, '');
    const next = list.filter(
      (item) =>
        item.id !== idOrName &&
        item.commId !== idOrName &&
        item.name.replace(/\s+/g, '') !== norm
    );
    await savePriorityCommunities(next);
  }

  /* ==================== 新房提醒记录管理 ==================== */

  async function getAlerts() {
    const list = await getStorageValue(STORAGE_KEYS.ALERTS, []);
    return Array.isArray(list) ? list : [];
  }

  async function saveAlerts(alerts) {
    const trimmed = Array.isArray(alerts) ? alerts.slice(0, 200) : [];
    await setStorageValue(STORAGE_KEYS.ALERTS, trimmed);
  }

  async function markAlertsReadByHouseId(houseId) {
    if (!houseId) return;
    const alerts = await getAlerts();
    let changed = false;
    for (const a of alerts) {
      if (a.houseId === houseId && a.unread) {
        a.unread = false;
        changed = true;
      }
    }
    if (changed) await saveAlerts(alerts);
  }

  async function markAllAlertsRead() {
    const alerts = await getAlerts();
    let changed = false;
    for (const a of alerts) {
      if (a.unread) {
        a.unread = false;
        changed = true;
      }
    }
    if (changed) await saveAlerts(alerts);
  }

  async function clearAlerts() {
    await saveAlerts([]);
  }

  function onStorageChanged(callback) {
    if (hasChromeStorage && chrome.storage.onChanged) {
      chrome.storage.onChanged.addListener((changes, areaName) => {
        if (areaName !== 'local') return;
        const payload = {};
        let hit = false;
        if (changes[STORAGE_KEYS.HOUSES]) { payload.houses = changes[STORAGE_KEYS.HOUSES].newValue; hit = true; }
        if (changes[STORAGE_KEYS.SETTINGS]) { payload.settings = changes[STORAGE_KEYS.SETTINGS].newValue; hit = true; }
        if (changes[STORAGE_KEYS.WATCHES]) { payload.watches = changes[STORAGE_KEYS.WATCHES].newValue; hit = true; }
        if (changes[STORAGE_KEYS.ALERTS]) { payload.alerts = changes[STORAGE_KEYS.ALERTS].newValue; hit = true; }
        if (changes[STORAGE_KEYS.GEO_CACHE]) { payload.geoCache = changes[STORAGE_KEYS.GEO_CACHE].newValue; hit = true; }
        if (changes[STORAGE_KEYS.DITU_COMMS]) { payload.dituComms = changes[STORAGE_KEYS.DITU_COMMS].newValue; hit = true; }
        if (changes[STORAGE_KEYS.PRIORITY_COMMS]) { payload.priorityComms = changes[STORAGE_KEYS.PRIORITY_COMMS].newValue; hit = true; }
        if (hit) callback(payload);
      });
    } else if (typeof window !== 'undefined') {
      window.addEventListener('ajk-local-storage-change', (e) => {
        const { key, value } = e.detail || {};
        if (key === STORAGE_KEYS.HOUSES) callback({ houses: value });
        if (key === STORAGE_KEYS.SETTINGS) callback({ settings: value });
        if (key === STORAGE_KEYS.WATCHES) callback({ watches: value });
        if (key === STORAGE_KEYS.ALERTS) callback({ alerts: value });
        if (key === STORAGE_KEYS.DITU_COMMS) callback({ dituComms: value });
        if (key === STORAGE_KEYS.PRIORITY_COMMS) callback({ priorityComms: value });
      });
    }
  }

  globalScope.AJKMarkerStorage = {
    STORAGE_KEYS,
    DEFAULT_SETTINGS,
    STATUS_META,
    VISIT_STAGES,
    Catalog,
    RENT_PRESETS: Catalog.RENT_PRESETS,
    ROOM_TYPES: Catalog.ROOM_TYPES,
    RENT_TYPES: Catalog.RENT_TYPES,
    HOUSE_TYPES: Catalog.HOUSE_TYPES,
    ORIENTATIONS: Catalog.ORIENTATIONS,
    SZ_DISTRICTS: Catalog.SZ_DISTRICTS,
    SZ_SUBWAY_LINES: Catalog.SZ_SUBWAY_LINES,
    simpleHash,
    parseAreaFromText,
    parsePriceNumber,
    buildDuplicateKey,
    extractHouseIdFromUrl,
    isDetailPage,
    isListingPage,
    normalizeHouseUrl,
    isFilterSegment,
    stripFiltersFromLocationUrl,
    parseFilterUrl,
    buildWatchUrl,
    resolveLocationLabel,
    getWatchTargets,
    formatWatchSummary,
    formatRelativeTime,
    formatFullTime,
    getHouses,
    saveHouses,
    getSettings,
    saveSettings,
    upsertHouse,
    removeHouse,
    clearAllHouses,
    getGeoCache,
    saveGeoCacheEntry,
    getDituCommunities,
    saveDituCommunities,
    upsertDituCommunity,
    buildPriorityCommunityUrl,
    formatPrioritySummary,
    getPriorityCommunities,
    savePriorityCommunities,
    upsertPriorityCommunity,
    deletePriorityCommunity,
    getWatches,
    saveWatches,
    upsertWatch,
    deleteWatch,
    getAlerts,
    saveAlerts,
    markAlertsReadByHouseId,
    markAllAlertsRead,
    clearAlerts,
    onStorageChanged,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
