// Proxy seguro da arte atual do SHOUTcast 2.x (quando a fonte transmite artwork).
const { getConfig } = require('./_lib');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'public, s-maxage=20, stale-while-revalidate=40');
  try {
    const cfg = await getConfig();
    if (!cfg.stream) return res.status(404).end();
    const stream = new URL(cfg.stream);
    if (stream.protocol !== 'https:' || /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.|\[?::1)/i.test(stream.hostname)) {
      return res.status(400).end();
    }
    const sid = String(cfg.sid || '1').replace(/\D/g, '') || '1';
    const url = new URL('/playingart?sid=' + encodeURIComponent(sid), stream.origin);
    const upstream = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; BregaPlay/1.0)', Accept: 'image/*' },
      signal: AbortSignal.timeout(4500),
      redirect: 'error'
    });
    const type = String(upstream.headers.get('content-type') || '').toLowerCase();
    if (!upstream.ok || !type.startsWith('image/')) return res.status(404).end();
    const bytes = Buffer.from(await upstream.arrayBuffer());
    if (!bytes.length || bytes.length > 5 * 1024 * 1024) return res.status(404).end();
    res.setHeader('Content-Type', type.split(';')[0]);
    res.setHeader('Content-Length', String(bytes.length));
    return res.status(200).send(bytes);
  } catch (e) {
    return res.status(404).end();
  }
};
