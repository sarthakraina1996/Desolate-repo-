// The world outside the server, for kit/test.js: a mailbox that insists on an encrypted line and a
// password, and a watching service that counts calls. Everything is written to /out. Nothing is sent on.
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import tls from 'node:tls';

const secureContext = tls.createSecureContext({ key: fs.readFileSync('/certs/outside.key'), cert: fs.readFileSync('/certs/outside.crt') });
const note = (file, o) => fs.appendFileSync(`/out/${file}`, `${JSON.stringify(o)}\n`);
net.createServer((raw) => {
  let sock = raw, buf = '', data = null, to = [], safe = false, who = null;
  const say = (t) => sock.write(`${t}\r\n`);
  const line = (l) => {
    if (data != null) { if (l === '.') { note('mail.jsonl', { to, who, safe, text: data }); data = null; to = []; say('250 kept'); } else data += `${l}\n`; return; }
    const c = l.slice(0, 4).toUpperCase();
    if (c === 'EHLO' || c === 'HELO') sock.write(safe ? '250-mail.test\r\n250 AUTH PLAIN\r\n' : '250-mail.test\r\n250 STARTTLS\r\n');
    else if (c === 'STAR') { say('220 go'); raw.removeAllListeners('data'); safe = true; sock = new tls.TLSSocket(raw, { isServer: true, secureContext }); sock.on('data', take); sock.on('error', () => {}); }
    else if (c === 'AUTH') { who = Buffer.from(l.split(' ')[2] || '', 'base64').toString().split('\0').slice(1); note('auth.jsonl', { who, safe }); say('235 in'); }
    else if (c === 'RCPT') { to.push(/<(.*)>/.exec(l)[1]); say('250 ok'); }
    else if (c === 'DATA') { data = ''; say('354 go on'); }
    else if (c === 'QUIT') { say('221 bye'); sock.end(); } else say('250 ok');
  };
  const take = (d) => { buf += d; let i; while ((i = buf.indexOf('\r\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 2); line(l); } };
  raw.on('data', take); raw.on('error', () => {}); say('220 mail.test');
}).listen(587);
http.createServer((req, res) => { note('calls.jsonl', { at: Date.now(), url: req.url, agent: req.headers['user-agent'] }); res.end('ok'); }).listen(8080);
