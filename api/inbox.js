const { redis, checkToken, clientIp, readBody, digits, httpsUrl } = require('./_lib');

async function load() {
  const v = await redis(['GET', 'inbox']);
  try { return v ? JSON.parse(v) : []; } catch (e) { return []; }
}
const clip = (s, n) => String(s || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method === 'POST') {
      const b = readBody(req);
      const type = b.type === 'envio' ? 'envio' : b.type === 'pedido' ? 'pedido' : '';
      const rec = {
        id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        type,
        name: clip(b.name, 60),
        song: clip(b.song, 100),
        artist: clip(b.artist, 80),
        link: httpsUrl(b.link),
        msg: clip(b.msg, 250),
        phone: digits(b.phone),
        at: Date.now(),
        done: false,
      };
      if (!type || !rec.name || !rec.song) return res.status(400).json({ error: 'campos' });
      if (type === 'envio' && (!rec.artist || !rec.link)) return res.status(400).json({ error: 'campos' });
      const ok = await redis(['SET', 'rl:post:' + clientIp(req), '1', 'NX', 'EX', '20']);
      if (!ok) return res.status(429).json({ error: 'rate' });
      const list = await load();
      list.unshift(rec);
      await redis(['SET', 'inbox', JSON.stringify(list.slice(0, 500))]);
      return res.status(200).json({ ok: true });
    }
    if (!checkToken(req)) return res.status(401).json({ error: 'auth' });
    if (req.method === 'GET') return res.status(200).json({ items: await load() });
    if (req.method === 'PATCH') {
      const b = readBody(req);
      const list = await load();
      list.forEach((i) => { if (i.id === b.id) i.done = !!b.done; });
      await redis(['SET', 'inbox', JSON.stringify(list)]);
      return res.status(200).json({ ok: true });
    }
    if (req.method === 'DELETE') {
      const id = String((req.query && req.query.id) || '');
      const list = (await load()).filter((i) => i.id !== id);
      await redis(['SET', 'inbox', JSON.stringify(list)]);
      return res.status(200).json({ ok: true });
    }
    return res.status(405).json({ error: 'method' });
  } catch (e) {
    return res.status(503).json({ error: 'Banco de dados não configurado.' });
  }
};
