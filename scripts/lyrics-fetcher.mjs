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

export const NETEASE_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
  Referer: 'https://music.163.com/',
};

export async function fetchNeteaseSong(input, { fetchImpl = globalThis.fetch } = {}) {
  const id = extractNeteaseSongId(input);
  if (!id) {
    throw new Error('无效的网易云歌曲 ID');
  }

  const headers = NETEASE_HEADERS;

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

export function extractNeteasePlaylistId(input) {
  const raw = String(input || '').trim();
  if (!raw) return null;
  if (/^\d{4,15}$/.test(raw)) return raw;
  const match =
    raw.match(/playlist\?[^\s#]*\bid=(\d{4,15})/i) || raw.match(/\/playlist\/(\d{4,15})/i);
  return match ? match[1] : null;
}

export function extractNeteaseAlbumId(input) {
  const raw = String(input || '').trim();
  if (!raw) return null;
  if (/^\d{4,15}$/.test(raw)) return raw;
  const match = raw.match(/album\?[^\s#]*\bid=(\d{4,15})/i) || raw.match(/\/album\/(\d{4,15})/i);
  return match ? match[1] : null;
}

function normalizeTrack(raw) {
  const id = raw?.id;
  const title = String(raw?.name || '').trim();
  if (!id || !title) return null;
  const artists = raw?.ar || raw?.artists || [];
  const artist = Array.isArray(artists)
    ? artists.map((a) => a?.name).filter(Boolean).join(' / ')
    : '';
  return { id: String(id), title, artist };
}

export function normalizePlaylistTracks(payload) {
  const playlist = payload?.playlist || {};
  const tracks = (Array.isArray(playlist.tracks) ? playlist.tracks : [])
    .map(normalizeTrack)
    .filter(Boolean);
  return { name: String(playlist.name || '').trim(), tracks };
}

export function normalizeAlbumTracks(payload) {
  const tracks = (Array.isArray(payload?.songs) ? payload.songs : [])
    .map(normalizeTrack)
    .filter(Boolean);
  return { name: String(payload?.album?.name || '').trim(), tracks };
}

async function fetchSongDetails(ids, fetchImpl) {
  const url = `https://music.163.com/api/song/detail/?ids=[${ids.join(',')}]`;
  const res = await fetchImpl(url, { headers: NETEASE_HEADERS });
  if (!res.ok) throw new Error(`网易云歌曲详情接口返回 HTTP ${res.status}`);
  const data = await res.json();
  const songs = Array.isArray(data?.songs) ? data.songs : [];
  return songs.map(normalizeTrack).filter(Boolean);
}

/**
 * Expand a NetEase playlist link/id into ordered track metadata.
 * Playlists longer than the inline `tracks` payload are filled in through
 * `song/detail` batches so a 1000+ track list still comes back complete.
 */
export async function fetchNeteasePlaylist(
  input,
  { fetchImpl = globalThis.fetch, batchSize = 200 } = {}
) {
  const id = extractNeteasePlaylistId(input);
  if (!id) throw new Error('无效的网易云歌单 ID');

  const url = `https://music.163.com/api/v6/playlist/detail?id=${id}&n=1000&s=8`;
  const res = await fetchImpl(url, { headers: NETEASE_HEADERS });
  if (!res.ok) throw new Error(`网易云歌单接口返回 HTTP ${res.status}`);

  const payload = await res.json();
  if (!payload?.playlist) throw new Error('未找到该歌单（歌单不存在或未公开）');

  const { name, tracks } = normalizePlaylistTracks(payload);
  const order = (Array.isArray(payload.playlist.trackIds) ? payload.playlist.trackIds : [])
    .map((item) => (item?.id ? String(item.id) : null))
    .filter(Boolean);
  if (order.length === 0) return { id, name, tracks };

  const byId = new Map(tracks.map((track) => [track.id, track]));
  const missing = order.filter((trackId) => !byId.has(trackId));
  for (let i = 0; i < missing.length; i += batchSize) {
    const batch = missing.slice(i, i + batchSize);
    const fetched = await fetchSongDetails(batch, fetchImpl);
    for (const track of fetched) byId.set(track.id, track);
  }

  const ordered = order.map((trackId) => byId.get(trackId)).filter(Boolean);
  return { id, name, tracks: ordered.length > 0 ? ordered : tracks };
}

export async function fetchNeteaseAlbum(input, { fetchImpl = globalThis.fetch } = {}) {
  const id = extractNeteaseAlbumId(input);
  if (!id) throw new Error('无效的网易云专辑 ID');

  const url = `https://music.163.com/api/v1/album/${id}`;
  const res = await fetchImpl(url, { headers: NETEASE_HEADERS });
  if (!res.ok) throw new Error(`网易云专辑接口返回 HTTP ${res.status}`);

  const payload = await res.json();
  if (!payload?.album) throw new Error('未找到该专辑（专辑不存在或未公开）');

  const { name, tracks } = normalizeAlbumTracks(payload);
  return { id, name, tracks };
}
