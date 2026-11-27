import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFileStore } from '../scripts/lyrics-store.mjs';

test('createFileStore persists songs as local JSON files with full CRUD', () => {
  const dir = mkdtempSync(join(tmpdir(), 'furigana-store-'));
  const dataDir = join(dir, 'lyrics');
  const store = createFileStore(dataDir);

  try {
    assert.deepEqual(store.list(), []);

    const created = store.save({
      lyrics: '今日まで生きてみました\n僕の影は伸びるばかりですが',
      html: '<ruby>今日<rt>きょう</rt></ruby>まで\n<p>试着活到了今天</p>',
      enableTranslation: true,
      translationStyle: 'natural',
    });
    assert.ok(created.id);
    assert.equal(created.title, '今日まで生きてみました');
    const filePath = join(dataDir, `${created.id}.json`);
    assert.equal(existsSync(filePath), true);

    const fetched = store.get(created.id);
    assert.equal(fetched.html, created.html);

    const updated = store.save({
      id: created.id,
      title: '今日まで生きてみました（收藏）',
      lyrics: created.lyrics,
      html: created.html,
      enableTranslation: true,
      translationStyle: 'natural',
    });
    assert.equal(updated.title, '今日まで生きてみました（收藏）');

    const listed = store.list();
    assert.equal(listed.length, 1);
    assert.equal(listed[0].title, '今日まで生きてみました（收藏）');
    assert.equal(listed[0].hasTranslation, true);
    assert.equal(listed[0].lineCount, 2);

    assert.equal(store.remove(created.id), true);
    assert.equal(existsSync(filePath), false);
    assert.equal(store.get(created.id), null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createFileStore rejects invalid ids to prevent path traversal', () => {
  const dir = mkdtempSync(join(tmpdir(), 'furigana-store-'));
  const store = createFileStore(join(dir, 'lyrics'));
  try {
    assert.throws(() => store.get('../outside'), /Invalid song id/);
    assert.throws(() => store.remove('bad..id'), /Invalid song id/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
