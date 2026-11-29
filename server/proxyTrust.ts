import crypto from 'crypto';
import net from 'net';
import type express from 'express';
import type { ProxyTrustMode } from './config.ts';

export interface ProxyTrustConfig {
  mode: ProxyTrustMode;
  trustedProxyCidrs: string[];
  maxTrustedProxyHops: number;
}

export interface ResolvedClientIdentity {
  clientIp: string;
  remoteIp: string;
  trustedProxyUsed: boolean;
  isHttps: boolean;
  malformedForwardingHeader: boolean;
}

interface ParsedCidr {
  family: 4 | 6;
  networkBigInt: bigint;
  prefixLen: number;
}

/**
 * Normalizes an IP literal (stripping IPv4-mapped IPv6 prefix ::ffff: and brackets/quotes)
 * and rejects malformed values, port-suffixed strings, or non-IP input.
 */
export function normalizeIpAddress(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let candidate = raw.trim();
  if (!candidate || candidate.length > 64) return null;

  // Strip optional surrounding quotes (RFC 7239 Forwarded header)
  if (candidate.startsWith('"') && candidate.endsWith('"')) {
    candidate = candidate.slice(1, -1).trim();
  }

  // Strip RFC 7239 IPv6 brackets without port, e.g. "[2001:db8::1]"
  if (candidate.startsWith('[') && candidate.endsWith(']')) {
    candidate = candidate.slice(1, -1).trim();
  }

  // Reject zone IDs or ports cleanly if they break net.isIP
  const lower = candidate.toLowerCase();
  if (lower.startsWith('::ffff:')) {
    const v4Part = lower.slice(7);
    if (net.isIP(v4Part) === 4) {
      return v4Part;
    }
  }

  const family = net.isIP(lower);
  if (family === 4 || family === 6) {
    return lower;
  }

  return null;
}

function ipv4ToBigInt(ip: string): bigint | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let out = 0n;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (!Number.isInteger(n) || n < 0 || n > 255) return null;
    out = (out << 8n) + BigInt(n);
  }
  return out;
}

function ipv6ToBigInt(ip: string): bigint | null {
  let addr = ip.toLowerCase();
  // Handle embedded IPv4 suffix if present (e.g. ::ffff:192.0.2.128 or 64:ff9b::192.0.2.1)
  const lastColon = addr.lastIndexOf(':');
  if (lastColon !== -1 && addr.slice(lastColon + 1).includes('.')) {
    const v4 = ipv4ToBigInt(addr.slice(lastColon + 1));
    if (v4 === null) return null;
    const hi = Number((v4 >> 16n) & 0xffffn).toString(16);
    const lo = Number(v4 & 0xffffn).toString(16);
    addr = `${addr.slice(0, lastColon)}:${hi}:${lo}`;
  }

  const doubleColonParts = addr.split('::');
  if (doubleColonParts.length > 2) return null;

  const left = doubleColonParts[0] ? doubleColonParts[0].split(':') : [];
  const right = doubleColonParts.length === 2 && doubleColonParts[1] ? doubleColonParts[1].split(':') : [];

  if (doubleColonParts.length === 1 && left.length !== 8) return null;
  const missing = 8 - (left.length + right.length);
  if (missing < 0) return null;

  const groups = [...left, ...Array<string>(missing).fill('0'), ...right];
  if (groups.length !== 8) return null;

  let out = 0n;
  for (const group of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(group)) return null;
    out = (out << 16n) + BigInt(parseInt(group, 16));
  }
  return out;
}

function ipToBigInt(ip: string): { family: 4 | 6; value: bigint } | null {
  const family = net.isIP(ip);
  if (family === 4) {
    const value = ipv4ToBigInt(ip);
    return value !== null ? { family: 4, value } : null;
  }
  if (family === 6) {
    const value = ipv6ToBigInt(ip);
    return value !== null ? { family: 6, value } : null;
  }
  return null;
}

export function parseTrustedProxyCidrs(entries: string[]): ParsedCidr[] {
  const parsed: ParsedCidr[] = [];
  for (const raw of entries) {
    const trimmed = raw.trim();
    if (!trimmed) continue;

    const slashIdx = trimmed.indexOf('/');
    const ipStr = slashIdx === -1 ? trimmed : trimmed.slice(0, slashIdx);
    const normalized = normalizeIpAddress(ipStr);
    if (!normalized) continue;

    const converted = ipToBigInt(normalized);
    if (!converted) continue;

    const maxBits = converted.family === 4 ? 32 : 128;
    let prefixLen = maxBits;
    if (slashIdx !== -1) {
      const prefixRaw = trimmed.slice(slashIdx + 1).trim();
      if (!/^\d{1,3}$/.test(prefixRaw)) continue;
      prefixLen = Number(prefixRaw);
      if (prefixLen < 0 || prefixLen > maxBits) continue;
    }

    const shift = BigInt(maxBits - prefixLen);
    const mask = prefixLen === 0 ? 0n : ((1n << BigInt(maxBits)) - 1n) ^ ((1n << shift) - 1n);
    parsed.push({
      family: converted.family,
      networkBigInt: converted.value & mask,
      prefixLen,
    });
  }
  return parsed;
}

export function isIpInTrustedList(ip: string, trustedCidrs: ParsedCidr[]): boolean {
  const converted = ipToBigInt(ip);
  if (!converted) return false;
  const maxBits = converted.family === 4 ? 32 : 128;
  for (const cidr of trustedCidrs) {
    if (cidr.family !== converted.family) continue;
    const shift = BigInt(maxBits - cidr.prefixLen);
    const mask = cidr.prefixLen === 0 ? 0n : ((1n << BigInt(maxBits)) - 1n) ^ ((1n << shift) - 1n);
    if ((converted.value & mask) === cidr.networkBigInt) {
      return true;
    }
  }
  return false;
}

function extractXForwardedForTokens(header: string | string[] | undefined): string[] {
  if (!header) return [];
  const rawList = Array.isArray(header) ? header : [header];
  const tokens: string[] = [];
  for (const value of rawList) {
    for (const part of value.split(',')) {
      const trimmed = part.trim();
      if (trimmed.length > 0) {
        tokens.push(trimmed);
      }
    }
  }
  return tokens;
}

function extractRfc7239ForwardedTokens(header: string | string[] | undefined): {
  forTokens: string[];
  protoTokens: string[];
} {
  if (!header) return { forTokens: [], protoTokens: [] };
  const rawList = Array.isArray(header) ? header : [header];
  const forTokens: string[] = [];
  const protoTokens: string[] = [];
  for (const value of rawList) {
    for (const element of value.split(',')) {
      for (const param of element.split(';')) {
        const eqIdx = param.indexOf('=');
        if (eqIdx === -1) continue;
        const k = param.slice(0, eqIdx).trim().toLowerCase();
        const v = param.slice(eqIdx + 1).trim();
        if (k === 'for' && v) {
          forTokens.push(v);
        } else if (k === 'proto' && v) {
          protoTokens.push(v.replace(/^"|"$/g, '').trim().toLowerCase());
        }
      }
    }
  }
  return { forTokens, protoTokens };
}

export function createClientIdentityResolver(config: ProxyTrustConfig) {
  const compiledCidrs = parseTrustedProxyCidrs(config.trustedProxyCidrs);

  return function resolveClientIdentity(req: express.Request): ResolvedClientIdentity {
    const socketAddr = req.socket?.remoteAddress;
    const remoteIp = normalizeIpAddress(socketAddr) ?? 'unknown';
    const socketEncrypted = Boolean(
      (req.socket as { encrypted?: boolean } | undefined)?.encrypted
    );

    // Direct mode OR untrusted peer: NEVER trust X-Forwarded-For, Forwarded, or X-Forwarded-Proto.
    if (
      config.mode !== 'trusted_proxies' ||
      compiledCidrs.length === 0 ||
      remoteIp === 'unknown' ||
      !isIpInTrustedList(remoteIp, compiledCidrs)
    ) {
      return {
        clientIp: remoteIp,
        remoteIp,
        trustedProxyUsed: false,
        isHttps: socketEncrypted,
        malformedForwardingHeader: false,
      };
    }

    // Peer IS a verified trusted proxy. Walk forwarding chain right-to-left.
    const xffTokens = extractXForwardedForTokens(req.headers['x-forwarded-for']);
    const rfc7239 = xffTokens.length === 0 ? extractRfc7239ForwardedTokens(req.headers.forwarded) : null;
    const chainTokens = xffTokens.length > 0 ? xffTokens : (rfc7239?.forTokens ?? []);

    // Determine HTTPS strictly from the rightmost trusted proxy header when peer is trusted.
    let isHttps = socketEncrypted;
    const xfpHeader = req.headers['x-forwarded-proto'];
    if (typeof xfpHeader === 'string' && xfpHeader.trim()) {
      const parts = xfpHeader.split(',').map((p) => p.trim().toLowerCase()).filter(Boolean);
      const rightmost = parts[parts.length - 1];
      if (rightmost === 'https') isHttps = true;
      else if (rightmost === 'http') isHttps = false;
    } else if (rfc7239 && rfc7239.protoTokens.length > 0) {
      const rightmost = rfc7239.protoTokens[rfc7239.protoTokens.length - 1];
      if (rightmost === 'https') isHttps = true;
      else if (rightmost === 'http') isHttps = false;
    }

    if (chainTokens.length === 0) {
      return {
        clientIp: remoteIp,
        remoteIp,
        trustedProxyUsed: true,
        isHttps,
        malformedForwardingHeader: false,
      };
    }

    let resolvedIp = remoteIp;
    let hopsConsumed = 0;
    let malformedForwardingHeader = false;

    for (let i = chainTokens.length - 1; i >= 0; i--) {
      if (hopsConsumed >= config.maxTrustedProxyHops) {
        break;
      }
      const normalizedHop = normalizeIpAddress(chainTokens[i]);
      if (!normalizedHop) {
        // Malformed entry at a trusted boundary: stop walking and never trust malformed/spoofed entries.
        malformedForwardingHeader = true;
        break;
      }
      resolvedIp = normalizedHop;
      hopsConsumed += 1;
      if (!isIpInTrustedList(normalizedHop, compiledCidrs)) {
        // Reached the first untrusted client IP appended by our trusted proxy chain.
        // Any entries further left are client-supplied and MUST be ignored.
        break;
      }
    }

    return {
      clientIp: resolvedIp,
      remoteIp,
      trustedProxyUsed: true,
      isHttps,
      malformedForwardingHeader,
    };
  };
}

/**
 * Privacy-conscious deterministic identifier hash for rate-limit keys so raw client IPs
 * are not persisted in Redis key names.
 */
export function hashClientIdentifier(rawValue: string, salt: string): string {
  return crypto.createHmac('sha256', salt).update(rawValue).digest('hex').slice(0, 32);
}
