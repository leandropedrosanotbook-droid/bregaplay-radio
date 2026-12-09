const { redis, checkToken, readBody, getConfig, digits, httpsUrl } = require('./_lib');

const MAX_IMG = 700 * 1024; // bytes aprox. por imagem

function sanitize(input) {
  const out = {
    interval: Math.min(30, Math.max(2, parseInt(input.interval, 10) || 5)),
    whatsapp: digits(input.whatsapp),
    stream: httpsUrl(input.stream),
    sid: String(input.sid || '1').replace(/\D/g, '').slice(0, 3) || '1',
    metaInterval: Math.min(60, Math.max(5, parseInt(input.metaInterval, 10) || 12)),
    covers: input.covers !== false,
    items: [],
  };
  (Array.isArray(input.items) ? input.items : []).slice(0, 20).forEach((it) => {
    if (!it || typeof it !== 'object') return;
    const id = String(it.id || '').replace(/[^\w-]/g, '').slice(0, 40) || ('s' + Date.now().toString(36));
    let img = String(it.img || '');
    const isData = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(img);
    const isApi = /^\/api\/img\?id=[\w-]+$/.test(img);
    if (!isData && !isApi) return;
    if (isData && img.length > MAX_IMG * 1.4) return;
    out.items.push({
      id,
      title: String(it.title || '').slice(0, 80),
      img,
      link: httpsUrl(it.link),
      on: it.on !== false,
    });
  });
  return out;
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') {
    const cfg = await getConfig();
    if (req.query && req.query.all && checkToken(req)) return res.status(200).json(cfg);
    return res.status(200).json(Object.assign({}, cfg, { items: cfg.items.filter((i) => i.on !== false) }));
  }
  if (req.method === 'PUT') {
    if (!checkToken(req)) return res.status(401).json({ error: 'auth' });
    const next = sanitize(readBody(req));
    try {
      const prev = await getConfig();
      // grava imagens novas em chaves separadas
      for (const it of next.items) {
        if (it.img.startsWith('data:')) {
          const imgId = it.id + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
          await redis(['SET', 'img:' + imgId, it.img]);
          it.img = '/api/img?id=' + imgId;
        }
      }
      await redis(['SET', 'config', JSON.stringify(next)]);
      // remove imagens que não são mais usadas
      const keep = new Set(next.items.map((i) => (i.img.split('id=')[1] || '')));
      for (const it of prev.items) {
        const old = (it.img || '').split('id=')[1];
        if (old && !keep.has(old)) { try { await redis(['DEL', 'img:' + old]); } catch (e) {} }
      }
      return res.status(200).json(next);
    } catch (e) {
      return res.status(503).json({ error: 'Banco de dados não configurado.' });
    }
  }
  return res.status(405).json({ error: 'method' });
};
