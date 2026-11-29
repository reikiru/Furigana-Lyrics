(() => {
  const {
    DEFAULT_PREFS,
    SAMPLE_LYRICS,
    loadApiConfig,
    loadPrefs,
    saveApiConfig,
    savePrefs,
  } = globalThis.Furigana.config;
  const { createStorageClient, isSameSongLyrics } = globalThis.Furigana.storage;
  const { searchLrclib, fetchNeteaseLyrics } = globalThis.Furigana.lyricsImport;
  const { parseImportInput, pickBestLrclibMatch, fetchCollection } =
    globalThis.Furigana.lyricsBatch;
  const { fetchModels, annotateLyrics } = globalThis.Furigana.api;
  const { renderLyricsHtml, rubyHtmlToBracketText } = globalThis.Furigana.ruby;
  const { exportRubyPng } = globalThis.Furigana.exporter;

  const $ = (id) => document.getElementById(id);
  const CUSTOM_MODEL_VALUE = '__custom__';

  const els = {
    themeBtns: document.querySelectorAll('[data-theme-pick]'),
    btnLibrary: $('btn-library'),
    libraryCount: $('library-count'),
    libraryBackdrop: $('library-backdrop'),
    libraryDrawer: $('library-drawer'),
    storageModeBadge: $('storage-mode-badge'),
    btnNewSong: $('btn-new-song'),
    btnCloseLibrary: $('btn-close-library'),
    librarySearch: $('library-search'),
    libraryList: $('library-list'),
    btnTypography: $('btn-typography'),
    typographyBar: $('typography-bar'),
    optFontSize: $('opt-font-size'),
    valFontSize: $('val-font-size'),
    optLineHeight: $('opt-line-height'),
    valLineHeight: $('val-line-height'),
    optMaxWidth: $('opt-max-width'),
    valMaxWidth: $('val-max-width'),
    optBgColor: $('opt-bg-color'),
    btnResetTypo: $('btn-reset-typo'),

    btnApiSettings: $('btn-api-settings'),
    apiDot: $('api-dot'),
    apiModal: $('api-modal'),
    apiForm: $('api-form'),
    btnCloseModal: $('btn-close-modal'),
    btnCancelModal: $('btn-cancel-modal'),
    cfgBaseUrl: $('cfg-base-url'),
    cfgApiKey: $('cfg-api-key'),
    btnFetchModels: $('btn-fetch-models'),
    cfgModelSelect: $('cfg-model-select'),
    cfgModelCustom: $('cfg-model-custom'),
    modelFetchStatus: $('model-fetch-status'),
    cfgTranslationStyle: $('cfg-translation-style'),

    workspace: $('workspace'),
    btnCollapseInput: $('btn-collapse-input'),
    btnExpandInput: $('btn-expand-input'),

    songTitle: $('song-title'),
    lyricsInput: $('lyrics-input'),
    charCount: $('char-count'),
    btnImportLyrics: $('btn-import-lyrics'),
    importModal: $('import-modal'),
    btnCloseImport: $('btn-close-import'),
    importTabs: document.querySelectorAll('[data-import-tab]'),
    importPanelBatch: $('import-panel-batch'),
    importPanelLrclib: $('import-panel-lrclib'),
    importPanelNetease: $('import-panel-netease'),
    importBatchInput: $('import-batch-input'),
    btnBatchStart: $('btn-batch-start'),
    btnBatchCancel: $('btn-batch-cancel'),
    batchStatus: $('batch-status'),
    batchProgress: $('batch-progress'),
    batchBarFill: $('batch-bar-fill'),
    batchCounts: $('batch-counts'),
    batchFailures: $('batch-failures'),
    lrclibSearchForm: $('lrclib-search-form'),
    importLrclibQuery: $('import-lrclib-query'),
    btnLrclibSearch: $('btn-lrclib-search'),
    lrclibStatus: $('lrclib-status'),
    lrclibResults: $('lrclib-results'),
    neteaseImportForm: $('netease-import-form'),
    importNeteaseInput: $('import-netease-input'),
    btnNeteaseFetch: $('btn-netease-fetch'),
    neteaseStatus: $('netease-status'),
    btnSample: $('btn-sample'),
    btnClear: $('btn-clear'),
    optEnableTranslation: $('opt-enable-translation'),
    btnAnnotate: $('btn-annotate'),
    btnCancel: $('btn-cancel'),
    statusText: $('status-text'),

    optShowRuby: $('opt-show-ruby'),
    optShowTranslation: $('opt-show-translation'),
    btnSaveSong: $('btn-save-song'),
    btnCopyText: $('btn-copy-text'),
    btnCopyHtml: $('btn-copy-html'),
    btnExportPng: $('btn-export-png'),
    outputView: $('output-view'),
    toast: $('toast'),
  };

  const storage = createStorageClient();
  let apiConfig = loadApiConfig();
  let prefs = loadPrefs();
  let modalModels = [...apiConfig.models];
  let currentSongId = null;
  let currentSongLyrics = '';
  let currentSongTitle = '';
  let savedSongs = [];
  let currentHtml = '';
  let activeController = null;
  let batchController = null;
  let modelFetchController = null;
  let toastTimer = null;

  function showToast(msg) {
    els.toast.textContent = msg;
    els.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.hidden = true;
    }, 2200);
  }

  function setStatus(msg, state = '') {
    els.statusText.textContent = msg;
    els.statusText.className = 'foot-status' + (state ? ` is-${state}` : '');
  }

  function setModelFetchStatus(msg, state = '') {
    els.modelFetchStatus.textContent = msg;
    els.modelFetchStatus.className = 'field-hint' + (state ? ` is-${state}` : '');
  }

  function updateApiIndicator() {
    els.apiDot.classList.toggle('is-ready', Boolean(apiConfig.apiKey && apiConfig.model));
  }

  function updateCharCount() {
    const text = els.lyricsInput.value;
    const count = text.replace(/\s/g, '').length;
    els.charCount.textContent = `${count} 字`;
  }

  function setOutputActionsEnabled(enabled) {
    els.btnSaveSong.disabled = !enabled;
    els.btnCopyText.disabled = !enabled;
    els.btnCopyHtml.disabled = !enabled;
    els.btnExportPng.disabled = !enabled;
  }

  function formatShortDate(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n) => String(n).padStart(2, '0');
    return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function setLibraryOpen(open) {
    els.libraryDrawer.hidden = !open;
    els.libraryBackdrop.hidden = !open;
    els.btnLibrary.setAttribute('aria-expanded', String(open));
    if (open) {
      refreshLibrary();
      els.librarySearch.focus();
    }
  }

  function renderLibraryList() {
    const query = els.librarySearch.value.trim().toLowerCase();
    const filtered = query
      ? savedSongs.filter((item) => String(item.title || '').toLowerCase().includes(query))
      : savedSongs;

    els.libraryCount.textContent = String(savedSongs.length);
    els.libraryCount.hidden = savedSongs.length === 0;
    els.libraryList.innerHTML = '';

    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'library-empty';
      empty.textContent =
        savedSongs.length === 0
          ? '还没有保存的歌词。完成一次假名标注后会自动保存到本地。'
          : '没有找到匹配的歌词。';
      els.libraryList.appendChild(empty);
      return;
    }

    for (const item of filtered) {
      const row = document.createElement('div');
      row.className = 'library-item' + (item.id === currentSongId ? ' is-active' : '');
      row.setAttribute('role', 'listitem');

      const main = document.createElement('button');
      main.type = 'button';
      main.className = 'library-item-main';
      main.style.border = 'none';
      main.style.background = 'transparent';
      main.style.cursor = 'pointer';
      main.style.padding = '0';

      const title = document.createElement('div');
      title.className = 'library-item-title';
      title.textContent = item.title || '未命名歌词';

      const meta = document.createElement('div');
      meta.className = 'library-item-meta';
      const parts = [];
      if (item.lineCount) parts.push(`${item.lineCount} 行`);
      if (item.hasTranslation) parts.push('含译文');
      const timeStr = formatShortDate(item.updatedAt);
      if (timeStr) parts.push(timeStr);
      meta.textContent = parts.join(' · ');

      main.appendChild(title);
      main.appendChild(meta);
      main.addEventListener('click', () => loadSavedSong(item.id));

      const actions = document.createElement('div');
      actions.className = 'library-item-actions';

      const btnRename = document.createElement('button');
      btnRename.type = 'button';
      btnRename.className = 'text-btn';
      btnRename.textContent = '改名';
      btnRename.addEventListener('click', (e) => {
        e.stopPropagation();
        handleRenameSong(item);
      });

      const btnDelete = document.createElement('button');
      btnDelete.type = 'button';
      btnDelete.className = 'text-btn danger';
      btnDelete.textContent = '删除';
      btnDelete.addEventListener('click', (e) => {
        e.stopPropagation();
        handleDeleteSong(item);
      });

      actions.appendChild(btnRename);
      actions.appendChild(btnDelete);
      row.appendChild(main);
      row.appendChild(actions);
      els.libraryList.appendChild(row);
    }
  }

  async function refreshLibrary() {
    try {
      savedSongs = await storage.listSongs();
      renderLibraryList();
    } catch {
      // Keep UI usable even if listing fails
    }
  }

  function detachIfDifferentSong(nextLyrics) {
    if (!currentSongId) return;
    if (isSameSongLyrics(currentSongLyrics, nextLyrics)) return;
    currentSongId = null;
    if (els.songTitle.value.trim() === currentSongTitle) {
      els.songTitle.value = '';
    }
    currentSongLyrics = '';
    currentSongTitle = '';
  }

  async function saveCurrentSong({ silent = false } = {}) {
    if (!currentHtml.trim()) return null;
    detachIfDifferentSong(els.lyricsInput.value);
    try {
      const saved = await storage.saveSong({
        id: currentSongId,
        title: els.songTitle.value.trim(),
        lyrics: els.lyricsInput.value,
        html: currentHtml,
        enableTranslation: Boolean(prefs.enableTranslation),
        translationStyle: prefs.translationStyle || 'natural',
      });
      currentSongId = saved.id;
      currentSongLyrics = saved.lyrics || '';
      currentSongTitle = saved.title || '';
      els.songTitle.value = saved.title || '';
      await refreshLibrary();
      if (!silent) {
        showToast(`已保存「${saved.title}」`);
      }
      return saved;
    } catch (err) {
      if (!silent) setStatus(err.message || '保存失败', 'error');
      return null;
    }
  }

  async function loadSavedSong(id) {
    try {
      const song = await storage.getSong(id);
      if (!song) {
        showToast('该歌词文件已不存在');
        await refreshLibrary();
        return;
      }
      currentSongId = song.id;
      currentSongLyrics = song.lyrics || '';
      currentSongTitle = song.title || '';
      els.songTitle.value = song.title || '';
      els.lyricsInput.value = song.lyrics || '';
      updateCharCount();
      if (song.html && song.html.trim()) {
        renderRubyOutput(song.html);
      } else {
        renderEmptyOutput();
      }
      setStatus(`已加载「${song.title}」`, 'ok');
      renderLibraryList();
      setLibraryOpen(false);
    } catch (err) {
      setStatus(err.message || '加载歌词失败', 'error');
    }
  }

  async function handleRenameSong(item) {
    const nextTitle = window.prompt('输入新歌名', item.title || '');
    if (nextTitle === null) return;
    const trimmed = nextTitle.trim();
    if (!trimmed || trimmed === item.title) return;
    try {
      const full = await storage.getSong(item.id);
      if (!full) return;
      const saved = await storage.saveSong({ ...full, title: trimmed });
      if (currentSongId === saved.id) {
        currentSongTitle = saved.title;
        els.songTitle.value = saved.title;
      }
      await refreshLibrary();
      showToast(`已重命名为「${saved.title}」`);
    } catch (err) {
      setStatus(err.message || '重命名失败', 'error');
    }
  }

  async function handleDeleteSong(item) {
    try {
      await storage.deleteSong(item.id);
      if (currentSongId === item.id) {
        currentSongId = null;
        currentSongLyrics = '';
        currentSongTitle = '';
      }
      await refreshLibrary();
      showToast(`已删除「${item.title}」`);
    } catch (err) {
      setStatus(err.message || '删除失败', 'error');
    }
  }

  function startNewSong() {
    currentSongId = null;
    currentSongLyrics = '';
    currentSongTitle = '';
    els.songTitle.value = '';
    els.lyricsInput.value = '';
    updateCharCount();
    renderEmptyOutput();
    setStatus('就绪');
    renderLibraryList();
    setLibraryOpen(false);
    els.lyricsInput.focus();
  }

  async function initLibrary() {
    const mode = await storage.detectMode();
    els.storageModeBadge.textContent = mode === 'file' ? '本地文件' : '浏览器缓存';
    await refreshLibrary();
  }

  function setImportTab(tabName) {
    const name = ['batch', 'lrclib', 'netease'].includes(tabName) ? tabName : 'batch';
    els.importTabs.forEach((btn) => {
      const active = btn.dataset.importTab === name;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    els.importPanelBatch.hidden = name !== 'batch';
    els.importPanelLrclib.hidden = name !== 'lrclib';
    els.importPanelNetease.hidden = name !== 'netease';
    if (name === 'batch') {
      els.importBatchInput.focus();
    } else if (name === 'lrclib') {
      els.importLrclibQuery.focus();
    } else {
      els.importNeteaseInput.focus();
    }
  }

  function formatDuration(sec) {
    const total = Math.round(Number(sec) || 0);
    if (!total) return '';
    const m = Math.floor(total / 60);
    const s = String(total % 60).padStart(2, '0');
    return `${m}:${s}`;
  }

  function applyImportedLyrics({ title, lyrics }) {
    currentSongId = null;
    currentSongLyrics = '';
    currentSongTitle = '';
    els.songTitle.value = title || '';
    els.lyricsInput.value = lyrics || '';
    updateCharCount();
    renderEmptyOutput();
    renderLibraryList();
    els.importModal.close();
    setStatus(title ? `已导入「${title}」，点击「标注假名」开始处理` : '已导入歌词，点击「标注假名」开始处理', 'ok');
    showToast(title ? `已导入「${title}」` : '已导入歌词');
    els.lyricsInput.focus();
  }

  function setImportHint(el, msg, state = '') {
    el.textContent = msg;
    el.className = 'field-hint' + (state ? ` is-${state}` : '');
  }

  async function handleLrclibSearch(e) {
    e.preventDefault();
    const query = els.importLrclibQuery.value.trim();
    if (!query) {
      setImportHint(els.lrclibStatus, '请输入歌名或歌手关键词', 'error');
      els.importLrclibQuery.focus();
      return;
    }
    els.btnLrclibSearch.disabled = true;
    els.btnLrclibSearch.textContent = '搜索中…';
    setImportHint(els.lrclibStatus, '正在从 LRCLIB 搜索歌词…');
    els.lrclibResults.innerHTML = '';
    try {
      const items = await searchLrclib(query);
      if (items.length === 0) {
        setImportHint(els.lrclibStatus, '未找到带歌词的匹配结果，可尝试换日文原名或加歌手名搜索', 'error');
        return;
      }
      setImportHint(els.lrclibStatus, `找到 ${items.length} 首含歌词结果，点击「导入」即可填入`, 'ok');
      for (const item of items.slice(0, 15)) {
        const row = document.createElement('div');
        row.className = 'import-item';
        const info = document.createElement('div');
        info.className = 'import-item-info';
        const titleEl = document.createElement('div');
        titleEl.className = 'import-item-title';
        titleEl.textContent = item.trackName || '未命名';
        const metaEl = document.createElement('div');
        metaEl.className = 'import-item-meta';
        metaEl.textContent = [item.artistName, item.albumName, formatDuration(item.duration)].filter(Boolean).join(' · ');
        info.appendChild(titleEl);
        info.appendChild(metaEl);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'text-btn accent';
        btn.textContent = '导入';
        btn.addEventListener('click', () => {
          const displayTitle = item.artistName ? `${item.trackName} - ${item.artistName}` : item.trackName;
          applyImportedLyrics({ title: displayTitle, lyrics: item.lyrics });
        });
        row.appendChild(info);
        row.appendChild(btn);
        els.lrclibResults.appendChild(row);
      }
    } catch (err) {
      setImportHint(els.lrclibStatus, err.message || '搜索失败，请检查网络连接', 'error');
    } finally {
      els.btnLrclibSearch.disabled = false;
      els.btnLrclibSearch.textContent = '搜索';
    }
  }

  async function handleNeteaseFetch(e) {
    e.preventDefault();
    const raw = els.importNeteaseInput.value.trim();
    if (!raw) {
      setImportHint(els.neteaseStatus, '请粘贴网易云歌曲分享链接或歌曲 ID', 'error');
      els.importNeteaseInput.focus();
      return;
    }
    const mode = await storage.detectMode();
    if (mode !== 'file') {
      setImportHint(els.neteaseStatus, '网易云接口不允许浏览器跨域读取，需要本地服务代发请求：双击 start.command 启动后再试。离线单文件版可用「搜歌导入 (LRCLIB)」。', 'error');
      return;
    }
    els.btnNeteaseFetch.disabled = true;
    els.btnNeteaseFetch.textContent = '获取中…';
    setImportHint(els.neteaseStatus, '正在从网易云音乐获取并清理歌词…');
    try {
      const song = await fetchNeteaseLyrics(raw);
      const displayTitle = song.title && song.artist ? `${song.title} - ${song.artist}` : song.title;
      applyImportedLyrics({ title: displayTitle, lyrics: song.lyrics });
    } catch (err) {
      setImportHint(els.neteaseStatus, err.message || '网易云歌词获取失败', 'error');
    } finally {
      els.btnNeteaseFetch.disabled = false;
      els.btnNeteaseFetch.textContent = '获取';
    }
  }

  function renderBatchProgress({ done, total, saved, failures }) {
    els.batchProgress.hidden = false;
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    els.batchBarFill.style.width = `${pct}%`;
    els.batchCounts.textContent = `已处理 ${done}/${total} · 已入库 ${saved} · 失败 ${failures.length}`;
    els.batchFailures.innerHTML = '';
    for (const failure of failures.slice(-40)) {
      const li = document.createElement('li');
      const name = document.createElement('b');
      name.textContent = failure.label;
      li.appendChild(name);
      li.appendChild(document.createTextNode(` · ${failure.reason}`));
      els.batchFailures.appendChild(li);
    }
  }

  function batchItemLabel(item) {
    if (item.title && item.artist) return `${item.title} - ${item.artist}`;
    return item.title || `歌曲 ${item.id}`;
  }

  async function resolveBatchTrack(item, signal) {
    if (item.kind === 'netease') {
      const song = await fetchNeteaseLyrics(item.id, { signal });
      const displayTitle =
        song.title && song.artist ? `${song.title} - ${song.artist}` : song.title || batchItemLabel(item);
      return { title: displayTitle, lyrics: song.lyrics };
    }

    const query = [item.title, item.artist].filter(Boolean).join(' ').trim();
    const results = await searchLrclib(query, { signal });
    const matched = pickBestLrclibMatch(results, { title: item.title, artist: item.artist });
    if (!matched) {
      throw new Error(results.length > 0 ? 'LRCLIB 有同名结果但无法确认是哪一首' : 'LRCLIB 未收录');
    }
    const displayTitle = matched.artistName
      ? `${matched.trackName} - ${matched.artistName}`
      : matched.trackName;
    return { title: displayTitle, lyrics: matched.lyrics };
  }

  async function buildBatchQueue(requests, { offline, signal }) {
    const queue = [];
    const failures = [];
    const seen = new Set();

    const add = (item) => {
      const key = item.kind === 'netease' ? `n:${item.id}` : `l:${item.title}|${item.artist}`.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      queue.push(item);
    };

    for (const request of requests) {
      if (signal.aborted) break;
      if (request.kind === 'unsupported') {
        failures.push({ label: request.raw, reason: '无法识别的链接或文本' });
        continue;
      }
      if (request.kind === 'song') {
        if (offline) {
          failures.push({ label: `歌曲 ${request.id}`, reason: '需用 start.command 启动本地服务（浏览器直开 HTML 无法读取网易云接口）' });
          continue;
        }
        add({ kind: 'netease', id: request.id });
        continue;
      }
      if (request.kind === 'text') {
        add({ kind: 'lrclib', title: request.title, artist: request.artist });
        continue;
      }

      if (offline) {
        failures.push({
          label: request.kind === 'playlist' ? `歌单 ${request.id}` : `专辑 ${request.id}`,
          reason: '需用 start.command 启动本地服务（浏览器直开 HTML 无法读取网易云接口）',
        });
        continue;
      }

      setImportHint(
        els.batchStatus,
        `正在读取${request.kind === 'album' ? '专辑' : '歌单'} ${request.id} 的曲目…`
      );
      try {
        const collection = await fetchCollection(request, { signal });
        for (const track of collection.tracks) {
          add({ kind: 'netease', id: track.id, title: track.title, artist: track.artist });
        }
      } catch (err) {
        failures.push({
          label: request.kind === 'album' ? `专辑 ${request.id}` : `歌单 ${request.id}`,
          reason: err.message || '读取失败',
        });
      }
    }

    return { queue, failures };
  }

  async function runBatchQueue(queue, failures, { signal, total }) {
    let done = 0;
    let saved = 0;
    let cursor = 0;
    renderBatchProgress({ done, total, saved, failures });

    async function worker() {
      while (cursor < queue.length) {
        if (signal.aborted) return;
        const item = queue[cursor];
        cursor += 1;
        try {
          const { title, lyrics } = await resolveBatchTrack(item, signal);
          if (signal.aborted) return;
          await storage.saveSong({ title, lyrics });
          saved += 1;
        } catch (err) {
          if (signal.aborted) return;
          failures.push({ label: batchItemLabel(item), reason: err.message || '获取失败' });
        } finally {
          done += 1;
          renderBatchProgress({ done, total, saved, failures });
        }
      }
    }

    const concurrency = Math.min(2, queue.length);
    await Promise.all(Array.from({ length: concurrency }, worker));
    return { saved };
  }

  async function handleBatchStart() {
    if (batchController) return;
    const raw = els.importBatchInput.value;
    const requests = parseImportInput(raw);
    if (requests.length === 0) {
      setImportHint(els.batchStatus, '没有识别到可导入的内容，请粘贴歌单/专辑/单曲链接或「歌名 - 歌手」', 'error');
      els.importBatchInput.focus();
      return;
    }

    const mode = await storage.detectMode();
    const offline = mode !== 'file';
    batchController = new AbortController();
    const { signal } = batchController;

    els.btnBatchStart.disabled = true;
    els.btnBatchStart.textContent = '导入中…';
    els.btnBatchCancel.hidden = false;
    els.batchFailures.innerHTML = '';
    els.batchProgress.hidden = true;
    setImportHint(els.batchStatus, '正在整理曲目…');

    let failures = [];
    try {
      const built = await buildBatchQueue(requests, { offline, signal });
      failures = built.failures;
      const queue = built.queue;

      if (queue.length === 0) {
        renderBatchProgress({ done: 0, total: 0, saved: 0, failures });
        setImportHint(els.batchStatus, '没有可以下载的歌，见下方失败列表', 'error');
        return;
      }

      setImportHint(els.batchStatus, `共 ${queue.length} 首要导入，正在获取歌词…`);
      const { saved } = await runBatchQueue(queue, failures, { signal, total: queue.length });
      await refreshLibrary();

      if (signal.aborted) {
        setImportHint(
          els.batchStatus,
          `已取消，已入库 ${saved} 首（这些歌已保存在曲库）`,
          'ok'
        );
      } else {
        const failedCount = failures.length;
        setImportHint(
          els.batchStatus,
          `导入完成：入库 ${saved} 首${failedCount ? `，失败 ${failedCount} 首` : ''}`,
          failedCount ? 'error' : 'ok'
        );
        showToast(`批量导入完成，入库 ${saved} 首`);
      }
    } catch (err) {
      setImportHint(els.batchStatus, err.message || '批量导入失败', 'error');
    } finally {
      batchController = null;
      els.btnBatchStart.disabled = false;
      els.btnBatchStart.textContent = '开始导入';
      els.btnBatchCancel.hidden = true;
    }
  }

  function renderEmptyOutput() {
    currentHtml = '';
    els.outputView.classList.add('is-empty');
    els.outputView.innerHTML = `
      <div class="empty-hint">
        <p class="empty-jp"><ruby>振<rt>ふ</rt></ruby>り<ruby>仮名<rt>がな</rt></ruby></p>
        <p class="empty-desc">在左侧输入日语歌词，点击「标注假名」即可生成</p>
      </div>`;
    setOutputActionsEnabled(false);
  }

  function renderRubyOutput(html) {
    currentHtml = html;
    els.outputView.classList.remove('is-empty');
    els.outputView.innerHTML = renderLyricsHtml(html, { showTranslation: true });
    setOutputActionsEnabled(Boolean(html.trim()));
  }

  function renderModelOptions(models, selectedModel) {
    const select = els.cfgModelSelect;
    select.innerHTML = '';

    if (models.length === 0) {
      const placeholder = document.createElement('option');
      placeholder.value = '';
      placeholder.textContent = '请先填写 API Key 并拉取模型';
      select.appendChild(placeholder);
    } else {
      for (const id of models) {
        const opt = document.createElement('option');
        opt.value = id;
        opt.textContent = id;
        select.appendChild(opt);
      }
    }

    const customOpt = document.createElement('option');
    customOpt.value = CUSTOM_MODEL_VALUE;
    customOpt.textContent = '手动输入模型 ID…';
    select.appendChild(customOpt);

    if (selectedModel && models.includes(selectedModel)) {
      select.value = selectedModel;
      els.cfgModelCustom.hidden = true;
      els.cfgModelCustom.value = '';
    } else if (selectedModel) {
      select.value = CUSTOM_MODEL_VALUE;
      els.cfgModelCustom.hidden = false;
      els.cfgModelCustom.value = selectedModel;
    } else if (models.length > 0) {
      select.value = models[0];
      els.cfgModelCustom.hidden = true;
      els.cfgModelCustom.value = '';
    } else {
      select.value = '';
      els.cfgModelCustom.hidden = true;
      els.cfgModelCustom.value = '';
    }
  }

  async function handleFetchModels({ silentIfEmpty = false } = {}) {
    const apiKey = els.cfgApiKey.value.trim();
    const baseUrl = els.cfgBaseUrl.value.trim() || apiConfig.baseUrl;

    if (!apiKey) {
      if (!silentIfEmpty) setModelFetchStatus('请先填写 API Key 再拉取可用模型', 'error');
      return;
    }

    modelFetchController?.abort();
    modelFetchController = new AbortController();

    els.btnFetchModels.disabled = true;
    els.btnFetchModels.textContent = '拉取中…';
    setModelFetchStatus('正在从官方接口拉取可用模型…');

    const prevSelection =
      els.cfgModelSelect.value === CUSTOM_MODEL_VALUE
        ? els.cfgModelCustom.value.trim()
        : els.cfgModelSelect.value || apiConfig.model;

    try {
      const models = await fetchModels({
        apiKey,
        baseUrl,
        signal: modelFetchController.signal,
      });
      modalModels = models;
      const nextSelected = models.includes(prevSelection) ? prevSelection : models[0];
      renderModelOptions(models, nextSelected);
      setModelFetchStatus(`已拉取 ${models.length} 个可用模型`, 'ok');
    } catch (err) {
      if (err.name === 'AbortError') return;
      setModelFetchStatus(err.message || '拉取模型失败，请检查 Key 或网络', 'error');
    } finally {
      modelFetchController = null;
      els.btnFetchModels.disabled = false;
      els.btnFetchModels.textContent = '拉取可用模型';
    }
  }

  function applyPrefs() {
    document.documentElement.dataset.theme = prefs.theme;
    document.documentElement.style.setProperty('--lyrics-font-size', `${prefs.fontSize}px`);
    document.documentElement.style.setProperty('--lyrics-line-height', String(prefs.lineHeight));
    document.documentElement.style.setProperty('--workspace-max-width', `${prefs.maxWidth}px`);
    document.body.style.background = prefs.customBg || '';

    els.themeBtns.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.themePick === prefs.theme);
    });

    els.optFontSize.value = String(prefs.fontSize);
    els.valFontSize.textContent = `${prefs.fontSize}px`;

    els.optLineHeight.value = String(Math.round(prefs.lineHeight * 10));
    els.valLineHeight.textContent = prefs.lineHeight.toFixed(1);

    els.optMaxWidth.value = String(prefs.maxWidth);
    els.valMaxWidth.textContent = `${prefs.maxWidth}px`;

    const computedBg =
      prefs.customBg ||
      getComputedStyle(document.documentElement).getPropertyValue('--bg-page').trim();
    if (/^#[0-9a-fA-F]{6}$/.test(computedBg)) {
      els.optBgColor.value = computedBg;
    }

    els.optEnableTranslation.checked = Boolean(prefs.enableTranslation);
    els.optShowRuby.checked = Boolean(prefs.showRuby);
    els.outputView.classList.toggle('hide-ruby', !prefs.showRuby);
    els.optShowTranslation.checked = Boolean(prefs.showTranslation);
    els.outputView.classList.toggle('hide-translation', !prefs.showTranslation);

    const collapsed = Boolean(prefs.inputCollapsed);
    els.workspace.classList.toggle('is-input-collapsed', collapsed);
    els.btnExpandInput.hidden = !collapsed;
  }

  function openApiModal() {
    els.cfgBaseUrl.value = apiConfig.baseUrl;
    els.cfgApiKey.value = apiConfig.apiKey;
    els.cfgTranslationStyle.value = prefs.translationStyle === 'literal' ? 'literal' : 'natural';
    modalModels = [...apiConfig.models];
    renderModelOptions(modalModels, apiConfig.model);

    if (modalModels.length > 0) {
      setModelFetchStatus(`当前缓存 ${modalModels.length} 个模型，可点击「拉取可用模型」刷新`);
    } else {
      setModelFetchStatus('填写 API Key 后点击「拉取可用模型」，自动从官方接口同步最新模型列表。');
    }

    els.apiModal.showModal();
    if (apiConfig.apiKey && modalModels.length === 0) {
      handleFetchModels({ silentIfEmpty: true });
    } else if (!apiConfig.apiKey) {
      els.cfgApiKey.focus();
    }
  }

  async function handleAnnotate() {
    const lyrics = els.lyricsInput.value.trim();
    if (!lyrics) {
      setStatus('请先输入或粘贴日语歌词', 'error');
      els.lyricsInput.focus();
      return;
    }

    if (!apiConfig.apiKey || !apiConfig.model) {
      setStatus(!apiConfig.apiKey ? '请先配置 API Key' : '请先拉取并选择可用模型', 'error');
      openApiModal();
      return;
    }

    detachIfDifferentSong(lyrics);
    activeController = new AbortController();
    els.btnAnnotate.disabled = true;
    els.btnCancel.hidden = false;
    setStatus(`正在使用 ${apiConfig.model} 标注中…`);

    try {
      const finalHtml = await annotateLyrics({
        apiKey: apiConfig.apiKey,
        baseUrl: apiConfig.baseUrl,
        model: apiConfig.model,
        lyrics,
        translate: Boolean(prefs.enableTranslation),
        translationStyle: prefs.translationStyle || 'natural',
        signal: activeController.signal,
        onChunk: (partialHtml) => {
          if (partialHtml.trim()) {
            renderRubyOutput(partialHtml);
          }
        },
      });
      renderRubyOutput(finalHtml);
      const saved = await saveCurrentSong({ silent: true });
      setStatus(saved ? `标注完成 · 已保存「${saved.title}」` : '标注完成', 'ok');
    } catch (err) {
      if (err.name === 'AbortError') {
        setStatus('已停止生成');
      } else {
        setStatus(err.message || '标注失败，请检查网络与 API 设置', 'error');
      }
    } finally {
      activeController = null;
      els.btnAnnotate.disabled = false;
      els.btnCancel.hidden = true;
    }
  }

  function bindEvents() {
    els.themeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        prefs = savePrefs({ ...prefs, theme: btn.dataset.themePick, customBg: '' });
        applyPrefs();
      });
    });

    els.btnLibrary.addEventListener('click', () => setLibraryOpen(els.libraryDrawer.hidden));
    els.btnCloseLibrary.addEventListener('click', () => setLibraryOpen(false));
    els.libraryBackdrop.addEventListener('click', () => setLibraryOpen(false));
    els.btnNewSong.addEventListener('click', startNewSong);
    els.librarySearch.addEventListener('input', renderLibraryList);
    els.btnSaveSong.addEventListener('click', () => saveCurrentSong());

    els.btnTypography.addEventListener('click', () => {
      const isHidden = els.typographyBar.hidden;
      els.typographyBar.hidden = !isHidden;
      els.btnTypography.setAttribute('aria-expanded', String(isHidden));
    });

    els.optFontSize.addEventListener('input', () => {
      prefs = savePrefs({ ...prefs, fontSize: Number(els.optFontSize.value) });
      applyPrefs();
    });

    els.optLineHeight.addEventListener('input', () => {
      prefs = savePrefs({ ...prefs, lineHeight: Number(els.optLineHeight.value) / 10 });
      applyPrefs();
    });

    els.optMaxWidth.addEventListener('input', () => {
      prefs = savePrefs({ ...prefs, maxWidth: Number(els.optMaxWidth.value) });
      applyPrefs();
    });

    els.optBgColor.addEventListener('input', () => {
      prefs = savePrefs({ ...prefs, customBg: els.optBgColor.value });
      applyPrefs();
    });

    els.btnResetTypo.addEventListener('click', () => {
      prefs = savePrefs({ ...DEFAULT_PREFS, theme: prefs.theme });
      applyPrefs();
      showToast('已重置排版设置');
    });

    els.btnApiSettings.addEventListener('click', openApiModal);
    els.btnCloseModal.addEventListener('click', () => {
      modelFetchController?.abort();
      els.apiModal.close();
    });
    els.btnCancelModal.addEventListener('click', () => {
      modelFetchController?.abort();
      els.apiModal.close();
    });

    els.btnFetchModels.addEventListener('click', () => handleFetchModels());
    els.cfgApiKey.addEventListener('change', () => {
      if (els.cfgApiKey.value.trim()) {
        handleFetchModels({ silentIfEmpty: true });
      }
    });

    els.cfgModelSelect.addEventListener('change', () => {
      const isCustom = els.cfgModelSelect.value === CUSTOM_MODEL_VALUE;
      els.cfgModelCustom.hidden = !isCustom;
      if (isCustom) els.cfgModelCustom.focus();
    });

    els.apiForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const apiKey = els.cfgApiKey.value.trim();
      const model =
        els.cfgModelSelect.value === CUSTOM_MODEL_VALUE
          ? els.cfgModelCustom.value.trim()
          : els.cfgModelSelect.value.trim();

      if (!apiKey) {
        setModelFetchStatus('请先填写 API Key', 'error');
        els.cfgApiKey.focus();
        return;
      }
      if (!model) {
        setModelFetchStatus('请先拉取并选择可用模型，或切换到「手动输入模型 ID」', 'error');
        return;
      }

      const translationStyle =
        els.cfgTranslationStyle.value === 'literal' ? 'literal' : 'natural';
      apiConfig = saveApiConfig({
        apiKey,
        model,
        baseUrl: els.cfgBaseUrl.value,
        models: modalModels,
      });
      prefs = savePrefs({ ...prefs, translationStyle });
      updateApiIndicator();
      els.apiModal.close();
      showToast(`已保存设置（${apiConfig.model}）`);
    });

    els.lyricsInput.addEventListener('input', updateCharCount);
    els.lyricsInput.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        if (!activeController) handleAnnotate();
      }
    });

    els.btnImportLyrics.addEventListener('click', () => {
      els.importModal.showModal();
      setImportTab('batch');
    });
    els.btnCloseImport.addEventListener('click', () => els.importModal.close());
    els.importTabs.forEach((btn) => {
      btn.addEventListener('click', () => setImportTab(btn.dataset.importTab));
    });
    els.lrclibSearchForm.addEventListener('submit', handleLrclibSearch);
    els.neteaseImportForm.addEventListener('submit', handleNeteaseFetch);
    els.btnBatchStart.addEventListener('click', handleBatchStart);
    els.btnBatchCancel.addEventListener('click', () => batchController?.abort());

    els.btnSample.addEventListener('click', () => {
      currentSongId = null;
      currentSongLyrics = '';
      currentSongTitle = '';
      els.songTitle.value = '';
      els.lyricsInput.value = SAMPLE_LYRICS;
      updateCharCount();
      els.lyricsInput.focus();
    });

    els.btnClear.addEventListener('click', () => {
      currentSongId = null;
      currentSongLyrics = '';
      currentSongTitle = '';
      els.songTitle.value = '';
      els.lyricsInput.value = '';
      updateCharCount();
      renderEmptyOutput();
      renderLibraryList();
      setStatus('就绪');
      els.lyricsInput.focus();
    });

    function setInputCollapsed(collapsed) {
      prefs = savePrefs({ ...prefs, inputCollapsed: collapsed });
      applyPrefs();
      if (!collapsed) els.lyricsInput.focus();
    }

    els.btnCollapseInput.addEventListener('click', () => setInputCollapsed(true));
    els.btnExpandInput.addEventListener('click', () => setInputCollapsed(false));
    document.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === '\\') {
        e.preventDefault();
        setInputCollapsed(!prefs.inputCollapsed);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setLibraryOpen(els.libraryDrawer.hidden);
      } else if (e.key === 'Escape' && !els.libraryDrawer.hidden) {
        setLibraryOpen(false);
      }
    });

    els.btnAnnotate.addEventListener('click', handleAnnotate);
    els.btnCancel.addEventListener('click', () => activeController?.abort());

    els.optEnableTranslation.addEventListener('change', () => {
      prefs = savePrefs({ ...prefs, enableTranslation: els.optEnableTranslation.checked });
      applyPrefs();
    });

    els.optShowRuby.addEventListener('change', () => {
      prefs = savePrefs({ ...prefs, showRuby: els.optShowRuby.checked });
      applyPrefs();
    });

    els.optShowTranslation.addEventListener('change', () => {
      prefs = savePrefs({ ...prefs, showTranslation: els.optShowTranslation.checked });
      applyPrefs();
    });

    els.btnCopyText.addEventListener('click', async () => {
      if (!currentHtml) return;
      const text = rubyHtmlToBracketText(currentHtml, {
        showTranslation: Boolean(prefs.showTranslation),
      });
      await navigator.clipboard.writeText(text);
      showToast('已复制注音文本');
    });

    els.btnCopyHtml.addEventListener('click', async () => {
      if (!currentHtml) return;
      const html = renderLyricsHtml(currentHtml, {
        showTranslation: Boolean(prefs.showTranslation),
      });
      await navigator.clipboard.writeText(html);
      showToast('已复制 Ruby HTML');
    });

    els.btnExportPng.addEventListener('click', () => {
      try {
        exportRubyPng(els.outputView, {
          rawHtml: currentHtml,
          showRuby: Boolean(prefs.showRuby),
          showTranslation: Boolean(prefs.showTranslation),
        });
        showToast('正在导出高清 PNG…');
      } catch (err) {
        setStatus(err.message, 'error');
      }
    });
  }

  applyPrefs();
  updateApiIndicator();
  els.lyricsInput.value = SAMPLE_LYRICS;
  updateCharCount();
  bindEvents();
  initLibrary();
})();
