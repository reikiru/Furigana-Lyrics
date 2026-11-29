import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/js/lyrics-batch.js';
import {
  fetchNeteasePlaylist,
  fetchNeteaseAlbum,
  normalizePlaylistTracks,
  normalizeAlbumTracks,
} from '../scripts/lyrics-fetcher.mjs';

const {
  parseImportInput,
  parseTrackLine,
  pickBestLrclibMatch,
} = globalThis.Furigana.lyricsBatch;

test('parseTrackLine splits "title - artist" and keeps bare titles', () => {
  assert.deepEqual(parseTrackLine('海屿你 - 马也Crabbit'), {
    title: '海屿你',
    artist: '马也Crabbit',
  });
  assert.deepEqual(parseTrackLine('夜に駆ける — YOASOBI'), {
    title: '夜に駆ける',
    artist: 'YOASOBI',
  });
  assert.deepEqual(parseTrackLine('昆虫ロック / ゆらゆら帝国'), {
    title: '昆虫ロック',
    artist: 'ゆらゆら帝国',
  });
  assert.deepEqual(parseTrackLine('なんとなく梦を'), {
    title: 'なんとなく梦を',
    artist: '',
  });
});

test('parseTrackLine strips list numbering prefixes', () => {
  assert.deepEqual(parseTrackLine('1. 夜に駆ける - YOASOBI'), {
    title: '夜に駆ける',
    artist: 'YOASOBI',
  });
  assert.deepEqual(parseTrackLine('12、海屿你'), { title: '海屿你', artist: '' });
  assert.deepEqual(parseTrackLine('- 降温 - Zzh'), { title: '降温', artist: 'Zzh' });
});

test('parseImportInput recognises playlist, album and song links', () => {
  assert.deepEqual(parseImportInput('https://music.163.com/playlist?id=3778678'), [
    { kind: 'playlist', id: '3778678' },
  ]);
  assert.deepEqual(parseImportInput('https://music.163.com/#/playlist?id=3778678'), [
    { kind: 'playlist', id: '3778678' },
  ]);
  assert.deepEqual(parseImportInput('https://music.163.com/album?id=2081100'), [
    { kind: 'album', id: '2081100' },
  ]);
  assert.deepEqual(parseImportInput('https://music.163.com/#/song?id=29724559'), [
    { kind: 'song', id: '29724559' },
  ]);
  assert.deepEqual(parseImportInput('29724559'), [{ kind: 'song', id: '29724559' }]);
});

test('parseImportInput extracts links from share text', () => {
  const share =
    '分享歌单: 热歌榜 (https://music.163.com/playlist?id=3778678&userid=1)';
  assert.deepEqual(parseImportInput(share), [{ kind: 'playlist', id: '3778678' }]);
});

test('parseImportInput treats plain lines as searchable tracks and skips blanks', () => {
  const text = ['海屿你 - 马也Crabbit', '', '   ', 'なんとなく梦を'].join('\n');
  assert.deepEqual(parseImportInput(text), [
    { kind: 'text', title: '海屿你', artist: '马也Crabbit' },
    { kind: 'text', title: 'なんとなく梦を', artist: '' },
  ]);
});

test('parseImportInput reports unrecognised lines instead of dropping them silently', () => {
  assert.deepEqual(parseImportInput('https://example.com/abc'), [
    { kind: 'unsupported', raw: 'https://example.com/abc' },
  ]);
});

test('parseImportInput deduplicates repeated entries but keeps order', () => {
  const text = [
    '海屿你 - 马也Crabbit',
    '海屿你 - 马也Crabbit',
    'https://music.163.com/song?id=29724559',
    '29724559',
    '降温 - Zzh',
  ].join('\n');
  assert.deepEqual(parseImportInput(text), [
    { kind: 'text', title: '海屿你', artist: '马也Crabbit' },
    { kind: 'song', id: '29724559' },
    { kind: 'text', title: '降温', artist: 'Zzh' },
  ]);
});

test('normalizePlaylistTracks reads name and artist from either payload shape', () => {
  const payload = {
    playlist: {
      name: '热歌榜',
      trackCount: 2,
      tracks: [
        { id: 1973665667, name: '海屿你', ar: [{ name: '马也Crabbit' }] },
        { id: 287398, name: '我不难过', artists: [{ name: '孙燕姿' }] },
      ],
    },
  };
  assert.deepEqual(normalizePlaylistTracks(payload), {
    name: '热歌榜',
    tracks: [
      { id: '1973665667', title: '海屿你', artist: '马也Crabbit' },
      { id: '287398', title: '我不难过', artist: '孙燕姿' },
    ],
  });
});

test('normalizeAlbumTracks reads the top-level songs array', () => {
  const payload = {
    album: { id: 2081100, name: '3x3x3' },
    songs: [{ id: 22684159, name: '昆虫ロック', ar: [{ name: 'ゆらゆら帝国' }] }],
  };
  assert.deepEqual(normalizeAlbumTracks(payload), {
    name: '3x3x3',
    tracks: [{ id: '22684159', title: '昆虫ロック', artist: 'ゆらゆら帝国' }],
  });
});

test('normalize functions drop entries without id or title', () => {
  const payload = {
    playlist: { name: 'x', tracks: [{ id: null, name: 'A' }, { id: 5 }, { id: 6, name: 'B' }] },
  };
  assert.equal(normalizePlaylistTracks(payload).tracks.length, 1);
});

test('pickBestLrclibMatch prefers the same artist over a title-only hit', () => {
  const items = [
    { trackName: '铅笔', artistName: '其他乐队', lyrics: 'wrong' },
    { trackName: '铅笔', artistName: '李志', lyrics: 'right' },
  ];
  assert.equal(pickBestLrclibMatch(items, { title: '铅笔', artist: '李志' })?.lyrics, 'right');
});

test('pickBestLrclibMatch falls back to a unique title hit and gives up on ambiguity', () => {
  const single = [{ trackName: '逝去的爱', artistName: '某某', lyrics: 'only' }];
  assert.equal(pickBestLrclibMatch(single, { title: '逝去的爱', artist: '江智民' })?.lyrics, 'only');

  const ambiguous = [
    { trackName: '逝去的爱', artistName: 'A', lyrics: 'a' },
    { trackName: '逝去的爱', artistName: 'B', lyrics: 'b' },
  ];
  assert.equal(pickBestLrclibMatch(ambiguous, { title: '逝去的爱', artist: '江智民' }), null);
  assert.equal(pickBestLrclibMatch([], { title: 'x', artist: 'y' }), null);
});

function makeFetchStub(routes) {
  const calls = [];
  const impl = async (url) => {
    calls.push(String(url));
    for (const [pattern, payload] of routes) {
      if (String(url).includes(pattern)) {
        return { ok: true, status: 200, json: async () => payload };
      }
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };
  return { impl, calls };
}

test('fetchNeteasePlaylist returns clean track metadata', async () => {
  const { impl, calls } = makeFetchStub([
    [
      'playlist/detail',
      {
        code: 200,
        playlist: {
          name: '热歌榜',
          trackCount: 1,
          tracks: [{ id: 1973665667, name: '海屿你', ar: [{ name: '马也Crabbit' }] }],
        },
      },
    ],
  ]);

  const result = await fetchNeteasePlaylist('https://music.163.com/playlist?id=3778678', {
    fetchImpl: impl,
  });

  assert.equal(result.name, '热歌榜');
  assert.deepEqual(result.tracks, [
    { id: '1973665667', title: '海屿你', artist: '马也Crabbit' },
  ]);
  assert.match(calls[0], /playlist\/detail\?id=3778678/);
});

test('fetchNeteasePlaylist fills in missing tracks via song/detail batches', async () => {
  const { impl, calls } = makeFetchStub([
    [
      'playlist/detail',
      {
        code: 200,
        playlist: {
          name: '大歌单',
          trackCount: 2,
          tracks: [{ id: 11, name: 'A', ar: [{ name: 'X' }] }],
          trackIds: [{ id: 11 }, { id: 22 }],
        },
      },
    ],
    [
      'song/detail',
      { songs: [{ id: 22, name: 'B', artists: [{ name: 'Y' }] }] },
    ],
  ]);

  const result = await fetchNeteasePlaylist('3778678', { fetchImpl: impl });

  assert.deepEqual(result.tracks, [
    { id: '11', title: 'A', artist: 'X' },
    { id: '22', title: 'B', artist: 'Y' },
  ]);
  assert.ok(calls.some((url) => url.includes('song/detail') && url.includes('22')));
});

test('fetchNeteaseAlbum returns album name and songs', async () => {
  const { impl, calls } = makeFetchStub([
    [
      'v1/album/2081100',
      {
        code: 200,
        album: { id: 2081100, name: '3x3x3' },
        songs: [{ id: 22684159, name: '昆虫ロック', ar: [{ name: 'ゆらゆら帝国' }] }],
      },
    ],
  ]);

  const result = await fetchNeteaseAlbum('https://music.163.com/album?id=2081100', {
    fetchImpl: impl,
  });

  assert.equal(result.name, '3x3x3');
  assert.deepEqual(result.tracks, [
    { id: '22684159', title: '昆虫ロック', artist: 'ゆらゆら帝国' },
  ]);
  assert.match(calls[0], /v1\/album\/2081100/);
});

test('fetchNeteasePlaylist rejects non-playlist input', async () => {
  await assert.rejects(() => fetchNeteasePlaylist('不是链接', { fetchImpl: async () => ({}) }), {
    message: /歌单/,
  });
});

test('fetchNeteaseAlbum rejects non-album input', async () => {
  await assert.rejects(() => fetchNeteaseAlbum('不是链接', { fetchImpl: async () => ({}) }), {
    message: /专辑/,
  });
});
