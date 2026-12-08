(() => {
  'use strict';

  const Store = window.AJKMarkerStorage;
  if (!Store) return;

  let houses = {};
  let watches = [];
  let priorityComms = [];
  let alerts = [];
  let settings = { ...Store.DEFAULT_SETTINGS };
  let activeView = 'houses';
  let activeFilter = 'all';
  let searchQuery = '';

  // 重点小区表单状态
  let editingPriorityId = null;
  let pfSelectedRooms = new Set(['fx3', 'fx4']);
  let pfSelectedRentType = 'x1';

  // 新建/编辑盯盘表单状态
  let formMode = 'district'; // 'district' | 'subway' | 'url'
  let editingWatchId = null;
  let selectedTargets = []; // [{ label, baseUrl }]
  let selectedRentPreset = '';
  let selectedRoomType = 'fx3';
  let selectedRentType = 'x1';
  let currentSubAreas = [];
  let currentSubwayLines = [];
  let currentStations = [];

  const els = {
    mainNav: document.getElementById('main-nav'),
    navUnread: document.getElementById('nav-unread'),
    views: {
      houses: document.getElementById('view-houses'),
      watches: document.getElementById('view-watches'),
      alerts: document.getElementById('view-alerts'),
    },
    // 看房记录
    statTotal: document.getElementById('stat-total'),
    statViewed: document.getElementById('stat-viewed'),
    statFavorite: document.getElementById('stat-favorite'),
    statRejected: document.getElementById('stat-rejected'),
    optHideViewed: document.getElementById('opt-hideViewed'),
    optHideRejected: document.getElementById('opt-hideRejected'),
    optCollapseDup: document.getElementById('opt-collapseDup'),
    optDimViewed: document.getElementById('opt-dimViewed'),
    btnOpenCompare: document.getElementById('btn-open-compare'),
    btnCheckFavs: document.getElementById('btn-check-favs'),
    filterTabs: document.getElementById('filter-tabs'),
    searchInput: document.getElementById('search-input'),
    houseList: document.getElementById('house-list'),
    btnCopyFav: document.getElementById('btn-copy-fav'),
    btnExport: document.getElementById('btn-export'),
    btnImport: document.getElementById('btn-import'),
    importFile: document.getElementById('import-file'),
    btnClear: document.getElementById('btn-clear'),
    // 新房盯盘
    btnNewPriority: document.getElementById('btn-new-priority'),
    btnNewWatch: document.getElementById('btn-new-watch'),
    btnCheckAll: document.getElementById('btn-check-all'),
    optEnableNotifications: document.getElementById('opt-enableNotifications'),
    priorityForm: document.getElementById('priority-form'),
    priorityFormTitle: document.getElementById('priority-form-title'),
    pfName: document.getElementById('pf-name'),
    pfRoomGroup: document.getElementById('pf-room-group'),
    pfRentGroup: document.getElementById('pf-rent-group'),
    pfMinPrice: document.getElementById('pf-min-price'),
    pfMaxPrice: document.getElementById('pf-max-price'),
    pfMinArea: document.getElementById('pf-min-area'),
    pfMaxArea: document.getElementById('pf-max-area'),
    pfInterval: document.getElementById('pf-interval'),
    btnCancelPriority: document.getElementById('btn-cancel-priority'),
    btnSavePriority: document.getElementById('btn-save-priority'),
    watchForm: document.getElementById('watch-form'),
    watchFormTitle: document.getElementById('watch-form-title'),
    btnGrabTab: document.getElementById('btn-grab-tab'),
    panelDistrict: document.getElementById('panel-district'),
    panelSubway: document.getElementById('panel-subway'),
    panelUrl: document.getElementById('panel-url'),
    wfDistrict: document.getElementById('wf-district'),
    btnRefreshSub: document.getElementById('btn-refresh-sub'),
    wfSubFilter: document.getElementById('wf-sub-filter'),
    subareaPicker: document.getElementById('subarea-picker'),
    wfSubwayLine: document.getElementById('wf-subway-line'),
    btnRefreshSubway: document.getElementById('btn-refresh-subway'),
    stationPicker: document.getElementById('station-picker'),
    wfUrl: document.getElementById('wf-url'),
    btnAddUrl: document.getElementById('btn-add-url'),
    selectedCount: document.getElementById('selected-count'),
    btnClearSelected: document.getElementById('btn-clear-selected'),
    selectedBasket: document.getElementById('selected-basket'),
    wfName: document.getElementById('wf-name'),
    wfRentPresets: document.getElementById('wf-rent-presets'),
    wfMinPrice: document.getElementById('wf-min-price'),
    wfMaxPrice: document.getElementById('wf-max-price'),
    wfRoomGroup: document.getElementById('wf-room-group'),
    wfAreaPresets: document.getElementById('wf-area-presets'),
    wfMinArea: document.getElementById('wf-min-area'),
    wfMaxArea: document.getElementById('wf-max-area'),
    wfRentGroup: document.getElementById('wf-rent-group'),
    wfHouseType: document.getElementById('wf-house-type'),
    wfOrientation: document.getElementById('wf-orientation'),
    wfNearSubway: document.getElementById('wf-near-subway'),
    wfElevator: document.getElementById('wf-elevator'),
    wfInterval: document.getElementById('wf-interval'),
    btnCancelWatch: document.getElementById('btn-cancel-watch'),
    btnSaveWatch: document.getElementById('btn-save-watch'),
    watchList: document.getElementById('watch-list'),
    // 新房提醒
    alertsSummary: document.getElementById('alerts-summary'),
    btnReadAll: document.getElementById('btn-read-all'),
    btnClearAlerts: document.getElementById('btn-clear-alerts'),
    alertList: document.getElementById('alert-list'),
  };

  function sendRuntimeMsg(payload) {
    return new Promise((resolve) => {
      if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.sendMessage) {
        resolve({ ok: false, error: '仅在浏览器扩展环境中支持后台请求' });
        return;
      }
      chrome.runtime.sendMessage(payload, (res) => {
        if (chrome.runtime.lastError) {
          resolve({ ok: false, error: chrome.runtime.lastError.message });
          return;
        }
        resolve(res || { ok: false });
      });
    });
  }

  function populateSelectOptions() {
    els.wfDistrict.textContent = '';
    for (const d of Store.SZ_DISTRICTS) {
      const opt = document.createElement('option');
      opt.value = d.slug;
      opt.textContent = `${d.label}（${(d.subAreas || []).length}个商圈）`;
      els.wfDistrict.appendChild(opt);
    }
    const allSzOpt = document.createElement('option');
    allSzOpt.value = '';
    allSzOpt.textContent = '全部深圳';
    els.wfDistrict.appendChild(allSzOpt);

    els.wfHouseType.textContent = '';
    for (const h of Store.HOUSE_TYPES) {
      const opt = document.createElement('option');
      opt.value = h.value;
      opt.textContent = h.label;
      els.wfHouseType.appendChild(opt);
    }

    els.wfOrientation.textContent = '';
    for (const o of Store.ORIENTATIONS) {
      const opt = document.createElement('option');
      opt.value = o.value;
      opt.textContent = o.label;
      els.wfOrientation.appendChild(opt);
    }

    renderFilterPills();
  }

  function renderFilterPills() {
    // 租金快捷档位
    els.wfRentPresets.textContent = '';
    const hasCustomPrice = Boolean(els.wfMinPrice.value.trim() || els.wfMaxPrice.value.trim());
    for (const p of Store.RENT_PRESETS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'opt-pill';
      const isActive = !hasCustomPrice && selectedRentPreset === p.token;
      if (isActive) btn.classList.add('is-active');
      btn.textContent = p.label;
      btn.addEventListener('click', () => {
        selectedRentPreset = p.token;
        els.wfMinPrice.value = '';
        els.wfMaxPrice.value = '';
        renderFilterPills();
      });
      els.wfRentPresets.appendChild(btn);
    }

    // 房型
    els.wfRoomGroup.textContent = '';
    for (const r of Store.ROOM_TYPES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `opt-pill${selectedRoomType === r.value ? ' is-active' : ''}`;
      btn.textContent = r.label;
      btn.addEventListener('click', () => {
        selectedRoomType = r.value;
        renderFilterPills();
      });
      els.wfRoomGroup.appendChild(btn);
    }

    // 面积快捷档位
    const areaPresets = [
      { label: '不限', min: '', max: '' },
      { label: '50㎡以上', min: '50', max: '' },
      { label: '70㎡以上', min: '70', max: '' },
      { label: '80㎡以上', min: '80', max: '' },
      { label: '90㎡以上', min: '90', max: '' },
      { label: '100㎡以上', min: '100', max: '' },
      { label: '120㎡以上', min: '120', max: '' },
    ];
    if (els.wfAreaPresets) {
      els.wfAreaPresets.textContent = '';
      const curMinA = els.wfMinArea.value.trim();
      const curMaxA = els.wfMaxArea.value.trim();
      for (const ap of areaPresets) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `opt-pill${curMinA === ap.min && curMaxA === ap.max ? ' is-active' : ''}`;
        btn.textContent = ap.label;
        btn.addEventListener('click', () => {
          els.wfMinArea.value = ap.min;
          els.wfMaxArea.value = ap.max;
          renderFilterPills();
        });
        els.wfAreaPresets.appendChild(btn);
      }
    }

    // 类型
    els.wfRentGroup.textContent = '';
    for (const r of Store.RENT_TYPES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `opt-pill${selectedRentType === r.value ? ' is-active' : ''}`;
      btn.textContent = r.label;
      btn.addEventListener('click', () => {
        selectedRentType = r.value;
        renderFilterPills();
      });
      els.wfRentGroup.appendChild(btn);
    }
  }

  function switchView(viewName) {
    activeView = viewName;
    els.mainNav.querySelectorAll('.nav-btn').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.view === viewName);
    });
    for (const [k, el] of Object.entries(els.views)) {
      el.classList.toggle('is-active', k === viewName);
    }
  }

  /* ==================== 多选目标篮子逻辑 ==================== */

  function hasSelectedTarget(baseUrl) {
    const clean = Store.stripFiltersFromLocationUrl(baseUrl);
    return selectedTargets.some((t) => Store.stripFiltersFromLocationUrl(t.baseUrl) === clean);
  }

  function toggleTarget(label, baseUrl) {
    const clean = Store.stripFiltersFromLocationUrl(baseUrl);
    if (!clean) return;
    const idx = selectedTargets.findIndex((t) => Store.stripFiltersFromLocationUrl(t.baseUrl) === clean);
    if (idx >= 0) {
      selectedTargets.splice(idx, 1);
    } else {
      selectedTargets.push({ label, baseUrl: clean });
    }
    renderSelectedBasket();
    renderSubAreaPicker();
    renderStationPicker();
  }

  function renderSelectedBasket() {
    els.selectedCount.textContent = String(selectedTargets.length);
    els.selectedBasket.textContent = '';

    if (selectedTargets.length === 0) {
      const tip = document.createElement('span');
      tip.className = 'selected-empty';
      tip.textContent = '请在上方勾选至少 1 个商圈、区域或地铁站（支持跨区多选）';
      els.selectedBasket.appendChild(tip);
      return;
    }

    for (const t of selectedTargets) {
      const tag = document.createElement('span');
      tag.className = 'selected-tag';
      const txt = document.createElement('span');
      txt.textContent = t.label;
      const rmBtn = document.createElement('button');
      rmBtn.type = 'button';
      rmBtn.textContent = '×';
      rmBtn.title = '移除';
      rmBtn.addEventListener('click', () => toggleTarget(t.label, t.baseUrl));
      tag.append(txt, rmBtn);
      els.selectedBasket.appendChild(tag);
    }
  }

  /* ==================== 二级商圈 & 地铁加载（内置秒开 + 支持按需同步） ==================== */

  function renderSubAreaPicker(errorInfo = null) {
    els.subareaPicker.textContent = '';
    const slug = els.wfDistrict.value;
    const distObj = Store.SZ_DISTRICTS.find((d) => d.slug === slug);
    const distLabel = distObj ? distObj.label : '深圳';
    const wholeUrl = slug
      ? `https://sz.zu.anjuke.com/fangyuan/${slug}/`
      : 'https://sz.zu.anjuke.com/fangyuan/';

    const wholeLabel = slug ? `整个${distLabel}` : '全部深圳';
    const wholeChip = document.createElement('button');
    wholeChip.type = 'button';
    wholeChip.className = `picker-chip picker-chip--all${hasSelectedTarget(wholeUrl) ? ' is-selected' : ''}`;
    wholeChip.textContent = wholeLabel;
    wholeChip.addEventListener('click', () => toggleTarget(wholeLabel, wholeUrl));
    els.subareaPicker.appendChild(wholeChip);

    if (!slug) return;

    if (errorInfo) {
      const box = document.createElement('div');
      box.className = 'picker-status';
      box.textContent = errorInfo.message;
      if (errorInfo.openUrl) {
        const openBtn = document.createElement('button');
        openBtn.type = 'button';
        openBtn.className = 'btn-link';
        openBtn.style.marginLeft = '6px';
        openBtn.textContent = '打开该区页面同步商圈 ↗';
        openBtn.addEventListener('click', () => window.open(errorInfo.openUrl, '_blank'));
        box.appendChild(openBtn);
      }
      els.subareaPicker.appendChild(box);
      return;
    }

    const kw = (els.wfSubFilter.value || '').trim().toLowerCase();
    const filtered = currentSubAreas.filter((item) => !kw || item.label.toLowerCase().includes(kw));

    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'picker-status';
      empty.textContent = currentSubAreas.length === 0
        ? '未解析到二级商圈，可点「刷新商圈」尝试从安居客同步。'
        : '没有匹配的商圈名称';
      els.subareaPicker.appendChild(empty);
      return;
    }

    for (const item of filtered) {
      const fullLabel = `${distLabel}·${item.label}`;
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = `picker-chip${hasSelectedTarget(item.baseUrl) ? ' is-selected' : ''}`;
      chip.textContent = item.label;
      chip.addEventListener('click', () => toggleTarget(fullLabel, item.baseUrl));
      els.subareaPicker.appendChild(chip);
    }
  }

  async function loadSubAreas(forceRefresh = false) {
    const slug = els.wfDistrict.value;
    currentSubAreas = [];
    if (!slug) {
      renderSubAreaPicker();
      return;
    }

    // 优先秒开内置深圳全区真实商圈数据
    if (!forceRefresh) {
      const builtin = Store.SZ_DISTRICTS.find((d) => d.slug === slug);
      if (builtin && Array.isArray(builtin.subAreas) && builtin.subAreas.length > 0) {
        currentSubAreas = builtin.subAreas;
        renderSubAreaPicker();
        return;
      }
    }

    els.subareaPicker.textContent = '';
    const loading = document.createElement('div');
    loading.className = 'picker-status';
    loading.textContent = '正在从安居客同步最新商圈...';
    els.subareaPicker.appendChild(loading);

    const res = await sendRuntimeMsg({
      type: 'FETCH_SUB_AREAS',
      origin: 'https://sz.zu.anjuke.com',
      districtSlug: slug,
      forceRefresh,
    });

    if (res && res.ok) {
      currentSubAreas = res.items || [];
      renderSubAreaPicker();
    } else {
      renderSubAreaPicker({
        message: (res && res.error) || '加载二级商圈失败',
        openUrl: (res && res.openUrl) || `https://sz.zu.anjuke.com/fangyuan/${slug}/`,
      });
    }
  }

  function renderStationPicker(errorInfo = null) {
    els.stationPicker.textContent = '';
    const lineUrl = els.wfSubwayLine.value;
    const lineObj = currentSubwayLines.find((l) => l.baseUrl === lineUrl);

    if (!lineUrl || !lineObj) {
      const tip = document.createElement('div');
      tip.className = 'picker-status';
      tip.textContent = '请先选择一条地铁线路';
      els.stationPicker.appendChild(tip);
      return;
    }

    const wholeLineLabel = `整条${lineObj.label}`;
    const wholeChip = document.createElement('button');
    wholeChip.type = 'button';
    wholeChip.className = `picker-chip picker-chip--all${hasSelectedTarget(lineUrl) ? ' is-selected' : ''}`;
    wholeChip.textContent = wholeLineLabel;
    wholeChip.addEventListener('click', () => toggleTarget(wholeLineLabel, lineUrl));
    els.stationPicker.appendChild(wholeChip);

    if (errorInfo) {
      const box = document.createElement('div');
      box.className = 'picker-status';
      box.textContent = errorInfo.message;
      if (errorInfo.openUrl) {
        const openBtn = document.createElement('button');
        openBtn.type = 'button';
        openBtn.className = 'btn-link';
        openBtn.style.marginLeft = '6px';
        openBtn.textContent = '打开该线路页自动同步站点 ↗';
        openBtn.addEventListener('click', () => window.open(errorInfo.openUrl, '_blank'));
        box.appendChild(openBtn);
      }
      els.stationPicker.appendChild(box);
      return;
    }

    for (const st of currentStations) {
      const fullLabel = `${lineObj.label}·${st.label}`;
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = `picker-chip${hasSelectedTarget(st.baseUrl) ? ' is-selected' : ''}`;
      chip.textContent = st.label;
      chip.addEventListener('click', () => toggleTarget(fullLabel, st.baseUrl));
      els.stationPicker.appendChild(chip);
    }
  }

  async function loadSubwayLines(forceRefresh = false) {
    if (!forceRefresh && Array.isArray(Store.SZ_SUBWAY_LINES) && Store.SZ_SUBWAY_LINES.length > 0) {
      currentSubwayLines = Store.SZ_SUBWAY_LINES;
      els.wfSubwayLine.textContent = '';
      for (const line of currentSubwayLines) {
        const opt = document.createElement('option');
        opt.value = line.baseUrl;
        opt.textContent = Array.isArray(line.stations)
          ? `${line.label}（${line.stations.length}站）`
          : `${line.label}（按需加载站点）`;
        els.wfSubwayLine.appendChild(opt);
      }
      await loadSubwayStations(false);
      return;
    }

    els.wfSubwayLine.textContent = '';
    const optLoading = document.createElement('option');
    optLoading.value = '';
    optLoading.textContent = '正在同步深圳地铁线路...';
    els.wfSubwayLine.appendChild(optLoading);

    const res = await sendRuntimeMsg({
      type: 'FETCH_SUBWAY_LINES',
      origin: 'https://sz.zu.anjuke.com',
      forceRefresh,
    });

    els.wfSubwayLine.textContent = '';
    if (res && res.ok && Array.isArray(res.items) && res.items.length > 0) {
      currentSubwayLines = res.items;
      for (const line of currentSubwayLines) {
        const opt = document.createElement('option');
        opt.value = line.baseUrl;
        opt.textContent = line.label;
        els.wfSubwayLine.appendChild(opt);
      }
      await loadSubwayStations(false);
    } else {
      currentSubwayLines = Store.SZ_SUBWAY_LINES || [];
      for (const line of currentSubwayLines) {
        const opt = document.createElement('option');
        opt.value = line.baseUrl;
        opt.textContent = line.label;
        els.wfSubwayLine.appendChild(opt);
      }
      await loadSubwayStations(false);
    }
  }

  async function loadSubwayStations(forceRefresh = false) {
    const lineUrl = els.wfSubwayLine.value;
    currentStations = [];
    if (!lineUrl) {
      renderStationPicker();
      return;
    }

    if (!forceRefresh) {
      const parsed = Store.parseFilterUrl(lineUrl);
      const builtin = Store.SZ_SUBWAY_LINES.find((l) => l.code === parsed.subwayLineCode);
      if (builtin && Array.isArray(builtin.stations) && builtin.stations.length > 0) {
        currentStations = builtin.stations;
        renderStationPicker();
        return;
      }
    }

    els.stationPicker.textContent = '';
    const loading = document.createElement('div');
    loading.className = 'picker-status';
    loading.textContent = '正在加载该地铁线的站点列表...';
    els.stationPicker.appendChild(loading);

    const res = await sendRuntimeMsg({
      type: 'FETCH_SUBWAY_STATIONS',
      lineUrl,
      forceRefresh,
    });

    if (res && res.ok) {
      currentStations = res.items || [];
      renderStationPicker();
    } else {
      renderStationPicker({
        message: (res && res.error) || '加载地铁站点失败',
        openUrl: (res && res.openUrl) || lineUrl,
      });
    }
  }

  function setFormMode(mode) {
    formMode = mode;
    els.watchForm.querySelectorAll('.mode-btn').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.mode === mode);
    });
    els.panelDistrict.hidden = mode !== 'district';
    els.panelSubway.hidden = mode !== 'subway';
    els.panelUrl.hidden = mode !== 'url';

    if (mode === 'district' && currentSubAreas.length === 0) {
      loadSubAreas(false);
    } else if (mode === 'subway' && currentSubwayLines.length === 0) {
      loadSubwayLines(false);
    }
  }

  function renderPriorityFormPills() {
    if (!els.pfRoomGroup || !els.pfRentGroup) return;
    els.pfRoomGroup.textContent = '';
    for (const r of Store.ROOM_TYPES) {
      if (!r.value) continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `opt-pill${pfSelectedRooms.has(r.value) ? ' is-active' : ''}`;
      btn.textContent = r.label;
      btn.addEventListener('click', () => {
        if (pfSelectedRooms.has(r.value)) pfSelectedRooms.delete(r.value);
        else pfSelectedRooms.add(r.value);
        renderPriorityFormPills();
      });
      els.pfRoomGroup.appendChild(btn);
    }

    els.pfRentGroup.textContent = '';
    for (const r of Store.RENT_TYPES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `opt-pill${pfSelectedRentType === r.value ? ' is-active' : ''}`;
      btn.textContent = r.label;
      btn.addEventListener('click', () => {
        pfSelectedRentType = r.value;
        renderPriorityFormPills();
      });
      els.pfRentGroup.appendChild(btn);
    }
  }

  function openPriorityForm(existingPc = null) {
    closeWatchForm();
    editingPriorityId = existingPc ? existingPc.id : null;
    els.priorityFormTitle.textContent = existingPc
      ? `🎯 编辑重点小区 · ${existingPc.name}`
      : '🎯 添加重点小区（高优推送）';
    els.pfName.value = existingPc ? existingPc.name : '';
    pfSelectedRooms = new Set(
      existingPc && Array.isArray(existingPc.roomTypes)
        ? existingPc.roomTypes
        : ['fx3', 'fx4']
    );
    pfSelectedRentType = existingPc ? (existingPc.rentType || '') : 'x1';
    els.pfMinPrice.value = existingPc ? (existingPc.minPrice || '') : '';
    els.pfMaxPrice.value = existingPc ? (existingPc.maxPrice || '') : '6500';
    els.pfMinArea.value = existingPc ? (existingPc.minArea || '') : '';
    els.pfMaxArea.value = existingPc ? (existingPc.maxArea || '') : '';
    els.pfInterval.value = String((existingPc && existingPc.intervalMinutes) || 5);
    renderPriorityFormPills();
    els.priorityForm.hidden = false;
    els.watchList.hidden = true;
  }

  function closePriorityForm() {
    editingPriorityId = null;
    els.priorityForm.hidden = true;
    els.watchList.hidden = false;
  }

  function openWatchForm(existingWatch = null) {
    closePriorityForm();
    editingWatchId = existingWatch ? existingWatch.id : null;
    els.watchFormTitle.textContent = existingWatch ? '编辑盯盘任务（可增删商圈/地铁站）' : '新建多区域 / 地铁盯盘';
    els.wfSubFilter.value = '';
    els.wfUrl.value = '';

    if (existingWatch) {
      selectedTargets = Store.getWatchTargets(existingWatch).map((t) => ({
        label: t.label,
        baseUrl: Store.stripFiltersFromLocationUrl(t.baseUrl || t.url),
      }));
      els.wfName.value = existingWatch.name || '';
      els.wfMinPrice.value = existingWatch.minPrice || '';
      els.wfMaxPrice.value = existingWatch.maxPrice || '';
      els.wfMinArea.value = existingWatch.minArea || '';
      els.wfMaxArea.value = existingWatch.maxArea || '';
      selectedRentPreset = existingWatch.rentPreset || '';
      selectedRoomType = existingWatch.roomType || '';
      selectedRentType = existingWatch.rentType || '';
      els.wfHouseType.value = existingWatch.houseType || '';
      els.wfOrientation.value = existingWatch.orientation || '';
      els.wfNearSubway.checked = Boolean(existingWatch.nearSubway);
      els.wfElevator.checked = Boolean(existingWatch.hasElevator);
      els.wfInterval.value = String(existingWatch.intervalMinutes || 15);
    } else {
      selectedTargets = [];
      els.wfDistrict.value = 'futian';
      els.wfName.value = '';
      els.wfMinPrice.value = '0';
      els.wfMaxPrice.value = '6500';
      els.wfMinArea.value = '';
      els.wfMaxArea.value = '';
      selectedRentPreset = '';
      selectedRoomType = 'fx3';
      selectedRentType = 'x1';
      els.wfHouseType.value = '';
      els.wfOrientation.value = '';
      els.wfNearSubway.checked = false;
      els.wfElevator.checked = false;
      els.wfInterval.value = '15';
    }

    els.watchForm.hidden = false;
    els.watchList.hidden = true;
    renderFilterPills();
    renderSelectedBasket();
    setFormMode('district');
    loadSubAreas(false);
  }

  function closeWatchForm() {
    editingWatchId = null;
    els.watchForm.hidden = true;
    els.watchList.hidden = false;
  }

  /* ==================== 渲染：看房记录 ==================== */

  function renderStats() {
    const list = Object.values(houses);
    let viewed = 0;
    let favorite = 0;
    let rejected = 0;
    for (const item of list) {
      if (item.status === 'favorite') favorite++;
      else if (item.status === 'rejected') rejected++;
      else viewed++;
    }
    els.statTotal.textContent = String(list.length);
    els.statViewed.textContent = String(viewed);
    els.statFavorite.textContent = String(favorite);
    els.statRejected.textContent = String(rejected);
  }

  function renderSettings() {
    els.optHideViewed.checked = Boolean(settings.hideViewed);
    els.optHideRejected.checked = Boolean(settings.hideRejected);
    if (els.optCollapseDup) els.optCollapseDup.checked = Boolean(settings.collapseDuplicates);
    els.optDimViewed.checked = Boolean(settings.dimViewed);
    els.optEnableNotifications.checked = settings.enableNotifications !== false;
  }

  function renderHouseList() {
    const kw = searchQuery.trim().toLowerCase();
    const items = Object.values(houses)
      .filter((item) => {
        if (activeFilter !== 'all' && item.status !== activeFilter) return false;
        if (!kw) return true;
        const haystack = `${item.title || ''} ${item.community || ''} ${item.note || ''} ${item.price || ''}`.toLowerCase();
        return haystack.includes(kw);
      })
      .sort((a, b) => (b.lastViewedAt || 0) - (a.lastViewedAt || 0));

    els.houseList.textContent = '';

    if (items.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent =
        Object.keys(houses).length === 0
          ? '还没有看房记录。\n打开安居客租房页面点击房源，会自动在这里记录并在房源左侧打标。'
          : '没有符合当前筛选条件的房源记录。';
      els.houseList.appendChild(empty);
      return;
    }

    for (const item of items) {
      const meta = Store.STATUS_META[item.status] || Store.STATUS_META.viewed;
      const card = document.createElement('article');
      card.className = 'house-item';

      const top = document.createElement('div');
      top.className = 'house-item-top';

      const link = document.createElement('a');
      link.className = 'house-link';
      link.textContent = item.title || '未命名房源';
      link.href = item.url || '#';
      link.target = '_blank';
      link.rel = 'noopener noreferrer';

      const pill = document.createElement('span');
      pill.className = `pill pill--${meta.key}`;
      pill.textContent = meta.shortText;

      top.append(link, pill);
      card.appendChild(top);

      if (item.community || item.price || item.areaNum || item.priceDrop > 0 || item.listingStatus === 'offline') {
        const metaRow = document.createElement('div');
        metaRow.className = 'house-meta';
        const comm = document.createElement('span');
        const infoParts = [item.community, item.roomText, item.areaNum ? `${item.areaNum}㎡` : ''].filter(Boolean);
        comm.textContent = infoParts.join(' · ');
        const price = document.createElement('span');
        price.className = 'house-price';
        if (item.listingStatus === 'offline') {
          price.textContent = `已下架 ${item.price || ''}`;
          price.style.color = '#64748b';
        } else if (item.priceDrop > 0) {
          price.textContent = `📉降${item.priceDrop}元 · ${item.price || ''}`;
          price.style.color = '#15803d';
        } else {
          price.textContent = item.price || '';
        }
        metaRow.append(comm, price);
        card.appendChild(metaRow);
      }

      if (item.note) {
        const noteEl = document.createElement('div');
        noteEl.className = 'house-note';
        noteEl.textContent = `📝 ${item.note}`;
        card.appendChild(noteEl);
      }

      const actions = document.createElement('div');
      actions.className = 'house-actions';

      const timeEl = document.createElement('span');
      timeEl.className = 'house-time';
      timeEl.textContent = `${Store.formatRelativeTime(item.lastViewedAt)} · 看过${item.viewCount || 1}次`;
      timeEl.title = Store.formatFullTime(item.lastViewedAt);

      const btns = document.createElement('div');
      btns.className = 'mini-btns';

      const nextStatusBtn = (statusKey, label) => {
        if (item.status === statusKey) return null;
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'mini-btn';
        b.textContent = label;
        b.addEventListener('click', async () => {
          const updated = await Store.upsertHouse(item.id, item, {
            status: statusKey,
            touchTime: false,
            incrementView: false,
          });
          if (updated) houses[item.id] = updated;
          renderAll();
        });
        return b;
      };

      const favBtn = nextStatusBtn('favorite', '★有兴趣');
      const viewedBtn = nextStatusBtn('viewed', '✓已看');
      const rejBtn = nextStatusBtn('rejected', '✕排除');
      if (favBtn) btns.appendChild(favBtn);
      if (viewedBtn) btns.appendChild(viewedBtn);
      if (rejBtn) btns.appendChild(rejBtn);

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'mini-btn mini-btn--del';
      delBtn.textContent = '删除';
      delBtn.addEventListener('click', async () => {
        await Store.removeHouse(item.id);
        delete houses[item.id];
        renderAll();
      });
      btns.appendChild(delBtn);

      actions.append(timeEl, btns);
      card.appendChild(actions);
      els.houseList.appendChild(card);
    }
  }

  /* ==================== 渲染：新房盯盘（重点小区高优 + 区域/地铁） ==================== */

  function renderWatchList() {
    els.watchList.textContent = '';

    if (priorityComms.length === 0 && watches.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent =
        '还没有新房监控任务。\n点「+ 🎯重点小区」添加心仪小区高优推送（支持同时选三室+四室），\n或点「+ 区域/地铁」跨区多选盯盘！';
      els.watchList.appendChild(empty);
      return;
    }

    // 1. 置顶渲染「🎯 重点小区（高优先级推送）」
    if (priorityComms.length > 0) {
      const head = document.createElement('div');
      head.className = 'section-heading';
      head.textContent = `🎯 重点小区高优监控（${priorityComms.length} 个，常驻弹窗置顶提醒）`;
      els.watchList.appendChild(head);

      for (const pc of priorityComms) {
        const card = document.createElement('article');
        card.className = 'watch-card watch-card--priority';

        const top = document.createElement('div');
        top.className = 'house-item-top';

        const link = document.createElement('a');
        link.className = 'house-link';
        link.textContent = `🎯 ${pc.name}`;
        link.href = pc.url || Store.buildPriorityCommunityUrl(pc);
        link.target = '_blank';
        link.rel = 'noopener noreferrer';

        const pill = document.createElement('span');
        if (!pc.enabled) {
          pill.className = 'pill pill--paused';
          pill.textContent = '已暂停';
        } else if (pc.lastStatus === 'captcha') {
          pill.className = 'pill pill--warn';
          pill.textContent = '需手动验证';
        } else if (pc.lastStatus === 'error') {
          pill.className = 'pill pill--rejected';
          pill.textContent = '检查异常';
        } else {
          pill.className = 'pill pill--priority';
          pill.textContent = `高优·每${pc.intervalMinutes}分`;
        }
        top.append(link, pill);
        card.appendChild(top);

        const cond = document.createElement('div');
        cond.className = 'watch-cond';
        cond.style.color = '#7c3aed';
        cond.textContent = Store.formatPrioritySummary(pc);
        card.appendChild(cond);

        if (pc.lastError) {
          const errEl = document.createElement('div');
          errEl.className = 'watch-error';
          errEl.textContent = `⚠️ ${pc.lastError}`;
          card.appendChild(errEl);
        }

        const actions = document.createElement('div');
        actions.className = 'house-actions';

        const timeEl = document.createElement('span');
        timeEl.className = 'house-time';
        timeEl.textContent = pc.lastCheckedAt
          ? `上次检查：${Store.formatRelativeTime(pc.lastCheckedAt)}（匹配${pc.lastFoundCount || 0}套）`
          : '待首次建基线';

        const btns = document.createElement('div');
        btns.className = 'mini-btns';

        const checkBtn = document.createElement('button');
        checkBtn.type = 'button';
        checkBtn.className = 'mini-btn';
        checkBtn.textContent = '立即检查';
        checkBtn.addEventListener('click', async () => {
          checkBtn.textContent = '检查中...';
          checkBtn.disabled = true;
          const res = await sendRuntimeMsg({ type: 'CHECK_PRIORITY_COMM_NOW', id: pc.id });
          priorityComms = await Store.getPriorityCommunities();
          alerts = await Store.getAlerts();
          renderAll();
          if (res && res.ok) {
            if (res.isBaselineInit) {
              alert(`已为重点小区「${pc.name}」建立基线（当前符合条件 ${res.totalCount} 套），后续只要放出目标房型立刻高优弹窗提醒！`);
            } else if (res.newCount > 0) {
              alert(`🔥 重点小区「${pc.name}」发现 ${res.newCount} 套新放出房源！`);
              switchView('alerts');
            } else {
              alert(`检查完成：「${pc.name}」当前符合条件 ${res.totalCount} 套，暂无新上架。`);
            }
          } else if (res && res.error) {
            alert(res.error);
          }
        });

        const toggleBtn = document.createElement('button');
        toggleBtn.type = 'button';
        toggleBtn.className = 'mini-btn';
        toggleBtn.textContent = pc.enabled ? '暂停' : '启用';
        toggleBtn.addEventListener('click', async () => {
          await Store.upsertPriorityCommunity({ ...pc, enabled: !pc.enabled });
          priorityComms = await Store.getPriorityCommunities();
          renderAll();
        });

        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'mini-btn';
        editBtn.textContent = '编辑';
        editBtn.addEventListener('click', () => openPriorityForm(pc));

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'mini-btn mini-btn--del';
        delBtn.textContent = '移除';
        delBtn.addEventListener('click', async () => {
          if (!confirm(`确定取消重点小区「${pc.name}」吗？`)) return;
          await Store.deletePriorityCommunity(pc.id);
          priorityComms = await Store.getPriorityCommunities();
          renderAll();
        });

        btns.append(checkBtn, toggleBtn, editBtn, delBtn);
        actions.append(timeEl, btns);
        card.appendChild(actions);
        els.watchList.appendChild(card);
      }
    }

    // 2. 渲染普通区域 / 地铁盯盘任务
    if (watches.length > 0 && priorityComms.length > 0) {
      const head2 = document.createElement('div');
      head2.className = 'section-heading';
      head2.style.marginTop = '4px';
      head2.textContent = `📍 区域 / 地铁盯盘（${watches.length} 组）`;
      els.watchList.appendChild(head2);
    }

    for (const w of watches) {
      const targets = Store.getWatchTargets(w);
      const card = document.createElement('article');
      card.className = 'watch-card';

      const top = document.createElement('div');
      top.className = 'house-item-top';

      const link = document.createElement('a');
      link.className = 'house-link';
      link.textContent = w.name;
      link.href = w.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';

      const pill = document.createElement('span');
      if (!w.enabled) {
        pill.className = 'pill pill--paused';
        pill.textContent = '已暂停';
      } else if (w.lastStatus === 'captcha') {
        pill.className = 'pill pill--warn';
        pill.textContent = '需手动验证';
      } else if (w.lastStatus === 'error') {
        pill.className = 'pill pill--rejected';
        pill.textContent = '检查异常';
      } else {
        pill.className = 'pill pill--ok';
        pill.textContent = `每${w.intervalMinutes}分监控`;
      }

      top.append(link, pill);
      card.appendChild(top);

      const cond = document.createElement('div');
      cond.className = 'watch-cond';
      cond.textContent = `${Store.formatWatchSummary(w)} · 共监控 ${targets.length} 处`;
      card.appendChild(cond);

      if (targets.length > 0) {
        const targetsWrap = document.createElement('div');
        targetsWrap.className = 'watch-targets-wrap';
        for (const t of targets) {
          const a = document.createElement('a');
          a.className = 'watch-target-tag';
          a.href = t.url || t.baseUrl;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          a.textContent = t.label;
          a.title = `点击打开「${t.label}」安居客页面`;
          targetsWrap.appendChild(a);
        }
        card.appendChild(targetsWrap);
      }

      if (w.lastError) {
        const errEl = document.createElement('div');
        errEl.className = 'watch-error';
        errEl.textContent = `⚠️ ${w.lastError}`;
        card.appendChild(errEl);
      }

      const actions = document.createElement('div');
      actions.className = 'house-actions';

      const timeEl = document.createElement('span');
      timeEl.className = 'house-time';
      if (w.lastCheckedAt) {
        timeEl.textContent = `上次检查：${Store.formatRelativeTime(w.lastCheckedAt)}（匹配${w.lastFoundCount || 0}套）`;
        timeEl.title = Store.formatFullTime(w.lastCheckedAt);
      } else {
        timeEl.textContent = w.knownIds && w.knownIds.length > 0
          ? `已建基线 ${w.knownIds.length} 套，等待定时检查`
          : '待首次建基线';
      }

      const btns = document.createElement('div');
      btns.className = 'mini-btns';

      const checkBtn = document.createElement('button');
      checkBtn.type = 'button';
      checkBtn.className = 'mini-btn';
      checkBtn.textContent = '立即检查';
      checkBtn.addEventListener('click', async () => {
        checkBtn.textContent = '检查中...';
        checkBtn.disabled = true;
        const res = await sendRuntimeMsg({ type: 'CHECK_WATCH_NOW', watchId: w.id });
        watches = await Store.getWatches();
        alerts = await Store.getAlerts();
        renderAll();
        if (res && res.ok) {
          if (res.isBaselineInit) {
            alert(`已建立监控基线（共检查 ${res.targetCount || targets.length} 处、去重后 ${res.totalCount} 套），后续有新上架房源会自动提醒！`);
          } else if (res.newCount > 0) {
            alert(`发现 ${res.newCount} 套新房源！已添加到「新房提醒」`);
            switchView('alerts');
          } else {
            alert(`检查完成（共 ${res.targetCount || targets.length} 处、匹配 ${res.totalCount} 套），暂无新上架房源。`);
          }
        } else if (res && res.error) {
          alert(res.error);
        }
      });

      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = 'mini-btn';
      toggleBtn.textContent = w.enabled ? '暂停' : '启用';
      toggleBtn.addEventListener('click', async () => {
        await Store.upsertWatch({ ...w, enabled: !w.enabled });
        watches = await Store.getWatches();
        renderAll();
      });

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'mini-btn';
      editBtn.textContent = '编辑';
      editBtn.addEventListener('click', () => openWatchForm(w));

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'mini-btn mini-btn--del';
      delBtn.textContent = '删除';
      delBtn.addEventListener('click', async () => {
        if (!confirm(`确定删除监控「${w.name}」吗？`)) return;
        await Store.deleteWatch(w.id);
        watches = await Store.getWatches();
        renderAll();
      });

      btns.append(checkBtn, toggleBtn, editBtn, delBtn);
      actions.append(timeEl, btns);
      card.appendChild(actions);
      els.watchList.appendChild(card);
    }
  }

  /* ==================== 渲染：新房提醒收件箱 ==================== */

  function renderAlerts() {
    const unreadCount = alerts.filter((a) => a.unread).length;
    if (unreadCount > 0) {
      els.navUnread.hidden = false;
      els.navUnread.textContent = unreadCount > 99 ? '99+' : String(unreadCount);
    } else {
      els.navUnread.hidden = true;
    }

    els.alertsSummary.textContent = `共 ${alerts.length} 条（未读 ${unreadCount} 条）`;
    els.alertList.textContent = '';

    if (alerts.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent =
        '暂无新房提醒。\n添加「新房盯盘」任务后，只要监控的商圈或地铁站有符合条件的新房上架，就会推送到这里并弹出桌面通知。';
      els.alertList.appendChild(empty);
      return;
    }

    // 高优先级（重点小区）未读提醒自动排在最前面
    const sortedAlerts = [...alerts].sort((a, b) => {
      const pA = a.unread && a.priority === 'high' ? 0 : (a.unread ? 1 : 2);
      const pB = b.unread && b.priority === 'high' ? 0 : (b.unread ? 1 : 2);
      if (pA !== pB) return pA - pB;
      return (b.discoveredAt || 0) - (a.discoveredAt || 0);
    });

    for (const a of sortedAlerts) {
      const isHigh = a.priority === 'high';
      const card = document.createElement('article');
      card.className = `alert-card${a.unread ? ' alert-card--unread' : ''}${isHigh ? ' alert-card--high' : ''}`;

      const top = document.createElement('div');
      top.className = 'house-item-top';

      const link = document.createElement('a');
      link.className = 'house-link';
      link.textContent = a.title || '新上架房源';
      link.href = a.url || '#';
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.addEventListener('click', async () => {
        a.unread = false;
        renderAlerts();
        await Store.markAlertsReadByHouseId(a.houseId);
      });

      const pill = document.createElement('span');
      if (a.unread && isHigh) {
        pill.className = 'pill pill--priority';
        pill.textContent = '🔥 重点高优';
      } else {
        pill.className = a.unread ? 'pill pill--new' : 'pill pill--paused';
        pill.textContent = a.unread ? 'NEW' : '已读';
      }

      top.append(link, pill);
      card.appendChild(top);

      const metaRow = document.createElement('div');
      metaRow.className = 'house-meta';
      const leftMeta = document.createElement('span');
      const specTags = [];
      if (a.roomText) specTags.push(a.roomText);
      if (a.areaText) specTags.push(a.areaText);
      if (a.rentType === 'x1') specTags.push('整租');
      else if (a.rentType === 'x2') specTags.push('合租');
      const specStr = specTags.length > 0 ? ` · ${specTags.join('/')}` : '';
      leftMeta.textContent = `来自「${a.watchName || '新房监控'}」${specStr}${a.community ? ` · ${a.community}` : ''}`;
      const price = document.createElement('span');
      price.className = 'house-price';
      price.textContent = a.price || '';
      metaRow.append(leftMeta, price);
      card.appendChild(metaRow);

      const actions = document.createElement('div');
      actions.className = 'house-actions';
      const timeEl = document.createElement('span');
      timeEl.className = 'house-time';
      timeEl.textContent = `发现于 ${Store.formatRelativeTime(a.discoveredAt)}`;
      timeEl.title = Store.formatFullTime(a.discoveredAt);

      const openBtn = document.createElement('button');
      openBtn.type = 'button';
      openBtn.className = 'mini-btn';
      openBtn.textContent = '查看房源';
      openBtn.addEventListener('click', async () => {
        a.unread = false;
        renderAlerts();
        await Store.markAlertsReadByHouseId(a.houseId);
        window.open(a.url, '_blank');
      });

      actions.append(timeEl, openBtn);
      card.appendChild(actions);
      els.alertList.appendChild(card);
    }
  }

  function renderAll() {
    renderStats();
    renderSettings();
    renderHouseList();
    renderWatchList();
    renderAlerts();
  }

  /* ==================== 事件绑定 ==================== */

  function bindEvents() {
    els.mainNav.addEventListener('click', (e) => {
      const btn = e.target.closest('.nav-btn');
      if (!btn) return;
      switchView(btn.dataset.view);
    });

    const bindSetting = (checkbox, key) => {
      checkbox.addEventListener('change', async () => {
        settings = await Store.saveSettings({ [key]: checkbox.checked });
      });
    };
    bindSetting(els.optHideViewed, 'hideViewed');
    bindSetting(els.optHideRejected, 'hideRejected');
    if (els.optCollapseDup) bindSetting(els.optCollapseDup, 'collapseDuplicates');
    bindSetting(els.optDimViewed, 'dimViewed');
    bindSetting(els.optEnableNotifications, 'enableNotifications');

    if (els.btnOpenCompare) {
      els.btnOpenCompare.addEventListener('click', () => {
        const url =
          typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getURL
            ? chrome.runtime.getURL('src/compare.html')
            : 'compare.html';
        window.open(url, '_blank');
      });
    }

    if (els.btnCheckFavs) {
      els.btnCheckFavs.addEventListener('click', async () => {
        const favCount = Object.values(houses).filter((h) => h && h.status === 'favorite').length;
        if (favCount === 0) {
          alert('还没有标为「★ 有兴趣」的房源，先在列表或地图页收藏几套吧！');
          return;
        }
        els.btnCheckFavs.disabled = true;
        els.btnCheckFavs.textContent = '检测中...';
        const res = await sendRuntimeMsg({ type: 'CHECK_FAVORITES_NOW' });
        els.btnCheckFavs.disabled = false;
        els.btnCheckFavs.textContent = '💰 查降价/下架';
        houses = await Store.getHouses();
        alerts = await Store.getAlerts();
        renderAll();
        if (res && res.ok) {
          if (res.captchaHit) {
            alert(`已检测 ${res.checked} 套时安居客触发安全验证，请打开任意房源完成一次验证。`);
          } else {
            alert(`检测完成：共核验 ${res.checked} 套有兴趣房源，发现降价 ${res.dropped} 套、已下架 ${res.offline} 套！`);
            if (res.dropped > 0 || res.offline > 0) switchView('alerts');
          }
        } else if (res && res.error) {
          alert(res.error);
        }
      });
    }

    els.filterTabs.addEventListener('click', (e) => {
      const btn = e.target.closest('.tab');
      if (!btn) return;
      activeFilter = btn.dataset.filter || 'all';
      els.filterTabs.querySelectorAll('.tab').forEach((t) => t.classList.remove('is-active'));
      btn.classList.add('is-active');
      renderHouseList();
    });

    els.searchInput.addEventListener('input', () => {
      searchQuery = els.searchInput.value;
      renderHouseList();
    });

    const onCustomPriceInput = () => {
      if (els.wfMinPrice.value.trim() || els.wfMaxPrice.value.trim()) {
        selectedRentPreset = '';
      }
      renderFilterPills();
    };
    els.wfMinPrice.addEventListener('input', onCustomPriceInput);
    els.wfMaxPrice.addEventListener('input', onCustomPriceInput);
    els.wfMinArea.addEventListener('input', () => renderFilterPills());
    els.wfMaxArea.addEventListener('input', () => renderFilterPills());

    els.btnCopyFav.addEventListener('click', async () => {
      const favs = Object.values(houses)
        .filter((h) => h && h.status === 'favorite')
        .sort((a, b) => (b.lastViewedAt || 0) - (a.lastViewedAt || 0));
      if (favs.length === 0) {
        alert('还没有标记为「★ 有兴趣」的房源。先在列表页或地图页点一下「☆ 有兴趣」吧！');
        return;
      }
      const lines = [
        `【安居客有兴趣房源清单（共 ${favs.length} 套）】`,
        ...favs.map((h, i) => {
          const meta = [h.community, h.price].filter(Boolean).join(' | ');
          const note = h.note ? `\n   备注：${h.note}` : '';
          return `${i + 1}. ${h.title}${meta ? `（${meta}）` : ''}${note}\n   ${h.url || ''}`;
        }),
      ];
      try {
        await navigator.clipboard.writeText(lines.join('\n'));
        els.btnCopyFav.textContent = '✓ 已复制';
        setTimeout(() => { els.btnCopyFav.textContent = '📋 复制有兴趣'; }, 1500);
      } catch (_) {
        alert(lines.join('\n'));
      }
    });

    els.btnExport.addEventListener('click', async () => {
      const dituComms = await Store.getDituCommunities();
      const payload = {
        version: 4,
        exportedAt: new Date().toISOString(),
        houses,
        watches,
        priorityComms,
        dituComms,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const dateStr = new Date().toISOString().slice(0, 10);
      a.download = `anjuke-viewed-backup-${dateStr}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });

    els.btnImport.addEventListener('click', () => {
      els.importFile.value = '';
      els.importFile.click();
    });

    els.importFile.addEventListener('change', async () => {
      const file = els.importFile.files && els.importFile.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        const importedHouses = parsed && parsed.houses && typeof parsed.houses === 'object' ? parsed.houses : parsed;
        let houseCount = 0;
        if (importedHouses && typeof importedHouses === 'object') {
          const merged = { ...houses };
          for (const [id, rec] of Object.entries(importedHouses)) {
            if (rec && typeof rec === 'object' && rec.id) {
              merged[id] = rec;
              houseCount++;
            }
          }
          houses = merged;
          await Store.saveHouses(houses);
        }
        let watchCount = 0;
        if (parsed && Array.isArray(parsed.watches)) {
          const existingIds = new Set(watches.map((w) => w.id));
          const mergedWatches = [...watches];
          for (const w of parsed.watches) {
            if (w && (w.url || (w.targets && w.targets.length)) && !existingIds.has(w.id)) {
              mergedWatches.push(w);
              watchCount++;
            }
          }
          watches = mergedWatches;
          await Store.saveWatches(watches);
        }
        let commCount = 0;
        if (parsed && parsed.dituComms && typeof parsed.dituComms === 'object') {
          const existingComms = await Store.getDituCommunities();
          const mergedComms = { ...existingComms, ...parsed.dituComms };
          commCount = Object.keys(parsed.dituComms).length;
          await Store.saveDituCommunities(mergedComms);
        }
        let pcCount = 0;
        if (parsed && Array.isArray(parsed.priorityComms)) {
          for (const pc of parsed.priorityComms) {
            if (pc && pc.name) {
              await Store.upsertPriorityCommunity(pc);
              pcCount++;
            }
          }
          priorityComms = await Store.getPriorityCommunities();
        }
        renderAll();
        alert(`成功导入 ${houseCount} 条看房记录${watchCount ? `、${watchCount} 个区域盯盘` : ''}${pcCount ? `、${pcCount} 个重点小区` : ''}${commCount ? `、${commCount} 个地图小区状态` : ''}`);
      } catch (_) {
        alert('解析 JSON 失败，请确认选择的是正确的备份文件');
      }
    });

    els.btnClear.addEventListener('click', async () => {
      const total = Object.keys(houses).length;
      if (total === 0) return;
      if (!confirm(`确定要清空全部 ${total} 条看房标记记录吗？建议先点击「导出备份」。`)) {
        return;
      }
      await Store.clearAllHouses();
      houses = {};
      renderAll();
    });

    // 重点小区表单事件
    els.btnNewPriority.addEventListener('click', () => openPriorityForm(null));
    els.btnCancelPriority.addEventListener('click', closePriorityForm);
    els.btnSavePriority.addEventListener('click', async () => {
      const name = els.pfName.value.trim();
      if (!name) {
        alert('请输入重点小区名称（例如：华日花园、粤海城）');
        return;
      }
      const saved = await Store.upsertPriorityCommunity({
        id: editingPriorityId || undefined,
        name,
        roomTypes: Array.from(pfSelectedRooms),
        rentType: pfSelectedRentType,
        minPrice: els.pfMinPrice.value.trim(),
        maxPrice: els.pfMaxPrice.value.trim(),
        minArea: els.pfMinArea.value.trim(),
        maxArea: els.pfMaxArea.value.trim(),
        intervalMinutes: Number(els.pfInterval.value || 5),
        enabled: true,
      });
      priorityComms = await Store.getPriorityCommunities();
      closePriorityForm();
      renderAll();
      if (saved && (!saved.knownIds || saved.knownIds.length === 0)) {
        sendRuntimeMsg({ type: 'CHECK_PRIORITY_COMM_NOW', id: saved.id }).then(async () => {
          priorityComms = await Store.getPriorityCommunities();
          alerts = await Store.getAlerts();
          renderAll();
        });
      }
    });

    // 新房盯盘表单事件
    els.btnNewWatch.addEventListener('click', () => openWatchForm(null));
    els.btnCancelWatch.addEventListener('click', closeWatchForm);

    els.watchForm.querySelectorAll('.mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => setFormMode(btn.dataset.mode));
    });

    els.wfDistrict.addEventListener('change', () => {
      els.wfSubFilter.value = '';
      loadSubAreas(false);
    });
    els.btnRefreshSub.addEventListener('click', () => loadSubAreas(true));
    els.wfSubFilter.addEventListener('input', () => renderSubAreaPicker());

    els.wfSubwayLine.addEventListener('change', () => loadSubwayStations(false));
    els.btnRefreshSubway.addEventListener('click', () => loadSubwayLines(true));

    els.btnAddUrl.addEventListener('click', () => {
      const raw = els.wfUrl.value.trim();
      if (!raw || !Store.isListingPage(raw)) {
        alert('请输入有效的安居客租房列表页链接（例如 https://sz.zu.anjuke.com/fangyuan/... 或 /ditie/...）');
        return;
      }
      const base = Store.stripFiltersFromLocationUrl(raw);
      const label = Store.resolveLocationLabel(raw);
      if (!hasSelectedTarget(base)) {
        toggleTarget(label, base);
      }
      els.wfUrl.value = '';
    });

    els.btnClearSelected.addEventListener('click', () => {
      selectedTargets = [];
      renderSelectedBasket();
      renderSubAreaPicker();
      renderStationPicker();
    });

    els.btnGrabTab.addEventListener('click', () => {
      if (typeof chrome === 'undefined' || !chrome.tabs) {
        alert('仅在浏览器扩展中支持导入当前标签页');
        return;
      }
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const tab = tabs && tabs[0];
        if (!tab || !tab.url || !Store.isListingPage(tab.url)) {
          alert('当前标签页不是安居客租房列表页，请先在安居客选好区域或地铁后再点此按钮。');
          return;
        }
        const parsed = Store.parseFilterUrl(tab.url);
        const base = Store.stripFiltersFromLocationUrl(tab.url);
        const label = Store.resolveLocationLabel(tab.url);

        if (!hasSelectedTarget(base)) {
          toggleTarget(label, base);
        }
        els.wfMinPrice.value = parsed.minPrice;
        els.wfMaxPrice.value = parsed.maxPrice;
        selectedRentPreset = (parsed.minPrice || parsed.maxPrice) ? '' : parsed.rentPreset;
        selectedRoomType = parsed.roomType;
        selectedRentType = parsed.rentType;
        els.wfHouseType.value = parsed.houseType;
        els.wfOrientation.value = parsed.orientation;
        els.wfNearSubway.checked = parsed.nearSubway;
        els.wfElevator.checked = parsed.hasElevator;
        renderFilterPills();
      });
    });

    els.btnSaveWatch.addEventListener('click', async () => {
      if (selectedTargets.length === 0) {
        alert('请先至少勾选 1 个商圈、区域或地铁站！');
        return;
      }
      if (selectedTargets.length > 10) {
        const ok = confirm(`你当前选了 ${selectedTargets.length} 个监控地点，同时监控过多区域可能更容易触发安居客安全验证。确定继续吗？`);
        if (!ok) return;
      }

      const saved = await Store.upsertWatch({
        id: editingWatchId || undefined,
        name: els.wfName.value.trim(),
        targets: selectedTargets,
        minPrice: els.wfMinPrice.value.trim(),
        maxPrice: els.wfMaxPrice.value.trim(),
        minArea: els.wfMinArea.value.trim(),
        maxArea: els.wfMaxArea.value.trim(),
        rentPreset: selectedRentPreset,
        roomType: selectedRoomType,
        rentType: selectedRentType,
        houseType: els.wfHouseType.value,
        orientation: els.wfOrientation.value,
        nearSubway: els.wfNearSubway.checked,
        hasElevator: els.wfElevator.checked,
        intervalMinutes: Number(els.wfInterval.value || 15),
      });

      watches = await Store.getWatches();
      closeWatchForm();
      renderAll();

      if (!saved.knownIds || saved.knownIds.length === 0) {
        sendRuntimeMsg({ type: 'CHECK_WATCH_NOW', watchId: saved.id }).then(async () => {
          watches = await Store.getWatches();
          alerts = await Store.getAlerts();
          renderAll();
        });
      }
    });

    els.btnCheckAll.addEventListener('click', async () => {
      if (watches.length === 0 && priorityComms.length === 0) {
        alert('还没有添加任何重点小区或区域盯盘任务。');
        return;
      }
      els.btnCheckAll.textContent = '检查中...';
      els.btnCheckAll.disabled = true;
      const pRes = priorityComms.length > 0
        ? await sendRuntimeMsg({ type: 'CHECK_ALL_PRIORITY_COMMS' })
        : { ok: true, totalNew: 0, captchaHit: false };
      const wRes = (!pRes || !pRes.captchaHit) && watches.length > 0
        ? await sendRuntimeMsg({ type: 'CHECK_ALL_WATCHES' })
        : { ok: true, totalNew: 0, captchaHit: false };
      els.btnCheckAll.textContent = '检查全部';
      els.btnCheckAll.disabled = false;
      priorityComms = await Store.getPriorityCommunities();
      watches = await Store.getWatches();
      alerts = await Store.getAlerts();
      renderAll();
      const totalNew = (pRes?.totalNew || 0) + (wRes?.totalNew || 0);
      if (pRes?.captchaHit || wRes?.captchaHit) {
        alert('检查过程中安居客触发了安全验证，请点击标黄任务打开页面手动验证一次。');
      } else if (totalNew > 0) {
        alert(`检查完成，共发现 ${totalNew} 套新上架房源！`);
        switchView('alerts');
      } else {
        alert('全部重点小区与区域盯盘检查完成，暂无新上架房源。');
      }
    });

    els.btnReadAll.addEventListener('click', async () => {
      await Store.markAllAlertsRead();
      alerts = await Store.getAlerts();
      renderAll();
    });

    els.btnClearAlerts.addEventListener('click', async () => {
      if (alerts.length === 0) return;
      if (!confirm('确定清空全部新房提醒记录吗？')) return;
      await Store.clearAlerts();
      alerts = [];
      renderAll();
    });

    Store.onStorageChanged((changes) => {
      if (changes.houses !== undefined) houses = changes.houses || {};
      if (changes.watches !== undefined) watches = changes.watches || [];
      if (changes.priorityComms !== undefined) priorityComms = changes.priorityComms || [];
      if (changes.alerts !== undefined) alerts = changes.alerts || [];
      if (changes.settings !== undefined) settings = { ...Store.DEFAULT_SETTINGS, ...(changes.settings || {}) };
      renderAll();
    });
  }

  async function init() {
    populateSelectOptions();
    [houses, watches, priorityComms, alerts, settings] = await Promise.all([
      Store.getHouses(),
      Store.getWatches(),
      Store.getPriorityCommunities(),
      Store.getAlerts(),
      Store.getSettings(),
    ]);
    bindEvents();
    renderAll();

    if (alerts.some((a) => a.unread)) {
      switchView('alerts');
    }
  }

  init();
})();
