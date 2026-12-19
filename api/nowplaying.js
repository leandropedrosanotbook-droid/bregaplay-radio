// Metadados reais do SHOUTcast 2.x (música/artista atuais).
// O navegador não consulta o servidor de áudio direto (CORS/mixed content): esta função faz isso no servidor.
// Como o endpoint exato varia por hospedagem, ele é descoberto automaticamente: tenta os endpoints
// conhecidos do SHOUTcast e, por último, lê o ICY metadata dentro do próprio stream.
const https = require('https');
const http = require('http');
const { redis, checkToken, getConfig } = require('./_lib');

const UA = 'Mozilla/5.0 (compatible; BregaPlay/1.0)';
const LOCAL = process.env.NP_ALLOW_LOCAL === '1'; // só para testes locais

function allowedUrl(u) {
  try {
    const x = new URL(u);
    if (LOCAL) return true;
    if (x.protocol !== 'https:') return false;
    return !/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.|\[?::1)/i.test(x.hostname);
  } catch (e) { return false; }
}

function decodeEntities(s) {
  return String(s)
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n))
    .replace(/&#x([0-9a-f]+);/gi, (m, n) => String.fromCharCode(parseInt(n, 16)));
}

const JUNK = /^(unknown|desconhecid[oa]|n\/?a|null|undefined|-+|\.+)$/i;
const STATION = /^(brega ?play)(\s+r[áa]dio(\s+web)?)?$/i;

// "Artista - Música" -> { artist, title } ; devolve null quando não há identificação útil
function splitTitle(raw) {
  let t = decodeEntities(raw || '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim();
  t = t.replace(/\.(mp3|aac|m4a|wav|ogg)$/i, '').trim();
  if (!t || JUNK.test(t) || STATION.test(t)) return null;
  const m = t.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  if (m) return { artist: m[1].trim().slice(0, 120), title: m[2].trim().slice(0, 160) };
  return { artist: '', title: t.slice(0, 160) };
}

async function getText(url, ms) {
  const r = await fetch(url, {
    headers: { 'User-Agent': UA, Accept: '*/*' },
    signal: AbortSignal.timeout(ms),
    redirect: 'follow',
  });
  const text = (await r.text()).slice(0, 20000);
  return { status: r.status, ok: r.ok, text };
}

// Extrai o título em diferentes formatos usados por versões/proxies SHOUTcast.
function extractSong(j) {
  if (!j || typeof j !== 'object') return '';
  const fields = ['songtitle', 'songTitle', 'song_title', 'currentSong', 'current_song', 'title', 'song', 'StreamTitle'];
  for (const k of fields) {
    if (typeof j[k] === 'string' && j[k].trim()) return j[k].trim();
  }
  if (j.song && typeof j.song === 'object') {
    const nested = extractSong(j.song);
    if (nested) return nested;
  }
  if (j.stream && typeof j.stream === 'object') {
    const nested = extractSong(j.stream);
    if (nested) return nested;
  }
  if (Array.isArray(j.streams)) {
    for (const item of j.streams) {
      const nested = extractSong(item);
      if (nested) return nested;
    }
  }
  return '';
}

// ---- estratégias (ordem de tentativa) ----
function strategies(origin, sid) {
  const o = origin.replace(/\/$/, '');
  return [
    { id: 'stats-json', url: `${o}/stats?sid=${sid}&json=1`, parse: (t) => {
        const j = JSON.parse(t);
        return extractSong(j);
    } },
    { id: 'statistics-json', url: `${o}/statistics?json=1`, parse: (t) => {
        const j = JSON.parse(t);
        const list = Array.isArray(j.streams) ? j.streams : [j];
        const s = list.find((x) => String(x.id || x.streamid || x.sid) === String(sid)) || list[0] || {};
        return extractSong(s) || extractSong(j);
    } },
    { id: 'currentsong', url: `${o}/currentsong?sid=${sid}`, parse: (t) => {
        if (/^\s*</.test(t) || t.length > 400) throw new Error('não é texto simples');
        return t;
    } },
    { id: 'stats-xml', url: `${o}/stats?sid=${sid}`, parse: (t) => {
        const m = /<SONGTITLE>([\s\S]*?)<\/SONGTITLE>/i.exec(t);
        if (!m) throw new Error('sem SONGTITLE');
        return m[1];
    } },
    { id: '7html', url: `${o}/7.html?sid=${sid}`, parse: (t) => {
        const body = t.replace(/<[^>]*>/g, '').trim();
        const p = body.split(',');
        if (p.length < 7) throw new Error('formato inesperado');
        return p.slice(6).join(',');
    } },
  ];
}

async function runHttpStrategy(st, ms) {
  const t0 = Date.now();
  try {
    const r = await getText(st.url, ms);
    if (!r.ok) return { id: st.id, url: st.url, status: r.status, ok: false, error: 'HTTP ' + r.status, ms: Date.now() - t0 };
    const raw = st.parse(r.text);
    return { id: st.id, url: st.url, status: r.status, ok: true, raw, ms: Date.now() - t0 };
  } catch (e) {
    return { id: st.id, url: st.url, ok: false, error: String(e && e.message || e).slice(0, 120), ms: Date.now() - t0 };
  }
}

// ICY metadata dentro do próprio stream (último recurso; aceita resposta "ICY 200 OK")
function icyTitle(streamUrl, ms) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    let done = false;
    const fin = (o) => { if (!done) { done = true; clearTimeout(tm); try { req.destroy(); } catch (e) {} resolve(Object.assign({ id: 'icy-stream', url: streamUrl, ms: Date.now() - t0 }, o)); } };
    const u = new URL(streamUrl);
    const lib = u.protocol === 'https:' ? https : http;
    let req;
    const tm = setTimeout(() => fin({ ok: false, error: 'timeout' }), ms);
    try {
      req = lib.request(u, { method: 'GET', headers: { 'Icy-MetaData': '1', 'User-Agent': UA }, insecureHTTPParser: true }, (res) => {
        const metaint = parseInt(res.headers['icy-metaint'], 10);
        if (!metaint) return fin({ ok: false, status: res.statusCode, error: 'sem icy-metaint' });
        let buf = Buffer.alloc(0);
        res.on('data', (c) => {
          buf = Buffer.concat([buf, c]);
          if (buf.length > metaint) {
            const len = buf[metaint] * 16;
            if (buf.length >= metaint + 1 + len) {
              const block = buf.slice(metaint + 1, metaint + 1 + len).toString('utf8');
              const m = /StreamTitle='([\s\S]*?)';/.exec(block);
              return fin({ ok: true, status: res.statusCode, raw: m ? m[1] : '' });
            }
          }
          if (buf.length > metaint + 1 + 4096 + 16) fin({ ok: false, error: 'bloco inválido' });
        });
        res.on('error', (e) => fin({ ok: false, error: String(e.message) }));
      });
      req.on('error', (e) => fin({ ok: false, error: String(e.message).slice(0, 120) }));
      req.end();
    } catch (e) { fin({ ok: false, error: String(e.message) }); }
  });
}

let mem = { key: '', at: 0, data: null };

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'public, s-maxage=6, stale-while-revalidate=10');
  const debug = req.query && req.query.debug;
  if (debug) {
    res.setHeader('Cache-Control', 'no-store');
    if (!checkToken(req)) return res.status(401).json({ error: 'auth' });
  }
  const cfg = await getConfig();
  if (!cfg.stream) return res.status(200).json({ ok: false, reason: 'no-stream' });
  if (!allowedUrl(cfg.stream)) return res.status(200).json({ ok: false, reason: 'bad-stream' });
  const sid = String(cfg.sid || '1').replace(/\D/g, '') || '1';
  const origin = new URL(cfg.stream).origin;
  const key = cfg.stream + '|' + sid;

  if (!debug && mem.key === key && Date.now() - mem.at < 4000 && mem.data) return res.status(200).json(mem.data);

  const list = strategies(origin, sid);
  const attempts = [];
  let winner = null;

  async function tryOne(id) {
    if (id === 'icy-stream') return icyTitle(cfg.stream, 6000);
    const st = list.find((s) => s.id === id);
    return st ? runHttpStrategy(st, 4500) : null;
  }

  let order = list.map((s) => s.id).concat(['icy-stream']);
  if (!debug) {
    try {
      const cached = await redis(['GET', 'np:method']);
      if (cached && order.includes(cached)) order = [cached].concat(order.filter((x) => x !== cached));
    } catch (e) { /* sem banco: segue */ }
  }
  for (const id of order) {
    const r = await tryOne(id);
    if (!r) continue;
    attempts.push(r);
    // Alguns endpoints respondem HTTP 200 mesmo sem o campo da música.
    // Só aceitamos como vencedor uma resposta que realmente contenha um título útil.
    if (r.ok && !winner && splitTitle(r.raw)) {
      winner = r;
      if (!debug) break;
    }
  }

  if (winner) {
    if (!debug) { try { await redis(['SET', 'np:method', winner.id, 'EX', '86400']); } catch (e) {} }
    const s = splitTitle(winner.raw);
    const data = s ? { ok: true, has: true, title: s.title, artist: s.artist, at: Date.now() } : { ok: true, has: false, at: Date.now() };
    if (debug) return res.status(200).json({ ok: true, method: winner.id, raw: winner.raw, parsed: s, attempts: attempts.map(({ id, url, status, ok, error, ms, raw }) => ({ id, url, status, ok, error, ms, raw })) });
    mem = { key, at: Date.now(), data };
    return res.status(200).json(data);
  }
  if (debug) return res.status(200).json({ ok: false, method: null, attempts: attempts.map(({ id, url, status, ok, error, ms }) => ({ id, url, status, ok, error, ms })) });
  try { await redis(['DEL', 'np:method']); } catch (e) {}
  return res.status(200).json({ ok: false, reason: 'unavailable' });
};
module.exports.splitTitle = splitTitle;
