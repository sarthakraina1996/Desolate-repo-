# Roles and access

Made by `npm run api-docs` from `shared/roles.js` and `server/api-map.js`. The server decides; the pages only hide what a person cannot use. Tests call the server as people who should be refused.

## What each role may do

An administrator can turn any of these off for one person. Nothing can be turned on beyond the role.

|  | Admin | Teacher | Host | Co-host | Editor | Student | Participant | Viewer | Guest |
| --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| Create boards | yes | yes | yes | yes | yes | yes | yes | – | – |
| Write and edit | yes | yes | yes | yes | yes | yes | yes | – | – |
| Present | yes | yes | yes | yes | – | – | – | – | – |
| Export pages as pictures | yes | yes | yes | yes | yes | yes | yes | – | – |
| Download boards shared to view | yes | yes | yes | – | yes | – | – | – | – |
| Run live sessions | yes | yes | yes | – | – | – | – | – | – |
| Invite people to sessions | yes | yes | yes | – | – | – | – | – | – |
| Camera | yes | yes | yes | yes | – | – | – | – | – |
| Microphone | yes | yes | yes | yes | – | – | – | – | – |
| Record sessions | yes | yes | yes | – | – | – | – | – | – |
| Chat | yes | yes | yes | yes | yes | yes | yes | – | – |
| Astra | yes | yes | yes | – | yes | – | – | – | – |
| Web research | yes | yes | yes | – | – | – | – | – | – |
| Google Drive and OneDrive | yes | yes | yes | – | yes | – | – | – | – |
| Save on the server | yes | yes | yes | yes | yes | yes | yes | – | – |
| Manage members | yes | – | – | – | – | – | – | – | – |
| Change the organisation’s rules | yes | – | – | – | – | – | – | – | – |
| See the audit log and all attendance | yes | – | – | – | – | – | – | – | – |

Other things decide too: who hosts a session, who a board is shared with, and the organisation’s own rules. A member of one organisation never sees another’s: it is answered as “not found”.

- Roles an administrator can give: admin, teacher, host, co-host, editor, student, participant, viewer, guest.
- The primary owner is an administrator who cannot be paused, removed or erased. Ownership moves only when another administrator accepts it.
- Administrators cannot open other people’s boards. They can move a person’s boards to someone, which the audit log records.
- The BrainADZ platform operator is not a member of any organisation. They see counts and sizes, install licences, and pause or resume an organisation, and all of it is in that organisation’s audit log.
- “Export pages as pictures” and “Download boards shared to view” are kept to by Bright Board’s own pages. Someone who can open a board has it on their screen, so no setting can stop a photograph or a copy made outside the app. People can always save their own boards.
- Guests in a live session have no account: a name only, always admitted by the host.

## Who may use each address

### Server

| Address | What it does | Who |
| --- | --- | --- |
| `GET /api/health` | Is the server up, and which version | Anyone |
| `GET /api/me` | Who is signed in, what they may do, and how to sign in otherwise | Anyone |
| `GET /api/desktop` | Is this the launcher’s own server | The computer the server runs on |
| `POST /api/desktop/stop` | Stop the server | The computer the server runs on |
| `POST /api/setup` | Set up the first organisation on a new server | The computer the server runs on |
| `GET /api/dev/mailbox` | Mail caught instead of sent, on a development server only | The computer the server runs on; never in production |

### Sign-in

| Address | What it does | Who |
| --- | --- | --- |
| `POST /api/auth/email/start` | Send a one-time code to an address. The answer is the same whether it is known or not | Anyone |
| `POST /api/auth/email/verify` | Sign in with the code | Anyone |
| `POST /api/auth/select` | Choose which organisation to open | Signed in, even before joining an organisation; memberships of the proven address |
| `POST /api/auth/org/activate` | Start an organisation ID with its one-time secret | Anyone |
| `POST /api/auth/org/login` | Sign in with an organisation ID | Anyone |
| `GET /api/auth/oidc/:provider/start` | Go to Google, Microsoft or another provider | Anyone |
| `GET /api/auth/oidc/:provider/callback` | Come back from the provider | Anyone |
| `POST /api/auth/logout` | Sign out on this device | Anyone |
| `GET /api/invitations/:token` | What an invitation is for | Anyone holding the secret in the address |
| `POST /api/invitations/:token/accept` | Accept an invitation | Signed in, even before joining an organisation; the invited address |
| `POST /api/access-requests` | Ask an organisation to let you in | Signed in, even before joining an organisation |
| `POST /api/mfa/setup` | Get a new authenticator secret | A member of an organisation |
| `POST /api/mfa/enable` | Turn two-step verification on; answers with recovery codes once | A member of an organisation |
| `POST /api/mfa/verify` | Pass two-step verification in this session | A member of an organisation |

### You

| Address | What it does | Who |
| --- | --- | --- |
| `PUT /api/me/profile` | Change your own preferences | A member of an organisation |
| `GET /api/me/displays/:key` | The layout kept for one display | A member of an organisation |
| `PUT /api/me/displays/:key` | Keep the layout for one display | A member of an organisation |
| `GET /api/me/privacy` | What is kept about you and for how long | A member of an organisation |
| `GET /api/me/export` | Your own copy: records and every board you own | A member of an organisation |
| `GET /api/me/calendar` | Whether you have a private calendar address | A member of an organisation |
| `POST /api/me/calendar` | Make a new calendar address; the old one stops | A member of an organisation |
| `DELETE /api/me/calendar` | Turn the calendar address off | A member of an organisation |
| `GET /api/calendar/:token.ics` | Your sessions as a calendar | Anyone holding the secret in the address |

### Boards

| Address | What it does | Who |
| --- | --- | --- |
| `GET /api/boards` | Boards you own or that are shared with you | A member of an organisation; needs “Save on the server” |
| `POST /api/boards/compare` | After the server went back to an older copy: which of a device’s boards to send again | A member of an organisation; needs “Save on the server” |
| `GET /api/boards/:id` | One board and its versions | A member of an organisation; the board’s owner and people it is shared with; needs “Save on the server” |
| `GET /api/boards/:id/versions/:version/package` | A saved version. “head” is the newest | A member of an organisation; the board’s owner and people it is shared with; needs “Save on the server” |
| `PUT /api/boards/:id/package` | Save a new version. Refused with 409 if someone saved since | A member of an organisation; the board’s owner and people who may edit it; a new board also needs “Create boards”; needs “Write and edit” |
| `POST /api/boards/:id/restore` | Make an old version the newest | A member of an organisation; the board’s owner and people who may edit it; needs “Save on the server” |
| `DELETE /api/boards/:id` | Delete a board and every version | A member of an organisation; the board’s owner; needs “Save on the server” |
| `GET /api/boards/:id/grants` | Who a board is shared with | A member of an organisation; the board’s owner; needs “Save on the server” |
| `POST /api/boards/:id/grants` | Share a board, or stop sharing it | A member of an organisation; the board’s owner; needs “Save on the server” |

### Google Drive and OneDrive

| Address | What it does | Who |
| --- | --- | --- |
| `GET /api/drives` | Whether you may use a drive, which there are and which are connected | A member of an organisation |
| `POST /api/drives/:drive/connect` | Start connecting your own drive | A member of an organisation; needs “Google Drive and OneDrive” |
| `GET /api/drives/:drive/callback` | Come back from Google or Microsoft | Anyone; the person who started it |
| `POST /api/drives/:drive/disconnect` | Forget your drive | A member of an organisation |
| `GET /api/drives/:drive/files` | Boards in Bright Board’s own folder of your drive | A member of an organisation; needs “Google Drive and OneDrive” |
| `GET /api/drives/:drive/files/:id` | Open a file from your drive | A member of an organisation; needs “Google Drive and OneDrive” |
| `GET /api/drives/:drive/boards/:board` | The file a board is saved to | A member of an organisation |
| `POST /api/drives/:drive/boards/:board/link` | Save a board to a file you opened | A member of an organisation; needs “Google Drive and OneDrive” |
| `POST /api/drives/:drive/uploads` | Start saving a board to your drive | A member of an organisation; needs “Google Drive and OneDrive” |
| `GET /api/drives/:drive/uploads/:id` | How far a save has come | A member of an organisation; needs “Google Drive and OneDrive” |
| `PUT /api/drives/:drive/uploads/:id` | Send the next piece | A member of an organisation; needs “Google Drive and OneDrive” |

### Live sessions

| Address | What it does | Who |
| --- | --- | --- |
| `GET /api/live/policy` | The organisation’s rules for sessions | A member of an organisation |
| `GET /api/live/sessions` | Sessions you host or are invited to | A member of an organisation |
| `POST /api/live/sessions` | Plan a session | A member of an organisation; needs “Run live sessions” |
| `GET /api/live/people` | The people and classes a session can be for, and who your last one was for. No addresses or numbers | A member of an organisation; needs “Run live sessions” |
| `GET /api/live/notices` | What you have been told about sessions and have not put away | A member of an organisation |
| `POST /api/live/notices/:nid/seen` | Put one of those away | A member of an organisation |
| `GET /api/live/sessions/:id` | One session | A member of an organisation; people invited to the session |
| `PATCH /api/live/sessions/:id` | Change a session | A member of an organisation; the session’s host or a co-host |
| `GET /api/live/sessions/:id/told` | How many people were told, and how many have seen it | A member of an organisation; the session’s host or a co-host |
| `POST /api/live/sessions/:id/remind` | Tell the people it is for again | A member of an organisation; the session’s host or a co-host; needs “Invite people to sessions” |
| `POST /api/live/sessions/:id/cancel` | Call off a session that has not started | A member of an organisation; the session’s host |
| `GET /api/live/sessions/:id/contacts` | Mobile numbers of the people it is for, for a message the host sends | A member of an organisation; the session’s host or a co-host; needs “Invite people to sessions” |
| `PUT /api/live/sessions/:id/contacts/:userId` | Fill in a missing mobile number | A member of an organisation; the session’s host or a co-host |
| `POST /api/live/sessions/:id/start` | Go live | A member of an organisation; the session’s host or a co-host |
| `POST /api/live/sessions/:id/end` | End it for everyone | A member of an organisation; the session’s host or a co-host |
| `POST /api/live/sessions/:id/cohosts` | Add or remove a co-host | A member of an organisation; the session’s host |
| `POST /api/live/sessions/:id/links` | Make a join link | A member of an organisation; the session’s host or a co-host; needs “Invite people to sessions” |
| `POST /api/live/sessions/:id/links/:linkId/revoke` | Turn a join link off | A member of an organisation; the session’s host or a co-host |
| `POST /api/live/sessions/:id/ticket` | A short-lived ticket for the live connection (wss /live) | A member of an organisation; people invited to the session |
| `GET /api/live/links/:token` | What a join link is for: no names, no settings | Anyone holding the secret in the address |
| `POST /api/live/links/:token/ticket` | Join by link | A member of an organisation; members of the same organisation |
| `POST /api/live/links/:token/guest` | Join as a guest | Anyone holding the secret in the address; only where the organisation and the host allow guests |

### Streaming

| Address | What it does | Who |
| --- | --- | --- |
| `GET /api/streams` | Where you stream to, and whether this server can. Never a stream key | A member of an organisation; needs “Run live sessions” |
| `POST /api/streams/places` | Add YouTube or another place that takes RTMP. The key is sealed | A member of an organisation; needs “Run live sessions” |
| `DELETE /api/streams/places/:pid` | Remove a place and its key | A member of an organisation; the person who added it |
| `POST /api/streams/start` | Get a ticket for sending the picture over a WebSocket (/api/streams/ws) | A member of an organisation; needs “Run live sessions” |

### Attendance

| Address | What it does | Who |
| --- | --- | --- |
| `GET /api/live/sessions/:id/attendance` | Who came, when and for how long | A member of an organisation; the session’s host or a co-host, and administrators |
| `POST /api/live/sessions/:id/attendance/corrections` | Correct someone’s attendance, with a reason | A member of an organisation; the session’s host or a co-host, and administrators |
| `GET /api/live/sessions/:id/attendance/export` | One session’s attendance as a file | A member of an organisation; the session’s host or a co-host, and administrators |
| `GET /api/live/sessions/:id/checkin-code` | The changing code for people in the room | A member of an organisation; the session’s host or a co-host |
| `POST /api/live/sessions/:id/checkin` | Check in with the code on the screen | A member of an organisation; people invited to the session |
| `GET /api/live/attendance` | Attendance over a period | A member of an organisation; sessions you host; administrators see all |
| `GET /api/live/attendance/export` | The same as a file | A member of an organisation; sessions you host; administrators see all |

### Recordings

| Address | What it does | Who |
| --- | --- | --- |
| `POST /api/live/sessions/:id/recordings` | Keep a recording made on the host’s device | A member of an organisation; the session’s host or a co-host; needs “Record sessions” |
| `GET /api/live/sessions/:id/recordings` | A session’s recordings | A member of an organisation; the session’s host or a co-host |
| `POST /api/live/recordings` | Keep a recording of the board made without a class | A member of an organisation; needs “Run live sessions” |
| `GET /api/live/recordings` | Everything you have recorded | A member of an organisation |
| `PUT /api/live/recordings/:rid/audience` | Choose who a recording made without a class is for | A member of an organisation; the person who made it |
| `GET /api/live/recordings/:rid/file` | Watch or download one | A member of an organisation; the session’s host or a co-host |
| `DELETE /api/live/recordings/:rid` | Delete a recording and its links | A member of an organisation; the session’s host or a co-host |
| `POST /api/live/recordings/:rid/shares` | Make a link that ends | A member of an organisation; the session’s host or a co-host; needs “Invite people to sessions” |
| `POST /api/live/shares/:sid/revoke` | Turn a link off | A member of an organisation; the session’s host or a co-host |
| `GET /api/live/shares/:sid/preview` | Who an email would go to, before sending | A member of an organisation; the session’s host or a co-host |
| `POST /api/live/shares/:sid/email` | Send the link to the session’s people | A member of an organisation; the session’s host or a co-host |
| `GET /api/replay/:token` | What a shared recording is | Anyone holding the secret in the address; people invited to the session, unless the link is for anyone |
| `GET /api/replay/:token/file` | Watch it | Anyone holding the secret in the address; people invited to the session, unless the link is for anyone |

### Astra and voice

| Address | What it does | Who |
| --- | --- | --- |
| `GET /api/astra/status` | Is a model connected | A member of an organisation |
| `POST /api/astra/ask` | Ask about the passages sent with the question | A member of an organisation; needs “Astra” |
| `POST /api/astra/web/prepare` | Turn a question into a short public search, to be approved | A member of an organisation; needs “Web research” |
| `POST /api/astra/web/search` | Search the web with the approved words | A member of an organisation; needs “Web research” |
| `GET /api/astra/library` | Boards in the library that you may open | A member of an organisation; needs “Astra” |
| `GET /api/astra/library/:id` | Is this board in the library | A member of an organisation; the board’s owner and people it is shared with; needs “Astra” |
| `PUT /api/astra/library/:id` | Put a board in the library or take it out | A member of an organisation; the board’s owner; needs “Astra” |
| `GET /api/voice/status` | How speech can be read here | A member of an organisation |
| `POST /api/voice/transcribe` | Read speech on the organisation’s own speech server | A member of an organisation |

### Lesson plans

| Address | What it does | Who |
| --- | --- | --- |
| `GET /api/plans` | Your lesson plans and agendas. light: those heavy with pictures come by id and version only | A member of an organisation; only the person who wrote it; needs “Run live sessions” |
| `GET /api/plans/:id` | One of your plans, with its pictures | A member of an organisation; only the person who wrote it; needs “Run live sessions” |
| `PUT /api/plans/:id` | Keep a plan. Refused with the newer one if another device saved first | A member of an organisation; only the person who wrote it; needs “Run live sessions” |
| `DELETE /api/plans/:id` | Delete a plan | A member of an organisation; only the person who wrote it |

### Assignments

| Address | What it does | Who |
| --- | --- | --- |
| `GET /api/assignments` | Work you have given out or drafted, with how much is in and marked | A member of an organisation; only the teacher who gave the work; needs “Run live sessions” |
| `GET /api/assignments/classes` | Classes and the names of the people in them | A member of an organisation; needs “Run live sessions” |
| `POST /api/assignments` | Draft a piece of work. Nobody sees it yet | A member of an organisation; needs “Run live sessions” |
| `GET /api/assignments/:id` | One piece of work and where each person is with it | A member of an organisation; only the teacher who gave the work; needs “Run live sessions” |
| `PATCH /api/assignments/:id` | Change it, give it out (open) or close it | A member of an organisation; only the teacher who gave the work; needs “Run live sessions” |
| `DELETE /api/assignments/:id` | Delete it with everything handed in for it | A member of an organisation; only the teacher who gave the work |
| `GET /api/assignments/:id/sheet` | The board that goes with it | A member of an organisation; only the teacher who gave the work; needs “Run live sessions” |
| `PUT /api/assignments/:id/sheet` | Set the board that goes with it, before it is given out | A member of an organisation; only the teacher who gave the work; needs “Run live sessions” |
| `DELETE /api/assignments/:id/sheet` | Send it without a board | A member of an organisation; only the teacher who gave the work; needs “Run live sessions” |
| `GET /api/assignments/:id/work/:user` | What one person handed in, and its mark | A member of an organisation; only the teacher who gave the work; needs “Run live sessions” |
| `GET /api/assignments/:id/work/:user/files/:number` | Their board as they handed it in | A member of an organisation; only the teacher who gave the work; needs “Run live sessions” |
| `GET /api/assignments/:id/work/:user/marked` | The copy you wrote on | A member of an organisation; only the teacher who gave the work; needs “Run live sessions” |
| `PUT /api/assignments/:id/work/:user/marked` | Keep the copy you wrote on. Theirs is never changed | A member of an organisation; only the teacher who gave the work; needs “Run live sessions” |
| `DELETE /api/assignments/:id/work/:user/marked` | Throw away the copy you wrote on, before returning it | A member of an organisation; only the teacher who gave the work; needs “Run live sessions” |
| `PUT /api/assignments/:id/work/:user/mark` | Keep a mark in draft. Only you see it | A member of an organisation; only the teacher who gave the work; needs “Run live sessions” |
| `POST /api/assignments/:id/work/:user/return` | Return the mark. Now the person sees it | A member of an organisation; only the teacher who gave the work; needs “Run live sessions” |
| `GET /api/work` | Work you have been given | A member of an organisation |
| `GET /api/work/:id` | One piece of it | A member of an organisation; people the work was given to; only their own part of it |
| `POST /api/work/:id/start` | Get a board for it | A member of an organisation; people the work was given to; only their own part of it |
| `GET /api/work/:id/sheet` | The board that came with it | A member of an organisation; people the work was given to; only their own part of it |
| `PUT /api/work/:id/board` | Send your board, before handing it in | A member of an organisation; people the work was given to; only their own part of it |
| `POST /api/work/:id/hand-in` | Hand in the board you sent, a written answer or both | A member of an organisation; people the work was given to; only their own part of it |
| `GET /api/work/:id/files/:number` | What you handed in | A member of an organisation; people the work was given to; only their own part of it |
| `GET /api/work/:id/marked` | Your work with the teacher’s writing on it, once it is returned | A member of an organisation; people the work was given to; only their own part of it |

### Review and prepare

| Address | What it does | Who |
| --- | --- | --- |
| `GET /api/prep/summary` | Reviews and drafts waiting for you | A member of an organisation; sessions you host |
| `GET /api/prep/sessions/:id/review` | The review of an ended session | A member of an organisation; the session’s host or a co-host |
| `PUT /api/prep/sessions/:id/review` | Change the review | A member of an organisation; the session’s host or a co-host |
| `POST /api/prep/sessions/:id/review/approve` | Approve the review | A member of an organisation; the session’s host or a co-host |
| `POST /api/prep/sessions/:id/review/draft` | Let Astra draft the review from passages | A member of an organisation; the session’s host or a co-host; needs “Astra” |
| `PUT /api/prep/sessions/:id/outline` | Keep the course outline | A member of an organisation; the session’s host or a co-host |
| `PATCH /api/prep/items/:id` | Change an action or decision | A member of an organisation; the session’s host or a co-host |
| `POST /api/prep/sessions/:id/prepare` | Start the next session’s draft | A member of an organisation; the session’s host or a co-host |
| `GET /api/prep/drafts/:id` | One draft | A member of an organisation; the session’s host or a co-host |
| `PATCH /api/prep/drafts/:id` | Change its focus or length | A member of an organisation; the session’s host or a co-host |
| `POST /api/prep/drafts/:id/approve` | Approve the draft | A member of an organisation; the session’s host or a co-host |
| `PUT /api/prep/drafts/:id/sections/:key` | Write one section | A member of an organisation; the session’s host or a co-host |
| `POST /api/prep/drafts/:id/sections/:key/generate` | Let Astra draft one section | A member of an organisation; the session’s host or a co-host; needs “Astra” |
| `POST /api/prep/drafts/:id/sections/:key/:status` | Approve, skip or reopen a section | A member of an organisation; the session’s host or a co-host |

### People

| Address | What it does | Who |
| --- | --- | --- |
| `GET /api/admin/members` | Members | An administrator, with two-step verification passed in this session; needs “Manage members” |
| `PUT /api/admin/phones` | Save many mobile numbers at once | An administrator, with two-step verification passed in this session; needs “Manage members” |
| `POST /api/admin/members` | Create a member ID | An administrator, with two-step verification passed in this session; needs “Manage members” |
| `GET /api/admin/members/:id/detail` | One member, their devices and storage | An administrator, with two-step verification passed in this session; needs “Manage members” |
| `PATCH /api/admin/members/:id` | Change a member | An administrator, with two-step verification passed in this session; needs “Manage members” |
| `POST /api/admin/members/:id/resend` | Send the invitation again | An administrator, with two-step verification passed in this session; needs “Manage members” |
| `POST /api/admin/members/:id/reassign` | Move a member’s boards to someone else | An administrator, with two-step verification passed in this session; needs “Manage members” |
| `POST /api/admin/members/:id/sessions/revoke` | Sign a member out | An administrator, with two-step verification passed in this session; needs “Manage members” |
| `POST /api/admin/members/:id/reset-access` | Make a member prove who they are again | An administrator, with two-step verification passed in this session; needs “Manage members” |
| `POST /api/admin/members/:id/reset-mfa` | Clear another administrator’s two-step verification | An administrator, with two-step verification passed in this session; needs “Manage members”; a two-step code from the last 10 minutes |
| `POST /api/admin/members/:id/:action` | Pause (suspend), reactivate or remove (cancel) a member | An administrator, with two-step verification passed in this session; needs “Manage members” |
| `GET /api/admin/requests` | People asking to join | An administrator, with two-step verification passed in this session; needs “Manage members” |
| `POST /api/admin/requests/:id/:decision` | Approve or decline one | An administrator, with two-step verification passed in this session; needs “Manage members” |
| `GET /api/admin/members/:id/export` | A person’s records, for a person who asks. Board titles, not boards | An administrator, with two-step verification passed in this session; needs “Manage members”; a two-step code from the last 10 minutes |
| `POST /api/admin/members/:id/erase` | Erase a person | An administrator, with two-step verification passed in this session; needs “Manage members”; a two-step code from the last 10 minutes |

### Organisation

| Address | What it does | Who |
| --- | --- | --- |
| `GET /api/admin/settings` | The organisation’s rules | An administrator, with two-step verification passed in this session; needs “Change the organisation’s rules” |
| `PUT /api/admin/settings` | Change some of them | An administrator, with two-step verification passed in this session; needs “Change the organisation’s rules” |
| `GET /api/admin/privacy` | Limits, notice and people who have left | An administrator, with two-step verification passed in this session; needs “Change the organisation’s rules” |
| `GET /api/admin/handover` | Is ownership being handed over | An administrator, with two-step verification passed in this session |
| `POST /api/admin/handover` | Offer ownership to another administrator | An administrator, with two-step verification passed in this session; the primary owner; a two-step code from the last 10 minutes |
| `POST /api/admin/handover/accept` | Accept ownership | An administrator, with two-step verification passed in this session; the administrator it is offered to; a two-step code from the last 10 minutes |
| `POST /api/admin/handover/cancel` | Cancel or decline it | An administrator, with two-step verification passed in this session; the owner and the administrator it is offered to |
| `GET /api/admin/licence` | The licence and what is in use | An administrator, with two-step verification passed in this session; needs “Change the organisation’s rules” |
| `PUT /api/admin/licence` | Install a licence | An administrator, with two-step verification passed in this session; needs “Change the organisation’s rules” |
| `GET /api/admin/diagnostics` | How the server is doing. Holds no names, boards or messages | An administrator, with two-step verification passed in this session; needs “Change the organisation’s rules” |
| `GET /api/admin/audit` | Who did what | An administrator, with two-step verification passed in this session; needs “See the audit log and all attendance” |
| `GET /api/admin/audit/export` | The same as a file | An administrator, with two-step verification passed in this session; needs “See the audit log and all attendance” |

### Connections

| Address | What it does | Who |
| --- | --- | --- |
| `GET /api/admin/connectors` | Connected systems and data keys | An administrator, with two-step verification passed in this session; needs “Change the organisation’s rules” |
| `POST /api/admin/connectors` | Connect a system. A signing secret is shown once | An administrator, with two-step verification passed in this session; needs “Change the organisation’s rules” |
| `DELETE /api/admin/connectors/:id` | Remove a connection | An administrator, with two-step verification passed in this session; needs “Change the organisation’s rules” |
| `POST /api/admin/connectors/:id/pause` | Pause or resume it | An administrator, with two-step verification passed in this session; needs “Change the organisation’s rules” |
| `POST /api/admin/connectors/:id/test` | Send a test notice | An administrator, with two-step verification passed in this session; needs “Change the organisation’s rules” |
| `POST /api/admin/connectors/:id/classes` | Read the class lists | An administrator, with two-step verification passed in this session; needs “Change the organisation’s rules” |
| `POST /api/admin/connectors/:id/preview` | What a class list would change. Changes nothing | An administrator, with two-step verification passed in this session; needs “Change the organisation’s rules” |
| `POST /api/admin/connectors/:id/apply` | Bring in the ticked people | An administrator, with two-step verification passed in this session; needs “Change the organisation’s rules” |
| `POST /api/admin/data-keys` | Make a read-only key for reports. Shown once | An administrator, with two-step verification passed in this session; needs “Change the organisation’s rules” |
| `DELETE /api/admin/data-keys/:id` | Turn a key off | An administrator, with two-step verification passed in this session; needs “Change the organisation’s rules” |
| `GET /api/data/v1/attendance` | Attendance for a business system | A read-only data key made by an administrator |
| `GET /api/data/v1/sessions` | Sessions for a business system | A read-only data key made by an administrator |

### Platform operator

| Address | What it does | Who |
| --- | --- | --- |
| `GET /api/operator/overview` | Organisations as counts, and the server’s health | The BrainADZ platform operator’s key |
| `POST /api/operator/organisations` | Set up an organisation and invite its owner | The BrainADZ platform operator’s key |
| `PUT /api/operator/organisations/:id/licence` | Install an organisation’s licence | The BrainADZ platform operator’s key |
| `POST /api/operator/organisations/:id/pause` | Pause an organisation. Its people can still open and download | The BrainADZ platform operator’s key |
| `POST /api/operator/organisations/:id/resume` | Resume it | The BrainADZ platform operator’s key |
