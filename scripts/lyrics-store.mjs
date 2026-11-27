import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { randomBytes } from 'node:crypto';
import { join, resolve } from 'node:path';

const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,80}$/;

function assertValidId(id) {
  if (typeof id !== 'string' || !SAFE_ID_RE.test(id)) {
    throw new Error('Invalid song id');
  }
}

export function deriveTitle(lyrics, fallback = '未命名歌词') {
  const firstLine = String(lyrics || '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .find(Boolean);
  if (!firstLine) return fallback;
  return firstLine.length > 36 ? `${firstLine.slice(0, 36)}…` : firstLine;
}

export function countLyricLines(lyrics) {
  return String(lyrics || '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .filter((line) => line.trim() !== '').length;
}

function generateId() {
  const stamp = new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14);
  const rand = randomBytes(3).toString('hex');
  return `song_${stamp}_${rand}`;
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

export function createFileStore(dataDir) {
  const rootDir = resolve(dataDir);

  function ensureDir() {
    mkdirSync(rootDir, { recursive: true });
  }

  function filePathFor(id) {
    assertValidId(id);
    return join(rootDir, `${id}.json`);
  }

  function get(id) {
    const filePath = filePathFor(id);
    if (!existsSync(filePath)) return null;
    try {
      return JSON.parse(readFileSync(filePath, 'utf8'));
    } catch {
      return null;
    }
  }

  function list() {
    if (!existsSync(rootDir)) return [];
    const items = [];
    for (const name of readdirSync(rootDir)) {
      if (!name.endsWith('.json')) continue;
      const id = name.slice(0, -5);
      if (!SAFE_ID_RE.test(id)) continue;
      const rec = get(id);
      if (rec) items.push(toSummary(rec));
    }
    items.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
    return items;
  }

  function save(payload = {}) {
    ensureDir();
    const id = payload.id ? String(payload.id) : generateId();
    assertValidId(id);

    const existing = get(id);
    const now = new Date().toISOString();
    const lyrics = String(payload.lyrics ?? existing?.lyrics ?? '');
    const html = String(payload.html ?? existing?.html ?? '');
    const rawTitle = String(payload.title ?? '').trim();
    const title = rawTitle || deriveTitle(lyrics, existing?.title || '未命名歌词');

    const record = {
      id,
      title,
      lyrics,
      html,
      enableTranslation: Boolean(payload.enableTranslation ?? existing?.enableTranslation ?? true),
      translationStyle:
        payload.translationStyle === 'literal'
          ? 'literal'
          : existing?.translationStyle === 'literal' && !payload.translationStyle
            ? 'literal'
            : 'natural',
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };

    const target = filePathFor(id);
    const tmp = `${target}.${process.pid}.${randomBytes(3).toString('hex')}.tmp`;
    writeFileSync(tmp, JSON.stringify(record, null, 2), 'utf8');
    renameSync(tmp, target);
    return record;
  }

  function remove(id) {
    const filePath = filePathFor(id);
    if (!existsSync(filePath)) return false;
    unlinkSync(filePath);
    return true;
  }

  return { list, get, save, remove };
}
