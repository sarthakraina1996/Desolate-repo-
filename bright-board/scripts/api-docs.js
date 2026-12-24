// Writes docs/openapi.json, docs/roles.md and docs/data-map.md from server/api-map.js,
// shared/roles.js and the data map in server/services/privacy.js.
// Run with: npm run api-docs. A test fails when the files no longer match.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROUTES, ACCESS } from '../server/api-map.js';
import { DATA_MAP } from '../server/services/privacy.js';
import { ROLES, ROLE_LABELS, ROLE_PERMISSIONS, PERMISSIONS, ASSIGNABLE_BY } from '../shared/roles.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;

function type(t) {
  if (t.endsWith('[]')) return { type: 'array', items: type(t.slice(0, -2)) };
  if (t === '{}') return { type: 'object' };
  if (['string', 'integer', 'number', 'boolean'].includes(t)) return { type: t };
  return { type: 'string', enum: t.split('|') };
}
// "name:type! other:type" → [[name, schema, required]]
const fields = (text) => (text || '').split(' ').filter(Boolean).map((f) => { const i = f.indexOf(':'), t = f.slice(i + 1); return [f.slice(0, i), type(t.replace(/!$/, '')), t.endsWith('!')]; });
const object = (text) => { const f = fields(text), required = f.filter((x) => x[2]).map((x) => x[0]); return { type: 'object', properties: Object.fromEntries(f.map(([n, s]) => [n, s])), ...(required.length ? { required } : {}) }; };
const SECURITY = { session: [{ session: [] }], member: [{ session: [] }], admin: [{ session: [] }], key: [{ dataKey: [] }], operator: [{ operatorKey: [] }], computer: [], open: [], link: [] };
const REFUSALS = { session: ['401'], member: ['401', '403'], admin: ['401', '403'], key: ['401'], operator: ['401', '404'], computer: ['404'], open: [], link: ['404'] };

export function openapi() {
  const paths = {};
  for (const r of ROUTES) {
    const p = r.path.replace(/:(\w+)/g, '{$1}'), method = r.method.toLowerCase(), writes = !['GET', 'HEAD'].includes(r.method);
    const params = [
      ...[...r.path.matchAll(/:(\w+)/g)].map(([, name]) => ({ name, in: 'path', required: true, schema: { type: 'string' } })),
      ...fields(r.query).map(([name, schema, required]) => ({ name, in: 'query', required, schema })),
      ...fields(r.headers).map(([name, schema, required]) => ({ name, in: 'header', required, schema })),
      ...(writes && r.access !== 'operator' ? [{ $ref: '#/components/parameters/fromThisApp' }] : []),
    ];
    const returns = r.returns === 'redirect' ? { 302: { description: 'Goes on to another page' } }
      : { 200: { description: 'Done', content: r.returns ? { [r.returns]: { schema: { type: 'string', format: 'binary' } } } : { 'application/json': { schema: { type: 'object' } } } } };
    const words = [`Who: ${ACCESS[r.access]}${r.who ? `; ${r.who}` : ''}.`, r.needs && `Permission: ${r.needs}.`, r.fresh && 'Two-step verification must be from the last 10 minutes; otherwise it answers 403 reauth_required.'].filter(Boolean).join(' ');
    const binary = /^binary (\S+)$/.exec(r.body || '');
    paths[p] ||= {};
    paths[p][method] = {
      tags: [r.area], operationId: `${method}${p.replace(/^\/api/, '').replace(/[^A-Za-z0-9]+(\w)?/g, (_, c) => (c || '').toUpperCase())}`, summary: r.summary, description: words,
      ...(params.length ? { parameters: params } : {}),
      ...(r.body ? { requestBody: { required: !!binary || r.body.includes('!'), content: { [binary ? binary[1] : 'application/json']: { schema: binary ? { type: 'string', format: 'binary' } : r.body === '{}' ? { type: 'object' } : object(r.body) } } } } : {}),
      security: SECURITY[r.access],
      responses: { ...returns, ...Object.fromEntries(REFUSALS[r.access].map((c) => [c, { $ref: '#/components/responses/Refused' }])), default: { $ref: '#/components/responses/Refused' } },
      'x-access': r.access, ...(r.needs ? { 'x-permission': r.needs } : {}),
    };
  }
  return {
    openapi: '3.1.0',
    info: { title: 'Bright Board server', version, description: 'Made by scripts/api-docs.js from server/api-map.js. Bodies are described field by field; answers are JSON objects unless another type is given. The live connection (wss /live) opens with a ticket and is not part of this contract. The /api/data/v1 addresses are meant for other systems and will stay as they are; the others serve Bright Board’s own pages and can change with a version.' },
    tags: [...new Set(ROUTES.map((r) => r.area))].map((name) => ({ name })), paths,
    components: {
      securitySchemes: {
        session: { type: 'apiKey', in: 'cookie', name: 'bb_session', description: 'Set by signing in. HttpOnly.' },
        dataKey: { type: 'http', scheme: 'bearer', description: 'A read-only key from Admin, Connections.' },
        operatorKey: { type: 'http', scheme: 'bearer', description: 'BB_OPERATOR_KEY on the server.' },
      },
      parameters: { fromThisApp: { name: 'x-bright-board', in: 'header', required: true, schema: { type: 'string', enum: ['1'] }, description: 'Every change carries this, so another website cannot make one in someone’s name.' } },
      schemas: { Error: { type: 'object', required: ['error', 'message'], properties: { error: { type: 'string', description: 'A short code' }, message: { type: 'string', description: 'Words for the person' } } } },
      responses: { Refused: { description: 'Refused or failed', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } } },
    },
  };
}

const PERM = {
  'board.create': 'Create boards', 'board.edit': 'Write and edit', 'board.present': 'Present', 'board.export': 'Export pages as pictures', 'board.download': 'Download boards shared to view', 'session.run': 'Run live sessions', 'session.invite': 'Invite people to sessions',
  'media.camera': 'Camera', 'media.mic': 'Microphone', 'media.record': 'Record sessions', 'chat.use': 'Chat', 'ai.use': 'Astra', 'web.research': 'Web research', 'storage.cloud': 'Google Drive and OneDrive', 'storage.org': 'Save on the server',
  'members.manage': 'Manage members', 'policy.manage': 'Change the organisation’s rules', 'audit.view': 'See the audit log and all attendance',
};
export function roles() {
  const line = (c) => `| ${c.join(' | ')} |\n`;
  let o = `# Roles and access\n\nMade by \`npm run api-docs\` from \`shared/roles.js\` and \`server/api-map.js\`. The server decides; the pages only hide what a person cannot use. Tests call the server as people who should be refused.\n\n## What each role may do\n\nAn administrator can turn any of these off for one person. Nothing can be turned on beyond the role.\n\n`;
  o += line(['', ...ROLES.map((r) => ROLE_LABELS[r])]) + line(['---', ...ROLES.map(() => ':-:')]);
  for (const p of PERMISSIONS) o += line([PERM[p] || p, ...ROLES.map((r) => (ROLE_PERMISSIONS[r].has(p) ? 'yes' : '–'))]);
  o += `\nOther things decide too: who hosts a session, who a board is shared with, and the organisation’s own rules. A member of one organisation never sees another’s: it is answered as “not found”.\n\n- Roles an administrator can give: ${ASSIGNABLE_BY.admin.map((r) => ROLE_LABELS[r].toLowerCase()).join(', ')}.\n- The primary owner is an administrator who cannot be paused, removed or erased. Ownership moves only when another administrator accepts it.\n- Administrators cannot open other people’s boards. They can move a person’s boards to someone, which the audit log records.\n- The BrainADZ platform operator is not a member of any organisation. They see counts and sizes, install licences, and pause or resume an organisation, and all of it is in that organisation’s audit log.\n- “Export pages as pictures” and “Download boards shared to view” are kept to by Bright Board’s own pages. Someone who can open a board has it on their screen, so no setting can stop a photograph or a copy made outside the app. People can always save their own boards.\n- Guests in a live session have no account: a name only, always admitted by the host.\n\n## Who may use each address\n`;
  for (const area of new Set(ROUTES.map((r) => r.area))) {
    o += `\n### ${area}\n\n${line(['Address', 'What it does', 'Who'])}${line(['---', '---', '---'])}`;
    for (const r of ROUTES.filter((x) => x.area === area)) o += line([`\`${r.method} ${r.path}\``, r.summary, [ACCESS[r.access], r.who, r.needs && `needs “${PERM[r.needs]}”`, r.fresh && 'a two-step code from the last 10 minutes'].filter(Boolean).join('; ')]);
  }
  return o;
}

const LIMIT = { keepMessagesDays: 'chat', keepRecordingsDays: 'recordings', keepAttendanceDays: 'attendance', keepAuditDays: 'the audit log' };
export function dataMap() {
  let o = '# What the server keeps\n\nMade by `npm run api-docs` from `server/services/privacy.js`. A test fails when the database has a table that is not here. `docs/privacy.md` is the review.\n\n';
  o += '| What | How long | When the person is erased | Tables |\n| --- | --- | --- | --- |\n';
  for (const m of [...DATA_MAP].sort((a, b) => a.group.localeCompare(b.group))) o += `| **${m.group}.** ${m.holds} | ${m.keep.replace(/^\{(\w+)\}$/, (_, k) => `The organisation’s limit for ${LIMIT[k]}; until someone deletes it if there is none`)} | ${m.erase} | ${m.tables.map((t) => `\`${t}\``).join(', ')} |\n`;
  return o;
}

export const FILES = { 'docs/data-map.md': dataMap, 'docs/openapi.json': () => `${JSON.stringify(openapi(), null, 2)}\n`, 'docs/roles.md': roles };
if (process.argv[1] === fileURLToPath(import.meta.url)) for (const [f, make] of Object.entries(FILES)) { fs.writeFileSync(path.join(root, f), make()); console.log(`${f} written`); }
