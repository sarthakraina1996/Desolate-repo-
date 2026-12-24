# Privacy review

What a Bright Board server keeps about people, for how long, who can see it, and what it cannot
promise. Reviewed 2026-12-22 against the code by its developers, not by a lawyer or a data
protection officer. An organisation that uses it with children should have its own review.

`docs/data-map.md` lists every table in the database, how long it is kept and what erasing a person
does to it. It is made from the code (`npm run api-docs`), and a test fails when a table is added
that nobody has described.

## Where things are

| Edition | What leaves the device |
|---|---|
| On the device, no account | Nothing |
| With an organisation's own server | Boards, unless the person has set theirs to stay on the device, and what the server needs: accounts, sessions, attendance |
| On Claude | The person's own boards, in their own Claude storage; Astra sends Claude the part they pick when they ask |

Nothing is sent to BrainADZ Live. There is no tracking, no advertising and no usage reporting. Files
to help support are made only when an administrator presses the button, and hold no names, addresses,
boards or messages. Customer data is not used to train a model. Astra’s built-in AI learned only from
phrases we wrote; it runs in the browser or on your own server, and keeps and learns nothing from what is typed.

Other services see something only when someone turned them on: Google or Microsoft for sign-in and
drives, the mail server, a connected school or business system, a speech server, a model server, and
Google for an approved web search, which gets the approved words and nothing else. Search on Google
opens Google, or Google Translate, in the person's own browser with the words in the box, when they press one of its
buttons, as if they had searched there. Selecting something sends nothing, handwriting is read on the device, and a picture
goes to Google only if the person uploads it there. What they bring back stays on the board.

## Who can see what

- A board is private to its owner until the owner shares it. Administrators cannot open boards. They
  can move a person's boards to someone else, which the audit log records.
- Attendance is seen by the session's hosts and by administrators.
- The platform operator sees counts, sizes and dates for an organisation, never names or content.
- `docs/roles.md` lists every address on the server and who may use it.

## What a person can do

- **Read** what is kept and for how long, with the organisation's own notice: Home, your initial, Your data and
  privacy.
- **Take a copy** there: their records as JSON and each of their boards as a .brightboard file. It
  works in a paused organisation and without a licence.
- **Ask to be erased.** An administrator does this, after a fresh two-step code and typing the
  person's ID.

## What an administrator can do

Admin, Privacy:

- set how long chat, recordings, attendance and the audit log are kept (the audit log for at least 90 days);
- write the privacy notice and say who to contact;
- erase someone who has left, giving their boards to someone else first if wanted;
- from a member's page, download the records of a person who asks. Board titles are in it, boards are not.

**The organisation has to set these limits.** Until it does, those four kinds are kept until someone
deletes them. A default would delete a school's records without anyone having decided it.

Things past their time are deleted within the hour, files included. The database overwrites what it
deletes. A solid-state disk may still hold old copies that only disk encryption protects: turn on
BitLocker or its like on the computer that holds the data.

## What erasing does not reach

The page says this to the administrator each time.

- **Streams.** What a teacher sends to YouTube or another place leaves this system; erasing here does not reach it. An administrator decides whether it is allowed.
- **Recordings.** A person may be seen, heard or named in one. They are counted, not deleted: other
  people are in them too.
- **What other people wrote.** Boards and notes may mention the person.
- **Their own devices.** Boards kept there stay there.
- **Backups** made earlier. Restoring one over the same server erases the same people again;
  restoring it on a new computer cannot know, so delete backups older than you need. A server set up
  with the kit sends its backups elsewhere every hour, encrypted with a key only the organisation has;
  they thin out by themselves, and an erased person is in the last of them for about three months.
- **Copies already sent**: emails, files saved to a drive, reports downloaded, news sent to another
  system.

Totals stay right because a row without a name is left behind. The live session's record says that
"Removed person" was there from 9:02 to 9:47.

## Found in this review and put right

- Deleting a board left its files on the disk. They now go within the hour.
- Deleted rows could be read back from the database file. They are now overwritten.
- Copies of the database made before an update were kept for good. They now go after 30 days.
- Signed-out devices, old codes and answered requests to join were kept for good. They now have an end.
- A person switched to "no web research" or "no presenting" was stopped by the page, not by the
  server. The server now refuses too, as it does for creating boards and for each part of Admin.

## Not done

- No legal review: UK and EU GDPR, India's DPDP Act, COPPA or a school's own rules. No agreement
  between BrainADZ Live and a customer has been written.
- No consent from parents is collected, and age is not asked.
- The database and boards are not encrypted by Bright Board itself. Passwords are hashed; two-step
  secrets, drive keys and connection secrets are sealed with the server's secret.
- No outside penetration test.
- "Export pages as pictures" and "Download boards shared to view" are kept to by the app's own pages.
  Someone who can see a board can always copy it another way.
