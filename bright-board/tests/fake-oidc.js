// A minimal, local OpenID provider for tests: discovery, JWKS, authorize and token endpoints.
// It enforces PKCE (S256) and the registered redirect URI the way real providers do.
import express from 'express';
import crypto from 'node:crypto';
import { generateKeyPair, exportJWK, SignJWT } from 'jose';

export async function startFakeOidc({ clientId = 'test-client', clientSecret = 'test-secret' } = {}) {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
  const codes = new Map();
  // What the next sign-in should return; tests change this between runs.
  const next = { sub: 'user-1', email: 'person@example.test', email_verified: true, tamper: null };
  const app = express();
  app.use(express.urlencoded({ extended: false }));
  let base;

  app.get('/.well-known/openid-configuration', (req, res) => res.json({
    issuer: base, authorization_endpoint: `${base}/authorize`, token_endpoint: `${base}/token`, jwks_uri: `${base}/jwks`,
  }));
  app.get('/jwks', (req, res) => res.json({ keys: [jwk] }));
  app.get('/authorize', (req, res) => {
    const q = req.query;
    if (q.client_id !== clientId || q.response_type !== 'code' || q.code_challenge_method !== 'S256') return res.status(400).send('bad request');
    const code = crypto.randomBytes(16).toString('hex');
    codes.set(code, { challenge: q.code_challenge, nonce: q.nonce, redirect: q.redirect_uri, claims: { ...next } });
    const u = new URL(q.redirect_uri);
    u.searchParams.set('code', code);
    u.searchParams.set('state', q.state);
    res.redirect(302, u.toString());
  });
  app.post('/token', async (req, res) => {
    const b = req.body;
    const entry = codes.get(b.code);
    codes.delete(b.code);
    if (!entry || b.client_id !== clientId || b.client_secret !== clientSecret || b.redirect_uri !== entry.redirect) {
      return res.status(400).json({ error: 'invalid_grant' });
    }
    const challenge = crypto.createHash('sha256').update(b.code_verifier || '').digest('base64url');
    if (challenge !== entry.challenge) return res.status(400).json({ error: 'invalid_grant', error_description: 'PKCE' });
    const c = entry.claims;
    const jwt = new SignJWT({ email: c.email, email_verified: c.email_verified, nonce: c.tamper === 'nonce' ? 'wrong' : entry.nonce })
      .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
      .setIssuer(c.tamper === 'issuer' ? 'https://evil.example' : base)
      .setAudience(c.tamper === 'audience' ? 'someone-else' : clientId)
      .setSubject(c.sub)
      .setIssuedAt()
      .setExpirationTime(c.tamper === 'expired' ? Math.floor(Date.now() / 1000) - 3600 : '5m');
    res.json({ access_token: 'unused', token_type: 'Bearer', id_token: await jwt.sign(privateKey) });
  });

  const server = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  base = `http://127.0.0.1:${server.address().port}`;
  return {
    base, next, clientId, clientSecret,
    provider: (id = 'google', extra = {}) => ({
      id, label: id === 'google' ? 'Google' : 'Microsoft', issuer: base, clientId, clientSecret,
      scope: 'openid email profile', trustVerifiedEmail: id === 'google', allowInsecureForTests: true, ...extra,
    }),
    close: () => new Promise((r) => server.close(r)),
  };
}
