    // 11. INITIALIZATION
    // =========================================================================
    window.addEventListener('DOMContentLoaded', () => {
      loadStateFromLocalStorage();
      ensureMetadataMaps();
      swEnsureState();
      applyTheme(appState.theme || 'light');
      refreshMonthSelector();

      const rawTextarea = document.getElementById('raw-notes-input');
      rawTextarea.value = appState.months[appState.activeMonth] || SAMPLE_GENERIC_MONTH;
      rawTextarea.addEventListener('input', renderAll);

      renderAll();
      initResizableColumns();
      swRenderAll();
      isInitialized = true;
      initCloudSync();
    });
