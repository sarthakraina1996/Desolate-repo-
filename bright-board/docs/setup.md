# Setting up Bright Board

Bright Board is made for tablets, laptops and classroom panels. Phones are not supported for the
board; a phone can only join a live class, check in and watch a recording.

## On one Windows computer or panel

1. Run the Bright Board setup file. It installs for you only and needs no administrator.
   Until it is signed with BrainADZ Live's own certificate, Windows warns that the publisher is
   unknown. Go on only if you got the file from BrainADZ Live.
2. Open Bright Board from the desktop icon and choose:
   - Start writing, no account needed. Boards stay on this computer.
   - Set up a school or company. This adds people, live classes, attendance and shared boards.
     You become the owner and need an authenticator app for two-step verification.

Windows 10 or 11, 64-bit. Microsoft Edge (part of Windows) shows the window.

Where things are kept:

    %LOCALAPPDATA%\Programs\Bright Board     the program; replaced by an update
    %LOCALAPPDATA%\Bright Board              boards, accounts and settings; kept by an update
      settings.env     settings, and the secret that protects sign-ins; keep it private
      data             the organisation's data
      window           boards written without an account
      server.log       what the server said, for when something does not work

To update, run the newer setup file. Boards are kept, and a copy of the organisation's database
is made before the update changes it (data\before-update, the last five).

## On an Android tablet or panel

1. Copy the Bright Board .apk to the device and open it. Android asks you to allow installing
   from that place. Android 11 or later.
2. It opens as a whiteboard straight away, with no account and no connection.
3. To use your organisation's boards and live classes, choose Connect on the home page and type
   your server's address. It has to start with https.

Google Play is not needed. Sign in with email or an organisation ID in the app: Google does not
allow its own sign-in page inside another app. Android's own WebView must be up to date.

## For a whole organisation

The next part, On a server on the internet, is the easy way. By hand, or inside a school: run the server on one computer that stays on, and let everyone else open its address in a browser
or connect the Android app to it.

    npm install
    npm run build
    npm run bootstrap-admin -- --org-code my-school --org-name "My School" --name "Owner" --email owner@example.org
    npm start

Copy .env.example to .env first and fill in at least BB_ENV=production, BB_PUBLIC_URL, BB_SECRET
and the mail settings. Without a mail server set BB_MAIL_TRANSPORT=none: people then get an
activation secret from an administrator in place of an email.

### Let other devices in

Browsers allow the camera, the microphone and offline use only on an https address, so a server
that other devices use needs a certificate that they trust. Either put it behind a web server that
already has one, or give Bright Board the certificate itself:

    BB_HOST=0.0.0.0
    BB_PUBLIC_URL=https://board.my-school.org
    BB_PORT=443
    BB_TLS_CERT=C:\certificates\board.crt
    BB_TLS_KEY=C:\certificates\board.key

BB_TLS_PFX with BB_TLS_PASSPHRASE works too. On a computer that used the setup file these lines
go in settings.env, and Bright Board then keeps running after its window is closed.

## On a server on the internet

One file sets up a new server: Bright Board, https, a firewall, Ubuntu's own security updates, an
encrypted backup every hour, and an email when something is wrong. About half an hour.

You need, before you start:

- A server with **Ubuntu 24.04 or 26.04** (64-bit Intel or AMD), 2 processors, 4 GB of memory and
  40 GB of disk or more, with nothing else on it. `docs/cloud-plan.md` compares hosts.
- **A web address** such as board.my-school.org. Where your domain is managed, add an A record that
  points it to the server's number. Wait until it does: the https certificate depends on it.
- **A place for the backup** with another company: storage that says it is "S3 compatible". Make a
  bucket and an access key there. Write down the storage address, the bucket and the two keys.
- **A mail account** the server may send from: server, user name and password. It can be added later.
- A password manager for the keys the kit makes.

Copy the file from your computer to the server. On Windows, in the folder where the file is, open
Terminal and type this with your server's number in place of 203.0.113.10:

    scp Bright-Board-0.25.0-server-linux-x64.run root@203.0.113.10:

Then go to the server and start it. If your host gave you a user other than root, use that name:

    ssh root@203.0.113.10
    sudo bash Bright-Board-0.25.0-server-linux-x64.run

It asks its questions one by one. A password is not shown while you type it, and is kept only on the
server. If something is not right it stops, says what, and can simply be started again.

At the end it shows two things to do. **Copy the keys to your password manager** with
`sudo bright-board sheet`: without them a backup cannot be opened, by anyone. And open the private
link to set up your school or company; you become its owner.

### Every day

Nothing. The server backs up every hour, renews its certificate, starts Bright Board again if it
stops, and writes to you when a disk fills up, a backup fails or it was off. To look yourself:

    sudo bright-board status

| Type `sudo bright-board` and | |
|---|---|
| `status` | is everything well |
| `sheet` | the keys for your password manager |
| `backup` | back up now |
| `backups` | the backups there are |
| `check` | fetch the newest backup and read all of it, changing nothing |
| `restore` | go back to a backup; it asks first |
| `undo` | go back to the version before the last update |
| `change address`, `mail`, `backup` or `watch` | answer that question again |
| `streaming` | add FFmpeg, for streaming to YouTube and other places |
| `log` | what Bright Board said last |

**A server that is off cannot write to you.** The kit asks for the address of a watching service. It
is called every five minutes while all is well, and that service writes when the calls stop. Any
service that opens https://board.my-school.org/api/health now and then does as well.

### Update

Copy the newer file to the server and run it the same way. It first tries the new version on a copy
of your database while people go on working. Then it changes over, which takes seconds. If the new
version does not come up, the old one is put back by itself. If you find something wrong later:

    sudo bright-board undo

An update that changed how things are stored takes the database back to the moment of the update.
Boards saved since then come back from the devices that saved them. Other things do not, as below.

### When the server is lost

Make a new server and point the web address to it. Run the same file, say yes when it asks whether to
bring back a backup, and give it the server secret and the backup key from your password manager.
People stay signed in. Practise this once before a school depends on it.

A backup is at most about an hour old. **What was saved to boards after it comes back by itself**
from the panels and laptops that saved it, the next time each is on the internet. What was only on
the server does not come back: new people, attendance, chat, plans, and work handed out or in during
that hour. A board that someone deleted in that hour may return.

Backups are kept for a day by the hour, two weeks by the day, two months by the week, and three
months by the month. Each sends only what is new.

### What the kit does not do

It sets up no relay for cameras between a school and homes (a separate server; boards, chat, polls and
attendance do not need it), no Astra model, and no second server that takes over by itself.

## Back up and restore

On Windows, choose Back up Bright Board in the Start menu. It makes a dated folder in
Documents\Bright Board backups while Bright Board keeps running. A server set up with the kit backs
up by itself, see above. On a server you set up by hand:

    npm run backup -- --to /backups
    npm run backup -- --check "/backups/Bright Board backup 2026-12-22 06-00-00"
    npm run restore -- --from "/backups/Bright Board backup 2026-12-22 06-00-00" --confirm

To restore on Windows, close Bright Board and run this in a Command Prompt:

    "%LOCALAPPDATA%\Programs\Bright Board\Bright Board.exe" restore "C:\path\to\the backup folder"

Restoring checks every file first and moves the data that was there aside; it deletes nothing.

The backup does not hold BB_SECRET (settings.env or .env). Keep a copy of it somewhere else. With a
different secret the boards and people come back, but two-step verification and drive connections
have to be set up again.

Boards written without an account are not part of this backup. Save the ones you need with Save,
which makes a .brightboard file.

## Licence

A server needs no licence until it is given the key that checks them. BrainADZ Live does this:

    npm run licence -- keygen --out ../keys
    npm run licence -- issue --key ../keys/licence-private.pem --org my-school --plan School --people 400 --storage-gb 200 --until 2027-12-31

The first command makes two keys, once. The private one stays offline with BrainADZ Live: anyone who
has it can make licences. The public one goes into each server's settings as BB_LICENCE_PUBLIC_KEY.
The second prints a licence for one organisation. An administrator installs it under Admin,
Organisation. Add --remind to have the owner emailed 30, 7 and 1 days before it ends.

The server checks a licence by itself and never calls anywhere. When one ends there are 30 more days
in which everything works. After that no people can be added and no sessions planned. Everyone can
still open, write, save within the space there is, and download their work.

## Streaming to YouTube and other places

A stream goes from the teacher's browser to your server, and from there to YouTube. The server needs one more
program for it, FFmpeg, which is not part of Bright Board:

- **A server made with the kit:** `sudo bright-board streaming`
- **Another Ubuntu or Debian server:** `sudo apt install ffmpeg`
- **Windows:** get a build from the page ffmpeg.org points to for Windows, unpack it, and put the full path of ffmpeg.exe in
  settings.env as BB_FFMPEG. Then start Bright Board again.

Then an administrator allows it: Admin, Organisation, Live sessions. Each stream uses about one processor of the server
and about 3 Mbit/s of its line. Two may run at once; BB_STREAMS changes that. Bright Board sends to addresses that begin
with rtmps:// (encrypted, port 443) or rtmp:// (port 1935), so the server must be allowed to reach them.

Recording, and showing the board in Discord, Zoom, Meet or Teams, need none of this.

## The operator's page

BrainADZ Live looks after organisations at /operator on the server, with the key in BB_OPERATOR_KEY
(at least 32 random characters; without it the page has nothing behind it). It shows each
organisation as counts, sizes and dates, never names or boards. It adds an organisation, installs
its licence, and pauses or resumes it. Each of these is in that organisation's own audit log.

In a paused organisation people can sign in, open their boards and download everything. Saving,
live sessions and changes to people wait until it is resumed; what is written meanwhile stays on the
device and is saved then.

## Is the server well

Admin, Organisation, Server check shows the space left, the last backup, mail, and faults since the
server started. Download for support makes a file with no names, addresses, boards or messages.

## Privacy

Before people start, open Admin, Privacy: write the notice your people read, say who to contact, and
choose how long chat, recordings, attendance and the audit log are kept. Until you choose, they are
kept until someone deletes them. docs/privacy.md says what is kept and what erasing a person does
not reach.

## Remove Bright Board

Windows Settings, Apps, Bright Board, Uninstall. It asks whether to keep the boards, and keeps them
unless you say otherwise twice.
