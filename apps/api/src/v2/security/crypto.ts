import {
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  scryptSync,
  timingSafeEqual,
} from 'node:crypto';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const CRYPT_B64 = './0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  const derived = scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return timingSafeEqual(derived, expected);
}

/**
 * Generates a high-entropy CSPRNG server password (default 20 chars) guaranteed to satisfy
 * uppercase, lowercase, digit, and shell-safe symbol rules without ambiguous quotes or whitespace.
 */
export function generateStrongServerPassword(length = 20): string {
  const targetLen = Math.max(16, Math.min(64, length));
  const lowers = 'abcdefghijkmnopqrstuvwxyz';
  const uppers = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const digits = '23456789';
  const symbols = '!@#%^&*-_=+';
  const all = lowers + uppers + digits + symbols;

  const chars: string[] = [
    lowers[randomInt(lowers.length)],
    uppers[randomInt(uppers.length)],
    digits[randomInt(digits.length)],
    symbols[randomInt(symbols.length)],
  ];
  while (chars.length < targetLen) {
    chars.push(all[randomInt(all.length)]);
  }
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join('');
}

function cryptBase64From24Bit(b2: number, b1: number, b0: number, n: number): string {
  let w = (b2 << 16) | (b1 << 8) | b0;
  let out = '';
  for (let i = 0; i < n; i++) {
    out += CRYPT_B64[w & 0x3f];
    w >>>= 6;
  }
  return out;
}

function repeatBytes(buf: Buffer, targetLen: number): Buffer {
  const out = Buffer.alloc(targetLen);
  let pos = 0;
  while (pos < targetLen) {
    const chunk = Math.min(buf.length, targetLen - pos);
    buf.copy(out, pos, 0, chunk);
    pos += chunk;
  }
  return out;
}

/**
 * Standard glibc / Linux SHA-512 crypt ($6$rounds=...$<salt>$<hash>) compatible with cloud-init
 * `users[].passwd` and `/etc/shadow`. Never exposes plaintext passwords in cloud-init or storage.
 */
export function hashLinuxSha512Crypt(password: string, rounds = 5000): string {
  const safeRounds = Math.max(1000, Math.min(999_999_999, Math.floor(rounds)));
  let salt = '';
  for (let i = 0; i < 16; i++) {
    salt += CRYPT_B64[randomInt(CRYPT_B64.length)];
  }
  const keyBuf = Buffer.from(password, 'utf8');
  const saltBuf = Buffer.from(salt, 'utf8');

  const digestB = createHash('sha512').update(keyBuf).update(saltBuf).update(keyBuf).digest();

  const ctxA = createHash('sha512').update(keyBuf).update(saltBuf);
  let rem = keyBuf.length;
  while (rem > 64) {
    ctxA.update(digestB);
    rem -= 64;
  }
  ctxA.update(digestB.subarray(0, rem));

  for (let cnt = keyBuf.length; cnt > 0; cnt >>>= 1) {
    if ((cnt & 1) !== 0) ctxA.update(digestB);
    else ctxA.update(keyBuf);
  }
  let digestC = ctxA.digest();

  const ctxDP = createHash('sha512');
  for (let i = 0; i < keyBuf.length; i++) ctxDP.update(keyBuf);
  const pBytes = repeatBytes(ctxDP.digest(), keyBuf.length);

  const ctxDS = createHash('sha512');
  for (let i = 0; i < 16 + digestC[0]; i++) ctxDS.update(saltBuf);
  const sBytes = repeatBytes(ctxDS.digest(), saltBuf.length);

  for (let i = 0; i < safeRounds; i++) {
    const ctxRound = createHash('sha512');
    if ((i & 1) !== 0) ctxRound.update(pBytes);
    else ctxRound.update(digestC);
    if (i % 3 !== 0) ctxRound.update(sBytes);
    if (i % 7 !== 0) ctxRound.update(pBytes);
    if ((i & 1) !== 0) ctxRound.update(digestC);
    else ctxRound.update(pBytes);
    digestC = ctxRound.digest();
  }

  const encoded =
    cryptBase64From24Bit(digestC[0], digestC[21], digestC[42], 4) +
    cryptBase64From24Bit(digestC[22], digestC[43], digestC[1], 4) +
    cryptBase64From24Bit(digestC[44], digestC[2], digestC[23], 4) +
    cryptBase64From24Bit(digestC[3], digestC[24], digestC[45], 4) +
    cryptBase64From24Bit(digestC[25], digestC[46], digestC[4], 4) +
    cryptBase64From24Bit(digestC[47], digestC[5], digestC[26], 4) +
    cryptBase64From24Bit(digestC[6], digestC[27], digestC[48], 4) +
    cryptBase64From24Bit(digestC[28], digestC[49], digestC[7], 4) +
    cryptBase64From24Bit(digestC[50], digestC[8], digestC[29], 4) +
    cryptBase64From24Bit(digestC[9], digestC[30], digestC[51], 4) +
    cryptBase64From24Bit(digestC[31], digestC[52], digestC[10], 4) +
    cryptBase64From24Bit(digestC[53], digestC[11], digestC[32], 4) +
    cryptBase64From24Bit(digestC[12], digestC[33], digestC[54], 4) +
    cryptBase64From24Bit(digestC[34], digestC[55], digestC[13], 4) +
    cryptBase64From24Bit(digestC[56], digestC[14], digestC[35], 4) +
    cryptBase64From24Bit(digestC[15], digestC[36], digestC[57], 4) +
    cryptBase64From24Bit(digestC[37], digestC[58], digestC[16], 4) +
    cryptBase64From24Bit(digestC[59], digestC[17], digestC[38], 4) +
    cryptBase64From24Bit(digestC[18], digestC[39], digestC[60], 4) +
    cryptBase64From24Bit(digestC[40], digestC[61], digestC[19], 4) +
    cryptBase64From24Bit(digestC[62], digestC[20], digestC[41], 4) +
    cryptBase64From24Bit(0, 0, digestC[63], 2);

  return `$6$rounds=${safeRounds}$${salt}$${encoded}`;
}

export function generateOpaqueToken(bytes = 32): string {
  return randomBytes(bytes).toString('hex');
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function computeSshKeyFingerprint(keyDataBase64: string): string {
  const raw = Buffer.from(keyDataBase64, 'base64');
  const digest = createHash('sha256').update(raw).digest('base64').replace(/=+$/, '');
  return `SHA256:${digest}`;
}

export function generateTotpSecret(): string {
  const bytes = randomBytes(20);
  let output = '';
  let bits = 0;
  let value = 0;
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function decodeBase32(secret: string): Buffer {
  const clean = secret.replace(/[^A-Z2-7]/gi, '').toUpperCase();
  const out: number[] = [];
  let bits = 0;
  let value = 0;
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function generateTotpCode(secretBase32: string, timestampMs = Date.now(), stepSec = 30): string {
  const counter = Math.floor(timestampMs / 1000 / stepSec);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  counterBuf.writeUInt32BE(counter >>> 0, 4);

  const key = decodeBase32(secretBase32);
  const hmac = createHmac('sha1', key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(binary % 1_000_000).padStart(6, '0');
}

export function verifyTotpCode(secretBase32: string, code: string, timestampMs = Date.now()): boolean {
  if (!/^\d{6}$/.test(code)) return false;
  const provided = Buffer.from(code, 'utf8');
  for (const drift of [-30_000, 0, 30_000]) {
    const expected = Buffer.from(generateTotpCode(secretBase32, timestampMs + drift), 'utf8');
    if (expected.length === provided.length && timingSafeEqual(expected, provided)) {
      return true;
    }
  }
  return false;
}

const SECRET_SCRUB_PATTERNS = [
  /(sk_(?:live|test)_[A-Za-z0-9]+)/g,
  /(pk_(?:live|test)_[A-Za-z0-9]+)/g,
  /(whsec_[A-Za-z0-9]+)/g,
  /(sk-proj-[A-Za-z0-9_-]+)/g,
  /(\$6\$(?:rounds=\d+\$)?[./A-Za-z0-9]{1,16}\$[./A-Za-z0-9]{86})/g,
  /(Bearer\s+[A-Za-z0-9._-]{12,})/gi,
  /(-----BEGIN[\s\S]*?PRIVATE KEY-----[\s\S]*?-----END[\s\S]*?PRIVATE KEY-----)/gi,
];

export function sanitizeText(input: string): string {
  let clean = input;
  for (const pattern of SECRET_SCRUB_PATTERNS) {
    clean = clean.replace(pattern, '[REDACTED]');
  }
  return clean;
}
