// Busca capa de música no catálogo público do iTunes (sem chave, gratuito) e confere artista + música.
const crypto = require('crypto');
const { redis, getConfig } = require('./_lib');

const ITUNES = process.env.ITUNES_BASE || 'https://itunes.apple.com/search';

function norm(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/\(.*?\)|\[.*?\]/g, ' ')
    .replace(/\b(feat|ft|participacao|part|official|oficial|ao vivo|live|remix|audio|clipe|video)\b\.?/g, ' ')
    .replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
}
const toks = (s) => new Set(norm(s).split(' ').filter(Boolean));
function jac(a, b) {
  const A = toks(a), B = toks(b);
  if (!A.size || !B.size) return 0;
  let n = 0; A.forEach((x) => { if (B.has(x)) n++; });
  return n / (A.size + B.size - n);
}
function artistScore(q, r) {
  const a = norm(q), b = norm(r);
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.includes(b) || b.includes(a)) return 0.9;
  return jac(a, b);
}
function trackScore(q, r) {
  const a = norm(q), b = norm(r);
  if (!a || !b) return 0;
  if (a === b) return 1;
  return jac(a, b);
}



async function search(term, country) {
  const url = `${ITUNES}?term=${encodeURIComponent(term)}&media=music&entity=song&limit=20&country=${country}`;
  const r = await fetch(url, { signal: AbortSignal.timeout(5000), headers: { 'User-Agent': 'BregaPlay/1.0' } });
  if (!r.ok) throw new Error('itunes ' + r.status);
  const j = await r.json();
  return Array.isArray(j.results) ? j.results : [];
}

function pick(results, artist, title) {
  let best = null;
  for (const it of results) {
    if (!it.artworkUrl100 || !it.trackName) continue;
    const ts = trackScore(title, it.trackName);
    const as = artistScore(artist, it.artistName);
    if (ts >= 0.75 && as >= 0.5) {
      const sc = ts + as;
      if (!best || sc > best.sc) best = { sc, it };
    }
  }
  if (!best) return null;
  const url = best.it.artworkUrl100.replace(/\/\d+x\d+(bb)?\./, '/600x600bb.');
  try { const u = new URL(url); if (u.protocol !== 'https:' || !/(^|\.)mzstatic\.com$/.test(u.hostname)) { if (!process.env.ITUNES_BASE) return null; } } catch (e) { return null; }
  return url;
}

module.exports = async (req, res) => {
  const artist = String((req.query && req.query.artist) || '').slice(0, 120).trim();
  const title = String((req.query && req.query.title) || '').slice(0, 160).trim();
  res.setHeader('Cache-Control', 'public, s-maxage=600, stale-while-revalidate=3600');
  if (!title || !artist) return res.status(200).json({ url: null, reason: 'sem-artista' });
  const cfg = await getConfig();
  if (cfg.covers === false) return res.status(200).json({ url: null, reason: 'desativado' });
  const key = 'cv:' + crypto.createHash('sha1').update(norm(artist) + '|' + norm(title)).digest('hex');
  try {
    const c = await redis(['GET', key]);
    if (c) return res.status(200).json(JSON.parse(c));
  } catch (e) { /* sem cache */ }
  let out = { url: null };
  try {
    let r = await search(artist + ' ' + title, 'BR');
    let url = pick(r, artist, title);
    if (!url) { r = await search(artist + ' ' + title, 'US'); url = pick(r, artist, title); }
    out = { url: url || null };
  } catch (e) {
    return res.status(200).json({ url: null, reason: 'erro' }); // não guarda erro em cache
  }
  try { await redis(['SET', key, JSON.stringify(out), 'EX', String(out.url ? 30 * 86400 : 12 * 3600)]); } catch (e) {}
  return res.status(200).json(out);
};
module.exports._test = { norm, pick, artistScore, trackScore };
