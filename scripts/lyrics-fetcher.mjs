const LRC_META_RE = /^\s*\[(?:ti|ar|al|by|offset|re|ve|length):[^\]]*\]\s*$/i;
const LRC_TIME_RE = /\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\]/g;
const HEADER_CREDIT_RE =
  /^(?:作词|作詞|作曲|编曲|編曲|制作人|製作人|演唱|歌|词|詞|曲|混音|母带|录音|吉他|贝斯|鼓|键盘|和声|统筹|监制|出品|发行|OP|SP)\s*[:：]/i;

export function extractNeteaseSongId(input) {
  const raw = String(input || '').trim();
  if (!raw) return null;
  if (/^\d{4,15}$/.test(raw)) return raw;
  const match = raw.match(/[?&#]id=(\d{4,15})/i) || raw.match(/\/song\/(\d{4,15})/i);
  return match ? match[1] : null;
}

export function cleanLrcLyrics(rawLrc) {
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

export async function fetchNeteaseSong(input, { fetchImpl = globalThis.fetch } = {}) {
  const id = extractNeteaseSongId(input);
  if (!id) {
    throw new Error('无效的网易云歌曲 ID');
  }

  const headers = {
    'User-Agent':
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
    Referer: 'https://music.163.com/',
  };

  const lyricUrl = `https://music.163.com/api/song/lyric?os=pc&id=${id}&lv=-1`;
  const detailUrl = `https://music.163.com/api/song/detail/?id=${id}&ids=[${id}]`;

  const [lyricRes, detailRes] = await Promise.all([
    fetchImpl(lyricUrl, { headers }),
    fetchImpl(detailUrl, { headers }).catch(() => null),
  ]);

  if (!lyricRes.ok) {
    throw new Error(`网易云歌词接口返回 HTTP ${lyricRes.status}`);
  }

  const lyricData = await lyricRes.json();
  const rawLyric = lyricData?.lrc?.lyric || '';
  const lyrics = cleanLrcLyrics(rawLyric);
  if (!lyrics) {
    throw new Error('未找到该歌曲的歌词（可能是纯音乐或版权受限）');
  }

  let title = '';
  let artist = '';
  if (detailRes && detailRes.ok) {
    try {
      const detailData = await detailRes.json();
      const song = detailData?.songs?.[0];
      if (song) {
        title = String(song.name || '').trim();
        artist = Array.isArray(song.artists)
          ? song.artists.map((a) => a?.name).filter(Boolean).join(' / ')
          : '';
      }
    } catch {
      // song metadata is optional
    }
  }

  return { id, title, artist, lyrics };
}
