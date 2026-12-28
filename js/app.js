    // 6. UI RENDERING & STATE SYNCHRONIZATION
    // =========================================================================
    function renderAll() {
      const rawTextarea = document.getElementById('raw-notes-input');
      const rawText = rawTextarea.value;

      const prevText = appState.months[appState.activeMonth];
      appState.months[appState.activeMonth] = rawText;
      if (prevText !== rawText && isInitialized) {
        if (!appState.monthUpdatedAt) appState.monthUpdatedAt = {};
        appState.monthUpdatedAt[appState.activeMonth] = new Date().toISOString();
        scheduleAutoSync();
      }
      saveStateToLocalStorage();

      currentParsedData = parseRawNotes(rawText);

      // Update KPI Cards
      document.getElementById('kpi-grand-total').textContent = formatINR(currentParsedData.grandTotal);
      if (currentParsedData.ccBillPaymentsTotal > 0) {
        document.getElementById('kpi-net-subtitle').textContent = `Net excl. CC bills: ${formatINR(currentParsedData.netTotalExclCC)}`;
      } else {
        document.getElementById('kpi-net-subtitle').textContent = `Across ${currentParsedData.sections.length} active sections`;
      }
      document.getElementById('kpi-living-total').textContent = formatINR(currentParsedData.livingAndOperatingTotal);
      document.getElementById('kpi-invest-total').textContent = formatINR(currentParsedData.investmentsTotal);

      const expenseCats = currentParsedData.categoriesList.filter(
        c => !['Investments & Savings', 'Wallet Credits & Balances', 'Credit Card Bill Payments', 'Uncategorized'].includes(c.name)
      );
      if (expenseCats.length > 0) {
        const topCat = expenseCats.reduce((max, c) => (c.total > max.total ? c : max), expenseCats[0]);
        document.getElementById('kpi-top-category').textContent = topCat.name;
        document.getElementById('kpi-top-category-amt').textContent = formatINR(topCat.total);
      } else {
        document.getElementById('kpi-top-category').textContent = 'None';
        document.getElementById('kpi-top-category-amt').textContent = '₹0.00';
      }

      const totalItems = currentParsedData.sections.reduce((acc, s) => acc + s.items.length, 0);
      document.getElementById('parsed-item-count').textContent = `${totalItems} items parsed`;

      const isCalendar = appState.outputMode === 'calendar';
      const isCompact = document.getElementById('compact-calendar-toggle').checked;
      const formattedText = generateFormattedOutput(currentParsedData, isCalendar, isCompact);
      document.getElementById('processed-output-box').textContent = formattedText;

      if (isCalendar) {
        const charLen = formattedText.length;
        const badge = document.getElementById('char-counter-badge');
        badge.textContent = `${charLen.toLocaleString()} / 8,192 chars`;
        if (charLen > 8192) {
          badge.className = 'font-mono font-semibold px-2 py-0.5 rounded bg-rose-100 text-rose-800 dark:bg-rose-900/60 dark:text-rose-300';
        } else if (charLen > 7500) {
          badge.className = 'font-mono font-semibold px-2 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-300';
        } else {
          badge.className = 'font-mono font-semibold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300';
        }
      }

      populateQuickLoggerSections();
      renderEntriesTable();
      renderCategoriesTab();
      renderAnalyticsTab();
    }

    function populateQuickLoggerSections() {
      const input = document.getElementById('ql-section');
      const sectionNames = getAccountOptionsList();

      if (!input.value && sectionNames.length > 0) {
        input.value = sectionNames[0];
      }
    }

    const DEFAULT_CATEGORIES = [
      'Food & Dining',
      'Utilities & Bills',
      'Travel & Commute',
      'Medical & Health',
      'Shopping & Personal Care',
      'Household & Rent',
      'Investments & Savings',
      'Wallet Credits & Balances',
      'Credit Card Bill Payments'
    ];

    function getAccountOptionsList() {
      return currentParsedData && currentParsedData.sections.length > 0
        ? currentParsedData.sections.map(s => s.name)
        : ['Primary Credit Card', 'UPI / Digital Wallet', 'Cash', 'Savings Bank Account'];
    }

    function getCategoryOptionsList() {
      const set = new Set(DEFAULT_CATEGORIES);
      if (currentParsedData) {
        currentParsedData.categoriesList.forEach(c => {
          if (!c.isUncategorized) set.add(c.name);
        });
      }
      appState.customRules.forEach(r => {
        if (r.category) set.add(r.category);
      });
      return Array.from(set);
    }

    function renderComboMenuItems(wrapper, filterText = '') {
      const menu = wrapper.querySelector('.combo-menu');
      const input = wrapper.querySelector('input');
      const type = wrapper.getAttribute('data-combo-type');
      const isTableRow = wrapper.hasAttribute('data-row-desc');
      const options = type === 'account' ? getAccountOptionsList() : getCategoryOptionsList();
      const query = filterText.toLowerCase().trim();

      const filtered = query
        ? options.filter(opt => opt.toLowerCase().includes(query))
        : options;

      menu.innerHTML = '';

      if (isTableRow) {
        const clearBtn = document.createElement('button');
        clearBtn.type = 'button';
        clearBtn.className = 'w-full text-left px-3 py-1.5 text-amber-600 dark:text-amber-400 hover:bg-slate-100 dark:hover:bg-slate-700/70 font-medium border-b border-slate-100 dark:border-slate-700';
        clearBtn.textContent = '(Leave Blank / Uncategorized)';
        clearBtn.onmousedown = (e) => {
          e.preventDefault();
          input.value = '';
          closeAllComboMenus();
          overrideItemCategory(wrapper.getAttribute('data-row-desc'), '');
        };
        menu.appendChild(clearBtn);
      }

      if (filtered.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'px-3 py-1.5 text-slate-400 italic';
        empty.textContent = query ? `Use custom "${input.value}"` : 'No options available';
        menu.appendChild(empty);
      } else {
        filtered.forEach(opt => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'w-full text-left px-3 py-1.5 text-slate-700 dark:text-slate-200 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 hover:text-indigo-700 dark:hover:text-indigo-300 transition truncate';
          btn.textContent = opt;
          btn.onmousedown = (e) => {
            e.preventDefault();
            input.value = opt;
            if (input.id === 'ql-category') {
              handleQuickCatManualEdit();
            }
            closeAllComboMenus();
            if (isTableRow) {
              overrideItemCategory(wrapper.getAttribute('data-row-desc'), opt);
            }
          };
          menu.appendChild(btn);
        });
      }
    }

    function openComboMenu(inputEl) {
      closeAllComboMenus();
      const wrapper = inputEl.closest('.combo-wrapper');
      if (!wrapper) return;
      renderComboMenuItems(wrapper, '');
      wrapper.querySelector('.combo-menu').classList.remove('hidden');
    }

    function filterComboMenu(inputEl) {
      const wrapper = inputEl.closest('.combo-wrapper');
      if (!wrapper) return;
      renderComboMenuItems(wrapper, inputEl.value);
      wrapper.querySelector('.combo-menu').classList.remove('hidden');
    }

    function toggleComboMenu(btnEl) {
      const wrapper = btnEl.closest('.combo-wrapper');
      if (!wrapper) return;
      const menu = wrapper.querySelector('.combo-menu');
      const isHidden = menu.classList.contains('hidden');
      closeAllComboMenus();
      if (isHidden) {
        const input = wrapper.querySelector('input');
        input.focus();
        renderComboMenuItems(wrapper, '');
        menu.classList.remove('hidden');
      }
    }

    function closeAllComboMenus() {
      document.querySelectorAll('.combo-menu').forEach(m => m.classList.add('hidden'));
    }

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.combo-wrapper')) {
        closeAllComboMenus();
      }
    });

    function handleQuickDescInput() {
      if (quickCatManuallyTouched) return;
      const desc = document.getElementById('ql-desc').value;
      const detected = categorizeTransaction(desc);
      const catInput = document.getElementById('ql-category');
      const badge = document.getElementById('ql-cat-badge');

      catInput.value = detected;
      if (detected) {
        badge.textContent = 'Auto-detected';
        badge.className = 'text-[10px] font-semibold text-emerald-600 dark:text-emerald-400';
      } else {
        badge.textContent = 'Blank (Unknown)';
        badge.className = 'text-[10px] font-medium text-slate-400';
      }
    }

    function handleQuickCatManualEdit() {
      quickCatManuallyTouched = true;
      const badge = document.getElementById('ql-cat-badge');
      badge.textContent = 'Custom';
      badge.className = 'text-[10px] font-semibold text-indigo-600 dark:text-indigo-400';
    }

    let activeAccountFilter = 'ALL';
    let entriesViewMode = 'entries'; // 'entries' | 'bin'

    function ensureRecycleBin() {
      if (!Array.isArray(appState.recycleBin)) appState.recycleBin = [];
    }

    function setEntriesViewMode(mode) {
      entriesViewMode = mode === 'bin' ? 'bin' : 'entries';
      renderEntriesTable();
    }

    function setAccountFilter(accountName) {
      activeAccountFilter = accountName || 'ALL';
      renderEntriesTable();
    }

    function renderAccountFilterPills() {
      const container = document.getElementById('account-filter-pills');
      if (!container) return;
      ensureRecycleBin();

      const accounts = entriesViewMode === 'bin'
        ? Array.from(new Set(appState.recycleBin.map(b => b.section).filter(Boolean)))
        : (currentParsedData ? currentParsedData.sections.map(s => s.name) : []);

      if (activeAccountFilter !== 'ALL' && !accounts.includes(activeAccountFilter)) {
        activeAccountFilter = 'ALL';
      }

      const pills = ['ALL', ...accounts];
      container.innerHTML = '';
      pills.forEach(name => {
        const isActive = activeAccountFilter === name;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = name === 'ALL' ? 'All Accounts' : name;
        btn.className = isActive
          ? 'px-2.5 py-1 rounded-full text-[11px] font-semibold bg-indigo-600 text-white shadow-sm transition'
          : 'px-2.5 py-1 rounded-full text-[11px] font-medium border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition';
        btn.onclick = () => setAccountFilter(name);
        container.appendChild(btn);
      });
    }

    function updateEntriesViewToggleUI() {
      ensureRecycleBin();
      const entriesBtn = document.getElementById('entries-view-btn');
      const binBtn = document.getElementById('bin-view-btn');
      const badge = document.getElementById('bin-count-badge');
      const emptyBtn = document.getElementById('empty-bin-btn');
      if (!entriesBtn || !binBtn) return;

      const count = appState.recycleBin.length;
      if (badge) {
        badge.textContent = count;
        badge.classList.toggle('hidden', count === 0);
      }
      if (entriesViewMode === 'bin') {
        entriesBtn.className = 'px-3 py-1 rounded-lg text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition';
        binBtn.className = 'px-3 py-1 rounded-lg bg-white dark:bg-slate-900 text-rose-600 dark:text-rose-400 shadow-sm transition inline-flex items-center gap-1.5';
        if (emptyBtn) emptyBtn.classList.toggle('hidden', count === 0);
      } else {
        entriesBtn.className = 'px-3 py-1 rounded-lg bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm transition';
        binBtn.className = 'px-3 py-1 rounded-lg text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition inline-flex items-center gap-1.5';
        if (emptyBtn) emptyBtn.classList.add('hidden');
      }
    }

    function renderEntriesTable() {
      ensureRecycleBin();
      updateEntriesViewToggleUI();
      renderAccountFilterPills();

      const tbody = document.getElementById('entries-table-body');
      const mobileList = document.getElementById('entries-mobile-list');
      const searchVal = (document.getElementById('entries-search').value || '').toLowerCase();
      tbody.innerHTML = '';
      if (mobileList) mobileList.innerHTML = '';

      if (entriesViewMode === 'bin') {
        const filteredBin = appState.recycleBin
          .map((item, idx) => ({ item, idx }))
          .filter(({ item }) => {
            if (activeAccountFilter !== 'ALL' && item.section !== activeAccountFilter) return false;
            if (!searchVal) return true;
            return (
              (item.description || '').toLowerCase().includes(searchVal) ||
              (item.section || '').toLowerCase().includes(searchVal) ||
              (item.monthKey || '').toLowerCase().includes(searchVal)
            );
          });

        if (filteredBin.length === 0) {
          tbody.innerHTML = `<tr><td colspan="6" class="py-8 text-center text-xs text-slate-500 dark:text-slate-400">Recycle Bin is empty. Deleted entries will appear here so you can restore them anytime.</td></tr>`;
          if (mobileList) mobileList.innerHTML = `<div class="py-8 px-4 text-center text-xs text-slate-500 dark:text-slate-400">Recycle Bin is empty.</div>`;
          return;
        }

        filteredBin.forEach(({ item, idx }) => {
          const tr = document.createElement('tr');
          tr.className = 'hover:bg-rose-50/40 dark:hover:bg-rose-950/20 transition';
          tr.innerHTML = `
            <td class="py-2.5 px-4 font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">${escapeHtml(item.section || '-')}</td>
            <td class="py-2.5 px-4 text-slate-500 dark:text-slate-400 whitespace-nowrap">${escapeHtml(item.date || '-')}</td>
            <td class="py-2.5 px-4 text-slate-900 dark:text-slate-100">
              <div class="font-medium">${escapeHtml(item.description || item.rawLine)}</div>
              <div class="text-[10px] text-slate-400">Month: ${escapeHtml(item.monthKey || '-')} • Deleted ${formatTimestampShort(item.deletedAt)}</div>
            </td>
            <td class="py-2.5 px-4 text-[11px] text-slate-400 font-mono truncate max-w-[180px]">${escapeHtml(item.rawLine || '')}</td>
            <td class="py-2.5 px-4 text-right font-mono font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap">${formatINR(item.amount || 0)}</td>
            <td class="py-2.5 px-4 text-center whitespace-nowrap space-x-1">
              <button type="button" onclick="restoreFromBin(${idx})" class="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold transition">Restore</button>
              <button type="button" onclick="permanentlyDeleteFromBin(${idx})" class="px-2.5 py-1 rounded-lg bg-rose-100 dark:bg-rose-950 hover:bg-rose-200 dark:hover:bg-rose-900 text-rose-700 dark:text-rose-300 text-[11px] font-semibold transition">Delete</button>
            </td>
          `;
          tbody.appendChild(tr);

          if (mobileList) {
            const card = document.createElement('div');
            card.className = 'p-3.5 space-y-1.5';
            card.innerHTML = `
              <div class="flex items-start justify-between gap-2">
                <div class="font-semibold text-xs text-slate-900 dark:text-white leading-snug">${escapeHtml(item.description || item.rawLine)}</div>
                <div class="font-mono font-semibold text-xs text-slate-500 shrink-0">${formatINR(item.amount || 0)}</div>
              </div>
              <div class="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                <span class="truncate">${escapeHtml(item.section || '-')} • ${escapeHtml(item.monthKey || '-')}</span>
                <div class="flex items-center gap-1.5 shrink-0">
                  <button type="button" onclick="restoreFromBin(${idx})" class="px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-semibold">Restore</button>
                  <button type="button" onclick="permanentlyDeleteFromBin(${idx})" class="px-2 py-0.5 rounded bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 text-[10px] font-semibold">Delete</button>
                </div>
              </div>
            `;
            mobileList.appendChild(card);
          }
        });
        return;
      }

      if (!currentParsedData) return;

      const sectionOptions = currentParsedData.sections.map(s => s.name);
      let rowCount = 0;

      for (const sec of currentParsedData.sections) {
        if (activeAccountFilter !== 'ALL' && sec.name !== activeAccountFilter) continue;
        for (const item of sec.items) {
          if (
            searchVal &&
            !item.description.toLowerCase().includes(searchVal) &&
            !item.section.toLowerCase().includes(searchVal) &&
            !(item.category || '').toLowerCase().includes(searchVal)
          ) {
            continue;
          }
          rowCount++;
          const tr = document.createElement('tr');
          tr.className = 'hover:bg-slate-50 dark:hover:bg-slate-800/40 transition';

          if (editingLineIndex === item.lineIndex) {
            // Inline Edit Mode Row
            const secSelectHtml = sectionOptions
              .map(s => `<option value="${escapeHtml(s)}" ${s === item.section ? 'selected' : ''}>${escapeHtml(s)}</option>`)
              .join('');

            const currentStatus = item.isRefunded ? 'refunded' : item.isCredit ? 'credit' : item.isReturned ? 'returned' : 'normal';
            tr.innerHTML = `
              <td class="py-2 px-3">
                <select id="edit-row-section" class="w-full rounded-lg border border-indigo-400 bg-white dark:bg-slate-800 px-2 py-1 text-xs">
                  ${secSelectHtml}
                </select>
              </td>
              <td class="py-2 px-3">
                <input type="text" id="edit-row-date" value="${escapeAttr(item.date)}" placeholder="Date" class="w-20 rounded-lg border border-indigo-400 bg-white dark:bg-slate-800 px-2 py-1 text-xs" />
              </td>
              <td class="py-2 px-3 space-y-1.5">
                <input type="text" id="edit-row-desc" value="${escapeAttr(item.description)}" class="w-full rounded-lg border border-indigo-400 bg-white dark:bg-slate-800 px-2 py-1 text-xs" />
                <select id="edit-row-status" class="w-full sm:w-auto rounded-lg border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 px-2 py-0.5 text-[11px] focus:outline-none focus:ring-2 focus:ring-indigo-500">
                  <option value="normal" ${currentStatus === 'normal' ? 'selected' : ''}>Status: Normal</option>
                  <option value="refunded" ${currentStatus === 'refunded' ? 'selected' : ''}>Status: Refunded (Money Back)</option>
                  <option value="returned" ${currentStatus === 'returned' ? 'selected' : ''}>Status: Returned (Pending Refund)</option>
                  <option value="credit" ${currentStatus === 'credit' ? 'selected' : ''}>Status: Credit / Top-Up</option>
                </select>
              </td>
              <td class="py-2 px-3">
                <div class="relative combo-wrapper" data-combo-type="category">
                  <input type="text" id="edit-row-cat" autocomplete="off" onfocus="openComboMenu(this)" oninput="filterComboMenu(this)" value="${escapeAttr(item.category)}" placeholder="Blank if unknown" class="w-full rounded-lg border border-indigo-400 bg-white dark:bg-slate-800 pl-2 pr-6 py-1 text-xs" />
                  <button type="button" tabindex="-1" onclick="toggleComboMenu(this)" class="absolute inset-y-0 right-0 flex items-center px-1.5 text-slate-400 hover:text-indigo-600">
                    <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"/></svg>
                  </button>
                  <div class="combo-menu hidden absolute z-40 left-0 right-0 mt-1 max-h-44 overflow-y-auto rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-lg py-1 text-xs"></div>
                </div>
              </td>
              <td class="py-2 px-3 text-right">
                <input type="text" id="edit-row-amount" value="${escapeAttr(item.exprPart)}" class="w-24 text-right font-mono rounded-lg border border-indigo-400 bg-white dark:bg-slate-800 px-2 py-1 text-xs" />
              </td>
              <td class="py-2 px-3 text-center whitespace-nowrap space-x-1">
                <button onclick="saveInlineRowEdit(${item.lineIndex}, '${escapeAttr(item.section)}')" class="px-2 py-1 rounded bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-700">Save</button>
                <button onclick="cancelInlineRowEdit()" class="px-2 py-1 rounded bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-semibold">Cancel</button>
              </td>
            `;
          } else {
            // Standard Display Row with Direct Category Input/Select
            tr.innerHTML = `
              <td class="py-2.5 px-4 font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">${escapeHtml(item.section)}</td>
              <td class="py-2.5 px-4 text-slate-500 dark:text-slate-400 whitespace-nowrap">${escapeHtml(item.date || '-')}</td>
              <td class="py-2.5 px-4 text-slate-900 dark:text-slate-100">
                <div class="font-medium">${escapeHtml(item.description)}</div>
                ${item.isRefunded ? '<span class="inline-block mt-0.5 text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 font-semibold">Refunded · Excluded</span>' : ''}
                ${!item.isRefunded && item.isCredit ? '<span class="inline-block mt-0.5 text-[10px] px-1.5 py-0.5 rounded bg-cyan-100 text-cyan-800 dark:bg-cyan-950 dark:text-cyan-300 font-semibold">Credit · Top-Up</span>' : ''}
                ${!item.isRefunded && !item.isCredit && item.isReturned ? '<span class="inline-block mt-0.5 text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 font-semibold">Returned · Pending Refund</span>' : ''}
              </td>
              <td class="py-2.5 px-4">
                <div class="relative combo-wrapper w-48" data-combo-type="category" data-row-desc="${escapeAttr(item.description)}">
                  <input type="text" autocomplete="off" onfocus="openComboMenu(this)" oninput="filterComboMenu(this)" value="${escapeAttr(item.category)}" placeholder="Blank (Uncategorized)" onchange="overrideItemCategory('${escapeAttr(item.description)}', this.value)" class="w-full rounded-lg border ${item.category ? 'border-slate-200 dark:border-slate-700' : 'border-amber-300 dark:border-amber-700/70 bg-amber-50/40 dark:bg-amber-950/20'} bg-white dark:bg-slate-800 pl-2.5 pr-7 py-1 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                  <button type="button" tabindex="-1" onclick="toggleComboMenu(this)" aria-label="Choose Category" class="absolute inset-y-0 right-0 flex items-center px-2 text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400">
                    <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"/></svg>
                  </button>
                  <div class="combo-menu hidden absolute z-40 left-0 right-0 mt-1 max-h-48 overflow-y-auto rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-lg py-1 text-xs"></div>
                </div>
              </td>
              <td class="py-2.5 px-4 text-right font-mono font-semibold ${item.isRefunded ? 'line-through text-slate-400' : item.isCredit ? 'text-cyan-700 dark:text-cyan-400' : 'text-slate-900 dark:text-white'} whitespace-nowrap">
                ${item.isCredit ? '+' + formatINR(item.grossAmount) : formatINR(item.netAmount)}
              </td>
              <td class="py-2.5 px-4 text-center whitespace-nowrap">
                <button onclick="startInlineRowEdit(${item.lineIndex})" title="Edit Entry" class="p-1.5 text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 rounded-lg transition">
                  <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
                </button>
                <button onclick="deleteRawLine(${item.lineIndex})" title="Remove Entry" class="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg transition">
                  <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
                </button>
              </td>
            `;
          }
          tbody.appendChild(tr);

          if (mobileList) {
            const card = document.createElement('div');
            card.className = 'p-3.5 space-y-1.5 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition';
            const badgeHtml = item.isRefunded
              ? '<span class="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 text-[10px] font-semibold">Refunded</span>'
              : item.isCredit
              ? '<span class="px-1.5 py-0.5 rounded bg-cyan-100 text-cyan-800 dark:bg-cyan-950 dark:text-cyan-300 text-[10px] font-semibold">Credit</span>'
              : item.isReturned
              ? '<span class="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 text-[10px] font-semibold">Returned</span>'
              : (item.category ? `<span class="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px]">${escapeHtml(item.category)}</span>` : '');
            const amtClass = item.isRefunded
              ? 'line-through text-slate-400'
              : item.isCredit
              ? 'text-cyan-700 dark:text-cyan-400'
              : 'text-slate-900 dark:text-white';
            const amtText = item.isCredit ? `+${formatINR(item.grossAmount)}` : formatINR(item.netAmount);
            card.innerHTML = `
              <div class="flex items-start justify-between gap-2">
                <div class="font-semibold text-[13px] text-slate-900 dark:text-white leading-snug">${escapeHtml(item.description)}</div>
                <div class="font-mono font-bold text-[13px] ${amtClass} shrink-0">${amtText}</div>
              </div>
              <div class="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                <div class="flex items-center gap-1.5 min-w-0 flex-wrap">
                  <span class="truncate max-w-[140px]">${escapeHtml(item.section)}</span>
                  ${item.date ? `<span>• ${escapeHtml(item.date)}</span>` : ''}
                  ${badgeHtml}
                </div>
                <div class="flex items-center gap-1 shrink-0">
                  <button type="button" onclick="openMobileEditModal(${item.lineIndex})" class="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 text-[11px] font-semibold">Edit</button>
                  <button type="button" onclick="deleteRawLine(${item.lineIndex})" class="px-2 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 text-[11px] font-semibold">Del</button>
                </div>
              </div>
            `;
            mobileList.appendChild(card);
          }
        }
      }

      if (rowCount === 0) {
        tbody.innerHTML = `<tr><td colspan="6" class="py-8 text-center text-xs text-slate-500 dark:text-slate-400">No entries found. Add a daily expense above or paste notes in Tab 1.</td></tr>`;
        if (mobileList) mobileList.innerHTML = `<div class="py-8 px-4 text-center text-xs text-slate-500 dark:text-slate-400">No entries yet. Tap <strong>+ Add Expense</strong> above to start!</div>`;
      }
    }

    function toggleMobileQuickAdd() {
      const card = document.getElementById('quickadd-card');
      const btn = document.getElementById('mobile-quickadd-toggle');
      if (!card) return;
      const willShow = card.classList.contains('hidden');
      card.classList.toggle('hidden', !willShow);
      if (btn) btn.innerHTML = willShow ? '<span>− Hide Add Form</span>' : '<span>+ Add Expense</span>';
      if (willShow) card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    let mobileEditingState = null;

    function openMobileEditModal(lineIndex) {
      if (!currentParsedData) return;
      let target = null;
      for (const sec of currentParsedData.sections) {
        const found = sec.items.find(it => it.lineIndex === lineIndex);
        if (found) { target = found; break; }
      }
      if (!target) return;
      mobileEditingState = { lineIndex, oldSection: target.section };

      const secSel = document.getElementById('mob-edit-section');
      secSel.innerHTML = currentParsedData.sections.map(s =>
        `<option value="${escapeAttr(s.name)}" ${s.name === target.section ? 'selected' : ''}>${escapeHtml(s.name)}</option>`
      ).join('');
      document.getElementById('mob-edit-amount').value = target.exprPart || '';
      document.getElementById('mob-edit-date').value = target.date || '';
      document.getElementById('mob-edit-desc').value = target.description || '';
      document.getElementById('mob-edit-cat').value = target.category || '';
      document.getElementById('mob-edit-status').value = target.isRefunded ? 'refunded' : target.isCredit ? 'credit' : target.isReturned ? 'returned' : 'normal';
      document.getElementById('mobile-edit-modal').classList.remove('hidden');
    }

    function closeMobileEditModal() {
      document.getElementById('mobile-edit-modal').classList.add('hidden');
      mobileEditingState = null;
    }

    function saveMobileEdit() {
      if (!mobileEditingState) return;
      const { lineIndex, oldSection } = mobileEditingState;
      const newSection = document.getElementById('mob-edit-section').value.trim();
      const newDate = document.getElementById('mob-edit-date').value.trim();
      const newDesc = document.getElementById('mob-edit-desc').value.trim();
      const newCat = document.getElementById('mob-edit-cat').value.trim();
      const newAmt = document.getElementById('mob-edit-amount').value.trim();
      const status = document.getElementById('mob-edit-status').value;

      if (!newDesc || !newAmt) {
        showToast('Description and amount are required.');
        return;
      }

      let statusTag = '';
      if (status === 'refunded') statusTag = ' [Refunded]';
      else if (status === 'returned') statusTag = ' [Returned]';
      else if (status === 'credit') statusTag = ' [Credit]';

      const updatedLine = newDate
        ? `- ${newAmt} | ${newDate} | ${newDesc}${statusTag}`
        : `- ${newAmt} | ${newDesc}${statusTag}`;

      const rawTextarea = document.getElementById('raw-notes-input');
      const lines = rawTextarea.value.split(/\r?\n/);
      if (newSection === oldSection) {
        lines[lineIndex] = updatedLine;
      } else {
        lines.splice(lineIndex, 1);
        insertBulletIntoLines(lines, newSection, updatedLine);
      }

      appState.categoryOverrides[newDesc.toLowerCase().trim()] = newCat;
      rawTextarea.value = lines.join('\n');
      closeMobileEditModal();
      renderAll();
      scheduleAutoSync();
      showToast('Entry updated');
    }

    function startInlineRowEdit(lineIndex) {
      editingLineIndex = lineIndex;
      renderEntriesTable();
    }

    function cancelInlineRowEdit() {
      editingLineIndex = null;
      renderEntriesTable();
    }

    function saveInlineRowEdit(lineIndex, oldSection) {
      const newSection = document.getElementById('edit-row-section').value.trim();
      const newDate = document.getElementById('edit-row-date').value.trim();
      const newDesc = document.getElementById('edit-row-desc').value.trim();
      const newCat = document.getElementById('edit-row-cat').value.trim();
      const newAmt = document.getElementById('edit-row-amount').value.trim();

      if (!newDesc || !newAmt) {
        showToast('Description and amount are required.');
        return;
      }

      const rawTextarea = document.getElementById('raw-notes-input');
      const lines = rawTextarea.value.split(/\r?\n/);
      const selectedStatus = document.getElementById('edit-row-status')?.value || 'normal';
      let statusTag = '';
      if (selectedStatus === 'refunded') statusTag = ' [Refunded]';
      else if (selectedStatus === 'returned') statusTag = ' [Returned]';
      else if (selectedStatus === 'credit') statusTag = ' [Credit]';

      const updatedLine = newDate
        ? `- ${newAmt} | ${newDate} | ${newDesc}${statusTag}`
        : `- ${newAmt} | ${newDesc}${statusTag}`;

      if (newSection === oldSection) {
        lines[lineIndex] = updatedLine;
      } else {
        // Remove from old line and append to new section
        lines.splice(lineIndex, 1);
        insertBulletIntoLines(lines, newSection, updatedLine);
      }

      appState.categoryOverrides[newDesc.toLowerCase().trim()] = newCat;
      editingLineIndex = null;
      rawTextarea.value = lines.join('\n');
      renderAll();
      scheduleAutoSync();
      showToast('Entry updated');
    }

    function renderCategoriesTab() {
      const container = document.getElementById('category-breakdown-cards');
      container.innerHTML = '';

      if (!currentParsedData || currentParsedData.categoriesList.length === 0) {
        container.innerHTML = `<div class="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">No categorized items found yet.</div>`;
      } else {
        for (const cat of currentParsedData.categoriesList) {
          const pct = currentParsedData.grandTotal > 0 ? ((cat.total / currentParsedData.grandTotal) * 100).toFixed(1) : 0;
          const card = document.createElement('div');
          card.className = `p-3.5 rounded-xl border ${cat.isUncategorized ? 'border-amber-300 dark:border-amber-800 bg-amber-50/40 dark:bg-amber-950/20' : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30'}`;
          card.innerHTML = `
            <div class="flex items-center justify-between mb-1.5">
              <div class="flex items-center gap-2">
                <span class="font-semibold text-xs sm:text-sm text-slate-900 dark:text-white">${escapeHtml(cat.name)}</span>
                <span class="text-[11px] px-2 py-0.5 rounded-full bg-slate-200/80 dark:bg-slate-700 text-slate-600 dark:text-slate-300">${cat.items.length} items</span>
              </div>
              <div class="text-right font-mono font-bold text-xs sm:text-sm ${cat.isUncategorized ? 'text-amber-600 dark:text-amber-400' : 'text-indigo-600 dark:text-indigo-400'}">
                ${formatINR(cat.total)} <span class="text-[11px] font-normal text-slate-500">(${pct}%)</span>
              </div>
            </div>
            <div class="w-full h-2 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
              <div class="h-full ${cat.isUncategorized ? 'bg-amber-500' : 'bg-indigo-600 dark:bg-indigo-500'} rounded-full" style="width: ${Math.min(100, pct)}%"></div>
            </div>
          `;
          container.appendChild(card);
        }
      }

      const rulesList = document.getElementById('custom-rules-list');
      rulesList.innerHTML = '';
      if (appState.customRules.length === 0) {
        rulesList.innerHTML = `<div class="text-xs text-slate-400">No custom rules saved yet. Built-in keywords still work automatically.</div>`;
      } else {
        appState.customRules.forEach((rule, idx) => {
          const div = document.createElement('div');
          div.className = 'flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs';
          div.innerHTML = `
            <div>
              <span class="font-mono font-semibold text-indigo-600 dark:text-indigo-400">"${escapeHtml(rule.keyword)}"</span>
              <span class="text-slate-400 mx-1">-></span>
              <span class="text-slate-700 dark:text-slate-200">${escapeHtml(rule.category)}</span>
            </div>
            <button onclick="deleteCustomRule(${idx})" class="text-slate-400 hover:text-rose-500 font-bold px-1.5">x</button>
          `;
          rulesList.appendChild(div);
        });
      }
    }

    function renderAnalyticsTab() {
      const accContainer = document.getElementById('account-bars-container');
      const catContainer = document.getElementById('category-bars-container');
      accContainer.innerHTML = '';
      catContainer.innerHTML = '';

      if (!currentParsedData) return;

      const activeSections = currentParsedData.sections.filter(s => s.total > 0).sort((a, b) => b.total - a.total);
      if (activeSections.length === 0) {
        accContainer.innerHTML = `<div class="text-xs text-slate-400 py-4">No active section spending to visualize.</div>`;
      } else {
        activeSections.forEach(sec => {
          const pct = currentParsedData.grandTotal > 0 ? ((sec.total / currentParsedData.grandTotal) * 100).toFixed(1) : 0;
          const row = document.createElement('div');
          row.innerHTML = `
            <div class="flex justify-between text-xs mb-1">
              <span class="font-medium text-slate-700 dark:text-slate-200">${escapeHtml(sec.name)}</span>
              <span class="font-mono font-semibold text-slate-900 dark:text-white">${formatINR(sec.total)} (${pct}%)</span>
            </div>
            <div class="w-full h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
              <div class="h-full bg-emerald-500 rounded-full transition-all duration-300" style="width: ${pct}%"></div>
            </div>
          `;
          accContainer.appendChild(row);
        });
      }

      if (currentParsedData.categoriesList.length === 0) {
        catContainer.innerHTML = `<div class="text-xs text-slate-400 py-4">No category data to visualize.</div>`;
      } else {
        currentParsedData.categoriesList.forEach(cat => {
          const pct = currentParsedData.grandTotal > 0 ? ((cat.total / currentParsedData.grandTotal) * 100).toFixed(1) : 0;
          const row = document.createElement('div');
          row.innerHTML = `
            <div class="flex justify-between text-xs mb-1">
              <span class="font-medium text-slate-700 dark:text-slate-200">${escapeHtml(cat.name)}</span>
              <span class="font-mono font-semibold text-slate-900 dark:text-white">${formatINR(cat.total)} (${pct}%)</span>
            </div>
            <div class="w-full h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
              <div class="h-full ${cat.isUncategorized ? 'bg-amber-500' : 'bg-indigo-500'} rounded-full transition-all duration-300" style="width: ${pct}%"></div>
            </div>
          `;
          catContainer.appendChild(row);
        });
      }
    }

    // =========================================================================
    // 7. USER INTERACTIONS & HELPERS
    // =========================================================================
    let isRulesPanelOpen = false;

    function toggleCategoryRulesPanel() {
      isRulesPanelOpen = !isRulesPanelOpen;
      const catView = document.getElementById('view-categories');
      const btn = document.getElementById('toggle-rules-panel-btn');
      if (catView) {
        catView.classList.toggle('hidden', !isRulesPanelOpen);
        if (isRulesPanelOpen) catView.classList.add('mt-5');
      }
      if (btn) {
        btn.textContent = isRulesPanelOpen
          ? 'Hide Auto-Category Rules & Detailed Breakdown'
          : '⚙ Show Auto-Category Rules & Detailed Breakdown';
      }
    }

    function switchTab(tabName) {
      const views = ['quicklog', 'analytics', 'splitwise', 'parser'];
      views.forEach(v => {
        const viewEl = document.getElementById(`view-${v}`);
        const btnEl = document.getElementById(`tab-btn-${v}`);
        if (viewEl) {
          if (v === tabName) {
            viewEl.classList.remove('hidden');
          } else {
            viewEl.classList.add('hidden');
          }
        }
        if (btnEl) {
          if (v === tabName) {
            btnEl.classList.add('tab-active');
            btnEl.classList.remove('text-slate-500', 'dark:text-slate-400', 'hover:text-slate-800', 'dark:hover:text-slate-200');
          } else {
            btnEl.classList.remove('tab-active');
            btnEl.classList.add('text-slate-500', 'dark:text-slate-400', 'hover:text-slate-800', 'dark:hover:text-slate-200');
          }
        }
        const mobBtn = document.getElementById(`mob-tab-${v}`);
        if (mobBtn) {
          if (v === tabName) {
            mobBtn.className = 'flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 transition';
          } else {
            mobBtn.className = 'flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 transition';
          }
        }
      });
      const catView = document.getElementById('view-categories');
      if (catView) {
        if (tabName === 'analytics' && isRulesPanelOpen) {
          catView.classList.remove('hidden');
        } else {
          catView.classList.add('hidden');
        }
      }
    }

    function setOutputMode(mode) {
      appState.outputMode = mode;
      const btnNormal = document.getElementById('btn-mode-normal');
      const btnCal = document.getElementById('btn-mode-calendar');
      const calToolbar = document.getElementById('calendar-toolbar');

      if (mode === 'calendar') {
        btnCal.className = 'px-2.5 py-1 text-[11px] font-semibold rounded-md bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm transition';
        btnNormal.className = 'px-2.5 py-1 text-[11px] font-semibold rounded-md text-slate-600 dark:text-slate-400 transition';
        calToolbar.classList.remove('hidden');
      } else {
        btnNormal.className = 'px-2.5 py-1 text-[11px] font-semibold rounded-md bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm transition';
        btnCal.className = 'px-2.5 py-1 text-[11px] font-semibold rounded-md text-slate-600 dark:text-slate-400 transition';
        calToolbar.classList.add('hidden');
      }
      renderAll();
    }

    function copyProcessedOutput() {
      const text = document.getElementById('processed-output-box').textContent;
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand('copy');
        const label = document.getElementById('copy-btn-label');
        label.textContent = 'Copied!';
        showToast('Copied report to clipboard!');
        setTimeout(() => {
          label.textContent = 'Copy Output';
        }, 2000);
      } catch (err) {
        showToast('Failed to copy text.');
      }
      document.body.removeChild(textarea);
    }

    function exportBackupJSON() {
      const dataStr = JSON.stringify(appState, null, 2);
      const blob = new Blob([dataStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ExpenseTracker_Backup_${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast('Backup JSON downloaded');
    }

    function importBackupJSON(event) {
      const file = event.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = function (e) {
        try {
          const imported = JSON.parse(e.target.result);
          if (imported && imported.months) {
            appState = { ...appState, ...imported };
            saveStateToLocalStorage();
            applyTheme(appState.theme || 'light');
            refreshMonthSelector();
            document.getElementById('raw-notes-input').value = appState.months[appState.activeMonth] || '';
            setOutputMode(appState.outputMode || 'normal');
            showToast('Backup restored successfully!');
          } else {
            showToast('Invalid backup file format.');
          }
        } catch (err) {
          showToast('Error reading JSON backup.');
        }
        event.target.value = '';
      };
      reader.readAsText(file);
    }

    function insertBulletIntoLines(lines, sectionName, newBullet) {
      let sectionLineIdx = -1;
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].trim() === `${sectionName} ⤵`) {
          sectionLineIdx = i;
          break;
        }
      }

      if (sectionLineIdx === -1) {
        const totalIdx = lines.findIndex(l => l.trim().toLowerCase() === 'total ⤵');
        const insertBlock = [`${sectionName} ⤵`, newBullet, ''];
        if (totalIdx !== -1) {
          lines.splice(totalIdx, 0, ...insertBlock);
        } else {
          lines.push('', ...insertBlock);
        }
      } else {
        let insertIdx = sectionLineIdx + 1;
        if (lines[insertIdx] && lines[insertIdx].trim() === '-') {
          lines[insertIdx] = newBullet;
        } else {
          while (
            insertIdx < lines.length &&
            lines[insertIdx].trim() !== '' &&
            !lines[insertIdx].trim().endsWith('⤵')
          ) {
            insertIdx++;
          }
          lines.splice(insertIdx, 0, newBullet);
        }
      }
    }

    function handleQuickAdd(e) {
      e.preventDefault();
      const sectionName = document.getElementById('ql-section').value.trim();
      const amountExpr = document.getElementById('ql-amount').value.trim();
      const rawDate = document.getElementById('ql-date').value.trim();
      let dateStr = '';
      if (rawDate) {
        const match = rawDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (match) {
          const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
          const day = parseInt(match[3], 10);
          const monthIdx = parseInt(match[2], 10) - 1;
          dateStr = (monthIdx >= 0 && monthIdx < 12) ? `${day} ${months[monthIdx]}` : rawDate;
        } else {
          dateStr = rawDate;
        }
      }
      const descStr = document.getElementById('ql-desc').value.trim();
      const catStr = document.getElementById('ql-category').value.trim();
      const status = document.getElementById('ql-status').value;

      if (!sectionName || !amountExpr || !descStr) return;

      let statusTag = '';
      if (status === 'refunded') statusTag = ' [Refunded]';
      if (status === 'returned') statusTag = ' [Returned]';
      if (status === 'credit') statusTag = ' [Credit]';

      const newBullet = dateStr
        ? `- ${amountExpr} | ${dateStr} | ${descStr}${statusTag}`
        : `- ${amountExpr} | ${descStr}${statusTag}`;

      // Store category choice (or blank if user left it blank)
      appState.categoryOverrides[descStr.toLowerCase().trim()] = catStr;

      const rawTextarea = document.getElementById('raw-notes-input');
      const lines = rawTextarea.value.split(/\r?\n/);
      insertBulletIntoLines(lines, sectionName, newBullet);

      rawTextarea.value = lines.join('\n');
      document.getElementById('ql-amount').value = '';
      document.getElementById('ql-desc').value = '';
      document.getElementById('ql-category').value = '';
      document.getElementById('ql-cat-badge').textContent = 'Auto / Blank';
      document.getElementById('ql-cat-badge').className = 'text-[10px] font-medium text-slate-400';
      quickCatManuallyTouched = false;

      renderAll();
      showToast(`Added entry to ${sectionName}`);
    }

    function deleteRawLine(lineIndex) {
      ensureRecycleBin();
      const rawTextarea = document.getElementById('raw-notes-input');
      const lines = rawTextarea.value.split(/\r?\n/);
      if (lineIndex >= 0 && lineIndex < lines.length) {
        const rawLine = lines[lineIndex];
        let matchedItem = null;
        if (currentParsedData) {
          for (const sec of currentParsedData.sections) {
            const found = sec.items.find(it => it.lineIndex === lineIndex);
            if (found) {
              matchedItem = found;
              break;
            }
          }
        }
        appState.recycleBin.unshift({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          monthKey: appState.activeMonth,
          section: matchedItem ? matchedItem.section : 'General',
          rawLine,
          description: matchedItem ? matchedItem.description : rawLine.replace(/^-\s*/, ''),
          date: matchedItem ? matchedItem.date : '',
          amount: matchedItem ? matchedItem.netAmount : 0,
          deletedAt: new Date().toISOString()
        });
        lines.splice(lineIndex, 1);
        rawTextarea.value = lines.join('\n');
        renderAll();
        scheduleAutoSync();
        showToast('Moved to Recycle Bin');
      }
    }

    function restoreFromBin(index) {
      ensureRecycleBin();
      const entry = appState.recycleBin[index];
      if (!entry) return;

      const targetMonth = entry.monthKey && Object.prototype.hasOwnProperty.call(appState.months, entry.monthKey)
        ? entry.monthKey
        : appState.activeMonth;

      const rawTextarea = document.getElementById('raw-notes-input');
      const sourceText = targetMonth === appState.activeMonth
        ? rawTextarea.value
        : (appState.months[targetMonth] || '');
      const lines = sourceText.split(/\r?\n/);
      insertBulletIntoLines(lines, entry.section || 'General', entry.rawLine);
      const updatedText = lines.join('\n');

      appState.months[targetMonth] = updatedText;
      if (appState.monthUpdatedAt) appState.monthUpdatedAt[targetMonth] = new Date().toISOString();
      if (targetMonth === appState.activeMonth) {
        rawTextarea.value = updatedText;
      }

      appState.recycleBin.splice(index, 1);
      renderAll();
      scheduleAutoSync();
      showToast(`Restored to ${entry.section || 'notes'} (${targetMonth})`);
    }

    function permanentlyDeleteFromBin(index) {
      ensureRecycleBin();
      if (index < 0 || index >= appState.recycleBin.length) return;
      appState.recycleBin.splice(index, 1);
      saveStateToLocalStorage();
      renderEntriesTable();
      scheduleAutoSync();
      showToast('Permanently deleted');
    }

    function emptyRecycleBin() {
      ensureRecycleBin();
      if (appState.recycleBin.length === 0) return;
      appState.recycleBin = [];
      saveStateToLocalStorage();
      renderEntriesTable();
      scheduleAutoSync();
      showToast('Recycle Bin emptied');
    }

    function overrideItemCategory(description, newCategory) {
      const key = description.toLowerCase().trim();
      appState.categoryOverrides[key] = newCategory.trim();
      renderAll();
      scheduleAutoSync();
      showToast(newCategory.trim() ? `Assigned category "${newCategory.trim()}"` : 'Cleared category to blank');
    }

    function addCustomKeywordRule(e) {
      e.preventDefault();
      const kw = document.getElementById('rule-keyword').value.trim().toLowerCase();
      const cat = document.getElementById('rule-category').value.trim();
      if (!kw || !cat) return;

      appState.customRules.unshift({ keyword: kw, category: cat });
      document.getElementById('rule-keyword').value = '';
      document.getElementById('rule-category').value = '';
      renderAll();
      scheduleAutoSync();
      showToast(`Saved rule: "${kw}" -> ${cat}`);
    }

    function deleteCustomRule(index) {
      appState.customRules.splice(index, 1);
      renderAll();
      scheduleAutoSync();
      showToast('Removed custom rule');
    }

    let lastRawNotesSnapshot = null; // { monthKey, text }

    function saveUndoSnapshot() {
      const rawTextarea = document.getElementById('raw-notes-input');
      lastRawNotesSnapshot = {
        monthKey: appState.activeMonth,
        text: rawTextarea.value
      };
      const undoBtn = document.getElementById('undo-raw-notes-btn');
      if (undoBtn) undoBtn.classList.remove('hidden');
    }

    function undoLastRawNotesAction() {
      if (!lastRawNotesSnapshot) return;
      const { monthKey, text } = lastRawNotesSnapshot;
      appState.months[monthKey] = text;
      if (appState.monthUpdatedAt) appState.monthUpdatedAt[monthKey] = new Date().toISOString();
      if (appState.activeMonth === monthKey) {
        document.getElementById('raw-notes-input').value = text;
      }
      lastRawNotesSnapshot = null;
      const undoBtn = document.getElementById('undo-raw-notes-btn');
      if (undoBtn) undoBtn.classList.add('hidden');
      renderAll();
      scheduleAutoSync();
      showToast(`Restored notes for "${monthKey}"`);
    }

    function loadSampleData() {
      const rawTextarea = document.getElementById('raw-notes-input');
      if (rawTextarea.value.trim() && rawTextarea.value !== SAMPLE_GENERIC_MONTH) {
        if (!confirm('Replace current notes for this month with Sample Data? (You can still click Undo afterwards.)')) {
          return;
        }
      }
      saveUndoSnapshot();
      rawTextarea.value = SAMPLE_GENERIC_MONTH;
      renderAll();
      scheduleAutoSync();
      showToast('Loaded sample month — click "↩ Undo" to restore');
    }

    function clearRawNotes() {
      const rawTextarea = document.getElementById('raw-notes-input');
      if (rawTextarea.value.trim()) {
        if (!confirm('Clear all entries for this month and start fresh? (You can still click Undo afterwards.)')) {
          return;
        }
      }
      saveUndoSnapshot();
      const monthTitle = appState.activeMonth || 'Month Year';
      rawTextarea.value = `Payments | ${monthTitle}\n\nPrimary Credit Card ⤵\n- \n\nUPI / Digital Wallet ⤵\n- \n\nCash ⤵\n- \n\nSavings Bank Account ⤵\n- \n\nTotal ⤵\n-`;
      document.getElementById('ql-section').value = 'Primary Credit Card';
      renderAll();
      scheduleAutoSync();
      showToast('Cleared entries — click "↩ Undo" to restore');
    }

    // =========================================================================
    // 8. MULTI-MONTH ARCHIVE, ACCOUNT MANAGER & STANDALONE SHARING
    // =========================================================================
    function refreshMonthSelector() {
      const selector = document.getElementById('month-selector');
      selector.innerHTML = '';
      Object.keys(appState.months).forEach(monthName => {
        const opt = document.createElement('option');
        opt.value = monthName;
        opt.textContent = monthName;
        if (monthName === appState.activeMonth) opt.selected = true;
        selector.appendChild(opt);
      });
    }

    document.getElementById('month-selector').addEventListener('change', function (e) {
      appState.activeMonth = e.target.value;
      document.getElementById('raw-notes-input').value = appState.months[appState.activeMonth] || '';
      document.getElementById('ql-section').value = '';
      renderAll();
    });

    function openNewMonthModal() {
      modalAction = 'newMonth';
      document.getElementById('modal-title').textContent = 'Create New Month Sheet';
      document.getElementById('modal-desc').textContent = 'Enter Month and Year (e.g. January 2027). Your existing months stay saved.';
      document.getElementById('modal-input').value = '';
      document.getElementById('modal-input').placeholder = 'e.g. January 2027';
      document.getElementById('modal-copy-accounts-wrapper').classList.remove('hidden');
      document.getElementById('modal-backdrop').classList.remove('hidden');
      document.getElementById('modal-input').focus();
    }

    function openRenameMonthModal() {
      modalAction = 'renameMonth';
      document.getElementById('modal-title').textContent = 'Rename Current Month';
      document.getElementById('modal-desc').textContent = 'Update the title of the active month sheet.';
      document.getElementById('modal-input').value = appState.activeMonth;
      document.getElementById('modal-copy-accounts-wrapper').classList.add('hidden');
      document.getElementById('modal-backdrop').classList.remove('hidden');
      document.getElementById('modal-input').focus();
    }

    function openNewAccountModal() {
      modalAction = 'newAccount';
      document.getElementById('modal-title').textContent = 'Add New Account / Wallet Section';
      document.getElementById('modal-desc').textContent = 'Enter any custom card, UPI wallet, bank, or cash section name.';
      document.getElementById('modal-input').value = '';
      document.getElementById('modal-input').placeholder = 'e.g. HDFC Credit Card or PhonePe UPI';
      document.getElementById('modal-copy-accounts-wrapper').classList.add('hidden');
      document.getElementById('modal-backdrop').classList.remove('hidden');
      document.getElementById('modal-input').focus();
    }

    function closeModal() {
      document.getElementById('modal-backdrop').classList.add('hidden');
      modalAction = null;
    }

    document.getElementById('modal-confirm-btn').addEventListener('click', () => {
      const val = document.getElementById('modal-input').value.trim();
      if (!val) return;

      if (modalAction === 'newMonth') {
        if (!appState.months[val]) {
          const copyAcc = document.getElementById('modal-copy-accounts').checked;
          const accNames = copyAcc && currentParsedData && currentParsedData.sections.length > 0
            ? currentParsedData.sections.map(s => s.name)
            : ['Primary Credit Card', 'UPI / Digital Wallet', 'Cash', 'Savings Bank Account'];
          const body = accNames.map(a => `${a} ⤵\n- `).join('\n\n');
          appState.months[val] = `Payments | ${val}\n\n${body}\n\nTotal ⤵\n-`;
        }
        appState.activeMonth = val;
        refreshMonthSelector();
        document.getElementById('raw-notes-input').value = appState.months[val];
        document.getElementById('ql-section').value = '';
        renderAll();
        showToast(`Created & switched to ${val}`);
      } else if (modalAction === 'renameMonth') {
        const oldName = appState.activeMonth;
        if (val !== oldName) {
          let content = appState.months[oldName] || '';
          content = content.replace(new RegExp(`Payments\\s*\\|\\s*${escapeRegExp(oldName)}`, 'i'), `Payments | ${val}`);
          delete appState.months[oldName];
          appState.months[val] = content;
          appState.activeMonth = val;
          refreshMonthSelector();
          document.getElementById('raw-notes-input').value = content;
          renderAll();
          showToast(`Renamed month to ${val}`);
        }
      } else if (modalAction === 'newAccount') {
        const rawTextarea = document.getElementById('raw-notes-input');
        const lines = rawTextarea.value.split(/\r?\n/);
        const totalIdx = lines.findIndex(l => l.trim().toLowerCase() === 'total ⤵');
        const block = [`${val} ⤵`, '- ', ''];
        if (totalIdx !== -1) {
          lines.splice(totalIdx, 0, ...block);
        } else {
          lines.push('', ...block);
        }
        rawTextarea.value = lines.join('\n');
        document.getElementById('ql-section').value = val;
        renderAll();
        showToast(`Added account "${val}"`);
      }
      closeModal();
    });

    function openManageAccountsModal() {
      renderManageAccountsList();
      document.getElementById('accounts-modal-backdrop').classList.remove('hidden');
    }

    function closeAccountsModal() {
      document.getElementById('accounts-modal-backdrop').classList.add('hidden');
    }

    function renderManageAccountsList() {
      const container = document.getElementById('manage-accounts-list');
      container.innerHTML = '';
      if (!currentParsedData || currentParsedData.sections.length === 0) {
        container.innerHTML = `<div class="text-xs text-slate-400 py-3">No account sections found in current notes.</div>`;
        return;
      }
      currentParsedData.sections.forEach((sec, idx) => {
        const row = document.createElement('div');
        row.className = 'flex items-center gap-2 p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50';
        row.innerHTML = `
          <input type="text" value="${escapeAttr(sec.name)}" onchange="renameAccountSection('${escapeAttr(sec.name)}', this.value)" class="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500" />
          <span class="text-[11px] font-mono text-slate-500 whitespace-nowrap">${formatINR(sec.total)}</span>
          <button onclick="deleteAccountSection('${escapeAttr(sec.name)}')" title="Delete Account Section" class="p-1 text-slate-400 hover:text-rose-600 rounded transition">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
          </button>
        `;
        container.appendChild(row);
      });
    }

    function renameAccountSection(oldName, newName) {
      const trimmedNew = newName.trim();
      if (!trimmedNew || trimmedNew === oldName) return;
      const rawTextarea = document.getElementById('raw-notes-input');
      const lines = rawTextarea.value.split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].trim() === `${oldName} ⤵`) {
          lines[i] = `${trimmedNew} ⤵`;
          break;
        }
      }
      rawTextarea.value = lines.join('\n');
      if (document.getElementById('ql-section').value === oldName) {
        document.getElementById('ql-section').value = trimmedNew;
      }
      renderAll();
      renderManageAccountsList();
      showToast(`Renamed account to "${trimmedNew}"`);
    }

    function deleteAccountSection(sectionName) {
      const rawTextarea = document.getElementById('raw-notes-input');
      const lines = rawTextarea.value.split(/\r?\n/);
      const startIdx = lines.findIndex(l => l.trim() === `${sectionName} ⤵`);
      if (startIdx === -1) return;

      let endIdx = startIdx + 1;
      while (endIdx < lines.length && !lines[endIdx].trim().endsWith('⤵')) {
        endIdx++;
      }
      lines.splice(startIdx, endIdx - startIdx);
      rawTextarea.value = lines.join('\n');
      if (document.getElementById('ql-section').value === sectionName) {
        document.getElementById('ql-section').value = '';
      }
      renderAll();
      renderManageAccountsList();
      showToast(`Removed account "${sectionName}"`);
    }

    function addAccountFromManager() {
      const input = document.getElementById('new-account-inline-input');
      const val = input.value.trim();
      if (!val) return;
      const rawTextarea = document.getElementById('raw-notes-input');
      const lines = rawTextarea.value.split(/\r?\n/);
      const totalIdx = lines.findIndex(l => l.trim().toLowerCase() === 'total ⤵');
      const block = [`${val} ⤵`, '- ', ''];
      if (totalIdx !== -1) {
        lines.splice(totalIdx, 0, ...block);
      } else {
        lines.push('', ...block);
      }
      rawTextarea.value = lines.join('\n');
      input.value = '';
      renderAll();
      renderManageAccountsList();
      showToast(`Added account "${val}"`);
    }

    function downloadStandaloneHTML() {
      const htmlContent = '<!DOCTYPE html>\n' + document.documentElement.outerHTML;
      const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'FinanceNotes_App.html';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast('Downloaded standalone FinanceNotes_App.html! Share it with anyone.');
    }

    function escapeRegExp(str) {
      return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }

    // =========================================================================
    // 9. THEME, PERSISTENCE & TOAST NOTIFICATIONS
    // =========================================================================
    function toggleTheme() {
      const nextTheme = appState.theme === 'dark' ? 'light' : 'dark';
      applyTheme(nextTheme);
      saveStateToLocalStorage();
    }

    function applyTheme(theme) {
      appState.theme = theme;
      const htmlEl = document.documentElement;
      if (theme === 'dark') {
        htmlEl.classList.add('dark');
      } else {
        htmlEl.classList.remove('dark');
      }
    }

    function saveStateToLocalStorage() {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(appState));
      } catch (e) {
        console.warn('LocalStorage unavailable:', e);
      }
    }

    function loadStateFromLocalStorage() {
      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed && parsed.months) {
            appState = { ...appState, ...parsed };
          }
        }
      } catch (e) {
        console.warn('Could not load saved state:', e);
      }
    }

    function showToast(message) {
      const container = document.getElementById('toast-container');
      const toast = document.createElement('div');
      toast.className = 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium px-4 py-2.5 rounded-xl shadow-lg border border-slate-700 dark:border-slate-300 transition-opacity duration-300';
      toast.textContent = message;
      container.appendChild(toast);
      setTimeout(() => {
        toast.style.opacity = '0';
        setTimeout(() => toast.remove(), 300);
      }, 2600);
    }

    function escapeHtml(str) {
      if (!str) return '';
      return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    }

    function escapeAttr(str) {
      if (!str) return '';
      return String(str).replace(/'/g, "\\'").replace(/"/g, '&quot;');
    }

    // =========================================================================
