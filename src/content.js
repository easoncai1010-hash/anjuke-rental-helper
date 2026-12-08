(() => {
  'use strict';

  const Store = window.AJKMarkerStorage;
  if (!Store) return;

  const state = {
    houses: {},
    alerts: [],
    settings: { ...Store.DEFAULT_SETTINGS },
    activePopover: null,
    activeModal: null,
    toolbarEl: null,
    toolbarCollapsed: false,
    cardsMap: new Map(), // cardElement -> { id, info, slot, badge, newPill, noteChip, titleRow }
  };

  function showToast(msg) {
    const toast = document.createElement('div');
    toast.className = 'ajk-mk-toast';
    toast.textContent = msg;
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 2600);
  }

  /**
   * 尝试从安居客面包屑或已选筛选栏提取当前区域/地铁名称
   */
  function detectCurrentAreaLabel() {
    const breadcrumb =
      document.querySelector('.p_1180.p_crumbs') ||
      document.querySelector('.p_crumbs') ||
      document.querySelector('[class*="crumb"]');
    if (breadcrumb) {
      const text = breadcrumb.textContent.replace(/\s+/g, ' ').trim();
      const parts = text
        .split('>')
        .map((s) => s.trim())
        .filter(Boolean)
        .filter((s) => !/房产网$/.test(s));
      if (parts.length > 0) {
        const cleanParts = parts.slice(-2).map((s) => s.replace(/(整租|合租|租房)$/g, '').trim()).filter(Boolean);
        if (cleanParts.length > 0) {
          return Array.from(new Set(cleanParts)).join('·');
        }
      }
    }

    const parsed = Store.parseFilterUrl(location.href);
    if (parsed.locationSegments.length > 0) {
      return parsed.isSubway
        ? `地铁 ${parsed.locationSegments.join('/')}`
        : parsed.locationSegments.join('/');
    }
    return '当前区域';
  }

  /**
   * 阻止点击冒泡，避免触发安居客卡片自身的整卡点击跳转
   */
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

  /**
   * 查找当前页面中的所有房源卡片节点
   */
  function findHouseCards() {
    const selectors = [
      '.zu-itemmod',
      '[class*="zu-itemmod"]',
      'div[link*="/fangyuan/"]',
      'div[link*="/gongyu/"]',
    ];

    const seen = new Set();
    const cards = [];

    for (const sel of selectors) {
      const nodes = document.querySelectorAll(sel);
      for (const node of nodes) {
        if (seen.has(node)) continue;
        // 避免把已匹配卡片的子节点重复加入
        let parentMatched = false;
        let p = node.parentElement;
        while (p) {
          if (seen.has(p)) {
            parentMatched = true;
            break;
          }
          p = p.parentElement;
        }
        if (parentMatched) continue;
        seen.add(node);
        cards.push(node);
      }
      // 主选择器已命中则无需继续宽泛匹配
      if (cards.length > 0 && sel === '.zu-itemmod') {
        break;
      }
    }

    return cards;
  }

  /**
   * 从列表卡片中提取房源 ID 和元数据
   */
  function extractCardData(card) {
    const titleRow =
      card.querySelector('.zu-info h3') ||
      card.querySelector('h3') ||
      card.querySelector('.house-title');

    const titleLink =
      (titleRow && titleRow.querySelector('a')) ||
      card.querySelector('.zu-info a[href*="/fangyuan/"]') ||
      card.querySelector('.zu-info a[href*="/gongyu/"]') ||
      card.querySelector('a[href*="/fangyuan/"]') ||
      card.querySelector('a[href*="/gongyu/"]');

    const imgLink = card.querySelector('a.img');

    const candidateUrls = [
      card.getAttribute('link'),
      titleLink && titleLink.getAttribute('href'),
      titleLink && titleLink.href,
      imgLink && imgLink.getAttribute('href'),
      imgLink && imgLink.href,
    ].filter(Boolean);

    let houseId = null;
    let bestUrl = '';

    for (const rawUrl of candidateUrls) {
      const id = Store.extractHouseIdFromUrl(rawUrl);
      if (id) {
        houseId = id;
        bestUrl = Store.normalizeHouseUrl(rawUrl);
        break;
      }
    }

    // 检查常见 data-* 属性
    if (!houseId) {
      const attrId =
        card.getAttribute('data-house-id') ||
        card.getAttribute('data-houseid') ||
        card.getAttribute('data-id') ||
        card.getAttribute('data-link-id');
      if (attrId && /^[A-Za-z]?\d{5,}$/.test(attrId.trim())) {
        houseId = `id:${attrId.trim()}`;
      }
    }

    if (!bestUrl && candidateUrls.length > 0) {
      bestUrl = Store.normalizeHouseUrl(candidateUrls[0]);
    }

    // 提取干净标题（排除插件注入内容）
    let title = '';
    if (titleLink) {
      title = (titleLink.getAttribute('title') || titleLink.textContent || '').trim();
    } else if (titleRow) {
      const clone = titleRow.cloneNode(true);
      clone.querySelectorAll('.ajk-mk-slot').forEach((el) => el.remove());
      title = (clone.textContent || '').trim();
    }
    title = title.replace(/\s+/g, ' ');

    const priceEl =
      card.querySelector('.zu-side strong') ||
      card.querySelector('.zu-side p') ||
      card.querySelector('[class*="price"]');
    const price = priceEl ? priceEl.textContent.replace(/\s+/g, ' ').trim() : '';

    const addrEl =
      card.querySelector('.zu-info address') ||
      card.querySelector('address');
    const community = addrEl ? addrEl.textContent.replace(/\s+/g, ' ').trim() : '';

    const detailEl = card.querySelector('.zu-info p.details-item');
    const detailText = detailEl ? detailEl.textContent.replace(/\s+/g, ' ').trim() : '';
    const areaNum = Store.parseAreaFromText(detailText) ?? Store.parseAreaFromText(title);
    const roomMatch = detailText.match(/(\d+\s*室(?:\s*\d+\s*厅)?)/);
    const roomText = roomMatch ? roomMatch[1].replace(/\s+/g, '') : '';
    const priceNum = Store.parsePriceNumber(price);
    const botTagText = (card.querySelector('.zu-info .bot-tag')?.textContent || '').trim();
    const rentType = /合租|单间/.test(botTagText) ? 'x2' : (/整租/.test(botTagText) ? 'x1' : '');
    const dupKey = Store.buildDuplicateKey({ community, roomText, areaNum, priceNum });

    // 兜底指纹：即使未来 URL 结构变化也能稳定记住该房源
    if (!houseId && (title || community)) {
      const city = location.hostname.split('.')[0] || 'ajk';
      houseId = `fp:${Store.simpleHash(`${city}|${title}|${community}`)}`;
    }

    return {
      id: houseId,
      areaNum,
      priceNum,
      dupKey,
      titleRow,
      info: {
        title: title || '未命名房源',
        price,
        priceNum,
        areaNum,
        roomText,
        rentType,
        community,
        url: bestUrl || location.href,
      },
    };
  }

  /**
   * 渲染单个卡片的标记徽章、备注条和视觉状态
   */
  function renderCard(card) {
    const entry = state.cardsMap.get(card);
    if (!entry) return;

    const record = state.houses[entry.id];
    const hasUnreadAlert = state.alerts.some((a) => a.houseId === entry.id && a.unread);
    const badge = entry.badge;

    // 监控发现的未读新上架房源：仅未看房源在左侧大标上方显示「✨ 新上架」
    if (hasUnreadAlert && !record) {
      if (!entry.newPill) {
        const np = document.createElement('span');
        np.className = 'ajk-mk-new-pill';
        np.textContent = '✨ 新上架';
        entry.slot.prepend(np);
        entry.newPill = np;
      }
      entry.newPill.hidden = false;
      entry.newPill.style.setProperty('display', 'inline-flex', 'important');
    } else if (entry.newPill) {
      entry.newPill.hidden = true;
      entry.newPill.style.setProperty('display', 'none', 'important');
    }

    badge.className = 'ajk-mk-badge';
    badge.textContent = '';

    card.classList.remove(
      'ajk-mk-card--viewed',
      'ajk-mk-card--favorite',
      'ajk-mk-card--rejected',
      'ajk-mk-dim',
      'ajk-mk-card--hidden'
    );

    if (record) {
      const meta = Store.STATUS_META[record.status] || Store.STATUS_META.viewed;
      badge.classList.add(`ajk-mk-badge--${meta.key}`);

      const mainSpan = document.createElement('span');
      mainSpan.textContent = meta.shortText;
      badge.appendChild(mainSpan);

      const relTime = Store.formatRelativeTime(record.lastViewedAt);
      if (relTime) {
        const timeSpan = document.createElement('span');
        timeSpan.className = 'ajk-mk-time';
        timeSpan.textContent = relTime;
        badge.appendChild(timeSpan);
      }

      const tooltipParts = [
        `${meta.label}（查看 ${record.viewCount || 1} 次）`,
        `最近查看：${Store.formatFullTime(record.lastViewedAt)}`,
      ];
      if (record.note) {
        tooltipParts.push(`备注：${record.note}`);
      }
      tooltipParts.push('点击修改状态或添加备注');
      badge.title = tooltipParts.join('\n');

      card.classList.add(`ajk-mk-card--${meta.key}`);
      if (meta.key === 'viewed' && state.settings.dimViewed) {
        card.classList.add('ajk-mk-dim');
      }

      // 根据状态筛选控制显隐
      const shouldHideByStatus =
        (state.settings.hideViewed && meta.key === 'viewed') ||
        (state.settings.hideRejected && meta.key === 'rejected');
      if (shouldHideByStatus) {
        card.classList.add('ajk-mk-card--hidden');
      }
    } else {
      badge.classList.add('ajk-mk-badge--unviewed');
      badge.textContent = '+ 标记';
      badge.title = '手动标记这套房源（点击房源时也会自动标记为已看）';
    }

    // 列表页实时面积区间筛选（不限已看/未看，保留★有兴趣房源）
    if (entry.areaNum !== null && Number.isFinite(entry.areaNum) && !(record && record.status === 'favorite')) {
      const minA = state.settings.listMinArea !== '' && state.settings.listMinArea !== undefined ? Number(state.settings.listMinArea) : 0;
      const maxA = state.settings.listMaxArea !== '' && state.settings.listMaxArea !== undefined ? Number(state.settings.listMaxArea) : 0;
      if ((minA > 0 && entry.areaNum < minA) || (maxA > 0 && entry.areaNum > maxA)) {
        card.classList.add('ajk-mk-card--hidden');
      }
    }

    // 中介「一房多发」重复提示与一键折叠
    if (entry.dupCount > 1) {
      if (!entry.dupPill) {
        const dp = document.createElement('span');
        dp.className = 'ajk-mk-dup-pill';
        entry.slot.appendChild(dp);
        entry.dupPill = dp;
      }
      entry.dupPill.hidden = false;
      entry.dupPill.style.setProperty('display', 'inline-flex', 'important');
      entry.dupPill.classList.toggle('ajk-mk-dup-pill--sub', Boolean(entry.isSecondaryDup));
      entry.dupPill.textContent = entry.isSecondaryDup
        ? '🔁 疑似重复'
        : `🔁 同套×${entry.dupCount}`;
      entry.dupPill.title = entry.dupTooltip || `本页发现 ${entry.dupCount} 条同小区/同户型/同面积疑似中介一房多发`;

      if (entry.isSecondaryDup && state.settings.collapseDuplicates && !(record && record.status === 'favorite')) {
        card.classList.add('ajk-mk-card--hidden');
      }
    } else if (entry.dupPill) {
      entry.dupPill.hidden = true;
      entry.dupPill.style.setProperty('display', 'none', 'important');
    }

    // 降价/下架徽章展示
    if (record && (record.priceDrop > 0 || record.listingStatus === 'offline')) {
      if (!entry.dropPill) {
        const drp = document.createElement('span');
        drp.className = 'ajk-mk-drop-pill';
        entry.slot.appendChild(drp);
        entry.dropPill = drp;
      }
      entry.dropPill.hidden = false;
      entry.dropPill.style.setProperty('display', 'inline-flex', 'important');
      entry.dropPill.textContent = record.listingStatus === 'offline' ? '已下架' : `📉 降${record.priceDrop}元`;
    } else if (entry.dropPill) {
      entry.dropPill.hidden = true;
      entry.dropPill.style.setProperty('display', 'none', 'important');
    }

    // 渲染备注条
    const noteText = record && record.note ? record.note.trim() : '';
    if (noteText) {
      if (!entry.noteChip) {
        const chip = document.createElement('div');
        chip.className = 'ajk-mk-note-chip';
        bindSwallowEvents(chip);
        chip.addEventListener('click', (e) => {
          swallowEvent(e);
          openPopover(entry, chip, true);
        });
        const iconSpan = document.createElement('span');
        iconSpan.textContent = '📝';
        const textSpan = document.createElement('span');
        textSpan.className = 'ajk-mk-note-text';
        chip.appendChild(iconSpan);
        chip.appendChild(textSpan);

        if (entry.titleRow && entry.titleRow.parentNode) {
          entry.titleRow.insertAdjacentElement('afterend', chip);
        } else {
          card.appendChild(chip);
        }
        entry.noteChip = chip;
      }
      const textEl = entry.noteChip.querySelector('.ajk-mk-note-text');
      if (textEl) textEl.textContent = noteText;
      entry.noteChip.title = `备注：${noteText}\n点击编辑`;
      entry.noteChip.hidden = false;
      entry.noteChip.style.setProperty('display', 'inline-flex', 'important');
    } else if (entry.noteChip) {
      entry.noteChip.hidden = true;
      entry.noteChip.style.setProperty('display', 'none', 'important');
    }
  }

  /**
   * 识别当前列表页上的中介「一房多发」疑似重复房源组
   */
  function computeDuplicateGroups() {
    const groups = new Map();
    for (const [card, entry] of state.cardsMap) {
      if (!document.contains(card)) {
        state.cardsMap.delete(card);
        continue;
      }
      entry.dupCount = 1;
      entry.isSecondaryDup = false;
      entry.dupTooltip = '';
      if (!entry.dupKey) continue;
      if (!groups.has(entry.dupKey)) groups.set(entry.dupKey, []);
      groups.get(entry.dupKey).push(entry);
    }

    let dupExtraTotal = 0;
    for (const list of groups.values()) {
      if (list.length < 2) continue;
      // 优先保留标了「★ 有兴趣」或价格最低的作为主卡
      const sorted = [...list].sort((a, b) => {
        const favA = state.houses[a.id] && state.houses[a.id].status === 'favorite' ? 0 : 1;
        const favB = state.houses[b.id] && state.houses[b.id].status === 'favorite' ? 0 : 1;
        if (favA !== favB) return favA - favB;
        return (a.priceNum || 999999) - (b.priceNum || 999999);
      });
      const prices = sorted.map((e) => e.priceNum).filter(Boolean);
      const priceRange = prices.length > 0
        ? (Math.min(...prices) === Math.max(...prices) ? `${prices[0]}元` : `${Math.min(...prices)}~${Math.max(...prices)}元`)
        : '';
      const tip = `疑似中介「一房多发」：本页共有 ${list.length} 条同小区同户型同面积房源${priceRange ? `（报价 ${priceRange}）` : ''}，可在右下角一键「折叠重复房」`;

      sorted.forEach((entry, idx) => {
        entry.dupCount = list.length;
        entry.isSecondaryDup = idx > 0;
        entry.dupTooltip = tip;
      });
      dupExtraTotal += list.length - 1;
    }
    return dupExtraTotal;
  }

  /**
   * 渲染全部已挂载的列表卡片并更新底部统计条
   */
  function renderAllCards() {
    computeDuplicateGroups();
    for (const [card] of state.cardsMap) {
      if (!document.contains(card)) {
        state.cardsMap.delete(card);
        continue;
      }
      renderCard(card);
    }
    updateListToolbar();
  }

  /**
   * 关闭当前打开的快捷操作浮窗
   */
  function closePopover() {
    if (state.activePopover) {
      state.activePopover.remove();
      state.activePopover = null;
    }
  }

  /**
   * 在指定锚点元素附近打开状态 & 备注编辑浮窗
   */
  function openPopover(entry, anchorEl, focusNote = false) {
    const prevTargetId = state.activePopover && state.activePopover.dataset.houseId;
    closePopover();
    if (prevTargetId === entry.id && !focusNote) {
      return;
    }

    const record = state.houses[entry.id];
    const pop = document.createElement('div');
    pop.className = 'ajk-mk-popover';
    pop.dataset.houseId = entry.id;
    bindSwallowEvents(pop);
    pop.addEventListener('click', (e) => e.stopPropagation());

    // 顶部信息栏
    const header = document.createElement('div');
    header.className = 'ajk-mk-popover-header';
    const metaInfo = document.createElement('span');
    if (record) {
      metaInfo.textContent = `已看 ${record.viewCount || 1} 次 · ${Store.formatRelativeTime(record.lastViewedAt)}`;
    } else {
      metaInfo.textContent = '选择这套房源的标记状态';
    }
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'ajk-mk-popover-close';
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', closePopover);
    header.appendChild(metaInfo);
    header.appendChild(closeBtn);
    pop.appendChild(header);

    // 4 个快捷状态按钮
    const grid = document.createElement('div');
    grid.className = 'ajk-mk-status-grid';

    const statusOptions = [
      { key: 'viewed', label: '✓ 已看' },
      { key: 'favorite', label: '★ 有兴趣' },
      { key: 'rejected', label: '✕ 排除' },
      { key: 'clear', label: '取消' },
    ];

    for (const opt of statusOptions) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ajk-mk-status-btn';
      btn.dataset.status = opt.key;
      btn.textContent = opt.label;
      if (record && record.status === opt.key) {
        btn.classList.add('is-active');
      }
      btn.addEventListener('click', async () => {
        if (opt.key === 'clear') {
          await Store.removeHouse(entry.id);
          delete state.houses[entry.id];
        } else {
          const noteVal = noteInput.value.trim();
          const saved = await Store.upsertHouse(entry.id, entry.info, {
            status: opt.key,
            note: noteVal,
            incrementView: !record,
          });
          if (saved) state.houses[entry.id] = saved;
        }
        renderAllCards();
        closePopover();
      });
      grid.appendChild(btn);
    }
    pop.appendChild(grid);

    // 备注输入行
    const noteRow = document.createElement('div');
    noteRow.className = 'ajk-mk-note-row';

    const noteInput = document.createElement('input');
    noteInput.type = 'text';
    noteInput.className = 'ajk-mk-note-input';
    noteInput.placeholder = '加个备注（如：无电梯、采光好）';
    noteInput.maxLength = 120;
    noteInput.value = (record && record.note) || '';

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'ajk-mk-note-save';
    saveBtn.textContent = '保存';

    const saveNote = async () => {
      const noteVal = noteInput.value.trim();
      const saved = await Store.upsertHouse(entry.id, entry.info, {
        status: (record && record.status) || 'viewed',
        note: noteVal,
        incrementView: !record,
      });
      if (saved) state.houses[entry.id] = saved;
      renderAllCards();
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

    noteRow.appendChild(noteInput);
    noteRow.appendChild(saveBtn);
    pop.appendChild(noteRow);

    document.body.appendChild(pop);
    state.activePopover = pop;

    // 计算浮窗位置，防止超出视口边界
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

  /**
   * 解除卡片及祖先元素的 overflow:hidden 裁切，确保左侧外置标记完整可见
   */
  function ensureLeftSpaceUnclipped(card) {
    const cardStyle = window.getComputedStyle(card);
    if (cardStyle.display === 'block') {
      card.classList.add('ajk-mk-clearfix');
    }
    let parent = card.parentElement;
    let depth = 0;
    while (parent && parent !== document.body && parent !== document.documentElement && depth < 6) {
      const style = window.getComputedStyle(parent);
      if (style.overflow === 'hidden' || style.overflowX === 'hidden') {
        parent.classList.add('ajk-mk-overflow-visible');
        if (style.display === 'block') {
          parent.classList.add('ajk-mk-clearfix');
        }
      }
      parent = parent.parentElement;
      depth++;
    }
  }

  /**
   * 根据卡片距离窗口左边缘的留白宽度，自动决定标记放在卡片左侧外部还是图片左上角
   */
  function updateSlotPlacements() {
    for (const [card, entry] of state.cardsMap) {
      if (!document.contains(card)) continue;
      if (card.classList.contains('ajk-mk-card--hidden')) continue;
      const rect = card.getBoundingClientRect();
      // 卡片左侧留白 >= 110px 时显示在图片正左侧外部；窄屏时自动贴图片左上角
      if (rect.width > 0 && rect.left < 110) {
        entry.slot.classList.add('ajk-mk-slot--inset');
      } else {
        entry.slot.classList.remove('ajk-mk-slot--inset');
      }
    }
  }

  /**
   * 扫描并初始化列表页上的所有房源卡片
   */
  function processListCards() {
    const cards = findHouseCards();
    let newlyBound = false;

    for (const card of cards) {
      if (state.cardsMap.has(card)) continue;

      const parsed = extractCardData(card);
      if (!parsed.id) continue;

      card.classList.add('ajk-mk-card');
      ensureLeftSpaceUnclipped(card);

      const slot = document.createElement('div');
      slot.className = 'ajk-mk-slot';
      bindSwallowEvents(slot);

      const badge = document.createElement('button');
      badge.type = 'button';
      badge.className = 'ajk-mk-badge ajk-mk-badge--unviewed';

      slot.appendChild(badge);
      card.appendChild(slot);

      const entry = {
        id: parsed.id,
        areaNum: parsed.areaNum,
        priceNum: parsed.priceNum,
        dupKey: parsed.dupKey,
        dupCount: 1,
        isSecondaryDup: false,
        dupTooltip: '',
        info: parsed.info,
        titleRow: parsed.titleRow,
        slot,
        badge,
        newPill: null,
        dupPill: null,
        dropPill: null,
        noteChip: null,
      };
      state.cardsMap.set(card, entry);

      // 点击徽章打开状态/备注浮窗
      badge.addEventListener('click', (e) => {
        swallowEvent(e);
        openPopover(entry, badge, false);
      });

      // 点击卡片或中键新标签打开时立刻消掉 ✨ 新上架 标签并标记「✓ 已看过」
      const handleCardVisit = async (e) => {
        if (!state.settings.autoMarkOnClick) return;
        if (e.type === 'auxclick' && e.button !== 1) return;
        if (e.target && e.target.closest && e.target.closest('.ajk-mk-slot, .ajk-mk-note-chip, .ajk-mk-popover')) {
          return;
        }
        const existing = state.houses[entry.id];
        const now = Date.now();
        // 乐观立即更新 UI，点击瞬间消掉 NEW 标签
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
        updateListToolbar();

        const saved = await Store.upsertHouse(entry.id, entry.info, {
          status: existing ? existing.status : 'viewed',
          incrementView: true,
        });
        await Store.markAlertsReadByHouseId(entry.id);
        if (saved) {
          state.houses[entry.id] = saved;
          renderCard(card);
          updateListToolbar();
        }
      };

      card.addEventListener('click', handleCardVisit, true);
      card.addEventListener('auxclick', handleCardVisit, true);

      renderCard(card);
      newlyBound = true;
    }

    if (newlyBound || !state.toolbarEl) {
      computeDuplicateGroups();
      for (const [card] of state.cardsMap) {
        if (document.contains(card)) renderCard(card);
      }
      updateSlotPlacements();
      updateListToolbar();
      // 被动把本页看到的房源 ID 同步到后台匹配任务的基线
      if (newlyBound && typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
        const pageIds = Array.from(state.cardsMap.values()).map((e) => e.id).filter(Boolean);
        if (pageIds.length > 0) {
          chrome.runtime.sendMessage({
            type: 'SYNC_PAGE_SEEN_IDS',
            url: location.href,
            ids: pageIds,
          }, () => {
            void chrome.runtime.lastError;
          });
        }
      }
    }
  }

  /**
   * 列表页右下角悬浮统计与一键筛选条
   */
  function updateListToolbar() {
    if (Store.isDetailPage()) return;
    const total = state.cardsMap.size;
    if (total === 0) {
      if (state.toolbarEl) {
        state.toolbarEl.remove();
        state.toolbarEl = null;
      }
      return;
    }

    let viewedCount = 0;
    let favCount = 0;
    let rejCount = 0;

    for (const [, entry] of state.cardsMap) {
      const rec = state.houses[entry.id];
      if (!rec) continue;
      if (rec.status === 'viewed') viewedCount++;
      else if (rec.status === 'favorite') favCount++;
      else if (rec.status === 'rejected') rejCount++;
    }
    const markedCount = viewedCount + favCount + rejCount;

    if (!state.toolbarEl) {
      const bar = document.createElement('div');
      bar.className = 'ajk-mk-toolbar';
      document.body.appendChild(bar);
      state.toolbarEl = bar;
    }

    const bar = state.toolbarEl;
    bar.textContent = '';

    if (state.toolbarCollapsed) {
      bar.classList.add('ajk-mk-toolbar--collapsed');
      const pill = document.createElement('div');
      pill.className = 'ajk-mk-toolbar-title';
      const dot = document.createElement('span');
      dot.className = 'ajk-mk-dot';
      const label = document.createElement('span');
      label.textContent = `已看 ${markedCount}/${total}`;
      pill.appendChild(dot);
      pill.appendChild(label);
      bar.appendChild(pill);
      bar.onclick = () => {
        state.toolbarCollapsed = false;
        updateListToolbar();
      };
      return;
    }

    bar.classList.remove('ajk-mk-toolbar--collapsed');
    bar.onclick = null;

    // 标题行
    const head = document.createElement('div');
    head.className = 'ajk-mk-toolbar-head';
    const titleBox = document.createElement('div');
    titleBox.className = 'ajk-mk-toolbar-title';
    const dot = document.createElement('span');
    dot.className = 'ajk-mk-dot';
    const titleText = document.createElement('span');
    titleText.textContent = '安居客看房标记';
    titleBox.appendChild(dot);
    titleBox.appendChild(titleText);

    const collapseBtn = document.createElement('button');
    collapseBtn.type = 'button';
    collapseBtn.className = 'ajk-mk-toolbar-toggle';
    collapseBtn.textContent = '−';
    collapseBtn.title = '收起悬浮条';
    collapseBtn.addEventListener('click', () => {
      state.toolbarCollapsed = true;
      updateListToolbar();
    });

    head.appendChild(titleBox);
    head.appendChild(collapseBtn);
    bar.appendChild(head);

    // 本页统计
    const stats = document.createElement('div');
    stats.className = 'ajk-mk-toolbar-stats';

    const mainStat = document.createElement('span');
    mainStat.append('本页已标记 ');
    const strong = document.createElement('strong');
    strong.textContent = `${markedCount}`;
    mainStat.append(strong, ` / ${total} 套`);
    stats.appendChild(mainStat);

    if (favCount > 0) {
      const s = document.createElement('span');
      s.textContent = `★ 有兴趣 ${favCount}`;
      stats.appendChild(s);
    }
    if (rejCount > 0) {
      const s = document.createElement('span');
      s.textContent = `✕ 排除 ${rejCount}`;
      stats.appendChild(s);
    }
    bar.appendChild(stats);

    // 筛选开关
    const actions = document.createElement('div');
    actions.className = 'ajk-mk-toolbar-actions';

    const toggles = [
      { key: 'hideViewed', label: '隐藏已看' },
      { key: 'hideRejected', label: '隐藏排除' },
      { key: 'collapseDuplicates', label: '折叠重复房' },
      { key: 'dimViewed', label: '已看变灰' },
    ];

    for (const t of toggles) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ajk-mk-chip';
      if (state.settings[t.key]) btn.classList.add('is-on');
      btn.textContent = t.label;
      btn.addEventListener('click', async () => {
        const nextVal = !state.settings[t.key];
        state.settings = await Store.saveSettings({ [t.key]: nextVal });
        renderAllCards();
      });
      actions.appendChild(btn);
    }
    bar.appendChild(actions);

    // 列表页实时面积筛选（快捷档位 + 自定义最小~最大㎡）
    const areaRow = document.createElement('div');
    areaRow.className = 'ajk-mk-area-row';
    const areaLabel = document.createElement('label');
    areaLabel.textContent = '面积';

    const areaSel = document.createElement('select');
    areaSel.className = 'ajk-mk-area-select';
    const curMin = String(state.settings.listMinArea || '');
    const curMax = String(state.settings.listMaxArea || '');
    const presets = [
      ['', '', '不限面积'],
      ['50', '', '50㎡以上'],
      ['70', '', '70㎡以上'],
      ['80', '', '80㎡以上'],
      ['90', '', '90㎡以上'],
      ['100', '', '100㎡以上'],
      ['120', '', '120㎡以上'],
    ];
    let matchedPreset = false;
    for (const [pMin, pMax, pTxt] of presets) {
      const opt = document.createElement('option');
      opt.value = `${pMin}|${pMax}`;
      opt.textContent = pTxt;
      if (curMin === pMin && curMax === pMax) {
        opt.selected = true;
        matchedPreset = true;
      }
      areaSel.appendChild(opt);
    }
    if (!matchedPreset) {
      const customOpt = document.createElement('option');
      customOpt.value = 'custom';
      customOpt.textContent = `${curMin || 0}-${curMax || '不限'}㎡`;
      customOpt.selected = true;
      areaSel.appendChild(customOpt);
    }
    areaSel.addEventListener('change', async () => {
      if (areaSel.value === 'custom') return;
      const [nMin, nMax] = areaSel.value.split('|');
      state.settings = await Store.saveSettings({ listMinArea: nMin, listMaxArea: nMax });
      renderAllCards();
    });

    const minInp = document.createElement('input');
    minInp.type = 'number';
    minInp.min = '0';
    minInp.className = 'ajk-mk-area-input';
    minInp.placeholder = '最小';
    minInp.value = curMin;

    const dash = document.createElement('span');
    dash.textContent = '-';

    const maxInp = document.createElement('input');
    maxInp.type = 'number';
    maxInp.min = '0';
    maxInp.className = 'ajk-mk-area-input';
    maxInp.placeholder = '最大';
    maxInp.value = curMax;

    const unit = document.createElement('span');
    unit.textContent = '㎡';

    const applyCustomArea = async () => {
      state.settings = await Store.saveSettings({
        listMinArea: minInp.value.trim(),
        listMaxArea: maxInp.value.trim(),
      });
      renderAllCards();
    };
    minInp.addEventListener('change', applyCustomArea);
    maxInp.addEventListener('change', applyCustomArea);

    areaRow.append(areaLabel, areaSel, minInp, dash, maxInp, unit);
    bar.appendChild(areaRow);

    // 一键订阅当前区域/地铁/租金/房型新房盯盘
    const watchBtn = document.createElement('button');
    watchBtn.type = 'button';
    watchBtn.className = 'ajk-mk-watch-cta';
    watchBtn.textContent = '🔔 盯盘当前区域/地铁新房';
    watchBtn.addEventListener('click', () => openWatchModal());
    bar.appendChild(watchBtn);
  }

  /**
   * 打开页面内「新建新房盯盘」弹窗（自动带入当前页的区域/地铁、租金区间、房型）
   */
  function closeWatchModal() {
    if (state.activeModal) {
      state.activeModal.remove();
      state.activeModal = null;
    }
  }

  /**
   * 读取当前安居客页面上已展示的二级商圈或地铁站点列表（精准匹配 .sub-items.sub-level2），同时被动写入本地缓存
   */
  function extractVisibleSubItemsFromDom() {
    const subContainer =
      document.querySelector('.sub-items.sub-level2') ||
      document.querySelector('.sub-items');
    if (!subContainer) return { parentLabel: '', parentSlug: '', items: [], isSubway: false };

    const parsedCurrent = Store.parseFilterUrl(location.href);
    const isSubway = parsedCurrent.isSubway;
    const links = Array.from(subContainer.querySelectorAll('a[href]'));
    const items = [];
    const seen = new Set();

    let allLinkUrl = '';
    for (const a of links) {
      const text = (a.textContent || '').replace(/\s+/g, ' ').trim();
      const href = a.href || a.getAttribute('href') || '';
      if (!text || !href || href.startsWith('javascript:')) continue;

      const baseUrl = Store.stripFiltersFromLocationUrl(href, location.origin);
      if (text === '全部' || text === '不限') {
        allLinkUrl = baseUrl;
        continue;
      }
      if (!baseUrl || seen.has(baseUrl)) continue;
      seen.add(baseUrl);

      const parsedItem = Store.parseFilterUrl(baseUrl, location.origin);
      items.push({
        label: text,
        slug: parsedItem.locationSegments.join('/'),
        code: parsedItem.subwayStationCode || '',
        lineCode: parsedItem.subwayLineCode || '',
        baseUrl,
      });
    }

    // 从 .sub-items.sub-level1 > a.selected-item 精准获取上级区名或地铁线名
    let parentSlug = '';
    let parentLabel = '';
    const level1Active = document.querySelector('.sub-items.sub-level1 > a.selected-item');
    if (level1Active) {
      const t = (level1Active.textContent || '').replace(/\s+/g, ' ').trim();
      if (t && t !== '全部') parentLabel = t;
    }

    if (allLinkUrl) {
      const parsedAll = Store.parseFilterUrl(allLinkUrl, location.origin);
      parentSlug = parsedAll.isSubway ? parsedAll.subwayLineCode : parsedAll.locationSegments.join('/');
      if (!parentLabel && !parsedAll.isSubway) {
        const dist = Store.SZ_DISTRICTS.find((d) => d.slug === parentSlug);
        if (dist) parentLabel = dist.label;
      }
    }

    return {
      parentLabel,
      parentSlug,
      allLinkUrl,
      items,
      isSubway,
    };
  }

  async function harvestPageGeoToCache() {
    if (Store.isDetailPage()) return;
    try {
      const { parentSlug, allLinkUrl, items, isSubway } = extractVisibleSubItemsFromDom();
      if (items.length > 0) {
        if (isSubway && allLinkUrl) {
          await Store.saveGeoCacheEntry(`subway_stations:${allLinkUrl}`, items);
        } else if (!isSubway && parentSlug) {
          await Store.saveGeoCacheEntry(`subareas:${location.origin}:${parentSlug}`, items);
        }
      }

      // 若当前处于地铁筛选页，顺便缓存所有地铁线路（.sub-items.sub-level1 > a）
      if (isSubway) {
        const lineAnchors = Array.from(document.querySelectorAll('.sub-items.sub-level1 > a[href]'));
        const lines = [];
        const seen = new Set();
        for (const a of lineAnchors) {
          const label = (a.textContent || '').replace(/\s+/g, ' ').trim();
          const parsed = Store.parseFilterUrl(a.href, location.origin);
          if (!label || label === '全部' || !parsed.subwayLineCode || parsed.subwayStationCode) continue;
          const baseUrl = `${parsed.origin}/ditie/${parsed.subwayLineCode}/`;
          if (seen.has(baseUrl)) continue;
          seen.add(baseUrl);
          lines.push({ label, code: parsed.subwayLineCode, baseUrl });
        }
        if (lines.length > 0) {
          await Store.saveGeoCacheEntry(`subway_lines:${location.origin}`, lines);
        }
      }
    } catch (_) {
      // 忽略缓存异常
    }
  }

  function openWatchModal() {
    closeWatchModal();
    const parsed = Store.parseFilterUrl(location.href);
    const currentBaseUrl = Store.stripFiltersFromLocationUrl(location.href, location.origin);
    const defaultName = detectCurrentAreaLabel();
    const domSub = extractVisibleSubItemsFromDom();

    const backdrop = document.createElement('div');
    backdrop.className = 'ajk-mk-modal-backdrop';
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeWatchModal();
    });

    const modal = document.createElement('div');
    modal.className = 'ajk-mk-modal';

    const h4 = document.createElement('h4');
    h4.textContent = '🔔 添加新房定时盯盘';
    const desc = document.createElement('p');
    desc.className = 'ajk-mk-modal-desc';
    desc.textContent = domSub.items.length > 0
      ? '已自动识别本页的二级商圈/地铁站点，可直接多选勾选一起盯盘；也可以在右上角插件弹窗跨区多选。'
      : '已自动锁定当前页面的区域/地铁位置，你可以微调租金区间、房型和检查频率。';

    // 多选二级商圈/站点（当页面上展示了 .sub-items 时显示）
    const selectedMap = new Map();
    let fSub = null;
    if (domSub.items.length > 0) {
      fSub = document.createElement('div');
      fSub.className = 'ajk-mk-field';
      const lSub = document.createElement('label');
      lSub.textContent = `选择要监控的${domSub.isSubway ? '地铁站' : '二级商圈'}（可多选，留空则监控当前页）`;

      const chipWrap = document.createElement('div');
      chipWrap.className = 'ajk-mk-sub-chips';

      const prefix = domSub.parentLabel ? `${domSub.parentLabel}·` : '';
      for (const item of domSub.items) {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'ajk-mk-sub-chip';
        chip.textContent = item.label;
        const fullLabel = `${prefix}${item.label}`;
        if (item.baseUrl === currentBaseUrl) {
          chip.classList.add('is-checked');
          selectedMap.set(item.baseUrl, { label: fullLabel, baseUrl: item.baseUrl });
        }
        chip.addEventListener('click', () => {
          if (selectedMap.has(item.baseUrl)) {
            selectedMap.delete(item.baseUrl);
            chip.classList.remove('is-checked');
          } else {
            selectedMap.set(item.baseUrl, { label: fullLabel, baseUrl: item.baseUrl });
            chip.classList.add('is-checked');
          }
          if (selectedMap.size > 0) {
            const labels = Array.from(selectedMap.values()).map((t) => t.label);
            iName.value = labels.length <= 2
              ? labels.join(' / ')
              : `${labels.slice(0, 2).join(' / ')} 等${labels.length}处`;
          } else {
            iName.value = defaultName;
          }
        });
        chipWrap.appendChild(chip);
      }

      fSub.append(lSub, chipWrap);
    }

    // 名称
    const fName = document.createElement('div');
    fName.className = 'ajk-mk-field';
    const lName = document.createElement('label');
    lName.textContent = '监控名称（便于区分多个任务）';
    const iName = document.createElement('input');
    iName.type = 'text';
    iName.className = 'ajk-mk-input';
    iName.value = selectedMap.size > 0
      ? Array.from(selectedMap.values()).map((t) => t.label).join(' / ')
      : defaultName;
    iName.placeholder = '例如：福田园岭 + 华强北';
    fName.append(lName, iName);

    // 租金区间
    const fPrice = document.createElement('div');
    fPrice.className = 'ajk-mk-field';
    const lPrice = document.createElement('label');
    lPrice.textContent = '租金区间（元/月，留空表示不限）';
    const pair = document.createElement('div');
    pair.className = 'ajk-mk-price-pair';
    const iMin = document.createElement('input');
    iMin.type = 'number';
    iMin.min = '0';
    iMin.className = 'ajk-mk-input';
    iMin.placeholder = '最低，如 0';
    iMin.value = parsed.minPrice;
    const dash = document.createElement('span');
    dash.textContent = '—';
    const iMax = document.createElement('input');
    iMax.type = 'number';
    iMax.min = '0';
    iMax.className = 'ajk-mk-input';
    iMax.placeholder = '最高，如 6500';
    iMax.value = parsed.maxPrice;
    pair.append(iMin, dash, iMax);
    fPrice.append(lPrice, pair);

    // 房型 & 租房类型
    const row2 = document.createElement('div');
    row2.className = 'ajk-mk-row-2';

    const fRoom = document.createElement('div');
    fRoom.className = 'ajk-mk-field';
    const lRoom = document.createElement('label');
    lRoom.textContent = '房型';
    const sRoom = document.createElement('select');
    sRoom.className = 'ajk-mk-select';
    for (const r of Store.ROOM_TYPES) {
      const opt = document.createElement('option');
      opt.value = r.value;
      opt.textContent = r.label;
      if (r.value === parsed.roomType) opt.selected = true;
      sRoom.appendChild(opt);
    }
    fRoom.append(lRoom, sRoom);

    const fRent = document.createElement('div');
    fRent.className = 'ajk-mk-field';
    const lRent = document.createElement('label');
    lRent.textContent = '类型';
    const sRent = document.createElement('select');
    sRent.className = 'ajk-mk-select';
    for (const r of Store.RENT_TYPES) {
      const opt = document.createElement('option');
      opt.value = r.value;
      opt.textContent = r.label;
      if (r.value === parsed.rentType) opt.selected = true;
      sRent.appendChild(opt);
    }
    fRent.append(lRent, sRent);
    row2.append(fRoom, fRent);

    // 检查频率
    const fInt = document.createElement('div');
    fInt.className = 'ajk-mk-field';
    const lInt = document.createElement('label');
    lInt.textContent = '定时检查频率';
    const sInt = document.createElement('select');
    sInt.className = 'ajk-mk-select';
    for (const m of [5, 10, 15, 30, 60]) {
      const opt = document.createElement('option');
      opt.value = String(m);
      opt.textContent = `每 ${m} 分钟自动检查一次${m === 15 ? '（推荐）' : ''}`;
      if (m === 15) opt.selected = true;
      sInt.appendChild(opt);
    }
    fInt.append(lInt, sInt);

    // 底部按钮
    const footer = document.createElement('div');
    footer.className = 'ajk-mk-modal-footer';
    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'ajk-mk-btn-cancel';
    cancelBtn.textContent = '取消';
    cancelBtn.addEventListener('click', closeWatchModal);

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'ajk-mk-btn-primary';
    saveBtn.textContent = '开始盯盘';
    saveBtn.addEventListener('click', async () => {
      const minPrice = iMin.value.trim();
      const maxPrice = iMax.value.trim();
      const roomType = sRoom.value;
      const rentType = sRent.value;

      const targets = selectedMap.size > 0
        ? Array.from(selectedMap.values())
        : [{ label: defaultName, baseUrl: currentBaseUrl }];

      const isSingleCurrentPage =
        targets.length === 1 &&
        targets[0].baseUrl === currentBaseUrl &&
        minPrice === parsed.minPrice &&
        maxPrice === parsed.maxPrice &&
        roomType === parsed.roomType &&
        rentType === parsed.rentType;

      const initialKnownIds = isSingleCurrentPage
        ? Array.from(state.cardsMap.values()).map((e) => e.id).filter(Boolean)
        : [];

      const created = await Store.upsertWatch({
        name: iName.value.trim() || defaultName,
        targets,
        minPrice,
        maxPrice,
        roomType,
        rentType,
        intervalMinutes: Number(sInt.value || 15),
        enabled: true,
        knownIds: initialKnownIds,
      });

      closeWatchModal();
      showToast(`已开启盯盘「${created.name}」（共 ${targets.length} 处），有新房会第一时间通知你`);

      if (
        initialKnownIds.length === 0 &&
        typeof chrome !== 'undefined' &&
        chrome.runtime &&
        chrome.runtime.sendMessage
      ) {
        chrome.runtime.sendMessage({ type: 'CHECK_WATCH_NOW', watchId: created.id }, () => {
          void chrome.runtime.lastError;
        });
      }
    });

    footer.append(cancelBtn, saveBtn);
    modal.append(h4, desc);
    if (fSub) modal.append(fSub);
    modal.append(fName, fPrice, row2, fInt, footer);
    backdrop.appendChild(modal);
    document.body.appendChild(backdrop);
    state.activeModal = backdrop;
  }

  /**
   * 房源详情页自动记录 + 悬浮状态切换条
   */
  async function initDetailPage() {
    const houseId = Store.extractHouseIdFromUrl(location.href);
    if (!houseId) return;

    const titleEl =
      document.querySelector('h1.house-title') ||
      document.querySelector('h1') ||
      document.querySelector('.house-title');
    const title = titleEl
      ? titleEl.textContent.replace(/\s+/g, ' ').trim()
      : document.title.replace(/[-_].*$/, '').trim();

    const priceEl =
      document.querySelector('.price em') ||
      document.querySelector('.house-info-zufang .price') ||
      document.querySelector('[class*="price"] strong');
    const price = priceEl ? priceEl.textContent.replace(/\s+/g, ' ').trim() : '';

    const commEl =
      document.querySelector('a[href*="/community/"]') ||
      document.querySelector('.house-info-item a');
    const community = commEl ? commEl.textContent.replace(/\s+/g, ' ').trim() : '';

    const infoBox = document.querySelector('.house-info-zufang');
    const infoBoxText = infoBox ? infoBox.textContent.replace(/\s+/g, ' ').trim() : '';
    const areaNum = Store.parseAreaFromText(infoBoxText) ?? Store.parseAreaFromText(title);
    const roomMatch = infoBoxText.match(/(\d+\s*室(?:\s*\d+\s*厅)?)/);
    const roomText = roomMatch ? roomMatch[1].replace(/\s+/g, '') : '';
    const priceNum = Store.parsePriceNumber(price);

    const info = {
      title: title || '安居客租房房源',
      price: priceNum ? `${priceNum}元/月` : price,
      priceNum,
      areaNum,
      roomText,
      community,
      url: Store.normalizeHouseUrl(location.href),
    };

    const existing = state.houses[houseId];
    const saved = await Store.upsertHouse(houseId, info, {
      status: existing ? existing.status : 'viewed',
      incrementView: true,
    });
    if (saved) {
      state.houses[houseId] = saved;
    }
    await Store.markAlertsReadByHouseId(houseId);

    renderDetailToolbar(houseId, info);
  }

  function renderDetailToolbar(houseId, info) {
    let bar = state.toolbarEl;
    if (!bar) {
      bar = document.createElement('div');
      bar.className = 'ajk-mk-toolbar';
      document.body.appendChild(bar);
      state.toolbarEl = bar;
    }

    const record = state.houses[houseId];
    bar.textContent = '';

    const head = document.createElement('div');
    head.className = 'ajk-mk-toolbar-head';
    const titleBox = document.createElement('div');
    titleBox.className = 'ajk-mk-toolbar-title';
    const dot = document.createElement('span');
    dot.className = 'ajk-mk-dot';
    const label = document.createElement('span');
    label.textContent = record
      ? `已自动记录（第 ${record.viewCount || 1} 次查看）`
      : '未标记此房源';
    titleBox.appendChild(dot);
    titleBox.appendChild(label);
    head.appendChild(titleBox);
    bar.appendChild(head);

    const grid = document.createElement('div');
    grid.className = 'ajk-mk-status-grid';
    grid.style.marginTop = '8px';

    const statusOptions = [
      { key: 'viewed', label: '✓ 已看' },
      { key: 'favorite', label: '★ 有兴趣' },
      { key: 'rejected', label: '✕ 排除' },
      { key: 'clear', label: '取消' },
    ];

    const noteRow = document.createElement('div');
    noteRow.className = 'ajk-mk-note-row';

    const noteInput = document.createElement('input');
    noteInput.type = 'text';
    noteInput.className = 'ajk-mk-note-input';
    noteInput.placeholder = '写点看房备注（会自动同步到列表页）';
    noteInput.maxLength = 120;
    noteInput.value = (record && record.note) || '';

    for (const opt of statusOptions) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ajk-mk-status-btn';
      btn.dataset.status = opt.key;
      btn.textContent = opt.label;
      if (record && record.status === opt.key) {
        btn.classList.add('is-active');
      }
      btn.addEventListener('click', async () => {
        if (opt.key === 'clear') {
          await Store.removeHouse(houseId);
          delete state.houses[houseId];
        } else {
          const updated = await Store.upsertHouse(houseId, info, {
            status: opt.key,
            note: noteInput.value.trim(),
            incrementView: false,
          });
          if (updated) state.houses[houseId] = updated;
        }
        renderDetailToolbar(houseId, info);
      });
      grid.appendChild(btn);
    }
    bar.appendChild(grid);

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'ajk-mk-note-save';
    saveBtn.textContent = '保存';

    const saveNote = async () => {
      const updated = await Store.upsertHouse(houseId, info, {
        status: (record && record.status) || 'viewed',
        note: noteInput.value.trim(),
        incrementView: false,
      });
      if (updated) state.houses[houseId] = updated;
      saveBtn.textContent = '已保存';
      setTimeout(() => {
        if (saveBtn) saveBtn.textContent = '保存';
      }, 1200);
    };

    saveBtn.addEventListener('click', saveNote);
    noteInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        saveNote();
      }
    });

    noteRow.appendChild(noteInput);
    noteRow.appendChild(saveBtn);
    bar.appendChild(noteRow);
  }

  /**
   * 监听全局事件（点击外部关闭浮窗、跨标签页同步、动态加载卡片）
   */
  function setupGlobalListeners() {
    document.addEventListener('click', (e) => {
      if (
        state.activePopover &&
        !state.activePopover.contains(e.target) &&
        !(e.target.closest && e.target.closest('.ajk-mk-slot, .ajk-mk-note-chip'))
      ) {
        closePopover();
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closePopover();
        closeWatchModal();
      }
    });

    window.addEventListener('scroll', closePopover, { passive: true });
    window.addEventListener('resize', () => {
      closePopover();
      updateSlotPlacements();
    }, { passive: true });

    // 跨标签页实时同步：在详情页标记/加备注后，列表页无需刷新立即更新
    Store.onStorageChanged((changes) => {
      if (changes.houses !== undefined) {
        state.houses = changes.houses || {};
      }
      if (changes.alerts !== undefined) {
        state.alerts = changes.alerts || [];
      }
      if (changes.settings !== undefined) {
        state.settings = { ...Store.DEFAULT_SETTINGS, ...(changes.settings || {}) };
      }
      if (Store.isDetailPage()) {
        const houseId = Store.extractHouseIdFromUrl(location.href);
        if (houseId) renderDetailToolbar(houseId, state.houses[houseId] || { url: location.href });
      } else {
        renderAllCards();
      }
    });

    // 监听安居客列表动态加载或筛选切换
    if (!Store.isDetailPage()) {
      let debounceTimer = null;
      const observer = new MutationObserver(() => {
        if (debounceTimer) clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
          processListCards();
        }, 250);
      });
      observer.observe(document.body, {
        childList: true,
        subtree: true,
      });
    }
  }

  async function init() {
    const [houses, alerts, settings] = await Promise.all([
      Store.getHouses(),
      Store.getAlerts(),
      Store.getSettings(),
    ]);
    state.houses = houses;
    state.alerts = alerts;
    state.settings = settings;

    setupGlobalListeners();

    if (Store.isDetailPage()) {
      await initDetailPage();
    } else {
      processListCards();
      harvestPageGeoToCache();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
