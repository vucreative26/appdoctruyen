(() => {
  'use strict';

  const STORAGE_KEYS = {
    CURRENT_BOOK_ID: 'story_pwa_currentBookId',
    PROGRESS_BY_BOOK: 'story_pwa_progressByBook',
    LAST_CHAPTER: 'story_pwa_lastChapterId',
    SCROLL_MAP: 'story_pwa_scrollPositions',
    READ_CHAPTERS: 'story_pwa_readChapters',
    SETTINGS: 'story_pwa_readerSettings'
  };

  const IDB_CONFIG = {
    DB_NAME: 'storyReaderDB',
    DB_VERSION: 1,
    STORE_NAME: 'books',
    LIBRARY_KEY: 'libraryCatalog'
  };

  const DEFAULT_SETTINGS = {
    theme: 'light',
    fontSize: 19,
    lineHeight: 1.7,
    fontFamily: 'sans',
    ttsRate: 1.0,
    audioBaseUrl: ''
  };

  const TTS_RATES = [0.9, 1.0, 1.15, 1.25, 1.5, 1.75];

  const THEME_COLORS = {
    light: '#FFFFFF',
    sepia: '#F8F1E3',
    dark: '#121212'
  };

  const state = {
    view: 'dashboard', // 'dashboard' | 'detail' | 'reader'
    library: null, // { libraryTitle, stories: [...] }
    metas: {}, // { [storyId]: metaPayload }
    cachedChapterKeys: new Set(), // Set of 'chap:<storyId>:<chapterId>'
    progressByBook: {}, // { [storyId]: { lastChapterId, scrollPositions, readChapters } }

    activeStoryId: null,
    activeVolumeId: null, // null = Tất cả tập, hoặc volume.id
    flatChapters: [], // [{ id, title, file, volumeId, volumeTitle }]

    currentChapterId: 1,
    readChapters: new Set(),
    scrollPositions: {},
    audioPositions: {},
    settings: { ...DEFAULT_SETTINGS },
    swRegistration: null,
    isRestoringScroll: false,
    isDownloadingStory: false,
    tts: {
      active: false,
      playing: false,
      mode: 'tts', // 'mp3' | 'tts'
      autoNext: true,
      chunks: [],
      chunkIndex: 0,
      audioBlocks: [],
      lastSyncedEl: null,
      autoScrollSuppressUntil: 0,
      voice: null,
      generation: 0
    }
  };

  const dom = {
    body: document.body,
    metaThemeColor: document.getElementById('meta-theme-color'),

    // Views
    viewDashboard: document.getElementById('view-dashboard'),
    viewDetail: document.getElementById('view-detail'),
    viewReader: document.getElementById('view-reader'),

    // Dashboard
    dashOfflineBadge: document.getElementById('dash-offline-badge'),
    dashOfflineText: document.getElementById('dash-offline-text'),
    btnDashSync: document.getElementById('btn-dash-sync'),
    btnDashSettings: document.getElementById('btn-dash-settings'),
    dashSearch: document.getElementById('dash-search'),
    dashboardGrid: document.getElementById('dashboard-grid'),

    // Detail
    btnDetailBack: document.getElementById('btn-detail-back'),
    detailHeaderTitle: document.getElementById('detail-header-title'),
    btnDetailSettings: document.getElementById('btn-detail-settings'),
    detailCover: document.getElementById('detail-cover'),
    detailCoverText: document.getElementById('detail-cover-text'),
    detailTitle: document.getElementById('detail-title'),
    detailAuthor: document.getElementById('detail-author'),
    detailGenres: document.getElementById('detail-genres'),
    detailStats: document.getElementById('detail-stats'),
    btnDetailRead: document.getElementById('btn-detail-read'),
    btnDetailDownload: document.getElementById('btn-detail-download'),
    detailDownloadBarWrap: document.getElementById('detail-download-bar-wrap'),
    detailDownloadBar: document.getElementById('detail-download-bar'),
    detailDownloadText: document.getElementById('detail-download-text'),
    detailDescription: document.getElementById('detail-description'),
    detailOfflineCount: document.getElementById('detail-offline-count'),
    detailVolumes: document.getElementById('detail-volumes'),
    detailChapterSearch: document.getElementById('detail-chapter-search'),
    detailChapterList: document.getElementById('detail-chapter-list'),

    // Reader
    btnReaderBack: document.getElementById('btn-reader-back'),
    topBookTitle: document.getElementById('top-book-title'),
    topChapterTitle: document.getElementById('top-chapter-title'),
    offlineBadge: document.getElementById('offline-badge'),
    offlineBadgeText: document.getElementById('offline-badge-text'),
    progressBar: document.getElementById('reading-progress-bar'),
    readerTapZone: document.getElementById('reader-tap-zone'),
    chapterContent: document.getElementById('chapter-content'),
    chapterEndNav: document.getElementById('chapter-end-nav'),
    chapterEndLabel: document.getElementById('chapter-end-label'),
    btnEndPrev: document.getElementById('btn-end-prev'),
    btnEndNext: document.getElementById('btn-end-next'),

    btnPrev: document.getElementById('btn-prev'),
    btnToc: document.getElementById('btn-toc'),
    btnTts: document.getElementById('btn-tts'),
    btnSettings: document.getElementById('btn-settings'),
    btnNext: document.getElementById('btn-next'),

    // TTS & MP3 Mini-Player
    ttsBar: document.getElementById('tts-bar'),
    ttsSeekRow: document.getElementById('tts-seek-row'),
    ttsTimeCur: document.getElementById('tts-time-cur'),
    ttsSeek: document.getElementById('tts-seek'),
    ttsTimeDur: document.getElementById('tts-time-dur'),
    btnTtsBack15: document.getElementById('btn-tts-back15'),
    btnTtsFwd15: document.getElementById('btn-tts-fwd15'),
    btnTtsPlay: document.getElementById('btn-tts-play'),
    ttsIconPlay: document.getElementById('tts-icon-play'),
    ttsIconPause: document.getElementById('tts-icon-pause'),
    ttsStatusText: document.getElementById('tts-status-text'),
    ttsProgressText: document.getElementById('tts-progress-text'),
    btnTtsRate: document.getElementById('btn-tts-rate'),
    btnTtsAuto: document.getElementById('btn-tts-auto'),
    btnTtsClose: document.getElementById('btn-tts-close'),
    audioPlayer: document.getElementById('story-audio-player'),

    // Drawers & Sheets
    backdrop: document.getElementById('backdrop'),
    tocDrawer: document.getElementById('toc-drawer'),
    btnCloseToc: document.getElementById('btn-close-toc'),
    tocBookTitle: document.getElementById('toc-book-title'),
    tocBookMeta: document.getElementById('toc-book-meta'),
    btnResumeReading: document.getElementById('btn-resume-reading'),
    btnTocToDetail: document.getElementById('btn-toc-to-detail'),
    tocSearch: document.getElementById('toc-search'),
    tocList: document.getElementById('toc-list'),

    settingsSheet: document.getElementById('settings-sheet'),
    btnCloseSettings: document.getElementById('btn-close-settings'),
    themeButtons: document.querySelectorAll('.theme-btn'),
    btnFontDec: document.getElementById('btn-font-dec'),
    btnFontInc: document.getElementById('btn-font-inc'),
    fontSizeValue: document.getElementById('font-size-value'),
    lineHeightButtons: document.querySelectorAll('[data-line-height]'),
    fontButtons: document.querySelectorAll('[data-font]'),
    btnCheckUpdate: document.getElementById('btn-check-update'),
    inputAudioBaseUrl: document.getElementById('input-audio-base-url'),
    btnSaveAudioUrl: document.getElementById('btn-save-audio-url'),
    btnExportBackup: document.getElementById('btn-export-backup'),
    btnImportBackup: document.getElementById('btn-import-backup'),
    inputImportBackup: document.getElementById('input-import-backup'),

    toast: document.getElementById('toast')
  };

  let toastTimer = null;
  let scrollSaveTimer = null;
  let isScrollTickScheduled = false;

  /* ========================================================================
     IndexedDB Helpers
     ======================================================================== */
  function openDatabase() {
    return new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) {
        reject(new Error('IndexedDB không được hỗ trợ'));
        return;
      }
      const request = indexedDB.open(IDB_CONFIG.DB_NAME, IDB_CONFIG.DB_VERSION);
      request.onupgradeneeded = (event) => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains(IDB_CONFIG.STORE_NAME)) {
          db.createObjectStore(IDB_CONFIG.STORE_NAME);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function idbGet(key) {
    try {
      const db = await openDatabase();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(IDB_CONFIG.STORE_NAME, 'readonly');
        const req = tx.objectStore(IDB_CONFIG.STORE_NAME).get(key);
        req.onsuccess = () => resolve(req.result ?? null);
        req.onerror = () => reject(req.error);
      });
    } catch {
      return null;
    }
  }

  async function idbPut(key, value) {
    try {
      const db = await openDatabase();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(IDB_CONFIG.STORE_NAME, 'readwrite');
        const req = tx.objectStore(IDB_CONFIG.STORE_NAME).put(value, key);
        req.onsuccess = () => resolve(true);
        req.onerror = () => reject(req.error);
      });
    } catch {
      return false;
    }
  }

  async function idbGetAllKeys() {
    try {
      const db = await openDatabase();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(IDB_CONFIG.STORE_NAME, 'readonly');
        const req = tx.objectStore(IDB_CONFIG.STORE_NAME).getAllKeys();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
      });
    } catch {
      return [];
    }
  }

  function metaKey(storyId) {
    return `meta:${storyId}`;
  }

  function chapterKey(storyId, chapterId) {
    return `chap:${storyId}:${chapterId}`;
  }

  /* ========================================================================
     UI Helpers & View Switching
     ======================================================================== */
  function showToast(message, duration = 2600) {
    dom.toast.textContent = message;
    dom.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      dom.toast.hidden = true;
    }, duration);
  }

  function setOfflineBadge(mode, text) {
    [dom.dashOfflineBadge, dom.offlineBadge].forEach((badge) => {
      if (!badge) return;
      badge.classList.remove('is-loading', 'is-ready', 'is-error');
      badge.classList.add(`is-${mode}`);
    });
    if (dom.dashOfflineText) dom.dashOfflineText.textContent = text;
    if (dom.offlineBadgeText) dom.offlineBadgeText.textContent = text;
  }

  function switchView(nextView) {
    state.view = nextView;
    dom.body.setAttribute('data-view', nextView);
    dom.body.classList.remove('chrome-hidden');

    dom.viewDashboard.hidden = nextView !== 'dashboard';
    dom.viewDetail.hidden = nextView !== 'detail';
    dom.viewReader.hidden = nextView !== 'reader';

    closeTocDrawer();
    closeSettingsSheet();

    if (nextView !== 'reader') {
      stopTts();
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }

  function getInitials(title) {
    const words = (title || 'TR').trim().split(/\s+/);
    if (words.length >= 2) {
      return (words[0][0] + words[1][0]).toUpperCase();
    }
    return (title || 'TR').slice(0, 2).toUpperCase();
  }

  function normalizeVietnamese(str) {
    return (str || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd');
  }

  function clamp(val, min, max) {
    return Math.min(max, Math.max(min, val));
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  /* ========================================================================
     LocalStorage State (Cài đặt + Tiến độ riêng cho từng truyện)
     ======================================================================== */
  function loadPersistedState() {
    try {
      const savedSettings = JSON.parse(localStorage.getItem(STORAGE_KEYS.SETTINGS) || 'null');
      if (savedSettings && typeof savedSettings === 'object') {
        state.settings = {
          theme: ['light', 'sepia', 'dark'].includes(savedSettings.theme)
            ? savedSettings.theme
            : DEFAULT_SETTINGS.theme,
          fontSize: clamp(Number(savedSettings.fontSize) || DEFAULT_SETTINGS.fontSize, 16, 26),
          lineHeight: [1.5, 1.7, 1.9].includes(Number(savedSettings.lineHeight))
            ? Number(savedSettings.lineHeight)
            : DEFAULT_SETTINGS.lineHeight,
          fontFamily: ['sans', 'serif'].includes(savedSettings.fontFamily)
            ? savedSettings.fontFamily
            : DEFAULT_SETTINGS.fontFamily,
          ttsRate: TTS_RATES.includes(Number(savedSettings.ttsRate))
            ? Number(savedSettings.ttsRate)
            : DEFAULT_SETTINGS.ttsRate,
          audioBaseUrl: typeof savedSettings.audioBaseUrl === 'string'
            ? savedSettings.audioBaseUrl.trim()
            : ''
        };
      }

      state.activeStoryId = localStorage.getItem(STORAGE_KEYS.CURRENT_BOOK_ID) || null;

      const savedProgressMap = JSON.parse(localStorage.getItem(STORAGE_KEYS.PROGRESS_BY_BOOK) || '{}');
      if (savedProgressMap && typeof savedProgressMap === 'object') {
        state.progressByBook = savedProgressMap;
      }

      // Di cư dữ liệu cũ nếu có
      const legacyChapter = Number(localStorage.getItem(STORAGE_KEYS.LAST_CHAPTER));
      const legacyScrollMap = JSON.parse(localStorage.getItem(STORAGE_KEYS.SCROLL_MAP) || '{}');
      const legacyRead = JSON.parse(localStorage.getItem(STORAGE_KEYS.READ_CHAPTERS) || '[]');
      if (
        Object.keys(state.progressByBook).length === 0 &&
        (legacyChapter > 0 || Object.keys(legacyScrollMap).length > 0 || legacyRead.length > 0)
      ) {
        state.progressByBook['nhan-gian-troc-quy'] = {
          lastChapterId: legacyChapter >= 1 ? legacyChapter : 1,
          scrollPositions: legacyScrollMap || {},
          readChapters: Array.isArray(legacyRead) ? legacyRead : []
        };
      }
    } catch {
      // Bỏ qua lỗi parse
    }
  }

  function loadStoryProgressIntoState(storyId) {
    const entry = state.progressByBook[storyId] || {};
    state.currentChapterId =
      Number.isInteger(Number(entry.lastChapterId)) && Number(entry.lastChapterId) >= 1
        ? Number(entry.lastChapterId)
        : 1;
    state.scrollPositions =
      entry.scrollPositions && typeof entry.scrollPositions === 'object' ? { ...entry.scrollPositions } : {};
    state.audioPositions =
      entry.audioPositions && typeof entry.audioPositions === 'object' ? { ...entry.audioPositions } : {};
    state.readChapters = new Set(
      Array.isArray(entry.readChapters)
        ? entry.readChapters.map(Number).filter((id) => Number.isInteger(id) && id > 0)
        : []
    );
  }

  function saveSettings() {
    localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(state.settings));
  }

  function saveReadingProgress() {
    if (!state.activeStoryId || state.view !== 'reader') return;
    const scrollY = Math.max(0, Math.round(window.scrollY || window.pageYOffset || 0));
    state.scrollPositions[String(state.currentChapterId)] = scrollY;

    state.progressByBook[state.activeStoryId] = {
      lastChapterId: state.currentChapterId,
      scrollPositions: state.scrollPositions,
      audioPositions: state.audioPositions,
      readChapters: [...state.readChapters]
    };

    localStorage.setItem(STORAGE_KEYS.CURRENT_BOOK_ID, state.activeStoryId);
    localStorage.setItem(STORAGE_KEYS.PROGRESS_BY_BOOK, JSON.stringify(state.progressByBook));
  }

  function applySettings() {
    const { theme, fontSize, lineHeight, fontFamily } = state.settings;
    dom.body.setAttribute('data-theme', theme);
    if (dom.metaThemeColor) {
      dom.metaThemeColor.setAttribute('content', THEME_COLORS[theme] || '#FFFFFF');
    }

    const root = document.documentElement;
    root.style.setProperty('--reader-font-size', `${fontSize}px`);
    root.style.setProperty('--reader-line-height', String(lineHeight));
    root.style.setProperty(
      '--reader-font-family',
      fontFamily === 'serif'
        ? 'Georgia, "Times New Roman", Times, serif'
        : '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, Helvetica, Arial, sans-serif'
    );

    dom.fontSizeValue.textContent = `${fontSize}px`;
    dom.btnFontDec.disabled = fontSize <= 16;
    dom.btnFontInc.disabled = fontSize >= 26;

    dom.themeButtons.forEach((btn) => btn.classList.toggle('is-active', btn.dataset.theme === theme));
    dom.lineHeightButtons.forEach((btn) =>
      btn.classList.toggle('is-active', Number(btn.dataset.lineHeight) === lineHeight)
    );
    dom.fontButtons.forEach((btn) => btn.classList.toggle('is-active', btn.dataset.font === fontFamily));
    if (dom.btnTtsRate) {
      dom.btnTtsRate.textContent = `${state.settings.ttsRate}x`;
    }
    if (dom.inputAudioBaseUrl) {
      dom.inputAudioBaseUrl.value =
        state.settings.audioBaseUrl || state.library?.audioBaseUrl || '';
    }
  }

  /* ========================================================================
     Network & Offline Sync (.md + meta.json + library.json)
     ======================================================================== */
  async function fetchJson(url, bypassCache = false) {
    const encoded = encodeURI(url);
    const targetUrl = bypassCache ? `${encoded}${encoded.includes('?') ? '&' : '?'}t=${Date.now()}` : encoded;
    const response = await fetch(targetUrl, { cache: bypassCache ? 'no-store' : 'default' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  }

  async function fetchText(url, bypassCache = false) {
    const encoded = encodeURI(url);
    const targetUrl = bypassCache ? `${encoded}${encoded.includes('?') ? '&' : '?'}t=${Date.now()}` : encoded;
    const response = await fetch(targetUrl, { cache: bypassCache ? 'no-store' : 'default' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.text();
  }

  async function refreshCachedKeys() {
    const keys = await idbGetAllKeys();
    const nextSet = new Set();
    for (const k of keys) {
      if (typeof k === 'string' && k.startsWith('chap:')) {
        nextSet.add(k);
      }
    }
    state.cachedChapterKeys = nextSet;
  }

  function getStoryCachedCount(storyId, totalChapters) {
    let count = 0;
    const prefix = `chap:${storyId}:`;
    for (const k of state.cachedChapterKeys) {
      if (k.startsWith(prefix)) count++;
    }
    return Math.min(count, totalChapters || count);
  }

  function flattenMetaChapters(meta) {
    const list = [];
    if (!meta || !Array.isArray(meta.volumes)) return list;
    for (const vol of meta.volumes) {
      if (!Array.isArray(vol.chapters)) continue;
      for (const ch of vol.chapters) {
        list.push({
          id: ch.id,
          title: ch.title,
          file: ch.file,
          volumeId: vol.id,
          volumeTitle: vol.title
        });
      }
    }
    return list;
  }

  async function loadStoryMeta(storyMetaInfo, bypassCache = false) {
    if (!bypassCache && state.metas[storyMetaInfo.id]) {
      return state.metas[storyMetaInfo.id];
    }
    if (!bypassCache) {
      const cached = await idbGet(metaKey(storyMetaInfo.id));
      if (cached && Array.isArray(cached.volumes)) {
        state.metas[storyMetaInfo.id] = cached;
        return cached;
      }
    }
    const fresh = await fetchJson(storyMetaInfo.metaFile, bypassCache);
    if (fresh && Array.isArray(fresh.volumes)) {
      state.metas[storyMetaInfo.id] = fresh;
      await idbPut(metaKey(storyMetaInfo.id), fresh);
    }
    return fresh;
  }

  async function downloadStoryChaptersOffline(storyId, forceRefresh = false) {
    if (state.isDownloadingStory) return;
    const storyInfo = state.library?.stories?.find((s) => s.id === storyId);
    if (!storyInfo) return;

    state.isDownloadingStory = true;
    dom.btnDetailDownload.disabled = true;
    dom.btnDetailDownload.textContent = 'Đang tải...';
    dom.detailDownloadBarWrap.hidden = false;

    try {
      const meta = await loadStoryMeta(storyInfo, forceRefresh);
      const chapters = flattenMetaChapters(meta);
      const total = chapters.length;
      const pending = forceRefresh
        ? chapters
        : chapters.filter((ch) => !state.cachedChapterKeys.has(chapterKey(storyId, ch.id)));

      let done = total - pending.length;
      updateDownloadProgressUI(done, total);

      // Tải song song từng nhóm 8 file .md để tốc độ nhanh & không nghẽn Safari
      const BATCH_SIZE = 8;
      for (let i = 0; i < pending.length; i += BATCH_SIZE) {
        const batch = pending.slice(i, i + BATCH_SIZE);
        await Promise.all(
          batch.map(async (ch) => {
            try {
              const mdText = await fetchText(ch.file, forceRefresh);
              const key = chapterKey(storyId, ch.id);
              await idbPut(key, mdText);
              state.cachedChapterKeys.add(key);
            } catch {
              // Bỏ qua nếu 1 file lỗi mạng tạm thời
            } finally {
              done++;
              updateDownloadProgressUI(done, total);
            }
          })
        );
      }

      const cachedNow = getStoryCachedCount(storyId, total);
      if (state.activeStoryId === storyId && state.view === 'detail') {
        renderDetailChapterList(dom.detailChapterSearch.value);
        updateDetailOfflineStatus(storyId, total);
      }
      renderDashboard(dom.dashSearch.value);
      updateGlobalOfflineBadge();
      showToast(`Đã lưu offline ${cachedNow}/${total} chương`);
    } catch {
      showToast('Không thể tải dữ liệu, vui lòng kiểm tra kết nối mạng');
    } finally {
      state.isDownloadingStory = false;
      dom.btnDetailDownload.disabled = false;
      dom.detailDownloadBarWrap.hidden = true;
    }
  }

  function updateDownloadProgressUI(done, total) {
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    dom.detailDownloadBar.style.width = `${pct}%`;
    dom.detailDownloadText.textContent = `Đang tải file .md offline: ${done}/${total} chương (${pct}%)`;
    setOfflineBadge('loading', `Đang tải ${done}/${total} chương...`);
  }

  async function updateGlobalOfflineBadge() {
    if (!state.library || !Array.isArray(state.library.stories)) return;
    let totalAll = 0;
    let cachedAll = 0;
    for (const s of state.library.stories) {
      totalAll += s.totalChapters || 0;
      cachedAll += getStoryCachedCount(s.id, s.totalChapters || 0);
    }

    const swActive =
      !('serviceWorker' in navigator) ||
      Boolean(navigator.serviceWorker.controller) ||
      Boolean(state.swRegistration?.active);

    if (swActive && cachedAll > 0 && cachedAll >= totalAll) {
      setOfflineBadge('ready', `Sẵn sàng offline (${cachedAll}/${totalAll} chương)`);
    } else if (cachedAll > 0) {
      setOfflineBadge('ready', `Đã lưu ${cachedAll}/${totalAll} chương`);
    } else {
      setOfflineBadge('loading', 'Chưa tải dữ liệu offline');
    }
  }

  async function initAppData() {
    setOfflineBadge('loading', 'Đang kiểm tra dữ liệu...');
    await refreshCachedKeys();

    // 1. Đọc library.json từ IndexedDB trước để mở offline 0ms
    let catalog = await idbGet(IDB_CONFIG.LIBRARY_KEY);
    if (!catalog || !Array.isArray(catalog.stories) || catalog.stories.length === 0) {
      try {
        catalog = await fetchJson('./data/library.json', false);
        if (catalog && Array.isArray(catalog.stories)) {
          await idbPut(IDB_CONFIG.LIBRARY_KEY, catalog);
        }
      } catch {
        setOfflineBadge('error', 'Cần mạng cho lần mở đầu tiên');
        dom.dashboardGrid.innerHTML =
          '<p class="toc-empty">Không thể tải danh sách truyện. Vui lòng kết nối mạng ở lần mở đầu tiên.</p>';
        return;
      }
    }

    state.library = catalog;
    for (const story of catalog.stories) {
      const cachedMeta = await idbGet(metaKey(story.id));
      if (cachedMeta) {
        state.metas[story.id] = cachedMeta;
      }
    }

    renderDashboard();
    await updateGlobalOfflineBadge();

    // 2. Nếu có mạng: đồng bộ ngầm library + meta + tải sẵn các chương .md chưa có để tắt app vẫn đọc offline được
    if (navigator.onLine !== false) {
      syncLibraryInBackground();
    }
  }

  async function syncLibraryInBackground(forceRefresh = false) {
    try {
      if (forceRefresh && state.swRegistration) {
        await state.swRegistration.update();
      }
      const freshCatalog = await fetchJson('./data/library.json', forceRefresh);
      if (freshCatalog && Array.isArray(freshCatalog.stories)) {
        state.library = freshCatalog;
        await idbPut(IDB_CONFIG.LIBRARY_KEY, freshCatalog);
      }

      for (const story of state.library.stories) {
        await loadStoryMeta(story, forceRefresh);
        const total = story.totalChapters || 0;
        const cached = getStoryCachedCount(story.id, total);
        if (forceRefresh || cached < total) {
          await downloadStoryChaptersOffline(story.id, forceRefresh);
        }
      }

      renderDashboard(dom.dashSearch.value);
      await updateGlobalOfflineBadge();
      if (forceRefresh) {
        showToast('Đã cập nhật thư viện & dữ liệu offline mới nhất');
      }
    } catch {
      // Đang offline -> giữ nguyên dữ liệu đã lưu trong IndexedDB
      await updateGlobalOfflineBadge();
    }
  }

  /* ========================================================================
     Màn hình 1: Dashboard
     ======================================================================== */
  function renderDashboard(query = '') {
    if (!state.library || !Array.isArray(state.library.stories)) return;
    const q = normalizeVietnamese(query.trim());
    const stories = q
      ? state.library.stories.filter((s) => {
          return (
            normalizeVietnamese(s.title).includes(q) ||
            normalizeVietnamese(s.author).includes(q)
          );
        })
      : state.library.stories;

    if (stories.length === 0) {
      dom.dashboardGrid.innerHTML = '<p class="toc-empty">Không tìm thấy truyện phù hợp.</p>';
      return;
    }

    const fragment = document.createDocumentFragment();
    for (const story of stories) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'story-card';
      card.dataset.storyId = story.id;

      const cover = document.createElement('div');
      cover.className = 'story-cover';
      cover.style.backgroundColor = story.coverColor || '#B45309';
      if (story.coverImage) {
        const img = document.createElement('img');
        img.src = encodeURI(story.coverImage);
        img.alt = story.title;
        img.loading = 'lazy';
        img.onerror = () => {
          img.remove();
          cover.textContent = getInitials(story.title);
        };
        cover.appendChild(img);
      } else {
        cover.textContent = getInitials(story.title);
      }

      const body = document.createElement('div');
      body.className = 'story-card-body';

      const topBlock = document.createElement('div');
      const titleEl = document.createElement('h2');
      titleEl.className = 'story-card-title';
      titleEl.textContent = story.title;

      const authorEl = document.createElement('div');
      authorEl.className = 'story-card-author';
      authorEl.textContent = `${story.author || 'Tác giả'} • ${story.totalVolumes || 1} tập • ${story.totalChapters || 0} chương`;

      topBlock.appendChild(titleEl);
      topBlock.appendChild(authorEl);

      const descEl = document.createElement('p');
      descEl.className = 'story-card-desc';
      descEl.textContent = story.description || '';

      const footer = document.createElement('div');
      footer.className = 'story-card-footer';

      const prog = state.progressByBook[story.id];
      const progSpan = document.createElement('span');
      progSpan.className = 'story-card-progress';
      progSpan.textContent =
        prog && prog.lastChapterId ? `Đọc tiếp: Chương ${prog.lastChapterId}` : 'Chưa đọc';

      const total = story.totalChapters || 0;
      const cachedCount = getStoryCachedCount(story.id, total);
      const offlineSpan = document.createElement('span');
      if (total > 0 && cachedCount >= total) {
        offlineSpan.className = 'story-card-offline';
        offlineSpan.textContent = '✓ Offline 100%';
      } else if (cachedCount > 0) {
        offlineSpan.className = 'story-card-offline is-pending';
        offlineSpan.textContent = `${cachedCount}/${total} chương`;
      } else {
        offlineSpan.className = 'story-card-offline is-pending';
        offlineSpan.textContent = 'Chưa tải';
      }

      footer.appendChild(progSpan);
      footer.appendChild(offlineSpan);

      body.appendChild(topBlock);
      body.appendChild(descEl);
      body.appendChild(footer);

      card.appendChild(cover);
      card.appendChild(body);
      fragment.appendChild(card);
    }

    dom.dashboardGrid.innerHTML = '';
    dom.dashboardGrid.appendChild(fragment);
  }

  /* ========================================================================
     Màn hình 2: Chi tiết & Giới thiệu truyện + Chọn Tập
     ======================================================================== */
  async function openStoryDetail(storyId) {
    const storyInfo = state.library?.stories?.find((s) => s.id === storyId);
    if (!storyInfo) return;

    state.activeStoryId = storyId;
    loadStoryProgressIntoState(storyId);
    localStorage.setItem(STORAGE_KEYS.CURRENT_BOOK_ID, storyId);

    switchView('detail');
    dom.detailHeaderTitle.textContent = storyInfo.title;
    dom.detailTitle.textContent = storyInfo.title;
    dom.detailAuthor.textContent = `Tác giả: ${storyInfo.author || 'Đang cập nhật'}`;
    dom.detailCover.style.backgroundColor = storyInfo.coverColor || '#B45309';
    dom.detailCover.innerHTML = '';
    if (storyInfo.coverImage) {
      const img = document.createElement('img');
      img.src = encodeURI(storyInfo.coverImage);
      img.alt = storyInfo.title;
      img.onerror = () => {
        img.remove();
        dom.detailCoverText.textContent = getInitials(storyInfo.title);
        dom.detailCover.appendChild(dom.detailCoverText);
      };
      dom.detailCover.appendChild(img);
    } else {
      dom.detailCoverText.textContent = getInitials(storyInfo.title);
      dom.detailCover.appendChild(dom.detailCoverText);
    }
    dom.detailDescription.textContent = storyInfo.description || '';
    dom.detailChapterSearch.value = '';

    dom.detailGenres.innerHTML = '';
    const genresList = Array.isArray(storyInfo.genres)
      ? storyInfo.genres
      : storyInfo.genres
      ? [storyInfo.genres]
      : [];
    genresList.forEach((g) => {
      const span = document.createElement('span');
      span.className = 'genre-pill';
      span.textContent = g;
      dom.detailGenres.appendChild(span);
    });

    const prog = state.progressByBook[storyId];
    dom.btnDetailRead.textContent =
      prog && prog.lastChapterId ? `Đọc tiếp Chương ${prog.lastChapterId}` : 'Đọc từ đầu (Chương 1)';

    try {
      const meta = await loadStoryMeta(storyInfo, false);
      state.flatChapters = flattenMetaChapters(meta);

      const volCount = Array.isArray(meta.volumes) ? meta.volumes.length : 1;
      const chapCount = state.flatChapters.length;
      dom.detailStats.textContent = `${volCount} tập • ${chapCount} chương`;
      dom.detailDescription.textContent = meta.description || storyInfo.description || '';

      // Chọn tập chứa chương đang đọc dở (nếu có)
      const currentChap = state.flatChapters.find((c) => c.id === state.currentChapterId);
      state.activeVolumeId = currentChap ? currentChap.volumeId : meta.volumes[0]?.id ?? null;

      updateDetailOfflineStatus(storyId, chapCount);
      renderVolumeTabs(meta.volumes || []);
      renderDetailChapterList('');
    } catch {
      dom.detailChapterList.innerHTML =
        '<li class="toc-empty">Không thể tải mục lục truyện. Vui lòng kiểm tra kết nối mạng.</li>';
    }
  }

  function updateDetailOfflineStatus(storyId, total) {
    const cached = getStoryCachedCount(storyId, total);
    dom.detailOfflineCount.textContent = `${cached}/${total} chương đã lưu offline`;
    if (total > 0 && cached >= total) {
      dom.btnDetailDownload.textContent = '✓ Đã tải offline';
    } else {
      dom.btnDetailDownload.textContent = 'Tải offline trọn bộ';
    }
  }

  function renderVolumeTabs(volumes) {
    dom.detailVolumes.innerHTML = '';
    const fragment = document.createDocumentFragment();

    const addTab = (id, label) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'volume-tab';
      if (state.activeVolumeId === id) btn.classList.add('is-active');
      btn.textContent = label;
      btn.addEventListener('click', () => {
        state.activeVolumeId = id;
        renderVolumeTabs(volumes);
        renderDetailChapterList(dom.detailChapterSearch.value);
      });
      fragment.appendChild(btn);
    };

    for (const v of volumes) {
      addTab(v.id, v.title);
    }
    if (volumes.length > 1) {
      addTab(null, 'Tất cả chương');
    }

    dom.detailVolumes.appendChild(fragment);
  }

  function renderDetailChapterList(query = '') {
    const q = normalizeVietnamese(query.trim());
    let chapters = state.flatChapters;

    if (state.activeVolumeId !== null && !q) {
      chapters = chapters.filter((ch) => ch.volumeId === state.activeVolumeId);
    }

    if (q) {
      chapters = chapters.filter((ch) => {
        return normalizeVietnamese(ch.title).includes(q) || String(ch.id).includes(q);
      });
    }

    if (chapters.length === 0) {
      dom.detailChapterList.innerHTML = '<li class="toc-empty">Không tìm thấy chương nào.</li>';
      return;
    }

    const fragment = document.createDocumentFragment();
    for (const ch of chapters) {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'toc-item-btn';
      btn.dataset.chapterId = String(ch.id);

      const isCurrent = ch.id === state.currentChapterId;
      const isRead = state.readChapters.has(ch.id);
      if (isCurrent) btn.classList.add('is-current');
      else if (isRead) btn.classList.add('is-read');

      const titleSpan = document.createElement('span');
      titleSpan.textContent = ch.title;

      const statusSpan = document.createElement('span');
      statusSpan.className = 'toc-item-status';
      if (state.cachedChapterKeys.has(chapterKey(state.activeStoryId, ch.id))) {
        const dot = document.createElement('span');
        dot.className = 'chapter-offline-dot';
        dot.title = 'Đã lưu offline';
        statusSpan.appendChild(dot);
      }
      const label = document.createElement('span');
      label.textContent = isCurrent ? 'Đang đọc' : isRead ? '✓' : '';
      statusSpan.appendChild(label);

      btn.appendChild(titleSpan);
      btn.appendChild(statusSpan);
      li.appendChild(btn);
      fragment.appendChild(li);
    }

    dom.detailChapterList.innerHTML = '';
    dom.detailChapterList.appendChild(fragment);
  }

  /* ========================================================================
     Màn hình 3: Trình đọc Markdown (.md)
     ======================================================================== */
  async function startReadingChapter(chapterId, options = {}) {
    const meta = state.metas[state.activeStoryId];
    if (!meta) return;
    if (!state.flatChapters.length) {
      state.flatChapters = flattenMetaChapters(meta);
    }

    switchView('reader');
    dom.topBookTitle.textContent = meta.title;
    dom.tocBookTitle.textContent = meta.title;
    dom.tocBookMeta.textContent = `${meta.author || 'Tác giả'} • ${state.flatChapters.length} chương`;

    await openChapter(chapterId, options);
  }

  async function openChapter(chapterId, options = {}) {
    if (!state.flatChapters.length) return;
    const { restoreScroll = false, smoothTop = false, continueTts = false } = options;

    if (!continueTts && state.tts.active) {
      stopTts();
    }

    let index = state.flatChapters.findIndex((ch) => ch.id === chapterId);
    if (index < 0) index = 0;
    const chapter = state.flatChapters[index];
    if (!chapter) return;

    state.currentChapterId = chapter.id;
    state.readChapters.add(chapter.id);

    dom.topChapterTitle.textContent = chapter.title;
    dom.btnResumeReading.textContent = `Đọc tiếp Chương ${chapter.id}`;

    // 1. Đọc từ IndexedDB trước (0ms, chạy offline 100%)
    const key = chapterKey(state.activeStoryId, chapter.id);
    let markdown = await idbGet(key);

    if (typeof markdown !== 'string') {
      dom.chapterContent.innerHTML = `
        <div class="loading-skeleton">
          <div class="skeleton-line title"></div>
          <div class="skeleton-line"></div>
          <div class="skeleton-line"></div>
          <div class="skeleton-line short"></div>
        </div>
      `;
      try {
        markdown = await fetchText(chapter.file, false);
        await idbPut(key, markdown);
        state.cachedChapterKeys.add(key);
        updateGlobalOfflineBadge();
      } catch {
        dom.chapterContent.innerHTML = `
          <div class="toc-empty">
            <p>Chương này chưa được tải về máy. Vui lòng kết nối mạng hoặc bấm "Tải offline trọn bộ" ở trang giới thiệu truyện.</p>
          </div>
        `;
        return;
      }
    }

    const renderedHtml =
      typeof window.marked !== 'undefined' && typeof window.marked.parse === 'function'
        ? window.marked.parse(markdown)
        : `<p>${escapeHtml(markdown)}</p>`;

    dom.chapterContent.innerHTML = renderedHtml;

    const hasPrev = index > 0;
    const hasNext = index < state.flatChapters.length - 1;
    dom.btnPrev.disabled = !hasPrev;
    dom.btnNext.disabled = !hasNext;
    dom.btnEndPrev.disabled = !hasPrev;
    dom.btnEndNext.disabled = !hasNext;

    dom.chapterEndLabel.textContent = `Kết thúc ${chapter.title} (${index + 1}/${state.flatChapters.length})`;
    dom.chapterEndNav.hidden = false;

    renderReaderTocList(dom.tocSearch.value);

    if (restoreScroll) {
      const savedY = Number(state.scrollPositions[String(chapter.id)] ?? 0);
      state.isRestoringScroll = true;
      requestAnimationFrame(() => {
        window.scrollTo({ top: Math.max(0, savedY), behavior: 'auto' });
        setTimeout(() => {
          state.isRestoringScroll = false;
          updateReadingProgressBar();
        }, 60);
      });
    } else {
      window.scrollTo({ top: 0, behavior: smoothTop ? 'smooth' : 'auto' });
      state.scrollPositions[String(chapter.id)] = 0;
      updateReadingProgressBar();
    }

    saveReadingProgress();

    if (continueTts && state.tts.active) {
      startTts();
    }
  }

  /* ========================================================================
     Trình đọc giọng nói (Web Speech API - Chạy Offline trên iOS/Android/PC)
     ======================================================================== */
  function pickVietnameseVoice() {
    if (!('speechSynthesis' in window)) return null;
    const voices = window.speechSynthesis.getVoices() || [];
    const viVoices = voices.filter((v) => /^vi/i.test(v.lang));
    if (viVoices.length === 0) return null;
    // Ưu tiên giọng nâng cao (Enhanced/Premium/Linh) trên iOS nếu có
    return (
      viVoices.find((v) => /linh|enhanced|premium|natural/i.test(v.name)) ||
      viVoices[0]
    );
  }

  function splitTextIntoChunks(text, maxLen = 220) {
    const clean = (text || '').replace(/\s+/g, ' ').trim();
    if (!clean) return [];
    if (clean.length <= maxLen) return [clean];

    const sentences = clean.match(/[^.!?…]+[.!?…]*\s*/g) || [clean];
    const result = [];
    let buffer = '';

    for (const s of sentences) {
      const part = s.trim();
      if (!part) continue;
      if ((buffer + ' ' + part).trim().length <= maxLen) {
        buffer = (buffer + ' ' + part).trim();
      } else {
        if (buffer) result.push(buffer);
        if (part.length <= maxLen) {
          buffer = part;
        } else {
          // Cắt theo dấu phẩy nếu câu quá dài
          const subParts = part.split(/,\s*/);
          let subBuf = '';
          for (const sp of subParts) {
            if ((subBuf + ', ' + sp).trim().length <= maxLen) {
              subBuf = subBuf ? `${subBuf}, ${sp}` : sp;
            } else {
              if (subBuf) result.push(subBuf);
              subBuf = sp;
            }
          }
          buffer = subBuf;
        }
      }
    }
    if (buffer) result.push(buffer);
    return result;
  }

  function buildTtsChunks() {
    const blocks = dom.chapterContent.querySelectorAll('h1, h2, h3, p, blockquote, li');
    const chunks = [];
    blocks.forEach((el) => {
      if (el.tagName === 'BLOCKQUOTE' && el.querySelector('p')) return;
      const text = (el.innerText || el.textContent || '').trim();
      if (!text) return;
      const parts = splitTextIntoChunks(text, 220);
      parts.forEach((p) => chunks.push({ text: p, el }));
    });
    state.tts.chunks = chunks;
    state.tts.chunkIndex = 0;
  }

  function clearTtsHighlight() {
    dom.chapterContent.querySelectorAll('.tts-active-block').forEach((el) => {
      el.classList.remove('tts-active-block');
    });
    state.tts.lastSyncedEl = null;
  }

  function buildAudioBlockTimeline() {
    const blocks = dom.chapterContent.querySelectorAll('h1, h2, h3, p, blockquote, li');
    const items = [];
    let totalWeight = 0;

    blocks.forEach((el) => {
      if (el.tagName === 'BLOCKQUOTE' && el.querySelector('p')) return;
      const text = (el.innerText || el.textContent || '').trim();
      if (!text) return;
      const isHeading = /^H[1-3]$/.test(el.tagName);
      // Tính trọng số theo độ dài chữ + khoảng nghỉ giữa các đoạn
      const weight = text.length + (isHeading ? 24 : 12);
      items.push({ el, start: totalWeight, end: totalWeight + weight });
      totalWeight += weight;
    });

    if (totalWeight > 0) {
      items.forEach((it) => {
        it.startRatio = it.start / totalWeight;
        it.endRatio = it.end / totalWeight;
      });
    }
    state.tts.audioBlocks = items;
    state.tts.lastSyncedEl = null;
  }

  function syncTextHighlightToAudioTime(cur, dur, forceScroll = false) {
    if (!dur || dur <= 0) return;
    if (!state.tts.audioBlocks.length) {
      buildAudioBlockTimeline();
    }
    const items = state.tts.audioBlocks;
    if (!items.length) return;

    const ratio = clamp(cur / dur, 0, 0.9999);
    let matched = items[items.length - 1];
    for (const it of items) {
      if (ratio >= it.startRatio && ratio < it.endRatio) {
        matched = it;
        break;
      }
    }

    if (matched && matched.el !== state.tts.lastSyncedEl) {
      clearTtsHighlight();
      if (matched.el.isConnected) {
        matched.el.classList.add('tts-active-block');
        state.tts.lastSyncedEl = matched.el;
        if (forceScroll || Date.now() > state.tts.autoScrollSuppressUntil) {
          matched.el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }
    }
  }

  function formatAudioTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '00:00';
    const s = Math.floor(sec);
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }

  function resolveChapterAudioUrls(chapter) {
    if (!chapter || !chapter.file) return [];
    const base = (
      state.settings.audioBaseUrl ||
      state.metas[state.activeStoryId]?.audioBaseUrl ||
      state.library?.audioBaseUrl ||
      ''
    )
      .trim()
      .replace(/\/+$/, '');

    if (base) {
      const rel = chapter.file.replace(/^\.\/data\//, '').replace(/^\.\//, '').replace(/\.md$/i, '.mp3');
      const fileName = rel.split('/').pop();
      const urls = [];
      if (fileName) {
        urls.push(encodeURI(`${base}/${fileName}`));
      }
      if (fileName !== rel) {
        urls.push(encodeURI(`${base}/${rel}`));
      }
      return urls;
    }
    return [encodeURI(chapter.file.replace(/\.md$/i, '.mp3'))];
  }

  function updateMediaSessionMetadata(chapter) {
    if (!('mediaSession' in navigator) || !chapter) return;
    const meta = state.metas[state.activeStoryId];
    navigator.mediaSession.metadata = new MediaMetadata({
      title: chapter.title || 'Đang nghe truyện',
      artist: meta?.title || 'Tủ Truyện Offline',
      album: meta?.author || ''
    });
    navigator.mediaSession.setActionHandler('play', () => toggleTtsPlay());
    navigator.mediaSession.setActionHandler('pause', () => toggleTtsPlay());
    navigator.mediaSession.setActionHandler('seekbackward', () => seekAudioBy(-15));
    navigator.mediaSession.setActionHandler('seekforward', () => seekAudioBy(15));
    navigator.mediaSession.setActionHandler('previoustrack', () => goToAdjacentChapter(-1));
    navigator.mediaSession.setActionHandler('nexttrack', () => goToAdjacentChapter(1));
  }

  function seekAudioBy(deltaSec) {
    if (state.tts.mode !== 'mp3' || !dom.audioPlayer) return;
    const dur = dom.audioPlayer.duration || 0;
    const next = clamp((dom.audioPlayer.currentTime || 0) + deltaSec, 0, dur || 999999);
    dom.audioPlayer.currentTime = next;
  }

  function updateTtsUI() {
    const { active, playing, mode, chunks, chunkIndex, autoNext } = state.tts;
    dom.ttsBar.hidden = !active;
    dom.btnTts.classList.toggle('is-active', active);

    const isMp3 = mode === 'mp3';
    dom.ttsSeekRow.hidden = !isMp3;
    dom.btnTtsBack15.hidden = !isMp3;
    dom.btnTtsFwd15.hidden = !isMp3;

    dom.ttsIconPlay.hidden = playing;
    dom.ttsIconPause.hidden = !playing;
    dom.btnTtsAuto.classList.toggle('is-active', autoNext);
    dom.btnTtsRate.textContent = `${state.settings.ttsRate}x`;

    if (isMp3) {
      const cur = dom.audioPlayer?.currentTime || 0;
      const dur = dom.audioPlayer?.duration || 0;
      dom.ttsTimeCur.textContent = formatAudioTime(cur);
      dom.ttsTimeDur.textContent = formatAudioTime(dur);
      if (dur > 0) {
        dom.ttsSeek.max = String(Math.floor(dur));
        dom.ttsSeek.value = String(Math.floor(cur));
      }
      dom.ttsProgressText.textContent = 'Audio MP3 (Cloudflare R2)';
      dom.ttsStatusText.textContent = playing ? 'Đang phát Audio...' : 'Đang tạm dừng';
    } else {
      const total = chunks.length;
      const current = total > 0 ? Math.min(chunkIndex + 1, total) : 0;
      dom.ttsProgressText.textContent = `Đoạn ${current}/${total}`;
      dom.ttsStatusText.textContent = playing ? 'Đang đọc (giọng thiết bị)...' : 'Đang tạm dừng';
    }
  }

  function speakCurrentChunk() {
    if (!('speechSynthesis' in window)) {
      showToast('Trình duyệt không hỗ trợ đọc giọng nói');
      stopTts();
      return;
    }

    const { active, playing, chunks, chunkIndex } = state.tts;
    if (!active || !playing) return;

    if (chunkIndex >= chunks.length) {
      // Đọc hết chương hiện tại
      clearTtsHighlight();
      if (state.tts.autoNext) {
        const curIdx = state.flatChapters.findIndex((c) => c.id === state.currentChapterId);
        if (curIdx >= 0 && curIdx < state.flatChapters.length - 1) {
          const nextChapter = state.flatChapters[curIdx + 1];
          openChapter(nextChapter.id, { restoreScroll: false, smoothTop: true, continueTts: true });
          return;
        }
      }
      state.tts.playing = false;
      state.tts.chunkIndex = 0;
      updateTtsUI();
      showToast('Đã đọc hết chương');
      return;
    }

    const item = chunks[chunkIndex];
    const gen = ++state.tts.generation;
    window.speechSynthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(item.text);
    const voice = state.tts.voice || pickVietnameseVoice();
    if (voice) {
      state.tts.voice = voice;
      utterance.voice = voice;
      utterance.lang = voice.lang;
    } else {
      utterance.lang = 'vi-VN';
    }
    utterance.rate = state.settings.ttsRate || 1.0;

    utterance.onstart = () => {
      if (gen !== state.tts.generation) return;
      clearTtsHighlight();
      if (item.el && item.el.isConnected) {
        item.el.classList.add('tts-active-block');
        item.el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      updateTtsUI();
    };

    utterance.onend = () => {
      if (gen !== state.tts.generation) return;
      if (!state.tts.active || !state.tts.playing) return;
      state.tts.chunkIndex++;
      speakCurrentChunk();
    };

    utterance.onerror = (e) => {
      if (gen !== state.tts.generation) return;
      if (e && (e.error === 'interrupted' || e.error === 'canceled')) return;
      state.tts.playing = false;
      updateTtsUI();
    };

    window.speechSynthesis.speak(utterance);
  }

  function probeAudioUrl(url) {
    return new Promise((resolve) => {
      let settled = false;
      const done = (ok) => {
        if (settled) return;
        settled = true;
        dom.audioPlayer.removeEventListener('loadedmetadata', onReady);
        dom.audioPlayer.removeEventListener('canplay', onReady);
        dom.audioPlayer.removeEventListener('error', onErr);
        resolve(ok);
      };
      const onReady = () => done(true);
      const onErr = () => done(false);
      dom.audioPlayer.addEventListener('loadedmetadata', onReady, { once: true });
      dom.audioPlayer.addEventListener('canplay', onReady, { once: true });
      dom.audioPlayer.addEventListener('error', onErr, { once: true });
      dom.audioPlayer.src = url;
      dom.audioPlayer.playbackRate = state.settings.ttsRate || 1.0;
      dom.audioPlayer.load();
      setTimeout(() => done(false), 7000);
    });
  }

  async function startTts() {
    const chapter = state.flatChapters.find((c) => c.id === state.currentChapterId);
    const mp3Urls = resolveChapterAudioUrls(chapter);

    if (mp3Urls.length > 0 && dom.audioPlayer) {
      state.tts.active = true;
      state.tts.mode = 'mp3';
      state.tts.playing = false;
      updateTtsUI();
      dom.ttsStatusText.textContent = 'Đang kiểm tra file MP3...';

      let tryMp3 = false;
      for (const candidateUrl of mp3Urls) {
        tryMp3 = await probeAudioUrl(candidateUrl);
        if (tryMp3) break;
      }

      if (tryMp3) {
        buildAudioBlockTimeline();
        const savedTime = Number(state.audioPositions[String(chapter.id)] || 0);
        if (savedTime > 2 && savedTime < (dom.audioPlayer.duration || 999999) - 3) {
          dom.audioPlayer.currentTime = savedTime;
        }
        syncTextHighlightToAudioTime(dom.audioPlayer.currentTime || 0, dom.audioPlayer.duration || 0, true);
        try {
          await dom.audioPlayer.play();
          state.tts.playing = true;
          updateMediaSessionMetadata(chapter);
          updateTtsUI();
          return;
        } catch {
          // Nếu trình duyệt chặn autoplay, vẫn giữ bar MP3 ở trạng thái sẵn sàng bấm Play
          state.tts.playing = false;
          updateMediaSessionMetadata(chapter);
          updateTtsUI();
          return;
        }
      }

      // Không có MP3 -> chuyển sang giọng đọc thiết bị
      dom.audioPlayer.removeAttribute('src');
      dom.audioPlayer.load();
      showToast('Tập này chưa có MP3, chuyển sang giọng thiết bị');
    }

    startWebSpeechTts();
  }

  function startWebSpeechTts() {
    if (!('speechSynthesis' in window)) {
      showToast('Thiết bị không hỗ trợ đọc giọng nói');
      return;
    }
    buildTtsChunks();
    if (state.tts.chunks.length === 0) {
      showToast('Không có nội dung để đọc');
      return;
    }

    const viewportMid = window.innerHeight * 0.35;
    const foundIdx = state.tts.chunks.findIndex((c) => {
      const rect = c.el.getBoundingClientRect();
      return rect.bottom >= viewportMid;
    });
    state.tts.mode = 'tts';
    state.tts.chunkIndex = foundIdx >= 0 ? foundIdx : 0;
    state.tts.active = true;
    state.tts.playing = true;
    updateTtsUI();
    speakCurrentChunk();
  }

  function toggleTtsPlay() {
    if (!state.tts.active) {
      startTts();
      return;
    }
    if (state.tts.mode === 'mp3' && dom.audioPlayer) {
      if (dom.audioPlayer.paused) {
        dom.audioPlayer.play().then(() => {
          state.tts.playing = true;
          updateTtsUI();
        }).catch(() => {});
      } else {
        dom.audioPlayer.pause();
        state.tts.playing = false;
        state.audioPositions[String(state.currentChapterId)] = Math.floor(dom.audioPlayer.currentTime || 0);
        saveReadingProgress();
        updateTtsUI();
      }
      return;
    }
    if (state.tts.playing) {
      state.tts.playing = false;
      state.tts.generation++;
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
      updateTtsUI();
    } else {
      state.tts.playing = true;
      updateTtsUI();
      speakCurrentChunk();
    }
  }

  function stopTts() {
    if (state.tts.mode === 'mp3' && dom.audioPlayer && state.activeStoryId) {
      state.audioPositions[String(state.currentChapterId)] = Math.floor(dom.audioPlayer.currentTime || 0);
      saveReadingProgress();
    }
    state.tts.active = false;
    state.tts.playing = false;
    state.tts.generation++;
    state.tts.chunks = [];
    state.tts.chunkIndex = 0;
    if (dom.audioPlayer) {
      dom.audioPlayer.pause();
      dom.audioPlayer.removeAttribute('src');
      dom.audioPlayer.load();
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    clearTtsHighlight();
    if (dom.ttsBar) dom.ttsBar.hidden = true;
    if (dom.btnTts) dom.btnTts.classList.remove('is-active');
  }

  function cycleTtsRate() {
    const curIdx = TTS_RATES.indexOf(Number(state.settings.ttsRate));
    const nextRate = TTS_RATES[(curIdx + 1) % TTS_RATES.length];
    state.settings.ttsRate = nextRate;
    saveSettings();
    applySettings();
    if (state.tts.mode === 'mp3' && dom.audioPlayer) {
      dom.audioPlayer.playbackRate = nextRate;
      updateTtsUI();
      return;
    }
    if (state.tts.active && state.tts.playing) {
      speakCurrentChunk();
    } else {
      updateTtsUI();
    }
  }

  function toggleTtsAuto() {
    state.tts.autoNext = !state.tts.autoNext;
    updateTtsUI();
    showToast(state.tts.autoNext ? 'Đã bật tự động chuyển chương khi nghe' : 'Đã tắt tự động chuyển chương');
  }

  function goToAdjacentChapter(delta) {
    if (state.view !== 'reader' || !state.flatChapters.length) return;
    const currentIndex = state.flatChapters.findIndex((ch) => ch.id === state.currentChapterId);
    const targetIndex = currentIndex + delta;
    if (targetIndex < 0 || targetIndex >= state.flatChapters.length) {
      showToast(delta < 0 ? 'Đây là chương đầu tiên' : 'Đây là chương cuối cùng');
      return;
    }
    openChapter(state.flatChapters[targetIndex].id, { restoreScroll: false, smoothTop: true });
  }

  function renderReaderTocList(query = '') {
    const q = normalizeVietnamese(query.trim());
    const chapters = q
      ? state.flatChapters.filter(
          (ch) => normalizeVietnamese(ch.title).includes(q) || String(ch.id).includes(q)
        )
      : state.flatChapters;

    if (chapters.length === 0) {
      dom.tocList.innerHTML = '<li class="toc-empty">Không tìm thấy chương phù hợp.</li>';
      return;
    }

    const fragment = document.createDocumentFragment();
    for (const ch of chapters) {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'toc-item-btn';
      btn.dataset.chapterId = String(ch.id);

      const isCurrent = ch.id === state.currentChapterId;
      const isRead = state.readChapters.has(ch.id);
      if (isCurrent) btn.classList.add('is-current');
      else if (isRead) btn.classList.add('is-read');

      const titleSpan = document.createElement('span');
      titleSpan.textContent = ch.title;

      const statusSpan = document.createElement('span');
      statusSpan.className = 'toc-item-status';
      statusSpan.textContent = isCurrent ? 'Đang đọc' : isRead ? '✓' : '';

      btn.appendChild(titleSpan);
      btn.appendChild(statusSpan);
      li.appendChild(btn);
      fragment.appendChild(li);
    }

    dom.tocList.innerHTML = '';
    dom.tocList.appendChild(fragment);
  }

  /* ========================================================================
     Drawers, Bottom Sheet & Scroll/Swipe
     ======================================================================== */
  function openTocDrawer() {
    closeSettingsSheet();
    dom.backdrop.hidden = false;
    requestAnimationFrame(() => {
      dom.backdrop.classList.add('is-open');
      dom.tocDrawer.classList.add('is-open');
      dom.tocDrawer.setAttribute('aria-hidden', 'false');
    });
    const activeItem = dom.tocList.querySelector('.is-current');
    if (activeItem) {
      setTimeout(() => activeItem.scrollIntoView({ block: 'center', behavior: 'smooth' }), 150);
    }
  }

  function closeTocDrawer() {
    dom.tocDrawer.classList.remove('is-open');
    dom.tocDrawer.setAttribute('aria-hidden', 'true');
    hideBackdropIfIdle();
  }

  function openSettingsSheet() {
    closeTocDrawer();
    dom.backdrop.hidden = false;
    requestAnimationFrame(() => {
      dom.backdrop.classList.add('is-open');
      dom.settingsSheet.classList.add('is-open');
      dom.settingsSheet.setAttribute('aria-hidden', 'false');
    });
  }

  function closeSettingsSheet() {
    dom.settingsSheet.classList.remove('is-open');
    dom.settingsSheet.setAttribute('aria-hidden', 'true');
    hideBackdropIfIdle();
  }

  function hideBackdropIfIdle() {
    if (!dom.tocDrawer.classList.contains('is-open') && !dom.settingsSheet.classList.contains('is-open')) {
      dom.backdrop.classList.remove('is-open');
      setTimeout(() => {
        if (!dom.tocDrawer.classList.contains('is-open') && !dom.settingsSheet.classList.contains('is-open')) {
          dom.backdrop.hidden = true;
        }
      }, 260);
    }
  }

  function updateReadingProgressBar() {
    if (state.view !== 'reader') return;
    const doc = document.documentElement;
    const maxScroll = doc.scrollHeight - window.innerHeight;
    if (maxScroll <= 0) {
      dom.progressBar.style.width = '100%';
      return;
    }
    const percent = clamp((window.scrollY / maxScroll) * 100, 0, 100);
    dom.progressBar.style.width = `${percent.toFixed(1)}%`;
  }

  function onScroll() {
    if (state.view !== 'reader') return;
    if (!isScrollTickScheduled) {
      isScrollTickScheduled = true;
      requestAnimationFrame(() => {
        updateReadingProgressBar();
        isScrollTickScheduled = false;
      });
    }
    if (state.isRestoringScroll) return;
    if (state.tts.active && state.tts.mode === 'mp3') {
      state.tts.autoScrollSuppressUntil = Date.now() + 5000;
    }
    clearTimeout(scrollSaveTimer);
    scrollSaveTimer = setTimeout(() => {
      saveReadingProgress();
    }, 180);
  }

  function initSwipeNavigation() {
    let startX = 0;
    let startY = 0;
    let startTime = 0;
    let isTracking = false;

    dom.readerTapZone.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches.length !== 1) return;
        if (e.target && e.target.closest('pre, code, a, button')) return;
        startX = e.touches[0].clientX;
        startY = e.touches[0].clientY;
        startTime = Date.now();
        isTracking = true;
      },
      { passive: true }
    );

    dom.readerTapZone.addEventListener(
      'touchend',
      (e) => {
        if (!isTracking || e.changedTouches.length !== 1) return;
        isTracking = false;
        const dx = e.changedTouches[0].clientX - startX;
        const dy = e.changedTouches[0].clientY - startY;
        const elapsed = Date.now() - startTime;
        if (elapsed < 450 && Math.abs(dx) > 75 && Math.abs(dy) < 55) {
          goToAdjacentChapter(dx < 0 ? 1 : -1);
        }
      },
      { passive: true }
    );
  }

  /* ========================================================================
     Backup Export / Import (.json)
     ======================================================================== */
  function exportBackup() {
    saveReadingProgress();
    const payload = {
      exportedAt: new Date().toISOString(),
      currentBookId: state.activeStoryId,
      progressByBook: state.progressByBook,
      readerSettings: state.settings
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `story-reader-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('Đã xuất file backup tiến độ (.json)');
  }

  function importBackupFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result || '{}'));
        if (typeof data !== 'object' || data === null) throw new Error('Invalid');

        if (data.readerSettings) {
          state.settings = {
            theme: ['light', 'sepia', 'dark'].includes(data.readerSettings.theme)
              ? data.readerSettings.theme
              : state.settings.theme,
            fontSize: clamp(Number(data.readerSettings.fontSize) || state.settings.fontSize, 16, 26),
            lineHeight: [1.5, 1.7, 1.9].includes(Number(data.readerSettings.lineHeight))
              ? Number(data.readerSettings.lineHeight)
              : state.settings.lineHeight,
            fontFamily: ['sans', 'serif'].includes(data.readerSettings.fontFamily)
              ? data.readerSettings.fontFamily
              : state.settings.fontFamily
          };
          saveSettings();
          applySettings();
        }

        if (data.progressByBook && typeof data.progressByBook === 'object') {
          state.progressByBook = data.progressByBook;
        } else if (data.lastChapterId) {
          const targetId = state.activeStoryId || 'nhan-gian-troc-quy';
          state.progressByBook[targetId] = {
            lastChapterId: Number(data.lastChapterId) || 1,
            scrollPositions: data.scrollPositions || {},
            readChapters: Array.isArray(data.readChapters) ? data.readChapters : []
          };
        }

        localStorage.setItem(STORAGE_KEYS.PROGRESS_BY_BOOK, JSON.stringify(state.progressByBook));
        renderDashboard(dom.dashSearch.value);
        if (state.view === 'detail' && state.activeStoryId) {
          openStoryDetail(state.activeStoryId);
        }
        showToast('Đã khôi phục tiến độ đọc thành công');
      } catch {
        showToast('File backup không hợp lệ');
      }
    };
    reader.readAsText(file);
  }

  /* ========================================================================
     Service Worker & Events
     ======================================================================== */
  async function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    try {
      const reg = await navigator.serviceWorker.register('./sw.js');
      state.swRegistration = reg;
    } catch {
      // Ignore if blocked
    }
  }

  function bindEvents() {
    // Dashboard events
    dom.dashSearch.addEventListener('input', (e) => renderDashboard(e.target.value));
    dom.btnDashSync.addEventListener('click', () => syncLibraryInBackground(true));
    dom.btnDashSettings.addEventListener('click', openSettingsSheet);
    dom.dashboardGrid.addEventListener('click', (e) => {
      const card = e.target.closest('.story-card');
      if (!card) return;
      openStoryDetail(card.dataset.storyId);
    });

    // Detail events
    dom.btnDetailBack.addEventListener('click', () => {
      renderDashboard(dom.dashSearch.value);
      switchView('dashboard');
    });
    dom.btnDetailSettings.addEventListener('click', openSettingsSheet);
    dom.btnDetailRead.addEventListener('click', () => {
      startReadingChapter(state.currentChapterId, { restoreScroll: true });
    });
    dom.btnDetailDownload.addEventListener('click', () => {
      if (state.activeStoryId) {
        downloadStoryChaptersOffline(state.activeStoryId, false);
      }
    });
    dom.detailChapterSearch.addEventListener('input', (e) => renderDetailChapterList(e.target.value));
    dom.detailChapterList.addEventListener('click', (e) => {
      const btn = e.target.closest('.toc-item-btn');
      if (!btn) return;
      const chapterId = Number(btn.dataset.chapterId);
      startReadingChapter(chapterId, { restoreScroll: false, smoothTop: false });
    });

    // Reader events
    dom.btnReaderBack.addEventListener('click', () => {
      saveReadingProgress();
      openStoryDetail(state.activeStoryId);
    });
    dom.btnToc.addEventListener('click', openTocDrawer);
    dom.btnCloseToc.addEventListener('click', closeTocDrawer);
    dom.btnTocToDetail.addEventListener('click', () => {
      saveReadingProgress();
      openStoryDetail(state.activeStoryId);
    });
    dom.btnResumeReading.addEventListener('click', () => {
      closeTocDrawer();
      openChapter(state.currentChapterId, { restoreScroll: true });
    });
    dom.tocSearch.addEventListener('input', (e) => renderReaderTocList(e.target.value));
    dom.tocList.addEventListener('click', (e) => {
      const btn = e.target.closest('.toc-item-btn');
      if (!btn) return;
      const chapterId = Number(btn.dataset.chapterId);
      closeTocDrawer();
      openChapter(chapterId, { restoreScroll: false, smoothTop: false });
    });

    dom.btnSettings.addEventListener('click', openSettingsSheet);
    dom.btnTts.addEventListener('click', () => {
      if (state.tts.active) {
        toggleTtsPlay();
      } else {
        startTts();
      }
    });
    dom.btnTtsPlay.addEventListener('click', toggleTtsPlay);
    dom.btnTtsBack15.addEventListener('click', () => {
      seekAudioBy(-15);
      syncTextHighlightToAudioTime(dom.audioPlayer.currentTime || 0, dom.audioPlayer.duration || 0, true);
    });
    dom.btnTtsFwd15.addEventListener('click', () => {
      seekAudioBy(15);
      syncTextHighlightToAudioTime(dom.audioPlayer.currentTime || 0, dom.audioPlayer.duration || 0, true);
    });
    dom.ttsSeek.addEventListener('input', () => {
      if (state.tts.mode === 'mp3' && dom.audioPlayer) {
        dom.audioPlayer.currentTime = Number(dom.ttsSeek.value || 0);
        updateTtsUI();
        syncTextHighlightToAudioTime(dom.audioPlayer.currentTime || 0, dom.audioPlayer.duration || 0, true);
      }
    });
    if (dom.audioPlayer) {
      let lastAudioSave = 0;
      dom.audioPlayer.addEventListener('timeupdate', () => {
        if (state.tts.mode !== 'mp3' || !state.tts.active) return;
        updateTtsUI();
        syncTextHighlightToAudioTime(dom.audioPlayer.currentTime || 0, dom.audioPlayer.duration || 0, false);
        const now = Date.now();
        if (now - lastAudioSave > 3000) {
          lastAudioSave = now;
          state.audioPositions[String(state.currentChapterId)] = Math.floor(dom.audioPlayer.currentTime || 0);
          saveReadingProgress();
        }
      });
      dom.audioPlayer.addEventListener('ended', () => {
        state.audioPositions[String(state.currentChapterId)] = 0;
        saveReadingProgress();
        if (state.tts.autoNext) {
          const curIdx = state.flatChapters.findIndex((c) => c.id === state.currentChapterId);
          if (curIdx >= 0 && curIdx < state.flatChapters.length - 1) {
            openChapter(state.flatChapters[curIdx + 1].id, { restoreScroll: false, smoothTop: true, continueTts: true });
            return;
          }
        }
        state.tts.playing = false;
        updateTtsUI();
      });
    }
    dom.btnSaveAudioUrl.addEventListener('click', () => {
      state.settings.audioBaseUrl = (dom.inputAudioBaseUrl.value || '').trim().replace(/\/+$/, '');
      saveSettings();
      applySettings();
      showToast('Đã lưu link nguồn Audio Cloudflare R2');
    });
    dom.btnTtsRate.addEventListener('click', cycleTtsRate);
    dom.btnTtsAuto.addEventListener('click', toggleTtsAuto);
    dom.btnTtsClose.addEventListener('click', stopTts);
    if ('speechSynthesis' in window) {
      window.speechSynthesis.addEventListener('voiceschanged', () => {
        state.tts.voice = pickVietnameseVoice();
      });
    }
    dom.btnCloseSettings.addEventListener('click', closeSettingsSheet);
    dom.backdrop.addEventListener('click', () => {
      closeTocDrawer();
      closeSettingsSheet();
    });

    dom.btnPrev.addEventListener('click', () => goToAdjacentChapter(-1));
    dom.btnNext.addEventListener('click', () => goToAdjacentChapter(1));
    dom.btnEndPrev.addEventListener('click', () => goToAdjacentChapter(-1));
    dom.btnEndNext.addEventListener('click', () => goToAdjacentChapter(1));

    dom.readerTapZone.addEventListener('click', (e) => {
      if (e.target.closest('a, button, input, .chapter-end-nav')) return;
      const selection = window.getSelection ? window.getSelection().toString() : '';
      if (selection && selection.length > 0) return;
      dom.body.classList.toggle('chrome-hidden');
    });

    // Settings controls
    dom.themeButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        state.settings.theme = btn.dataset.theme;
        applySettings();
        saveSettings();
      });
    });
    dom.btnFontDec.addEventListener('click', () => {
      state.settings.fontSize = clamp(state.settings.fontSize - 1, 16, 26);
      applySettings();
      saveSettings();
    });
    dom.btnFontInc.addEventListener('click', () => {
      state.settings.fontSize = clamp(state.settings.fontSize + 1, 16, 26);
      applySettings();
      saveSettings();
    });
    dom.lineHeightButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        state.settings.lineHeight = Number(btn.dataset.lineHeight);
        applySettings();
        saveSettings();
      });
    });
    dom.fontButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        state.settings.fontFamily = btn.dataset.font;
        applySettings();
        saveSettings();
      });
    });

    dom.btnCheckUpdate.addEventListener('click', () => syncLibraryInBackground(true));
    dom.btnExportBackup.addEventListener('click', exportBackup);
    dom.btnImportBackup.addEventListener('click', () => dom.inputImportBackup.click());
    dom.inputImportBackup.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      importBackupFile(file);
      e.target.value = '';
    });

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('pagehide', saveReadingProgress);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        saveReadingProgress();
      }
    });

    document.addEventListener('keydown', (e) => {
      if (state.view !== 'reader' || e.target.tagName === 'INPUT') return;
      if (e.key === 'ArrowLeft') goToAdjacentChapter(-1);
      if (e.key === 'ArrowRight') goToAdjacentChapter(1);
    });

    initSwipeNavigation();
  }

  async function init() {
    loadPersistedState();
    applySettings();
    bindEvents();
    registerServiceWorker();
    await initAppData();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
