# What the server keeps

Made by `npm run api-docs` from `server/services/privacy.js`. A test fails when the database has a table that is not here. `docs/privacy.md` is the review.

| What | How long | When the person is erased | Tables |
| --- | --- | --- | --- |
| **About the organisation.** Name, settings, licence, how many web searches were made | While the organisation is here | No personal data | `tenants`, `tenant_settings`, `tenant_licences`, `astra_web_usage`, `server_state`, `server_lines`, `schema_migrations` |
| **Account.** Name, organisation ID, email address, mobile number, role, class or team, preferences | While the account exists | Name, email, mobile number, ID and preferences are removed. A nameless row stays so that totals still add up | `users` |
| **Account.** Requests to join: name, email address and note | 90 days after the answer | Deleted | `access_requests` |
| **Account.** Screen size and layout for each display | While the account exists | Deleted | `display_profiles` |
| **Account.** A private calendar address | Until the person turns it off | Deleted | `calendar_feeds` |
| **Account.** Ownership handovers | Kept for the organisation | Kept without the name | `owner_handovers` |
| **Assignments.** Work given to a class, with its private marking notes | Until the teacher deletes it | Deleted with everything handed in for it, or first moved to someone else | `assignments` |
| **Assignments.** What each person handed in, when, their score and feedback | Until the teacher deletes the assignment | Deleted | `assignment_work`, `assignment_submissions` |
| **Attendance.** When people joined and left, and corrections with their reasons | The organisation’s limit for attendance; until someone deletes it if there is none | Kept without the name; reasons are removed | `attendance_intervals`, `attendance_corrections` |
| **Audit log.** Who did what and when: sign-ins, changes to people and settings. Never the content of boards or messages | The organisation’s limit for the audit log; until someone deletes it if there is none | Kept without the name | `audit_events` |
| **Boards.** Boards saved on this server, their saved versions (all of the last ones, then fewer the older they are), who saved it, who may open it | Until the owner deletes the board; its files go within the hour | The person’s boards are deleted, or first moved to someone else | `boards`, `board_versions`, `board_media`, `board_lines`, `board_grants` |
| **Boards.** Text of boards approved for Astra’s library | While the board is in the library | Deleted with the board | `astra_library`, `astra_passages`, `astra_passages_fts` |
| **Connections.** Links between people here and in the school’s or company’s own system | While the connection exists | Deleted | `connector_people` |
| **Connections.** News sent to the organisation’s own systems, which may list who attended | 30 days | Deleted if it names the person | `webhook_deliveries` |
| **Connections.** Connections and keys (no personal data beyond who made them) | Until removed | Kept without the name; the person’s keys stop | `connectors`, `data_keys` |
| **Google Drive and OneDrive.** The connected drive’s name and a sealed key to it, and which file belongs to which board | Until the person disconnects | Deleted here; files in the person’s own drive are theirs | `cloud_connections`, `cloud_files`, `cloud_uploads` |
| **Lesson and meeting notes.** Reviews, decisions, actions, outlines and prepared drafts | Kept for the organisation | Kept without the name; words typed by others are not searched | `live_reviews`, `meeting_items`, `course_outlines`, `prep_drafts` |
| **Lesson and meeting notes.** Lesson plans and agendas: their parts, pictures, private notes and quiz answers | Until the owner deletes them | Deleted, or first moved to someone else | `lesson_plans` |
| **Lesson and meeting notes.** Drafting jobs | 30 days; the text sent to a job goes when it ends | Deleted | `astra_jobs` |
| **Live sessions.** Sessions: title, times, host, co-hosts, chosen people, links | Kept for the organisation | Kept without the name; sessions still to come are closed | `live_sessions`, `live_cohosts`, `live_invited`, `live_links`, `live_removals` |
| **Live sessions.** Who was told about a session, when, and whether they saw it | 30 days after the session | Deleted | `live_notices` |
| **Live sessions.** Where a teacher streams to, with a sealed stream key | Until the teacher removes it | Deleted | `stream_places` |
| **Live sessions.** Names guests typed | The organisation’s limit for attendance; until someone deletes it if there is none | Not linked to an account | `live_guests` |
| **Live sessions.** Chat, questions, polls, votes and reports | The organisation’s limit for chat; until someone deletes it if there is none | The words are removed; votes are counted without the name | `live_messages`, `live_reports`, `live_polls`, `live_poll_votes` |
| **Mail.** Messages caught instead of sent, on a development server only | 30 days | Deleted | `mail_outbox` |
| **Recordings.** Recordings of sessions, links to them and who was emailed | The organisation’s limit for recordings; until someone deletes it if there is none | Not changed: a recording may show or name the person, so the session’s host decides | `live_recordings`, `live_shares`, `live_deliveries` |
| **Sign-in.** Ways of signing in, password and two-step secrets (stored so they cannot be read back or are sealed), invitations | While the account exists | Deleted | `identities`, `invitations`, `recovery_codes` |
| **Sign-in.** Signed-in devices: a random device number, first and last use | 30 days after signing out | Deleted | `sessions`, `devices` |
| **Sign-in.** One-time codes and half-finished sign-ins | 1 day | Deleted | `email_codes`, `oidc_flows`, `cloud_flows` |
