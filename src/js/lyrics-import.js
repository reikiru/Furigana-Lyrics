(() => {
  const Furigana = (globalThis.Furigana = globalThis.Furigana || {});

  const LRC_META_RE = /^\s*\[(?:ti|ar|al|by|offset|re|ve|length):[^\]]*\]\s*$/i;
  const LRC_TIME_RE = /\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\]/g;
  const HEADER_CREDIT_RE =
    /^(?:作词|作詞|作曲|编曲|編曲|制作人|製作人|演唱|歌|词|詞|曲|混音|母带|录音|吉他|贝斯|鼓|键盘|和声|统筹|监制|出品|发行|OP|SP)\s*[:：]/i;

  function extractNeteaseSongId(input) {
    const raw = String(input || '').trim();
    if (!raw) return null;
    if (/^\d{4,15}$/.test(raw)) return raw;
    const match = raw.match(/[?&#]id=(\d{4,15})/i) || raw.match(/\/song\/(\d{4,15})/i);
    return match ? match[1] : null;
  }

  function cleanLrcLyrics(rawLrc) {
    const rawLines = String(rawLrc || '')
      .replace(/\r\n/g, '\n')
      .split('\n');

    const cleaned = [];
    let passedHeader = false;

    for (const rawLine of rawLines) {
      const trimmed = rawLine.trim();
      if (LRC_META_RE.test(trimmed)) continue;
      if (trimmed.startsWith('{"t":') && trimmed.endsWith('}')) continue;

      const text = trimmed.replace(LRC_TIME_RE, '').trim();
      if (!passedHeader && text && HEADER_CREDIT_RE.test(text)) {
        continue;
      }

      if (text) {
        passedHeader = true;
        cleaned.push(text);
      } else if (cleaned.length > 0 && cleaned[cleaned.length - 1] !== '') {
        cleaned.push('');
      }
    }

    while (cleaned.length > 0 && cleaned[cleaned.length - 1] === '') {
      cleaned.pop();
    }
    return cleaned.join('\n');
  }

  async function searchLrclib(query, { fetchImpl = globalThis.fetch?.bind(globalThis), signal } = {}) {
    const q = String(query || '').trim();
    if (!q) throw new Error('请输入歌名或歌手关键词');
    if (!fetchImpl) throw new Error('当前环境不支持网络请求');

    const url = `https://lrclib.net/api/search?q=${encodeURIComponent(q)}`;
    const res = await fetchImpl(url, {
      method: 'GET',
      signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      throw new Error(`LRCLIB 搜索失败（HTTP ${res.status}）`);
    }

    const list = await res.json();
    if (!Array.isArray(list)) return [];

    return list
      .map((item) => {
        const plain = String(item?.plainLyrics || '').trim();
        const synced = item?.syncedLyrics ? cleanLrcLyrics(item.syncedLyrics) : '';
        const lyrics = plain || synced;
        return {
          id: item?.id,
          trackName: String(item?.trackName || '').trim(),
          artistName: String(item?.artistName || '').trim(),
          albumName: String(item?.albumName || '').trim(),
          duration: Number(item?.duration) || 0,
          lyrics,
        };
      })
      .filter((item) => item.lyrics.length > 0);
  }

  async function fetchNeteaseLyrics(
    input,
    { fetchImpl = globalThis.fetch?.bind(globalThis), baseUrl = '', signal } = {}
  ) {
    const songId = extractNeteaseSongId(input);
    if (!songId) {
      throw new Error('未识别到网易云歌曲 ID，请粘贴分享链接或纯数字 ID');
    }
    if (!fetchImpl) throw new Error('当前环境不支持网络请求');

    const res = await fetchImpl(`${baseUrl}/api/import/netease?id=${encodeURIComponent(songId)}`, {
      method: 'GET',
      signal,
      headers: { Accept: 'application/json' },
    });

    let payload = {};
    try {
      payload = await res.json();
    } catch {
      // ignore non-json body
    }

    if (!res.ok) {
      throw new Error(payload?.error || `网易云歌词获取失败（HTTP ${res.status}）`);
    }

    const lyrics = cleanLrcLyrics(payload?.lyrics || '');
    if (!lyrics) {
      throw new Error('该歌曲暂无可用歌词或为纯音乐');
    }

    return {
      id: songId,
      title: String(payload?.title || '').trim(),
      artist: String(payload?.artist || '').trim(),
      lyrics,
    };
  }

  Furigana.lyricsImport = {
    extractNeteaseSongId,
    cleanLrcLyrics,
    searchLrclib,
    fetchNeteaseLyrics,
  };
})();
