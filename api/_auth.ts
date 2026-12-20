import crypto from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { getClaimedAdminHash, setClaimedAdminHash } from './_store.js';

const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const GLOBAL_SECRET_KEY = '__dischai_session_secret_v1__';
const MIN_PASSWORD_LENGTH = 6;
const MAX_PASSWORD_LENGTH = 128;

function getSessionSecret(): Buffer {
  const envSecret = process.env.SESSION_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    return crypto.createHash('sha256').update(envSecret).digest();
  }
  const g = globalThis as unknown as Record<string, Buffer | undefined>;
  if (!g[GLOBAL_SECRET_KEY]) {
    g[GLOBAL_SECRET_KEY] = crypto.randomBytes(32);
  }
  return g[GLOBAL_SECRET_KEY]!;
}

export function getAdminUsername(): string {
  const envUser = process.env.ADMIN_USERNAME?.trim();
  return envUser && envUser.length > 0 ? envUser : 'admin';
}

function getEnvPassword(): string | null {
  const raw = process.env.ADMIN_PASSWORD;
  if (typeof raw === 'string' && raw.length > 0) {
    return raw;
  }
  return null;
}

export function isPasswordConfigured(): boolean {
  return Boolean(getEnvPassword() || getClaimedAdminHash());
}

function hashPasswordScrypt(password: string, saltHex: string): Buffer {
  return crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), 64);
}

function safeStringEqual(a: string, b: string): boolean {
  const aHash = crypto.createHash('sha256').update(a).digest();
  const bHash = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(aHash, bHash);
}

export function createSessionToken(username: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      sub: username,
      exp: Date.now() + SESSION_TTL_MS,
      nonce: crypto.randomBytes(8).toString('hex'),
    }),
    'utf8'
  ).toString('base64url');

  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');

  return `${payload}.${sig}`;
}

export function verifySessionToken(
  token: string
): { username: string } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, providedSig] = parts;
  if (!payload || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');

  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8')
    ) as { sub?: unknown; exp?: unknown };
    if (
      typeof parsed.sub !== 'string' ||
      typeof parsed.exp !== 'number' ||
      Date.now() > parsed.exp
    ) {
      return null;
    }
    return { username: parsed.sub };
  } catch {
    return null;
  }
}

export function extractBearerToken(req: IncomingMessage): string | null {
  const authHeader = req.headers['authorization'];
  const headerStr = Array.isArray(authHeader) ? authHeader[0] : authHeader;
  if (!headerStr || typeof headerStr !== 'string') return null;
  const match = headerStr.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() || null;
}

export function verifyBearerRequest(
  req: IncomingMessage
): { username: string } | null {
  const token = extractBearerToken(req);
  if (!token) return null;
  return verifySessionToken(token);
}

export function getAuthStatus(req: IncomingMessage): {
  username: string;
  configured: boolean;
  needsSetup: boolean;
  authenticated: boolean;
  authSource: 'env' | 'claimed' | 'none';
} {
  const hasEnv = Boolean(getEnvPassword());
  const hasClaimed = Boolean(getClaimedAdminHash());
  const session = verifyBearerRequest(req);
  return {
    username: getAdminUsername(),
    configured: hasEnv || hasClaimed,
    needsSetup: !hasEnv && !hasClaimed,
    authenticated: Boolean(session),
    authSource: hasEnv ? 'env' : hasClaimed ? 'claimed' : 'none',
  };
}

export function claimAdminPassword(rawPassword: unknown): {
  status: number;
  body: { token: string; username: string } | { error: string };
} {
  if (getEnvPassword()) {
    return {
      status: 409,
      body: {
        error:
          'Admin password is already configured via environment variables.',
      },
    };
  }

  if (getClaimedAdminHash()) {
    return {
      status: 409,
      body: {
        error: 'Admin password has already been claimed. Please sign in.',
      },
    };
  }

  if (typeof rawPassword !== 'string') {
    return {
      status: 400,
      body: { error: 'Please enter a valid password.' },
    };
  }

  if (rawPassword.length < MIN_PASSWORD_LENGTH) {
    return {
      status: 400,
      body: {
        error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`,
      },
    };
  }

  if (rawPassword.length > MAX_PASSWORD_LENGTH) {
    return {
      status: 400,
      body: { error: 'Password is too long.' },
    };
  }

  const username = getAdminUsername();
  const salt = crypto.randomBytes(16).toString('hex');
  const hashBuf = hashPasswordScrypt(rawPassword, salt);

  const saved = setClaimedAdminHash({
    username,
    salt,
    hash: hashBuf.toString('hex'),
    claimedAt: new Date().toISOString(),
  });

  if (!saved) {
    return {
      status: 409,
      body: {
        error: 'Admin password has already been claimed. Please sign in.',
      },
    };
  }

  return {
    status: 201,
    body: {
      token: createSessionToken(username),
      username,
    },
  };
}

export function verifyAdminLogin(
  rawUsername: unknown,
  rawPassword: unknown
): {
  status: number;
  body: { token: string; username: string } | { error: string };
} {
  if (typeof rawUsername !== 'string' || typeof rawPassword !== 'string') {
    return {
      status: 400,
      body: { error: 'Please enter both username and password.' },
    };
  }

  const expectedUsername = getAdminUsername();
  const usernameOk = safeStringEqual(
    rawUsername.trim().toLowerCase(),
    expectedUsername.toLowerCase()
  );

  // Environment password always overrides any claimed fallback hash
  const envPassword = getEnvPassword();
  if (envPassword) {
    const passwordOk = safeStringEqual(rawPassword, envPassword);
    if (!usernameOk || !passwordOk) {
      return {
        status: 401,
        body: { error: 'Invalid username or password.' },
      };
    }
    return {
      status: 200,
      body: {
        token: createSessionToken(expectedUsername),
        username: expectedUsername,
      },
    };
  }

  const claimed = getClaimedAdminHash();
  if (!claimed) {
    return {
      status: 409,
      body: {
        error: 'No admin password is set yet. Complete first-run setup first.',
      },
    };
  }

  const derivedBuf = hashPasswordScrypt(rawPassword, claimed.salt);
  const storedBuf = Buffer.from(claimed.hash, 'hex');
  const passwordOk =
    derivedBuf.length === storedBuf.length &&
    crypto.timingSafeEqual(derivedBuf, storedBuf);

  if (!usernameOk || !passwordOk) {
    return {
      status: 401,
      body: { error: 'Invalid username or password.' },
    };
  }

  return {
    status: 200,
    body: {
      token: createSessionToken(expectedUsername),
      username: expectedUsername,
    },
  };
}
