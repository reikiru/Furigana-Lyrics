import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/js/lyrics-import.js';
import { fetchNeteaseSong } from '../scripts/lyrics-fetcher.mjs';

const {
  extractNeteaseSongId,
  cleanLrcLyrics,
  searchLrclib,
  fetchNeteaseLyrics,
} = globalThis.Furigana.lyricsImport;

test('extractNeteaseSongId parses numeric IDs, URLs, and share snippets', () => {
  assert.equal(extractNeteaseSongId('22677434'), '22677434');
  assert.equal(extractNeteaseSongId('https://music.163.com/#/song?id=22677434'), '22677434');
  assert.equal(extractNeteaseSongId('song?id=1901371647'), '1901371647');
  assert.equal(extractNeteaseSongId('not a song link'), null);
});

test('cleanLrcLyrics strips timestamps, LRC metadata, JSON credits, and header credits', () => {
  const raw = [
    '[ti:夜に駆ける]',
    '[ar:YOASOBI]',
    '{"t":0,"c":[{"tx":"作词: Ayase"}]}',
    '[00:00.00] 作词 : Ayase',
    '[00:01.00] 作曲：Ayase',
    '[00:12.34]沈むように溶けてゆくように',
    '[00:16.50][01:20.00]二人だけの空が広がる夜に',
    '',
    '',
    '',
    '[00:24.10]さよならだけだった',
  ].join('\n');

  assert.equal(
    cleanLrcLyrics(raw),
    '沈むように溶けてゆくように\n二人だけの空が広がる夜に\n\nさよならだけだった'
  );
});

test('searchLrclib fetches and normalizes plain & synced lyrics from LRCLIB', async () => {
  let calledUrl = '';
  const results = await searchLrclib('夜に駆ける', {
    fetchImpl: async (url) => {
      calledUrl = url;
      return {
        ok: true,
        json: async () => [
          {
            id: 101,
            trackName: '夜に駆ける',
            artistName: 'YOASOBI',
            albumName: 'THE BOOK',
            duration: 261,
            plainLyrics: '沈むように溶けてゆくように\n二人だけの空が広がる夜に',
          },
          {
            id: 102,
            trackName: 'Instrumental',
            artistName: 'YOASOBI',
            instrumental: true,
            plainLyrics: '',
            syncedLyrics: '',
          },
          {
            id: 103,
            trackName: '夜に駆ける (Synced)',
            artistName: 'YOASOBI',
            syncedLyrics: '[00:12.34]沈むように溶けてゆくように',
          },
        ],
      };
    },
  });

  assert.match(calledUrl, /lrclib\.net\/api\/search\?q=/);
  assert.equal(results.length, 2);
  assert.equal(results[0].trackName, '夜に駆ける');
  assert.equal(results[1].lyrics, '沈むように溶けてゆくように');
});

test('fetchNeteaseLyrics calls local proxy with extracted song id', async () => {
  let requestedUrl = '';
  const song = await fetchNeteaseLyrics('https://music.163.com/#/song?id=22677434', {
    fetchImpl: async (url) => {
      requestedUrl = url;
      return {
        ok: true,
        json: async () => ({
          id: '22677434',
          title: 'Lemon',
          artist: '米津玄師',
          lyrics: '夢ならばどれほどよかったでしょう',
        }),
      };
    },
  });

  assert.equal(requestedUrl, '/api/import/netease?id=22677434');
  assert.equal(song.title, 'Lemon');
  assert.equal(song.lyrics, '夢ならばどれほどよかったでしょう');
});

test('fetchNeteaseSong fetches NetEase lyric & detail endpoints and cleans LRC', async () => {
  const result = await fetchNeteaseSong('22677434', {
    fetchImpl: async (url) => {
      if (url.includes('/api/song/lyric')) {
        return {
          ok: true,
          json: async () => ({
            lrc: { lyric: '[00:00.00] 作词 : 米津玄師\n[00:05.12]夢ならばどれほどよかったでしょう' },
          }),
        };
      }
      if (url.includes('/api/song/detail')) {
        return {
          ok: true,
          json: async () => ({
            songs: [{ name: 'Lemon', artists: [{ name: '米津玄師' }] }],
          }),
        };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    },
  });

  assert.equal(result.id, '22677434');
  assert.equal(result.title, 'Lemon');
  assert.equal(result.artist, '米津玄師');
  assert.equal(result.lyrics, '夢ならばどれほどよかったでしょう');
});
