import { createServer } from 'node:http';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { readFile } from 'node:fs/promises';

const db = new DatabaseSync(process.env.CAMPAIGN_DATABASE || 'campaign.sqlite');
db.exec(`CREATE TABLE IF NOT EXISTS members (id TEXT PRIMARY KEY, name TEXT NOT NULL, secret TEXT UNIQUE NOT NULL, gm INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS records (id TEXT PRIMARY KEY, kind TEXT NOT NULL, owner TEXT NOT NULL, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS setting (key TEXT PRIMARY KEY, value TEXT NOT NULL);`);
const hash = code => createHash('sha256').update(code).digest('hex');
const code = () => randomBytes(24).toString('base64url');
if (!db.prepare('SELECT id FROM members WHERE gm = 1').get()) {
  const access = code();
  db.prepare('INSERT INTO members VALUES (?, ?, ?, 1)').run(randomUUID(), 'GM', hash(access));
  console.log('Campaign GM access code:', access);
}
const routes = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/campaign.mjs', ['campaign.mjs', 'text/javascript; charset=utf-8']],
  ['/campaign.css', ['campaign.css', 'text/css; charset=utf-8']],
]);
const members = db.prepare('SELECT id, name, gm FROM members WHERE secret = ?');
const records = db.prepare('SELECT * FROM records');
const record = db.prepare('SELECT * FROM records WHERE id = ?');
const activeScene = db.prepare("SELECT value FROM setting WHERE key = 'scene'");
const writeScene = db.prepare("INSERT INTO setting VALUES ('scene', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value");
const writeRecord = db.prepare('INSERT INTO records VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data');
const field = (obj, key, limit = 200) => typeof obj[key] === 'string' ? obj[key].trim().slice(0, limit) : '';
const number = (obj, key, min, max) => Number.isInteger(obj[key]) ? Math.max(min, Math.min(max, obj[key])) : min;
const bad = (status, message) => Object.assign(new Error(message), { status });

function sceneData(data) {
  const image = field(data, 'image', 2_800_000);
  if (image && !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(image)) throw bad(400, 'Choose a PNG, JPEG, or WebP map.');
  const pins = Array.isArray(data.pins) ? data.pins.slice(0, 300).map(pin => {
    if (!pin || !Number.isFinite(pin.x) || !Number.isFinite(pin.y) || pin.x < 0 || pin.x > 1 || pin.y < 0 || pin.y > 1) {
      throw bad(400, 'A pin is outside the map.');
    }
    return { id: field(pin, 'id', 50) || randomUUID(), x: pin.x, y: pin.y,
      title: field(pin, 'title') || 'Map pin', notes: field(pin, 'notes', 12000), shared: pin.shared === true };
  }) : [];
  return { name: field(data, 'name') || 'Untitled scene', image, pins };
}

function sheetData(data) {
  const max = number(data, 'max', 1, 999);
  return {
    name: field(data, 'name') || 'Untitled character', ancestry: field(data, 'ancestry'), heritage: field(data, 'heritage'),
    class: field(data, 'class'), background: field(data, 'background'), level: number(data, 'level', -1, 25),
    max, hp: number(data, 'hp', 0, max), ac: number(data, 'ac', 0, 99),
    stats: field(data, 'stats', 12000), notes: field(data, 'notes', 12000),
  };
}

async function body(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 6_000_000) throw bad(413, 'The request is too large.');
    chunks.push(chunk);
  }
  let data;
  try { data = JSON.parse(Buffer.concat(chunks)); } catch { throw bad(400, 'Invalid JSON.'); }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw bad(400, 'Invalid record.');
  return data;
}

function state(user) {
  const active = activeScene.get()?.value ?? null;
  const entries = [];
  for (const row of records.iterate()) {
    if (!user.gm && (row.kind === 'sheet' && row.owner !== user.id ||
      row.kind === 'scene' && row.id !== active || row.kind === 'npc' || row.kind === 'note')) continue;
    const data = JSON.parse(row.data);
    if (row.kind === 'scene' && !user.gm) data.pins = data.pins.filter(pin => pin.shared);
    entries.push({ id: row.id, kind: row.kind, ...data });
  }
  return { user, active, entries };
}

async function api(req, path) {
  const key = (req.headers.authorization || '').match(/^Bearer ([A-Za-z0-9_-]{32})$/)?.[1];
  const user = key && members.get(hash(key));
  if (!user) throw bad(401, 'Enter a valid campaign access code.');
  if (req.method === 'GET' && path === '/api/state') return state(user);
  if (req.method !== 'POST') throw bad(404, 'Not found.');
  const data = await body(req);
  if (path === '/api/invite' && user.gm) {
    const name = field(data, 'name', 80);
    if (!name) throw bad(400, 'Enter the player’s display name.');
    const access = code();
    db.prepare('INSERT INTO members VALUES (?, ?, ?, 0)').run(randomUUID(), name, hash(access));
    return { access };
  }
  if (path === '/api/activate' && user.gm) {
    if (record.get(field(data, 'id'))?.kind !== 'scene') throw bad(404, 'Scene not found.');
    writeScene.run(data.id);
    return {};
  }
  if (path === '/api/save') {
    const kind = field(data, 'kind');
    if (!['sheet', 'npc', 'scene', 'note'].includes(kind)) throw bad(400, 'Unknown record type.');
    if (!user.gm && kind !== 'sheet') throw bad(403, 'Only the GM can edit that record.');
    const requestedId = field(data, 'id');
    const previous = requestedId && record.get(requestedId);
    if (requestedId && (!previous || previous.kind !== kind || !user.gm && previous.owner !== user.id)) {
      throw bad(404, 'Record not found.');
    }
    const id = previous?.id || randomUUID();
    const stored = kind === 'scene' ? sceneData(data)
      : kind === 'note' ? { name: field(data, 'name') || 'Untitled note', notes: field(data, 'notes', 12000) }
      : sheetData(data);
    writeRecord.run(id, kind, previous?.owner || user.id, JSON.stringify(stored));
    return { id };
  }
  throw bad(404, 'Not found.');
}

createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'");
  try {
    const path = new URL(req.url, 'http://localhost').pathname;
    if (path.startsWith('/api/')) {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify(await api(req, path)));
      return;
    }
    const entry = routes.get(path);
    if (req.method !== 'GET' || !entry) throw bad(404, 'Not found.');
    res.setHeader('Content-Type', entry[1]);
    res.end(await readFile(new URL(entry[0], import.meta.url)));
  } catch (error) {
    res.writeHead(error.status || 500, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: error.status ? error.message : 'Server error.' }));
    if (!error.status) console.error(error);
  }
}).listen(Number(process.env.PORT || 8080), process.env.HOST || '127.0.0.1', () => {
  console.log('Lantern Table campaign server is listening.');
});
