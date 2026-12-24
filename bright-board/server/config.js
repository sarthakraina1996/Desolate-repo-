// Reads and validates server configuration from environment variables.
// Secrets come only from the environment (or a local .env that git ignores); they are never
// sent to the client, logged or written into exported packages.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const bool = (v, d) => (v == null || v === '' ? d : ['1', 'true', 'yes', 'on'].includes(String(v).toLowerCase()));
const list = (v) => String(v || '').split(',').map((x) => x.trim()).filter(Boolean);
const int = (v, d) => (v == null || v === '' || Number.isNaN(Number(v)) ? d : Number(v));

export function loadConfig(env = process.env, overrides = {}) {
  const mode = env.BB_ENV || env.NODE_ENV || 'development';
  const production = mode === 'production';
  const port = int(env.BB_PORT || env.PORT, 4100);
  const publicUrl = (env.BB_PUBLIC_URL || `http://localhost:${port}`).replace(/\/$/, '');

  let secret = env.BB_SECRET;
  if (!secret) {
    if (production) throw new Error('BB_SECRET must be set in production (32+ random bytes).');
    // Development only: a per-process secret. Sessions and codes do not survive a restart.
    secret = crypto.randomBytes(32).toString('hex');
  }
  if (secret.length < 32) throw new Error('BB_SECRET must be at least 32 characters.');

  if (env.BB_OPERATOR_KEY && !/^\S{32,200}$/.test(env.BB_OPERATOR_KEY)) throw new Error('BB_OPERATOR_KEY must be at least 32 characters with no spaces.');

  const mailTransport = env.BB_MAIL_TRANSPORT || (production ? 'smtp' : 'capture');
  if (production && mailTransport === 'capture') {
    throw new Error('The capture mail transport is for development and tests only.');
  }

  if (!['capture', 'smtp', 'none'].includes(mailTransport)) throw new Error('BB_MAIL_TRANSPORT is smtp, none or (for development) capture.');

  // HTTPS from this server itself, for a network without a reverse proxy in front.
  const tls = env.BB_TLS_PFX ? { pfx: env.BB_TLS_PFX, passphrase: env.BB_TLS_PASSPHRASE }
    : env.BB_TLS_CERT && env.BB_TLS_KEY ? { cert: env.BB_TLS_CERT, key: env.BB_TLS_KEY, passphrase: env.BB_TLS_PASSPHRASE } : null;

  const providers = {};
  if (env.BB_GOOGLE_CLIENT_ID && env.BB_GOOGLE_CLIENT_SECRET) {
    providers.google = {
      id: 'google',
      label: 'Google',
      issuer: 'https://accounts.google.com',
      clientId: env.BB_GOOGLE_CLIENT_ID,
      clientSecret: env.BB_GOOGLE_CLIENT_SECRET,
      scope: 'openid email profile',
      // Google sets email_verified for addresses it has verified, including Workspace accounts.
      trustVerifiedEmail: true,
    };
  }
  if (env.BB_MICROSOFT_CLIENT_ID && env.BB_MICROSOFT_CLIENT_SECRET) {
    const tenant = env.BB_MICROSOFT_TENANT || 'common';
    providers.microsoft = {
      id: 'microsoft',
      label: 'Microsoft',
      issuer: `https://login.microsoftonline.com/${tenant}/v2.0`,
      // Multi-tenant endpoints issue tokens whose issuer names the user's own tenant.
      issuerTemplate: tenant === 'common' || tenant === 'organizations' || tenant === 'consumers'
        ? 'https://login.microsoftonline.com/{tid}/v2.0'
        : null,
      clientId: env.BB_MICROSOFT_CLIENT_ID,
      clientSecret: env.BB_MICROSOFT_CLIENT_SECRET,
      scope: 'openid email profile',
      // Microsoft's email claim is not proof of mailbox control, so invited addresses
      // still need an email code before an identity is linked.
      trustVerifiedEmail: false,
    };
  }

  const config = {
    version: JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version,
    mode,
    production,
    root,
    port,
    host: env.BB_HOST || undefined, // every address unless set
    tls,
    // Bright Board on a computer of its own, started by its launcher. The key lets the person at
    // that computer set up the first organisation, once.
    desktop: bool(env.BB_DESKTOP, false),
    setupKey: env.BB_SETUP_KEY || null,
    publicUrl,
    kit: bool(env.BB_KIT, false), // set up by the server setup kit, which backs up by itself
    secureCookies: bool(env.BB_SECURE_COOKIES, publicUrl.startsWith('https://')),
    dataDir: path.resolve(root, env.BB_DATA_DIR || 'data'),
    secret,
    mail: {
      transport: mailTransport,
      from: env.BB_MAIL_FROM || 'Bright Board <no-reply@localhost>',
      smtp: {
        host: env.BB_SMTP_HOST,
        port: int(env.BB_SMTP_PORT, 587),
        secure: bool(env.BB_SMTP_SECURE, false),
        user: env.BB_SMTP_USER,
        pass: env.BB_SMTP_PASS,
        plain: bool(env.BB_SMTP_PLAIN, false),
      },
    },
    // The key that checks licences (public: it cannot make one). Without it no licence is needed.
    licence: { publicKey: env.BB_LICENCE_PUBLIC_KEY || null },
    // Lets the BrainADZ platform operator in at /operator. Without it that door does not exist.
    operatorKey: env.BB_OPERATOR_KEY || null,
    privacy: { sweepMs: int(env.BB_CLEANUP_MINUTES, 60) * 60_000 },
    auth: {
      sessionHours: int(env.BB_SESSION_HOURS, 12),
      sharedDeviceIdleMinutes: int(env.BB_SHARED_IDLE_MINUTES, 30),
      offlineLeaseDays: int(env.BB_OFFLINE_LEASE_DAYS, 7),
      codeMinutes: int(env.BB_CODE_MINUTES, 10),
      codeAttempts: int(env.BB_CODE_ATTEMPTS, 5),
      resendSeconds: int(env.BB_RESEND_SECONDS, 60),
      inviteDays: int(env.BB_INVITE_DAYS, 7),
      passwordAttempts: int(env.BB_PASSWORD_ATTEMPTS, 5),
      // Multiplies the per-address request limits on sign-in endpoints (tests raise it).
      rateLimitScale: int(env.BB_RATE_LIMIT_SCALE, 1),
    },
    storage: {
      // Per-member quota when the admin sets none, and the largest single package accepted.
      defaultQuotaMb: int(env.BB_STORAGE_QUOTA_MB, 1024),
      maxPackageMb: int(env.BB_MAX_PACKAGE_MB, 200),
    },
    live: {
      // How often open sockets are checked; attendance ends at the last answered check.
      heartbeatMs: int(env.BB_LIVE_HEARTBEAT_MS, 15_000),
      // Camera, mic and screen run peer to peer (WebRTC). With no ICE servers, people connect only
      // when their devices can reach each other directly (the same network). A TURN relay you
      // run (for example coturn with use-auth-secret) lets them connect across networks; the
      // server hands out short-lived TURN credentials, never the shared secret.
      stunUrls: list(env.BB_STUN_URLS),
      turnUrls: list(env.BB_TURN_URLS),
      turnSecret: env.BB_TURN_SECRET || null,
      turnTtlSeconds: int(env.BB_TURN_TTL_SECONDS, 4 * 3600),
    },
    recordings: {
      // The largest single recording accepted, and the default per-organisation total.
      maxMb: int(env.BB_MAX_RECORDING_MB, 1024),
      orgQuotaMb: int(env.BB_RECORDING_QUOTA_MB, 10240),
    },
    streams: {
      // Streaming to YouTube and other places: the FFmpeg program to use, and how many streams at
      // once (each takes about one processor core). Addresses on this server's own network only if you say so.
      ffmpeg: env.BB_FFMPEG || 'ffmpeg',
      max: int(env.BB_STREAMS, 2),
      allowPrivate: bool(env.BB_STREAM_PRIVATE, false),
    },
    astra: {
      // A self-hosted model server that accepts chat-completion requests: the Astra service in
      // astra-service/ or llama.cpp's llama-server. Unset means no model: Astra still finds and
      // cites passages. A server on the public internet is refused unless BB_ASTRA_ALLOW_CLOUD
      // is set (and the organisation allows it), so board content stays on your network.
      url: env.BB_ASTRA_URL || null,
      model: env.BB_ASTRA_MODEL || null,
      key: env.BB_ASTRA_KEY || null,
      allowCloud: bool(env.BB_ASTRA_ALLOW_CLOUD, false),
      timeoutMs: int(env.BB_ASTRA_TIMEOUT_MS, 120_000),
      // How much source text one request may give the model, and the longest reply.
      contextChars: int(env.BB_ASTRA_CONTEXT_CHARS, 6000),
      maxTokens: int(env.BB_ASTRA_MAX_TOKENS, 700),
      // Web research through Grounding with Google Search (Gemini API). Off unless a key and a
      // model are set here AND an organisation admin turns on web research.
      web: {
        key: env.BB_GEMINI_API_KEY || null,
        model: env.BB_ASTRA_WEB_MODEL || null,
        endpoint: env.BB_GEMINI_ENDPOINT || 'https://generativelanguage.googleapis.com/v1beta',
        timeoutMs: int(env.BB_ASTRA_WEB_TIMEOUT_MS, 20_000),
        dailyPerOrg: int(env.BB_ASTRA_WEB_DAILY, 50),
        maxTokens: 700,
      },
    },
    // Saving to a person's own drive. Separate from sign-in, with its own consent. Redirect URI
    // to register: ${BB_PUBLIC_URL}/api/drives/google/callback and .../microsoft/callback
    drives: {
      ...(env.BB_DRIVE_GOOGLE_CLIENT_ID && env.BB_DRIVE_GOOGLE_CLIENT_SECRET ? { google: { clientId: env.BB_DRIVE_GOOGLE_CLIENT_ID, clientSecret: env.BB_DRIVE_GOOGLE_CLIENT_SECRET } } : {}),
      ...(env.BB_DRIVE_MICROSOFT_CLIENT_ID && env.BB_DRIVE_MICROSOFT_CLIENT_SECRET ? { microsoft: { clientId: env.BB_DRIVE_MICROSOFT_CLIENT_ID, clientSecret: env.BB_DRIVE_MICROSOFT_CLIENT_SECRET, tenant: (env.BB_DRIVE_MICROSOFT_TENANT || 'common').replace(/[^\w.-]/g, '') } } : {}),
    },
    // Connections to other systems may reach this server's own network only if you say so (a
    // Moodle on the same site, for example).
    connectors: { allowPrivate: bool(env.BB_CONNECTOR_PRIVATE, false) },
    speech: {
      // A Whisper-compatible speech server you run (whisper.cpp server, faster-whisper…), for
      // voice typing and captions on browsers that cannot do it on the device. Same rule as Astra:
      // a public cloud address is refused unless BB_SPEECH_ALLOW_CLOUD is set.
      url: env.BB_SPEECH_URL || null,
      model: env.BB_SPEECH_MODEL || null,
      key: env.BB_SPEECH_KEY || null,
      allowCloud: bool(env.BB_SPEECH_ALLOW_CLOUD, false),
      timeoutMs: int(env.BB_SPEECH_TIMEOUT_MS, 30_000),
    },
    providers,
    ...overrides,
  };
  return config;
}
