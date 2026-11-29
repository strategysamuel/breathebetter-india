import crypto from 'crypto';

export interface AnonymousSessionPayload {
  /** Cryptographically random server-issued session ID */
  sid: string;
  /** Issued-at Unix timestamp in seconds */
  iat: number;
  /** Expiry Unix timestamp in seconds */
  exp: number;
  /** Truncated HMAC binding to resolved client IP hash */
  iph: string;
  /** Token schema version */
  v: 1;
}

export interface IssuedSession {
  token: string;
  sessionId: string;
  expiresAtIso: string;
  ttlSeconds: number;
}

export type SessionVerificationResult =
  | { valid: true; payload: AnonymousSessionPayload }
  | {
      valid: false;
      code:
        | 'SESSION_MISSING'
        | 'SESSION_INVALID'
        | 'SESSION_EXPIRED'
        | 'SESSION_IP_MISMATCH'
        | 'SESSION_SIGNING_UNCONFIGURED';
      message: string;
    };

function signPayloadEncoded(encodedPayload: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(encodedPayload).digest('base64url');
}

export function issueAnonymousSession(params: {
  secret: string;
  clientIpHash: string;
  ttlSeconds: number;
  nowMs?: number;
}): IssuedSession {
  const nowSec = Math.floor((params.nowMs ?? Date.now()) / 1000);
  const expSec = nowSec + params.ttlSeconds;
  const sessionId = crypto.randomBytes(16).toString('base64url');

  const payload: AnonymousSessionPayload = {
    sid: sessionId,
    iat: nowSec,
    exp: expSec,
    iph: params.clientIpHash.slice(0, 16),
    v: 1,
  };

  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = signPayloadEncoded(encoded, params.secret);

  return {
    token: `${encoded}.${signature}`,
    sessionId,
    expiresAtIso: new Date(expSec * 1000).toISOString(),
    ttlSeconds: params.ttlSeconds,
  };
}

export function verifyAnonymousSession(params: {
  sessionHeader?: string | undefined;
  authorizationHeader?: string | undefined;
  secret: string | null;
  clientIpHash: string;
  nowMs?: number;
}): SessionVerificationResult {
  if (!params.secret) {
    return {
      valid: false,
      code: 'SESSION_SIGNING_UNCONFIGURED',
      message: 'Server session signing secret is not configured.',
    };
  }

  let token = '';
  const rawSessionHeader = params.sessionHeader?.trim();
  if (rawSessionHeader) {
    token = rawSessionHeader.startsWith('Bearer ')
      ? rawSessionHeader.slice('Bearer '.length).trim()
      : rawSessionHeader;
  } else {
    const rawHeader = params.authorizationHeader?.trim();
    if (!rawHeader || !rawHeader.startsWith('Bearer ')) {
      return {
        valid: false,
        code: 'SESSION_MISSING',
        message: 'A server-issued anonymous session token is required.',
      };
    }
    token = rawHeader.slice('Bearer '.length).trim();
  }

  if (!token || token.length > 512) {
    return {
      valid: false,
      code: 'SESSION_INVALID',
      message: 'Invalid session token format.',
    };
  }

  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return {
      valid: false,
      code: 'SESSION_INVALID',
      message: 'Malformed session token.',
    };
  }

  const [encodedPayload, providedSig] = parts;
  const expectedSig = signPayloadEncoded(encodedPayload, params.secret);

  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return {
      valid: false,
      code: 'SESSION_INVALID',
      message: 'Invalid session token signature.',
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
  } catch {
    return {
      valid: false,
      code: 'SESSION_INVALID',
      message: 'Corrupted session token payload.',
    };
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return {
      valid: false,
      code: 'SESSION_INVALID',
      message: 'Invalid session payload structure.',
    };
  }

  const payload = parsed as Partial<AnonymousSessionPayload>;
  if (
    payload.v !== 1 ||
    typeof payload.sid !== 'string' ||
    payload.sid.length < 16 ||
    payload.sid.length > 64 ||
    typeof payload.iat !== 'number' ||
    typeof payload.exp !== 'number' ||
    typeof payload.iph !== 'string'
  ) {
    return {
      valid: false,
      code: 'SESSION_INVALID',
      message: 'Incomplete session payload.',
    };
  }

  const nowSec = Math.floor((params.nowMs ?? Date.now()) / 1000);
  if (payload.exp <= nowSec) {
    return {
      valid: false,
      code: 'SESSION_EXPIRED',
      message: 'Anonymous session token has expired. Request a new session.',
    };
  }

  // Reject tokens minted impossibly far in the future (>30s clock skew)
  if (payload.iat > nowSec + 30) {
    return {
      valid: false,
      code: 'SESSION_INVALID',
      message: 'Session token issue timestamp is invalid.',
    };
  }

  const expectedIph = params.clientIpHash.slice(0, 16);
  const providedIphBuf = Buffer.from(payload.iph, 'utf8');
  const expectedIphBuf = Buffer.from(expectedIph, 'utf8');
  if (
    providedIphBuf.length !== expectedIphBuf.length ||
    !crypto.timingSafeEqual(providedIphBuf, expectedIphBuf)
  ) {
    return {
      valid: false,
      code: 'SESSION_IP_MISMATCH',
      message: 'Session token is not valid for this client network identity.',
    };
  }

  return {
    valid: true,
    payload: payload as AnonymousSessionPayload,
  };
}
