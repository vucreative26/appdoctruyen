(() => {
  'use strict';

  const STORAGE_KEYS = {
    CURRENT_BOOK_ID: 'story_pwa_currentBookId',
    PROGRESS_BY_BOOK: 'story_pwa_progressByBook',
    // Legacy single-book keys (tự động di cư sang PROGRESS_BY_BOOK)
    LAST_CHAPTER: 'story_pwa_lastChapterId',
    SCROLL_POS: 'story_pwa_scrollPosition',
    SCROLL_MAP: 'story_pwa_scrollPositions',
    READ_CHAPTERS: 'story_pwa_readChapters',
    SETTINGS: 'story_pwa_readerSettings'
  };

  const IDB_CONFIG = {
    DB_NAME: 'storyReaderDB',
    DB_VERSION: 1,
    STORE_NAME: 'books',
    LIBRARY_KEY: 'libraryCatalog',
    LEGACY_BOOK_KEY: 'currentBook'
  };

  const DEFAULT_SETTINGS = {
    theme: 'light',
    fontSize: 19,
    lineHeight: 1.7,
    fontFamily: 'sans'
  };

  const THEME_COLORS = {
    light: '#FFFFFF',
    sepia: '#F8F1E3',
    dark: '#121212'
  };

  const state = {
    library: null, // { libraryTitle, books: [{ id, title, author, totalChapters, file }] }
    currentBookId: null,
    book: null, // Active book payload { bookTitle, author, chapters }
    offlineBookIds: new Set(),
    progressByBook: {}, // { [bookId]: { lastChapterId, scrollPositions: {}, readChapters: [] } }
    currentChapterId: 1,
    readChapters: new Set(),
    scrollPositions: {},
    settings: { ...DEFAULT_SETTINGS },
    swRegistration: null,
    isRestoringScroll: false
  };

  const dom = {
    body: document.body,
    metaThemeColor: document.getElementById('meta-theme-color'),
    topBookTitle: document.getElementById('top-book-title'),
    topChapterTitle: document.getElementById('top-chapter-title'),
    offlineBadge: document.getElementById('offline-badge'),
    offlineBadgeText: document.getElementById('offline-badge-text'),
    progressBar: document.getElementById('reading-progress-bar'),

    readerContainer: document.getElementById('reader-container'),
    readerTapZone: document.getElementById('reader-tap-zone'),
    chapterContent: document.getElementById('chapter-content'),
    chapterEndNav: document.getElementById('chapter-end-nav'),
    chapterEndLabel: document.getElementById('chapter-end-label'),
    btnEndPrev: document.getElementById('btn-end-prev'),
    btnEndNext: document.getElementById('btn-end-next'),

    btnTopToc: document.getElementById('btn-top-toc'),
    btnTopLibrary: document.getElementById('btn-top-library'),
    btnPrev: document.getElementById('btn-prev'),
    btnToc: document.getElementById('btn-toc'),
    btnSettings: document.getElementById('btn-settings'),
    btnNext: document.getElementById('btn-next'),

    backdrop: document.getElementById('backdrop'),
    tocDrawer: document.getElementById('toc-drawer'),
    btnCloseToc: document.getElementById('btn-close-toc'),
    tocBookTitle: document.getElementById('toc-book-title'),
    tocBookMeta: document.getElementById('toc-book-meta'),
    tocOfflineStatus: document.getElementById('toc-offline-status'),
    btnResumeReading: document.getElementById('btn-resume-reading'),
    btnOpenLibraryFromToc: document.getElementById('btn-open-library-from-toc'),
    tocSearch: document.getElementById('toc-search'),
    tocList: document.getElementById('toc-list'),

    libraryDrawer: document.getElementById('library-drawer'),
    btnCloseLibrary: document.getElementById('btn-close-library'),
    libraryMeta: document.getElementById('library-meta'),
    btnSyncLibrary: document.getElementById('btn-sync-library'),
    libraryList: document.getElementById('library-list'),

    settingsSheet: document.getElementById('settings-sheet'),
    btnCloseSettings: document.getElementById('btn-close-settings'),
    themeButtons: document.querySelectorAll('.theme-btn'),
    btnFontDec: document.getElementById('btn-font-dec'),
    btnFontInc: document.getElementById('btn-font-inc'),
    fontSizeValue: document.getElementById('font-size-value'),
    lineHeightButtons: document.querySelectorAll('[data-line-height]'),
    fontButtons: document.querySelectorAll('[data-font]'),

    btnCheckUpdate: document.getElementById('btn-check-update'),
    btnExportBackup: document.getElementById('btn-export-backup'),
    btnImportBackup: document.getElementById('btn-import-backup'),
    inputImportBackup: document.getElementById('input-import-backup'),
    toast: document.getElementById('toast')
  };

  let toastTimer = null;
  let scrollSaveTimer = null;
  let isScrollTickScheduled = false;

  /* ========================================================================
     IndexedDB Helpers (Lưu trữ tủ sách & toàn bộ truyện offline)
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
        const store = tx.objectStore(IDB_CONFIG.STORE_NAME);
        const req = store.get(key);
        req.onsuccess = () => resolve(req.result || null);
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
        const store = tx.objectStore(IDB_CONFIG.STORE_NAME);
        const req = store.put(value, key);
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
        const store = tx.objectStore(IDB_CONFIG.STORE_NAME);
        const req = store.getAllKeys();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
      });
    } catch {
      return [];
    }
  }

  function bookStorageKey(bookId) {
    return `book:${bookId}`;
  }

  /* ========================================================================
     UI Feedback & Offline Status
     ======================================================================== */
  function showToast(message, duration = 2600) {
    dom.toast.textContent = message;
    dom.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      dom.toast.hidden = true;
    }, duration);
  }

  function setOfflineStatus(mode, text) {
    dom.offlineBadge.classList.remove('is-loading', 'is-ready', 'is-error');
    dom.offlineBadge.classList.add(`is-${mode}`);
    dom.offlineBadgeText.textContent = text;
    dom.tocOfflineStatus.textContent = text;
  }

  /* ========================================================================
     LocalStorage State Management (Tách riêng tiến độ cho từng bộ truyện)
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
            : DEFAULT_SETTINGS.fontFamily
        };
      }

      state.currentBookId = localStorage.getItem(STORAGE_KEYS.CURRENT_BOOK_ID) || null;

      const savedProgressMap = JSON.parse(localStorage.getItem(STORAGE_KEYS.PROGRESS_BY_BOOK) || '{}');
      if (savedProgressMap && typeof savedProgressMap === 'object') {
        state.progressByBook = savedProgressMap;
      }

      // Di cư dữ liệu bản 1 truyện sang cấu trúc nhiều truyện nếu có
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
      // Bỏ qua lỗi parse nếu localStorage bị hỏng
    }
  }

  function loadBookProgressIntoState(bookId) {
    const entry = state.progressByBook[bookId] || {};
    state.currentChapterId =
      Number.isInteger(Number(entry.lastChapterId)) && Number(entry.lastChapterId) >= 1
        ? Number(entry.lastChapterId)
        : 1;
    state.scrollPositions =
      entry.scrollPositions && typeof entry.scrollPositions === 'object' ? { ...entry.scrollPositions } : {};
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
    if (!state.currentBookId) return;
    const scrollY = Math.max(0, Math.round(window.scrollY || window.pageYOffset || 0));
    state.scrollPositions[String(state.currentChapterId)] = scrollY;

    state.progressByBook[state.currentBookId] = {
      lastChapterId: state.currentChapterId,
      scrollPositions: state.scrollPositions,
      readChapters: [...state.readChapters]
    };

    localStorage.setItem(STORAGE_KEYS.CURRENT_BOOK_ID, state.currentBookId);
    localStorage.setItem(STORAGE_KEYS.PROGRESS_BY_BOOK, JSON.stringify(state.progressByBook));
    // Giữ tương thích ngược
    localStorage.setItem(STORAGE_KEYS.LAST_CHAPTER, String(state.currentChapterId));
    localStorage.setItem(STORAGE_KEYS.SCROLL_POS, String(scrollY));
  }

  /* ========================================================================
     Apply Settings & Theme
     ======================================================================== */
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

    dom.themeButtons.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.theme === theme);
    });

    dom.lineHeightButtons.forEach((btn) => {
      btn.classList.toggle('is-active', Number(btn.dataset.lineHeight) === lineHeight);
    });

    dom.fontButtons.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.font === fontFamily);
    });
  }

  /* ========================================================================
     Library & Book Sync (100% Offline-First)
     ======================================================================== */
  async function fetchJson(url, bypassCache = false) {
    const targetUrl = bypassCache ? `${url}${url.includes('?') ? '&' : '?'}t=${Date.now()}` : url;
    const response = await fetch(targetUrl, { cache: bypassCache ? 'no-store' : 'default' });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    return response.json();
  }

  async function refreshOfflineBookSet() {
    const keys = await idbGetAllKeys();
    const ids = new Set();
    for (const k of keys) {
      if (typeof k === 'string' && k.startsWith('book:')) {
        ids.add(k.slice(5));
      }
    }
    state.offlineBookIds = ids;
  }

  async function ensureOfflineReady(count, total) {
    const bookCount = state.library ? state.library.books.length : 1;
    const offlineCount = state.offlineBookIds.size;
    const label =
      bookCount > 1
        ? `Sẵn sàng offline (${offlineCount}/${bookCount} truyện)`
        : `Sẵn sàng đọc offline (${count}/${total} chương)`;

    if (!('serviceWorker' in navigator)) {
      setOfflineStatus('ready', label);
      return;
    }

    try {
      const readyPromise = navigator.serviceWorker.ready;
      const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => reject(new Error('SW timeout')), 8000)
      );
      const reg = await Promise.race([readyPromise, timeoutPromise]);
      if (reg && reg.active) {
        setOfflineStatus('ready', label);
      } else {
        setOfflineStatus('error', 'Chưa kích hoạt được bộ nhớ offline');
      }
    } catch {
      if (navigator.serviceWorker.controller) {
        setOfflineStatus('ready', label);
      } else {
        setOfflineStatus('error', 'Đang chờ bộ nhớ offline (cần mạng lần đầu)');
      }
    }
  }

  async function syncAllLibraryBooks(bypassCache = false) {
    if (!state.library || !Array.isArray(state.library.books)) return;
    const books = state.library.books;
    let synced = 0;

    for (let i = 0; i < books.length; i++) {
      const meta = books[i];
      if (!bypassCache && state.offlineBookIds.has(meta.id)) {
        synced++;
        continue;
      }
      setOfflineStatus('loading', `Đang tải offline (${i + 1}/${books.length} truyện)...`);
      try {
        const data = await fetchJson(meta.file, bypassCache);
        if (data && Array.isArray(data.chapters)) {
          await idbPut(bookStorageKey(meta.id), data);
          state.offlineBookIds.add(meta.id);
          synced++;
          if (meta.id === state.currentBookId) {
            state.book = data;
            renderBookMetadata();
            openChapter(state.currentChapterId, { restoreScroll: true });
          }
        }
      } catch {
        // Nếu đang offline thì giữ bản cũ trong IndexedDB
      }
    }

    renderLibraryList();
    if (state.book) {
      await ensureOfflineReady(state.book.chapters.length, state.book.totalChapters || state.book.chapters.length);
    }
    return synced;
  }

  async function initBookData() {
    setOfflineStatus('loading', 'Đang tải dữ liệu offline...');
    await refreshOfflineBookSet();

    // 1. Đọc danh sách Tủ sách từ IndexedDB trước (để mở app khi offline ngay lập tức)
    let catalog = await idbGet(IDB_CONFIG.LIBRARY_KEY);
    if (!catalog || !Array.isArray(catalog.books) || catalog.books.length === 0) {
      try {
        catalog = await fetchJson('./data/library.json', false);
        if (catalog && Array.isArray(catalog.books)) {
          await idbPut(IDB_CONFIG.LIBRARY_KEY, catalog);
        }
      } catch {
        // Fallback nếu không có library.json
        const legacyBook = await idbGet(IDB_CONFIG.LEGACY_BOOK_KEY);
        if (legacyBook && Array.isArray(legacyBook.chapters)) {
          catalog = {
            libraryTitle: 'Tủ Sách Offline',
            books: [
              {
                id: 'nhan-gian-troc-quy',
                title: legacyBook.bookTitle || 'Truyện Offline',
                author: legacyBook.author || 'Tác giả',
                totalChapters: legacyBook.chapters.length,
                file: './data/book.json'
              }
            ]
          };
          await idbPut(bookStorageKey('nhan-gian-troc-quy'), legacyBook);
          await idbPut(IDB_CONFIG.LIBRARY_KEY, catalog);
          state.offlineBookIds.add('nhan-gian-troc-quy');
        }
      }
    }

    if (!catalog || !Array.isArray(catalog.books) || catalog.books.length === 0) {
      setOfflineStatus('error', 'Không thể tải dữ liệu truyện');
      dom.chapterContent.innerHTML = `
        <div class="toc-empty">
          <p>Không thể tải dữ liệu truyện. Vui lòng kiểm tra kết nối mạng ở lần mở đầu tiên.</p>
        </div>
      `;
      return;
    }

    state.library = catalog;
    const validIds = new Set(catalog.books.map((b) => b.id));
    if (!state.currentBookId || !validIds.has(state.currentBookId)) {
      state.currentBookId = catalog.books[0].id;
    }

    await openBook(state.currentBookId, { restoreScroll: true });
    renderLibraryList();

    // 2. Tự động đồng bộ các truyện còn lại trong tủ sách để đọc offline 100%
    if (navigator.onLine !== false) {
      // Kiểm tra ngầm catalog mới nhất nếu có mạng
      fetchJson('./data/library.json', false)
        .then(async (freshCatalog) => {
          if (freshCatalog && Array.isArray(freshCatalog.books)) {
            state.library = freshCatalog;
            await idbPut(IDB_CONFIG.LIBRARY_KEY, freshCatalog);
            await syncAllLibraryBooks(false);
          }
        })
        .catch(() => {});
    }
  }

  async function openBook(bookId, options = {}) {
    if (!state.library) return;
    const meta = state.library.books.find((b) => b.id === bookId) || state.library.books[0];
    if (!meta) return;

    state.currentBookId = meta.id;
    loadBookProgressIntoState(meta.id);
    localStorage.setItem(STORAGE_KEYS.CURRENT_BOOK_ID, meta.id);

    let bookData = await idbGet(bookStorageKey(meta.id));
    if (!bookData || !Array.isArray(bookData.chapters) || bookData.chapters.length === 0) {
      setOfflineStatus('loading', `Đang tải ${meta.title}...`);
      try {
        bookData = await fetchJson(meta.file, false);
        if (bookData && Array.isArray(bookData.chapters)) {
          await idbPut(bookStorageKey(meta.id), bookData);
          state.offlineBookIds.add(meta.id);
        }
      } catch {
        setOfflineStatus('error', 'Truyện chưa được tải offline');
        showToast('Bộ truyện này chưa có trong bộ nhớ offline, cần mạng để tải lần đầu');
        return;
      }
    }

    state.book = bookData;
    renderBookMetadata();
    openChapter(state.currentChapterId, { restoreScroll: Boolean(options.restoreScroll), smoothTop: false });
    renderLibraryList();
    await ensureOfflineReady(bookData.chapters.length, bookData.totalChapters || bookData.chapters.length);
  }

  async function checkAndReloadData(forceAll = false) {
    dom.btnCheckUpdate.disabled = true;
    dom.btnSyncLibrary.disabled = true;
    dom.btnCheckUpdate.textContent = 'Đang kiểm tra cập nhật...';
    dom.btnSyncLibrary.textContent = 'Đang tải & đồng bộ...';
    setOfflineStatus('loading', 'Đang cập nhật dữ liệu offline...');

    try {
      if (state.swRegistration) {
        await state.swRegistration.update();
      }
      const freshCatalog = await fetchJson('./data/library.json', true);
      if (freshCatalog && Array.isArray(freshCatalog.books)) {
        state.library = freshCatalog;
        await idbPut(IDB_CONFIG.LIBRARY_KEY, freshCatalog);
      }

      if (forceAll) {
        await syncAllLibraryBooks(true);
        showToast(`Đã đồng bộ offline ${state.offlineBookIds.size} bộ truyện`);
      } else {
        const meta = state.library.books.find((b) => b.id === state.currentBookId);
        if (meta) {
          const updatedBook = await fetchJson(meta.file, true);
          if (updatedBook && Array.isArray(updatedBook.chapters)) {
            state.book = updatedBook;
            await idbPut(bookStorageKey(meta.id), updatedBook);
            state.offlineBookIds.add(meta.id);
            renderBookMetadata();
            openChapter(state.currentChapterId, { restoreScroll: true });
            renderLibraryList();
            showToast(`Đã cập nhật "${meta.title}" (${updatedBook.chapters.length} chương)`);
          }
        }
      }

      if (state.book) {
        await ensureOfflineReady(state.book.chapters.length, state.book.totalChapters || state.book.chapters.length);
      }
    } catch {
      if (state.book) {
        await ensureOfflineReady(state.book.chapters.length, state.book.totalChapters || state.book.chapters.length);
      } else {
        setOfflineStatus('error', 'Lỗi cập nhật dữ liệu');
      }
      showToast('Không thể kết nối máy chủ để cập nhật');
    } finally {
      dom.btnCheckUpdate.disabled = false;
      dom.btnSyncLibrary.disabled = false;
      dom.btnCheckUpdate.textContent = 'Kiểm tra cập nhật / Tải lại dữ liệu';
      dom.btnSyncLibrary.textContent = 'Tải toàn bộ truyện offline / Cập nhật';
    }
  }

  /* ========================================================================
     Render Book, TOC & Library List
     ======================================================================== */
  function renderBookMetadata() {
    if (!state.book) return;
    const total = state.book.chapters.length;
    dom.topBookTitle.textContent = state.book.bookTitle || 'Đọc Truyện';
    dom.tocBookTitle.textContent = state.book.bookTitle || 'Đọc Truyện';
    dom.tocBookMeta.textContent = `${state.book.author || 'Tác giả'} • ${total} chương`;
    document.title = state.book.bookTitle || 'Đọc Truyện Offline';
  }

  function renderLibraryList() {
    if (!state.library || !Array.isArray(state.library.books)) return;
    const books = state.library.books;
    dom.libraryMeta.textContent = `${books.length} bộ truyện • ${state.offlineBookIds.size} đã lưu offline`;

    const fragment = document.createDocumentFragment();
    for (const b of books) {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'library-card';
      if (b.id === state.currentBookId) {
        btn.classList.add('is-active');
      }
      btn.dataset.bookId = b.id;

      const titleDiv = document.createElement('div');
      titleDiv.className = 'library-card-title';
      titleDiv.textContent = b.title;

      const metaDiv = document.createElement('div');
      metaDiv.className = 'library-card-meta';
      metaDiv.textContent = `${b.author || 'Tác giả'} • ${b.totalChapters || '?'} chương`;

      const footerDiv = document.createElement('div');
      footerDiv.className = 'library-card-footer';

      const progressSpan = document.createElement('span');
      progressSpan.className = 'library-card-progress';
      const prog = state.progressByBook[b.id];
      progressSpan.textContent =
        prog && prog.lastChapterId ? `Đang đọc: Chương ${prog.lastChapterId}` : 'Chưa đọc';

      const offlineSpan = document.createElement('span');
      const isCached = state.offlineBookIds.has(b.id);
      offlineSpan.className = isCached ? 'library-card-offline' : 'library-card-offline is-pending';
      offlineSpan.textContent = isCached ? '✓ Đã lưu offline' : 'Chưa tải';

      footerDiv.appendChild(progressSpan);
      footerDiv.appendChild(offlineSpan);

      btn.appendChild(titleDiv);
      btn.appendChild(metaDiv);
      btn.appendChild(footerDiv);
      li.appendChild(btn);
      fragment.appendChild(li);
    }

    dom.libraryList.innerHTML = '';
    dom.libraryList.appendChild(fragment);
  }

  function getChapterIndexById(chapterId) {
    if (!state.book || !state.book.chapters.length) return -1;
    const idx = state.book.chapters.findIndex((ch) => ch.id === chapterId);
    return idx >= 0 ? idx : 0;
  }

  function openChapter(chapterId, options = {}) {
    if (!state.book || !state.book.chapters.length) return;
    const { restoreScroll = false, smoothTop = false } = options;

    const index = getChapterIndexById(chapterId);
    const chapter = state.book.chapters[index];
    if (!chapter) return;

    state.currentChapterId = chapter.id;
    state.readChapters.add(chapter.id);

    dom.topChapterTitle.textContent = chapter.title;
    dom.btnResumeReading.textContent = `Đọc tiếp Chương ${chapter.id}`;

    const renderedHtml =
      typeof window.marked !== 'undefined' && typeof window.marked.parse === 'function'
        ? window.marked.parse(chapter.content || '')
        : `<p>${escapeHtml(chapter.content || '')}</p>`;

    dom.chapterContent.innerHTML = renderedHtml;

    const hasPrev = index > 0;
    const hasNext = index < state.book.chapters.length - 1;
    dom.btnPrev.disabled = !hasPrev;
    dom.btnNext.disabled = !hasNext;
    dom.btnEndPrev.disabled = !hasPrev;
    dom.btnEndNext.disabled = !hasNext;

    dom.chapterEndLabel.textContent = `Kết thúc ${chapter.title} (${index + 1}/${state.book.chapters.length})`;
    dom.chapterEndNav.hidden = false;

    renderTocList(dom.tocSearch.value);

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
    renderLibraryList();
  }

  function goToAdjacentChapter(delta) {
    if (!state.book || !state.book.chapters.length) return;
    const currentIndex = getChapterIndexById(state.currentChapterId);
    const targetIndex = currentIndex + delta;
    if (targetIndex < 0 || targetIndex >= state.book.chapters.length) {
      showToast(delta < 0 ? 'Đây là chương đầu tiên' : 'Đây là chương cuối cùng');
      return;
    }
    openChapter(state.book.chapters[targetIndex].id, { restoreScroll: false, smoothTop: true });
  }

  function normalizeVietnamese(str) {
    return (str || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd');
  }

  function renderTocList(query = '') {
    if (!state.book) return;
    const q = normalizeVietnamese(query.trim());
    const chapters = state.book.chapters;

    const filtered = q
      ? chapters.filter((ch) => {
          const titleNorm = normalizeVietnamese(ch.title);
          const idStr = String(ch.id);
          return titleNorm.includes(q) || idStr.includes(q);
        })
      : chapters;

    if (filtered.length === 0) {
      dom.tocList.innerHTML = '<li class="toc-empty">Không tìm thấy chương phù hợp.</li>';
      return;
    }

    const fragment = document.createDocumentFragment();
    for (const ch of filtered) {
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
      if (isCurrent) {
        statusSpan.textContent = 'Đang đọc';
      } else if (isRead) {
        statusSpan.textContent = '✓';
      }

      btn.appendChild(titleSpan);
      btn.appendChild(statusSpan);
      li.appendChild(btn);
      fragment.appendChild(li);
    }

    dom.tocList.innerHTML = '';
    dom.tocList.appendChild(fragment);
  }

  /* ========================================================================
     Drawers, Bottom Sheet & Focus Reading Mode
     ======================================================================== */
  function openTocDrawer() {
    closeLibraryDrawer();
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

  function openLibraryDrawer() {
    closeTocDrawer();
    closeSettingsSheet();
    renderLibraryList();
    dom.backdrop.hidden = false;
    requestAnimationFrame(() => {
      dom.backdrop.classList.add('is-open');
      dom.libraryDrawer.classList.add('is-open');
      dom.libraryDrawer.setAttribute('aria-hidden', 'false');
    });
  }

  function closeLibraryDrawer() {
    dom.libraryDrawer.classList.remove('is-open');
    dom.libraryDrawer.setAttribute('aria-hidden', 'true');
    hideBackdropIfIdle();
  }

  function openSettingsSheet() {
    closeTocDrawer();
    closeLibraryDrawer();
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
    const tocOpen = dom.tocDrawer.classList.contains('is-open');
    const libOpen = dom.libraryDrawer.classList.contains('is-open');
    const sheetOpen = dom.settingsSheet.classList.contains('is-open');
    if (!tocOpen && !libOpen && !sheetOpen) {
      dom.backdrop.classList.remove('is-open');
      setTimeout(() => {
        if (
          !dom.tocDrawer.classList.contains('is-open') &&
          !dom.libraryDrawer.classList.contains('is-open') &&
          !dom.settingsSheet.classList.contains('is-open')
        ) {
          dom.backdrop.hidden = true;
        }
      }, 260);
    }
  }

  function toggleChrome() {
    dom.body.classList.toggle('chrome-hidden');
  }

  /* ========================================================================
     Scroll Tracking & Swipe Gesture
     ======================================================================== */
  function updateReadingProgressBar() {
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
    if (!isScrollTickScheduled) {
      isScrollTickScheduled = true;
      requestAnimationFrame(() => {
        updateReadingProgressBar();
        isScrollTickScheduled = false;
      });
    }

    if (state.isRestoringScroll) return;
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
        const target = e.target;
        if (target && target.closest('pre, code, a, button')) return;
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
          if (dx < 0) {
            goToAdjacentChapter(1);
          } else {
            goToAdjacentChapter(-1);
          }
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
      currentBookId: state.currentBookId,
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
    reader.onload = async () => {
      try {
        const data = JSON.parse(String(reader.result || '{}'));
        if (typeof data !== 'object' || data === null) {
          throw new Error('File không hợp lệ');
        }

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
          const targetBookId = data.currentBookId || state.currentBookId;
          await openBook(targetBookId, { restoreScroll: true });
        } else {
          // Tương thích file backup bản 1 truyện cũ
          const targetId = state.currentBookId || 'nhan-gian-troc-quy';
          state.progressByBook[targetId] = {
            lastChapterId: Number(data.lastChapterId) || 1,
            scrollPositions: data.scrollPositions || {},
            readChapters: Array.isArray(data.readChapters) ? data.readChapters : []
          };
          await openBook(targetId, { restoreScroll: true });
        }

        showToast('Đã khôi phục tiến độ đọc thành công');
      } catch {
        showToast('File backup không hợp lệ');
      }
    };
    reader.readAsText(file);
  }

  /* ========================================================================
     Service Worker Registration
     ======================================================================== */
  async function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    try {
      const reg = await navigator.serviceWorker.register('./sw.js');
      state.swRegistration = reg;

      reg.addEventListener('updatefound', () => {
        const newWorker = reg.installing;
        if (!newWorker) return;
        newWorker.addEventListener('statechange', () => {
          if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
            showToast('Có phiên bản mới, đang tự động áp dụng...');
          }
        });
      });
    } catch {
      // Không làm gián đoạn trải nghiệm nếu SW bị chặn
    }
  }

  /* ========================================================================
     Event Listeners & Utilities
     ======================================================================== */
  function clamp(val, min, max) {
    return Math.min(max, Math.max(min, val));
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function bindEvents() {
    dom.btnTopToc.addEventListener('click', openTocDrawer);
    dom.btnToc.addEventListener('click', openTocDrawer);
    dom.btnCloseToc.addEventListener('click', closeTocDrawer);

    dom.btnTopLibrary.addEventListener('click', openLibraryDrawer);
    dom.btnOpenLibraryFromToc.addEventListener('click', openLibraryDrawer);
    dom.btnCloseLibrary.addEventListener('click', closeLibraryDrawer);
    dom.btnSyncLibrary.addEventListener('click', () => checkAndReloadData(true));

    dom.libraryList.addEventListener('click', async (e) => {
      const card = e.target.closest('.library-card');
      if (!card) return;
      const bookId = card.dataset.bookId;
      closeLibraryDrawer();
      await openBook(bookId, { restoreScroll: true });
    });

    dom.btnSettings.addEventListener('click', openSettingsSheet);
    dom.btnCloseSettings.addEventListener('click', closeSettingsSheet);

    dom.backdrop.addEventListener('click', () => {
      closeTocDrawer();
      closeLibraryDrawer();
      closeSettingsSheet();
    });

    dom.btnPrev.addEventListener('click', () => goToAdjacentChapter(-1));
    dom.btnNext.addEventListener('click', () => goToAdjacentChapter(1));
    dom.btnEndPrev.addEventListener('click', () => goToAdjacentChapter(-1));
    dom.btnEndNext.addEventListener('click', () => goToAdjacentChapter(1));

    dom.btnResumeReading.addEventListener('click', () => {
      closeTocDrawer();
      openChapter(state.currentChapterId, { restoreScroll: true });
    });

    dom.tocSearch.addEventListener('input', (e) => {
      renderTocList(e.target.value);
    });

    dom.tocList.addEventListener('click', (e) => {
      const btn = e.target.closest('.toc-item-btn');
      if (!btn) return;
      const chapterId = Number(btn.dataset.chapterId);
      closeTocDrawer();
      openChapter(chapterId, { restoreScroll: false, smoothTop: false });
    });

    dom.readerTapZone.addEventListener('click', (e) => {
      if (e.target.closest('a, button, input, .chapter-end-nav')) return;
      const selection = window.getSelection ? window.getSelection().toString() : '';
      if (selection && selection.length > 0) return;
      toggleChrome();
    });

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

    dom.btnCheckUpdate.addEventListener('click', () => checkAndReloadData(false));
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
      if (e.target.tagName === 'INPUT') return;
      if (e.key === 'ArrowLeft') goToAdjacentChapter(-1);
      if (e.key === 'ArrowRight') goToAdjacentChapter(1);
    });

    initSwipeNavigation();
  }

  /* ========================================================================
     Bootstrap
     ======================================================================== */
  async function init() {
    loadPersistedState();
    applySettings();
    bindEvents();
    registerServiceWorker();
    await initBookData();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
