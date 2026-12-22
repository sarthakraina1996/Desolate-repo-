// Requests to addresses an administrator typed. Plain rules: HTTPS, no redirects, no sign-in
// details in the address, and never this server's own network unless the server's operator
// allowed that. The address is checked at the moment of connecting, so a name that changes where
// it points between the check and the call gains nothing.
import https from 'node:https';
import http from 'node:http';
import dns from 'node:dns';
import net from 'node:net';

const block = new net.BlockList();
for (const [a, b] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]]) block.addSubnet(a, b, 'ipv4');
for (const [a, b] of [['::', 128], ['::1', 128], ['64:ff9b::', 96], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8], ['2001:db8::', 32]]) block.addSubnet(a, b, 'ipv6');
export function isPrivateAddress(ip) {
  const v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)?.[1];
  if (v4) return block.check(v4, 'ipv4');
  if (/^::ffff:/i.test(ip)) return true;
  return block.check(ip, net.isIPv6(ip) ? 'ipv6' : 'ipv4');
}

// Returns the address as a URL, or throws a plain sentence about what is wrong with it.
export function checkUrl(value, { allowPrivate = false } = {}) {
  let u; try { u = new URL(String(value)); } catch { throw new Error('Enter the full address, starting with https://'); }
  const host = u.hostname.replace(/^\[|\]$/g, '');
  const local = net.isIP(host) ? isPrivateAddress(host) : /(^|\.)(localhost|local|internal|lan|home|arpa)$/i.test(host) || !host.includes('.');
  if (u.username || u.password) throw new Error('Leave names and passwords out of the address.');
  if (local && !allowPrivate) throw new Error('That address is inside a private network, which this server does not allow.');
  if (u.protocol !== 'https:' && !(local && allowPrivate && u.protocol === 'http:')) throw new Error('The address must start with https://');
  u.hash = '';
  return u;
}

export function createSafeFetch({ allowPrivate = false, maxBytes = 10_000_000, timeoutMs = 20_000 } = {}) {
  const lookup = (host, opts, cb) => dns.lookup(host, { ...opts, all: true }, (err, list) => {
    if (err) return cb(err);
    if (!allowPrivate && list.some((a) => isPrivateAddress(a.address))) return cb(Object.assign(new Error('private address'), { code: 'EPRIVATE' }));
    return opts.all ? cb(null, list) : cb(null, list[0].address, list[0].family);
  });
  return function safeFetch(value, { method = 'GET', headers = {}, body } = {}) {
    const u = checkUrl(value, { allowPrivate }), data = body === undefined ? null : Buffer.from(String(body));
    return new Promise((resolve, reject) => {
      const h = Object.fromEntries(new Headers(headers));
      if (body instanceof URLSearchParams) h['content-type'] ||= 'application/x-www-form-urlencoded';
      if (data) h['content-length'] = String(data.length);
      const req = (u.protocol === 'https:' ? https : http).request(u, { method, headers: h, lookup, signal: AbortSignal.timeout(timeoutMs) }, (res) => {
        const parts = []; let n = 0;
        res.on('data', (c) => { n += c.length; if (n > maxBytes) { req.destroy(new Error('too much data')); return; } parts.push(c); });
        res.on('error', reject);
        // A redirect is an answer like any other and is never followed.
        res.on('end', () => resolve(new Response([204, 205, 304].includes(res.statusCode) ? null : Buffer.concat(parts), { status: res.statusCode >= 200 && res.statusCode < 600 ? res.statusCode : 502, headers: { 'content-type': res.headers['content-type'] || '' } })));
      });
      req.on('error', reject);
      req.end(data || undefined);
    });
  };
}
