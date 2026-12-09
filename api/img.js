const { redis } = require('./_lib');

module.exports = async (req, res) => {
  const id = String((req.query && req.query.id) || '');
  if (!/^[\w-]+$/.test(id)) return res.status(400).end();
  try {
    const v = await redis(['GET', 'img:' + id]);
    const m = v && /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(v);
    if (!m) return res.status(404).end();
    res.setHeader('Content-Type', m[1]);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    return res.status(200).send(Buffer.from(m[2], 'base64'));
  } catch (e) {
    return res.status(503).end();
  }
};
