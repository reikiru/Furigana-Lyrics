import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/js/storage.js';

const {
  deriveSongTitle,
  countLyricLines,
  isSameSongLyrics,
  createStorageClient,
} = globalThis.Furigana.storage;

function makeMemoryLocalStorage() {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
}

test('deriveSongTitle extracts first non-empty line and falls back cleanly', () => {
  assert.equal(deriveSongTitle('\n  夢を見たんだ \n夜空に浮かぶ星が'), '夢を見たんだ');
  assert.equal(deriveSongTitle('   \n\n  '), '未命名歌词');
  const longLine = 'あ'.repeat(50);
  assert.equal(deriveSongTitle(longLine).length, 37); // 36 chars + ellipsis
});

test('countLyricLines counts non-empty lines', () => {
  assert.equal(countLyricLines('line1\n\nline2\n  \nline3'), 3);
  assert.equal(countLyricLines(''), 0);
});

test('createStorageClient falls back to localStorage CRUD when backend is unavailable', async () => {
  const local = makeMemoryLocalStorage();
  const client = createStorageClient({
    fetchImpl: async () => {
      throw new Error('offline');
    },
    localStorageImpl: local,
  });

  const mode = await client.detectMode();
  assert.equal(mode, 'local');

  const saved1 = await client.saveSong({
    lyrics: '夢を見たんだ\n夜空に浮かぶ星が',
    html: '<ruby>夢<rt>ゆめ</rt></ruby>\n<p>梦</p>',
    enableTranslation: true,
    translationStyle: 'natural',
  });
  assert.ok(saved1.id);
  assert.equal(saved1.title, '夢を見たんだ');

  await new Promise((r) => setTimeout(r, 5));
  const saved2 = await client.saveSong({
    title: '第二首',
    lyrics: '風の匂い',
    html: '<ruby>風<rt>かぜ</rt></ruby>',
    enableTranslation: false,
    translationStyle: 'literal',
  });

  const list = await client.listSongs();
  assert.equal(list.length, 2);
  assert.equal(list[0].id, saved2.id);

  const fetched = await client.getSong(saved1.id);
  assert.equal(fetched.html, saved1.html);

  const renamed = await client.saveSong({ ...fetched, title: '改名后' });
  assert.equal(renamed.title, '改名后');
  assert.equal((await client.getSong(saved1.id)).title, '改名后');

  const ok = await client.deleteSong(saved1.id);
  assert.equal(ok, true);
  assert.equal((await client.listSongs()).length, 1);
  assert.equal(await client.getSong(saved1.id), null);
});

test('createStorageClient uses file backend API when /api/health reports file storage', async () => {
  const requests = [];
  const client = createStorageClient({
    fetchImpl: async (url, init = {}) => {
      requests.push({ url, method: init.method || 'GET', body: init.body });
      if (url.endsWith('/api/health')) {
        return { ok: true, json: async () => ({ ok: true, storage: 'file' }) };
      }
      if (url.endsWith('/api/lyrics') && (init.method || 'GET') === 'POST') {
        const body = JSON.parse(init.body);
        return {
          ok: true,
          json: async () => ({ id: 'song_1', ...body, title: body.title || '夢を見たんだ' }),
        };
      }
      if (url.endsWith('/api/lyrics') && (init.method || 'GET') === 'GET') {
        return {
          ok: true,
          json: async () => ({ items: [{ id: 'song_1', title: '夢を見たんだ', hasTranslation: true }] }),
        };
      }
      if (url.endsWith('/api/lyrics/song_1') && (init.method || 'GET') === 'DELETE') {
        return { ok: true, json: async () => ({ ok: true }) };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    },
    localStorageImpl: makeMemoryLocalStorage(),
  });

  assert.equal(await client.detectMode(), 'file');
  const saved = await client.saveSong({ lyrics: '夢を見たんだ', html: '<ruby>夢<rt>ゆめ</rt></ruby>' });
  assert.equal(saved.id, 'song_1');
  const list = await client.listSongs();
  assert.equal(list.length, 1);
  assert.equal(await client.deleteSong('song_1'), true);
});

test('isSameSongLyrics distinguishes minor edits on same song from pasting a new song', () => {
  const song1 = '今日まで生きてみました\n僕の影は伸びるばかりですが\n別れは必ず来るけれど';
  const song1MinorEdit = '今日まで生きてみました\n僕の影は伸びるばかりですが\n別れは必ず来るけれど\nくるけれど';
  const song2 = '夢を見たんだ\n夜空に浮かぶ星が\n手を伸ばせば届きそうで';

  assert.equal(isSameSongLyrics(song1, song1), true);
  assert.equal(isSameSongLyrics(song1, song1MinorEdit), true);
  assert.equal(isSameSongLyrics(song1, song2), false);
  assert.equal(isSameSongLyrics('', song2), false);
});
