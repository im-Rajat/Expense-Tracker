    // 10. SUPABASE AUTH & NON-DESTRUCTIVE MERGE SYNC (OFFLINE-SAFE)
    // =========================================================================
    const SUPABASE_URL = 'https://edagpdansmznodqufrit.supabase.co';
    const SUPABASE_ANON_KEY = 'sb_publishable_Q-Z1ipiThMQ5x9Yytu3i_w_Ay5DHFOv';

    let supabaseClient = null;
    let currentCloudUser = null;
    let isInitialized = false;
    let pendingMergeState = null;

    function isSupabaseConfigured() {
      return (
        typeof SUPABASE_URL === 'string' &&
        typeof SUPABASE_ANON_KEY === 'string' &&
        SUPABASE_URL.startsWith('http') &&
        !SUPABASE_URL.includes('YOUR_SUPABASE_URL') &&
        SUPABASE_ANON_KEY.length > 20 &&
        !SUPABASE_ANON_KEY.includes('YOUR_SUPABASE_ANON_KEY')
      );
    }

    function ensureMetadataMaps() {
      if (!appState.monthUpdatedAt || typeof appState.monthUpdatedAt !== 'object') appState.monthUpdatedAt = {};
      if (!appState.monthSyncedAt || typeof appState.monthSyncedAt !== 'object') appState.monthSyncedAt = {};
      if (!appState.monthSyncedText || typeof appState.monthSyncedText !== 'object') appState.monthSyncedText = {};
    }

    function formatTimestampShort(iso) {
      if (!iso) return 'Never';
      const d = new Date(iso);
      if (isNaN(d.getTime())) return 'Unknown';
      return d.toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit'
      });
    }

    function setCloudFeedback(message, type = 'info') {
      const box = document.getElementById('cloud-feedback');
      if (!box) return;
      if (!message) {
        box.classList.add('hidden');
        box.textContent = '';
        return;
      }
      box.classList.remove('hidden');
      box.textContent = message;
      if (type === 'error') {
        box.className = 'mt-3 text-xs rounded-xl px-3 py-2 bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800';
      } else if (type === 'success') {
        box.className = 'mt-3 text-xs rounded-xl px-3 py-2 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800';
      } else {
        box.className = 'mt-3 text-xs rounded-xl px-3 py-2 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800';
      }
    }

    function updateCloudSyncUI(syncing = false) {
      ensureMetadataMaps();
      const dot = document.getElementById('cloud-sync-dot');
      const badge = document.getElementById('cloud-status-badge');
      const unconfPanel = document.getElementById('cloud-unconfigured-panel');
      const authPanel = document.getElementById('cloud-auth-panel');
      const syncPanel = document.getElementById('cloud-sync-panel');

      if (!isSupabaseConfigured() || !supabaseClient) {
        if (dot) dot.className = 'w-2 h-2 rounded-full bg-slate-400';
        if (badge) {
          badge.textContent = 'Offline / Unconfigured';
          badge.className = 'text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300';
        }
        unconfPanel?.classList.remove('hidden');
        authPanel?.classList.add('hidden');
        syncPanel?.classList.add('hidden');
        return;
      }

      unconfPanel?.classList.add('hidden');

      if (syncing) {
        if (dot) dot.className = 'w-2 h-2 rounded-full bg-indigo-500 animate-pulse';
        if (badge) {
          badge.textContent = 'Syncing...';
          badge.className = 'text-[10px] font-semibold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300';
        }
      } else if (currentCloudUser) {
        if (dot) dot.className = 'w-2 h-2 rounded-full bg-emerald-500';
        if (badge) {
          badge.textContent = 'Connected';
          badge.className = 'text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300';
        }
      } else {
        if (dot) dot.className = 'w-2 h-2 rounded-full bg-amber-400';
        if (badge) {
          badge.textContent = 'Signed Out';
          badge.className = 'text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300';
        }
      }

      if (currentCloudUser) {
        authPanel?.classList.add('hidden');
        syncPanel?.classList.remove('hidden');
        const emailEl = document.getElementById('cloud-user-email');
        if (emailEl) emailEl.textContent = currentCloudUser.email || 'Authenticated User';
        const activeMonth = appState.activeMonth;
        document.getElementById('cloud-active-month').textContent = activeMonth;
        document.getElementById('cloud-local-updated').textContent = formatTimestampShort(appState.monthUpdatedAt[activeMonth]);
        document.getElementById('cloud-last-synced').textContent = formatTimestampShort(appState.monthSyncedAt[activeMonth]);
      } else {
        authPanel?.classList.remove('hidden');
        syncPanel?.classList.add('hidden');
      }
    }

    async function initCloudSync() {
      if (!isSupabaseConfigured()) {
        updateCloudSyncUI();
        return;
      }
      if (!window.supabase || typeof window.supabase.createClient !== 'function') {
        console.warn('Supabase SDK failed to load; running in offline mode.');
        updateCloudSyncUI();
        return;
      }
      try {
        supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
        const { data } = await supabaseClient.auth.getSession();
        currentCloudUser = data?.session?.user || null;
        if (currentCloudUser) {
          updateCloudSyncUI();
          pullAndMergeFromCloud({ silent: true });
        }
        supabaseClient.auth.onAuthStateChange((event, session) => {
          const prevUserId = currentCloudUser?.id || null;
          currentCloudUser = session?.user || null;
          updateCloudSyncUI();
          if (currentCloudUser && currentCloudUser.id !== prevUserId && event === 'SIGNED_IN') {
            pullAndMergeFromCloud({ silent: true });
          }
        });
      } catch (err) {
        console.warn('Supabase init error (continuing offline):', err);
        supabaseClient = null;
        currentCloudUser = null;
      }
      updateCloudSyncUI();
    }

    function openCloudSyncModal() {
      setCloudFeedback('');
      updateCloudSyncUI();
      document.getElementById('cloud-sync-modal-backdrop').classList.remove('hidden');
    }

    function closeCloudSyncModal() {
      document.getElementById('cloud-sync-modal-backdrop').classList.add('hidden');
    }

    let autoSyncTimer = null;
    let isSyncRunning = false;

    function scheduleAutoSync() {
      if (!supabaseClient || !currentCloudUser) return;
      if (autoSyncTimer) clearTimeout(autoSyncTimer);
      autoSyncTimer = setTimeout(() => {
        autoSyncTimer = null;
        if (!isSyncRunning && currentCloudUser) {
          saveToCloud({ silent: true });
        }
      }, 2000);
    }

    async function syncNow() {
      if (!supabaseClient || !currentCloudUser) {
        setCloudFeedback('Please sign in first.', 'error');
        return;
      }
      if (autoSyncTimer) {
        clearTimeout(autoSyncTimer);
        autoSyncTimer = null;
      }
      isSyncRunning = true;
      setCloudButtonsDisabled(true);
      updateCloudSyncUI(true);
      try {
        await pullAndMergeFromCloud({ silent: true });
        if (!pendingMergeState) {
          await saveToCloud({ silent: false });
        }
      } finally {
        isSyncRunning = false;
        setCloudButtonsDisabled(false);
        updateCloudSyncUI();
      }
    }

    function setCloudButtonsDisabled(disabled) {
      ['cloud-signin-btn', 'cloud-signup-btn', 'cloud-google-btn', 'cloud-sync-now-btn'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.disabled = disabled;
      });
    }

    async function handleCloudGoogleSignIn() {
      if (!supabaseClient) return;
      setCloudFeedback('');
      setCloudButtonsDisabled(true);
      updateCloudSyncUI(true);
      try {
        const redirectTo = `${window.location.origin}${window.location.pathname}`;
        const { error } = await supabaseClient.auth.signInWithOAuth({
          provider: 'google',
          options: { redirectTo }
        });
        if (error) throw error;
      } catch (err) {
        setCloudFeedback(err.message || 'Google sign-in failed.', 'error');
        setCloudButtonsDisabled(false);
        updateCloudSyncUI();
      }
    }

    async function handleCloudSignIn(e) {
      e.preventDefault();
      if (!supabaseClient) return;
      const email = document.getElementById('cloud-email').value.trim();
      const password = document.getElementById('cloud-password').value;
      if (!email || !password) return;

      setCloudFeedback('');
      setCloudButtonsDisabled(true);
      updateCloudSyncUI(true);
      try {
        const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
        if (error) throw error;
        currentCloudUser = data.user;
        document.getElementById('cloud-password').value = '';
        setCloudFeedback('Signed in successfully.', 'success');
        showToast('Cloud Sync connected');
      } catch (err) {
        setCloudFeedback(err.message || 'Sign in failed.', 'error');
      } finally {
        setCloudButtonsDisabled(false);
        updateCloudSyncUI();
      }
    }

    async function handleCloudSignUp() {
      if (!supabaseClient) return;
      const email = document.getElementById('cloud-email').value.trim();
      const password = document.getElementById('cloud-password').value;
      if (!email || password.length < 6) {
        setCloudFeedback('Enter a valid email and password (min 6 characters).', 'error');
        return;
      }

      setCloudFeedback('');
      setCloudButtonsDisabled(true);
      updateCloudSyncUI(true);
      try {
        const { data, error } = await supabaseClient.auth.signUp({ email, password });
        if (error) throw error;
        if (data.session?.user) {
          currentCloudUser = data.session.user;
          setCloudFeedback('Account created and signed in.', 'success');
        } else {
          setCloudFeedback('Account created. Check your email to confirm, then sign in.', 'info');
        }
      } catch (err) {
        setCloudFeedback(err.message || 'Sign up failed.', 'error');
      } finally {
        setCloudButtonsDisabled(false);
        updateCloudSyncUI();
      }
    }

    async function handleCloudSignOut() {
      if (!supabaseClient) return;
      try {
        await supabaseClient.auth.signOut();
        currentCloudUser = null;
        setCloudFeedback('Signed out. LocalStorage & Backup/Restore continue to work offline.', 'info');
        showToast('Signed out of Cloud Sync');
      } catch (err) {
        setCloudFeedback(err.message || 'Sign out failed.', 'error');
      } finally {
        updateCloudSyncUI();
      }
    }

    // Union merge category rules by normalized keyword without wiping local rules
    function mergeCategoryRules(localRules, cloudRules) {
      const mergedMap = new Map();
      const conflicts = [];
      let addedCount = 0;

      for (const r of (localRules || [])) {
        const kw = (r.keyword || '').trim().toLowerCase();
        if (!kw) continue;
        mergedMap.set(kw, { keyword: kw, category: (r.category || '').trim() });
      }

      for (const r of (cloudRules || [])) {
        const kw = (r.keyword || '').trim().toLowerCase();
        const cloudCat = (r.category || '').trim();
        if (!kw || !cloudCat) continue;

        if (!mergedMap.has(kw)) {
          mergedMap.set(kw, { keyword: kw, category: cloudCat });
          addedCount++;
        } else {
          const localCat = mergedMap.get(kw).category;
          if (localCat !== cloudCat) {
            conflicts.push({ keyword: kw, localCategory: localCat, cloudCategory: cloudCat });
          }
        }
      }

      return {
        mergedRules: Array.from(mergedMap.values()),
        addedCount,
        conflicts
      };
    }

    function hasLocalUnsavedEdits(monthKey, localText) {
      ensureMetadataMaps();
      const syncedText = appState.monthSyncedText[monthKey];
      if (typeof syncedText === 'string') {
        return syncedText !== localText;
      }
      const updatedMs = appState.monthUpdatedAt[monthKey] ? Date.parse(appState.monthUpdatedAt[monthKey]) : 0;
      const syncedMs = appState.monthSyncedAt[monthKey] ? Date.parse(appState.monthSyncedAt[monthKey]) : 0;
      if (updatedMs > 0 && updatedMs > syncedMs) return true;
      return Boolean(localText && localText.trim() !== '' && localText !== SAMPLE_GENERIC_MONTH);
    }

    function buildSimpleLineDiff(localText, cloudText) {
      const localSet = new Set((localText || '').split(/\r?\n/));
      const cloudSet = new Set((cloudText || '').split(/\r?\n/));
      const diffLines = [];

      for (const line of localSet) {
        if (!cloudSet.has(line) && line.trim() !== '') {
          diffLines.push(`- [Local only] ${line}`);
        }
      }
      for (const line of cloudSet) {
        if (!localSet.has(line) && line.trim() !== '') {
          diffLines.push(`+ [Cloud only] ${line}`);
        }
      }
      return diffLines.length > 0 ? diffLines.join('\n') : '(Line ordering or blank lines differ)';
    }

    // Compare cloud month snapshot with local month before replacing raw_notes
    function pullMergeMonth(monthKey, localText, cloudRow) {
      if (!cloudRow) {
        return { action: 'none', reason: 'No cloud snapshot found for this month.' };
      }
      const cloudText = cloudRow.raw_notes ?? '';
      if (cloudText === localText) {
        return { action: 'in_sync', cloudUpdatedAt: cloudRow.updated_at, cloudText };
      }

      const localUpdatedMs = appState.monthUpdatedAt[monthKey] ? Date.parse(appState.monthUpdatedAt[monthKey]) : 0;
      const cloudUpdatedMs = cloudRow.updated_at ? Date.parse(cloudRow.updated_at) : 0;
      const localDirty = hasLocalUnsavedEdits(monthKey, localText);

      // Only auto-apply if cloud is strictly newer AND local has no unsaved edits
      if (!localDirty && cloudUpdatedMs > localUpdatedMs) {
        return {
          action: 'prompt',
          defaultChoice: 'cloud',
          reason: 'Cloud version is newer than your local copy. Confirm to replace local raw notes.',
          cloudUpdatedAt: cloudRow.updated_at,
          cloudText,
          localUpdatedAt: appState.monthUpdatedAt[monthKey] || null,
          localText
        };
      }

      const reason = localDirty
        ? 'Both local (unsaved edits) and cloud have different content. Direct overwrite prevented.'
        : 'Local and cloud raw notes differ. Choose which version to keep.';

      return {
        action: 'prompt',
        defaultChoice: 'local',
        reason,
        cloudUpdatedAt: cloudRow.updated_at,
        cloudText,
        localUpdatedAt: appState.monthUpdatedAt[monthKey] || null,
        localText
      };
    }

    async function pullAndMergeFromCloud(options = {}) {
      const silent = Boolean(options && options.silent);
      if (!supabaseClient || !currentCloudUser) {
        if (!silent) setCloudFeedback('Please sign in first.', 'error');
        return;
      }
      ensureMetadataMaps();
      const activeKey = appState.activeMonth;
      appState.months[activeKey] = document.getElementById('raw-notes-input').value;

      setCloudFeedback('');
      setCloudButtonsDisabled(true);
      updateCloudSyncUI(true);
      try {
        const [monthsRes, rulesRes, settingsRes] = await Promise.all([
          supabaseClient
            .from('finance_months')
            .select('month_key, raw_notes, updated_at')
            .eq('user_id', currentCloudUser.id),
          supabaseClient
            .from('category_rules')
            .select('keyword, category')
            .eq('user_id', currentCloudUser.id),
          supabaseClient
            .from('user_settings')
            .select('key, value')
            .eq('user_id', currentCloudUser.id)
            .in('key', ['category_overrides', 'splitwise_data', 'app_preferences'])
        ]);

        if (monthsRes.error) throw monthsRes.error;
        if (rulesRes.error) throw rulesRes.error;

        const cloudMonths = monthsRes.data || [];
        let addedMonthsCount = 0;
        let syncedMonthsCount = 0;
        const conflictMonths = [];

        for (const cloudRow of cloudMonths) {
          const mKey = cloudRow.month_key;
          if (!mKey) continue;
          const hasLocal = Object.prototype.hasOwnProperty.call(appState.months, mKey);

          if (!hasLocal) {
            // New month created on another device -> add automatically
            appState.months[mKey] = cloudRow.raw_notes || '';
            appState.monthUpdatedAt[mKey] = cloudRow.updated_at || new Date().toISOString();
            appState.monthSyncedAt[mKey] = cloudRow.updated_at || new Date().toISOString();
            appState.monthSyncedText[mKey] = cloudRow.raw_notes || '';
            addedMonthsCount++;
          } else {
            const localText = appState.months[mKey] || '';
            const mergeResult = pullMergeMonth(mKey, localText, cloudRow);
            if (mergeResult.action === 'in_sync') {
              appState.monthSyncedAt[mKey] = mergeResult.cloudUpdatedAt || new Date().toISOString();
              appState.monthSyncedText[mKey] = localText;
              syncedMonthsCount++;
            } else if (mergeResult.action === 'prompt') {
              conflictMonths.push({ monthKey: mKey, monthMerge: mergeResult });
            }
          }
        }

        // Prioritize active month first if there are conflicts
        conflictMonths.sort((a, b) => {
          if (a.monthKey === activeKey) return -1;
          if (b.monthKey === activeKey) return 1;
          return a.monthKey.localeCompare(b.monthKey);
        });

        // Merge category rules non-destructively
        const ruleMerge = mergeCategoryRules(appState.customRules, rulesRes.data || []);

        // Merge categoryOverrides & splitwise_data non-destructively (graceful if user_settings table not created yet)
        let addedOverridesCount = 0;
        let overridesNote = '';
        if (settingsRes.error) {
          overridesNote = ' (run user_settings SQL to sync overrides & Splitwise)';
        } else if (Array.isArray(settingsRes.data)) {
          for (const row of settingsRes.data) {
            if (row.key === 'category_overrides' && row.value && typeof row.value === 'object') {
              if (!appState.categoryOverrides || typeof appState.categoryOverrides !== 'object') {
                appState.categoryOverrides = {};
              }
              for (const [k, v] of Object.entries(row.value)) {
                if (!Object.prototype.hasOwnProperty.call(appState.categoryOverrides, k)) {
                  appState.categoryOverrides[k] = v;
                  addedOverridesCount++;
                }
              }
            } else if (row.key === 'splitwise_data' && row.value && Array.isArray(row.value.groups)) {
              swEnsureState();
              const localIds = new Set(appState.splitwise.groups.map(g => g.id));
              for (const cg of row.value.groups) {
                if (!localIds.has(cg.id)) {
                  appState.splitwise.groups.push(cg);
                } else {
                  const localIdx = appState.splitwise.groups.findIndex(g => g.id === cg.id);
                  const lg = appState.splitwise.groups[localIdx];
                  if (cg.updatedAt && (!lg.updatedAt || new Date(cg.updatedAt) > new Date(lg.updatedAt))) {
                    appState.splitwise.groups[localIdx] = cg;
                  }
                }
              }
              if (!appState.splitwise.activeGroupId && appState.splitwise.groups.length > 0) {
                appState.splitwise.activeGroupId = appState.splitwise.groups[0].id;
              }
              swRenderAll();
            } else if (row.key === 'app_preferences' && row.value && typeof row.value === 'object') {
              const prefs = row.value;
              if (Array.isArray(prefs.recycleBin)) {
                ensureRecycleBin();
                const localBinIds = new Set(appState.recycleBin.map(b => b.id));
                for (const cb of prefs.recycleBin) {
                  if (cb && cb.id && !localBinIds.has(cb.id)) {
                    appState.recycleBin.push(cb);
                  }
                }
                appState.recycleBin.sort((a, b) => new Date(b.deletedAt || 0) - new Date(a.deletedAt || 0));
              }
              if (prefs.theme === 'dark' || prefs.theme === 'light') {
                appState.theme = prefs.theme;
                applyTheme(prefs.theme);
              }
              if (prefs.outputMode === 'normal' || prefs.outputMode === 'calendar') {
                appState.outputMode = prefs.outputMode;
                if (typeof setOutputMode === 'function') setOutputMode(prefs.outputMode);
              }
              if (prefs.columnWidths && typeof prefs.columnWidths === 'object' && Object.keys(prefs.columnWidths).length > 0) {
                appState.columnWidths = { ...(appState.columnWidths || {}), ...prefs.columnWidths };
                if (typeof applyEntryColumnWidths === 'function') applyEntryColumnWidths();
              }
              if (prefs.activeMonth && Object.prototype.hasOwnProperty.call(appState.months, prefs.activeMonth)) {
                appState.activeMonth = prefs.activeMonth;
                const rawEl = document.getElementById('raw-notes-input');
                if (rawEl) rawEl.value = appState.months[prefs.activeMonth] || '';
                refreshMonthSelector();
              }
            }
          }
        }

        // Refresh month dropdown so newly pulled months appear immediately
        if (addedMonthsCount > 0) refreshMonthSelector();

        // If no month conflicts and no rule conflicts, apply cleanly right away
        if (ruleMerge.conflicts.length === 0 && conflictMonths.length === 0) {
          appState.customRules = ruleMerge.mergedRules;
          renderAll();
          const parts = [];
          if (addedMonthsCount > 0) parts.push(`${addedMonthsCount} new month(s) added`);
          else if (syncedMonthsCount > 0) parts.push(`${syncedMonthsCount} month(s) in sync`);
          else parts.push('no cloud months yet');
          parts.push(ruleMerge.addedCount > 0 ? `${ruleMerge.addedCount} new rule(s)` : 'rules in sync');
          if (addedOverridesCount > 0) parts.push(`${addedOverridesCount} override(s) merged`);
          const msg = `Pull & Merge complete: ${parts.join(', ')}.${overridesNote}`;
          if (!silent) {
            setCloudFeedback(msg, 'success');
            showToast(msg);
          }
          return;
        }

        const primaryConflict = conflictMonths[0] || { monthKey: activeKey, monthMerge: { action: 'none' } };
        pendingMergeState = {
          monthKey: primaryConflict.monthKey,
          monthMerge: primaryConflict.monthMerge,
          remainingConflicts: conflictMonths.slice(1),
          addedMonthsCount,
          addedOverridesCount,
          ruleMerge
        };
        openMergeReviewModal(pendingMergeState);
      } catch (err) {
        setCloudFeedback(err.message || 'Pull & Merge failed.', 'error');
      } finally {
        setCloudButtonsDisabled(false);
        updateCloudSyncUI();
      }
    }

    function openMergeReviewModal(state) {
      const { monthKey, monthMerge, ruleMerge } = state;
      const monthSection = document.getElementById('merge-month-section');
      const rulesSection = document.getElementById('merge-rules-section');

      if (monthMerge.action === 'prompt') {
        monthSection.classList.remove('hidden');
        document.getElementById('merge-month-title').textContent = monthKey;
        document.getElementById('merge-month-reason').textContent = monthMerge.reason;

        const localLines = (monthMerge.localText || '').split(/\r?\n/).length;
        const cloudLines = (monthMerge.cloudText || '').split(/\r?\n/).length;
        document.getElementById('merge-local-meta').textContent = `Updated: ${formatTimestampShort(monthMerge.localUpdatedAt)} • ${localLines} lines`;
        document.getElementById('merge-cloud-meta').textContent = `Updated: ${formatTimestampShort(monthMerge.cloudUpdatedAt)} • ${cloudLines} lines`;

        document.getElementById('merge-local-preview').textContent = monthMerge.localText || '(Empty)';
        document.getElementById('merge-cloud-preview').textContent = monthMerge.cloudText || '(Empty)';
        document.getElementById('merge-line-diff').textContent = buildSimpleLineDiff(monthMerge.localText, monthMerge.cloudText);

        const defaultRadio = document.querySelector(`input[name="merge-month-choice"][value="${monthMerge.defaultChoice || 'local'}"]`);
        if (defaultRadio) defaultRadio.checked = true;
      } else {
        monthSection.classList.add('hidden');
      }

      if (ruleMerge.conflicts.length > 0) {
        rulesSection.classList.remove('hidden');
        document.getElementById('merge-rules-summary').textContent = `${ruleMerge.addedCount} new cloud rule(s) will be added automatically. Resolve ${ruleMerge.conflicts.length} conflicting keyword(s) below:`;
        const listEl = document.getElementById('merge-rules-conflict-list');
        listEl.innerHTML = '';
        ruleMerge.conflicts.forEach((c, idx) => {
          const row = document.createElement('div');
          row.className = 'p-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2 text-xs';
          row.innerHTML = `
            <div class="font-mono font-semibold text-indigo-600 dark:text-indigo-400">"${escapeHtml(c.keyword)}"</div>
            <div class="flex flex-wrap items-center gap-3 text-[11px]">
              <label class="inline-flex items-center gap-1.5 cursor-pointer">
                <input type="radio" name="rule-conflict-${idx}" value="local" checked class="text-indigo-600 focus:ring-indigo-500" />
                <span class="text-slate-700 dark:text-slate-200">Local: <strong>${escapeHtml(c.localCategory)}</strong></span>
              </label>
              <label class="inline-flex items-center gap-1.5 cursor-pointer">
                <input type="radio" name="rule-conflict-${idx}" value="cloud" class="text-indigo-600 focus:ring-indigo-500" />
                <span class="text-slate-700 dark:text-slate-200">Cloud: <strong>${escapeHtml(c.cloudCategory)}</strong></span>
              </label>
            </div>
          `;
          listEl.appendChild(row);
        });
      } else {
        rulesSection.classList.add('hidden');
      }

      document.getElementById('merge-review-modal-backdrop').classList.remove('hidden');
    }

    function setAllRuleChoices(choice) {
      if (!pendingMergeState) return;
      pendingMergeState.ruleMerge.conflicts.forEach((_c, idx) => {
        const radio = document.querySelector(`input[name="rule-conflict-${idx}"][value="${choice}"]`);
        if (radio) radio.checked = true;
      });
    }

    function closeMergeReviewModal() {
      document.getElementById('merge-review-modal-backdrop').classList.add('hidden');
      pendingMergeState = null;
    }

    async function applyMergeReview() {
      if (!pendingMergeState) return;
      ensureMetadataMaps();
      const {
        monthKey,
        monthMerge,
        ruleMerge,
        remainingConflicts = [],
        addedMonthsCount = 0,
        addedOverridesCount = 0
      } = pendingMergeState;
      let shouldPushLocal = Boolean(pendingMergeState.shouldPushLocal);

      // Apply merged category rules with conflict resolutions (only on first pass when conflicts exist)
      if (ruleMerge && (ruleMerge.conflicts.length > 0 || ruleMerge.addedCount > 0)) {
        const mergedMap = new Map();
        ruleMerge.mergedRules.forEach(r => mergedMap.set(r.keyword, r.category));
        ruleMerge.conflicts.forEach((c, idx) => {
          const chosen = document.querySelector(`input[name="rule-conflict-${idx}"]:checked`)?.value || 'local';
          if (chosen === 'local') shouldPushLocal = true;
          mergedMap.set(c.keyword, chosen === 'cloud' ? c.cloudCategory : c.localCategory);
        });
        appState.customRules = Array.from(mergedMap.entries()).map(([keyword, category]) => ({ keyword, category }));
      }

      // Apply month choice
      let monthMsg = `Kept local "${monthKey}"`;
      if (monthMerge.action === 'prompt') {
        const monthChoice = document.querySelector('input[name="merge-month-choice"]:checked')?.value || 'local';
        if (monthChoice === 'cloud') {
          appState.months[monthKey] = monthMerge.cloudText;
          appState.monthUpdatedAt[monthKey] = monthMerge.cloudUpdatedAt || new Date().toISOString();
          appState.monthSyncedAt[monthKey] = monthMerge.cloudUpdatedAt || new Date().toISOString();
          appState.monthSyncedText[monthKey] = monthMerge.cloudText;
          if (appState.activeMonth === monthKey) {
            document.getElementById('raw-notes-input').value = monthMerge.cloudText;
          }
          monthMsg = `Applied cloud "${monthKey}"`;
        } else {
          // User explicitly chose Local -> push local version to cloud so conflict doesn't reappear on refresh
          appState.monthUpdatedAt[monthKey] = new Date().toISOString();
          shouldPushLocal = true;
        }
      }

      // If another conflicting month remains, open the review modal for it next
      if (remainingConflicts.length > 0) {
        const nextConflict = remainingConflicts[0];
        pendingMergeState = {
          monthKey: nextConflict.monthKey,
          monthMerge: nextConflict.monthMerge,
          remainingConflicts: remainingConflicts.slice(1),
          addedMonthsCount,
          addedOverridesCount,
          shouldPushLocal,
          ruleMerge: { mergedRules: appState.customRules, addedCount: 0, conflicts: [] }
        };
        refreshMonthSelector();
        renderAll();
        openMergeReviewModal(pendingMergeState);
        showToast(`${monthMsg}. Review next conflicting month: ${nextConflict.monthKey}`);
        return;
      }

      closeMergeReviewModal();
      refreshMonthSelector();
      renderAll();
      updateCloudSyncUI();

      // Persist resolved local choices straight to Supabase so the modal stops reappearing
      if (shouldPushLocal && supabaseClient && currentCloudUser) {
        await saveToCloud({ silent: false });
        return;
      }
      const extra = [];
      if (addedMonthsCount > 0) extra.push(`${addedMonthsCount} new month(s) added`);
      if (ruleMerge && ruleMerge.addedCount > 0) extra.push(`${ruleMerge.addedCount} new rule(s)`);
      if (addedOverridesCount > 0) extra.push(`${addedOverridesCount} override(s)`);
      const msg = `Merge applied: ${monthMsg}${extra.length ? `, ${extra.join(', ')}` : ''}.`;
      setCloudFeedback(msg, 'success');
      showToast(msg);
    }

    async function saveToCloud(options = {}) {
      const silent = Boolean(options && options.silent);
      if (!supabaseClient || !currentCloudUser) {
        if (!silent) setCloudFeedback('Please sign in first.', 'error');
        return;
      }
      ensureMetadataMaps();
      const activeKey = appState.activeMonth;
      appState.months[activeKey] = document.getElementById('raw-notes-input').value;
      const nowIso = new Date().toISOString();

      setCloudFeedback('');
      setCloudButtonsDisabled(true);
      updateCloudSyncUI(true);
      try {
        // 1. Upsert ALL months so every sheet syncs across laptop & mobile
        const monthEntries = Object.entries(appState.months || {});
        const monthRows = monthEntries.map(([mKey, rawNotes]) => ({
          user_id: currentCloudUser.id,
          month_key: mKey,
          raw_notes: rawNotes || '',
          updated_at: nowIso
        }));

        if (monthRows.length > 0) {
          const { error: monthError } = await supabaseClient
            .from('finance_months')
            .upsert(monthRows, { onConflict: 'user_id,month_key' });
          if (monthError) throw monthError;
        }

        // 2. Deduplicate and upsert ALL custom category rules
        const rulesMap = new Map();
        for (const r of (appState.customRules || [])) {
          const kw = (r.keyword || '').trim().toLowerCase();
          const cat = (r.category || '').trim();
          if (kw && cat) rulesMap.set(kw, cat);
        }
        const ruleRows = Array.from(rulesMap.entries()).map(([keyword, category]) => ({
          user_id: currentCloudUser.id,
          keyword,
          category
        }));

        if (ruleRows.length > 0) {
          const { error: rulesError } = await supabaseClient
            .from('category_rules')
            .upsert(ruleRows, { onConflict: 'user_id,keyword' });
          if (rulesError) throw rulesError;
        }

        // 3. Upsert categoryOverrides, splitwise_data, and app_preferences (recycleBin, theme, outputMode, columnWidths, activeMonth)
        let overridesNote = '';
        swEnsureState();
        ensureRecycleBin();
        const { error: settingsError } = await supabaseClient
          .from('user_settings')
          .upsert(
            [
              {
                user_id: currentCloudUser.id,
                key: 'category_overrides',
                value: appState.categoryOverrides || {},
                updated_at: nowIso
              },
              {
                user_id: currentCloudUser.id,
                key: 'splitwise_data',
                value: appState.splitwise,
                updated_at: nowIso
              },
              {
                user_id: currentCloudUser.id,
                key: 'app_preferences',
                value: {
                  recycleBin: appState.recycleBin || [],
                  theme: appState.theme || 'light',
                  outputMode: appState.outputMode || 'normal',
                  columnWidths: appState.columnWidths || {},
                  activeMonth: appState.activeMonth || ''
                },
                updated_at: nowIso
              }
            ],
            { onConflict: 'user_id,key' }
          );
        if (settingsError) {
          overridesNote = ' (run user_settings SQL once to also sync overrides, Splitwise & preferences)';
        }

        for (const [mKey, rawNotes] of monthEntries) {
          appState.monthUpdatedAt[mKey] = nowIso;
          appState.monthSyncedAt[mKey] = nowIso;
          appState.monthSyncedText[mKey] = rawNotes || '';
        }
        saveStateToLocalStorage();

        const overrideCount = Object.keys(appState.categoryOverrides || {}).length;
        const msg = `Saved ${monthRows.length} month(s), ${ruleRows.length} rule(s)${settingsError ? '' : `, and ${overrideCount} override(s)`} to cloud.${overridesNote}`;
        if (!silent) {
          setCloudFeedback(msg, settingsError ? 'info' : 'success');
          showToast(`Saved ${monthRows.length} month(s) to cloud!`);
        }
      } catch (err) {
        setCloudFeedback(err.message || 'Save to cloud failed.', 'error');
      } finally {
        setCloudButtonsDisabled(false);
        updateCloudSyncUI();
      }
    }

    // =========================================================================
