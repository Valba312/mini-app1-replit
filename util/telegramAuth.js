const crypto = require('crypto');

function verifyTelegramWebAppData(initData, botToken) {
  try {
    if (!initData) return { ok: false, reason: 'no_init_data' };
    const params = new URLSearchParams(initData);
    const hash = params.get('hash');
    if (!hash) return { ok: false, reason: 'no_hash' };

    const kv = [];
    for (const [key, value] of params) {
      if (key === 'hash') continue;
      kv.push(`${key}=${value}`);
    }
    kv.sort();
    const data_check_string = kv.join('\n');

    const secret = crypto.createHash('sha256').update(botToken).digest();
    const hmac = crypto.createHmac('sha256', secret).update(data_check_string).digest('hex');

    if (hmac !== hash) {
      return { ok: false, reason: 'bad_hash' };
    }

    const data = {};
    for (const [key, value] of params) {
      if (key === 'user') {
        try { data.user = JSON.parse(decodeURIComponent(value)); } catch { data.user = null; }
      } else if (key === 'auth_date') {
        data.auth_date = parseInt(value, 10);
      } else if (key === 'query_id') {
        data.query_id = value;
      } else if (key !== 'hash') {
        data[key] = value;
      }
    }
    return { ok: true, ...data, hash, raw: Object.fromEntries(params) };
  } catch (e) {
    return { ok: false, reason: e.message };
  }
}

function telegramAuthMiddleware(req, res, next) {
  const devBypass = (process.env.DEV_BYPASS || '').toLowerCase() === 'true';
  const initData = req.header('x-telegram-init-data') || req.body?.initData;
  if (!initData && devBypass) {
    req.tgUser = { id: 777000, first_name: 'Dev', last_name: 'User', language_code: 'en' };
    return next();
  }
  const result = verifyTelegramWebAppData(initData, process.env.BOT_TOKEN || '');
  if (!result.ok) {
    return res.status(401).json({ ok: false, error: 'unauthorized', reason: result.reason });
  }
  req.tgUser = result.user;
  req.tgInitData = result;
  next();
}

module.exports = { verifyTelegramWebAppData, telegramAuthMiddleware };
