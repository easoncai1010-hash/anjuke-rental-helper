((globalScope) => {
  'use strict';

  const Store = globalScope.AJKMarkerStorage;
  if (!Store) return;

  /**
   * 构造 Excel 完美兼容的 UTF-8 BOM CSV 文本（纯函数，方便单元测试）
   */
  function buildHousesCsv(items) {
    const headers = [
      '标记状态',
      '在租状态',
      '房源标题',
      '小区/地址',
      '楼龄',
      '户型',
      '租房类型',
      '面积(㎡)',
      '当前月租(元)',
      '原挂牌价(元)',
      '降价幅度(元)',
      '每平米单价(元/㎡)',
      '看房进度',
      '看房评分(1-5)',
      '个人备注',
      '房源链接',
    ];

    const stageLabelMap = {};
    for (const s of (Store.VISIT_STAGES || [])) {
      stageLabelMap[s.value] = s.label;
    }

    const esc = (v) => {
      const s = v === null || v === undefined ? '' : String(v);
      return `"${s.replace(/"/g, '""')}"`;
    };

    const rows = [headers.map(esc).join(',')];
    for (const h of items) {
      const meta = Store.STATUS_META[h.status] || Store.STATUS_META.viewed;
      const priceNum = Store.parsePriceNumber(h.priceNum ?? h.price);
      const areaNum = h.areaNum && Number.isFinite(Number(h.areaNum)) ? Number(h.areaNum) : null;
      const unitPrice = priceNum && areaNum ? (priceNum / areaNum).toFixed(1) : '';
      const rentLabel = h.rentType === 'x1' ? '整租' : (h.rentType === 'x2' ? '合租' : '');
      const listingLabel = h.listingStatus === 'offline' ? '已下架/出租' : '在租';

      rows.push(
        [
          meta.label,
          listingLabel,
          h.title || '',
          h.community || '',
          h.buildDate || '',
          h.roomText || '',
          rentLabel,
          areaNum !== null ? areaNum : '',
          priceNum !== null ? priceNum : '',
          h.initialPriceNum || '',
          h.priceDrop > 0 ? h.priceDrop : '',
          unitPrice,
          stageLabelMap[h.visitStage || ''] || '未联系',
          h.rating > 0 ? h.rating : '',
          h.note || '',
          h.url || '',
        ]
          .map(esc)
          .join(',')
      );
    }

    // UTF-8 BOM 确保 Windows Excel / WPS 直接双击不乱码
    return `\uFEFF${rows.join('\r\n')}`;
  }

  globalScope.AJKCompareHelper = {
    buildHousesCsv,
  };

  if (typeof document === 'undefined') return;

  let houses = {};
  let activeScope = 'favorite';
  let hideOffline = false;
  let sortMode = 'unitPriceAsc';
  let searchQuery = '';

  const els = {
    kpiCount: document.getElementById('kpi-count'),
    kpiAvgPrice: document.getElementById('kpi-avg-price'),
    kpiAvgUnit: document.getElementById('kpi-avg-unit'),
    kpiDrops: document.getElementById('kpi-drops'),
    kpiOffline: document.getElementById('kpi-offline'),
    scopeTabs: document.getElementById('scope-tabs'),
    optHideOffline: document.getElementById('opt-hide-offline'),
    sortSelect: document.getElementById('sort-select'),
    searchBox: document.getElementById('search-box'),
    tbody: document.getElementById('cmp-tbody'),
    emptyBox: document.getElementById('empty-box'),
    btnCheckFavs: document.getElementById('btn-check-favs'),
    btnExportCsv: document.getElementById('btn-export-csv'),
    btnCopyWx: document.getElementById('btn-copy-wx'),
  };

  function getFilteredItems() {
    const kw = searchQuery.trim().toLowerCase();
    const list = Object.values(houses).filter((h) => {
      if (!h) return false;
      if (activeScope !== 'all' && h.status !== activeScope) return false;
      if (hideOffline && h.listingStatus === 'offline') return false;
      if (!kw) return true;
      const hay = `${h.title || ''} ${h.community || ''} ${h.note || ''} ${h.roomText || ''}`.toLowerCase();
      return hay.includes(kw);
    });

    const getPrice = (h) => Store.parsePriceNumber(h.priceNum ?? h.price) || 999999;
    const getArea = (h) => (h.areaNum && Number(h.areaNum) > 0 ? Number(h.areaNum) : 0);
    const getUnit = (h) => {
      const p = Store.parsePriceNumber(h.priceNum ?? h.price);
      const a = getArea(h);
      return p && a ? p / a : 999999;
    };

    return list.sort((a, b) => {
      if (sortMode === 'unitPriceAsc') return getUnit(a) - getUnit(b);
      if (sortMode === 'priceAsc') return getPrice(a) - getPrice(b);
      if (sortMode === 'areaDesc') return getArea(b) - getArea(a);
      if (sortMode === 'ratingDesc') return (b.rating || 0) - (a.rating || 0);
      return (b.lastViewedAt || 0) - (a.lastViewedAt || 0);
    });
  }

  function render() {
    const items = getFilteredItems();

    // 更新顶部 KPI
    const validPrices = items.map((h) => Store.parsePriceNumber(h.priceNum ?? h.price)).filter(Boolean);
    const validUnits = items
      .map((h) => {
        const p = Store.parsePriceNumber(h.priceNum ?? h.price);
        const a = h.areaNum && Number(h.areaNum) > 0 ? Number(h.areaNum) : 0;
        return p && a ? p / a : null;
      })
      .filter(Boolean);

    const bestUnit = validUnits.length >= 2 ? Math.min(...validUnits) : null;

    els.kpiCount.textContent = String(items.length);
    els.kpiAvgPrice.textContent =
      validPrices.length > 0
        ? `${Math.round(validPrices.reduce((s, v) => s + v, 0) / validPrices.length)}元`
        : '-';
    els.kpiAvgUnit.textContent =
      validUnits.length > 0
        ? `${(validUnits.reduce((s, v) => s + v, 0) / validUnits.length).toFixed(1)}`
        : '-';
    els.kpiDrops.textContent = String(items.filter((h) => h.priceDrop > 0).length);
    els.kpiOffline.textContent = String(items.filter((h) => h.listingStatus === 'offline').length);

    els.tbody.textContent = '';
    els.emptyBox.hidden = items.length > 0;

    for (const h of items) {
      const tr = document.createElement('tr');
      if (h.listingStatus === 'offline') tr.classList.add('row--offline');

      const priceNum = Store.parsePriceNumber(h.priceNum ?? h.price);
      const areaNum = h.areaNum && Number(h.areaNum) > 0 ? Number(h.areaNum) : null;
      const unitVal = priceNum && areaNum ? priceNum / areaNum : null;

      // 1. 标题 & 状态徽章
      const tdTitle = document.createElement('td');
      const a = document.createElement('a');
      a.className = 'house-title-link';
      a.href = h.url || '#';
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = h.title || '未命名房源';

      const tagRow = document.createElement('div');
      tagRow.className = 'tag-row';
      const meta = Store.STATUS_META[h.status] || Store.STATUS_META.viewed;
      const stBadge = document.createElement('span');
      stBadge.className = `badge badge--${meta.key === 'favorite' ? 'fav' : meta.key}`;
      stBadge.textContent = meta.shortText;
      tagRow.appendChild(stBadge);

      if (h.listingStatus === 'offline') {
        const offB = document.createElement('span');
        offB.className = 'badge badge--offline';
        offB.textContent = '已下架/出租';
        tagRow.appendChild(offB);
      }
      if (h.priceDrop > 0) {
        const drB = document.createElement('span');
        drB.className = 'badge badge--drop';
        drB.textContent = `📉 直降${h.priceDrop}元`;
        tagRow.appendChild(drB);
      }
      tdTitle.append(a, tagRow);

      // 2. 小区 & 楼龄
      const tdComm = document.createElement('td');
      const commMain = document.createElement('div');
      commMain.style.fontWeight = '600';
      commMain.textContent = h.community || '-';
      tdComm.appendChild(commMain);
      if (h.buildDate) {
        const bd = document.createElement('div');
        bd.className = 'sub-muted';
        bd.textContent = `${h.buildDate}建`;
        tdComm.appendChild(bd);
      }

      // 3. 户型 / 面积
      const tdSpec = document.createElement('td');
      const rentTxt = h.rentType === 'x1' ? '整租' : (h.rentType === 'x2' ? '合租' : '');
      const specLine = document.createElement('div');
      specLine.textContent = [h.roomText, rentTxt].filter(Boolean).join(' · ') || '-';
      const areaLine = document.createElement('div');
      areaLine.className = 'sub-muted';
      areaLine.textContent = areaNum ? `${areaNum} ㎡` : '面积未知';
      tdSpec.append(specLine, areaLine);

      // 4. 月租 & 调价
      const tdPrice = document.createElement('td');
      const pMain = document.createElement('div');
      pMain.className = 'price-main';
      pMain.textContent = priceNum ? `${priceNum}元/月` : (h.price || '-');
      tdPrice.appendChild(pMain);
      if (h.initialPriceNum && priceNum && h.initialPriceNum !== priceNum) {
        const pOld = document.createElement('span');
        pOld.className = 'price-old';
        pOld.textContent = `原 ${h.initialPriceNum}元`;
        tdPrice.appendChild(pOld);
      }

      // 5. 每平米单价
      const tdUnit = document.createElement('td');
      if (unitVal !== null) {
        const uDiv = document.createElement('div');
        uDiv.className = 'unit-price';
        uDiv.textContent = `${unitVal.toFixed(1)} 元/㎡`;
        tdUnit.appendChild(uDiv);
        if (bestUnit !== null && Math.abs(unitVal - bestUnit) < 0.05) {
          const bestB = document.createElement('span');
          bestB.className = 'badge badge--best';
          bestB.style.marginTop = '4px';
          bestB.textContent = '🔥 性价比最高';
          tdUnit.appendChild(bestB);
        }
      } else {
        tdUnit.textContent = '-';
      }

      // 6. 看房进度下拉框
      const tdStage = document.createElement('td');
      const stageSel = document.createElement('select');
      stageSel.className = 'stage-select';
      for (const s of Store.VISIT_STAGES) {
        const opt = document.createElement('option');
        opt.value = s.value;
        opt.textContent = s.label;
        if ((h.visitStage || '') === s.value) opt.selected = true;
        stageSel.appendChild(opt);
      }
      stageSel.addEventListener('change', async () => {
        const updated = await Store.upsertHouse(h.id, h, {
          touchTime: false,
          incrementView: false,
          visitStage: stageSel.value,
        });
        if (updated) houses[h.id] = updated;
      });
      tdStage.appendChild(stageSel);

      // 7. 1~5星打分
      const tdRating = document.createElement('td');
      const stars = document.createElement('div');
      stars.className = 'stars';
      for (let i = 1; i <= 5; i++) {
        const sb = document.createElement('button');
        sb.type = 'button';
        sb.className = `star-btn${(h.rating || 0) >= i ? ' is-on' : ''}`;
        sb.textContent = '★';
        sb.title = `打 ${i} 分`;
        sb.addEventListener('click', async () => {
          const nextRating = h.rating === i ? 0 : i;
          const updated = await Store.upsertHouse(h.id, h, {
            touchTime: false,
            incrementView: false,
            rating: nextRating,
          });
          if (updated) houses[h.id] = updated;
          render();
        });
        stars.appendChild(sb);
      }
      tdRating.appendChild(stars);

      // 8. 个人备注（行内直接编辑）
      const tdNote = document.createElement('td');
      const noteInp = document.createElement('input');
      noteInp.type = 'text';
      noteInp.className = 'note-edit';
      noteInp.placeholder = '输入看房备注...';
      noteInp.value = h.note || '';
      const saveNote = async () => {
        const val = noteInp.value.trim();
        if (val === (h.note || '')) return;
        const updated = await Store.upsertHouse(h.id, h, {
          touchTime: false,
          incrementView: false,
          note: val,
        });
        if (updated) houses[h.id] = updated;
      };
      noteInp.addEventListener('blur', saveNote);
      noteInp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          noteInp.blur();
        }
      });
      tdNote.appendChild(noteInp);

      // 9. 删除
      const tdAct = document.createElement('td');
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'del-btn';
      delBtn.textContent = '删除';
      delBtn.addEventListener('click', async () => {
        await Store.removeHouse(h.id);
        delete houses[h.id];
        render();
      });
      tdAct.appendChild(delBtn);

      tr.append(tdTitle, tdComm, tdSpec, tdPrice, tdUnit, tdStage, tdRating, tdNote, tdAct);
      els.tbody.appendChild(tr);
    }
  }

  function bindEvents() {
    els.scopeTabs.addEventListener('click', (e) => {
      const btn = e.target.closest('.tab');
      if (!btn) return;
      activeScope = btn.dataset.scope || 'favorite';
      els.scopeTabs.querySelectorAll('.tab').forEach((t) => t.classList.remove('is-active'));
      btn.classList.add('is-active');
      render();
    });

    els.optHideOffline.addEventListener('change', () => {
      hideOffline = els.optHideOffline.checked;
      render();
    });

    els.sortSelect.addEventListener('change', () => {
      sortMode = els.sortSelect.value;
      render();
    });

    els.searchBox.addEventListener('input', () => {
      searchQuery = els.searchBox.value;
      render();
    });

    els.btnExportCsv.addEventListener('click', () => {
      const items = getFilteredItems();
      if (items.length === 0) {
        alert('当前表格没有可导出的房源数据');
        return;
      }
      const csv = buildHousesCsv(items);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const dateStr = new Date().toISOString().slice(0, 10);
      a.download = `安居客看房对比表-${dateStr}.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });

    els.btnCopyWx.addEventListener('click', async () => {
      const items = getFilteredItems();
      if (items.length === 0) {
        alert('当前列表没有可复制的房源');
        return;
      }
      const lines = [
        `【安居客看房对比清单（共 ${items.length} 套）】`,
        ...items.map((h, i) => {
          const p = Store.parsePriceNumber(h.priceNum ?? h.price);
          const a = h.areaNum ? `${h.areaNum}㎡` : '';
          const u = p && h.areaNum ? `${(p / h.areaNum).toFixed(1)}元/㎡` : '';
          const drop = h.priceDrop > 0 ? `📉降${h.priceDrop}元` : '';
          const off = h.listingStatus === 'offline' ? '[已下架]' : '';
          const meta = [h.community, h.roomText, a, p ? `${p}元/月` : h.price, u, drop].filter(Boolean).join(' | ');
          const note = h.note ? `\n   备注：${h.note}` : '';
          return `${i + 1}. ${off}${h.title}\n   ${meta}${note}\n   ${h.url || ''}`;
        }),
      ];
      try {
        await navigator.clipboard.writeText(lines.join('\n'));
        els.btnCopyWx.textContent = '✓ 已复制清单';
        setTimeout(() => { els.btnCopyWx.textContent = '📋 复制微信清单'; }, 1500);
      } catch (_) {
        alert(lines.join('\n'));
      }
    });

    els.btnCheckFavs.addEventListener('click', async () => {
      if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.sendMessage) {
        alert('仅在浏览器扩展环境中支持后台检测降价与下架');
        return;
      }
      els.btnCheckFavs.disabled = true;
      els.btnCheckFavs.textContent = '正在检测降价/下架...';
      chrome.runtime.sendMessage({ type: 'CHECK_FAVORITES_NOW' }, async (res) => {
        els.btnCheckFavs.disabled = false;
        els.btnCheckFavs.textContent = '💰 立即检测降价/下架';
        houses = await Store.getHouses();
        render();
        if (chrome.runtime.lastError || !res || !res.ok) {
          alert('检测失败，请稍后重试');
          return;
        }
        if (res.captchaHit) {
          alert(`已检测 ${res.checked} 套时触发安居客安全验证，请先打开任意房源页滑块验证一次。`);
        } else {
          alert(`检测完成：共核验 ${res.checked} 套有兴趣房源，发现降价 ${res.dropped} 套、已下架 ${res.offline} 套！`);
        }
      });
    });

    Store.onStorageChanged((changes) => {
      if (changes.houses !== undefined) {
        houses = changes.houses || {};
        render();
      }
    });
  }

  async function init() {
    houses = await Store.getHouses();
    bindEvents();
    render();
  }

  init();
})(typeof globalThis !== 'undefined' ? globalThis : self);
