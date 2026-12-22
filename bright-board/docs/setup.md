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

Run the server on one computer that stays on, and let everyone else open its address in a browser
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

## Back up and restore

On Windows, choose Back up Bright Board in the Start menu. It makes a dated folder in
Documents\Bright Board backups while Bright Board keeps running. On a server:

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

## Remove Bright Board

Windows Settings, Apps, Bright Board, Uninstall. It asks whether to keep the boards, and keeps them
unless you say otherwise twice.
