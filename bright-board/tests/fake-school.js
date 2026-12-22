// Stand-ins for a OneRoster service, a Moodle site and a webhook receiver. No real system is used.
export function fakeSchool() {
  const S = { log: [], hooks: [], hookStatus: 200, down: false,
    users: { t1: ['Tara', 'Nair', 'tara@school.test', 'STAFF-1'], s1: ['Asha', 'Rao', 'asha@school.test', 'S-101'], s2: ['Ben', 'Shah', null, 'S-102'], s3: ['Boss', 'Admin', 'owner@SCHOOL', 'S-103'], s4: ['Dup', 'Id', null, 'T-9'] },
    classes: { c1: ['Science 7A', 't1', ['s1', 's2', 's4']], c2: ['Science 7B', 't1', ['s1', 's3']] } };
  const json = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { 'content-type': 'application/json' } });
  const u = (id) => { const [givenName, familyName, email, identifier] = S.users[id]; return { sourcedId: id, status: 'active', enabledUser: 'true', givenName, familyName, email, identifier, username: identifier }; };
  S.fetch = async (input, o = {}) => {
    const url = new URL(String(input)), h = new Headers(o.headers), f = o.body instanceof URLSearchParams ? Object.fromEntries(o.body) : null;
    S.log.push({ url: url.toString(), method: o.method || 'GET', redirect: o.redirect });
    if (S.down) throw new TypeError('fetch failed');
    if (url.host === 'erp.example.com') { S.hooks.push({ headers: Object.fromEntries(h), body: o.body }); return new Response(null, { status: S.hookStatus }); }
    if (url.host === 'lms.example.com' && url.pathname === '/token') return h.get('authorization') === `Basic ${Buffer.from('cid:csecret').toString('base64')}` && f.scope.endsWith('/v1p1/scope/roster-core.readonly') ? json({ access_token: 'tok' }) : json({}, 401);
    if (url.host === 'lms.example.com') {
      if (h.get('authorization') !== 'Bearer tok') return json({}, 401);
      const p = url.pathname.replace('/ims/oneroster/v1p1', ''), off = Number(url.searchParams.get('offset')), page = (l) => l.slice(off, off + 100);
      if (p === '/classes') return json({ classes: page([...Object.entries(S.classes).map(([sourcedId, [title]]) => ({ sourcedId, title, classCode: title.slice(-2), status: 'active' })), ...Array.from({ length: 120 }, (_, i) => ({ sourcedId: `x${i}`, title: `Club ${i}`, status: i ? 'active' : 'tobedeleted' }))]) });
      const [, id, who] = /^\/classes\/(\w+)\/(teachers|students)$/.exec(p) || []; const c = S.classes[id];
      return c ? json({ users: page(who === 'teachers' ? [u(c[1])] : c[2].map(u)) }) : json({}, 404);
    }
    if (url.host === 'moodle.example.com') {
      if (f.wstoken !== 'mtoken') return json({ exception: 'moodle_exception', errorcode: 'invalidtoken', message: 'Invalid token' });
      if (f.wsfunction === 'core_course_get_courses') return json([{ id: 1, fullname: 'Site', shortname: 'site' }, { id: 5, fullname: 'Physics 10', shortname: 'PHY10' }]);
      return json([{ id: 31, fullname: 'Ira Das', email: 'ira@school.test', roles: [{ shortname: 'student' }] }, { id: 32, fullname: 'Mr Sen', email: 'sen@school.test', idnumber: 'STAFF-7', roles: [{ shortname: 'editingteacher' }] }]);
    }
    return json({}, 404);
  };
  return S;
}
