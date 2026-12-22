// Role → permission matrix. The server is the authority; the client uses the same table only
// to hide controls a person cannot use. Object-level grants narrow these further.

export const ROLES = ['admin', 'teacher', 'host', 'cohost', 'editor', 'student', 'participant', 'viewer', 'guest'];

export const ROLE_LABELS = {
  admin: 'Admin',
  teacher: 'Teacher',
  host: 'Host',
  cohost: 'Co-host',
  editor: 'Editor',
  student: 'Student',
  participant: 'Participant',
  viewer: 'Viewer',
  guest: 'Guest',
};

export const PERMISSIONS = [
  'board.create', 'board.edit', 'board.present', 'board.export', 'board.download',
  'session.run', 'session.invite', 'media.camera', 'media.mic', 'media.record',
  'chat.use', 'ai.use', 'web.research', 'storage.cloud', 'storage.org',
  'members.manage', 'policy.manage', 'audit.view',
];

const all = new Set(PERMISSIONS);
const host = new Set([
  'board.create', 'board.edit', 'board.present', 'board.export', 'board.download',
  'session.run', 'session.invite', 'media.camera', 'media.mic', 'media.record',
  'chat.use', 'ai.use', 'web.research', 'storage.cloud', 'storage.org',
]);

export const ROLE_PERMISSIONS = {
  admin: all,
  teacher: host,
  host,
  // Co-hosts start with presenting and chat only; a host delegates the rest per session.
  cohost: new Set(['board.create', 'board.edit', 'board.present', 'board.export', 'chat.use', 'media.camera', 'media.mic', 'storage.org']),
  editor: new Set(['board.create', 'board.edit', 'board.export', 'board.download', 'chat.use', 'ai.use', 'storage.cloud', 'storage.org']),
  student: new Set(['board.create', 'board.edit', 'board.export', 'chat.use', 'storage.org']),
  participant: new Set(['board.create', 'board.edit', 'board.export', 'chat.use', 'storage.org']),
  viewer: new Set([]),
  guest: new Set([]),
};

// Only an admin may create or promote admins; a classroom host cannot.
export const ASSIGNABLE_BY = {
  admin: ROLES,
  teacher: ['student', 'viewer', 'guest'],
  host: ['participant', 'viewer', 'guest'],
};

export function permissionsFor(role, features = {}) {
  // A row straight from the database holds the switches as text. Reading that as “none are off”
  // would quietly give back what was taken away.
  if (typeof features === 'string') { try { features = JSON.parse(features || '{}'); } catch { return []; } }
  const base = new Set(ROLE_PERMISSIONS[role] || []);
  // Per-person feature switches can only remove permissions, never add admin powers.
  for (const [perm, on] of Object.entries(features || {})) {
    if (on === false) base.delete(perm);
  }
  return [...base].sort();
}

export const can = (user, perm) => !!user && permissionsFor(user.role, user.features).includes(perm);
