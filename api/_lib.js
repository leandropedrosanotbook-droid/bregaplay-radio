const crypto = require('crypto');

const DB_URL = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const DB_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;

async function redis(cmd) {
  if (!DB_URL || !DB_TOKEN) throw new Error('NO_DB');
  const r = await fetch(DB_URL, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + DB_TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmd),
  });
  const j = await r.json();
  if (!r.ok || j.error) throw new Error(j.error || 'DB_ERROR');
  return j.result;
}

function secret() {
  return process.env.SESSION_SECRET || process.env.ADMIN_PASSWORD || '';
}
function sign(exp) {
  return crypto.createHmac('sha256', secret()).update(String(exp)).digest('hex');
}
function makeToken() {
  const exp = Date.now() + 12 * 3600 * 1000;
  return exp + '.' + sign(exp);
}
function checkToken(req) {
  const h = req.headers.authorization || '';
  const t = h.startsWith('Bearer ') ? h.slice(7) : '';
  const parts = t.split('.');
  if (parts.length !== 2 || !secret()) return false;
  const exp = parts[0], sig = parts[1];
  if (!(+exp > Date.now())) return false;
  const a = Buffer.from(sig), b = Buffer.from(sign(exp));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function clientIp(req) {
  return String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'x';
}
function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  try { return JSON.parse(req.body || '{}'); } catch (e) { return {}; }
}

const DEFAULT_CONFIG = { interval: 5, whatsapp: '', stream: '', sid: '1', metaInterval: 12, covers: true, items: [] };

async function getConfig() {
  try {
    const v = await redis(['GET', 'config']);
    return v ? Object.assign({}, DEFAULT_CONFIG, JSON.parse(v)) : Object.assign({}, DEFAULT_CONFIG);
  } catch (e) {
    return Object.assign({}, DEFAULT_CONFIG);
  }
}

const digits = (s) => String(s || '').replace(/\D/g, '').slice(0, 15);
const httpsUrl = (s) => (typeof s === 'string' && /^https:\/\/\S+$/i.test(s) && s.length <= 300 ? s : '');

module.exports = { redis, makeToken, checkToken, clientIp, readBody, getConfig, digits, httpsUrl, DEFAULT_CONFIG };
