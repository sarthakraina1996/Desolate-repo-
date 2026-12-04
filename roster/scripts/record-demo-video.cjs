// Records a captioned walkthrough video of the Collavue demo, how a brand's PR manager uses it.
//
// Usage (needs Playwright with Chromium, and ffmpeg with libx264):
//   npm run preview:web                     # builds dist-preview/roster-demo.html
//   npx serve -s dist-preview -l 8090        # or any static server for that file
//   node scripts/record-demo-video.cjs http://localhost:8090/roster-demo.html dist-preview/roster-demo.mp4
//
// Frames come from Chrome's screencast at 1.5x for sharp text, then ffmpeg encodes a 1080p MP4.
const { chromium } = require('playwright');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const URL = process.argv[2];
const OUT = path.resolve(process.argv[3] || 'roster-demo.mp4');
const WORK = path.join(path.dirname(OUT), 'video-frames');
// Optional third argument: a folder from scripts/make-voiceover.py (one WAV per scene + durations.json).
const VOICE_DIR = process.argv[4] && process.argv[4] !== '-' ? path.resolve(process.argv[4]) : null;
const MUSIC = process.argv[5] ? path.resolve(process.argv[5]) : null;
// Optional fourth argument: background music (scripts/make-music.py). Pass '-' as the voice folder for music only.
const VOICE = VOICE_DIR
  ? {
      dir: VOICE_DIR,
      durations: JSON.parse(fs.readFileSync(path.join(VOICE_DIR, 'durations.json'), 'utf8')),
    }
  : null;

// Injected before the app loads: caption panel, title cards and a dot on every tap.
const INIT = `(() => {
  const css = \`
  .tap-dot{position:fixed;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;background:rgba(227,135,14,.32);border:3px solid rgba(227,135,14,.95);pointer-events:none;z-index:99999;animation:tapdot .75s ease-out forwards}
  @keyframes tapdot{from{transform:scale(.45);opacity:1}to{transform:scale(1.55);opacity:0}}
  .aside{display:block!important;width:430px!important}
  .cap{transition:opacity .3s ease}.cap.fade{opacity:0}
  .cap-brand{font-size:24px;font-weight:800;color:#174a33;letter-spacing:-.5px}
  .cap-brand i{display:block;width:56px;height:5px;border-radius:3px;background:#e3870e;margin-top:4px}
  .cap-step{margin-top:34px;font-size:15px;font-weight:700;color:#9a5a05;letter-spacing:.2px}
  .cap-title{margin-top:10px;font-size:36px;line-height:1.1;font-weight:800;color:#1d1b17;letter-spacing:-.8px}
  .cap-body{margin-top:16px;font-size:20px;line-height:1.45;color:#47433b}
  .cap-bar{margin-top:30px;height:6px;border-radius:3px;background:#ddd3c0;overflow:hidden}
  .cap-bar>b{display:block;height:100%;width:0;background:#e3870e;transition:width .6s ease}
  .demo-card{position:fixed;inset:0;z-index:99998;background:#174a33;color:#fbf7ef;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;font-family:system-ui,sans-serif;transition:opacity .6s ease;padding:40px}
  .demo-card h1{font-size:104px;margin:0;letter-spacing:-3px;font-weight:800;line-height:1}
  .demo-card .u{width:150px;height:11px;border-radius:6px;background:#e3870e;margin:14px 0 30px}
  .demo-card p{font-size:30px;margin:0 0 10px;color:#f3ead8;max-width:960px;line-height:1.3}
  .demo-card small{font-size:19px;color:#bcd3c3;margin-top:22px}
  .why{display:grid;grid-template-columns:1fr 1fr;gap:28px;max-width:1120px;width:100%;text-align:left;margin-top:8px}
  .why div{background:rgba(251,247,239,.08);border:1px solid rgba(251,247,239,.18);border-radius:22px;padding:26px 30px}
  .why h2{margin:0 0 14px;font-size:30px;color:#f6c27a;letter-spacing:-.5px}
  .why li{font-size:21px;line-height:1.4;margin:0 0 12px;color:#f3ead8}
  .why ul{margin:0;padding-left:22px}
  .demo-card h3{font-size:46px;margin:0 0 26px;letter-spacing:-1px}
  \`;
  window.__demo = {
    caption(step, total, title, body) {
      const a = document.querySelector('.aside');
      if (!a) return;
      if (!a.querySelector('.cap')) {
        a.innerHTML = '<div class="cap-brand">Collavue<i></i></div><div class="cap"><div class="cap-step"></div><div class="cap-title"></div><div class="cap-body"></div></div><div class="cap-bar"><b></b></div>';
      }
      const cap = a.querySelector('.cap');
      cap.classList.add('fade');
      setTimeout(() => {
        a.querySelector('.cap-step').textContent = 'Step ' + step + ' of ' + total;
        a.querySelector('.cap-title').textContent = title;
        a.querySelector('.cap-body').textContent = body;
        a.querySelector('.cap-bar>b').style.width = (step / total * 100) + '%';
        cap.classList.remove('fade');
      }, 300);
    },
    card(html) {
      let c = document.querySelector('.demo-card');
      if (!c) { c = document.createElement('div'); c.className = 'demo-card'; document.body.appendChild(c); }
      c.innerHTML = html; c.style.opacity = '1'; c.style.display = 'flex';
    },
    hideCard() {
      const c = document.querySelector('.demo-card');
      if (!c) return;
      c.style.opacity = '0';
      setTimeout(() => { c.style.display = 'none'; }, 650);
    },
  };
  document.addEventListener('DOMContentLoaded', () => {
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    window.__demo.card('<h1>Collavue</h1><div class="u"></div><p>Influencer PR and customer loyalty for brands</p><p style="font-size:24px;opacity:.85">A day with June Street Café’s PR manager</p>');
  });
  document.addEventListener('pointerdown', (e) => {
    const d = document.createElement('div');
    d.className = 'tap-dot'; d.style.left = e.clientX + 'px'; d.style.top = e.clientY + 'px';
    document.body.appendChild(d); setTimeout(() => d.remove(), 800);
  }, true);
})();`;

const WHY_CARD =
  '<h3>Why it matters</h3><div class="why">' +
  '<div><h2>For stores and brands</h2><ul>' +
  '<li>Every creator chat and email in one place, not lost in personal phones</li>' +
  '<li>What each creator was promised, and what they delivered</li>' +
  '<li>Spend against budget, and results, in one report</li>' +
  '<li>Loyalty rewards that bring customers back</li></ul></div>' +
  '<div><h2>For creators</h2><ul>' +
  '<li>Brands reply on WhatsApp or email, the channels they already use</li>' +
  '<li>A clear brief, fee and deadline agreed up front</li>' +
  '<li>Quick feedback on drafts, so posts go live on time</li>' +
  '<li>Gift kits tracked, so nothing goes missing</li></ul></div></div>';

const END_CARD =
  '<h1>Collavue</h1><div class="u"></div>' +
  '<p>One app for influencer PR and customer loyalty</p>' +
  '<p style="font-size:24px;opacity:.9">WhatsApp and email in one inbox, campaigns, PR kits, reports and rewards</p>' +
  '<small>Demo build: fictional accounts, simulated WhatsApp, email and payments.</small>';

(async () => {
  if (!URL) throw new Error('Pass the demo URL as the first argument');
  fs.rmSync(WORK, { recursive: true, force: true });
  fs.mkdirSync(WORK, { recursive: true });

  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 1.5,
  });
  await context.addInitScript(INIT);
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  const frames = [];
  cdp.on('Page.screencastFrame', async (f) => {
    const file = path.join(WORK, `f${String(frames.length).padStart(5, '0')}.jpg`);
    fs.writeFileSync(file, Buffer.from(f.data, 'base64'));
    frames.push({ file, t: f.metadata.timestamp });
    try {
      await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId });
    } catch {}
  });

  const wait = (ms) => page.waitForTimeout(ms);
  const tid = (id) => page.locator(`[data-testid="${id}"]:visible`).first();
  const tap = async (id, after = 900) => {
    await tid(id).click();
    await wait(after);
  };
  const tapText = async (text, after = 900) => {
    await page.getByText(text, { exact: true }).filter({ visible: true }).first().click();
    await wait(after);
  };
  const tapButton = async (name, after = 900) => {
    await page.getByRole('button', { name, exact: true }).filter({ visible: true }).last().click();
    await wait(after);
  };
  const see = (text) =>
    page
      .getByText(text, { exact: false })
      .filter({ visible: true })
      .first()
      .waitFor({ timeout: 8000 });
  const type = async (id, text, delay = 45) => {
    await tid(id).click();
    await tid(id).pressSequentially(text, { delay });
    await wait(500);
  };
  const scroll = async (dy) => {
    const box = await page.locator('#root').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.5);
    const n = 10;
    for (let i = 0; i < n; i++) {
      await page.mouse.wheel(0, dy / n);
      await wait(45);
    }
    await wait(500);
  };

  const STEPS = [
    [
      'Sign in',
      'The brand’s PR manager signs in to the June Street Café workspace.',
      async () => {
        await tap('login-demo', 1200);
        await tap('login-submit', 400);
        await see('Good morning');
        await wait(1800);
      },
    ],
    [
      'Start the day on Today',
      'Today shows what needs attention: new creator messages, drafts to review, follow-ups due and posts waiting for a live link.',
      async () => {
        await wait(2600);
        await scroll(260);
        await wait(1400);
        await scroll(-260);
      },
    ],
    [
      'One inbox for WhatsApp and email',
      'Messages from the brand’s WhatsApp Business number and PR mailbox arrive in one list, matched to the right creator and campaign.',
      async () => {
        await tap('tab-inbox', 3400);
      },
    ],
    [
      'A creator sends her draft',
      'Aanya shares her reel draft on WhatsApp. One tap on “Add to draft review” turns it into a review task linked to her message.',
      async () => {
        await tap('conv-cv-aanya', 2600);
        await tap('add-draft-review', 400);
        await see('Decision');
        await wait(2200);
      },
    ],
    [
      'Review and approve',
      'The draft is checked against Aanya’s agreement (deliverable, fee and deadline), approved, and answered on WhatsApp.',
      async () => {
        await scroll(420);
        await tap('approve', 1400);
        await tap('reply-creator', 1800);
        await tap('send', 3200);
      },
    ],
    [
      'Emails stay emails',
      'Kabir asked by email for the tasting brief. The reply goes from the PR mailbox, in the same email thread.',
      async () => {
        await tap('tab-inbox', 1000);
        await tap('conv-cv-kabir', 1600);
        await type('composer-input', 'Hi Kabir, sharing the tasting brief now. Thanks!');
        await tap('send', 2200);
      },
    ],
    [
      'Set a follow-up',
      'A private follow-up for Friday goes into Today, and opens Kabir’s original email when it is due.',
      async () => {
        await tap('email-followup', 2400);
        await tap('add-to-today', 1600);
        await tap('tab-today', 900);
        await scroll(520);
        await wait(1200);
        await tap('upcoming-followup', 400);
        await see('Winter Coffee Edit brief');
        await wait(2000);
      },
    ],
    [
      'Every creator’s deal in one campaign',
      'Winter Coffee Edit shows the budget committed so far and each creator’s stage, from shortlisted to published.',
      async () => {
        await tap('tab-campaigns', 1000);
        await tap('campaign-cmp-winter', 2200);
        await scroll(560);
        await wait(1600);
        await scroll(-560);
      },
    ],
    [
      'Use your own campaign photos',
      'Each campaign can show the brand’s own photo, picked from the phone or chosen from built-in images.',
      async () => {
        await tap('change-cover', 1600);
        await tapText('Latte and croissant', 1800);
      },
    ],
    [
      'PR kits, from dispatch to delivery',
      'Gifted tasting kits are tracked for each creator, and their gift and courier costs count toward the budget.',
      async () => {
        await tap('kits-tile', 2200);
        await tap('kit-cr-aanya', 2600);
        await tap('back', 700);
        await tap('back', 900);
      },
    ],
    [
      'Save the live post',
      'When Aanya’s reel goes live, the manager saves the link and types in reach and engagements.',
      async () => {
        await tap('tab-today', 1000);
        await tap('queue-live_link', 1200);
        await tid('published-url').scrollIntoViewIfNeeded();
        await wait(600);
        await type('published-url', 'https://www.instagram.com/reel/winter-coffee-aanya', 25);
        await tap('save-published', 1400);
        await tid('reach').scrollIntoViewIfNeeded();
        await type('reach', '48200', 70);
        await type('engagements', '3900', 70);
        await tap('save-metrics', 1600);
      },
    ],
    [
      'The campaign report updates',
      'Spend (fees, gifts and courier) and results (posts, reach and engagements) in one report.',
      async () => {
        await tap('tab-campaigns', 900);
        await tap('campaign-cmp-winter', 1200);
        await tap('report-tile', 2200);
        await scroll(520);
        await wait(2000);
      },
    ],
    [
      'New messages arrive live',
      'A new WhatsApp from Dev arrives (simulated in this demo). The Inbox badge goes up and the banner opens it.',
      async () => {
        await tap('tab-account', 900);
        await tid('sim-whatsapp').scrollIntoViewIfNeeded();
        await wait(800);
        await tap('sim-whatsapp', 2000);
        await tap('toast', 1600);
        await type('composer-input', 'Sure Dev, 14 Dec works. Thanks!');
        await tap('send', 2600);
      },
    ],
    [
      'Customer loyalty built in',
      'For the café’s own customers: enter a mobile number and the bill, and loyalty points are added automatically.',
      async () => {
        await tap('tab-today', 900);
        await tap('loyalty-card', 2200);
        await tap('record-bill', 1000);
        await type('bill-phone', '9811120456', 70);
        await wait(800);
        await type('bill-amount', '560', 90);
        await wait(1200);
        await tap('save-bill', 2200);
      },
    ],
    [
      'Redeem rewards at the counter',
      'Rohan has enough points for a free Winter Spice latte. Redeem it in one tap.',
      async () => {
        await tap('redeem-reward', 1200);
        await tapText('Free Winter Spice latte', 2400);
      },
    ],
    [
      'Choose the loyalty type',
      'Points based, visit based or cashback, with earning rules and reward levels, set up in four steps.',
      async () => {
        await tap('back', 1000);
        await tap('edit-loyalty', 2200);
        await tap('type-visits', 1200);
        await tap('next-earning', 2600);
        await tapButton('Back', 900);
        await tapButton('Cancel', 1000);
      },
    ],
    [
      'A monthly subscription per brand',
      'Each brand workspace pays for Studio Monthly: ₹2,499 a month in this demo, an illustrative price.',
      async () => {
        await tap('tab-account', 1200);
        await tap('activate', 2400);
        await tap('pay', 2600);
      },
    ],
  ];

  // With a voiceover, each scene lasts at least as long as its spoken line.
  const markers = [];
  const mark = (key) => markers.push({ key, t: Date.now() / 1000 });
  const spoken = (key) => (VOICE ? (VOICE.durations[key] ?? 0) * 1000 : 0);
  const holdUntil = async (start, key, min, tail = 700) => {
    const need = Math.max(min, spoken(key) ? spoken(key) + tail : 0);
    const left = need - (Date.now() - start);
    if (left > 0) await wait(left);
  };

  await page.goto(URL, { waitUntil: 'networkidle' });
  await cdp.send('Page.startScreencast', {
    format: 'jpeg',
    quality: 92,
    maxWidth: 1920,
    maxHeight: 1080,
  });
  let start = Date.now();
  await wait(500);
  mark('intro');
  await holdUntil(start, 'intro', 3800, 1000);
  await page.evaluate(() => window.__demo.hideCard());
  await wait(700);

  for (let i = 0; i < STEPS.length; i++) {
    const [title, body, run] = STEPS[i];
    await page.evaluate(
      ([s, t, ti, b]) => window.__demo.caption(s, t, ti, b),
      [i + 1, STEPS.length, title, body],
    );
    start = Date.now();
    mark(`s${i + 1}`);
    await wait(VOICE ? 1100 : 1700);
    await run();
    await holdUntil(start, `s${i + 1}`, 0);
    console.log(`step ${i + 1}/${STEPS.length} done: ${title}`);
  }

  await page.evaluate((html) => window.__demo.card(html), WHY_CARD);
  start = Date.now();
  await wait(700);
  mark('why');
  await holdUntil(start, 'why', 9000, 1500);
  await page.evaluate((html) => window.__demo.card(html), END_CARD);
  start = Date.now();
  await wait(500);
  mark('end');
  await holdUntil(start, 'end', 5000, 3200);
  const stopAt = Date.now() / 1000;
  await cdp.send('Page.stopScreencast');
  await browser.close();

  // Each frame lasts until the next one; the screencast only sends frames when the screen changes.
  const lines = [];
  frames.forEach((f, i) => {
    const next = i + 1 < frames.length ? frames[i + 1].t : stopAt;
    lines.push(`file '${f.file}'`, `duration ${Math.max(0.001, next - f.t).toFixed(4)}`);
  });
  lines.push(`file '${frames[frames.length - 1].file}'`);
  const list = path.join(WORK, 'frames.txt');
  fs.writeFileSync(list, lines.join('\n'));
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-loglevel',
      'error',
      '-f',
      'concat',
      '-safe',
      '0',
      '-i',
      list,
      '-vf',
      'fps=30,scale=1920:1080:flags=lanczos,format=yuv420p',
      '-c:v',
      'libx264',
      '-preset',
      'slow',
      '-crf',
      '18',
      '-movflags',
      '+faststart',
      VOICE || MUSIC ? path.join(WORK, 'silent.mp4') : OUT,
    ],
    { stdio: 'inherit' },
  );

  if (VOICE || MUSIC) {
    // Voice: each spoken line placed where its scene starts. Music: faded in and out,
    // and ducked under the voice. Then the whole mix is levelled for phones and laptops.
    const dur = stopAt - frames[0].t;
    const inputs = [];
    const graph = [];
    let idx = 1;
    if (VOICE) {
      const clips = markers.filter((m) => fs.existsSync(path.join(VOICE.dir, `${m.key}.wav`)));
      const labels = [];
      for (const m of clips) {
        const ms = Math.max(0, Math.round((m.t - frames[0].t + 0.3) * 1000));
        inputs.push('-i', path.join(VOICE.dir, `${m.key}.wav`));
        graph.push(
          `[${idx}:a]aresample=48000,aformat=channel_layouts=stereo,adelay=${ms}:all=1[v${idx}]`,
        );
        labels.push(`[v${idx}]`);
        idx += 1;
      }
      graph.push(
        `${labels.join('')}amix=inputs=${labels.length}:normalize=0:dropout_transition=0,` +
          'highpass=f=70,loudnorm=I=-17:TP=-2:LRA=11,aresample=48000,' +
          `apad=whole_dur=${dur.toFixed(2)}[voice]`,
      );
    }
    if (MUSIC) {
      inputs.push('-i', MUSIC);
      graph.push(
        `[${idx}:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:${dur.toFixed(2)},asetpts=N/SR/TB,` +
          `afade=t=in:st=0:d=1.5,afade=t=out:st=${Math.max(0, dur - 4).toFixed(2)}:d=4,volume=${VOICE ? -10 : -4}dB[mus]`,
      );
    }
    if (VOICE && MUSIC) {
      graph.push('[voice]asplit=2[vmain][vkey]');
      graph.push('[mus][vkey]sidechaincompress=threshold=0.03:ratio=3:attack=40:release=600[duck]');
      graph.push(
        '[vmain][duck]amix=inputs=2:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000,' +
          `afade=t=out:st=${Math.max(0, dur - 2.5).toFixed(2)}:d=2.5[out]`,
      );
    } else {
      graph.push(
        `[${VOICE ? 'voice' : 'mus'}]afade=t=out:st=${Math.max(0, dur - 2.5).toFixed(2)}:d=2.5[out]`,
      );
    }
    execFileSync(
      'ffmpeg',
      [
        '-y',
        '-loglevel',
        'error',
        '-i',
        path.join(WORK, 'silent.mp4'),
        ...inputs,
        '-filter_complex',
        graph.join(';'),
        '-map',
        '0:v',
        '-map',
        '[out]',
        '-c:v',
        'copy',
        '-c:a',
        'aac',
        '-b:a',
        '192k',
        '-movflags',
        '+faststart',
        OUT,
      ],
      { stdio: 'inherit' },
    );
  }
  fs.rmSync(WORK, { recursive: true, force: true });
  console.log(`Saved ${OUT} (${frames.length} frames, ${(stopAt - frames[0].t).toFixed(1)} s)`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
