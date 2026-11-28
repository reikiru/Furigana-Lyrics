(() => {
  const Furigana = (globalThis.Furigana = globalThis.Furigana || {});
  const LOCAL_STORAGE_KEY = 'furigana_saved_lyrics_v1';

  function deriveSongTitle(lyrics, fallback = '未命名歌词') {
    const firstLine = String(lyrics || '')
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map((line) => line.trim())
      .find(Boolean);
    if (!firstLine) return fallback;
    return firstLine.length > 36 ? `${firstLine.slice(0, 36)}…` : firstLine;
  }

  function countLyricLines(lyrics) {
    return String(lyrics || '')
      .replace(/\r\n/g, '\n')
      .split('\n')
      .filter((line) => line.trim() !== '').length;
  }

  /**
   * Determine whether `nextLyrics` is still the same song as `prevLyrics`
   * (exact match, same opening line, or >=50% shared non-empty lines).
   */
  function isSameSongLyrics(prevLyrics, nextLyrics) {
    const toLines = (text) =>
      String(text || '')
        .replace(/\r\n/g, '\n')
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);
    const prevLines = toLines(prevLyrics);
    const nextLines = toLines(nextLyrics);
    if (prevLines.length === 0 || nextLines.length === 0) return false;
    if (prevLines[0] === nextLines[0]) return true;
    const prevSet = new Set(prevLines);
    let overlap = 0;
    for (const line of nextLines) {
      if (prevSet.has(line)) overlap += 1;
    }
    return overlap / Math.min(prevLines.length, nextLines.length) >= 0.5;
  }

  function toSummary(record) {
    return {
      id: record.id,
      title: record.title,
      hasTranslation: /<p>[\s\S]*?<\/p>/i.test(record.html || ''),
      lineCount: countLyricLines(record.lyrics),
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  }

  function createStorageClient({
    fetchImpl = globalThis.fetch?.bind(globalThis),
    localStorageImpl = globalThis.localStorage,
    baseUrl = '',
  } = {}) {
    let mode = null;

    function readLocalMap() {
      try {
        const raw = localStorageImpl?.getItem(LOCAL_STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        return parsed && typeof parsed === 'object' ? parsed : {};
      } catch {
        return {};
      }
    }

    function writeLocalMap(map) {
      localStorageImpl?.setItem(LOCAL_STORAGE_KEY, JSON.stringify(map));
    }

    async function detectMode() {
      if (mode) return mode;
      const isFileProtocol =
        typeof globalThis.location !== 'undefined' && globalThis.location?.protocol === 'file:';
      if (!fetchImpl || isFileProtocol) {
        mode = 'local';
        return mode;
      }
      try {
        const res = await fetchImpl(`${baseUrl}/api/health`, { method: 'GET' });
        if (res.ok) {
          const data = await res.json();
          if (data?.ok && data?.storage === 'file') {
            mode = 'file';
            return mode;
          }
        }
      } catch {
        // Fallback to localStorage when backend is not running
      }
      mode = 'local';
      return mode;
    }

    async function listSongs() {
      const currentMode = await detectMode();
      if (currentMode === 'file') {
        const res = await fetchImpl(`${baseUrl}/api/lyrics`, { method: 'GET' });
        if (!res.ok) throw new Error('读取本地曲库失败');
        const data = await res.json();
        return Array.isArray(data?.items) ? data.items : [];
      }
      const map = readLocalMap();
      return Object.values(map)
        .map(toSummary)
        .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
    }

    async function getSong(id) {
      const currentMode = await detectMode();
      if (currentMode === 'file') {
        const res = await fetchImpl(`${baseUrl}/api/lyrics/${encodeURIComponent(id)}`, {
          method: 'GET',
        });
        if (res.status === 404) return null;
        if (!res.ok) throw new Error('读取歌词文件失败');
        return await res.json();
      }
      const map = readLocalMap();
      return map[id] || null;
    }

    async function saveSong(song) {
      const currentMode = await detectMode();
      const payload = {
        ...song,
        title: String(song?.title || '').trim() || deriveSongTitle(song?.lyrics),
      };

      if (currentMode === 'file') {
        const isUpdate = Boolean(payload.id);
        const url = isUpdate
          ? `${baseUrl}/api/lyrics/${encodeURIComponent(payload.id)}`
          : `${baseUrl}/api/lyrics`;
        const res = await fetchImpl(url, {
          method: isUpdate ? 'PUT' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (!res.ok) throw new Error('保存歌词到本地文件失败');
        return await res.json();
      }

      const map = readLocalMap();
      const now = new Date().toISOString();
      const id = payload.id || `song_${Date.now()}_${Math.random().toString(16).slice(2, 8)}`;
      const existing = map[id];
      const record = {
        id,
        title: payload.title,
        lyrics: String(payload.lyrics ?? existing?.lyrics ?? ''),
        html: String(payload.html ?? existing?.html ?? ''),
        enableTranslation: Boolean(payload.enableTranslation ?? existing?.enableTranslation ?? true),
        translationStyle:
          payload.translationStyle === 'literal' ? 'literal' : 'natural',
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      };
      map[id] = record;
      writeLocalMap(map);
      return record;
    }

    async function deleteSong(id) {
      const currentMode = await detectMode();
      if (currentMode === 'file') {
        const res = await fetchImpl(`${baseUrl}/api/lyrics/${encodeURIComponent(id)}`, {
          method: 'DELETE',
        });
        if (res.status === 404) return false;
        if (!res.ok) throw new Error('删除本地歌词文件失败');
        return true;
      }
      const map = readLocalMap();
      if (!map[id]) return false;
      delete map[id];
      writeLocalMap(map);
      return true;
    }

    return {
      detectMode,
      listSongs,
      getSong,
      saveSong,
      deleteSong,
    };
  }

  Furigana.storage = {
    deriveSongTitle,
    countLyricLines,
    isSameSongLyrics,
    createStorageClient,
  };
})();
