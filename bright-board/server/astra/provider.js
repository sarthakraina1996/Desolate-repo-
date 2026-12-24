// How Bright Board reaches Astra's model. The default is no model at all: Astra still finds and
// cites passages, and says plainly that answers need a model. With BB_ASTRA_URL it talks to a
// self-hosted server that accepts chat-completion requests (the Astra service in astra-service/,
// or llama.cpp's llama-server). Where that server runs is shown to people:
//   device  the model runs on this Bright Board server's own machine (loopback address)
//   lan     it runs on the organisation's private network
//   cloud   it runs somewhere on the public internet; refused unless BB_ASTRA_ALLOW_CLOUD is set
//           and the organisation allows it, because board content would leave the network
import dns from 'node:dns/promises';
import net from 'node:net';

function addressKind(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    if (a === 127) return 'device';
    if (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127)) return 'lan';
    return 'cloud';
  }
  const v = ip.toLowerCase();
  if (v === '::1') return 'device';
  if (v.startsWith('::ffff:')) return addressKind(v.slice(7));
  if (/^f[cd]/.test(v) || /^fe[89ab]/.test(v)) return 'lan';
  return 'cloud';
}

export async function locate(url) {
  const host = new URL(url).hostname.replace(/^\[|\]$/g, '');
  const ips = net.isIP(host) ? [host] : (await dns.lookup(host, { all: true })).map((a) => a.address);
  const kinds = new Set(ips.map(addressKind));
  // The widest reach wins: one public address makes the whole host "cloud".
  return kinds.has('cloud') ? 'cloud' : kinds.has('lan') ? 'lan' : 'device';
}

export const LOCALITY_LABEL = {
  device: 'On this Bright Board server',
  lan: 'On your organisation’s network',
  cloud: 'On a cloud server',
};

export function createProvider(cfg, { fetchImpl = fetch } = {}) {
  if (!cfg?.url) {
    return { kind: 'none', async status() { return { state: 'off', message: 'No Astra model is connected. Astra’s built-in AI opens tools, makes short summaries and quizzes from the page and gives the meaning of school words; translating and rewriting need a model.' }; }, async chat() { throw new Error('no_model'); } };
  }
  const base = cfg.url.replace(/\/+$/, '').replace(/\/v1$/, '');
  const headers = { 'content-type': 'application/json', ...(cfg.key ? { authorization: `Bearer ${cfg.key}` } : {}) };
  let cached = null;

  async function where() {
    const locality = await locate(base);
    return { locality, allowed: locality !== 'cloud' || cfg.allowCloud };
  }

  async function status({ fresh = false } = {}) {
    if (!fresh && cached && Date.now() - cached.at < 20_000) return cached.value;
    let value;
    try {
      const w = await where();
      if (!w.allowed) value = { state: 'blocked', locality: w.locality, message: 'The configured model is on a public cloud server, which this server does not allow.' };
      else {
        const r = await fetchImpl(`${base}/v1/models`, { headers, redirect: 'error', signal: AbortSignal.timeout(4000) });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const data = await r.json().catch(() => ({}));
        value = { state: 'ready', locality: w.locality, model: cfg.model || data?.data?.[0]?.id || 'model' };
      }
    } catch {
      value = { state: 'unavailable', message: 'Astra’s model server is not answering. Answers need it; finding passages still works.' };
    }
    cached = { at: Date.now(), value };
    return value;
  }

  async function chat({ messages, schema, maxTokens, temperature = 0.2 }) {
    const w = await where();
    if (!w.allowed) throw Object.assign(new Error('blocked'), { code: 'blocked' });
    const t0 = Date.now();
    const r = await fetchImpl(`${base}/v1/chat/completions`, {
      method: 'POST', headers, redirect: 'error', signal: AbortSignal.timeout(cfg.timeoutMs),
      body: JSON.stringify({
        model: cfg.model || undefined, messages, max_tokens: maxTokens, temperature,
        ...(schema ? { response_format: { type: 'json_schema', json_schema: { name: 'astra_reply', strict: true, schema } } } : {}),
      }),
    });
    if (!r.ok) {
      cached = null;
      throw Object.assign(new Error(`model_http_${r.status}`), { code: r.status === 503 ? 'busy' : 'unavailable' });
    }
    const data = await r.json();
    const choice = data?.choices?.[0];
    return { text: String(choice?.message?.content ?? ''), finish: choice?.finish_reason || null, model: data?.model || cfg.model || null, locality: w.locality, ms: Date.now() - t0 };
  }

  return { kind: 'http', status, chat };
}
