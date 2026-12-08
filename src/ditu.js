((globalScope) => {
  'use strict';

  const Store = globalScope.AJKMarkerStorage;
  if (!Store) return;

  const CITY =
    typeof location !== 'undefined' && location.hostname
      ? location.hostname.split('.')[0] || 'sz'
      : 'sz';

  // 深圳热门上班/通勤参考点（百度坐标系近似值，用于地图快速测算直线通勤距离）
  const SZ_WORK_PRESETS = [
    { name: '不设上班地', lat: 0, lng: 0 },
    { name: '福田CBD(市民中心)', lat: 22.5485, lng: 114.0661 },
    { name: '华强北', lat: 22.5482, lng: 114.0932 },
    { name: '车公庙', lat: 22.5416, lng: 114.0355 },
    { name: '科技园(高新园)', lat: 22.5467, lng: 113.9587 },
    { name: '后海/海岸城', lat: 22.5236, lng: 113.9472 },
    { name: '前海中心', lat: 22.5320, lng: 113.9035 },
    { name: '罗湖国贸/东门', lat: 22.5460, lng: 114.1246 },
    { name: '深圳北站', lat: 22.6152, lng: 114.0355 },
    { name: '坂田华为基地', lat: 22.6585, lng: 114.0660 },
  ];

  function parseBuildYear(text) {
    const m = String(text || '').match(/(19\d{2}|20\d{2})/);
    return m ? Number(m[1]) : 0;
  }

  /**
   * Haversine 球面距离公式（返回公里数，保留1位小数）
   */
  function calcDistanceKm(lat1, lng1, lat2, lng2) {
    const a1 = Number(lat1);
    const o1 = Number(lng1);
    const a2 = Number(lat2);
    const o2 = Number(lng2);
    if (!a1 || !o1 || !a2 || !o2) return null;
    const toRad = (deg) => (deg * Math.PI) / 180;
    const R = 6371;
    const dLat = toRad(a2 - a1);
    const dLng = toRad(o2 - o1);
    const sinLat = Math.sin(dLat / 2);
    const sinLng = Math.sin(dLng / 2);
    const h = sinLat * sinLat + Math.cos(toRad(a1)) * Math.cos(toRad(a2)) * sinLng * sinLng;
    const km = 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
    return Math.round(km * 10) / 10;
  }

  /**
   * 规范化小区名（用于跨列表页/地图页/提醒记录关联同一小区）
   */
  function normalizeCommuName(name) {
    return (name || '').replace(/\s+/g, '').trim();
  }

  /**
   * 解析地图气泡或抽屉标题中的套数文本（如 "20套" -> 20）
   */
  function parseCountText(text) {
    const m = String(text || '').match(/(\d+)/);
    return m ? Number(m[1]) : 0;
  }

  /**
   * 核心纯函数：计算地图上某个小区气泡的视觉状态与角标信息
   * 状态优先级：
   *   1. 有 NEW 上新（套数较上次增加 / 出现未看新房ID / 监控发现该小区新房）→ 恢复亮绿 + NEW 角标（若同时有兴趣则保留金橙高亮 + NEW）
   *   2. 小区内有「★ 有兴趣」房源 → 金橙色高亮 + ★ 角标
   *   3. 该小区房源全部已点击看过（且无有兴趣、无更新）或手动排除小区 → 灰色 + 已看全/已排除
   *   4. 看过部分房源 → 保持绿色 + 已看X/N 进度角标
   *   5. 从未看过 → 保持安居客默认绿色
   */
  function evaluateCommunityVisualState(commRecord, currentCount, filterSig, housesMap, alertsList) {
    const commName = normalizeCommuName(commRecord && commRecord.name);
    const snapshot =
      commRecord && commRecord.snapshots && commRecord.snapshots[filterSig]
        ? commRecord.snapshots[filterSig]
        : null;
    const newEntry =
      commRecord && commRecord.newByFilter && commRecord.newByFilter[filterSig]
        ? commRecord.newByFilter[filterSig]
        : null;

    // 汇总该小区所有关联房源中标记为「★ 有兴趣」(favorite) 的数量
    const favIdSet = new Set();
    const seenIds = (commRecord && Array.isArray(commRecord.seenHouseIds)) ? commRecord.seenHouseIds : [];
    for (const hid of seenIds) {
      if (housesMap[hid] && housesMap[hid].status === 'favorite') {
        favIdSet.add(hid);
      }
    }
    if (commName && housesMap) {
      for (const [hid, rec] of Object.entries(housesMap)) {
        if (rec && rec.status === 'favorite' && rec.community) {
          const recComm = normalizeCommuName(rec.community);
          if (recComm === commName || recComm.includes(commName)) {
            favIdSet.add(hid);
          }
        }
      }
    }
    const favCount = favIdSet.size;

    // 计算当前筛选快照中已看房源数
    const snapIds = (snapshot && Array.isArray(snapshot.houseIds)) ? snapshot.houseIds : [];
    const viewedInSnap = snapIds.filter((hid) => Boolean(housesMap && housesMap[hid])).length;

    // 判断是否有 NEW 更新
    let countIncrease = 0;
    if (snapshot && snapshot.count > 0 && currentCount > snapshot.count) {
      countIncrease = currentCount - snapshot.count;
    }

    const unseenNewIds = (newEntry && Array.isArray(newEntry.houseIds))
      ? newEntry.houseIds.filter((hid) => !(housesMap && housesMap[hid]))
      : [];

    const unreadAlertCount = Array.isArray(alertsList) && commName
      ? alertsList.filter(
          (a) =>
            a &&
            a.unread &&
            !(housesMap && a.houseId && housesMap[a.houseId]) &&
            a.community &&
            normalizeCommuName(a.community).includes(commName)
        ).length
      : 0;

    const newCount = Math.max(countIncrease, unseenNewIds.length, unreadAlertCount);
    const hasNew = newCount > 0;

    // 判断是否「全部看过且没有有兴趣且无更新」
    const excluded = Boolean(commRecord && commRecord.excluded);
    let allViewed = false;
    if (!hasNew && favCount === 0) {
      if (excluded) {
        allViewed = true;
      } else if (snapshot && snapIds.length > 0 && currentCount > 0) {
        const coveredAll =
          snapIds.length >= currentCount ||
          (snapshot.allLoaded && currentCount <= snapshot.count);
        if (coveredAll && viewedInSnap >= snapIds.length) {
          allViewed = true;
        }
      }
    }

    let mode = 'fresh';
    if (hasNew) {
      mode = 'new';
    } else if (favCount > 0) {
      mode = 'fav';
    } else if (allViewed) {
      mode = 'gray';
    } else if (viewedInSnap > 0) {
      mode = 'partial';
    }

    return {
      mode,
      hasNew,
      newCount,
      favCount,
      viewedCount: viewedInSnap,
      totalCount: currentCount,
      allViewed,
      excluded,
      note: (commRecord && commRecord.note) || '',
    };
  }

  // 导出核心纯函数方便单元测试
  globalScope.AJKDituEngine = {
    SZ_WORK_PRESETS,
    normalizeCommuName,
    parseCountText,
    parseBuildYear,
    calcDistanceKm,
    evaluateCommunityVisualState,
  };

  // 非浏览器 DOM 环境直接返回（用于 Node 单元测试）
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return;
  }

  /* ==================== 浏览器端地图页主逻辑 ==================== */

  const state = {
    houses: {},
    dituComms: {},
    priorityComms: [],
    alerts: [],
    settings: { ...Store.DEFAULT_SETTINGS },
    activePopover: null,
    activePriorityModal: null,
    mapPanelEl: null,
    mapPanelCollapsed: false,
    commuBarEl: null,
    cardsMap: new Map(), // cardEl -> { id, propId, areaNum, priceNum, isShared, info, bar, areaTag, badge, starBtn, newBadge, noteChip }
    areaByPropId: new Map(), // propId -> areaNum（被动从安居客地图接口捕获）
    lastSyncedDrawerKey: '',
    isRendering: false,
  };

  function findPriorityComm(commId, commName) {
    const norm = normalizeCommuName(commName);
    return (state.priorityComms || []).find(
      (pc) =>
        (commId && pc.commId && pc.commId === commId) ||
        (norm && normalizeCommuName(pc.name) === norm)
    ) || null;
  }

  function closePriorityModal() {
    if (state.activePriorityModal) {
      state.activePriorityModal.remove();
      state.activePriorityModal = null;
    }
  }

  function openPriorityModal(ctx, existingPc) {
    closePriorityModal();
    const backdrop = document.createElement('div');
    backdrop.className = 'ajk-dt-modal-backdrop';
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closePriorityModal();
    });

    const modal = document.createElement('div');
    modal.className = 'ajk-dt-modal';

    const h4 = document.createElement('h4');
    h4.textContent = `🎯 重点小区高优推送 · ${ctx.name}`;
    const desc = document.createElement('p');
    desc.className = 'ajk-dt-modal-desc';
    desc.textContent = '设为重点小区后，后台会每5~10分钟优先盯盘；只要放出你勾选的房型（支持同时勾选三室+四室等），立刻置顶常驻桌面弹窗提醒！';

    // 多选房型（默认选中三室+四室）
    const selectedRooms = new Set(
      existingPc && Array.isArray(existingPc.roomTypes)
        ? existingPc.roomTypes
        : ['fx3', 'fx4']
    );

    const fRoom = document.createElement('div');
    fRoom.className = 'ajk-dt-mfield';
    const lRoom = document.createElement('label');
    lRoom.textContent = '关注房型（可多选，全不选表示不限房型）';
    const roomWrap = document.createElement('div');
    roomWrap.className = 'ajk-dt-room-chips';
    for (const r of Store.ROOM_TYPES) {
      if (!r.value) continue;
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = `ajk-dt-room-chip${selectedRooms.has(r.value) ? ' is-checked' : ''}`;
      chip.textContent = r.label;
      chip.addEventListener('click', () => {
        if (selectedRooms.has(r.value)) {
          selectedRooms.delete(r.value);
          chip.classList.remove('is-checked');
        } else {
          selectedRooms.add(r.value);
          chip.classList.add('is-checked');
        }
      });
      roomWrap.appendChild(chip);
    }
    fRoom.append(lRoom, roomWrap);

    // 租房类型
    const fRent = document.createElement('div');
    fRent.className = 'ajk-dt-mfield';
    const lRent = document.createElement('label');
    lRent.textContent = '租房类型';
    const sRent = document.createElement('select');
    sRent.className = 'ajk-dt-mselect';
    for (const rt of Store.RENT_TYPES) {
      const opt = document.createElement('option');
      opt.value = rt.value;
      opt.textContent = rt.label;
      const defVal = existingPc ? existingPc.rentType : 'x1';
      if (rt.value === defVal) opt.selected = true;
      sRent.appendChild(opt);
    }
    fRent.append(lRent, sRent);

    // 租金区间
    const fPrice = document.createElement('div');
    fPrice.className = 'ajk-dt-mfield';
    const lPrice = document.createElement('label');
    lPrice.textContent = '租金区间（元/月，留空不限）';
    const pPair = document.createElement('div');
    pPair.className = 'ajk-dt-pair';
    const iMinP = document.createElement('input');
    iMinP.type = 'number';
    iMinP.min = '0';
    iMinP.className = 'ajk-dt-minput';
    iMinP.placeholder = '最低如 0';
    iMinP.value = existingPc ? (existingPc.minPrice || '') : '';
    const pDash = document.createElement('span');
    pDash.textContent = '—';
    const iMaxP = document.createElement('input');
    iMaxP.type = 'number';
    iMaxP.min = '0';
    iMaxP.className = 'ajk-dt-minput';
    iMaxP.placeholder = '最高如 6500';
    iMaxP.value = existingPc ? (existingPc.maxPrice || '') : '6500';
    pPair.append(iMinP, pDash, iMaxP);
    fPrice.append(lPrice, pPair);

    // 面积区间
    const fArea = document.createElement('div');
    fArea.className = 'ajk-dt-mfield';
    const lArea = document.createElement('label');
    lArea.textContent = '面积区间（㎡，留空不限）';
    const aPair = document.createElement('div');
    aPair.className = 'ajk-dt-pair';
    const iMinA = document.createElement('input');
    iMinA.type = 'number';
    iMinA.min = '0';
    iMinA.className = 'ajk-dt-minput';
    iMinA.placeholder = '最小如 70';
    iMinA.value = existingPc ? (existingPc.minArea || '') : '';
    const aDash = document.createElement('span');
    aDash.textContent = '—';
    const iMaxA = document.createElement('input');
    iMaxA.type = 'number';
    iMaxA.min = '0';
    iMaxA.className = 'ajk-dt-minput';
    iMaxA.placeholder = '最大留空不限';
    iMaxA.value = existingPc ? (existingPc.maxArea || '') : '';
    aPair.append(iMinA, aDash, iMaxA);
    fArea.append(lArea, aPair);

    // 高优检查频率
    const fInt = document.createElement('div');
    fInt.className = 'ajk-dt-mfield';
    const lInt = document.createElement('label');
    lInt.textContent = '高优先级检查频率';
    const sInt = document.createElement('select');
    sInt.className = 'ajk-dt-mselect';
    for (const m of [5, 10, 15, 30]) {
      const opt = document.createElement('option');
      opt.value = String(m);
      opt.textContent = `每 ${m} 分钟优先检查${m === 5 ? '（最快响应）' : ''}`;
      if (m === Number((existingPc && existingPc.intervalMinutes) || 5)) opt.selected = true;
      sInt.appendChild(opt);
    }
    fInt.append(lInt, sInt);

    // 底部按钮
    const foot = document.createElement('div');
    foot.className = 'ajk-dt-modal-foot';

    if (existingPc) {
      const rmBtn = document.createElement('button');
      rmBtn.type = 'button';
      rmBtn.className = 'ajk-dt-btn';
      rmBtn.style.color = '#dc2626';
      rmBtn.textContent = '取消重点';
      rmBtn.addEventListener('click', async () => {
        await Store.deletePriorityCommunity(existingPc.id);
        state.priorityComms = await Store.getPriorityCommunities();
        closePriorityModal();
        renderAll();
      });
      foot.appendChild(rmBtn);
    }

    const rightBtns = document.createElement('div');
    rightBtns.className = 'ajk-dt-modal-foot-right';
    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'ajk-dt-btn';
    cancelBtn.textContent = '关闭';
    cancelBtn.addEventListener('click', closePriorityModal);

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'ajk-dt-btn ajk-dt-btn--priority is-on';
    saveBtn.textContent = existingPc ? '保存修改' : '开启高优推送';
    saveBtn.addEventListener('click', async () => {
      const saved = await Store.upsertPriorityCommunity({
        id: existingPc ? existingPc.id : undefined,
        commId: ctx.commId,
        name: ctx.name,
        origin: location.origin,
        roomTypes: Array.from(selectedRooms),
        rentType: sRent.value,
        minPrice: iMinP.value.trim(),
        maxPrice: iMaxP.value.trim(),
        minArea: iMinA.value.trim(),
        maxArea: iMaxA.value.trim(),
        intervalMinutes: Number(sInt.value || 5),
        enabled: true,
      });
      state.priorityComms = await Store.getPriorityCommunities();
      closePriorityModal();
      renderAll();

      if (saved && typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
        chrome.runtime.sendMessage({ type: 'CHECK_PRIORITY_COMM_NOW', id: saved.id }, () => {
          void chrome.runtime.lastError;
        });
      }
    });

    rightBtns.append(cancelBtn, saveBtn);
    foot.appendChild(rightBtns);

    modal.append(h4, desc, fRoom, fRent, fPrice, fArea, fInt, foot);
    backdrop.appendChild(modal);
    document.body.appendChild(backdrop);
    state.activePriorityModal = backdrop;
  }

  function makeCommKey(commId, commName) {
    if (commId) return `${CITY}:id:${commId}`;
    return `${CITY}:name:${normalizeCommuName(commName)}`;
  }

  /**
   * 按 commId 或 commName 查找本地保存的小区状态记录
   */
  function findCommRecord(commId, commName) {
    const byIdKey = commId ? makeCommKey(commId, commName) : '';
    if (byIdKey && state.dituComms[byIdKey]) {
      return { key: byIdKey, record: state.dituComms[byIdKey] };
    }
    const targetNorm = normalizeCommuName(commName);
    if (targetNorm) {
      for (const [k, rec] of Object.entries(state.dituComms)) {
        if (rec && normalizeCommuName(rec.name) === targetNorm) {
          return { key: k, record: rec };
        }
      }
    }
    return {
      key: byIdKey || makeCommKey('', commName),
      record: null,
    };
  }

  /**
   * 读取当前顶部筛选栏（租金/类型/房型/更多）的组合签名，避免切换筛选条件时误判 NEW
   */
  function getCurrentFilterSignature() {
    const readVal = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return '0';
      const dv = el.getAttribute('data-val');
      if (dv !== null && dv !== '') return dv.trim();
      return (el.textContent || '').replace(/\s+/g, '').trim() || '0';
    };
    const p = readVal('#priceid');
    const t = readVal('#sel-type [data-val]');
    const r = readVal('#sel-rooms [data-val]');
    const m = readVal('#sel-more [data-val]');
    return `p=${p}|t=${t}|r=${r}|m=${m}`;
  }

  /**
   * 读取左侧抽屉当前打开的小区上下文（若处于全区列表模式则返回 null）
   */
  function getOpenCommunityContext() {
    const detail = document.getElementById('commu_detail');
    if (!detail) return null;
    const style = window.getComputedStyle(detail);
    if (style.display === 'none' || style.visibility === 'hidden') return null;

    const link = detail.querySelector('h3.commu-name-block a');
    const name = link ? link.textContent.replace(/\s+/g, ' ').trim() : '';
    if (!name) return null;

    let commId = '';
    if (link && link.href) {
      const m = link.href.match(/\/community\/view\/(\d+)/);
      if (m) commId = m[1];
    }
    // 兜底：从当前选中的地图气泡 .ol-commu.commu-cur 拿 data-id
    if (!commId) {
      const activeBubble = document.querySelector('.ol-commu.commu-cur');
      if (activeBubble) {
        const bName = (activeBubble.querySelector('.ol-commu-name')?.textContent || '').trim();
        if (normalizeCommuName(bName) === normalizeCommuName(name)) {
          commId = activeBubble.getAttribute('data-id') || activeBubble.id || '';
        }
      }
    }

    const numEl = document.querySelector('.sortbar-wrap .resinfo-head .num-name');
    const totalCount = numEl ? parseCountText(numEl.textContent) : 0;

    const lastTip = document.getElementById('last-tip');
    const allLoaded = Boolean(lastTip && window.getComputedStyle(lastTip).display !== 'none');

    const buildEl = detail.querySelector('.commu-detail-line em');
    const buildDate = buildEl ? buildEl.textContent.trim() : '';

    let lat = 0;
    let lng = 0;
    const activeBubble =
      (commId && document.querySelector(`.ol-commu[data-id="${commId}"]`)) ||
      document.querySelector('.ol-commu.commu-cur');
    if (activeBubble) {
      lat = Number(activeBubble.getAttribute('data-lat') || 0);
      lng = Number(activeBubble.getAttribute('data-lng') || 0);
    }

    return {
      commId,
      name,
      totalCount,
      allLoaded,
      buildDate,
      lat,
      lng,
      commKey: makeCommKey(commId, name),
    };
  }

  function swallowEvent(e) {
    e.stopPropagation();
    if (e.type === 'click' || e.type === 'auxclick') {
      e.preventDefault();
    }
  }

  function bindSwallowEvents(el) {
    ['mousedown', 'mouseup', 'pointerdown', 'auxclick'].forEach((evt) => {
      el.addEventListener(evt, (e) => e.stopPropagation());
    });
  }

  /* ==================== 左侧房源卡片 (.item-mod) 渲染与交互 ==================== */

  function extractMapCardData(card) {
    const detailUrl = card.getAttribute('data-detailurl') || '';
    const propId = card.getAttribute('data-propid') || card.getAttribute('propid') || '';

    let houseId = Store.extractHouseIdFromUrl(detailUrl);
    if (!houseId && propId && /^\d{5,}$/.test(propId.trim())) {
      houseId = `fy:${propId.trim()}`;
    }

    const title = (card.querySelector('.item-info h4')?.textContent || '').replace(/\s+/g, ' ').trim();
    const price = (card.querySelector('.price-d')?.textContent || '').replace(/\s+/g, ' ').trim();
    const priceMatch = price.match(/(\d+)/);
    const priceNum = priceMatch ? Number(priceMatch[1]) : 999999;
    const community = (card.querySelector('.communame-d')?.textContent || '').replace(/\s+/g, ' ').trim();
    const specsText = (card.querySelector('.item-info-d')?.textContent || '').replace(/\s+/g, ' ').trim();
    const isShared = /合租|单间/.test(specsText) || /合租|单间/.test(title);
    const roomMatch = specsText.match(/(\d+\s*室(?:\s*\d+\s*厅)?)/);
    const roomText = roomMatch ? roomMatch[1].replace(/\s+/g, '') : '';
    const rentType = isShared ? 'x2' : (/整租/.test(specsText) ? 'x1' : '');
    const cleanPropId = propId.trim();
    const areaFromBridge = cleanPropId && state.areaByPropId.has(cleanPropId)
      ? state.areaByPropId.get(cleanPropId)
      : null;
    const areaNum =
      areaFromBridge ??
      Store.parseAreaFromText(specsText) ??
      Store.parseAreaFromText(title);

    if (!houseId && (title || community)) {
      houseId = `fp:${Store.simpleHash(`${CITY}|${title}|${community}|${price}`)}`;
    }

    const openCtx = getOpenCommunityContext();
    const buildDate = openCtx && normalizeCommuName(openCtx.name) === normalizeCommuName(community)
      ? openCtx.buildDate
      : '';

    return {
      id: houseId,
      propId: cleanPropId,
      areaNum,
      roomText,
      priceNum,
      isShared,
      info: {
        title: title || '未命名房源',
        price,
        priceNum: priceNum < 999999 ? priceNum : null,
        areaNum,
        roomText,
        rentType,
        buildDate,
        community,
        url: Store.normalizeHouseUrl(detailUrl || (cleanPropId ? `${location.origin}/fangyuan/${cleanPropId}` : location.href)),
      },
    };
  }

  function closePopover() {
    if (state.activePopover) {
      state.activePopover.remove();
      state.activePopover = null;
    }
  }

  function openPopover(entry, anchorEl, focusNote = false) {
    const prevId = state.activePopover && state.activePopover.dataset.houseId;
    closePopover();
    if (prevId === entry.id && !focusNote) return;

    const record = state.houses[entry.id];
    const pop = document.createElement('div');
    pop.className = 'ajk-dt-popover';
    pop.dataset.houseId = entry.id;
    bindSwallowEvents(pop);
    pop.addEventListener('click', (e) => e.stopPropagation());

    const head = document.createElement('div');
    head.className = 'ajk-dt-popover-head';
    const metaInfo = document.createElement('span');
    metaInfo.textContent = record
      ? `看过 ${record.viewCount || 1} 次 · ${Store.formatRelativeTime(record.lastViewedAt)}`
      : '选择这套房源的标记状态';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'ajk-dt-popover-close';
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', closePopover);
    head.append(metaInfo, closeBtn);
    pop.appendChild(head);

    const grid = document.createElement('div');
    grid.className = 'ajk-dt-status-grid';

    const statusOpts = [
      { key: 'viewed', label: '✓ 已看过' },
      { key: 'favorite', label: '★ 有兴趣' },
      { key: 'rejected', label: '✕ 排除' },
      { key: 'clear', label: '取消' },
    ];

    const noteRow = document.createElement('div');
    noteRow.className = 'ajk-dt-note-row';
    const noteInput = document.createElement('input');
    noteInput.type = 'text';
    noteInput.className = 'ajk-dt-note-input';
    noteInput.placeholder = '写看房备注（如：楼层好、无电梯）';
    noteInput.maxLength = 120;
    noteInput.value = (record && record.note) || '';

    for (const opt of statusOpts) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ajk-dt-status-btn';
      btn.dataset.status = opt.key;
      btn.textContent = opt.label;
      if (record && record.status === opt.key) btn.classList.add('is-active');
      btn.addEventListener('click', async () => {
        if (opt.key === 'clear') {
          await Store.removeHouse(entry.id);
          delete state.houses[entry.id];
        } else {
          const saved = await Store.upsertHouse(entry.id, entry.info, {
            status: opt.key,
            note: noteInput.value.trim(),
            incrementView: !record,
          });
          if (saved) state.houses[entry.id] = saved;
          await Store.markAlertsReadByHouseId(entry.id);
        }
        await syncCurrentDrawerSnapshot(false);
        renderAll();
        closePopover();
      });
      grid.appendChild(btn);
    }
    pop.appendChild(grid);

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'ajk-dt-note-save';
    saveBtn.textContent = '保存';
    const saveNote = async () => {
      const saved = await Store.upsertHouse(entry.id, entry.info, {
        status: (record && record.status) || 'viewed',
        note: noteInput.value.trim(),
        incrementView: !record,
      });
      if (saved) state.houses[entry.id] = saved;
      await syncCurrentDrawerSnapshot(false);
      renderAll();
      closePopover();
    };
    saveBtn.addEventListener('click', saveNote);
    noteInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        saveNote();
      } else if (e.key === 'Escape') {
        closePopover();
      }
    });

    noteRow.append(noteInput, saveBtn);
    pop.appendChild(noteRow);
    document.body.appendChild(pop);
    state.activePopover = pop;

    const rect = anchorEl.getBoundingClientRect();
    const popRect = pop.getBoundingClientRect();
    let left = rect.left;
    let top = rect.bottom + 6;
    if (left + popRect.width > window.innerWidth - 12) {
      left = Math.max(12, window.innerWidth - popRect.width - 12);
    }
    if (top + popRect.height > window.innerHeight - 12) {
      top = Math.max(12, rect.top - popRect.height - 6);
    }
    pop.style.left = `${Math.round(left)}px`;
    pop.style.top = `${Math.round(top)}px`;

    if (focusNote) {
      noteInput.focus();
      noteInput.select();
    }
  }

  function isHouseMarkedNewInCurrentDrawer(houseId) {
    if (state.houses[houseId]) return false;
    if (state.alerts.some((a) => a.unread && a.houseId === houseId)) return true;

    const ctx = getOpenCommunityContext();
    if (!ctx) return false;
    const { record } = findCommRecord(ctx.commId, ctx.name);
    if (!record || !record.newByFilter) return false;
    const filterSig = getCurrentFilterSignature();
    const newEntry = record.newByFilter[filterSig];
    return Boolean(newEntry && Array.isArray(newEntry.houseIds) && newEntry.houseIds.includes(houseId));
  }

  function setTagVisible(el, visible) {
    if (!el) return;
    el.hidden = !visible;
    el.style.setProperty('display', visible ? 'inline-flex' : 'none', 'important');
  }

  function renderCard(card) {
    const entry = state.cardsMap.get(card);
    if (!entry) return;

    const record = state.houses[entry.id];
    const isNew = !record && isHouseMarkedNewInCurrentDrawer(entry.id);
    const statusKey = record ? record.status : '';

    // 同步被动捕获到的最新面积
    if (entry.propId && state.areaByPropId.has(entry.propId)) {
      entry.areaNum = state.areaByPropId.get(entry.propId);
      entry.info.areaNum = entry.areaNum;
    }

    // 面积标签展示
    if (entry.areaTag) {
      if (entry.areaNum !== null && Number.isFinite(entry.areaNum)) {
        entry.areaTag.textContent = `${entry.areaNum}㎡`;
        setTagVisible(entry.areaTag, true);
      } else {
        setTagVisible(entry.areaTag, false);
      }
    }

    // 中介「一房多发」重复提示标签
    if (entry.dupTag) {
      if (entry.dupCount > 1) {
        setTagVisible(entry.dupTag, true);
        entry.dupTag.classList.toggle('ajk-dt-dup-tag--sub', Boolean(entry.isSecondaryDup));
        entry.dupTag.textContent = entry.isSecondaryDup ? '🔁 疑似重复' : `🔁 同套×${entry.dupCount}`;
        entry.dupTag.title = entry.dupTooltip || '同小区同户型疑似中介一房多发';
      } else {
        setTagVisible(entry.dupTag, false);
      }
    }

    // 降价 / 下架标签
    if (entry.dropTag) {
      if (record && (record.priceDrop > 0 || record.listingStatus === 'offline')) {
        setTagVisible(entry.dropTag, true);
        entry.dropTag.textContent = record.listingStatus === 'offline' ? '已下架' : `📉 降${record.priceDrop}元`;
      } else {
        setTagVisible(entry.dropTag, false);
      }
    }

    card.classList.toggle('ajk-dt-card--viewed', statusKey === 'viewed');
    card.classList.toggle('ajk-dt-card--favorite', statusKey === 'favorite');
    card.classList.toggle('ajk-dt-card--rejected', statusKey === 'rejected');
    const hideByUnviewed = Boolean(record && state.settings.dituSidebarOnlyUnviewed && record.status !== 'favorite');
    const hideByWhole = Boolean(state.settings.dituSidebarOnlyWhole && entry.isShared);
    const hideByDup = Boolean(entry.isSecondaryDup && state.settings.collapseDuplicates && statusKey !== 'favorite');
    let hideByArea = false;
    if (entry.areaNum !== null && Number.isFinite(entry.areaNum) && statusKey !== 'favorite') {
      const minA = state.settings.dituMinArea !== '' && state.settings.dituMinArea !== undefined ? Number(state.settings.dituMinArea) : 0;
      const maxA = state.settings.dituMaxArea !== '' && state.settings.dituMaxArea !== undefined ? Number(state.settings.dituMaxArea) : 0;
      if ((minA > 0 && entry.areaNum < minA) || (maxA > 0 && entry.areaNum > maxA)) {
        hideByArea = true;
      }
    }
    card.classList.toggle('ajk-dt-card--hidden', hideByUnviewed || hideByWhole || hideByArea || hideByDup);

    const nextBadgeClass = record
      ? `ajk-dt-badge ajk-dt-badge--${(Store.STATUS_META[record.status] || Store.STATUS_META.viewed).key}`
      : 'ajk-dt-badge ajk-dt-badge--unviewed';
    if (entry.badge.className !== nextBadgeClass) {
      entry.badge.className = nextBadgeClass;
    }

    if (record) {
      const meta = Store.STATUS_META[record.status] || Store.STATUS_META.viewed;
      const rel = Store.formatRelativeTime(record.lastViewedAt);
      entry.badge.textContent = rel ? `${meta.shortText} · ${rel}` : meta.shortText;
      entry.badge.title = `${meta.label}（看过${record.viewCount || 1}次）\n点击修改状态或添加备注`;
    } else {
      entry.badge.textContent = '+ 标记';
      entry.badge.title = '手动标记状态或添加备注（点击房源会自动标为已看过）';
    }

    // 1键「☆ 有兴趣」按钮：未标有兴趣时显示；已标有兴趣时不再重复显示第二个黄色胶囊，改为轻量「取消兴趣」
    const isFav = Boolean(record && record.status === 'favorite');
    entry.starBtn.classList.toggle('ajk-dt-star-btn--cancel', isFav);
    entry.starBtn.textContent = isFav ? '取消兴趣' : '☆ 有兴趣';
    entry.starBtn.title = isFav
      ? '取消「有兴趣」高亮（恢复为普通已看过）'
      : '一键标为「有兴趣」并在地图高亮此小区';

    // NEW 角标（已看过的房源绝不显示）
    setTagVisible(entry.newBadge, isNew);

    // 备注条
    const noteText = record && record.note ? record.note.trim() : '';
    if (noteText) {
      setTagVisible(entry.noteChip, true);
      const txtEl = entry.noteChip.querySelector('.ajk-dt-note-text');
      if (txtEl) txtEl.textContent = noteText;
      entry.noteChip.title = `备注：${noteText}\n点击编辑`;
    } else {
      setTagVisible(entry.noteChip, false);
    }
  }

  function processSidebarCards() {
    const listRoot = document.getElementById('j-house-list');
    if (!listRoot) return;

    const cards = listRoot.querySelectorAll('.item-mod');
    for (const card of cards) {
      if (state.cardsMap.has(card)) continue;

      const parsed = extractMapCardData(card);
      if (!parsed.id) continue;

      card.classList.add('ajk-dt-card');

      const bar = document.createElement('div');
      bar.className = 'ajk-dt-card-bar';
      bindSwallowEvents(bar);
      bar.addEventListener('click', (e) => swallowEvent(e));

      const newBadge = document.createElement('span');
      newBadge.className = 'ajk-dt-new-badge';
      newBadge.textContent = '✨ NEW';
      setTagVisible(newBadge, false);

      const areaTag = document.createElement('span');
      areaTag.className = 'ajk-dt-area-tag';
      setTagVisible(areaTag, false);

      const dupTag = document.createElement('span');
      dupTag.className = 'ajk-dt-dup-tag';
      setTagVisible(dupTag, false);

      const dropTag = document.createElement('span');
      dropTag.className = 'ajk-dt-drop-tag';
      setTagVisible(dropTag, false);

      const badge = document.createElement('button');
      badge.type = 'button';
      badge.className = 'ajk-dt-badge ajk-dt-badge--unviewed';

      const starBtn = document.createElement('button');
      starBtn.type = 'button';
      starBtn.className = 'ajk-dt-star-btn';

      const noteChip = document.createElement('span');
      noteChip.className = 'ajk-dt-note-chip';
      setTagVisible(noteChip, false);
      const noteIcon = document.createElement('span');
      noteIcon.textContent = '📝';
      const noteText = document.createElement('span');
      noteText.className = 'ajk-dt-note-text';
      noteChip.append(noteIcon, noteText);

      bar.append(newBadge, areaTag, dupTag, dropTag, badge, starBtn, noteChip);

      // 挂载到卡片最底部独立整行（clear: both），彻底避开右侧价格绝对定位
      card.appendChild(bar);

      const entry = {
        id: parsed.id,
        propId: parsed.propId,
        areaNum: parsed.areaNum,
        roomText: parsed.roomText,
        priceNum: parsed.priceNum,
        isShared: parsed.isShared,
        dupCount: 1,
        isSecondaryDup: false,
        dupTooltip: '',
        info: parsed.info,
        bar,
        areaTag,
        dupTag,
        dropTag,
        badge,
        starBtn,
        newBadge,
        noteChip,
      };
      state.cardsMap.set(card, entry);

      badge.addEventListener('click', (e) => {
        swallowEvent(e);
        openPopover(entry, badge, false);
      });

      noteChip.addEventListener('click', (e) => {
        swallowEvent(e);
        openPopover(entry, noteChip, true);
      });

      starBtn.addEventListener('click', async (e) => {
        swallowEvent(e);
        const existing = state.houses[entry.id];
        const nextStatus = existing && existing.status === 'favorite' ? 'viewed' : 'favorite';
        const saved = await Store.upsertHouse(entry.id, entry.info, {
          status: nextStatus,
          incrementView: !existing,
        });
        if (saved) state.houses[entry.id] = saved;
        await Store.markAlertsReadByHouseId(entry.id);
        await syncCurrentDrawerSnapshot(false);
        renderAll();
      });

      // 点击房源卡片本身（打开详情页）时立即在界面消掉 NEW 标签、打上「✓ 已看过」并持久化同步
      const handleCardClick = async (e) => {
        if (!state.settings.autoMarkOnClick) return;
        if (e.type === 'auxclick' && e.button !== 1) return;
        if (e.target && e.target.closest && e.target.closest('.ajk-dt-card-bar, .ajk-dt-popover')) {
          return;
        }
        const existing = state.houses[entry.id];
        const now = Date.now();
        // 1. 立即乐观更新内存与 DOM，让 ✨ NEW 标签点击瞬间消失
        state.houses[entry.id] = {
          ...(existing || {}),
          ...entry.info,
          id: entry.id,
          status: existing ? existing.status : 'viewed',
          lastViewedAt: now,
          viewCount: ((existing && existing.viewCount) || 0) + 1,
        };
        state.alerts = state.alerts.map((a) =>
          a.houseId === entry.id ? { ...a, unread: false } : a
        );
        renderCard(card);
        renderMapBubbles();

        // 2. 持久化写入 storage 并同步小区快照
        const saved = await Store.upsertHouse(entry.id, entry.info, {
          status: existing ? existing.status : 'viewed',
          incrementView: true,
        });
        if (saved) state.houses[entry.id] = saved;
        await Store.markAlertsReadByHouseId(entry.id);
        await syncCurrentDrawerSnapshot(false);
        renderAll();
      };

      card.addEventListener('click', handleCardClick, true);
      card.addEventListener('auxclick', handleCardClick, true);

      renderCard(card);
    }

    // 清理已被安居客替换移除的旧卡片引用
    for (const [card] of state.cardsMap) {
      if (!document.contains(card)) {
        state.cardsMap.delete(card);
      }
    }
  }

  /* ==================== 同步当前打开小区的房源快照与 NEW 检测 ==================== */

  async function syncCurrentDrawerSnapshot(detectNewIds = true) {
    const ctx = getOpenCommunityContext();
    if (!ctx) return;

    const loadedIds = [];
    for (const [card, entry] of state.cardsMap) {
      if (document.contains(card) && entry.id) {
        loadedIds.push(entry.id);
      }
    }
    if (loadedIds.length === 0 && ctx.totalCount === 0) return;

    const filterSig = getCurrentFilterSignature();
    const { key, record } = findCommRecord(ctx.commId, ctx.name);

    const updated = await Store.upsertDituCommunity(key, (prev) => {
      const base = record ? { ...record } : { ...prev };
      base.key = key;
      if (ctx.commId) base.id = ctx.commId;
      base.name = ctx.name;
      if (ctx.buildDate) base.buildDate = ctx.buildDate;
      base.snapshots = { ...(base.snapshots || {}) };
      base.newByFilter = { ...(base.newByFilter || {}) };

      const prevSnap = base.snapshots[filterSig];
      const prevSnapIds = prevSnap && Array.isArray(prevSnap.houseIds) ? prevSnap.houseIds : [];
      const prevSnapSet = new Set(prevSnapIds);

      // 仅当上一次快照是 60 秒前记录的（非同一次打开/滚动加载），才把新出现的未看房源标为 NEW
      const existingNewIds = (base.newByFilter[filterSig] && Array.isArray(base.newByFilter[filterSig].houseIds))
        ? base.newByFilter[filterSig].houseIds
        : [];
      let nextNewIds = existingNewIds.filter((hid) => !state.houses[hid]);

      const snapAgeMs = prevSnap && prevSnap.updatedAt ? (Date.now() - prevSnap.updatedAt) : 0;
      const isReturnVisit = Boolean(prevSnap && prevSnapIds.length > 0 && snapAgeMs > 60 * 1000);
      const countJumped = Boolean(prevSnap && prevSnap.count > 0 && ctx.totalCount > prevSnap.count);

      if (detectNewIds && (isReturnVisit || countJumped)) {
        for (const hid of loadedIds) {
          if (!prevSnapSet.has(hid) && !state.houses[hid] && !nextNewIds.includes(hid)) {
            nextNewIds.push(hid);
          }
        }
      }

      if (nextNewIds.length > 0) {
        base.newByFilter[filterSig] = {
          houseIds: nextNewIds,
          updatedAt: Date.now(),
        };
      } else {
        delete base.newByFilter[filterSig];
      }

      const mergedSnapIds = Array.from(new Set([...loadedIds, ...prevSnapIds]));
      // 读取当前地图气泡上的套数，确保打开并看完新房后快照套数与地图气泡对齐，气泡 NEW 立即消失
      let bubbleCount = 0;
      const matchingBubble =
        (ctx.commId && document.querySelector(`.ol-commu[data-id="${ctx.commId}"]`)) ||
        document.querySelector('.ol-commu.commu-cur');
      if (matchingBubble) {
        bubbleCount = parseCountText(matchingBubble.querySelector('.ol-commu-count')?.textContent || '');
      }
      const finalCount = Math.max(ctx.totalCount || 0, bubbleCount, mergedSnapIds.length);
      base.snapshots[filterSig] = {
        count: finalCount,
        houseIds: mergedSnapIds.slice(0, 300),
        allLoaded: ctx.allLoaded || mergedSnapIds.length >= finalCount,
        updatedAt: Date.now(),
      };

      const prevSeen = Array.isArray(base.seenHouseIds) ? base.seenHouseIds : [];
      base.seenHouseIds = Array.from(new Set([...loadedIds, ...prevSeen])).slice(0, 500);

      // 若发现新房，且此前手动排除过该小区，自动取消排除让其重新亮绿提示 NEW
      if (nextNewIds.length > 0 && base.excluded) {
        base.excluded = false;
      }

      return base;
    });

    if (updated) {
      state.dituComms[key] = updated;
    }
  }

  /* ==================== 左侧小区抽屉快捷助手条 ==================== */

  function renderCommuBar() {
    const sortbarWrap = document.querySelector('.sortbar-wrap');
    const ctx = getOpenCommunityContext();

    if (!sortbarWrap || !ctx) {
      if (state.commuBarEl) {
        state.commuBarEl.remove();
        state.commuBarEl = null;
      }
      return;
    }

    if (!state.commuBarEl || !document.contains(state.commuBarEl)) {
      const bar = document.createElement('div');
      bar.className = 'ajk-dt-commu-bar';
      sortbarWrap.insertAdjacentElement('afterend', bar);
      state.commuBarEl = bar;
    }

    // 用户正在输入小区备注时不重绘输入框，避免打断输入焦点
    const activeEl = document.activeElement;
    if (activeEl && state.commuBarEl.contains(activeEl) && activeEl.tagName === 'INPUT') {
      return;
    }

    const loadedEntries = [];
    for (const [card, entry] of state.cardsMap) {
      if (document.contains(card)) loadedEntries.push(entry);
    }

    let viewedCnt = 0;
    let favCnt = 0;
    for (const e of loadedEntries) {
      const rec = state.houses[e.id];
      if (!rec) continue;
      viewedCnt++;
      if (rec.status === 'favorite') favCnt++;
    }

    const { key, record } = findCommRecord(ctx.commId, ctx.name);
    const isExcluded = Boolean(record && record.excluded);
    const currentNote = (record && record.note) || '';

    const bar = state.commuBarEl;
    bar.textContent = '';

    // 统计行（含直线通勤距离显示）
    const statsRow = document.createElement('div');
    statsRow.className = 'ajk-dt-commu-stats';
    const leftStat = document.createElement('span');
    leftStat.append('本小区已看 ');
    const stStrong = document.createElement('strong');
    stStrong.textContent = `${viewedCnt}`;
    const displayTotal = Math.max(ctx.totalCount, loadedEntries.length);
    leftStat.append(stStrong, ` / ${displayTotal} 套`);
    if (favCnt > 0) {
      const fSpan = document.createElement('span');
      fSpan.style.color = '#d97706';
      fSpan.style.fontWeight = '700';
      fSpan.textContent = ` · ★ 有兴趣 ${favCnt}`;
      leftStat.appendChild(fSpan);
    }
    statsRow.appendChild(leftStat);

    const anchor = state.settings.dituWorkAnchor;
    if (anchor && anchor.lat && anchor.lng && ctx.lat && ctx.lng) {
      const km = calcDistanceKm(ctx.lat, ctx.lng, anchor.lat, anchor.lng);
      if (km !== null) {
        const distEl = document.createElement('span');
        distEl.className = 'ajk-dt-dist-pill';
        distEl.textContent = `距${anchor.name.slice(0, 5)} ${km}km`;
        distEl.title = `距「${anchor.name}」直线距离约 ${km} 公里`;
        statsRow.appendChild(distEl);
      }
    }
    bar.appendChild(statsRow);

    // 快捷按钮行
    const actionsRow = document.createElement('div');
    actionsRow.className = 'ajk-dt-commu-actions';

    const onlyUnviewedBtn = document.createElement('button');
    onlyUnviewedBtn.type = 'button';
    onlyUnviewedBtn.className = `ajk-dt-btn${state.settings.dituSidebarOnlyUnviewed ? ' is-on' : ''}`;
    onlyUnviewedBtn.textContent = '只看未看';
    onlyUnviewedBtn.title = '隐藏本小区已看过/已排除的房源（保留★有兴趣）';
    onlyUnviewedBtn.addEventListener('click', async () => {
      state.settings = await Store.saveSettings({
        dituSidebarOnlyUnviewed: !state.settings.dituSidebarOnlyUnviewed,
      });
      renderAll();
    });

    const onlyWholeBtn = document.createElement('button');
    onlyWholeBtn.type = 'button';
    onlyWholeBtn.className = `ajk-dt-btn${state.settings.dituSidebarOnlyWhole ? ' is-on' : ''}`;
    onlyWholeBtn.textContent = '仅看整租';
    onlyWholeBtn.title = '在本小区列表里隐藏合租/单间房源';
    onlyWholeBtn.addEventListener('click', async () => {
      state.settings = await Store.saveSettings({
        dituSidebarOnlyWhole: !state.settings.dituSidebarOnlyWhole,
      });
      renderAll();
    });

    const priceSortBtn = document.createElement('button');
    priceSortBtn.type = 'button';
    priceSortBtn.className = `ajk-dt-btn${state.settings.dituSidebarPriceSort ? ' is-on' : ''}`;
    priceSortBtn.textContent = '价格↑';
    priceSortBtn.title = '将已加载房源按月租从低到高排序（★有兴趣自动排前面）';
    priceSortBtn.addEventListener('click', async () => {
      const next = !state.settings.dituSidebarPriceSort;
      state.settings = await Store.saveSettings({
        dituSidebarPriceSort: next,
        dituSidebarAreaSort: next ? false : state.settings.dituSidebarAreaSort,
      });
      renderAll();
    });

    const areaSortBtn = document.createElement('button');
    areaSortBtn.type = 'button';
    areaSortBtn.className = `ajk-dt-btn${state.settings.dituSidebarAreaSort ? ' is-on' : ''}`;
    areaSortBtn.textContent = '面积↓';
    areaSortBtn.title = '将已加载房源按面积从大到小排序（★有兴趣自动排前面）';
    areaSortBtn.addEventListener('click', async () => {
      const next = !state.settings.dituSidebarAreaSort;
      state.settings = await Store.saveSettings({
        dituSidebarAreaSort: next,
        dituSidebarPriceSort: next ? false : state.settings.dituSidebarPriceSort,
      });
      renderAll();
    });

    const markAllBtn = document.createElement('button');
    markAllBtn.type = 'button';
    markAllBtn.className = 'ajk-dt-btn';
    markAllBtn.textContent = loadedEntries.length < ctx.totalCount
      ? `✓ 已加载全标已看(${loadedEntries.length})`
      : '✓ 本小区全标已看';
    markAllBtn.title = '把当前已加载房源全部标为已看过，若无有兴趣房源且已加载全部则地图气泡立即变灰';
    markAllBtn.addEventListener('click', async () => {
      for (const e of loadedEntries) {
        if (!state.houses[e.id]) {
          const saved = await Store.upsertHouse(e.id, e.info, {
            status: 'viewed',
            incrementView: true,
          });
          if (saved) state.houses[e.id] = saved;
          await Store.markAlertsReadByHouseId(e.id);
        }
      }
      await syncCurrentDrawerSnapshot(false);
      renderAll();
    });

    const excludeBtn = document.createElement('button');
    excludeBtn.type = 'button';
    excludeBtn.className = `ajk-dt-btn ajk-dt-btn--danger${isExcluded ? ' is-on' : ''}`;
    excludeBtn.textContent = isExcluded ? '已排除小区(恢复)' : '✕ 排除小区';
    excludeBtn.title = '不考虑这个小区？一键在地图上置灰（后续有新房上架仍会自动恢复亮绿并提示NEW）';
    excludeBtn.addEventListener('click', async () => {
      const filterSig = getCurrentFilterSignature();
      const updated = await Store.upsertDituCommunity(key, (prev) => {
        const next = record ? { ...record } : { ...prev };
        next.key = key;
        if (ctx.commId) next.id = ctx.commId;
        next.name = ctx.name;
        next.excluded = !isExcluded;
        if (next.excluded && next.newByFilter) {
          delete next.newByFilter[filterSig];
        }
        return next;
      });
      if (updated) state.dituComms[key] = updated;
      renderAll();
    });

    const dupCollapseBtn = document.createElement('button');
    dupCollapseBtn.type = 'button';
    dupCollapseBtn.className = `ajk-dt-btn${state.settings.collapseDuplicates ? ' is-on' : ''}`;
    dupCollapseBtn.textContent = '折叠重复房';
    dupCollapseBtn.title = '自动折叠本小区疑似中介一房多发的重复房源（保留最低价和★有兴趣）';
    dupCollapseBtn.addEventListener('click', async () => {
      state.settings = await Store.saveSettings({
        collapseDuplicates: !state.settings.collapseDuplicates,
      });
      renderAll();
    });

    const priorityPc = findPriorityComm(ctx.commId, ctx.name);
    const priorityBtn = document.createElement('button');
    priorityBtn.type = 'button';
    priorityBtn.className = `ajk-dt-btn ajk-dt-btn--priority${priorityPc && priorityPc.enabled ? ' is-on' : ''}`;
    if (priorityPc && priorityPc.enabled) {
      const rTxt = (priorityPc.roomTypes || [])
        .map((c) => (Store.ROOM_TYPES.find((r) => r.value === c)?.label || c))
        .join('/');
      priorityBtn.textContent = rTxt ? `🎯 重点(${rTxt})` : '🎯 重点小区';
      priorityBtn.title = `高优监控中：${Store.formatPrioritySummary(priorityPc)}（每${priorityPc.intervalMinutes}分钟）\n点击修改条件或取消重点`;
    } else {
      priorityBtn.textContent = '🎯 设为重点小区';
      priorityBtn.title = '标记为重点小区：放出你筛选的三房/四房等房型时，立刻高优先级弹窗推送！';
    }
    priorityBtn.addEventListener('click', () => openPriorityModal(ctx, priorityPc));

    actionsRow.append(priorityBtn, onlyUnviewedBtn, onlyWholeBtn, dupCollapseBtn, priceSortBtn, areaSortBtn, markAllBtn, excludeBtn);
    bar.appendChild(actionsRow);

    // 修正 .list-content-wrap 高度，避免插入快捷条后底部房源被推出视口
    const listWrap = document.querySelector('.list-content-wrap');
    if (listWrap) {
      const wrapTop = listWrap.getBoundingClientRect().top;
      if (wrapTop > 0 && wrapTop < window.innerHeight - 120) {
        listWrap.style.maxHeight = `${Math.floor(window.innerHeight - wrapTop - 6)}px`;
        listWrap.style.overflowY = 'auto';
      }
    }

    // 小区备注行
    const noteRow = document.createElement('div');
    noteRow.className = 'ajk-dt-commu-note-row';
    const noteInput = document.createElement('input');
    noteInput.type = 'text';
    noteInput.className = 'ajk-dt-commu-note-input';
    noteInput.placeholder = '给这个小区加备注（如：楼龄老/无电梯/离地铁近）';
    noteInput.value = currentNote;
    noteInput.maxLength = 100;

    const noteSaveBtn = document.createElement('button');
    noteSaveBtn.type = 'button';
    noteSaveBtn.className = 'ajk-dt-btn';
    noteSaveBtn.textContent = '存备注';

    const saveCommuNote = async () => {
      const val = noteInput.value.trim();
      const updated = await Store.upsertDituCommunity(key, (prev) => {
        const next = record ? { ...record } : { ...prev };
        next.key = key;
        if (ctx.commId) next.id = ctx.commId;
        next.name = ctx.name;
        next.note = val;
        return next;
      });
      if (updated) state.dituComms[key] = updated;
      noteSaveBtn.textContent = '已存';
      setTimeout(() => {
        if (document.contains(noteSaveBtn)) noteSaveBtn.textContent = '存备注';
      }, 1000);
      renderMapBubbles();
    };

    noteSaveBtn.addEventListener('click', saveCommuNote);
    noteInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        saveCommuNote();
      }
    });

    noteRow.append(noteInput, noteSaveBtn);
    bar.appendChild(noteRow);
  }

  /* ==================== 地图小区气泡 (.ol-commu) 状态渲染 ==================== */

  function renderMapBubbles() {
    const bubbles = document.querySelectorAll('.ol-commu');
    const filterSig = getCurrentFilterSignature();

    let totalVisible = 0;
    let priorityCommunities = 0;
    let favCommunities = 0;
    let newCommunities = 0;
    let grayCommunities = 0;

    for (const bubble of bubbles) {
      const commId = bubble.getAttribute('data-id') || bubble.id || '';
      const nameEl = bubble.querySelector('.ol-commu-name');
      const countEl = bubble.querySelector('.ol-commu-count');
      const commName = nameEl ? nameEl.textContent.replace(/\s+/g, ' ').trim() : '';
      if (!commName) continue;

      totalVisible++;
      const currentCount = countEl ? parseCountText(countEl.textContent) : 0;
      const buildDateStr = bubble.getAttribute('data-builddate') || '';
      const buildYear = parseBuildYear(buildDateStr);
      const bLat = Number(bubble.getAttribute('data-lat') || 0);
      const bLng = Number(bubble.getAttribute('data-lng') || 0);
      const anchor = state.settings.dituWorkAnchor;
      const distKm = (anchor && anchor.lat && anchor.lng && bLat && bLng)
        ? calcDistanceKm(bLat, bLng, anchor.lat, anchor.lng)
        : null;

      const { record } = findCommRecord(commId, commName);
      const priorityPc = findPriorityComm(commId, commName);
      const isPriority = Boolean(priorityPc && priorityPc.enabled);
      const dummyRec = record || { id: commId, name: commName };
      const visual = evaluateCommunityVisualState(
        dummyRec,
        currentCount,
        filterSig,
        state.houses,
        state.alerts
      );

      bubble.classList.add('ajk-dt-bubble');

      const isFav = visual.favCount > 0;
      const isNew = visual.hasNew;
      // 重点小区绝不置灰（保持紫红高亮持续等待目标房型放出）
      const isGray = !isPriority && visual.mode === 'gray';

      if (isPriority) priorityCommunities++;
      if (isFav) favCommunities++;
      if (isNew) newCommunities++;
      if (isGray) grayCommunities++;

      const minYear = Number(state.settings.dituMinBuildYear || 0);
      const maxKm = Number(state.settings.dituMaxDistanceKm || 0);
      const isSelectedBubble = bubble.classList.contains('commu-cur');

      let shouldHide = false;
      if (state.settings.dituOnlyPriority && !isPriority) {
        shouldHide = true;
      } else if (state.settings.dituOnlyFav && !isFav) {
        shouldHide = true;
      } else if (state.settings.dituOnlyNew && !isNew) {
        shouldHide = true;
      } else if (state.settings.dituHideGray && isGray && !isSelectedBubble) {
        shouldHide = true;
      }
      // 楼龄筛选（未标有兴趣/重点且非当前选中时按竣工年份过滤）
      if (!shouldHide && minYear > 0 && buildYear > 0 && buildYear < minYear && !isFav && !isPriority && !isSelectedBubble) {
        shouldHide = true;
      }
      // 通勤距离筛选
      if (!shouldHide && maxKm > 0 && distKm !== null && distKm > maxKm && !isFav && !isPriority && !isSelectedBubble) {
        shouldHide = true;
      }

      bubble.classList.toggle('ajk-dt-bubble--priority', isPriority);
      bubble.classList.toggle('ajk-dt-bubble--fav', isFav);
      bubble.classList.toggle('ajk-dt-bubble--new', isNew);
      bubble.classList.toggle('ajk-dt-bubble--gray', isGray);
      bubble.classList.toggle('ajk-dt-bubble--hidden', shouldHide);

      // 渲染气泡右上角状态角标（🎯重点 / ★有兴趣 / NEW / 已看进度 / 已看全）
      let tagsBox = bubble.querySelector('.ajk-dt-pin-tags');
      if (!tagsBox) {
        tagsBox = document.createElement('span');
        tagsBox.className = 'ajk-dt-pin-tags';
        bubble.appendChild(tagsBox);
      }
      tagsBox.textContent = '';

      if (isPriority) {
        const pTag = document.createElement('span');
        pTag.className = 'ajk-dt-pin-tag ajk-dt-pin-tag--priority';
        pTag.textContent = '🎯重点';
        tagsBox.appendChild(pTag);
      }
      if (visual.favCount > 0) {
        const favTag = document.createElement('span');
        favTag.className = 'ajk-dt-pin-tag ajk-dt-pin-tag--fav';
        favTag.textContent = `★${visual.favCount}`;
        tagsBox.appendChild(favTag);
      }
      if (visual.hasNew) {
        const newTag = document.createElement('span');
        newTag.className = 'ajk-dt-pin-tag ajk-dt-pin-tag--new';
        newTag.textContent = visual.newCount > 1 ? `NEW+${visual.newCount}` : 'NEW';
        tagsBox.appendChild(newTag);
      } else if (isGray) {
        const doneTag = document.createElement('span');
        doneTag.className = 'ajk-dt-pin-tag ajk-dt-pin-tag--done';
        doneTag.textContent = visual.excluded ? '✕已排除' : '✓已看全';
        tagsBox.appendChild(doneTag);
      } else if (visual.mode === 'partial' && visual.totalCount > 0) {
        const partTag = document.createElement('span');
        partTag.className = 'ajk-dt-pin-tag ajk-dt-pin-tag--partial';
        partTag.textContent = `${visual.viewedCount}/${visual.totalCount}`;
        tagsBox.appendChild(partTag);
      }

      // 悬停提示（含重点小区规则、竣工年份与直线通勤距离）
      const tipParts = [`${commName}（当前 ${currentCount} 套${buildDateStr ? ` · ${buildDateStr}建` : ''}）`];
      if (isPriority) tipParts.push(`🎯 重点小区高优盯盘：${Store.formatPrioritySummary(priorityPc)}（每${priorityPc.intervalMinutes}分）`);
      if (distKm !== null && anchor) tipParts.push(`📍 距${anchor.name}直线约 ${distKm} km`);
      if (visual.hasNew) tipParts.push(`🔥 发现 ${visual.newCount} 套上新房源`);
      if (visual.favCount > 0) tipParts.push(`★ 有兴趣房源 ${visual.favCount} 套`);
      if (isGray) tipParts.push(visual.excluded ? '✕ 已手动排除此小区' : '✓ 本小区已全部看过');
      else if (visual.viewedCount > 0) tipParts.push(`已看过 ${visual.viewedCount} / ${currentCount} 套`);
      if (visual.note) tipParts.push(`📝 小区备注：${visual.note}`);
      bubble.title = tipParts.join('\n');
    }

    renderMapPanel({
      totalVisible,
      priorityCommunities,
      favCommunities,
      newCommunities,
      grayCommunities,
    });
  }

  /* ==================== 地图右下角悬浮控制面板与图例 ==================== */

  function renderMapPanel(stats) {
    if (!state.mapPanelEl || !document.contains(state.mapPanelEl)) {
      const panel = document.createElement('div');
      panel.className = 'ajk-dt-map-panel';
      document.body.appendChild(panel);
      state.mapPanelEl = panel;
    }

    const panel = state.mapPanelEl;
    panel.textContent = '';

    if (state.mapPanelCollapsed) {
      panel.classList.add('ajk-dt-map-panel--collapsed');
      const title = document.createElement('div');
      title.className = 'ajk-dt-panel-title';
      const dot = document.createElement('span');
      dot.className = 'ajk-dt-dot';
      const txt = document.createElement('span');
      txt.textContent = `地图助手 · ★${stats.favCommunities} · NEW ${stats.newCommunities}`;
      title.append(dot, txt);
      panel.appendChild(title);
      panel.onclick = () => {
        state.mapPanelCollapsed = false;
        renderMapBubbles();
      };
      return;
    }

    panel.classList.remove('ajk-dt-map-panel--collapsed');
    panel.onclick = null;

    const head = document.createElement('div');
    head.className = 'ajk-dt-panel-head';
    const titleBox = document.createElement('div');
    titleBox.className = 'ajk-dt-panel-title';
    const dot = document.createElement('span');
    dot.className = 'ajk-dt-dot';
    const tSpan = document.createElement('span');
    tSpan.textContent = '地图看房助手';
    titleBox.append(dot, tSpan);

    const collapseBtn = document.createElement('button');
    collapseBtn.type = 'button';
    collapseBtn.className = 'ajk-dt-collapse-btn';
    collapseBtn.textContent = '−';
    collapseBtn.title = '收起面板';
    collapseBtn.addEventListener('click', () => {
      state.mapPanelCollapsed = true;
      renderMapBubbles();
    });

    head.append(titleBox, collapseBtn);
    panel.appendChild(head);

    // 本屏小区统计
    const statsEl = document.createElement('div');
    statsEl.className = 'ajk-dt-panel-stats';
    statsEl.textContent = `本屏 ${stats.totalVisible} · 🎯重点 ${stats.priorityCommunities || 0} · ★有兴趣 ${stats.favCommunities} · NEW ${stats.newCommunities} · 已看全 ${stats.grayCommunities}`;
    panel.appendChild(statsEl);

    // 一键地图筛选按钮
    const filtersEl = document.createElement('div');
    filtersEl.className = 'ajk-dt-panel-filters';

    const makeFilterBtn = (key, label, exclusiveClearKeys = []) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `ajk-dt-btn${state.settings[key] ? ' is-on' : ''}`;
      btn.textContent = label;
      btn.addEventListener('click', async () => {
        const nextVal = !state.settings[key];
        const patch = { [key]: nextVal };
        if (nextVal) {
          for (const k of exclusiveClearKeys) patch[k] = false;
        }
        state.settings = await Store.saveSettings(patch);
        renderMapBubbles();
      });
      return btn;
    };

    filtersEl.append(
      makeFilterBtn('dituHideGray', '隐藏已看全(灰)', ['dituOnlyFav', 'dituOnlyNew', 'dituOnlyPriority']),
      makeFilterBtn('dituOnlyPriority', '只看🎯重点', ['dituHideGray', 'dituOnlyFav', 'dituOnlyNew']),
      makeFilterBtn('dituOnlyFav', '只看★有兴趣', ['dituHideGray', 'dituOnlyNew', 'dituOnlyPriority']),
      makeFilterBtn('dituOnlyNew', '只看NEW', ['dituHideGray', 'dituOnlyFav', 'dituOnlyPriority'])
    );
    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
      const cmpBtn = document.createElement('button');
      cmpBtn.type = 'button';
      cmpBtn.className = 'ajk-dt-btn';
      cmpBtn.textContent = '📊 对比表';
      cmpBtn.title = '打开全屏横向看房对比表并支持导出 Excel(CSV)';
      cmpBtn.addEventListener('click', () => {
        chrome.runtime.sendMessage({ type: 'OPEN_COMPARE_PAGE' }, () => {
          void chrome.runtime.lastError;
        });
      });
      filtersEl.appendChild(cmpBtn);
    }
    panel.appendChild(filtersEl);

    // 楼龄快捷筛选（直接利用地图气泡自带的竣工年份 data-builddate）
    const yearRow = document.createElement('div');
    yearRow.className = 'ajk-dt-panel-row';
    const yearLabel = document.createElement('label');
    yearLabel.textContent = '楼龄筛选';
    const yearSel = document.createElement('select');
    yearSel.className = 'ajk-dt-select';
    for (const [val, txt] of [[0, '不限楼龄'], [2000, '2000年后建成'], [2005, '2005年后建成'], [2010, '2010年后(次新)'], [2015, '2015年后(较新)']]) {
      const opt = document.createElement('option');
      opt.value = String(val);
      opt.textContent = txt;
      if (Number(state.settings.dituMinBuildYear || 0) === val) opt.selected = true;
      yearSel.appendChild(opt);
    }
    yearSel.addEventListener('change', async () => {
      state.settings = await Store.saveSettings({ dituMinBuildYear: Number(yearSel.value || 0) });
      renderMapBubbles();
    });
    yearRow.append(yearLabel, yearSel);
    panel.appendChild(yearRow);

    // 面积筛选（应用于左侧小区房源列表，自动从地图接口或标题识别㎡）
    const areaRow = document.createElement('div');
    areaRow.className = 'ajk-dt-panel-row';
    const areaLabel = document.createElement('label');
    areaLabel.textContent = '面积筛选';

    const areaSel = document.createElement('select');
    areaSel.className = 'ajk-dt-select';
    const curMinA = String(state.settings.dituMinArea || '');
    const curMaxA = String(state.settings.dituMaxArea || '');
    const areaOpts = [
      ['', '', '不限面积'],
      ['50', '', '50㎡以上'],
      ['70', '', '70㎡以上'],
      ['80', '', '80㎡以上'],
      ['90', '', '90㎡以上'],
      ['100', '', '100㎡以上'],
      ['120', '', '120㎡以上'],
    ];
    let hitPreset = false;
    for (const [aMin, aMax, aTxt] of areaOpts) {
      const opt = document.createElement('option');
      opt.value = `${aMin}|${aMax}`;
      opt.textContent = aTxt;
      if (curMinA === aMin && curMaxA === aMax) {
        opt.selected = true;
        hitPreset = true;
      }
      areaSel.appendChild(opt);
    }
    if (!hitPreset) {
      const cOpt = document.createElement('option');
      cOpt.value = 'custom';
      cOpt.textContent = `${curMinA || 0}-${curMaxA || '不限'}㎡`;
      cOpt.selected = true;
      areaSel.appendChild(cOpt);
    }
    areaSel.addEventListener('change', async () => {
      if (areaSel.value === 'custom') return;
      const [nMin, nMax] = areaSel.value.split('|');
      state.settings = await Store.saveSettings({ dituMinArea: nMin, dituMaxArea: nMax });
      renderAll();
    });

    const minAInp = document.createElement('input');
    minAInp.type = 'number';
    minAInp.min = '0';
    minAInp.className = 'ajk-dt-mini-input';
    minAInp.placeholder = '最小';
    minAInp.value = curMinA;

    const maxAInp = document.createElement('input');
    maxAInp.type = 'number';
    maxAInp.min = '0';
    maxAInp.className = 'ajk-dt-mini-input';
    maxAInp.placeholder = '最大';
    maxAInp.value = curMaxA;

    const unitA = document.createElement('span');
    unitA.textContent = '㎡';

    const saveCustomArea = async () => {
      state.settings = await Store.saveSettings({
        dituMinArea: minAInp.value.trim(),
        dituMaxArea: maxAInp.value.trim(),
      });
      renderAll();
    };
    minAInp.addEventListener('change', saveCustomArea);
    maxAInp.addEventListener('change', saveCustomArea);

    areaRow.append(areaLabel, areaSel, minAInp, maxAInp, unitA);
    panel.appendChild(areaRow);

    // 上班地 & 直线距离筛选（利用地图气泡自带的经纬度 data-lat/data-lng）
    const workRow = document.createElement('div');
    workRow.className = 'ajk-dt-panel-row';
    const workLabel = document.createElement('label');
    workLabel.textContent = '上班距离';
    const workSel = document.createElement('select');
    workSel.className = 'ajk-dt-select';
    const curAnchor = state.settings.dituWorkAnchor;
    for (const preset of SZ_WORK_PRESETS) {
      const opt = document.createElement('option');
      opt.value = preset.name;
      opt.textContent = preset.name;
      if ((curAnchor && curAnchor.name === preset.name) || (!curAnchor && preset.lat === 0)) {
        opt.selected = true;
      }
      workSel.appendChild(opt);
    }
    workSel.addEventListener('change', async () => {
      const chosen = SZ_WORK_PRESETS.find((p) => p.name === workSel.value);
      const nextAnchor = chosen && chosen.lat ? chosen : null;
      state.settings = await Store.saveSettings({
        dituWorkAnchor: nextAnchor,
        dituMaxDistanceKm: nextAnchor ? state.settings.dituMaxDistanceKm : 0,
      });
      renderAll();
    });

    const distSel = document.createElement('select');
    distSel.className = 'ajk-dt-select';
    distSel.style.maxWidth = '84px';
    distSel.disabled = !(curAnchor && curAnchor.lat);
    for (const [km, txt] of [[0, '不限km'], [3, '3km内'], [5, '5km内'], [8, '8km内'], [12, '12km内']]) {
      const opt = document.createElement('option');
      opt.value = String(km);
      opt.textContent = txt;
      if (Number(state.settings.dituMaxDistanceKm || 0) === km) opt.selected = true;
      distSel.appendChild(opt);
    }
    distSel.addEventListener('change', async () => {
      state.settings = await Store.saveSettings({ dituMaxDistanceKm: Number(distSel.value || 0) });
      renderMapBubbles();
    });

    workRow.append(workLabel, workSel, distSel);
    panel.appendChild(workRow);

    // 颜色图例
    const legend = document.createElement('div');
    legend.className = 'ajk-dt-legend';
    const items = [
      ['green', '未看完'],
      ['priority', '🎯重点'],
      ['gold', '★有兴趣'],
      ['red', 'NEW上新'],
      ['gray', '全部已看'],
    ];
    for (const [color, label] of items) {
      const item = document.createElement('span');
      item.className = 'ajk-dt-legend-item';
      const sw = document.createElement('span');
      sw.className = `ajk-dt-swatch ajk-dt-swatch--${color}`;
      const lb = document.createElement('span');
      lb.textContent = label;
      item.append(sw, lb);
      legend.appendChild(item);
    }
    panel.appendChild(legend);
  }

  function applySidebarSort() {
    const listRoot = document.getElementById('j-house-list');
    const byPrice = Boolean(state.settings.dituSidebarPriceSort);
    const byArea = Boolean(state.settings.dituSidebarAreaSort);
    if (!listRoot || (!byPrice && !byArea)) return;
    const cards = Array.from(listRoot.querySelectorAll('.item-mod'));
    if (cards.length < 2) return;
    const sorted = [...cards].sort((a, b) => {
      const ea = state.cardsMap.get(a);
      const eb = state.cardsMap.get(b);
      const favA = ea && state.houses[ea.id] && state.houses[ea.id].status === 'favorite' ? 0 : 1;
      const favB = eb && state.houses[eb.id] && state.houses[eb.id].status === 'favorite' ? 0 : 1;
      if (favA !== favB) return favA - favB;
      if (byArea) {
        return ((eb && eb.areaNum) || 0) - ((ea && ea.areaNum) || 0);
      }
      return ((ea && ea.priceNum) || 999999) - ((eb && eb.priceNum) || 999999);
    });
    let changed = false;
    for (let i = 0; i < sorted.length; i++) {
      if (sorted[i] !== cards[i]) {
        changed = true;
        break;
      }
    }
    if (changed) {
      for (const c of sorted) {
        listRoot.appendChild(c);
      }
    }
  }

  function computeSidebarDuplicates() {
    const groups = new Map();
    for (const [card, entry] of state.cardsMap) {
      if (!document.contains(card)) {
        state.cardsMap.delete(card);
        continue;
      }
      if (entry.propId && state.areaByPropId.has(entry.propId)) {
        entry.areaNum = state.areaByPropId.get(entry.propId);
      }
      entry.dupCount = 1;
      entry.isSecondaryDup = false;
      entry.dupTooltip = '';

      const key = Store.buildDuplicateKey({
        community: entry.info.community,
        roomText: entry.roomText,
        areaNum: entry.areaNum,
        priceNum: entry.priceNum < 999999 ? entry.priceNum : null,
      });
      if (!key) continue;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(entry);
    }

    for (const list of groups.values()) {
      if (list.length < 2) continue;
      const sorted = [...list].sort((a, b) => {
        const favA = state.houses[a.id] && state.houses[a.id].status === 'favorite' ? 0 : 1;
        const favB = state.houses[b.id] && state.houses[b.id].status === 'favorite' ? 0 : 1;
        if (favA !== favB) return favA - favB;
        return (a.priceNum || 999999) - (b.priceNum || 999999);
      });
      const prices = sorted.map((e) => (e.priceNum < 999999 ? e.priceNum : null)).filter(Boolean);
      const priceRange = prices.length > 0
        ? (Math.min(...prices) === Math.max(...prices) ? `${prices[0]}元` : `${Math.min(...prices)}~${Math.max(...prices)}元`)
        : '';
      const tip = `疑似中介「一房多发」：共有 ${list.length} 条同小区同户型房源${priceRange ? `（报价 ${priceRange}）` : ''}，可点上方「折叠重复房」折叠`;
      sorted.forEach((entry, idx) => {
        entry.dupCount = list.length;
        entry.isSecondaryDup = idx > 0;
        entry.dupTooltip = tip;
      });
    }
  }

  function renderAll() {
    state.isRendering = true;
    try {
      computeSidebarDuplicates();
      for (const [card] of state.cardsMap) {
        if (document.contains(card)) renderCard(card);
      }
      applySidebarSort();
      renderCommuBar();
      renderMapBubbles();
    } finally {
      setTimeout(() => {
        state.isRendering = false;
      }, 0);
    }
  }

  /* ==================== DOM 监听与初始化 ==================== */

  let scanTimer = null;
  function scheduleScan() {
    if (scanTimer) clearTimeout(scanTimer);
    scanTimer = setTimeout(async () => {
      processSidebarCards();

      const ctx = getOpenCommunityContext();
      const loadedIds = Array.from(state.cardsMap.values()).map((e) => e.id).join(',');
      const drawerKey = ctx ? `${ctx.commKey}|${ctx.totalCount}|${ctx.allLoaded}|${loadedIds}` : '';
      if (ctx && drawerKey !== state.lastSyncedDrawerKey) {
        state.lastSyncedDrawerKey = drawerKey;
        await syncCurrentDrawerSnapshot(true);
      }

      renderAll();
    }, 220);
  }

  function setupListeners() {
    document.addEventListener('click', (e) => {
      if (
        state.activePopover &&
        !state.activePopover.contains(e.target) &&
        !(e.target.closest && e.target.closest('.ajk-dt-card-bar'))
      ) {
        closePopover();
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closePopover();
        closePriorityModal();
      }
    });

    // 接收 ditu-bridge.js 被动捕获到的安居客地图房源面积（propId -> ㎡）
    window.addEventListener('message', (e) => {
      if (e.source !== window || !e.data || e.data.source !== 'ajk-ditu-bridge') return;
      if (e.data.type === 'HOUSE_AREAS' && e.data.areas && typeof e.data.areas === 'object') {
        let updated = false;
        for (const [pid, areaVal] of Object.entries(e.data.areas)) {
          if (state.areaByPropId.get(pid) !== areaVal) {
            state.areaByPropId.set(pid, areaVal);
            updated = true;
          }
        }
        if (updated) {
          renderAll();
        }
      }
    });

    // 跨标签页实时同步：在详情页或列表页点击「有兴趣/已看/备注」后，地图气泡和左侧卡片立即同步变化
    Store.onStorageChanged((changes) => {
      if (changes.houses !== undefined) state.houses = changes.houses || {};
      if (changes.dituComms !== undefined) state.dituComms = changes.dituComms || {};
      if (changes.priorityComms !== undefined) state.priorityComms = changes.priorityComms || [];
      if (changes.alerts !== undefined) state.alerts = changes.alerts || [];
      if (changes.settings !== undefined) {
        state.settings = { ...Store.DEFAULT_SETTINGS, ...(changes.settings || {}) };
      }
      renderAll();
    });

    // 监听百度地图缩放拖动渲染的新气泡 + 左侧抽屉切换小区的房源列表变化
    const observer = new MutationObserver((mutations) => {
      if (state.isRendering) return;
      const hasExternalChange = mutations.some((m) => {
        const target = m.target;
        if (target && target.closest && target.closest('.ajk-dt-map-panel, .ajk-dt-commu-bar, .ajk-dt-card-bar, .ajk-dt-popover, .ajk-dt-pin-tags')) {
          return false;
        }
        return true;
      });
      if (hasExternalChange) {
        scheduleScan();
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'style', 'data-val'],
    });
  }

  async function init() {
    const [houses, dituComms, priorityComms, alerts, settings] = await Promise.all([
      Store.getHouses(),
      Store.getDituCommunities(),
      Store.getPriorityCommunities(),
      Store.getAlerts(),
      Store.getSettings(),
    ]);
    state.houses = houses;
    state.dituComms = dituComms;
    state.priorityComms = priorityComms;
    state.alerts = alerts;
    state.settings = settings;

    setupListeners();
    scheduleScan();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(typeof globalThis !== 'undefined' ? globalThis : self);
