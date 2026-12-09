const crypto = require('crypto');
const { redis, makeToken, clientIp, readBody } = require('./_lib');

const h = (s) => crypto.createHash('sha256').update(String(s)).digest();

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  const pass = process.env.ADMIN_PASSWORD;
  if (!pass) return res.status(500).json({ error: 'ADMIN_PASSWORD não configurada na Vercel.' });
  try {
    const key = 'rl:login:' + clientIp(req);
    const n = await redis(['INCR', key]);
    if (n === 1) await redis(['EXPIRE', key, '60']);
    if (n > 8) return res.status(429).json({ error: 'Muitas tentativas. Aguarde 1 minuto.' });
  } catch (e) { /* sem banco: segue sem limite */ }
  const { password } = readBody(req);
  if (!crypto.timingSafeEqual(h(password || ''), h(pass))) return res.status(401).json({ error: 'Senha incorreta.' });
  return res.status(200).json({ token: makeToken() });
};
