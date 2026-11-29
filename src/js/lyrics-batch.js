(() => {
  const Furigana = (globalThis.Furigana = globalThis.Furigana || {});

  const URL_RE = /https?:\/\/[^\s)）】"'<>]+/g;
  const TRACK_NUMBER_PREFIX_RE = /^(?:\d{1,3}[.)、．]\s*|[-–—•·]\s+)/;
  const TRACK_SPLIT_RE = /^(.*?)\s+(?:[-–—−]|\/|／)\s+(.*)$/;
  const SHARE_PREFIX_RE = /^分享\S*\s*[:：]?\s*/;
  const HAS_LETTER_RE = /\p{L}/u;

  function extractNeteaseSongId(input) {
    const raw = String(input || '').trim();
    if (!raw) return null;
    if (/^\d{4,15}$/.test(raw)) return raw;
    const match = raw.match(/[?&#]id=(\d{4,15})/i) || raw.match(/\/song\/(\d{4,15})/i);
    return match ? match[1] : null;
  }

  function classifyNeteaseUrl(rawUrl) {
    const url = String(rawUrl || '');
    if (!/music\.163\.com/i.test(url)) return null;
    const tail = url.replace(/^https?:\/\/(?:y\.)?music\.163\.com/i, '');
    const idMatch = tail.match(/[?&#]id=(\d{4,15})/) || tail.match(/\/(\d{4,15})(?:[/?#]|$)/);
    const id = idMatch ? idMatch[1] : null;
    if (!id) return null;
    if (/playlist/i.test(tail)) return { kind: 'playlist', id };
    if (/album/i.test(tail)) return { kind: 'album', id };
    if (/song/i.test(tail)) return { kind: 'song', id };
    return null;
  }

  /**
   * Split one pasted line into title and artist.
   * Supports "title - artist", "title — artist" and "title / artist".
   */
  function parseTrackLine(line) {
    let text = String(line || '').trim();
    text = text.replace(TRACK_NUMBER_PREFIX_RE, '').trim();
    const match = text.match(TRACK_SPLIT_RE);
    if (match && match[1].trim() && match[2].trim()) {
      return { title: match[1].trim(), artist: match[2].trim() };
    }
    return { title: text, artist: '' };
  }

  function requestKey(request) {
    if (request.kind === 'text') {
      return `text:${request.title.toLowerCase()}::${request.artist.toLowerCase()}`;
    }
    if (request.kind === 'unsupported') return `unsupported:${request.raw}`;
    return `${request.kind}:${request.id}`;
  }

  /**
   * Turn a pasted blob into an ordered, de-duplicated list of import requests.
   * Recognises playlist / album / song links, bare song ids, and
   * "title - artist" lines that will be looked up on LRCLIB.
   */
  function parseImportInput(text) {
    const lines = String(text || '')
      .replace(/\r\n/g, '\n')
      .split('\n');
    const requests = [];
    const seen = new Set();

    const push = (request) => {
      const key = requestKey(request);
      if (seen.has(key)) return;
      seen.add(key);
      requests.push(request);
    };

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;

      const urls = line.match(URL_RE) || [];
      const recognised = [];
      for (const url of urls) {
        const request = classifyNeteaseUrl(url);
        if (request) recognised.push(request);
      }

      if (recognised.length > 0) {
        recognised.forEach(push);
        continue;
      }

      if (urls.length > 0) {
        push({ kind: 'unsupported', raw: line });
        continue;
      }

      if (/^\d{4,15}$/.test(line)) {
        push({ kind: 'song', id: line });
        continue;
      }

      const rest = line.replace(SHARE_PREFIX_RE, '').trim();
      if (!rest || !HAS_LETTER_RE.test(rest)) continue;

      push({ kind: 'text', ...parseTrackLine(rest) });
    }

    return requests;
  }

  function normalizeForMatch(value) {
    return String(value || '')
      .toLowerCase()
      .replace(/[\s\-–—_·・.'"“”‘’()（）[\]【】!?！？,，、:：;；]/g, '');
  }

  /**
   * Pick the LRCLIB result that matches a "title - artist" line.
   * Exact artist wins, then a unique title hit, then a loose artist match.
   */
  function pickBestLrclibMatch(items, { title = '', artist = '' } = {}) {
    const list = (Array.isArray(items) ? items : []).filter(
      (item) => item && String(item.lyrics || '').trim()
    );
    const wantedTitle = normalizeForMatch(title);
    if (!wantedTitle || list.length === 0) return null;

    const sameTitle = list.filter((item) => normalizeForMatch(item.trackName) === wantedTitle);
    if (sameTitle.length === 0) return null;

    const wantedArtist = normalizeForMatch(artist);
    if (!wantedArtist) {
      return sameTitle.length === 1 ? sameTitle[0] : null;
    }

    const exactArtist = sameTitle.find((item) => normalizeForMatch(item.artistName) === wantedArtist);
    if (exactArtist) return exactArtist;
    if (sameTitle.length === 1) return sameTitle[0];

    return (
      sameTitle.find((item) => {
        const found = normalizeForMatch(item.artistName);
        return found.includes(wantedArtist) || wantedArtist.includes(found);
      }) || null
    );
  }

  async function fetchCollection(
    request,
    { fetchImpl = globalThis.fetch?.bind(globalThis), baseUrl = '', signal } = {}
  ) {
    if (!fetchImpl) throw new Error('当前环境不支持网络请求');
    const res = await fetchImpl(
      `${baseUrl}/api/import/netease/${request.kind}?id=${encodeURIComponent(request.id)}`,
      { method: 'GET', signal, headers: { Accept: 'application/json' } }
    );
    let payload = {};
    try {
      payload = await res.json();
    } catch {
      // ignore non-json body
    }
    if (!res.ok) {
      throw new Error(payload?.error || `网易云${request.kind === 'album' ? '专辑' : '歌单'}读取失败`);
    }
    const tracks = Array.isArray(payload?.tracks) ? payload.tracks : [];
    if (tracks.length === 0) {
      throw new Error(`该${request.kind === 'album' ? '专辑' : '歌单'}没有可导入的曲目`);
    }
    return { id: request.id, name: String(payload?.name || '').trim(), tracks };
  }

  Furigana.lyricsBatch = {
    extractNeteaseSongId,
    classifyNeteaseUrl,
    parseTrackLine,
    parseImportInput,
    pickBestLrclibMatch,
    fetchCollection,
  };
})();
