// OpenID Connect sign-in (Google, Microsoft, or any standards-compliant provider) using the
// authorization code flow with PKCE. Validates signature, issuer, audience, expiry and nonce;
// state is single-use and stored hashed. Identity is issuer + stable subject, never email alone.
// Only basic scopes are requested: no inbox, Drive or search access at sign-in.
import crypto from 'node:crypto';
import { createRemoteJWKSet, jwtVerify, decodeJwt } from 'jose';
import { now, later } from '../db.js';
import { randomToken, keyedHash } from '../security.js';
import { AppError } from './accounts.js';

const b64url = (buf) => Buffer.from(buf).toString('base64url');

export function createOidc({ config, db, accounts, fetchImpl = fetch }) {
  const H = (v) => keyedHash(config.secret, v);
  const discoveryCache = new Map();
  const jwksCache = new Map();

  const providers = () => config.providers || {};
  const provider = (id) => {
    const p = providers()[id];
    if (!p) throw new AppError(404, 'provider_unavailable', 'This sign-in option is not configured on this server.');
    return p;
  };
  const redirectUri = (p) => `${config.publicUrl}/api/auth/oidc/${p.id}/callback`;

  async function discover(p) {
    if (p.discovery) return p.discovery;
    if (discoveryCache.has(p.id)) return discoveryCache.get(p.id);
    const res = await fetchImpl(`${p.issuer}/.well-known/openid-configuration`, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new AppError(502, 'provider_unreachable', `${p.label} sign-in is unreachable right now.`);
    const doc = await res.json();
    for (const k of ['authorization_endpoint', 'token_endpoint', 'jwks_uri']) {
      if (!String(doc[k] || '').startsWith('https://') && !p.allowInsecureForTests) {
        throw new AppError(502, 'provider_misconfigured', `${p.label} discovery returned an insecure ${k}.`);
      }
    }
    discoveryCache.set(p.id, doc);
    return doc;
  }

  async function start(providerId, { invitationToken, returnTo, deviceId } = {}) {
    const p = provider(providerId);
    const d = await discover(p);
    const state = randomToken();
    const nonce = randomToken();
    const verifier = randomToken(48);
    const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
    db.prepare(`INSERT INTO oidc_flows (state_hash, provider, nonce, code_verifier, return_to, invitation_token, device_id, expires_at, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(H(state), p.id, nonce, verifier, safeReturn(returnTo), invitationToken || null, deviceId || null, later(10 * 6e4), now());
    const url = new URL(d.authorization_endpoint);
    url.search = new URLSearchParams({
      response_type: 'code',
      client_id: p.clientId,
      redirect_uri: redirectUri(p),
      scope: p.scope || 'openid email profile',
      state,
      nonce,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      prompt: 'select_account',
    }).toString();
    return url.toString();
  }

  // Only same-site relative paths, so the callback cannot be used as an open redirect.
  function safeReturn(r) {
    return typeof r === 'string' && /^\/(?!\/)[A-Za-z0-9/_\-?=&.%]*$/.test(r) ? r : '/';
  }

  async function callback(providerId, { code, state, error }) {
    const p = provider(providerId);
    if (error) throw new AppError(400, 'provider_declined', `${p.label} sign-in was cancelled or declined.`);
    if (!code || !state) throw new AppError(400, 'bad_callback', 'The sign-in response was incomplete.');
    const flow = db.prepare('SELECT * FROM oidc_flows WHERE state_hash = ?').get(H(state));
    // Single use: delete first so a replayed state finds nothing.
    db.prepare('DELETE FROM oidc_flows WHERE state_hash = ?').run(H(state));
    if (!flow || flow.provider !== p.id || flow.expires_at < now()) {
      throw new AppError(400, 'bad_state', 'This sign-in attempt expired or was already used. Start again.');
    }
    const d = await discover(p);
    const tokenRes = await fetchImpl(d.token_endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body: new URLSearchParams({
        grant_type: 'authorization_code', code, redirect_uri: redirectUri(p),
        client_id: p.clientId, client_secret: p.clientSecret, code_verifier: flow.code_verifier,
      }),
      signal: AbortSignal.timeout(10000),
    });
    const tokens = await tokenRes.json().catch(() => ({}));
    if (!tokenRes.ok || !tokens.id_token) throw new AppError(502, 'token_exchange_failed', `${p.label} did not complete sign-in.`);

    let jwks = jwksCache.get(d.jwks_uri);
    if (!jwks) jwksCache.set(d.jwks_uri, (jwks = p.jwks || createRemoteJWKSet(new URL(d.jwks_uri))));
    // Multi-tenant Microsoft: the expected issuer embeds the token's tenant ID; the signature
    // check below authenticates that claim.
    const unverified = decodeJwt(tokens.id_token);
    const expectedIssuer = p.issuerTemplate
      ? p.issuerTemplate.replace('{tid}', String(unverified.tid || '').replace(/[^0-9a-f-]/gi, ''))
      : d.issuer || p.issuer;
    let claims;
    try {
      ({ payload: claims } = await jwtVerify(tokens.id_token, jwks, {
        issuer: expectedIssuer, audience: p.clientId, clockTolerance: 60, algorithms: ['RS256', 'ES256', 'PS256'],
      }));
    } catch {
      throw new AppError(401, 'bad_id_token', `${p.label} returned an identity token that failed validation.`);
    }
    if (!claims.nonce || claims.nonce !== flow.nonce) throw new AppError(401, 'bad_nonce', 'Identity token nonce mismatch.');
    if (!claims.sub) throw new AppError(401, 'bad_id_token', 'Identity token has no subject.');

    const issuer = claims.iss;
    const subject = String(claims.sub);
    const email = typeof claims.email === 'string' ? claims.email.toLowerCase() : null;
    const verifiedEmail = p.trustVerifiedEmail && claims.email_verified === true ? email : null;
    const members = accounts.membershipsForIdentity(issuer, subject);
    const session = accounts.createSession({
      userId: members.length === 1 ? members[0].id : null,
      verifiedEmail, provider: p.id, issuer, subject, deviceId: flow.device_id,
    });

    let next = flow.return_to || '/';
    if (flow.invitation_token && !members.length) {
      // Accept only when this provider proved the invited address. Otherwise the invite page
      // asks for an email code, then links this identity.
      const s = accounts.getSession(session.token);
      try {
        accounts.acceptInvitation(flow.invitation_token, s);
        next = '/';
      } catch (e) {
        next = `/invite/${encodeURIComponent(flow.invitation_token)}?needs=email`;
        if (!(e instanceof AppError)) throw e;
      }
    }
    return { token: session.token, next };
  }

  function list() {
    return Object.values(providers()).map((p) => ({ id: p.id, label: p.label }));
  }

  return { start, callback, list };
}
