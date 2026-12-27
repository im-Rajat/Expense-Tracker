    // 10.5 SPLITWISE / GROUP EXPENSE SPLITTER (PORTED INTEGER-PAISA ENGINE)
    // =========================================================================
    let swActiveSubtab = 'expenses';

    function swUid(prefix = 'sw') {
      return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    }

    function swEnsureState() {
      if (!appState.splitwise || typeof appState.splitwise !== 'object') {
        appState.splitwise = { activeGroupId: null, groups: [] };
      }
      if (!Array.isArray(appState.splitwise.groups)) appState.splitwise.groups = [];
    }

    function swGetActiveGroup() {
      swEnsureState();
      if (!appState.splitwise.groups.length) return null;
      let g = appState.splitwise.groups.find(x => x.id === appState.splitwise.activeGroupId);
      if (!g) {
        g = appState.splitwise.groups[0];
        appState.splitwise.activeGroupId = g.id;
      }
      if (!Array.isArray(g.members)) g.members = [];
      if (!Array.isArray(g.expenses)) g.expenses = [];
      if (!Array.isArray(g.settlements)) g.settlements = [];
      return g;
    }

    function swFormatPaisa(paisa) {
      return formatINR((paisa || 0) / 100);
    }

    function swToPaisa(rupeesInput) {
      const val = parseFloat(rupeesInput);
      if (isNaN(val) || !isFinite(val)) return 0;
      return Math.round(val * 100);
    }

    function swTouchAndSave(group) {
      if (group) group.updatedAt = new Date().toISOString();
      saveStateToLocalStorage();
      swRenderAll();
      scheduleAutoSync();
    }

    // --- Split Engine (exact port of splitEngine.ts, all amounts in integer paisa) ---
    function swCalcEqualSplit(totalPaisa, participantIds) {
      const n = participantIds.length;
      if (n === 0) throw new Error('Select at least one participant.');
      const base = Math.floor(totalPaisa / n);
      const remainder = totalPaisa - base * n;
      return participantIds.map((memberId, idx) => ({
        memberId,
        amount: idx < remainder ? base + 1 : base
      }));
    }

    function swCalcExactSplit(totalPaisa, shares) {
      if (!shares.length) throw new Error('Enter at least one share.');
      const sum = shares.reduce((acc, s) => acc + s.amount, 0);
      if (sum !== totalPaisa) {
        throw new Error(`Exact amounts sum to ${swFormatPaisa(sum)}, expected ${swFormatPaisa(totalPaisa)}.`);
      }
      return shares.map(s => ({ memberId: s.memberId, amount: s.amount }));
    }

    function swCalcPercentageSplit(totalPaisa, shares) {
      if (!shares.length) throw new Error('Enter at least one percentage.');
      const totalPct = shares.reduce((acc, s) => acc + s.percentage, 0);
      if (Math.abs(totalPct - 100) > 0.001) {
        throw new Error(`Percentages sum to ${totalPct.toFixed(2)}%, must equal 100%.`);
      }
      const floored = shares.map(s => {
        const raw = (totalPaisa * s.percentage) / 100;
        const amount = Math.floor(raw);
        return { memberId: s.memberId, amount, remainder: raw - amount };
      });
      let leftover = totalPaisa - floored.reduce((acc, f) => acc + f.amount, 0);
      const sorted = [...floored].sort((a, b) => b.remainder - a.remainder);
      for (const entry of sorted) {
        if (leftover <= 0) break;
        entry.amount += 1;
        leftover -= 1;
      }
      return floored.map(f => ({ memberId: f.memberId, amount: f.amount }));
    }

    // --- Balances & Debt Simplifier (exact port of balanceService.ts & debtSimplifier.ts) ---
    function swComputePairwiseBalances(group) {
      const members = group.members || [];
      const memberMap = new Map(members.map(m => [m.id, m.displayName]));
      const net = {};
      for (const m of members) {
        net[m.id] = {};
        for (const n of members) net[m.id][n.id] = 0;
      }
      for (const exp of (group.expenses || [])) {
        if (exp.deletedAt) continue;
        for (const sh of (exp.shares || [])) {
          if (sh.memberId !== exp.payerId && net[sh.memberId] && net[sh.memberId][exp.payerId] !== undefined) {
            net[sh.memberId][exp.payerId] += sh.amount;
          }
        }
      }
      for (const st of (group.settlements || [])) {
        if (st.deletedAt) continue;
        if (net[st.payerId] && net[st.payerId][st.payeeId] !== undefined) {
          net[st.payerId][st.payeeId] -= st.amount;
        }
      }
      const balances = [];
      const seen = new Set();
      for (const a of members) {
        for (const b of members) {
          if (a.id === b.id) continue;
          const key = [a.id, b.id].sort().join('__');
          if (seen.has(key)) continue;
          seen.add(key);
          const diff = net[a.id][b.id] - net[b.id][a.id];
          if (diff > 0) {
            balances.push({ fromId: a.id, fromName: memberMap.get(a.id), toId: b.id, toName: memberMap.get(b.id), amount: diff });
          } else if (diff < 0) {
            balances.push({ fromId: b.id, fromName: memberMap.get(b.id), toId: a.id, toName: memberMap.get(a.id), amount: -diff });
          }
        }
      }
      return balances;
    }

    function swComputeNetBalances(group) {
      const members = group.members || [];
      const pairwise = swComputePairwiseBalances(group);
      const netMap = {};
      for (const m of members) netMap[m.id] = 0;
      for (const b of pairwise) {
        netMap[b.fromId] -= b.amount;
        netMap[b.toId] += b.amount;
      }
      return members.map(m => ({ id: m.id, displayName: m.displayName, netBalance: netMap[m.id] }));
    }

    function swSimplifyDebts(memberBalances) {
      const creditors = [];
      const debtors = [];
      for (const m of memberBalances) {
        if (m.netBalance > 0) creditors.push({ id: m.id, name: m.displayName, amount: m.netBalance });
        else if (m.netBalance < 0) debtors.push({ id: m.id, name: m.displayName, amount: -m.netBalance });
      }
      creditors.sort((a, b) => b.amount - a.amount);
      debtors.sort((a, b) => b.amount - a.amount);
      const txns = [];
      let i = 0, j = 0;
      while (i < debtors.length && j < creditors.length) {
        const amt = Math.min(debtors[i].amount, creditors[j].amount);
        if (amt > 0) {
          txns.push({ fromId: debtors[i].id, fromName: debtors[i].name, toId: creditors[j].id, toName: creditors[j].name, amount: amt });
        }
        debtors[i].amount -= amt;
        creditors[j].amount -= amt;
        if (debtors[i].amount === 0) i++;
        if (creditors[j].amount === 0) j++;
      }
      return txns;
    }

    // --- Group Actions ---
    function swCreateGroupPrompt() {
      const name = (prompt('New group name (e.g. Goa Trip, Flatmates):') || '').trim();
      if (!name) return;
      swEnsureState();
      const group = {
        id: swUid('grp'),
        name,
        members: [],
        expenses: [],
        settlements: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      appState.splitwise.groups.push(group);
      appState.splitwise.activeGroupId = group.id;
      swTouchAndSave(group);
      showToast(`Created group "${name}"`);
    }

    function swRenameGroupPrompt() {
      const g = swGetActiveGroup();
      if (!g) return;
      const name = (prompt('Rename group:', g.name) || '').trim();
      if (!name || name === g.name) return;
      g.name = name;
      swTouchAndSave(g);
      showToast(`Renamed group to "${name}"`);
    }

    function swDeleteActiveGroup() {
      const g = swGetActiveGroup();
      if (!g) return;
      if (!confirm(`Delete group "${g.name}" and all its expenses & settlements?`)) return;
      appState.splitwise.groups = appState.splitwise.groups.filter(x => x.id !== g.id);
      appState.splitwise.activeGroupId = appState.splitwise.groups[0]?.id || null;
      swTouchAndSave(null);
      showToast(`Deleted group "${g.name}"`);
    }

    function swSelectGroup(groupId) {
      swEnsureState();
      appState.splitwise.activeGroupId = groupId;
      saveStateToLocalStorage();
      swRenderAll();
    }

    function swSwitchSubtab(name) {
      swActiveSubtab = name;
      ['expenses', 'balances', 'members', 'summary'].forEach(t => {
        const btn = document.getElementById(`sw-subtab-${t}`);
        const panel = document.getElementById(`sw-panel-${t}`);
        if (panel) panel.classList.toggle('hidden', t !== name);
        if (btn) {
          btn.className = t === name
            ? 'px-3 py-1.5 rounded-xl text-xs font-semibold bg-indigo-600 text-white transition'
            : 'px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition';
        }
      });
    }

    // --- Member Actions ---
    function swHandleAddMember(e) {
      e.preventDefault();
      const g = swGetActiveGroup();
      if (!g) return;
      const input = document.getElementById('sw-member-name');
      const name = input.value.trim();
      if (!name) return;
      if (g.members.some(m => m.displayName.toLowerCase() === name.toLowerCase())) {
        showToast(`"${name}" is already in this group.`);
        return;
      }
      g.members.push({ id: swUid('mem'), displayName: name });
      input.value = '';
      swTouchAndSave(g);
      showToast(`Added member "${name}"`);
    }

    function swRenameMember(memberId) {
      const g = swGetActiveGroup();
      if (!g) return;
      const m = g.members.find(x => x.id === memberId);
      if (!m) return;
      const newName = (prompt('Rename member:', m.displayName) || '').trim();
      if (!newName || newName === m.displayName) return;
      if (g.members.some(x => x.id !== memberId && x.displayName.toLowerCase() === newName.toLowerCase())) {
        showToast(`"${newName}" already exists in this group.`);
        return;
      }
      m.displayName = newName;
      swTouchAndSave(g);
      showToast(`Renamed to "${newName}"`);
    }

    function swRemoveMember(memberId) {
      const g = swGetActiveGroup();
      if (!g) return;
      const net = swComputeNetBalances(g).find(x => x.id === memberId);
      if (net && net.netBalance !== 0) {
        showToast(`Cannot remove: balance must be ₹0.00 (currently ${swFormatPaisa(net.netBalance)}).`);
        return;
      }
      g.members = g.members.filter(x => x.id !== memberId);
      swTouchAndSave(g);
      showToast('Member removed');
    }

    // --- Expense Form & Actions ---
    function swToggleOtherNote() {
      const cat = document.getElementById('sw-exp-category').value;
      document.getElementById('sw-other-note-wrap').classList.toggle('hidden', cat !== 'OTHER');
    }

    function swRenderSplitInputs() {
      const g = swGetActiveGroup();
      const container = document.getElementById('sw-split-inputs');
      const valLabel = document.getElementById('sw-split-validation');
      if (!container) return;
      if (!g || g.members.length === 0) {
        container.innerHTML = `<div class="text-xs text-slate-400 col-span-full">Add at least 1 member in the Members tab first.</div>`;
        if (valLabel) valLabel.textContent = '';
        return;
      }
      const method = document.getElementById('sw-exp-method').value;
      container.innerHTML = '';
      g.members.forEach(m => {
        const div = document.createElement('div');
        div.className = 'flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs';
        if (method === 'EQUAL') {
          div.innerHTML = `
            <label class="inline-flex items-center gap-2 cursor-pointer font-medium text-slate-700 dark:text-slate-200">
              <input type="checkbox" class="sw-eq-chk rounded text-indigo-600 focus:ring-indigo-500" data-member-id="${escapeAttr(m.id)}" checked onchange="swUpdateSplitValidation()" />
              <span>${escapeHtml(m.displayName)}</span>
            </label>
            <span class="font-mono text-slate-400 sw-eq-preview" data-member-id="${escapeAttr(m.id)}">₹0.00</span>
          `;
        } else if (method === 'EXACT') {
          div.innerHTML = `
            <span class="font-medium text-slate-700 dark:text-slate-200 truncate">${escapeHtml(m.displayName)}</span>
            <input type="number" step="0.01" min="0" value="0" data-member-id="${escapeAttr(m.id)}" oninput="swUpdateSplitValidation()" class="sw-ex-inp w-24 text-right font-mono rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 py-1 text-xs" />
          `;
        } else {
          const defaultPct = (100 / g.members.length).toFixed(2);
          div.innerHTML = `
            <span class="font-medium text-slate-700 dark:text-slate-200 truncate">${escapeHtml(m.displayName)}</span>
            <div class="inline-flex items-center gap-1">
              <input type="number" step="0.01" min="0" max="100" value="${defaultPct}" data-member-id="${escapeAttr(m.id)}" oninput="swUpdateSplitValidation()" class="sw-pct-inp w-20 text-right font-mono rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 py-1 text-xs" />
              <span class="text-slate-400">%</span>
            </div>
          `;
        }
        container.appendChild(div);
      });
      swUpdateSplitValidation();
    }

    function swUpdateSplitValidation() {
      const valLabel = document.getElementById('sw-split-validation');
      if (!valLabel) return;
      const totalPaisa = swToPaisa(document.getElementById('sw-exp-amount').value);
      const method = document.getElementById('sw-exp-method').value;
      if (method === 'EQUAL') {
        const checked = Array.from(document.querySelectorAll('.sw-eq-chk:checked')).map(el => el.dataset.memberId);
        const shares = (totalPaisa > 0 && checked.length > 0) ? swCalcEqualSplit(totalPaisa, checked) : [];
        const shareMap = new Map(shares.map(s => [s.memberId, s.amount]));
        document.querySelectorAll('.sw-eq-preview').forEach(span => {
          const amt = shareMap.get(span.dataset.memberId) || 0;
          span.textContent = swFormatPaisa(amt);
        });
        valLabel.textContent = `${checked.length} participant(s)`;
      } else if (method === 'EXACT') {
        const sumPaisa = Array.from(document.querySelectorAll('.sw-ex-inp')).reduce((acc, el) => acc + swToPaisa(el.value), 0);
        valLabel.textContent = `Sum: ${swFormatPaisa(sumPaisa)} / ${swFormatPaisa(totalPaisa)}`;
        valLabel.className = sumPaisa === totalPaisa ? 'text-[11px] font-mono text-emerald-600 dark:text-emerald-400' : 'text-[11px] font-mono text-rose-500';
      } else {
        const sumPct = Array.from(document.querySelectorAll('.sw-pct-inp')).reduce((acc, el) => acc + (parseFloat(el.value) || 0), 0);
        valLabel.textContent = `Sum: ${sumPct.toFixed(2)}% / 100%`;
        valLabel.className = Math.abs(sumPct - 100) <= 0.001 ? 'text-[11px] font-mono text-emerald-600 dark:text-emerald-400' : 'text-[11px] font-mono text-rose-500';
      }
    }

    let swEditingExpenseId = null;

    function swResetExpenseForm() {
      swEditingExpenseId = null;
      document.getElementById('sw-exp-desc').value = '';
      document.getElementById('sw-exp-amount').value = '';
      document.getElementById('sw-exp-other-note').value = '';
      document.getElementById('sw-exp-error').textContent = '';
      const titleEl = document.getElementById('sw-exp-form-title');
      if (titleEl) titleEl.textContent = 'Add Shared Expense';
      const btnEl = document.getElementById('sw-exp-submit-btn');
      if (btnEl) btnEl.textContent = '+ Add Expense';
      const cancelEl = document.getElementById('sw-exp-cancel-btn');
      if (cancelEl) cancelEl.classList.add('hidden');
      swToggleOtherNote();
    }

    function swCancelEditExpense() {
      swResetExpenseForm();
      swRenderSplitInputs();
    }

    function swStartEditExpense(expenseId) {
      const g = swGetActiveGroup();
      if (!g) return;
      const exp = g.expenses.find(x => x.id === expenseId && !x.deletedAt);
      if (!exp) return;

      swEditingExpenseId = expenseId;
      document.getElementById('sw-exp-desc').value = exp.description || '';
      document.getElementById('sw-exp-amount').value = (exp.totalAmount / 100).toFixed(2);
      document.getElementById('sw-exp-payer').value = exp.payerId;
      document.getElementById('sw-exp-category').value = exp.category || 'FOOD';
      document.getElementById('sw-exp-other-note').value = exp.categoryNote || '';
      document.getElementById('sw-exp-method').value = exp.splitMethod || 'EQUAL';
      swToggleOtherNote();
      swRenderSplitInputs();

      // Restore exact participant selection / amounts / percentages
      const shareMap = new Map((exp.shares || []).map(s => [s.memberId, s.amount]));
      if (exp.splitMethod === 'EQUAL') {
        document.querySelectorAll('.sw-eq-chk').forEach(chk => {
          chk.checked = shareMap.has(chk.dataset.memberId);
        });
      } else if (exp.splitMethod === 'EXACT') {
        document.querySelectorAll('.sw-ex-inp').forEach(inp => {
          const amt = shareMap.get(inp.dataset.memberId) || 0;
          inp.value = (amt / 100).toFixed(2);
        });
      } else if (exp.splitMethod === 'PERCENTAGE') {
        document.querySelectorAll('.sw-pct-inp').forEach(inp => {
          const amt = shareMap.get(inp.dataset.memberId) || 0;
          const pct = exp.totalAmount > 0 ? ((amt / exp.totalAmount) * 100) : 0;
          inp.value = pct.toFixed(2);
        });
      }
      swUpdateSplitValidation();

      const titleEl = document.getElementById('sw-exp-form-title');
      if (titleEl) titleEl.textContent = 'Edit Shared Expense';
      const btnEl = document.getElementById('sw-exp-submit-btn');
      if (btnEl) btnEl.textContent = 'Save Changes';
      const cancelEl = document.getElementById('sw-exp-cancel-btn');
      if (cancelEl) cancelEl.classList.remove('hidden');

      document.getElementById('sw-exp-form-title')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    function swHandleAddExpense(e) {
      e.preventDefault();
      const errEl = document.getElementById('sw-exp-error');
      errEl.textContent = '';
      const g = swGetActiveGroup();
      if (!g || g.members.length === 0) {
        errEl.textContent = 'Add group members first.';
        return;
      }
      const description = document.getElementById('sw-exp-desc').value.trim() || 'Shared Expense';
      const totalPaisa = swToPaisa(document.getElementById('sw-exp-amount').value);
      const payerId = document.getElementById('sw-exp-payer').value;
      const category = document.getElementById('sw-exp-category').value;
      const categoryNote = document.getElementById('sw-exp-other-note').value.trim();
      const splitMethod = document.getElementById('sw-exp-method').value;

      if (totalPaisa <= 0) {
        errEl.textContent = 'Amount must be greater than ₹0.';
        return;
      }
      if (category === 'OTHER' && !categoryNote) {
        errEl.textContent = 'Please add a short note for "Other" category.';
        return;
      }

      try {
        let shares = [];
        if (splitMethod === 'EQUAL') {
          const ids = Array.from(document.querySelectorAll('.sw-eq-chk:checked')).map(el => el.dataset.memberId);
          shares = swCalcEqualSplit(totalPaisa, ids);
        } else if (splitMethod === 'EXACT') {
          const inputs = Array.from(document.querySelectorAll('.sw-ex-inp')).map(el => ({
            memberId: el.dataset.memberId,
            amount: swToPaisa(el.value)
          })).filter(s => s.amount > 0);
          shares = swCalcExactSplit(totalPaisa, inputs);
        } else {
          const inputs = Array.from(document.querySelectorAll('.sw-pct-inp')).map(el => ({
            memberId: el.dataset.memberId,
            percentage: parseFloat(el.value) || 0
          })).filter(s => s.percentage > 0);
          shares = swCalcPercentageSplit(totalPaisa, inputs);
        }

        if (swEditingExpenseId) {
          const existing = g.expenses.find(x => x.id === swEditingExpenseId);
          if (existing) {
            existing.description = description;
            existing.totalAmount = totalPaisa;
            existing.payerId = payerId;
            existing.category = category;
            existing.categoryNote = category === 'OTHER' ? categoryNote : '';
            existing.splitMethod = splitMethod;
            existing.shares = shares;
            existing.updatedAt = new Date().toISOString();
          }
          swResetExpenseForm();
          swTouchAndSave(g);
          showToast(`Updated "${description}" (${swFormatPaisa(totalPaisa)})`);
        } else {
          g.expenses.unshift({
            id: swUid('exp'),
            description,
            totalAmount: totalPaisa,
            payerId,
            category,
            categoryNote: category === 'OTHER' ? categoryNote : '',
            splitMethod,
            shares,
            deletedAt: null,
            createdAt: new Date().toISOString()
          });
          swResetExpenseForm();
          swTouchAndSave(g);
          showToast(`Added "${description}" (${swFormatPaisa(totalPaisa)})`);
        }
      } catch (err) {
        errEl.textContent = err.message || 'Invalid split.';
      }
    }

    function swDeleteExpense(expenseId) {
      const g = swGetActiveGroup();
      if (!g) return;
      const exp = g.expenses.find(x => x.id === expenseId);
      if (!exp) return;
      exp.deletedAt = new Date().toISOString();
      swTouchAndSave(g);
      showToast('Expense removed');
    }

    let swPendingLogShare = null;

    function swLogShareToNotes(expenseId, memberId) {
      const g = swGetActiveGroup();
      if (!g) return;
      const exp = g.expenses.find(x => x.id === expenseId);
      if (!exp || !Array.isArray(exp.shares) || exp.shares.length === 0) return;

      swPendingLogShare = { groupId: g.id, expenseId: exp.id };
      const memberMap = new Map(g.members.map(m => [m.id, m.displayName]));

      const memSel = document.getElementById('sw-log-share-member');
      memSel.innerHTML = exp.shares.map(s => {
        const label = `${escapeHtml(memberMap.get(s.memberId) || '?')} — ${swFormatPaisa(s.amount)}`;
        return `<option value="${escapeAttr(s.memberId)}" ${s.memberId === memberId ? 'selected' : ''}>${label}</option>`;
      }).join('');

      const accSel = document.getElementById('sw-log-share-account');
      const accounts = getAccountOptionsList();
      accSel.innerHTML = (accounts.length ? accounts : ['UPI / Digital Wallet']).map(a =>
        `<option value="${escapeAttr(a)}">${escapeHtml(a)}</option>`
      ).join('');

      swUpdateLogSharePreview();
      document.getElementById('sw-log-share-modal').classList.remove('hidden');
    }

    function swUpdateLogSharePreview() {
      if (!swPendingLogShare) return;
      const g = (appState.splitwise?.groups || []).find(x => x.id === swPendingLogShare.groupId);
      const exp = g?.expenses.find(x => x.id === swPendingLogShare.expenseId);
      if (!g || !exp) return;
      const memberId = document.getElementById('sw-log-share-member').value;
      const share = exp.shares.find(s => s.memberId === memberId);
      const sumEl = document.getElementById('sw-log-share-summary');
      if (sumEl && share) {
        sumEl.innerHTML = `Add <strong>${swFormatPaisa(share.amount)}</strong> for <strong>${escapeHtml(exp.description)}</strong> (${escapeHtml(g.name)} share) to month <strong>${escapeHtml(appState.activeMonth)}</strong>?`;
      }
    }

    function swCloseLogShareModal() {
      document.getElementById('sw-log-share-modal').classList.add('hidden');
      swPendingLogShare = null;
    }

    function swConfirmLogShare() {
      if (!swPendingLogShare) return;
      const g = (appState.splitwise?.groups || []).find(x => x.id === swPendingLogShare.groupId);
      const exp = g?.expenses.find(x => x.id === swPendingLogShare.expenseId);
      if (!g || !exp) { swCloseLogShareModal(); return; }

      const memberId = document.getElementById('sw-log-share-member').value;
      const targetAcc = document.getElementById('sw-log-share-account').value || 'UPI / Digital Wallet';
      const share = (exp.shares || []).find(s => s.memberId === memberId);
      if (!share) { swCloseLogShareModal(); return; }

      const rupees = (share.amount / 100).toFixed(share.amount % 100 === 0 ? 0 : 2);
      const now = new Date();
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const dateStr = `${now.getDate()} ${months[now.getMonth()]}`;
      const desc = `${exp.description} (${g.name} share)`;
      const newBullet = `- ${rupees} | ${dateStr} | ${desc}`;

      const rawTextarea = document.getElementById('raw-notes-input');
      const lines = rawTextarea.value.split(/\r?\n/);
      insertBulletIntoLines(lines, targetAcc, newBullet);
      rawTextarea.value = lines.join('\n');
      swCloseLogShareModal();
      renderAll();
      scheduleAutoSync();
      showToast(`Logged ${swFormatPaisa(share.amount)} to ${appState.activeMonth} (${targetAcc})`);
    }

    // --- Settlement Actions ---
    function swHandleAddSettlement(e) {
      e.preventDefault();
      const errEl = document.getElementById('sw-settle-error');
      errEl.textContent = '';
      const g = swGetActiveGroup();
      if (!g) return;
      const payerId = document.getElementById('sw-settle-payer').value;
      const payeeId = document.getElementById('sw-settle-payee').value;
      const amount = swToPaisa(document.getElementById('sw-settle-amount').value);
      if (!payerId || !payeeId || payerId === payeeId) {
        errEl.textContent = 'Payer and payee must be different members.';
        return;
      }
      if (amount <= 0) {
        errEl.textContent = 'Amount must be greater than ₹0.';
        return;
      }
      g.settlements.unshift({
        id: swUid('stl'),
        payerId,
        payeeId,
        amount,
        deletedAt: null,
        createdAt: new Date().toISOString()
      });
      document.getElementById('sw-settle-amount').value = '';
      swTouchAndSave(g);
      showToast(`Recorded settlement of ${swFormatPaisa(amount)}`);
    }

    function swDeleteSettlement(id) {
      const g = swGetActiveGroup();
      if (!g) return;
      const st = g.settlements.find(x => x.id === id);
      if (!st) return;
      st.deletedAt = new Date().toISOString();
      swTouchAndSave(g);
      showToast('Settlement removed');
    }

    function swPrefillSettlement(fromId, toId, amountPaisa) {
      document.getElementById('sw-settle-payer').value = fromId;
      document.getElementById('sw-settle-payee').value = toId;
      document.getElementById('sw-settle-amount').value = (amountPaisa / 100).toFixed(2);
    }

    // --- Export Ledger ---
    function swBuildLedgerText(group) {
      const memberMap = new Map(group.members.map(m => [m.id, m.displayName]));
      const activeExp = group.expenses.filter(e => !e.deletedAt);
      const activeSettle = group.settlements.filter(s => !s.deletedAt);
      const netBalances = swComputeNetBalances(group);
      const simplified = swSimplifyDebts(netBalances);
      const out = [`=== ${group.name} (Splitwise Ledger) ===`, `Exported: ${new Date().toLocaleString('en-IN')}`, ''];
      out.push(`Members (${group.members.length}): ${group.members.map(m => m.displayName).join(', ')}`, '');
      out.push('--- Expenses ---');
      if (!activeExp.length) out.push('(None)');
      activeExp.forEach(exp => {
        out.push(`- ${swFormatPaisa(exp.totalAmount)} | ${exp.category} | ${exp.description} (Paid by ${memberMap.get(exp.payerId) || 'Unknown'}, ${exp.splitMethod})`);
      });
      out.push('', '--- Settlements ---');
      if (!activeSettle.length) out.push('(None)');
      activeSettle.forEach(st => {
        out.push(`- ${memberMap.get(st.payerId) || '?'} paid ${memberMap.get(st.payeeId) || '?'} ${swFormatPaisa(st.amount)}`);
      });
      out.push('', '--- Suggested Transfers (Simplified) ---');
      if (!simplified.length) out.push('All settled up! 🎉');
      simplified.forEach(t => out.push(`- ${t.fromName} owes ${t.toName}: ${swFormatPaisa(t.amount)}`));
      return out.join('\n');
    }

    function swExportLedgerText() {
      const g = swGetActiveGroup();
      if (!g) return;
      const blob = new Blob([swBuildLedgerText(g)], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${g.name.replace(/[^a-z0-9-_]+/gi, '_')}_ledger.txt`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Ledger exported!');
    }

    async function swCopyLedgerText() {
      const g = swGetActiveGroup();
      if (!g) return;
      try {
        await navigator.clipboard.writeText(swBuildLedgerText(g));
        showToast('Copied group summary!');
      } catch (e) {
        showToast('Could not copy automatically.');
      }
    }

    // --- Main Splitwise Renderer ---
    function swRenderAll() {
      swEnsureState();
      const select = document.getElementById('sw-group-select');
      const emptyState = document.getElementById('sw-empty-state');
      const workspace = document.getElementById('sw-workspace');
      if (!select || !emptyState || !workspace) return;

      select.innerHTML = '';
      appState.splitwise.groups.forEach(g => {
        const opt = document.createElement('option');
        opt.value = g.id;
        opt.textContent = g.name;
        if (g.id === appState.splitwise.activeGroupId) opt.selected = true;
        select.appendChild(opt);
      });

      const g = swGetActiveGroup();
      if (!g) {
        emptyState.classList.remove('hidden');
        workspace.classList.add('hidden');
        return;
      }
      emptyState.classList.add('hidden');
      workspace.classList.remove('hidden');

      const memberMap = new Map(g.members.map(m => [m.id, m.displayName]));
      const memberOptionsHtml = g.members.map(m => `<option value="${escapeAttr(m.id)}">${escapeHtml(m.displayName)}</option>`).join('');
      ['sw-exp-payer', 'sw-settle-payer', 'sw-settle-payee'].forEach((id, i) => {
        const el = document.getElementById(id);
        if (!el) return;
        const prev = el.value;
        el.innerHTML = memberOptionsHtml || `<option value="">Add members first</option>`;
        if (g.members.some(m => m.id === prev)) el.value = prev;
        else if (id === 'sw-settle-payee' && g.members.length > 1) el.value = g.members[1].id;
      });
      swRenderSplitInputs();

      // Expenses list
      const activeExp = g.expenses.filter(e => !e.deletedAt);
      document.getElementById('sw-expenses-count').textContent = `${activeExp.length} expense(s)`;
      const expList = document.getElementById('sw-expenses-list');
      if (!activeExp.length) {
        expList.innerHTML = `<div class="py-8 text-center text-xs text-slate-500 dark:text-slate-400">No shared expenses yet. Add one above!</div>`;
      } else {
        expList.innerHTML = activeExp.map(exp => {
          const shareSummary = (exp.shares || []).map(s => `${escapeHtml(memberMap.get(s.memberId) || '?')}: ${swFormatPaisa(s.amount)}`).join(' • ');
          const firstShareBtn = (exp.shares || []).length
            ? `<button type="button" onclick="swLogShareToNotes('${escapeAttr(exp.id)}', '${escapeAttr(exp.payerId)}')" title="Log payer share into active monthly notes" class="px-2 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[10px] font-semibold hover:bg-indigo-100 dark:hover:bg-indigo-900/60 transition">+ Log Share</button>`
            : '';
          return `
            <div class="px-5 py-3 flex flex-wrap items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition">
              <div class="min-w-0">
                <div class="font-semibold text-slate-900 dark:text-white">${escapeHtml(exp.description)} <span class="ml-1.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">${escapeHtml(exp.category === 'OTHER' && exp.categoryNote ? exp.categoryNote : exp.category)}</span></div>
                <div class="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Paid by <strong>${escapeHtml(memberMap.get(exp.payerId) || '?')}</strong> • ${exp.splitMethod} • ${shareSummary}</div>
              </div>
              <div class="flex items-center gap-2 shrink-0">
                <span class="font-mono font-bold text-slate-900 dark:text-white">${swFormatPaisa(exp.totalAmount)}</span>
                ${firstShareBtn}
                <button type="button" onclick="swStartEditExpense('${escapeAttr(exp.id)}')" title="Edit Expense" class="px-2 py-1 rounded-lg text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 text-[11px] font-semibold">Edit</button>
                <button type="button" onclick="swDeleteExpense('${escapeAttr(exp.id)}')" title="Delete Expense" class="px-2 py-1 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 text-[11px] font-semibold">Delete</button>
              </div>
            </div>
          `;
        }).join('');
      }

      // Balances
      const pairwise = swComputePairwiseBalances(g);
      const netBalances = swComputeNetBalances(g);
      const simplified = swSimplifyDebts(netBalances);

      document.getElementById('sw-simplify-badge').textContent = `${pairwise.length} → ${simplified.length} txn(s)`;
      const simpEl = document.getElementById('sw-simplified-list');
      simpEl.innerHTML = simplified.length
        ? simplified.map(t => `
            <div class="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900">
              <span><strong>${escapeHtml(t.fromName)}</strong> pays <strong>${escapeHtml(t.toName)}</strong></span>
              <div class="flex items-center gap-2">
                <span class="font-mono font-bold text-emerald-700 dark:text-emerald-300">${swFormatPaisa(t.amount)}</span>
                <button type="button" onclick="swPrefillSettlement('${escapeAttr(t.fromId)}','${escapeAttr(t.toId)}',${t.amount})" class="px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-semibold hover:bg-emerald-700">Settle</button>
              </div>
            </div>
          `).join('')
        : `<div class="text-xs text-slate-500 dark:text-slate-400">Everyone is settled up!</div>`;

      const pairEl = document.getElementById('sw-pairwise-list');
      pairEl.innerHTML = pairwise.length
        ? pairwise.map(b => `
            <div class="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
              <span><strong>${escapeHtml(b.fromName)}</strong> owes <strong>${escapeHtml(b.toName)}</strong></span>
              <span class="font-mono font-semibold text-slate-800 dark:text-slate-200">${swFormatPaisa(b.amount)}</span>
            </div>
          `).join('')
        : `<div class="text-xs text-slate-500 dark:text-slate-400">No pending pairwise debts.</div>`;

      const netEl = document.getElementById('sw-net-balances-list');
      netEl.innerHTML = netBalances.length
        ? netBalances.map(m => {
            const cls = m.netBalance > 0 ? 'text-emerald-600 dark:text-emerald-400' : m.netBalance < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-500';
            const label = m.netBalance > 0 ? 'gets back' : m.netBalance < 0 ? 'owes' : 'settled';
            return `
              <div class="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                <span class="font-medium">${escapeHtml(m.displayName)}</span>
                <span class="font-mono font-bold ${cls}">${label} ${swFormatPaisa(Math.abs(m.netBalance))}</span>
              </div>
            `;
          }).join('')
        : `<div class="text-xs text-slate-500 dark:text-slate-400">No members yet.</div>`;

      // Settlements list
      const activeSettle = g.settlements.filter(s => !s.deletedAt);
      const stlEl = document.getElementById('sw-settlements-list');
      stlEl.innerHTML = activeSettle.length
        ? activeSettle.map(st => `
            <div class="px-5 py-2.5 flex items-center justify-between gap-2">
              <span><strong>${escapeHtml(memberMap.get(st.payerId) || '?')}</strong> paid <strong>${escapeHtml(memberMap.get(st.payeeId) || '?')}</strong></span>
              <div class="flex items-center gap-2">
                <span class="font-mono font-semibold text-emerald-600 dark:text-emerald-400">${swFormatPaisa(st.amount)}</span>
                <button type="button" onclick="swDeleteSettlement('${escapeAttr(st.id)}')" class="text-[11px] font-semibold text-rose-500 hover:underline">Delete</button>
              </div>
            </div>
          `).join('')
        : `<div class="py-5 text-center text-xs text-slate-400">No settlements recorded yet.</div>`;

      // Members list
      const memEl = document.getElementById('sw-members-list');
      memEl.innerHTML = g.members.length
        ? g.members.map(m => {
            const bal = netBalances.find(x => x.id === m.id)?.netBalance || 0;
            return `
              <div class="px-5 py-3 flex items-center justify-between gap-2">
                <div>
                  <span class="font-semibold text-slate-900 dark:text-white">${escapeHtml(m.displayName)}</span>
                  <span class="ml-2 text-xs font-mono ${bal > 0 ? 'text-emerald-600' : bal < 0 ? 'text-rose-500' : 'text-slate-400'}">(${swFormatPaisa(bal)})</span>
                </div>
                <div class="flex items-center gap-2">
                  <button type="button" onclick="swRenameMember('${escapeAttr(m.id)}')" class="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs hover:bg-slate-50 dark:hover:bg-slate-800">Rename</button>
                  <button type="button" onclick="swRemoveMember('${escapeAttr(m.id)}')" class="px-2.5 py-1 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 text-xs font-medium">Remove</button>
                </div>
              </div>
            `;
          }).join('')
        : `<div class="py-6 text-center text-xs text-slate-400">No members in this group yet. Add people above!</div>`;

      // Summary tab
      const totalSpend = activeExp.reduce((acc, e) => acc + e.totalAmount, 0);
      const totalSettled = activeSettle.reduce((acc, s) => acc + s.amount, 0);
      document.getElementById('sw-summary-kpis').innerHTML = `
        <div class="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div class="text-xs font-medium text-slate-500 dark:text-slate-400">Total Group Spend</div>
          <div class="text-xl font-bold font-mono text-slate-900 dark:text-white mt-1">${swFormatPaisa(totalSpend)}</div>
        </div>
        <div class="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div class="text-xs font-medium text-slate-500 dark:text-slate-400">Total Settled</div>
          <div class="text-xl font-bold font-mono text-emerald-600 dark:text-emerald-400 mt-1">${swFormatPaisa(totalSettled)}</div>
        </div>
        <div class="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div class="text-xs font-medium text-slate-500 dark:text-slate-400">Pending Simplified Transfers</div>
          <div class="text-xl font-bold font-mono text-indigo-600 dark:text-indigo-400 mt-1">${simplified.length}</div>
        </div>
      `;

      const paidMap = {};
      const shareMap = {};
      g.members.forEach(m => { paidMap[m.id] = 0; shareMap[m.id] = 0; });
      activeExp.forEach(exp => {
        if (paidMap[exp.payerId] !== undefined) paidMap[exp.payerId] += exp.totalAmount;
        (exp.shares || []).forEach(s => { if (shareMap[s.memberId] !== undefined) shareMap[s.memberId] += s.amount; });
      });
      document.getElementById('sw-summary-members').innerHTML = g.members.length
        ? g.members.map(m => `
            <div class="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs">
              <span class="font-semibold">${escapeHtml(m.displayName)}</span>
              <span class="font-mono text-slate-600 dark:text-slate-300">Paid: <strong>${swFormatPaisa(paidMap[m.id])}</strong> • Share: <strong>${swFormatPaisa(shareMap[m.id])}</strong></span>
            </div>
          `).join('')
        : `<div class="text-xs text-slate-400">No data yet.</div>`;

      const catTotals = new Map();
      activeExp.forEach(exp => {
        const k = exp.category === 'OTHER' && exp.categoryNote ? `Other (${exp.categoryNote})` : exp.category;
        catTotals.set(k, (catTotals.get(k) || 0) + exp.totalAmount);
      });
      const catArr = Array.from(catTotals.entries()).sort((a, b) => b[1] - a[1]);
      document.getElementById('sw-summary-categories').innerHTML = catArr.length
        ? catArr.map(([cat, amt]) => {
            const pct = totalSpend > 0 ? Math.round((amt / totalSpend) * 100) : 0;
            return `
              <div class="space-y-1">
                <div class="flex justify-between text-xs"><span class="font-medium">${escapeHtml(cat)}</span><span class="font-mono font-semibold">${swFormatPaisa(amt)} (${pct}%)</span></div>
                <div class="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden"><div class="h-full bg-indigo-500 rounded-full" style="width:${pct}%"></div></div>
              </div>
            `;
          }).join('')
        : `<div class="text-xs text-slate-400">No expenses yet.</div>`;
    }

    // --- Resizable Table Columns (Saved to localStorage) ---
    const DEFAULT_COL_WIDTHS = {
      account: '19%',
      date: '9%',
      description: '28%',
      category: '22%',
      amount: '13%',
      actions: '9%'
    };

    function applyEntryColumnWidths() {
      const table = document.getElementById('entries-table');
      if (!table) return;
      const saved = (appState.columnWidths && typeof appState.columnWidths === 'object') ? appState.columnWidths : {};
      const hasCustom = Object.keys(saved).length > 0;
      table.querySelectorAll('thead th[data-col-key]').forEach(th => {
        const key = th.dataset.colKey;
        if (saved[key]) {
          th.style.width = `${saved[key]}px`;
        } else if (DEFAULT_COL_WIDTHS[key]) {
          th.style.width = DEFAULT_COL_WIDTHS[key];
        }
      });
      const resetBtn = document.getElementById('reset-col-widths-btn');
      if (resetBtn) resetBtn.classList.toggle('hidden', !hasCustom);
    }

    function resetEntryColumnWidths() {
      appState.columnWidths = {};
      saveStateToLocalStorage();
      applyEntryColumnWidths();
      scheduleAutoSync();
      showToast('Column widths reset');
    }

    function initResizableColumns() {
      const table = document.getElementById('entries-table');
      if (!table) return;
      applyEntryColumnWidths();

      table.querySelectorAll('.col-resizer').forEach(handle => {
        handle.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          const colKey = handle.dataset.resizeFor;
          const th = handle.closest('th');
          if (!th || !colKey) return;

          const startX = e.clientX;
          const startWidth = th.getBoundingClientRect().width;
          handle.classList.add('resizing');
          handle.setPointerCapture(e.pointerId);

          const onMove = (moveEvent) => {
            const newWidth = Math.max(72, Math.round(startWidth + (moveEvent.clientX - startX)));
            th.style.width = `${newWidth}px`;
            if (!appState.columnWidths || typeof appState.columnWidths !== 'object') {
              appState.columnWidths = {};
            }
            appState.columnWidths[colKey] = newWidth;
          };

          const onUp = () => {
            handle.classList.remove('resizing');
            handle.removeEventListener('pointermove', onMove);
            handle.removeEventListener('pointerup', onUp);
            handle.removeEventListener('pointercancel', onUp);
            saveStateToLocalStorage();
            scheduleAutoSync();
            const resetBtn = document.getElementById('reset-col-widths-btn');
            if (resetBtn) resetBtn.classList.remove('hidden');
          };

          handle.addEventListener('pointermove', onMove);
          handle.addEventListener('pointerup', onUp);
          handle.addEventListener('pointercancel', onUp);
        });
      });
    }

    function openDeleteMonthModal() {
      const monthKeys = Object.keys(appState.months || {});
      if (monthKeys.length <= 1) {
        showToast('Cannot delete the last remaining month.');
        return;
      }
      const targetMonth = appState.activeMonth;
      const msgEl = document.getElementById('delete-month-message');
      if (msgEl) {
        const lineCount = (appState.months[targetMonth] || '').split(/\r?\n/).filter(l => l.trim().startsWith('-')).length;
        msgEl.innerHTML = `Are you sure you want to permanently delete <strong>${escapeHtml(targetMonth)}</strong> (${lineCount} logged item(s))?`;
      }
      document.getElementById('delete-month-modal').classList.remove('hidden');
    }

    function closeDeleteMonthModal() {
      document.getElementById('delete-month-modal').classList.add('hidden');
    }

    async function confirmDeleteMonth() {
      const monthKeys = Object.keys(appState.months || {});
      if (monthKeys.length <= 1) {
        closeDeleteMonthModal();
        showToast('Cannot delete the last remaining month.');
        return;
      }
      const targetMonth = appState.activeMonth;
      const remaining = monthKeys.filter(k => k !== targetMonth);
      const nextMonth = remaining[0];

      // Delete locally first
      delete appState.months[targetMonth];
      if (appState.monthUpdatedAt) delete appState.monthUpdatedAt[targetMonth];
      if (appState.monthSyncedAt) delete appState.monthSyncedAt[targetMonth];
      if (appState.monthSyncedText) delete appState.monthSyncedText[targetMonth];

      appState.activeMonth = nextMonth;
      document.getElementById('raw-notes-input').value = appState.months[nextMonth] || '';
      refreshMonthSelector();
      closeDeleteMonthModal();
      renderAll();

      // Also delete from Supabase so it doesn't come back on next pull
      if (supabaseClient && currentCloudUser) {
        try {
          const { error } = await supabaseClient
            .from('finance_months')
            .delete()
            .eq('user_id', currentCloudUser.id)
            .eq('month_key', targetMonth);
          if (error) throw error;
          scheduleAutoSync();
          showToast(`Deleted "${targetMonth}" from device & cloud`);
        } catch (err) {
          showToast(`Deleted "${targetMonth}" locally (cloud delete failed: ${err.message || 'error'})`);
        }
      } else {
        showToast(`Deleted "${targetMonth}"`);
      }
    }

    // =========================================================================
