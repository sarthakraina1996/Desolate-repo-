// Every address this server answers under /api, who may use it and what it takes. The contract
// (docs/openapi.json) and the role tables (docs/roles.md) are made from this; tests compare it with
// the routes the server really has, and call them as people who should be refused.
//
// access: open     anyone
//         link     anyone holding the secret in the address
//         session  signed in, even before joining an organisation
//         member   a member of an organisation
//         admin    an administrator who has passed two-step verification in this session
//         key      a read-only data key an administrator made
//         operator the BrainADZ platform operator's key
//         computer the computer the server runs on, with its launcher's key
// needs: the permission it takes (shared/roles.js). who: what else decides, in words.
// body: name:type, with ! where it is required. a|b is a choice, type[] a list, {} an object.

const host = 'the session’s host or a co-host', theHost = 'the session’s host', invited = 'people invited to the session';
const owner = 'the board’s owner', opener = 'the board’s owner and people it is shared with';
const R = [];
// Administration is divided by the same switches an administrator can lose.
const adminNeeds = (p) => (/^\/api\/admin\/audit/.test(p) ? 'audit.view' : /^\/api\/admin\/(members|requests|phones)/.test(p) ? 'members.manage' : /^\/api\/admin\/handover/.test(p) ? undefined : 'policy.manage');
const add = (area, rows) => { for (const [route, access, summary, extra = {}] of rows) { const [method, path] = route.split(' '); R.push({ area, method, path, access, summary, ...(access === 'admin' && adminNeeds(path) ? { needs: adminNeeds(path) } : {}), ...extra }); } };

add('Server', [
  ['GET /api/health', 'open', 'Is the server up, and which version'],
  ['GET /api/me', 'open', 'Who is signed in, what they may do, and how to sign in otherwise'],
  ['GET /api/desktop', 'computer', 'Is this the launcher’s own server'],
  ['POST /api/desktop/stop', 'computer', 'Stop the server'],
  ['POST /api/setup', 'computer', 'Set up the first organisation on a new server', { body: 'token:string! orgName:string! orgCode:string! kind:education|corporate|both name:string! memberId:string! password:string!' }],
  ['GET /api/dev/mailbox', 'computer', 'Mail caught instead of sent, on a development server only', { who: 'never in production' }],
]);
add('Sign-in', [
  ['POST /api/auth/email/start', 'open', 'Send a one-time code to an address. The answer is the same whether it is known or not', { body: 'email:string!' }],
  ['POST /api/auth/email/verify', 'open', 'Sign in with the code', { body: 'email:string! code:string!' }],
  ['POST /api/auth/select', 'session', 'Choose which organisation to open', { body: 'userId:string!', who: 'memberships of the proven address' }],
  ['POST /api/auth/org/activate', 'open', 'Start an organisation ID with its one-time secret', { body: 'orgCode:string! memberId:string! secret:string! password:string!' }],
  ['POST /api/auth/org/login', 'open', 'Sign in with an organisation ID', { body: 'orgCode:string! memberId:string! password:string!' }],
  ['GET /api/auth/oidc/:provider/start', 'open', 'Go to Google, Microsoft or another provider', { returns: 'redirect', query: 'invite:string return:string device:string' }],
  ['GET /api/auth/oidc/:provider/callback', 'open', 'Come back from the provider', { returns: 'redirect', query: 'code:string state:string' }],
  ['POST /api/auth/logout', 'open', 'Sign out on this device'],
  ['GET /api/invitations/:token', 'link', 'What an invitation is for'],
  ['POST /api/invitations/:token/accept', 'session', 'Accept an invitation', { who: 'the invited address' }],
  ['POST /api/access-requests', 'session', 'Ask an organisation to let you in', { body: 'orgCode:string! name:string! note:string' }],
  ['POST /api/mfa/setup', 'member', 'Get a new authenticator secret'],
  ['POST /api/mfa/enable', 'member', 'Turn two-step verification on; answers with recovery codes once', { body: 'code:string!' }],
  ['POST /api/mfa/verify', 'member', 'Pass two-step verification in this session', { body: 'code:string recoveryCode:string' }],
]);
add('You', [
  ['PUT /api/me/profile', 'member', 'Change your own preferences', { body: 'preferredName:string workspace:education|corporate language:string saveDestination:string' }],
  ['GET /api/me/displays/:key', 'member', 'The layout kept for one display'],
  ['PUT /api/me/displays/:key', 'member', 'Keep the layout for one display', { body: '{}' }],
  ['GET /api/me/privacy', 'member', 'What is kept about you and for how long'],
  ['GET /api/me/export', 'member', 'Your own copy: records and every board you own', { returns: 'application/zip' }],
  ['GET /api/me/calendar', 'member', 'Whether you have a private calendar address'],
  ['POST /api/me/calendar', 'member', 'Make a new calendar address; the old one stops'],
  ['DELETE /api/me/calendar', 'member', 'Turn the calendar address off'],
  ['GET /api/calendar/:token.ics', 'link', 'Your sessions as a calendar', { returns: 'text/calendar' }],
]);
const orgBoards = { needs: 'storage.org' };
add('Boards', [
  ['GET /api/boards', 'member', 'Boards you own or that are shared with you', orgBoards],
  ['POST /api/boards/compare', 'member', 'After the server went back to an older copy: which of a device’s boards to send again', { ...orgBoards, body: 'boards:{}[]!' }],
  ['GET /api/boards/:id', 'member', 'One board and its versions', { ...orgBoards, who: opener }],
  ['GET /api/boards/:id/versions/:version/package', 'member', 'A saved version. “head” is the newest', { ...orgBoards, who: opener, returns: 'application/vnd.brainadz.brightboard+zip' }],
  ['PUT /api/boards/:id/package', 'member', 'Save a new version. Refused with 409 if someone saved since', { needs: 'board.edit', who: 'the board’s owner and people who may edit it; a new board also needs “Create boards”', body: 'binary application/vnd.brainadz.brightboard+zip', headers: 'x-bb-base-version:integer! x-bb-op:string! x-bb-line:string x-bb-same:string' }],
  ['POST /api/boards/:id/restore', 'member', 'Make an old version the newest', { ...orgBoards, who: 'the board’s owner and people who may edit it', body: 'version:integer! baseVersion:integer! opId:string!' }],
  ['DELETE /api/boards/:id', 'member', 'Delete a board and every version', { ...orgBoards, who: owner }],
  ['GET /api/boards/:id/grants', 'member', 'Who a board is shared with', { ...orgBoards, who: owner }],
  ['POST /api/boards/:id/grants', 'member', 'Share a board, or stop sharing it', { ...orgBoards, who: owner, body: 'memberId:string! access:view|edit|none!' }],
]);
const drive = { needs: 'storage.cloud' };
add('Google Drive and OneDrive', [
  ['GET /api/drives', 'member', 'Whether you may use a drive, which there are and which are connected'],
  ['POST /api/drives/:drive/connect', 'member', 'Start connecting your own drive', { ...drive, body: 'returnTo:string' }],
  ['GET /api/drives/:drive/callback', 'open', 'Come back from Google or Microsoft', { returns: 'redirect', query: 'code:string state:string', who: 'the person who started it' }],
  ['POST /api/drives/:drive/disconnect', 'member', 'Forget your drive'],
  ['GET /api/drives/:drive/files', 'member', 'Boards in Bright Board’s own folder of your drive', drive],
  ['GET /api/drives/:drive/files/:id', 'member', 'Open a file from your drive', { ...drive, returns: 'application/octet-stream' }],
  ['GET /api/drives/:drive/boards/:board', 'member', 'The file a board is saved to'],
  ['POST /api/drives/:drive/boards/:board/link', 'member', 'Save a board to a file you opened', { ...drive, body: 'fileId:string!' }],
  ['POST /api/drives/:drive/uploads', 'member', 'Start saving a board to your drive', { ...drive, body: 'boardId:string! name:string! size:integer! mode:save|copy|replace' }],
  ['GET /api/drives/:drive/uploads/:id', 'member', 'How far a save has come', drive],
  ['PUT /api/drives/:drive/uploads/:id', 'member', 'Send the next piece', { ...drive, body: 'binary application/octet-stream', query: 'offset:integer!' }],
]);
add('Live sessions', [
  ['GET /api/live/policy', 'member', 'The organisation’s rules for sessions'],
  ['GET /api/live/sessions', 'member', 'Sessions you host or are invited to'],
  ['POST /api/live/sessions', 'member', 'Plan a session', { needs: 'session.run', body: 'title:string! kind:classroom|meeting! audience:groups|org groups:string[] people:string[] scheduledFor:string boardId:string settings:{} tell:{}' }],
  ['GET /api/live/people', 'member', 'The people and classes a session can be for, and who your last one was for. No addresses or numbers', { needs: 'session.run' }],
  ['GET /api/live/notices', 'member', 'What you have been told about sessions and have not put away'],
  ['POST /api/live/notices/:nid/seen', 'member', 'Put one of those away'],
  ['GET /api/live/sessions/:id', 'member', 'One session', { who: invited }],
  ['PATCH /api/live/sessions/:id', 'member', 'Change a session', { who: host, body: 'title:string audience:groups|org groups:string[] people:string[] scheduledFor:string boardId:string settings:{} tell:{}' }],
  ['GET /api/live/sessions/:id/told', 'member', 'How many people were told, and how many have seen it', { who: host }],
  ['POST /api/live/sessions/:id/remind', 'member', 'Tell the people it is for again', { needs: 'session.invite', who: host, body: 'email:boolean' }],
  ['POST /api/live/sessions/:id/cancel', 'member', 'Call off a session that has not started', { who: theHost, body: 'tell:{}' }],
  ['GET /api/live/sessions/:id/contacts', 'member', 'Mobile numbers of the people it is for, for a message the host sends', { needs: 'session.invite', who: host }],
  ['PUT /api/live/sessions/:id/contacts/:userId', 'member', 'Fill in a missing mobile number', { who: host, body: 'phone:string!' }],
  ['POST /api/live/sessions/:id/start', 'member', 'Go live', { who: host }],
  ['POST /api/live/sessions/:id/end', 'member', 'End it for everyone', { who: host }],
  ['POST /api/live/sessions/:id/cohosts', 'member', 'Add or remove a co-host', { who: theHost, body: 'userId:string! on:boolean!' }],
  ['POST /api/live/sessions/:id/links', 'member', 'Make a join link', { needs: 'session.invite', who: host, body: 'kind:member|guest label:string expiresInHours:integer' }],
  ['POST /api/live/sessions/:id/links/:linkId/revoke', 'member', 'Turn a join link off', { who: host }],
  ['POST /api/live/sessions/:id/ticket', 'member', 'A short-lived ticket for the live connection (wss /live)', { who: invited, body: 'mode:share' }],
  ['GET /api/live/links/:token', 'link', 'What a join link is for: no names, no settings'],
  ['POST /api/live/links/:token/ticket', 'member', 'Join by link', { who: 'members of the same organisation' }],
  ['POST /api/live/links/:token/guest', 'link', 'Join as a guest', { who: 'only where the organisation and the host allow guests', body: 'name:string! resume:string' }],
]);
add('Streaming', [
  ['GET /api/streams', 'member', 'Where you stream to, and whether this server can. Never a stream key', { needs: 'session.run' }],
  ['POST /api/streams/places', 'member', 'Add YouTube or another place that takes RTMP. The key is sealed', { needs: 'session.run', body: 'kind:youtube|other! name:string address:string key:string!' }],
  ['DELETE /api/streams/places/:pid', 'member', 'Remove a place and its key', { who: 'the person who added it' }],
  ['POST /api/streams/start', 'member', 'Get a ticket for sending the picture over a WebSocket (/api/streams/ws)', { needs: 'session.run', body: 'placeId:string!' }],
]);
add('Attendance', [
  ['GET /api/live/sessions/:id/attendance', 'member', 'Who came, when and for how long', { who: `${host}, and administrators` }],
  ['POST /api/live/sessions/:id/attendance/corrections', 'member', 'Correct someone’s attendance, with a reason', { who: `${host}, and administrators`, body: 'userId:string! status:present|late|partial|absent|excused! reason:string!' }],
  ['GET /api/live/sessions/:id/attendance/export', 'member', 'One session’s attendance as a file', { who: `${host}, and administrators`, returns: 'text/csv', query: 'format:csv|xlsx' }],
  ['GET /api/live/sessions/:id/checkin-code', 'member', 'The changing code for people in the room', { who: host }],
  ['POST /api/live/sessions/:id/checkin', 'member', 'Check in with the code on the screen', { who: invited, body: 'code:string!' }],
  ['GET /api/live/attendance', 'member', 'Attendance over a period', { who: 'sessions you host; administrators see all', query: 'from:string to:string group:string member:string' }],
  ['GET /api/live/attendance/export', 'member', 'The same as a file', { who: 'sessions you host; administrators see all', returns: 'text/csv', query: 'from:string to:string group:string member:string format:csv|xlsx' }],
]);
add('Recordings', [
  ['POST /api/live/sessions/:id/recordings', 'member', 'Keep a recording made on the host’s device', { needs: 'media.record', who: host, body: 'binary video/webm', headers: 'x-bb-client-key:string!' }],
  ['GET /api/live/sessions/:id/recordings', 'member', 'A session’s recordings', { who: host }],
  ['POST /api/live/recordings', 'member', 'Keep a recording of the board made without a class', { needs: 'session.run', body: 'binary video/webm', headers: 'x-bb-client-key:string!' }],
  ['GET /api/live/recordings', 'member', 'Everything you have recorded'],
  ['PUT /api/live/recordings/:rid/audience', 'member', 'Choose who a recording made without a class is for', { who: 'the person who made it', body: 'audience:groups|org|links groups:string[] people:string[]' }],
  ['GET /api/live/recordings/:rid/file', 'member', 'Watch or download one', { who: host, returns: 'video/webm', query: 'download:1' }],
  ['DELETE /api/live/recordings/:rid', 'member', 'Delete a recording and its links', { who: host }],
  ['POST /api/live/recordings/:rid/shares', 'member', 'Make a link that ends', { needs: 'session.invite', who: host, body: 'access:members|link expiresInHours:integer allowDownload:boolean' }],
  ['POST /api/live/shares/:sid/revoke', 'member', 'Turn a link off', { who: host }],
  ['GET /api/live/shares/:sid/preview', 'member', 'Who an email would go to, before sending', { who: host }],
  ['POST /api/live/shares/:sid/email', 'member', 'Send the link to the session’s people', { who: host, body: 'url:string! retry:boolean' }],
  ['GET /api/replay/:token', 'link', 'What a shared recording is', { who: 'people invited to the session, unless the link is for anyone' }],
  ['GET /api/replay/:token/file', 'link', 'Watch it', { who: 'people invited to the session, unless the link is for anyone', returns: 'video/webm', query: 'download:1' }],
]);
const astra = { needs: 'ai.use' };
add('Astra and voice', [
  ['GET /api/astra/status', 'member', 'Is a model connected'],
  ['POST /api/astra/ask', 'member', 'Ask about the passages sent with the question', { ...astra, body: '{}' }],
  ['POST /api/astra/web/prepare', 'member', 'Turn a question into a short public search, to be approved', { needs: 'web.research', body: 'prompt:string!' }],
  ['POST /api/astra/web/search', 'member', 'Search the web with the approved words', { needs: 'web.research', body: 'query:string! language:string' }],
  ['GET /api/astra/library', 'member', 'Boards in the library that you may open', astra],
  ['GET /api/astra/library/:id', 'member', 'Is this board in the library', { ...astra, who: opener }],
  ['PUT /api/astra/library/:id', 'member', 'Put a board in the library or take it out', { ...astra, who: owner, body: 'include:boolean!' }],
  ['GET /api/voice/status', 'member', 'How speech can be read here'],
  ['POST /api/voice/transcribe', 'member', 'Read speech on the organisation’s own speech server', { body: 'binary audio/wav', query: 'language:string' }],
]);
const planner = { needs: 'session.run', who: 'only the person who wrote it' };
add('Lesson plans', [
  ['GET /api/plans', 'member', 'Your lesson plans and agendas. light: those heavy with pictures come by id and version only', { ...planner, query: 'light:string' }],
  ['GET /api/plans/:id', 'member', 'One of your plans, with its pictures', planner],
  ['PUT /api/plans/:id', 'member', 'Keep a plan. Refused with the newer one if another device saved first', { ...planner, body: 'plan:{}! base:integer!' }],
  ['DELETE /api/plans/:id', 'member', 'Delete a plan', { who: planner.who }],
]);
const gives = { needs: 'session.run', who: 'only the teacher who gave the work' }, zip = 'application/vnd.brainadz.brightboard+zip', does = { who: 'people the work was given to; only their own part of it' };
add('Assignments', [
  ['GET /api/assignments', 'member', 'Work you have given out or drafted, with how much is in and marked', gives],
  ['GET /api/assignments/classes', 'member', 'Classes and the names of the people in them', { needs: 'session.run' }],
  ['POST /api/assignments', 'member', 'Draft a piece of work. Nobody sees it yet', { needs: 'session.run', body: 'title:string! instructions:string notes:string groups:string[] people:string[] dueAt:string outOf:number parts:{}[]' }],
  ['GET /api/assignments/:id', 'member', 'One piece of work and where each person is with it', gives],
  ['PATCH /api/assignments/:id', 'member', 'Change it, give it out (open) or close it', { ...gives, body: 'title:string instructions:string notes:string groups:string[] people:string[] dueAt:string outOf:number parts:{}[] status:open|closed' }],
  ['DELETE /api/assignments/:id', 'member', 'Delete it with everything handed in for it', { who: gives.who }],
  ['GET /api/assignments/:id/sheet', 'member', 'The board that goes with it', { ...gives, returns: zip }],
  ['PUT /api/assignments/:id/sheet', 'member', 'Set the board that goes with it, before it is given out', { ...gives, body: `binary ${zip}` }],
  ['DELETE /api/assignments/:id/sheet', 'member', 'Send it without a board', gives],
  ['GET /api/assignments/:id/work/:user', 'member', 'What one person handed in, and its mark', gives],
  ['GET /api/assignments/:id/work/:user/files/:number', 'member', 'Their board as they handed it in', { ...gives, returns: zip }],
  ['GET /api/assignments/:id/work/:user/marked', 'member', 'The copy you wrote on', { ...gives, returns: zip }],
  ['PUT /api/assignments/:id/work/:user/marked', 'member', 'Keep the copy you wrote on. Theirs is never changed', { ...gives, body: `binary ${zip}`, query: 'number:integer!' }],
  ['DELETE /api/assignments/:id/work/:user/marked', 'member', 'Throw away the copy you wrote on, before returning it', gives],
  ['PUT /api/assignments/:id/work/:user/mark', 'member', 'Keep a mark in draft. Only you see it', { ...gives, body: 'number:integer! score:number parts:{} feedback:string again:boolean' }],
  ['POST /api/assignments/:id/work/:user/return', 'member', 'Return the mark. Now the person sees it', { ...gives, body: 'number:integer! score:number parts:{} feedback:string again:boolean' }],
  ['GET /api/work', 'member', 'Work you have been given'],
  ['GET /api/work/:id', 'member', 'One piece of it', does],
  ['POST /api/work/:id/start', 'member', 'Get a board for it', does],
  ['GET /api/work/:id/sheet', 'member', 'The board that came with it', { ...does, returns: zip }],
  ['PUT /api/work/:id/board', 'member', 'Send your board, before handing it in', { ...does, body: `binary ${zip}` }],
  ['POST /api/work/:id/hand-in', 'member', 'Hand in the board you sent, a written answer or both', { ...does, body: 'opId:string! answer:string sent:string' }],
  ['GET /api/work/:id/files/:number', 'member', 'What you handed in', { ...does, returns: zip }],
  ['GET /api/work/:id/marked', 'member', 'Your work with the teacher’s writing on it, once it is returned', { ...does, returns: zip }],
]);
add('Review and prepare', [
  ['GET /api/prep/summary', 'member', 'Reviews and drafts waiting for you', { who: 'sessions you host' }],
  ['GET /api/prep/sessions/:id/review', 'member', 'The review of an ended session', { who: host }],
  ['PUT /api/prep/sessions/:id/review', 'member', 'Change the review', { who: host, body: 'data:{}!' }],
  ['POST /api/prep/sessions/:id/review/approve', 'member', 'Approve the review', { who: host }],
  ['POST /api/prep/sessions/:id/review/draft', 'member', 'Let Astra draft the review from passages', { ...astra, who: host, body: 'sources:{}[]! language:string' }],
  ['PUT /api/prep/sessions/:id/outline', 'member', 'Keep the course outline', { who: host, body: 'items:{}[]!' }],
  ['PATCH /api/prep/items/:id', 'member', 'Change an action or decision', { who: host, body: 'status:open|done|dropped text:string dueDate:string' }],
  ['POST /api/prep/sessions/:id/prepare', 'member', 'Start the next session’s draft', { who: host, body: 'targetId:string' }],
  ['GET /api/prep/drafts/:id', 'member', 'One draft', { who: host }],
  ['PATCH /api/prep/drafts/:id', 'member', 'Change its focus or length', { who: host, body: 'focus:string minutes:integer' }],
  ['POST /api/prep/drafts/:id/approve', 'member', 'Approve the draft', { who: host }],
  ['PUT /api/prep/drafts/:id/sections/:key', 'member', 'Write one section', { who: host, body: 'content:{}!' }],
  ['POST /api/prep/drafts/:id/sections/:key/generate', 'member', 'Let Astra draft one section', { ...astra, who: host, body: 'language:string' }],
  ['POST /api/prep/drafts/:id/sections/:key/:status', 'member', 'Approve, skip or reopen a section', { who: host }],
]);
add('People', [
  ['GET /api/admin/members', 'admin', 'Members', { query: 'q:string' }],
  ['PUT /api/admin/phones', 'admin', 'Save many mobile numbers at once', { body: 'rows:{}[]!' }],
  ['POST /api/admin/members', 'admin', 'Create a member ID', { body: 'displayName:string! memberId:string! email:string phone:string role:string! group:string workspace:both|education|corporate expiresAt:string boards:{}[]' }],
  ['GET /api/admin/members/:id/detail', 'admin', 'One member, their devices and storage'],
  ['PATCH /api/admin/members/:id', 'admin', 'Change a member', { body: 'role:string group:string phone:string workspace:string expiresAt:string storageLimitMb:integer features:{}' }],
  ['POST /api/admin/members/:id/resend', 'admin', 'Send the invitation again'],
  ['POST /api/admin/members/:id/reassign', 'admin', 'Move a member’s boards to someone else', { body: 'toMemberId:string! keepAccess:none|view|edit' }],
  ['POST /api/admin/members/:id/sessions/revoke', 'admin', 'Sign a member out', { body: 'sessionId:string' }],
  ['POST /api/admin/members/:id/reset-access', 'admin', 'Make a member prove who they are again'],
  ['POST /api/admin/members/:id/reset-mfa', 'admin', 'Clear another administrator’s two-step verification', { fresh: true }],
  ['POST /api/admin/members/:id/:action', 'admin', 'Pause (suspend), reactivate or remove (cancel) a member'],
  ['GET /api/admin/requests', 'admin', 'People asking to join'],
  ['POST /api/admin/requests/:id/:decision', 'admin', 'Approve or decline one', { body: 'role:string memberId:string workspace:string' }],
  ['GET /api/admin/members/:id/export', 'admin', 'A person’s records, for a person who asks. Board titles, not boards', { fresh: true, returns: 'application/zip' }],
  ['POST /api/admin/members/:id/erase', 'admin', 'Erase a person', { fresh: true, body: 'confirm:string!' }],
]);
add('Organisation', [
  ['GET /api/admin/settings', 'admin', 'The organisation’s rules'],
  ['PUT /api/admin/settings', 'admin', 'Change some of them', { body: '{}' }],
  ['GET /api/admin/privacy', 'admin', 'Limits, notice and people who have left'],
  ['GET /api/admin/handover', 'admin', 'Is ownership being handed over'],
  ['POST /api/admin/handover', 'admin', 'Offer ownership to another administrator', { fresh: true, who: 'the primary owner', body: 'memberId:string!' }],
  ['POST /api/admin/handover/accept', 'admin', 'Accept ownership', { fresh: true, who: 'the administrator it is offered to' }],
  ['POST /api/admin/handover/cancel', 'admin', 'Cancel or decline it', { who: 'the owner and the administrator it is offered to' }],
  ['GET /api/admin/licence', 'admin', 'The licence and what is in use'],
  ['PUT /api/admin/licence', 'admin', 'Install a licence', { body: 'licence:string!' }],
  ['GET /api/admin/diagnostics', 'admin', 'How the server is doing. Holds no names, boards or messages'],
  ['GET /api/admin/audit', 'admin', 'Who did what', { query: 'limit:integer' }],
  ['GET /api/admin/audit/export', 'admin', 'The same as a file', { returns: 'text/csv', query: 'from:string to:string' }],
]);
add('Connections', [
  ['GET /api/admin/connectors', 'admin', 'Connected systems and data keys'],
  ['POST /api/admin/connectors', 'admin', 'Connect a system. A signing secret is shown once', { body: 'kind:oneroster|moodle|webhook! name:string! url:string! tokenUrl:string clientId:string secret:string events:string[] attendance:boolean' }],
  ['DELETE /api/admin/connectors/:id', 'admin', 'Remove a connection'],
  ['POST /api/admin/connectors/:id/pause', 'admin', 'Pause or resume it', { body: 'on:boolean!' }],
  ['POST /api/admin/connectors/:id/test', 'admin', 'Send a test notice'],
  ['POST /api/admin/connectors/:id/classes', 'admin', 'Read the class lists'],
  ['POST /api/admin/connectors/:id/preview', 'admin', 'What a class list would change. Changes nothing', { body: 'classes:{}[]!' }],
  ['POST /api/admin/connectors/:id/apply', 'admin', 'Bring in the ticked people', { body: 'classes:{}[]! people:string[]!' }],
  ['POST /api/admin/data-keys', 'admin', 'Make a read-only key for reports. Shown once', { body: 'name:string days:integer' }],
  ['DELETE /api/admin/data-keys/:id', 'admin', 'Turn a key off'],
  ['GET /api/data/v1/attendance', 'key', 'Attendance for a business system', { query: 'from:string to:string' }],
  ['GET /api/data/v1/sessions', 'key', 'Sessions for a business system', { query: 'from:string to:string' }],
]);
add('Platform operator', [
  ['GET /api/operator/overview', 'operator', 'Organisations as counts, and the server’s health'],
  ['POST /api/operator/organisations', 'operator', 'Set up an organisation and invite its owner', { body: 'name:string! code:string! kind:education|corporate|both! ownerName:string! ownerEmail:string!' }],
  ['PUT /api/operator/organisations/:id/licence', 'operator', 'Install an organisation’s licence', { body: 'licence:string!' }],
  ['POST /api/operator/organisations/:id/pause', 'operator', 'Pause an organisation. Its people can still open and download', { body: 'reason:string' }],
  ['POST /api/operator/organisations/:id/resume', 'operator', 'Resume it'],
]);

export const ROUTES = R;
export const ACCESS = {
  open: 'Anyone', link: 'Anyone holding the secret in the address', session: 'Signed in, even before joining an organisation', member: 'A member of an organisation',
  admin: 'An administrator, with two-step verification passed in this session', key: 'A read-only data key made by an administrator', operator: 'The BrainADZ platform operator’s key', computer: 'The computer the server runs on',
};
