// Shared gate helpers: the signed cookie and the allow-list of gated documents.
// No third-party dependency here; uses Node's built-in crypto only.
const crypto = require('node:crypto');

const COOKIE = 'um_gate';
const MAX_AGE = 60 * 60 * 24 * 30; // 30 days, in seconds

// Allow-list: slug -> where the file lives in Blob and which guide hosts it.
// Keeping this explicit prevents path traversal and arbitrary Blob reads.
const DOCS = {
  'rajasthan-private-university-guidelines-2007':   { guide: '/kc-establishing-private-university-rajasthan.html' },
  'rajasthan-private-universities-repeal-act-2007': { guide: '/kc-establishing-private-university-rajasthan.html' },
  'chhattisgarh-private-universities-act-2005':         { guide: '/kc-establishing-private-university-chhattisgarh.html' },
  'chhattisgarh-private-universities-amendment-bill-2026': { guide: '/kc-establishing-private-university-chhattisgarh.html' },
  'mp-private-university-act-2007':            { guide: '/kc-establishing-private-university-madhya-pradesh.html' },
  'mp-private-university-amendment-act-2026':  { guide: '/kc-establishing-private-university-madhya-pradesh.html' },
  'mp-private-university-rules-amendment-2026':{ guide: '/kc-establishing-private-university-madhya-pradesh.html' },
  'gujarat-private-universities-act-2009':           { guide: '/kc-establishing-private-university-gujarat.html' },
  'gujarat-private-universities-rules-2020':         { guide: '/kc-establishing-private-university-gujarat.html' },
  'gujarat-private-universities-amendment-rules-2026':{ guide: '/kc-establishing-private-university-gujarat.html' }
};

const b64url = (buf) => Buffer.from(buf).toString('base64url');

function sign(payload, secret) {
  const body = b64url(JSON.stringify(payload));
  const mac = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return body + '.' + mac;
}

function verify(token, secret) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return false;
  const [body, mac] = token.split('.');
  const expected = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    return payload.exp && Date.now() / 1000 < payload.exp;
  } catch (e) {
    return false;
  }
}

function issueCookie(secret) {
  const now = Math.floor(Date.now() / 1000);
  const token = sign({ iat: now, exp: now + MAX_AGE }, secret);
  return `${COOKIE}=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${MAX_AGE}`;
}

function readCookie(req) {
  const raw = req.headers.cookie || '';
  const hit = raw.split(';').map(s => s.trim()).find(s => s.startsWith(COOKIE + '='));
  return hit ? hit.slice(COOKIE.length + 1) : '';
}


// Verify a signed token and return its payload, or null.
function read(token, secret) {
  if (!verify(token, secret)) return null;
  try { return JSON.parse(Buffer.from(token.split('.')[0], 'base64url').toString('utf8')); }
  catch (e) { return null; }
}

module.exports = { DOCS, sign, verify, read, issueCookie, readCookie, COOKIE, MAX_AGE };
