# Bright Board build status

Last updated: 2026-12-24. Branch `claude/affectionate-einstein-c1o5qh`.

The source of truth for requirements is `reference/Bright-Board-Master-Prompt.md`
(sections §1–§11) with `reference/START-HERE.txt`. Visual references live in
`reference/References/*.png`, `reference/UI-reference.html` and
`reference/Assets/`.

## Milestones

| Milestone | Status | Notes |
|---|---|---|
| M0 baseline | Done | Workspace, pinned deps, tokens, secure config, SQL migrations, test harness, compatibility matrix below |
| M1 local end-to-end path | Done for laptop (web/PWA); Android is PWA, a package and touch emulation; no device test | 25/25 E2E steps |
| M2 admin, cloud saves, conflicts, documents | Done, tested against stand-ins only for Drive, OneDrive, Google and Microsoft sign-in. PPTX, DXF, IFC and 3D models open on the device; old Office, OpenDocument, DWG, Revit and STEP are refused with the way round | E2E 9/9 sync, 12/12 documents, 11/11 admin, 9/9 files, 8/8 drives; `npm audit` clean |
| M3 live studio | In progress. Done: rooms, roles, waiting room, signed links, guests, chat, Q&A, polls, hands, moderation, verified attendance (register, thresholds, in-person QR, corrections, reports, CSV/XLSX), the audience stage (presented page as data, live ink, laser, separate audience renderer, clean share window), camera/mic/screen over a WebRTC mesh, local recording with consent and review, recording delivery (expiring links, email, QR, WhatsApp compose). breakout groups with their own boards, chat, help and collecting work; live captions with corrections. Not done: translation, server recording or broadcast (YouTube RTMPS), an SFU, non-board panes on the stage | 12 live + 9 attendance + 5 stage + 3 scene + 5 media + 4 recordings unit tests; E2E 13/13 live, 13/13 attendance, 13/13 stage, 13/13 media, 10/10 groups and captions |
| M4 Astra | Built, except what needs a real model. Done: self-hosted inference adapter and service, scopes, commands, retrieval with citations, schema-validated tool registry, preview/apply/undo, product help, 208-scenario benchmark and runner; library of owner-approved boards with permission-filtered search; opt-in Google grounded web research with an approved, cleaned query and an Open Google Search fallback; on-device OCR of pictures, PDF pages and pen ink with review before use; session review and meeting minutes, and a private, section-by-section draft of the next lesson or meeting linked to the schedule; maths and geometry tools that work on the device without a model; lesson and meeting templates with cards, actions and a timer; built-in 3D models and 30 science experiments; voice typing; class lists, webhooks, report keys and calendar feeds. Not done: a run against a real self-hosted model, a real Google call, measured handwriting and speech accuracy, embeddings, subject-expert review of models and simulations | 26 Astra unit tests (8 Astra, 5 library, 5 web, 8 preparation), 13 maths and 4 geometry tests; E2E 9/9 Astra, 8/8 research, 8/8 preparation (scripted model, fake Google), 13/13 maths, 9/9 templates, 9/9 simulations, 7/7 connections; benchmark without a model 55/55 run, 153 skipped |
| Claude edition | Built and stored as a private claude.ai artifact; not yet used by a person there. See below | 13 unit tests; E2E 16/16 with stand-ins for Claude's services; opened in the claude.ai viewer's test build |
| M5 hardening and packaging | Built; not on real hardware. Windows installer and Android package (both unsigned test builds), first-run setup, a server without mail, HTTPS, backup and restore, licence notices, no phones, accessibility, load, privacy, licences and operator page, server check, API contract and role tables. Not done: physical devices, code signing, automatic updates, outside review of accessibility, privacy and security | 14/14 under Wine, 42 Android checks in Robolectric, 34 browser suites, 0 accessibility rules broken at 0.19.0; the server kit on two Ubuntu versions; see Evidence |

## A built-in AI in Astra (0.26.0)

- **Say what you need** in English, Hindi or Hinglish and Astra opens the tool with the details filled in: a 5 minute timer, groups of 4, an experiment, a shape, a pen colour, paper, a page
  (`shared/brain/`, `client/src/astra/AstraPanel.jsx`, `act` in `BoardScreen.jsx`). A small model trained here from nothing (`brain/`, `npm run brain:train`), 276 KB, runs in the browser.
- **Without a language model** it also works out sums, gives 205 school words a meaning and a Hindi name, and makes a summary, a quiz, a diagram or an answer from sentences on the page
  (`shared/astra/basic.js`). With a model connected, tools still open at once on the device and questions go to the model.
- **Measured**: 161 of 170 held-back phrases right first time (94.7%), 168 within three (98.8%). Phrases and test were written by us, not collected from teachers.
- **Never by itself**: recording, going live, sending, deleting. It opens the screen; the teacher presses the button.
- **Not possible with it**: open chat, new text, translation, rewriting, answers beyond the page and the word list. These need a connected model.
- **Astra's panel is simpler**: what it reads and its commands are folded under More choices.

## Who it is for, record and send, and going live anywhere (0.25.0)

- **The bar of tools stays in the centre** (`styles/bench.css`): one joined bar as wide as its tools, never across the whole foot of the board. On small screens it is two short rows.
- **A new session asks who it is for** (`live/ForWhom.jsx`): the last whole class is already chosen; some people, everyone, or only a link are one press away. A one-off pick is offered
  again, never taken by itself. The people see it on their start page, by email if asked, and by WhatsApp messages the teacher sends. Reminders, a changed time and a cancelled session
  are told the same way (`services/notices.js`). Room rules are folded away.
- **Mobile numbers**: for a member, in the CSV file, or pasted for many. Hosts see only the numbers of people their session or recording is for; each look is in the audit log.
- **Record on the normal board** (`live/GoLive.jsx`, `live/recorder.js`): the page or everything, own voice and camera, pause, review, then Save and send to a class or to chosen
  people. Nobody else can open it. Without a server the file is saved or handed to the device's own share sheet.
- **Go live** has four ways: the class in Bright Board, YouTube, a window for Discord, Zoom, Meet or Teams, and any place with an RTMP address and key. The browser sends its picture to
  this server, which needs FFmpeg to turn it into H.264 and AAC; our own sender (`server/stream/rtmp.js`) passes it on, so the key is never on a command line. Off until an
  administrator allows it. Only the board and the teacher's own voice and camera go out.
- **Tested with stand-ins only**: a local FFmpeg received the stream with picture and sound; mail went to the test outbox; WhatsApp pages were answered by the test. **Not checked:** real
  YouTube, Facebook, Twitch, Discord, Zoom, Meet, Teams and WhatsApp, a real microphone, camera or panel, and a stream longer than a few seconds. YouTube's default address could not be
  confirmed from here, so the teacher can paste the one YouTube Studio shows.
- **Not possible as asked**: sending WhatsApp messages without the teacher pressing Send needs a paid WhatsApp Business account. Discord, Zoom, Meet and Teams take no stream from
  outside, so they get a window. A stream or window may slow down when the browser tab with the board is hidden or fully covered.

## Whatever is selected can be searched on Google (0.24.0)

- **One section, Search on Google** (`board/Google.jsx`), in place of the Look up card. It opens from Google in the bar of a selection, from B, Insert, Google, or with G, and follows
  the selection while it is open: text, part of a text, cards, equations, a graph's formula, the names of shapes, words marked in a panel such as Astra's, a sentence or a part of a
  book, a document, slides or a picture. Shapes, graphs, columns, several cards and pictures had no Google button before.
- **Six places**: Web, Pictures, Videos, Books, Meaning, In Hindi (In English for other scripts). Only some of the words lets a finger choose, without a keyboard.
- **What is sent**: nothing by selecting; the words in the box when a button is pressed. Every search asks for safe search (`safe=active`), Astra's own link to Google too. The
  school's Google settings decide what is really filtered.
- **Handwriting and pictures** are read on the device. A web page cannot hand a picture to Google by itself, so it is saved and the person uploads it there.
- **A selection outlives B.** On the clean board, opening a group used to let go of what was selected. It stays now, and the pen is back once nothing is selected.
- **Not checked:** the real Google. It cannot be reached from where this was built, so only the addresses are tested; Google may change what its addresses for pictures, videos and
  books mean. Also not checked: a real panel.

## The new icon set, and a lesson planned on the screen the class will see (0.23.0)

- **Icons** (`ui/pics.jsx`, `ui/icons.jsx`, `styles/pics.css`): drawn again after the owner's icon sheet, one 24-unit grid, one line width, soft tints. The sheet came as
  a picture, so the vectors are our own drawing of it; the tools it does not show follow the same style. Every one has a short movement when pointed at, touched, reached
  by keyboard or chosen, the small line icons too. Nothing moves by itself; "reduce motion" stops it. The chosen tool stands on a pale tile, in blue.
- **Lesson page** (`pages/Plan.jsx`), after the owner's design: the timed activities on the left, with the time each starts; on the right the card the class will see, with
  Annotate, the questions one by one, Show answer and Full screen; Teacher notes under it, which are never on the card. Preview shows all cards.
- **An activity can hold words and a picture for the class.** A picture is made small on the device (at most 90 kB of text, 400 kB in a plan). A display fetches only plans that
  changed. Older versions open such a plan and drop its words and pictures when they save it.
- **Annotate** puts the card on the lesson's board, once; the plan at the top of the board has Show it on the board.
- **The frame of the app** (`ui/Shell.jsx`): a bar across the top, a slim menu, and one round button for Your data and Sign out. DM Sans, with Fraunces for the words of a card.
- **Write tray**: stroke width, Redo, and dots to move a tray; it stays where it was put on that display.
- **A plan made from an Astra draft** gives its quiz a place among the activities.
- **Faults of 0.22.0 corrected:** a style of the shapes panel squeezed the forms with two columns (sign-up, setup, admin, live session) into narrow boxes. The address of Admin,
  opened by someone who is not an administrator, gave an empty page; it is now the home page. No data was shown in either.
  A slow tap on a lesson in the week did nothing; it now opens it, like a quick one. A message over something, such as Undo over a lesson just moved, no longer takes the tap meant for what is under it.
- **Not checked:** a real panel, a real hand, and how the cards read from the back of a room.

## Every shape, drawn by hand or chosen (0.22.0)

- **Shapes opens two choices** (`board/ShapesPanel.jsx`): draw it yourself and the board corrects it, or choose one of 52 shapes and drag it out on the
  board. The panel closes when the drawing starts; the choice is remembered. No new button is on the screen.
- **The 52** (`shared/forms.js`): lines and arrows (9, one dashed), flat shapes (22), solids with their hidden edges dashed (9), signs and symbols (12).
  Circles, squares, regular polygons and the like keep their proportions; Shift lets go of them, or gives equal sides to the others. A tap places one of
  a good size. By keyboard: S, S again, the arrows, Enter, and Enter on the board.
- **Drawn by hand**, these are now corrected as well (`detectNamed`): star (also in one go through the middle), six-pointed star, heart, cross, moon, drop,
  semicircle, lightning, block arrows, and an even pentagon or hexagon. Undo or "Keep original" brings the drawing back. Solids, clouds, speech bubbles
  and brackets are only chosen, not recognised. Holding the ordinary Pen still offers only the plain shapes.
- They move, resize, rub out, print, save, travel in a package and show in a live class like the shapes before. The frame round a turned or square shape
  now fits it closely. A board saved with the new shapes and opened in a version before 0.22 shows without them.
- `tests/shared/forms.test.js` and `e2e/m9-shapes.js` check all of this. **Not checked:** how well it recognises real people's drawing on a panel; the
  tests use drawings with an added wobble.

## New icons, and icons that move (0.21.0)

- **The picture icons** (`ui/pics.jsx`, `styles/pics.css`): 87 pictures, drawn for Bright Board in full colour on a 48-unit grid. They are on everything a person
  chooses by its picture: the groups and tools behind B, the trays, the full toolbar, the start page and its menu, the parts of a lesson plan, the
  games and the class cards. Small controls (close, back, arrows, the buttons inside a form) keep the line icons of `ui/icon-paths.js`.
- **Each has one short movement of its own**, under a second, when it is pointed at, touched, reached by keyboard or chosen: the pen writes, the scissors
  cut, the dice roll. Nothing moves by itself and nothing repeats. With "reduce motion" on, nothing moves.
- **The chosen tool** is lit and ringed, and keeps its colours. The pen's line is in the ink in the hand. On a dark board the pictures turn light where
  they would sink into the bar: each has a part at least 3 to 1 against it.
- No more tools are on the screen than before. `e2e/m9-icons.js` checks all of this.
- **Not checked:** how they look from the back of a room on a real panel.

## A server that looks after itself (0.20.0)

- **Setup kit** (`kit/`, `npm run package:server`): one file for a new Ubuntu 24.04 or 26.04 server. It holds the program, its libraries and Node; https
  (Caddy), backup (restic) and the firewall come from Ubuntu, which keeps them patched. The same file updates a server. `sudo bright-board` does the rest:
  status, sheet, backup, backups, check, restore, undo, change, log. How to use it is in `docs/setup.md`.
- **Backup** (`server/backup.js`, `kit/worker.js`): every hour, only what is new, encrypted before it leaves. Kept 24 hours, 14 days, 8 weeks, 3 months.
- **Warnings** (`kit/lib/watch.js`): one email when the disk fills, a backup or the certificate fails, or the program or server was off; one when it is over.
- **Update** (`kit/lib/update.js`): tried on a copy first; undone by itself when the new version does not come up; `undo` later.
- **After a restore or an undone update** (`server/lines.js`, `migrations/015_lines.sql`, `client/src/lib/sync.js`): each history of a server has its own
  name, so a device that saved after the backup sees that the server went back, and sends its board again. Nothing is overwritten: when both sides have
  something new, a copy is kept. Before this, a restored server told such a device that the board was in conflict or missing.
- **Mail**: a password is sent only over an encrypted line.
- **Found by the test on a clean system:** the spare port used to try an update was one that web clients refuse, so every update would have been turned
  down; a failed update kept people waiting a full minute.

## Class tools, games, hands-on maths, and saves that stay small (0.19.0)

- **Compared with other boards**: what is useful, what was left out and where others are ahead is in `docs/comparison.md`, with sources.
- **Class tools** (`shared/class-tools.js`, `board/ClassCards.jsx`, `board/Timer.jsx`): a new group under B, Activities. Pick a name, Make groups, Signs, Noise
  meter, Scores, Dice, and a timer that also counts up and fills the board. Class lists stay on the device.
- **Games** (`shared/games.js`, `game/`): team quiz, sort, match, order, fill the gaps and turn the cards, from the teacher's own words, and ten ready made.
  By dragging, by touching or by keyboard. A game is kept with its board and left out of student copies and homework, because it holds the answers.
- **Hands-on maths** (`shared/lab-maths.js`): 14 activities for classes 1 to 12. With the experiments that makes 44. The list can be narrowed by class.
- **Start page** (`pages/Ideas.jsx`): ideas for classes 1 to 5, 6 to 8 or 9 to 12, others each day; Games beside Experiments. Not shown to a company.
- **Saving** (`server/blobs.js`, `services/storage.js`, `migrations/014_board_media.sql`, `lib/sync.js`): each file is sent and stored once. Uploads wait at least
  10 seconds between them, and go at once when the board is closed. Old versions thin out. Measured in `e2e/m7-class.js`: two saves after a 39,162 byte
  book sent 2.3 KB together. This was the fault that stood open here.
- **Also put right:** a board with more than eight files, experiments and games lost the rest when it was opened from a file or on another device. Up to 100
  now come back, and a fuller board is refused with a message.
- **Not checked:** the maths, the games' questions and the Hindi words by a teacher; the noise meter with a real class; any of it on a real panel.
- **Not built:** games on students' own devices, a syllabus library, outline maps, the whole app in Hindi, a take-home copy by QR code.

## The way back, text as in Word, and saving by itself (0.18.0)

- **The way back** (`board/BoardScreen.jsx`, `board/Panes.jsx`, `model/ModelLibrary.jsx`): My boards is always at the top left of a board and leads to the
  list of every board. An experiment and a 3D model have Back (to the list they were chosen from) and a cross; closing gives the whiteboard the screen
  back, with Undo. The lists of experiments and models have Back to the board.
- **Text** (`shared/rich.js`, `board/RichText.jsx`, `ui/text-fonts.js`): ten typefaces that ship with the app (eight added, all under the Open Font
  License), size, bold, italic, underline, strike through, any colour, highlight, four alignments, bullets, numbers and levels, line spacing, superscript,
  subscript, clear, and the width of the lines. It works on chosen words or on all of it. Two taps edit a text. Where every piece stands is worked out
  once and stored, so the board, a live audience, a recording, exports and small pictures break lines alike. Older texts stay as they were.
- **What is selected** (`board/PickBar.jsx`, `board/ClipLayer.jsx`): Move, Google, Copy and Delete for words, handwriting and shapes. Chosen words can be
  taken out of a text. On a page of a PDF, Word file or slides, a tap on a sentence or a drag round a part does the same with the Select tool, and Move
  drags it onto the whiteboard, or leaves a copy on top of the page. The file is never changed. Google opens in a tab of its own with those words only.
- **Saving by itself** (`lib/sync.js`, `pages/Home.jsx`): where an organisation allows it, boards go to its server without being asked, and that is now the
  default for anyone who has not chosen otherwise. Offline, boards open, save and can be made; they are sent when the connection is back, and the person is
  told. A connection that comes back unnoticed is looked for every 20 seconds. Boards that are only on the device are offered for the cloud once.
- **Also put right:** the bar of a selected card or picture no longer lies under the tools at the foot of the board.
- **What this cannot do:** "the cloud" is a Bright Board server that someone runs. None has been set up. The app without an account keeps boards on its
  device. On claude.ai, saving is by itself, but that page cannot be opened without internet.
- **Not built:** tables, columns and links inside a text, find and replace, and formatting inside cards, notes and shapes.
- **Not checked:** typing on a real tablet's keyboard, a real Google page, handwriting read from real pens, and a real loss of internet at a school.

## Only the board, a science shelf, and Google Play (0.17.0)

- **The board shows only itself and B** (`board/BoardScreen.jsx`, `board/Launcher.jsx`, `styles/bench.css`). It is plain white, and the pen
  writes at once. A group chosen under B (Write, Insert, Maths, Science, Class, Board, Astra) brings one tray of its own tools; another group replaces
  it; Close puts it away and gives the pen back. Home, the name of the board and whether it is saved are in B. A right-click opens B. The page number appears
  from the second page on. The bar at the top is there only in a live class, a lesson, marking, or when saving has failed. Full toolbar is still a choice.
- **The start page** (`pages/Home.jsx`) has New board, Open a file, Experiments and Use a template, then what is next, then the boards. The small board
  that was on it is gone.
- **Science** (`shared/lab-chemistry.js`, `lab-physics.js`, `lab-biology.js`, `elements.js`, `sim/SimPane.jsx`): 30 experiments, 23 of them new. Twelve in
  chemistry, thirteen in physics, five in biology. Each is worked out from its equation, with a question to answer first. Their limits are stated on each.
- **Android** (`android/`): made for Android 16 (API 36); the app bundle that Google Play takes; Back by the new rule; the same page after Android
  closes the app; an icon that takes the wallpaper's colours; a banner. What is met, and what only the publisher can do, is in `docs/google-play.md`.
  EDLA is a licence for makers of panels, so no app can hold it.
- **Not checked:** the experiments by a subject teacher; anything on a real tablet or panel; a submission to Google Play.

## Assignments and marking (0.16.0)

- **Giving work** (`pages/AssignDialog.jsx`, `lib/assignments.js`): B, Class, Homework gives the page on the board to a class, or to people in it, with a
  title, what to do, a day and time, one score, a score by part or feedback only, and marking notes that stay with the teacher. Also from Lessons,
  Assignments, with any of the teacher's boards. A draft goes to nobody. Without a server, Homework is the note on the board it was.
- **Doing it** (`pages/Work.jsx`, `board/Work.jsx`): My work in the menu and a card on the start page. Each student has their own copy of the board, a
  typed answer, or both. Hand in is at the top of the board. It works without a connection once started, and on the student's other devices.
- **Marking** (`pages/Assignments.jsx`, `pages/Papers.jsx`): the class on the left, one student's pages on the right (whiteboards, pictures and PDFs with
  what was written on them). Write on it opens a copy with a red pen. Score and feedback are a draft until Return feedback; then the next one opens. Another try, with a reason. Marks as CSV.
- **Kept apart** (`server/services/assignments.js`, migration 013): only the teacher who gave it reads what was handed in; a student reads only their own, and never a draft mark or marking notes.
  What was handed in is never changed. If a student hands in again while it is being marked, the teacher is told before anything is returned. Handed over with a
  teacher's other work, in a member's copy of their data, counted in the storage limits, erased with the account.
- **Also put right:** PNG export of a board now uses the board's own handwriting font. A save asked for while another is running now waits for it.
- **Not built:** reminders or messages, work shared by two teachers, groups handing in together, a rubric with descriptions, a register of all marks,
  marking by Astra, pages from Word, slides and drawings beside the marks (they open in the full work), and assignments on phones, on Claude or in the on-device edition.
- **Not checked:** a real class; marking with a pen on a real panel.

## The week (0.15.0)

- **Lessons opens on a week** (`pages/Week.jsx`, `shared/calendar.js`, `styles/week.css`), with the list one press away; each display
  remembers its choice. Seven days from Monday, 8 to 17 o'clock, stretched only by what is earlier or later. A narrow window (a tablet held upright) shows one day.
- **Plan by a tap** on a time or on a day's name, which offers the next free time. Title, class, Enter, and the next one. Each class
  keeps its colour (five in all, so a sixth class shares one).
- **Move** by dragging (a finger rests first, so a swipe still scrolls), to a quarter of an hour, with Undo; or by writing the day and
  time, which also works by keyboard. Copy to next week starts afresh: no times taken, no board.
- **No day yet**: plans without a day wait above the week.
- **Live sessions** are shown at their time and lead to Live. Their time is changed there, since others have been told of it.
- **Also put right:** a dialog no longer takes the focus back to its first field when the page behind it is drawn again, and Escape closes it
  even while a button in it is busy. The slide overview's buttons are named by the words shown on them, and the zoom buttons no longer lie
  half under the window a part is cut out in.
- It uses the day, time and length plans already had: nothing new is stored, sent or shared.
- **Not built:** repeating every week by itself, a month or term, holidays, rooms, seeing a colleague's week, alerts, and lessons in the
  calendar address for Google, Outlook or Apple (that has live sessions only).
- **Not checked:** dragging on a real panel or tablet.

## Lesson planner, and a board that shows less (0.14.0)

- **The clean board** (`board/BoardScreen.jsx`, `board/Launcher.jsx`, `styles/bench.css`): Pen, Eraser, the tool
  used last, Colour and Undo stay on the screen, with a small card for the name. Everything else is under B,
  first by category (Write, Insert, Maths, Class or Meeting, Board, Astra), then by tool. Board, Full toolbar
  brings the bar of 0.12.0 back; each display remembers its choice. Split views and live classes keep the bars they need.
- **Home** has the board, Resume, the next lesson and recent boards; the quick actions, drives and ready-made boards are in
  the menu.
- **Lessons, or Agendas in a company** (`pages/Lessons.jsx`, `shared/plans.js`): timed parts that are dragged or moved
  by keys, kinds, private notes, Fit to the length, title, class, goal, day, the board to teach on, and an exit
  quiz with its answers. Saved as written; duplicate, print and delete.
- **Teaching with it** (`board/Lesson.jsx`): the part, its time, next, pause and finish at the top of the board.
  Nothing moves on by itself. The plan opens beside the board; the quiz goes on the board without its answers.
  What each part took is kept for next time. A reload carries on.
- **From a review**: an approved draft of the next lesson or meeting becomes a plan.
- **Where plans are** (`client/src/lib/plans.js`, `server/services/plans.js`, migration 012): on the device first, then on the
  organisation's server or the person's private space on Claude. Only their owner can read them. Changes to different
  parts made on two devices are joined; if both changed the same thing, both plans are kept. They are in the
  member's copy of their data, erased with the account, and handed over with other work.
- **Not checked:** a teacher using either in a real lesson. The bar with the time is on the teacher's board, so a
  projector that mirrors the screen shows it; a live class is not sent it.
- **Not built:** plans shared between teachers, and alerts.

## Look up, and cut out what to show (0.13.0)

- **Cut out** (`shared/clip.js`, `board/ClipLayer.jsx`, `board/clip-draw.js`): the scissors on a PDF, book,
  document, slides, drawing or picture. A tap takes a sentence, across lines, with raised and lowered
  figures kept; a drag takes an area as a sharp picture with the ink on it. It works by keyboard. Text in a picture is
  read on the device and checked first.
- **On the board**: a quotation card (`kind: 'quote'`) or a picture, each with its source, in free room or on a
  new page, with Undo. A text of more than 2000 characters becomes pages; nothing is cut off. The audience gets
  the words and the source, not the link.
- **Show large** (`board/Clips.jsx`): only the part, over the whole screen. It is on this screen only, not in the
  live view, and says so during a session.
- **Look up**: words from a sentence or typed go to Google (web, pictures, books) in a new tab. Google does not
  allow itself inside another page, so what is found comes back by paste (words, link or picture), by dropping, or as one
  still picture of a window, which is not offered on Android or in the Claude edition.
- **Not checked:** the search pages themselves (Google cannot be reached from the build machine), pasting on a real Android
  tablet, reading real photographed pages, and Show large on a real panel.

## The look (0.12.0)

Follows the user's UI concept of 45 screens (a PDF, not kept in the repository): Board blue, Signal red,
Ink, Teal, Mist, Sky and Midnight, Manrope for the interface and Caveat for handwriting on boards.

- **Icons** (`ui/icon-paths.js`): 141 redrawn on one 24-unit grid with a 1.75 line, most of them from the
  concept, the rest from Lucide (ISC, `licences/lucide.txt`, included in the package notices). Red marks the
  part of an icon that acts.
- **On a board** (`board/BoardScreen.jsx`, `styles/bench.css`): with one pane the board fills the window. The
  tools float over it in one dock with names under them (Select, Pen, Highlight, Eraser, Shapes, Text,
  Insert, Maths, Tools, four inks, Astra), Undo and Redo on the left, pages and Focus on the right. BR
  starts at the left, or at the right for someone who writes with the left hand. The top bar has Split, Live
  studio, Share and a "More" menu. A new board asks "What are we working on?"; a stroke that starts on
  that offer is written, not lost.
- **Boards** (`shared/paper.js`): white, cream, chalk green and midnight, each plain or with six patterns. Dark
  boards show the four pens as chalk and lighten dark ink; the stored colours never change. Students,
  recordings, exports and thumbnails show the same board.
- **Pages** and **Pen settings** (`board/BoardPanels.jsx`, `board/Palette.jsx`): pictures of the pages with
  duplicate, move and delete; five drawn pens, a stroke preview, width, colour, opacity, all live.
- **Every other page** (`ui/Shell.jsx`, `styles/shell.css`): a menu at the side (a narrow rail on a small tablet, a
  strip at the top below that), with pages of their own for My boards and Templates.
- **Start page**: the board that takes ink, the board used last with Resume, four quick actions, recent
  boards, ready-made ones.
- **Sign-in and set-up**: a lesson on a board beside the form; three numbered steps.
- Still true: 48 px targets, reduced motion, more contrast, contrast themes and interface scale.

**In the concept, not built:** classes, rooms in the calendar, a file
centre with USB and scanning, a layers panel, sign-in by scanning with a phone, comments pinned to a 3D
part from the audience, votes on sticky notes by the audience, a toolbar that moves to other edges, own grid
spacing, notifications, and saving a board as a template.

## M1 requirement checklist

| Requirement (master prompt) | Status | Where |
|---|---|---|
| Protected admin bootstrap (§3) | Done. One owner per org; a second bootstrap is refused | `server/cli/bootstrap-admin.js`, `services/accounts.js` |
| Create member ID, with or without email (§3) | Done. Without email shows a one-time activation secret | `client/src/pages/Admin.jsx` |
| Invite through local test mail (§3) | Done. Capture transport, `/dev/mailbox` (loopback only, off in production) | `server/mail.js` |
| Accept and authenticate: email code, org ID activation, org ID sign-in (§3) | Done | `pages/Invite.jsx`, `pages/SignIn.jsx` |
| Admin MFA (TOTP + 10 recovery codes) (§3) | Done | `pages/Mfa.jsx` |
| Google / Microsoft sign-in adapters, callback handling (§3) | Adapters built (PKCE, nonce, ID-token verification). Tested only against a fake OIDC provider; no real client IDs configured | `services/oidc.js`, `tests/server/oidc.test.js` |
| Profile (§8) | Done | `pages/Setup.jsx` |
| Display calibration: diagonal, scale, layout fit check, BR reach, test stroke with input type/pressure/sample rate (§8) | Done | `pages/Setup.jsx` |
| Two-pane board with adaptive split and fit check (§8) | Done. Layouts that don't fit step down with a reason | `shared/layout.js`, `board/BoardScreen.jsx` |
| Drag BR launcher, docking, position saved per user and device, keyboard moves (§2) | Done | `board/Launcher.jsx` |
| Pen, highlighter, eraser, select, text, hand; per-pane undo/redo (§4) | Done | `board/Surface.jsx`, `board/useBoard.js` |
| Four quick colours + expanded palette (SV field, hue, HEX/RGB, opacity, width, pen kind, recent) (§4) | Done | `board/Palette.jsx` |
| Hold-to-correct shape detection, one undo restores the original stroke (§4) | Done. Thresholds tuned on synthetic strokes only | `shared/shapes.js` |
| Palm rejection, pinch zoom, two-finger pan (§4) | Done, verified with CDP touch emulation. A palm that lands while the pen writes, or just before, costs no ink and does not move the page | `board/Surface.jsx`, `shared/touch.js` |
| Simultaneous writers (§4) | Done for touches a hand's width apart and for pens with ids of their own; the audience sees every stroke as it is written. Not tried on a real panel | `board/Surface.jsx`, `shared/touch.js`, `e2e/m5-writers.js` |
| Writing together: two to four places on a whiteboard, each with its own colour, eraser and undo; offered when two people write | Done, tested with made-up touches and pens | `board/together.js`, `board/Together.jsx`, `board/Surface.jsx` |
| Rubber end of a pen (§4) | Done with every tool, one undo step. Not tried with a real pen | `board/Surface.jsx` |
| Import image and PDF (§9) | Done (pdf.js render, annotate over pages) | `board/importers.js`, `board/Panes.jsx` |
| Open real XLSX with tabs, formulas, formatting (§9) | Done. Formula cells verified against a subset evaluator, badge shows result | `shared/workbook.js`, `board/Panes.jsx` |
| Save editable session (`.brightboard`) (§5) | Done. Zip with manifest, SHA-256 per file, path allow-list, sanitised objects | `shared/package.js`, `board/SaveSession.jsx` |
| Close and reopen offline (§5) | Done. Service worker shell, IndexedDB, journal replay, cached signed-in state with lease | `public/sw.js`, `lib/idb.js`, `App.jsx` |
| Local demo script (§11) | Done | `scripts/demo.js` |

## M2 requirement checklist

| Requirement (master prompt §3, §5, §8, §9) | Status | Where |
|---|---|---|
| Cloud saves to the organisation server: versions, idempotent retries, restore, quotas, view/edit grants | Done. Content-addressed blobs per tenant, written atomically; quota counts distinct blobs per owner | `server/services/storage.js`, `server/migrations/002_storage.sql` |
| Multi-device conflict handling | Done. A stale save gets 409; the device keeps its edits as a copy titled "(this device, …)" and opens the server head. No automatic merge | `client/src/lib/sync.js`, `board/BoardScreen.jsx` |
| Sync status, offline queue, retry with backoff | Done (saved locally / syncing / synced / offline / conflict / failed) | `lib/sync.js`, `board/SaveSession.jsx` |
| Other layouts | Done: single, two, three, four panes; side-by-side or stacked; 50/50, 60/40, 40/60; swap, maximise, lock a pane. Layouts that don't fit are refused with a reason | `shared/layout.js`, `board/BoardScreen.jsx` |
| Documents and books | Done for DOCX (mammoth), EPUB 2/3 (DRM refused, font obfuscation allowed), Markdown, text, CSV/TSV. All HTML sanitised with DOMPurify; scripts, handlers and remote resources removed; contents and search; notes per section; progress shown | `shared/documents.js`, `client/src/board/documents.js`, `board/Panes.jsx` |
| Conversion progress, never a stubbed success | Done for the formats above, with Cancel (stops between steps; a Word conversion already running finishes and is discarded). PPTX, DXF, IFC and 3D models were added in M4. DOC, ODT, PPT, ODP, XLS, ODS, DWG and RVT are refused with a reason; nothing pretends to convert them | `board/importers.js`, `board/documents.js` |
| Admin: edit role, class/team, workspace, expiry, storage limit, feature switches (off only) | Done. Applies on the next request; owner and self protected | `server/services/admin.js`, `pages/Admin.jsx` |
| Admin: see and end a member's signed-in devices | Done (one or all). Offline devices stop at next connection or lease end | same |
| Admin: resend, pause, reactivate, remove, reset access | Done. Org-ID reset issues a new one-time secret and kills the old password | same |
| Admin MFA with an audited recovery process | Done. Authenticator codes are single-use (the last accepted 30-second step is stored per person). Another admin with fresh verification resets an admin's MFA; the owner's is reset only with `npm run reset-owner-mfa` on the server. Both audited | `services/admin.js`, `server/cli/reset-owner-mfa.js` |
| Audited owner handover with fresh authentication and verified acceptance, never ownerless | Done. Owner proposes to an active admin with MFA; both sides need verification from the last 10 minutes; the swap is one transaction under a one-owner index; 72-hour expiry; decline/cancel | `services/admin.js`, `migrations/003_admin.sql` |
| Organisation settings: server storage on/off, default storage per person | Done | `services/admin.js`, Organisation tab |
| Cross-tenant tests for guessed IDs | Done for members, boards, handover | `tests/server/admin.test.js`, `tests/server/storage.test.js` |
| Reassign work | Done. Moves every server board a member owns to another member (with all versions); the previous owner can keep view or edit access; refused if the receiver lacks storage permission or room. Audited | `services/admin.js`, member dialog |
| Assigned boards on Create ID | Done. An admin shares boards they own (view or edit) as part of creating the ID; nothing is created if a board is refused | `services/admin.js`, Create member ID form |
| Audit export | Done. CSV with date range, formula-looking cells neutralised, scoped to the organisation, the export itself audited | `services/admin.js`, Audit log tab |
| Spreadsheets without vulnerable dependencies | Done. ExcelJS replaced by `shared/xlsx.js` (fflate + a small XML parser that refuses DOCTYPE): values, cached results, formula text with shared formulas translated, number formats, dates (1900 and 1904), bold/italic, alignment, fills, merges, widths, frozen panes, hidden sheets, zip-bomb limits. Reads a file written by ExcelJS identically (`tests/fixtures/written-by-exceljs.xlsx`) | `shared/xlsx.js`, `shared/xlsx-writer.js` |
| Google/Microsoft integration tests where configured | Not done: nothing is configured; only the fake OIDC provider is tested | |
| Google Drive / OneDrive saves | Built: narrowest permission each offers (`drive.file`, app folder), pieces that resume, kept up to date on close, a copy changed elsewhere never replaced unasked, disconnect. Tested only against stand-ins; needs the owner's own Google and Microsoft app registrations | `server/services/drives.js`, `client/src/board/Drives.jsx` |
| CAD/BIM | DXF (ASCII), IFC, STL, OBJ, GLB, glTF open on the device with measuring. DWG and Revit are refused with the way round; no Revit authoring and no accuracy inferred from a picture | `shared/dxf.js`, `client/src/model/` |

## M3 requirement checklist

| Requirement (master prompt §7, §5, §3) | Status | Where |
|---|---|---|
| Private classroom and meeting rooms, host/co-host roles | Done. Hosts need `session.run`. Audience: named classes/teams, the whole organisation, or link only. The host chooses co-hosts from the same organisation; co-hosts admit, moderate and run polls but cannot end the session | `server/services/live.js`, `server/migrations/005_live.sql`, `client/src/pages/Live.jsx` |
| Short-lived room tokens | Done. The socket at `/api/live/ws` opens only with a 60-second, single-use, HMAC-signed ticket for one person in one session, from an authorised REST call; same-origin check on upgrade | `services/live.js` |
| Signed join links | Done. 256-bit random tokens, only a keyed hash stored, one session each, 15 min to 30 days, revocable, shown once with a QR code. Member links need sign-in with the same organisation; guest links need the organisation's policy and the session's setting, and end with the session | same, Manage dialog |
| Waiting room and moderation | Done. Waiting before the start and until admitted; guests always wait; admit/deny/admit all; pause a person's chat; remove (cannot rejoin, audited); suspended members leave at the next heartbeat | same, `client/src/live/LivePanel.jsx` |
| Side chat: public messages, host announcements, moderated Q&A, polls, raise hand, pinned messages, reporting | Done. Questions reach hosts first and appear when approved; hidden messages vanish for participants; reports notify hosts and are audited (metadata only); per-person burst limit | same |
| Private chat, and turning it off between minors | Done. Off, with hosts only (default), or between participants only if the organisation allows it (off by default) | `services/live.js`, Admin → Organisation |
| Separate presenter and audience render trees; publish only the audience scene | Done for whiteboard panes. The host's page is sent as data built from an allow-list (strokes, shapes, text, images; the area being viewed), never a screen capture, so the dock, launcher, panel, chat, people, attendance and notifications cannot be in it. The audience draws it with its own read-only renderer (`AudienceStage`), which cleans everything again. Only admitted people and the host's share window receive it | `client/src/live/scene.js`, `client/src/live/AudienceStage.jsx`, `services/live.js` |
| Preview before going live | Done. Live studio and the Audience dialog draw the preview with the same renderer and the same scene the room receives | `live/Studio.jsx`, `live/ShareOut.jsx` |
| Live ink, laser pointer, reframing | Done. Ink in progress is sent about 20 times a second and replaced by the finished stroke (or the shape it snapped to) at pen-up; the laser follows the pen or mouse and hides when it leaves; zoom and pan reframe the audience view; images up to 4 MB (PNG, JPEG, WebP, GIF) are sent once. Per-connection rate limit; only hosts may publish; anything over 32 KB from anyone else closes the socket | `board/Surface.jsx`, `board/BoardScreen.jsx`, `services/live.js` |
| Clean share window; guided Discord Go Live; window sharing for Teams/Zoom/Meet | Done as a share window plus written steps. `/live/<id>/share` shows only the audience view (no controls, no cursor), is host-only, is not a person and adds no attendance. Bright Board is not connected to these apps: the host picks the window there | `live/ShareWindow.jsx`, `live/ShareOut.jsx` |
| PDF, image, spreadsheet and document panes in the audience view | Not done: only whiteboard panes are presented in this build | |
| Verified attendance: authorised join/leave, reconnects, server time | Done. One interval per admitted connection, timed by the server; reconnects and second devices add intervals that are merged per person, so time is never counted twice; open intervals end at the last heartbeat after a crash | `services/live.js`, `services/attendance.js` |
| Late and partial thresholds | Done. Organisation defaults (late after 10 min, partial below 75 %) with per-session overrides; partial is judged once the session ends; time outside the session is clipped | `services/attendance.js`, Admin → Organisation, Room rules |
| Rotating in-person QR | Done. HMAC code per 30-second step (current and previous accepted), only while live, only for people allowed in the session, once per person; a signed-out scan returns to the check-in after sign-in | `services/attendance.js`, `client/src/live/Attendance.jsx` |
| Manual corrections, audited | Done. Need a reason; keep the calculated status beside the correction; newest wins, all kept; audit records metadata only | same |
| Join, leave, duration and status; participation separate | Done. Messages, questions and poll votes are counted apart and never change the status. Nothing is inferred from a camera | same |
| Class, team, person and date-range reports; protected export | Done. Hosts see their own sessions, admins with audit permission see the organisation. CSV (UTF-8 BOM, formula-looking cells neutralised) and XLSX (values only, no formulas); every export is audited | `services/attendance.js`, `server/csv.js`, Admin → Attendance, Live → Attendance |
| Guests and public viewers | Guests are listed apart as not verified and never counted. Public stream views do not exist yet | same |
| Breakout groups | Done: even or by-hand groups, task, timer, own board and chat, call for help, visit, collect work, bring everyone back | `server/services/breakouts.js`, `client/src/live/` |
| Live captions | Done: presenter's speech to text on the device or the organisation's own speech server, personal words, corrections for everyone, to the board or a file. Tested with a stand-in recogniser only | `server/services/captions.js`, `speech.js` |
| Translation | Not done | |
| Camera, microphone, screen sharing | Done as a peer-to-peer WebRTC mesh signalled over the live socket (perfect negotiation). The server decides who may send: hosts always, participants only when the session allows "everyone", screen sharing hosts only, never guests or viewers, and never when the account's feature switch is off. It relays only sanitised signalling and tells every receiver which streams are on, so a client shows only what the server declared. Hosts can turn off a participant's mic or camera (never the main host's) | `services/live.js`, `client/src/live/media.js`, `client/src/live/MediaUI.jsx` |
| Device selector, permission checks, mic level, test sound, mute, camera switch, screen preview, echo suppression, low bandwidth, reconnection, audio-only fallback | Done. Choose mic, camera and speaker (where the browser allows it); a blocked or missing camera shows the reason and the rest keeps working; echo cancellation, noise suppression and auto gain are requested; "Low bandwidth" lowers the video bitrates for that person; "Audio only" stops receiving video; after the socket reconnects, the device re-announces what it sends and peer connections are rebuilt (covered by code, not by the browser test). A screen is shown to the host as a preview before it is shared, and Bright Board's own tab is excluded from the picker | same |
| STUN/TURN | `BB_STUN_URLS`, `BB_TURN_URLS`, `BB_TURN_SECRET` (coturn `use-auth-secret`, short-lived HMAC credentials per connection, `BB_TURN_TTL_SECONDS`). None is configured by default, so without a TURN server only devices that can reach each other directly connect | `server/config.js`, `services/live.js` |
| Recording: consent, persistent indicator for everyone, pause/resume/stop, post-session review | Done for local recording by a host or co-host (`media.record` permission and the organisation's switch). The host confirms a consent list (what is and is never recorded); everyone in the room sees "Recording" or "Recording paused" and a notice; recording stops if the host leaves for more than 30 s or the session ends. Stop opens a review with a player, length, size, Save to session, Download and Delete | `services/live.js`, `client/src/live/Recording.jsx` |
| What a recording can contain | Only the audience view: the audience scene drawn by the audience renderer (or the shared screen) plus camera tiles that are on, and the mixed voices. Admin controls, private notes, chat (public or private), people, attendance, answer keys and notifications are not drawn into it, because the recording is composed from the audience scene, not the screen | `client/src/live/recorder.js` |
| Crash-tolerant local recording, storage checks, finalisation | Done. 1-second chunks are written to IndexedDB as they arrive; recording needs about 300 MB free to start and stops below 100 MB (checked every 15 s); after a crash or reload the next visit offers to recover the recording from its chunks | same |
| Saved recordings | Upload is streamed and checked server-side (WebM/MP4 signature, size limit `BB_MAX_RECORDING_MB`, organisation quota `BB_RECORDING_QUOTA_MB`), idempotent per device recording, private by default, range requests for playback, deletion removes the file and turns off its links; all audited | `server/services/recordings.js`, `server/migrations/006_recordings.sql` |
| Delivery: secure expiring links, QR, OS share sheet, WhatsApp, email | Done for recordings. Before sending, a preview shows the audience, what is shared, the permissions and the expiry. Links are 256-bit, only a keyed hash is stored, 1 hour to 30 days, revocable, view counts shown; "Anyone with the link" is off unless the organisation turns on share links, otherwise only invited signed-in members can open them. Download is off unless chosen. Sharing uses the OS share sheet where available, a QR code, a WhatsApp compose link the user sends themselves (wa.me), and a mailto compose. "Email the invited people" sends one message per person through the configured mail transport (capture in development), tracks queued/sent/failed with Retry failed, never sends the same link twice to one person, and never lists recipients to each other or stores addresses in the audit. The dialog says downloaded copies cannot be recalled | `services/recordings.js`, `client/src/live/Delivery.jsx`, `client/src/live/Replay.jsx` |
| WhatsApp Business templates, notes and homework delivery, broadcast | Not done. WhatsApp is compose-only (no Business API account). Only recordings are delivered. YouTube RTMPS (the guide points to an encoder the host controls, such as OBS) and an SFU such as LiveKit are not integrated | |

## M4 requirement checklist

| Requirement (master prompt §10, §11) | Status | Where |
|---|---|---|
| Self-hosted inference, no paid provider, documented local adapter with a working self-hosted path | Built: `astra-service/` runs a GGUF model with llama.cpp through node-llama-cpp (prebuilt CPU binary loads on this machine), with JSON-schema grammar; llama.cpp's `llama-server` also works. Bright Board talks to either over the chat-completions shape. **Not yet run with a real model**: no model file could be downloaded here (huggingface.co is not reachable from this environment) | `astra-service/server.js`, `server/astra/provider.js`, `docs/ASTRA.md` |
| Local, LAN and cloud status made clear | Done. The address decides the label ("On this Bright Board server", "On your organisation's network", "On a cloud server"), shown in the panel and on Admin. A cloud address is refused unless the server allows it and the organisation turns it on | `server/astra/provider.js`, `client/src/astra/AstraPanel.jsx`, `pages/Admin.jsx` |
| Scopes, shown before a request | Done for selection, page, pane, whole board, library, web and Bright Board help. "Astra reads: …" is shown above the prompt | `client/src/astra/extract.js` |
| Reads boards, PDFs, documents and workbooks | Done for typed board text, PDF text (first 40 pages in the browser, 300 for the library), document sections (first 60) and workbook rows with cell ranges | same, `server/astra/ingest.js` |
| Handwriting, pictures and scans | Done on demand: **Read …** runs Tesseract (tesseract.js 7, English + Hindi) in the browser with the engine and data served by Bright Board; the text is a draft the person corrects and approves before Astra reads it, kept for the session only. Pen block capitals and printed text in a picture were read correctly in the browser test. Cursive, mixed-language, formula and real-pen accuracy is **not measured**; scanned PDF pages are not covered by a browser test | `client/src/astra/ocr.js`, `client/src/astra/OcrItem.jsx` |
| Library of approved content | Done: the owner adds an organisation-saved board; the server extracts and indexes it (SQLite FTS5 + BM25, Devanagari-aware), re-indexes new versions, removes deleted ones, and filters results at query time by who can open each board; admins can turn it off. No embeddings | `server/services/library.js`, `client/src/astra/LibraryBar.jsx` |
| Commands | Done: Ask, Explain, Summarise, Simplify, Translate, Quiz, Diagram, Find. Research and Lesson plan are shown disabled | `shared/astra/registry.js` |
| Hindi, English, Hinglish | Answer language is chosen per request and sent to the model; retrieval tokenises Devanagari. Quality depends on the model and has not been measured | `shared/astra/retrieval.js` |
| Never change names, formulas or technical values silently | Instructed in the system prompt and checked by `keep` expectations in the benchmark (e.g. "n₁ sin θ₁ = n₂ sin θ₂", "₹3,30,000"). Not enforced in code | `server/services/astra.js`, `eval/astra/fixtures.js` |
| Schema-validated tool registry, server-side checks | Done: insert_text, insert_source_card, show_file_page, create_quiz, draw_diagram. The reply schema is narrowed per request (only the citation ids and panes that exist); the server validates every action again against its schema, the pane type and page count; content sizes are capped; coordinates are computed by the client inside the page frame | `shared/astra/registry.js`, `server/astra/schema.js` |
| Preview or undo; approval for risky actions | Done. Every board change is previewed and needs Add; Undo removes it as one step. Astra has no tool that sends, records, broadcasts, deletes or grants access | `client/src/astra/AstraPanel.jsx`, `client/src/astra/place.js` |
| Retrieved content is untrusted | Done. Sources are fenced and the model is told not to follow them; citations outside the given ids are removed; links not present in a source are replaced with "[link removed]"; the benchmark has 10 injection scenarios (not yet run with a model) | `server/services/astra.js` |
| Never fabricate a search or a link | Find is a real keyword search over the scope; links are checked as above. Web answers come only from a real grounded call; without one the panel says lookup was unavailable and offers a plain Google link | same, `server/astra/web.js` |
| Product knowledge base from the registry and manual | Done: "Bright Board help" scope searches `docs/astra-manual.md` plus the command and tool registry, with a version hash | `docs/astra-manual.md` |
| Permissions and organisation policy | Done. `ai.use` (teacher, host, editor, admin); organisation switches for Astra and for a cloud model; requests are rate limited and audited with counts only (no prompt, source or answer text) | `server/services/astra.js`, `server/services/admin.js` |
| 200 reviewed scenarios, 40+ failure/permission cases, runner before training | 208 scenarios with 55 failure/permission cases and the runner are built. The scenarios are **drafted by the developer and not reviewed by subject experts**. No model has been trained, and nothing claims one has | `eval/astra/`, `scripts/astra-eval.js` |
| Zero unauthorised access, zero invented links, ≥98% supported actions before automatic low-risk commands | The runner measures all three and prints the verdict. No automatic commands exist; the bar has not been measured against a model | same |
| Web search via Google grounding (opt-in) or an "Open Google Search" link | Built: Gemini API `generateContent` with the `googleSearch` tool, server-side key, organisation opt-in (off by default), daily cap per organisation, timeout and token cap. The query is cleaned on the server (emails, links, money, phone and account numbers, organisation names and member IDs), shown, editable and approved before it is sent, and checked again. Answers show [wN] citations, title, publisher, exact URL (redirects resolved only to public HTTPS), retrieval time, and Google's suggestions in a sandboxed frame; nothing is stored and the audit holds no query. **Tested only against a fake Google endpoint; no real call was made. Google's display, attribution, retention and billing rules could not be read from this environment and must be checked before turning it on** | `server/astra/web.js`, `client/src/astra/WebResearch.jsx`, `docs/ASTRA.md` |
| Prepare the next session | Done. After a session ends its hosts review it: unanswered questions, poll results and attendance come from the server; covered topics, homework, gaps and course outline (classes) or summary, decisions and actions (meetings) are written by the host or drafted by Astra with a citation for every item. Owners and due dates are never invented: kept only when a participant or an exact date is in the cited source, otherwise left for a person. An approved review starts a draft for the next session in the series (linked to the schedule, changeable): objectives, timed plan, revision, examples, diagram, quiz with private answer key and homework, or objectives, briefing and an agenda that follows up open items. Each section is edited, approved, skipped or regenerated on its own; overrunning plans are refused; drafts are private until approved, then readable by the next session's hosts; approved sections become board pages with Undo. One job per section in a restart-safe queue, so a reconnect does not duplicate work | `server/services/prep.js`, `client/src/pages/Prepare.jsx` |
| Scientific calculator, verified symbolic calculations (§10) | Done. An own engine over a reduced mathjs parser (arithmetic only: no code, assignment or property access) keeps fractions exact and says when a value is rounded. Solves linear, quadratic and factorable polynomial equations, equations with letters underneath, up to six linear equations together and simple rearranging; other equations get a numerical search that is labelled as one. Every answer is put back into the original. Expand, factorise, differentiate | `shared/maths.js`, `client/src/maths/MathsPanel.jsx` |
| Check working | Done. Marks typeset lines in place, green tick or red underline on the first wrong line only; later lines that merely follow from it are not marked wrong. "Checked exactly" and "Tested with numbers, not a proof" are told apart | `shared/maths.js`, `client/src/maths/work.js` |
| Maths typesetting | Done. Typed maths or LaTeX (MathJax base + ams, as vector paths), editable afterwards, in exports and the audience view | `client/src/maths/typeset.js`, `render.js` |
| Maths handwriting | Rough. The page's ink is read on the device as a draft with its confidence, to correct before use; the ink is never changed. Only one simple line has been tested, drawn by script; powers, fractions and real pens are not measured | `client/src/astra/ocr.js` |
| Graphing | Done. Up to six formulas, key points, degree and π axes. Letters become sliders on the board that bend the curve live, also for the audience, in one Undo | `client/src/maths/GraphScrub.jsx`, `render.js` |
| Ruler, compass, protractor, grids, geometry | Done. Draw along the ruler to the millimetre, arcs and circles with the compass, angles to the degree; points catch on ends and crossings, lengths and angles can be written in. Graph (cm), squared and isometric paper. Centimetres are the board's own, not the screen's | `shared/geometry.js`, `client/src/maths/Instruments.jsx` |
| Astra: verify, solve, graph | Done without a model: the maths engine answers from the prompt or the scope, with preview, Add and Undo | `client/src/astra/mathsAsk.js`, `MathsItem.jsx` |
| Corporate and lesson templates | Done: Kanban, SWOT, timeline, agenda, decisions, org chart, retrospective, effort and impact, RACI, retail launch, training plan, sales pipeline, mind map, brainstorm, process map and eight lesson ones; cards with owner, due date, status and votes; Actions list with CSV; timer | `shared/templates.js`, `shared/cards.js`, `client/src/board/Blocks.jsx` |
| PowerPoint files | Done: text, pictures, tables, charts and shapes drawn page by page, with ink per slide. No animations, video or SmartArt redraw; a note says what was left out | `shared/pptx.js` |
| 3D models and simulations | Done: built-in library with labels and quiz, cut, apart, measure, comments; lenses and mirrors, refraction, prism, pendulum, projectile, waves, Ohm's law. Physics is unit-tested; no subject expert has reviewed them | `client/src/model/`, `shared/sims.js` |
| Voice typing | Done: English, Hindi, Hinglish, personal words, always reviewed. Real microphones not tested | `client/src/voice/` |
| LMS and business systems | Done: OneRoster 1.1/1.2 and Moodle class lists with a preview, signed webhooks, read-only report keys, calendar feeds. No marks written, no LTI launch, no named ERP. Tested only against stand-ins | `server/services/connectors.js` |

## Claude edition

The same board, built by `npm run build:claude` into `client/dist-claude/` (80 files, about 29 MB) and
kept as a private claude.ai artifact named "Bright Board". There is no Bright Board server behind it:
`client/src/claude/bridge.js` answers the app's own requests inside the page and says so when
something needs the server.

| Part | How it works there |
|---|---|
| Who can open it | Only its owner, until they share it from claude.ai. Each person's boards are under `data/users/<their id>/`, which others who open the page cannot read |
| Boards | On the device first, then in the page's private storage in parts. Originals once each. Up to six versions about ten minutes apart, restore, conflict keeps both. 15 MB a file, 60 MB in all |
| Astra | Claude answers on the viewer's own Claude plan after they allow it. Same prompt, citation and action checks as the server (`shared/astra/ask.js`). A scope that fits is sent whole |
| Web lookup | The same cleaned, approved query; Claude's web search; only links the search returned are kept |
| Voice | Claude's dictation and reading aloud where the viewer has them; the button is hidden otherwise |
| Files | Saved through Claude's own prompt; a board copy ends in `.brightboard.zip` |
| Not there | Live classes, groups, captions for a class, attendance, recording, people and permissions, library search, session reviews, Drive and OneDrive, class lists, webhooks |

Not yet seen: a real Claude answer, web search, dictation or reading aloud inside the published
page; those ran only against stand-ins.

## M5 packaging

`docs/setup.md` is the guide for the people who install it; it goes inside the Windows package.

| Part | Status | Where |
|---|---|---|
| Tablets and big screens only | Done. A phone gets a message in place of the board, and still joins live classes, checks in, watches recordings and opens Admin. A screen is a phone when its short side is under 600 and it calls itself mobile, except 16:9 screens from 500 up, which are panels | `client/src/lib/phone.js`, `pages/BigScreen.jsx` |
| Edition with no account | Done. `npm run build:device`; the Claude edition's bridge without Claude. Boards stay on the device | `client/device/`, `client/alone.js`, `client/src/claude/bridge.js` |
| Windows installer | Done, unsigned. For one person, no administrator; Node 22.24.0 inside, checked against nodejs.org's hash; opens in an Edge window with its own profile; listens on this computer only until told otherwise; updates over an open one; the uninstaller keeps boards unless told twice | `desktop/` |
| Android package | Done, signed with a test key only. Android 11+, made for 16, no Google services; an app bundle for Google Play as well (`docs/google-play.md`); pages inside the app; saves into Downloads; camera and microphone only for Bright Board; https servers only | `android/` |
| First-run setup | Done. On the computer itself, with a one-time key from the launcher, once; the owner then turns on two-step verification | `services/accounts.js` `setUp`, `pages/Welcome.jsx` |
| A server without mail | Done. `BB_MAIL_TRANSPORT=none`: activation secrets by hand, no email sign-in | `server/mail.js` |
| HTTPS without a proxy | Done. `BB_TLS_CERT` and `BB_TLS_KEY`, or `BB_TLS_PFX` | `server/app.js` |
| Backup and restore | Done. While the server runs; SHA-256 for every file; the secret is left out; a restore checks everything first and moves the old data aside. The database is copied before an update changes it (last five) | `server/backup.js`, `server/cli/backup.js`, `server/db.js` |
| Licence notices | Done. Made from the installed packages; the build stops if one declares no licence | `scripts/notices.js` |

## M5 administration, privacy, load and contract

| Part | Status | Where |
|---|---|---|
| Accessibility | Done by rule and by keyboard; no person who relies on assistive technology has tried it | `docs/accessibility.md` |
| Load | Done on one machine, people and server together. 300 people in one class, 340 signing in at once | `scripts/load.js`, `npm run test:load` |
| Privacy | Done: what is kept, a person's own copy, limits, a notice, erasing with what it does not reach, clean-up within the hour. No legal review | `docs/privacy.md`, `docs/data-map.md`, `services/privacy.js` |
| Licence | Done: signed, checked without calling anywhere, 30 days' grace, nobody is ever kept from their own work; people and storage limits; optional reminders. No payment provider | `services/licence.js`, `scripts/licence.js` |
| Fleet | Done for one server with many organisations: counts, licences, pause and resume, with no way to read content. Many separate servers are not gathered in one place | `services/operator.js`, `/operator` |
| Server check | Done: space, backup, mail, faults; a file for support with no names in it | `services/diagnostics.js` |
| Branding | The organisation's name and logo | Admin, Organisation |
| API contract and roles | Done, made from one list that a test compares with the server's real routes; every route is called as people who should be refused | `server/api-map.js`, `docs/openapi.json`, `docs/roles.md` |

Things to know:

- Android does not stop a phone from installing the file by hand; only a store does. On a phone the
  app opens to a message and nothing else.
- An Android app can be updated only by one signed with the same key. The test build has to be
  removed before the real one is installed, which removes its boards unless Android is told to keep
  them: save them first.
- Android's WebView has no screen sharing, speech recognition or reading aloud, and Google refuses its
  sign-in there, so the app signs in with email or an organisation ID.
- Wine is not Windows and Robolectric's WebView shows no pages. Nothing here has run on a real
  Windows computer, tablet or panel.

## Commands

```bash
cd bright-board && npm install
```

```bash
npm run build
```

```bash
npm test
```

```bash
npm run e2e
```

```bash
npm run demo
```

```bash
npm run package:windows
```

```bash
npm run package:android
```

```bash
npm run package:server
```

These write to `packages/` (not committed). `npm run test:server` tries the server file on clean Ubuntu systems in containers; it needs docker, pebble and
rclone, see the first lines of `kit/test.js`. Windows needs `makensis`; Android needs a JDK and an
Android SDK, or the tools named in `android/build.js`. `npm run test:windows` (needs Wine) and
`npm run test:android` (needs Robolectric, see `android/test.js`) check what was built.
`npm run e2e:access` is every browser suite with the accessibility rules; `npm run test:load` is the
load test; `npm run api-docs` writes the contract, role tables and data map; `npm run licence` makes
keys and licences (BrainADZ Live only, see `docs/setup.md`).
Signing keys come from outside: `BB_SIGN` for Windows, `BB_KEYSTORE` for Android.

`npm run dev` runs the API with `--watch` and Vite on http://localhost:5180.
`npm run bootstrap-admin -- --org-code <code> --org-name "<name>" --name "<owner>" --email <owner email>`
creates an organisation and its owner invitation in `BB_DATA_DIR`.
`npm run reset-owner-mfa -- --org-code <code> --member-id <owner ID> --confirm`
clears the primary owner's two-step verification after an out-of-band identity
check; it signs them out everywhere and is audited.
Astra (see `docs/ASTRA.md`): `npm run astra:service` with `ASTRA_MODEL=<file.gguf>`
starts the self-hosted model service on 127.0.0.1:4200 (after
`npm --prefix astra-service install`); set `BB_ASTRA_URL=http://127.0.0.1:4200` for
Bright Board. `npm run astra:eval` runs the benchmark (only the no-model scenarios
without `BB_ASTRA_URL`); `npm run astra:scenarios` rebuilds `eval/astra/scenarios.json`.

`npm run samples` regenerates the sample workbook, Word, EPUB and Markdown files
(the workbook with `shared/xlsx-writer.js`).

Live rooms use WebSockets on the same port (`/api/live/ws`; the Vite dev proxy
forwards them). `BB_LIVE_HEARTBEAT_MS` (default 15000) sets how often sockets
are checked; attendance ends at the last answered check.

Storage settings: `BB_STORAGE_QUOTA_MB` (default 1024 MB per person) and
`BB_MAX_PACKAGE_MB` (default 200 MB per upload). Blobs live under
`BB_DATA_DIR/blobs/<tenant>/`.

Configuration (environment, see `server/config.js`): `BB_ENV`, `BB_PORT`,
`BB_PUBLIC_URL`, `BB_DATA_DIR`, `BB_SECRET`, `BB_MAIL_TRANSPORT`, and the
optional OIDC client settings. Without `BB_SECRET` in development a random
secret is used per process, so MFA secrets and sessions don't survive a
restart. `npm run demo` keeps a persistent secret in `data/demo/.secret`
(gitignored).

## Evidence (last run 2026-12-24)

- 0.24.0, `npm test`: 390 tests, all pass. All 37 browser suites pass under the accessibility check: 958 screen states, no rule broken, no target under 48 px. One of them (`m4-files`, a
  PowerPoint file not open within 15 s) failed in the full run, while the unit tests ran at the same time, and passed twice on its own.
- 0.23.0, `npm test`: 389 tests, all pass (3 new). All 36 browser suites pass, the last full run under the accessibility check; after it two small faults that run found were
  corrected (the toolbar could be put under My boards; the menu of activity kinds was not announced as a menu) and the ten suites that use those parts were run again. 855 screen
  states, no rule broken, no target under 48 px. Packages built as 0.23.0: Windows 14/14 under Wine, Android 42/42 (Robolectric), server kit 44/44 steps on clean Ubuntu
  24.04 and 26.04.
- 0.22.0, `npm test`: 386 tests, all pass (5 new). All 36 browser suites pass; `e2e/m9-shapes.js` 8/8 is new. Accessibility: 865 screen states, no rule broken, no target
  under 48 px; in that run `m5-writers` failed once while the packages were being built beside it, and passed 26/26 in the three runs around it, one of them
  under the same accessibility check. Packages built as 0.22.0: Windows 14/14 under Wine, Android 42/42 (Robolectric), server kit 44/44 steps on clean Ubuntu 24.04 and 26.04.
- 0.21.0, `npm test`: 381 tests, 381 pass. All 35 browser suites pass; `e2e/m9-icons.js` 8/8 is new. Accessibility: 809 screen states, no rule
  broken, no target under 48 px. The Windows, Android, Google Play and
  server packages were built again as 0.21.0 and hold the new icons: Windows 14/14 under Wine, Android 42/42 (Robolectric), server kit 44/44 steps on clean Ubuntu 24.04 and 26.04.
- 0.20.0, `npm test`: 381 tests, 381 pass (16 new: a restored server and its devices, backups that send only what is new, the kit's settings, warnings and
  questions). All 34 browser suites pass; `e2e/m8-restore.js` 8/8 is new. Windows 14/14 under Wine. Accessibility was not run again: only wording on the
  welcome page changed.
- `kit/test.js` on clean Ubuntu 24.04 and 26.04 with systemd, 18 different steps on each, all pass: damaged file and used port refused; set up in about 30
  seconds with Ubuntu's own updater running and the remote login on another port; https, firewall, file rights, a password of odd signs, encrypted mail; 6.7 MB
  sent for a new 6 MB picture and nothing the second time, nothing readable in the storage; a killed and a hung program started again; one email for a full
  disk and one when it is over; back by itself after a restart; an update that cannot start, one that fails on the real server, a good one, and undo; a lost
  server rebuilt from its backup with people still signed in and later work sent back up; nothing private in the log. One set-up was also typed by hand.
- 0.19.0, `npm test`: 365 tests, 365 pass (20 new: maths activities, class tools, games, files stored once, saves from before 0.19). All 33 browser suites
  pass; accessibility: 748 screen states, no rule broken, no target under 48 px. `e2e/m7-class.js` 17/17 is new. After that run two small looks (where
  group notes land, a struck-out answer) were changed and `m7-class`, `m6-simple` and `m5-claude` run again.
- 0.18.0, `npm test`: 345 tests, 345 pass (8 new, for text: what may be stored, editing, line breaks, a package and a live class). All 32 browser suites pass,
  with `e2e/m6-text.js` new, 10/10: the way back, formatting, lists, Hindi composed by a keyboard, Google and Move, a book page, work with no internet and the
  boards sent by themselves afterwards, and the offer of the cloud. 673 states checked for accessibility, targets of 48 px or more; the one rule broken (a bar over the
  zoom buttons) was put right and the suites concerned checked again. The counts by suite below are from 0.17.0.
- `npm test` at 0.17.0: 337 tests, 337 pass. `e2e/m6-science.js` 8/8 (the shelf, a titration, a precipitate, the periodic table, a small tablet), `e2e/m6-assignments.js` 21/21 (a teacher and three students: given from the board, done, handed in, marked in red and returned; another try; a PDF marked by part; no connection; another device; a narrow window; a keyboard), `e2e/m6-week.js` 16/16 (the week: a tap, a mouse, a finger, a keyboard, two displays, no connection, a live session, one day in a narrow window), `e2e/m6-simple.js` 13/13 (the clean board and B), `e2e/m6-lessons.js` 18/18 (plan, teach, a reload, no
  connection, two displays, agendas), `e2e/m5-clip.js` 11/11. `e2e/m5-phone.js` 7/7, `e2e/m5-windows.js` 14/14 under Wine 9 and `android/test.js` 42 also passed on the 0.18.0 packages,
  `android/test.js` 42 (14 checks on Android 11, 15 and 16). Every browser suite passed on this build: m1-flow 25, m2-admin 11,
  m2-documents 12, m2-drives 8, m2-sync 9, m3-attendance 13, m3-groups 10, m3-live 13, m3-media 13,
  m3-stage 14, m4-astra 9, m4-connect 7, m4-files 9, m4-maths 13, m4-prepare 9, m4-research 8,
  m4-sims 9, m4-templates 9, m5-claude 16, m5-keyboard 8, m5-start 8 (the start page), m5-board 8 (the offer on a new board, dark boards keep the stored ink, pages, pen settings, resizing with a fingertip), m5-writers 26 (a lesson without an account, two and four writers, a pinch, palms, two pens, the rubber
  end, a page turned while writing, places with their own colour, eraser and undo), m5-privacy 9 (licence, logo, limits, erasing,
  a member's copy, the operator page, a paused organisation, switches for one person). Earlier detail (13 maths engine tests, 4 geometry tests,
  maths in the audience scene; 8 preparation tests with a scripted model:
  facts from the session, only hosts see a review, a drafted item without a
  source is left out, no student names sent, two asks make one job, outline
  progress, sections drafted with citations, an overrunning plan refused,
  privacy until approval then co-host read-only, meeting owners and dates kept
  only when a participant or exact date is in the cited source, agenda limited
  to open items, a job resumed after a restart, everything by hand without a
  model; 5 library tests: indexing PDF, Word and
  workbook panes, owner-only add, grant and revoke, another organisation and a
  student see nothing, new versions re-indexed, removal and deletion, Hindi
  search; 5 web tests against a fake Google endpoint: the query cleaner, nothing
  sent while the organisation switch is off, the exact request, citations,
  invented link removed, private redirect target refused, audit without the
  query, quota and daily cap, no key; 8 Astra tests with a scripted local
  model server: retrieval, locality and cloud refusal, permissions and the
  organisation switch, request validation, search and help without a model,
  citation and link checks with the schema narrowed to real ids, action
  checks, no-model fallback, audit holds counts only; plus accounts incl. TOTP replay, OIDC with a fake
  provider, organisation storage, admin incl. reassignment, assigned boards and
  audit export, live rooms, attendance, the audience stage and scene cleaning,
  media signalling and permissions, TURN credentials, recording rules, recording
  upload/links/email/delete, documents, XLSX reader, layouts, package, shapes).
- Accessibility rules over every browser suite: 683 states, 0 rules broken (one label was put right after the full run, and its suite run again), no touch target under 48.
  The older suites run with the full toolbar on; the three m6 suites with the clean board.
- `npm run test:load`, 300 students and 40 teachers against one server on the same 4-core machine:
  nobody refused; sign-in 227 ms in the middle and 502 ms at the 95th percentile with 340 at once;
  ink reaches 300 screens in 5 ms at the 95th percentile, 54 ms while 40 boards of 2 MB are saved;
  chat 7 ms; all 300 in the attendance report; the server stays under 200 MB.
- The API contract: 148 addresses, equal to the server's own routes; each called signed out, as a
  member, as an administrator without a two-step code, and by roles without the permission.
- `npm audit`: 0 vulnerabilities in the app (with tesseract.js added) and in `astra-service/` (tar is
  pinned to 8.1.12 there through an override; exceljs removed; Vite bumped to 6.4.6 for
  the dev-server advisories).
- `npm run build`: succeeds. pdf.js, mammoth and the EPUB reader are split and
  loaded on demand; the 940 KB ExcelJS chunk is gone. The maths engine (398 KB)
  and typesetting (1.6 MB, 586 KB compressed) load only when maths is used.
- `npm run e2e` runs twelve browser checks against in-process servers with
  capture mail; screenshots and results go to `e2e/output/` (gitignored):
  - `e2e/m1-flow.js`: 25/25 (bootstrap to offline reopen, including the
    sample XLSX opened with the new reader and its total verified).
  - `e2e/m2-sync.js`: 9/9 (laptop and panel save the same board, conflict
    keeps both, versions and restore).
  - `e2e/m2-documents.js`: 12/12 (Word, EPUB, Markdown, protected EPUB
    refused, a 1,500-chapter conversion cancelled, layouts, swap and lock,
    package round trip).
  - `e2e/m2-admin.js` (member edit, device sign-out, new activation
    secret, settings, board sharing at Create ID, moving boards, handover with
    single-use re-verification on both sides, audit CSV download, live policy,
    empty attendance tab): 11/11.
  - `e2e/m3-live.js`: 13/13 (schedule for 7A with a member link and QR, 7B
    cannot see or open it, early waiting, Live studio preview and start,
    admission, chat, announcement, approved question, poll, raised hand,
    member link join, removal blocks return, guest by name, dropped socket
    reconnects with a new attendance interval, end closes everything, dock
    fits beside the panel at 1366 px).
  - `e2e/m3-attendance.js`: 13/13 (one student joins online, one checks in
    on a phone with the rotating code and again shows "already checked in", a
    wrong code is refused, a signed-out student scans, signs in and lands
    checked in, the live register, late and partial after the session,
    correction with a reason, CSV and Excel downloads, the date-range report
    filtered to one person, students refused the register).
  - `e2e/m3-stage.js`: 13/13 (Studio preview through the audience renderer,
    a waiting student sees nothing, the admitted student's room draws the
    page, ink appears while the pen is still down and is not doubled after
    pen-up, board text arrives while a private message stays out of the
    stage, laser pointer shows and hides, zoom reframes, an image is sent,
    Audience dialog with app guides, share window with no controls, no extra
    person or attendance, end clears every view).
  - `e2e/m3-media.js`: 13/13 with Chromium's fake camera and microphone
    (`--use-fake-device-for-media-stream`): the teacher's camera and mic reach
    a student peer to peer and the student's reach the teacher; the host turns
    a student's camera off; a blocked camera (simulated with a
    `NotAllowedError`, since headless Chromium shows no real prompt) is
    explained and the mic still works; device dialog with level meter and test
    sound; a screen is previewed then shared and stopped; consent, the
    indicator for every student, a private message sent during recording is
    absent from what is recorded; pause and resume; the recorded WebM decodes
    to a 1280×720 frame showing the board and its ink; saved; share preview
    ("7A (2 with email)"), link, QR and WhatsApp compose; two capture emails
    to the two students; a student watches through the link, download stays
    off; revocation blocks it; an interrupted recording is recovered.
  - `e2e/m4-astra.js`: 9/9 with a scripted model server (fixed replies, not a
    language model): the panel shows where the model runs and the scope; Find
    cites passages and Show opens their page; an answer with two citations
    has its invented link removed and an impossible page action dropped;
    Add puts an editable text card on the board and Undo removes it; a quiz
    page is added without its answer key; a diagram page of boxes and arrows;
    a selection becomes the scope; a student has no Astra button; an
    organisation that turned Astra off is told so.
  - `e2e/m4-research.js`: 8/8 with a fake Google endpoint: a board with a
    textbook PDF saved to the organisation and added to the library; Find from
    another board cites "Physics textbook.pdf · page 2" and Open goes there; a
    colleague without access finds nothing; Web leaves a person's name out of
    the query and, with lookup off, offers only the Google link; with lookup on,
    an approved query returns a cited answer, a source becomes a reference card
    and Undo removes it; text in a picture is read on the device (about 1 s),
    approved and then cited by Find as "(recognised text, checked)"; block
    capitals "FILM" drawn with the pen are read as "FILM".
  - `e2e/m4-maths.js`: 13/13, no model: 1/3 + 1/6 stays 1/2 and Ans works; a
    quadratic is solved, checked and put on the board; working is marked in
    place; a graph's letter slides and one Undo takes it back; a perpendicular
    bisector is built with ruler and compass and its ends match the exact
    crossings; a 60° angle; handwriting as a draft; Astra solve, check and
    graph; PNG export; the audience sees the graph move but no instruments;
    tools do not overlap at five widths from 1440 to 390 px; offline reload.
  - `e2e/m4-prepare.js`: 8/8 with a scripted model: a class taught from a
    board ends; Live sessions offers its review with the unanswered question
    and poll; Astra's draft cites "Whiteboard · page 1" and the prompt holds no
    student name; the outline is added and ticked and the review approved; the
    next Optics 10A session is suggested and all seven sections are written
    with citations (the plan as 0–8, 8–28, 28–38 min, the quiz key marked); the
    homework is rewritten, examples skipped, the rest and the draft approved;
    approved sections are added to a new board linked to the next session as
    pages with Undo and no answer key on the page; the next class shows "Lesson
    ready"; a student cannot open the review or the draft.
- `npm run astra:eval` without a model: 55/55 run (25 search, 30
  permission/invalid requests), 153 skipped because they need a model;
  unauthorised access 0. No real model has been evaluated yet.

These are fake-provider and local tests. No real Google, Microsoft, Drive,
OneDrive, mail, TURN or WhatsApp service was called, no real camera was used,
no language model has answered an Astra request yet, and no request has been
sent to Google.

## Compatibility matrix

| Target | Status |
|---|---|
| Chromium desktop (Windows 11 laptop / OPS class) | Tested in headless Chromium at 1366×768, 1920×1080, 3840×2160 |
| Windows 10 and 11, 64-bit | Installer tested under Wine only |
| Android 11+ tablet or panel | Package built and its code run in Robolectric; pages tested in Chromium with a tablet's size and touch. No device test |
| Phones | Not supported for the board, by design; joining a live class is |
| Firefox, Safari | Not tested |
| Physical pen latency, 60 Hz ink | Not measured; needs hardware |

### Files by extension

| Extension | What happens |
|---|---|
| png jpg jpeg webp gif svg | Opens; measured only after its scale is set |
| pdf | Opens; password-protected files are refused with a reason |
| pptx | Opens as drawn slides; animations, video and SmartArt are not reproduced |
| docx, epub, md, txt | Opens as sanitised reading pages; DRM books refused |
| xlsx xlsm csv tsv | Opens with saved values; nothing recalculated, macros never run |
| dxf | ASCII DXF opens to scale with layers; binary DXF refused |
| ifc | Opens with storeys, properties, cut and measuring |
| stl obj glb gltf | Opens at its size; glTF with separate files refused |
| brightboard, brightboard.zip | Opens after every checksum matches |
| ppt pps odp key doc odt xls ods | Refused, with what to save it as |
| dwg rvt rfa step stp skp fbx 3ds | Refused, with what to export |

## Licences

three: MIT. web-ifc: MPL-2.0 (used unmodified).

Manrope and Caveat: SIL OFL 1.1. mathjs and mathjax-full (with its
speech-rule-engine, mj-context-menu and mhchemparser): Apache-2.0. pdfjs-dist: Apache-2.0. nodemailer: MIT-0.
mammoth: BSD-2-Clause. tesseract.js and tesseract.js-core: Apache-2.0;
@tesseract.js-data/eng and /hin: MIT (Tesseract `4.0.0_best_int` data,
Apache-2.0 upstream). node-llama-cpp (Astra service only): MIT; model weights are
chosen and downloaded by the operator under their own licence. dompurify: MPL-2.0 OR Apache-2.0. marked,
express, fflate, jose, perfect-freehand, qrcode, react, react-dom, ws, vite,
@vitejs/plugin-react: MIT. The BR mark and icons come from
`reference/Assets/` (BrainADZ Live).

## Known gaps

- Two people writing at once, palms and the rubber end of a pen are tested with made-up touches and
  pens only. The distances that tell a second person from a second finger (10 inches for a pinch, 7 for a
  palm, `shared/touch.js`) are not tuned on a real panel. Outside Together, writers share one tool and
  colour, two people closer than that cannot both write by touch, and a two-handed zoom on a big panel
  draws. In Together a colour belongs to a place on the whiteboard, since a panel cannot tell whose hand it is; it is
  for whiteboards, not for PDFs and pictures. On a panel that
  reports its pen as touch, a palm that lands before the pen is still taken for a pinch.
- Never tried against the real service: Google and Microsoft sign-in, Google
  Drive, OneDrive, OneRoster and Moodle servers, webhooks to a real system, a
  speech server, a real microphone.
- DOC, ODT, PPT, ODP, XLS, ODS, DWG, RVT and STEP are refused with a reason.
- The built-in 3D models, simulations and lesson templates have not been
  reviewed by a subject expert.
- The Claude edition has not been seen giving a real Claude answer yet, and
  leaves out everything that needs a server.
- Conflicts keep both copies; there is no automatic merge of strokes.
- Cancel can't interrupt a Word conversion that is already running inside
  mammoth; it finishes in the background and the result is thrown away.
- The XLSX reader shows formulas and saved values only; it does not
  recalculate (by design) and ignores conditional formats, charts, images and
  comments.
- Shape correction thresholds were tuned on synthetic strokes; they need real
  pen samples from the target panels.
- PDF panes have no text layer (no text selection or search yet).
- PNG/SVG export covers whiteboard pages only, not PDF page images.
- Chromium logs a CSP report when DOMPurify's parser meets inline `onclick` in
  an EPUB chapter. Nothing runs: the handler is stripped and the CSP blocks
  inline script anyway.
- The demo's MFA step needs an authenticator app (or `oathtool --totp -b`).
- The Windows and Android packages are unsigned test builds and have not run on real hardware.
- The server kit has not run on a real host. Its certificate came from a test authority, its mail went to a local catcher and its backup to local S3
  storage. Whether E2E Networks' storage works with it is not confirmed. The ARM file is not built or tried. After a restore, boards come back from devices;
  attendance, chat, plans and new people since the backup do not. A server that is off is only noticed by a watching service outside.
- No automatic updates: a newer setup file or package is installed by hand. They need a signing key
  and a place to serve updates from.
- No outside review of accessibility, privacy, law or security. The load test ran on one machine
  against itself, not over a school's Wi-Fi.
- Licence reminders go by email only. There is no payment provider and no invoice.
- "Export pages as pictures" and "Download boards shared to view" are kept to by the app's pages, not
  by the server.
- Live media is a mesh: every person connects to every sender, which suits a
  class with a few cameras on, not a large one. No SFU (such as LiveKit) and no
  TURN server are set up; without TURN, devices behind strict NAT do not
  connect. Who may send is decided by the server, but in a mesh the receiving
  browsers enforce it (they ignore undeclared streams).
- Recordings are made in the host's browser. A WebM from MediaRecorder has no
  duration in its header, so some players show the length only after loading.
  Only the Latin 600/700 Manrope weights are embedded into recorded text.
- A link's URL is shown once, when it is made; emailing it later needs that
  URL (only its hash is stored).
- Translation, chapters, server
  recording and YouTube RTMPS broadcast are not built.

- Astra has not been run with a real model, so answer quality, language
  quality, injection resistance and action accuracy are unmeasured. The
  benchmark scenarios are unreviewed and have no library, web or OCR cases yet.
  Library search is keyword (FTS5 + BM25), not embeddings.
- Web research has never called Google: Google's grounding display,
  attribution, retention and billing terms could not be read from this
  environment and must be checked, and a key provided, before an admin turns
  it on. Google returns no publication dates, so none are shown.
- OCR: handwriting accuracy on real pens, cursive, Hindi and formulas is not
  measured; scanned PDF pages lack a browser test; recognised text lasts for the
  session on one device.
- Preparation: Astra drafts only when the host asks (no automatic run before
  the next class); the review reads the session board as last left on the
  host's device, so a board edited elsewhere and not synced is not seen; series
  are matched by host, kind and classes (or title), not by a timetable; the
  draft's quality with a real model is unmeasured.
- Maths: no integration, matrices as calculations, statistics, inequalities with
  letters, or non-linear equations solved together; "tested with numbers" is not
  a proof. Typeset maths needs a formula in the notation the panel accepts.
  Handwritten maths is a rough draft (see the checklist).
- The Astra service runs one request at a time on CPU unless `ASTRA_GPU=auto`.

## Next task

Run Astra against a real open-weight model and record the benchmark (needs a
GGUF file: download one where huggingface.co is reachable, then
`ASTRA_MODEL=<file> npm run astra:service` and
`BB_ASTRA_URL=http://127.0.0.1:4200 npm run astra:eval`); have the scenarios
reviewed, adding library, web and OCR scenarios. Before web lookup is used,
check Google's grounding terms and test with a real key in a sandbox project.
The cloud server: steps 3 to 5 in `docs/cloud-plan.md` need BrainADZ's accounts; then run the kit there as `docs/setup.md` says.
Try Drive, OneDrive, Moodle or OneRoster and a speech server with the
owner's own test accounts. Install the two packages on a real Windows 11 computer, a tablet
and a panel and go through `docs/device-checklist.md` (B8 to B12 are about the clean board, the planner and assignments), get signing certificates for both, and have people who use a screen reader or a keyboard
try it. Resume with:

```bash
cd bright-board && npm install && npm run build && npm test && npm run e2e
```
