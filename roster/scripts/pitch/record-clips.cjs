// Records the app footage for the Collavue pitch video: one clip per feature, in a phone-sized
// viewport at 2x for sharp text, timed to the narration in scripts/pitch/narration.json.
//
// Usage (needs Playwright with Chromium):
//   npm run preview:web                         # builds dist-preview/roster-demo.html
//   <serve that file at a URL>                  # e.g. any static server
//   node scripts/pitch/record-clips.cjs <url> <work-dir> [clip ...]
//
// Writes <work-dir>/clips/<name>/f_00000.jpg … at 30 fps, plus meta.json with the frame count.
// Frames come from Chrome's screencast (only sent when the screen changes) and are resampled to a
// steady 30 fps by holding the latest frame.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const URL = process.argv[2];
const WORK = path.resolve(process.argv[3] || 'pitch-work');
const ONLY = process.argv.slice(4);
const FPS = 30;

// Clips can be timed to their narration: said(key, phrase) is when, in seconds into the clip, the
// voice reaches that phrase. It uses <work-dir>/voice/durations.json when the voiceover is already
// made (make it first for exact timing), else an estimate.
const NARRATION = JSON.parse(fs.readFileSync(path.join(__dirname, 'narration.json'), 'utf8'));
let DURATIONS = {};
try {
  DURATIONS = JSON.parse(fs.readFileSync(path.join(WORK, 'voice', 'durations.json'), 'utf8'));
} catch {}
const VOICE_IN_CLIP = 0.3; // render.cjs: the voice starts at LEAD (0.6 s), the clip at CLIP_AT (0.3 s)
function said(key, phrase) {
  const line = NARRATION.lines[key];
  const i = line.indexOf(phrase);
  if (i < 0) throw new Error(`"${phrase}" is not in the ${key} line`);
  const seconds = DURATIONS[key] ?? line.length / 17;
  return VOICE_IN_CLIP + (seconds * i) / line.length;
}

// A ring where every tap lands, in the app's indigo.
const INIT = `(() => {
  const css = '.tap-ring{position:fixed;width:54px;height:54px;margin:-27px 0 0 -27px;border-radius:50%;background:rgba(79,68,236,.22);border:3px solid rgba(79,68,236,.9);pointer-events:none;z-index:2147483647;animation:tapring .7s ease-out forwards}@keyframes tapring{from{transform:scale(.4);opacity:1}to{transform:scale(1.5);opacity:0}}';
  addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = css; document.head.appendChild(s); });
  addEventListener('pointerdown', (e) => {
    const d = document.createElement('div'); d.className = 'tap-ring';
    d.style.left = e.clientX + 'px'; d.style.top = e.clientY + 'px';
    document.body.appendChild(d); setTimeout(() => d.remove(), 800);
  }, true);
})();`;

async function openApp(browser) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  await page.addInitScript(INIT);
  // The web isn't needed for the footage; fail fast instead of waiting on it.
  await page.route(/wikipedia\.org|duckduckgo\.com/, (r) => r.abort());
  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  const tid = (id) => page.locator(`[data-testid="${id}"]:visible`).first();
  await tid('login-demo').click();
  await tid('login-submit').click();
  await page.getByText('Good morning, Priya').first().waitFor();
  const h = {
    page,
    context,
    tid,
    wait: (ms) => page.waitForTimeout(ms),
    tap: async (id) => {
      await tid(id).click();
    },
    /** Taps the first visible element whose testID starts with `prefix` and that contains `text`. */
    tapWith: async (prefix, text) => {
      await page.locator(`[data-testid^="${prefix}"]:visible`, { hasText: text }).first().click();
    },
    type: async (id, text, delay = 60) => {
      await tid(id).click();
      await page.keyboard.type(text, { delay });
    },
    /** Eased scroll of the screen's scroll view by dy pixels over ms. */
    scroll: (dy, ms = 1200) =>
      page.evaluate(
        async ({ dy, ms }) => {
          let el = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
          while (el && !(el.scrollHeight > el.clientHeight + 4 && /(auto|scroll)/.test(getComputedStyle(el).overflowY)))
            el = el.parentElement;
          el = el || document.scrollingElement;
          const start = el.scrollTop;
          const t0 = performance.now();
          await new Promise((res) => {
            const step = (now) => {
              const p = Math.min(1, (now - t0) / ms);
              const e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
              el.scrollTop = start + dy * e;
              if (p < 1) requestAnimationFrame(step);
              else res();
            };
            requestAnimationFrame(step);
          });
        },
        { dy, ms },
      ),
    /** Scrolls so the element's top sits `top` pixels below the top of the screen. */
    scrollTo: async (id, top = 120, ms = 1200) => {
      const y = await tid(id).evaluate((el) => el.getBoundingClientRect().top);
      await h.scroll(y - top, ms);
    },
    /** Waits until `seconds` into the clip being recorded. */
    until: async (seconds) => {
      const left = seconds * 1000 - (Date.now() - h.t0);
      if (left > 0) await page.waitForTimeout(left);
    },
    toastGone: async () => {
      await page.locator('[data-testid="toast"]').first().waitFor({ state: 'hidden', timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(300);
    },
  };
  return h;
}

/** Records what `run` does, then writes it out as a steady 30 fps frame sequence. */
async function record(h, name, run) {
  const dir = path.join(WORK, 'clips', name);
  const raw = path.join(WORK, 'clips', `${name}.raw`);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(raw, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(raw, { recursive: true });
  const cdp = await h.context.newCDPSession(h.page);
  const frames = [];
  let first;
  const gotFirst = new Promise((res) => (first = res));
  cdp.on('Page.screencastFrame', (f) => {
    const file = path.join(raw, `r_${String(frames.length).padStart(5, '0')}.jpg`);
    fs.writeFileSync(file, Buffer.from(f.data, 'base64'));
    frames.push({ t: f.metadata.timestamp, file });
    if (frames.length === 1) first();
    cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 780, maxHeight: 1688, everyNthFrame: 1 });
  // Nudge a repaint so the first frame arrives at once.
  await h.page.evaluate(() => document.body.style.setProperty('outline', '0 solid transparent'));
  await gotFirst;
  const wall0 = Date.now();
  h.t0 = wall0;
  const t0 = frames[0].t;
  await run(h);
  const seconds = (Date.now() - wall0) / 1000;
  await h.wait(150);
  await cdp.send('Page.stopScreencast');
  const count = Math.round(seconds * FPS);
  let j = 0;
  for (let k = 0; k < count; k += 1) {
    const t = t0 + k / FPS;
    while (j + 1 < frames.length && frames[j + 1].t <= t) j += 1;
    fs.linkSync(frames[j].file, path.join(dir, `f_${String(k).padStart(5, '0')}.jpg`));
  }
  fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify({ frames: count, fps: FPS, seconds }, null, 2));
  for (const f of frames) fs.rmSync(f.file, { force: true });
  fs.rmSync(raw, { recursive: true, force: true });
  console.log(`${name}: ${seconds.toFixed(1)}s, ${count} frames (${frames.length} screencast frames)`);
}

// Each clip: setup (not recorded), then the recorded actions, timed to its narration line.
const CLIPS = {
  // "Every day starts with Today… Agencies message you on WhatsApp and by email… one inbox…"
  inbox: {
    // A full work queue: a draft to review, a follow-up that is due, and two new messages.
    setup: async (h) => {
      await h.tap('tab-inbox');
      await h.tap('conv-cv-aanya');
      await h.tap('add-draft-review');
      await h.toastGone();
      await h.tap('tab-inbox');
      await h.tap('conv-cv-kabir');
      await h.tap('email-followup');
      await h.tap('add-to-today');
      await h.toastGone();
      await h.tap('tab-account');
      await h.tap('next-day');
      await h.tap('next-day');
      await h.toastGone();
      await h.tap('sim-whatsapp');
      await h.toastGone();
      await h.tap('sim-email');
      await h.toastGone();
      await h.tap('tab-today');
      await h.wait(800);
    },
    run: async (h) => {
      await h.wait(1500);
      await h.scrollTo('queue-review', 330, 1500);
      await h.wait(2600);
      await h.scroll(260, 1300);
      await h.wait(1600);
      await h.tap('tab-inbox');
      await h.wait(2300);
      await h.tapWith('conv-', 'about Dev');
      await h.wait(2500);
      await h.page.goBack();
      await h.wait(600);
      await h.tapWith('conv-', 'Story plan');
      await h.wait(2600);
    },
  },
  // "Before you book an agency, check it…" through "…before you spend a single rupee."
  // Timed to the voice: the roster, one creator's report, the agency's score, the comparison and
  // a flagged agency are each on screen as they are named.
  check: {
    setup: async (h) => {
      await h.tap('tab-agencies');
      await h.wait(900);
    },
    run: async (h) => {
      const at = (phrase, early = 0) => h.until(said('check', phrase) - early);
      await h.wait(900);
      await h.tap('agency-ag-plate'); // contact, fee and terms
      await at('An agency is only');
      await h.scrollTo('roster-cr-aanya', 190, 1300);
      await at('reads every one', 0.9);
      await h.page.goBack();
      await h.wait(350);
      await h.tap('open-research');
      await h.wait(450);
      await h.type('research-input', '@delhifoodwalks', 35);
      await h.tap('research-go');
      await h.tid('research-fit').waitFor({ timeout: 8000 });
      await at("the brands they've promoted");
      await h.scrollTo('research-brands', 70, 1100);
      await at('where their audience');
      await h.scrollTo('research-audience', 70, 1100);
      await at('their followers and growth');
      await h.scrollTo('research-growth', 70, 1100);
      await at('Then it scores', 0.9);
      await h.page.goBack();
      await h.wait(300);
      await h.tap('research-agency-ag-plate');
      await h.tid('agency-check').waitFor({ timeout: 8000 });
      await at('who to book', 0.3);
      await h.scroll(230, 1000);
      await at('with every reason');
      await h.scrollTo('check-reasons', 110, 1200);
      await at('and compares agencies', 0.6);
      await h.page.goBack();
      await h.wait(300);
      await h.tap('research-compare');
      await at('Bought followers', 0.9);
      await h.page.goBack();
      await h.wait(300);
      await h.tap('research-agency-ag-buzzline');
      await h.tid('agency-check').waitFor({ timeout: 8000 });
      await at("You'll know", 0.4);
      await h.scrollTo('check-risks', 140, 1200);
      await at('single rupee');
      await h.wait(1600);
    },
  },
  // "Then run every campaign… Book creators straight from an agency's roster… agreement… drafts
  // reviewed… where everyone stands… budget." Timed to the voice.
  campaigns: {
    setup: async (h) => {
      await h.tap('tab-inbox');
      await h.tap('conv-cv-aanya');
      await h.tap('add-draft-review');
      await h.toastGone();
      await h.tap('tab-campaigns');
      await h.wait(800);
    },
    run: async (h) => {
      const at = (phrase, early = 0) => h.until(said('campaigns', phrase) - early);
      await h.wait(800);
      await h.tap('campaign-cmp-winter');
      await at('Book creators straight', 1.0);
      await h.scrollTo('add-creators', 560, 900);
      await h.tap('add-creators');
      await h.wait(900);
      await h.tap('book-agency-ag-plate');
      await h.wait(800);
      await h.tap('pick-cr-meher');
      await at('clear agreement', 0.6);
      await h.tap('add-picked');
      await h.wait(700);
      await h.type('fee', '6500', 110);
      await at('Drafts are reviewed', 0.9);
      await h.tap('save-agreement');
      await h.wait(400);
      await h.tap('tab-today');
      await h.wait(300);
      await h.tap('queue-review');
      await at('where everyone stands', 0.8);
      await h.tap('tab-campaigns');
      await h.wait(300);
      await h.tap('campaign-cmp-winter');
      await h.wait(500);
      await h.scrollTo('campaign-agency-ag-plate', 150, 1300);
      await at('how much of your budget');
      await h.scrollTo('spend-card', 200, 1200);
      await h.wait(1800);
    },
  },
  // "Then prove it worked. Every creator gets their own code… Scorecards compare your agencies…"
  results: {
    setup: async (h) => {
      await h.tap('tab-account');
      await h.tap('pro-toggle');
      await h.toastGone();
      await h.tap('tab-campaigns');
      await h.tap('campaign-cmp-monsoon');
      await h.tap('report-tile');
      await h.wait(900);
    },
    run: async (h) => {
      const at = (phrase, early = 0) => h.until(said('results', phrase) - early);
      await h.wait(1200);
      await h.scrollTo('footfall', 90, 1500);
      await at('Scorecards', 1.0);
      await h.tap('tab-agencies');
      await h.wait(400);
      await h.tap('agency-ag-plate');
      await h.wait(700);
      await h.scrollTo('agency-scorecard', 150, 1500);
      await at('book again');
      await h.wait(1800);
    },
  },
  // "And you're never on your own… Ask it anything, in English or Hinglish… which agency fits…"
  guide: {
    setup: async (h) => {
      await h.wait(400);
    },
    run: async (h) => {
      await h.wait(900);
      await h.tap('guide-button');
      await h.tid('guide-welcome').waitFor();
      await h.wait(900);
      await h.type('guide-input', 'kya creator ko #ad likhna zaroori hai?', 45);
      await h.tap('guide-send');
      await h.wait(3300);
      await h.type('guide-input', 'Which agency is best for our brunch launch?', 45);
      await h.tap('guide-send');
      await h.page.waitForFunction(() => document.querySelector('[data-testid="guide-fits"]'), null, { timeout: 12000 });
      await h.wait(1200);
      await h.scroll(330, 1600);
      await h.wait(1300);
      await h.scroll(380, 1600);
      await h.wait(1500);
    },
  },
  // "And when new customers walk in, keep them coming back…"
  loyalty: {
    setup: async (h) => {
      await h.tap('tab-account');
      await h.tap('pro-toggle');
      await h.toastGone();
      await h.tap('tab-today');
      await h.wait(800);
    },
    run: async (h) => {
      await h.wait(700);
      await h.tap('loyalty-card');
      await h.wait(1600);
      await h.tap('record-bill');
      await h.wait(500);
      await h.type('bill-phone', '98110 45210', 45);
      await h.type('bill-amount', '640', 70);
      await h.wait(900);
      await h.page.goBack();
      await h.wait(600);
      await h.tap('loyalty-pro-card');
      await h.wait(1500);
      await h.scrollTo('send-birthday', 300, 1200);
      await h.wait(700);
      // Stop on the win-back offers, above the demo-only "Messages sent" note.
      await h.scrollTo('winback-toggle', 170, 1200);
      await h.wait(1300);
    },
  },
  // "When you're ready to grow, upgrade to Studio Pro. Pay in seconds… every Pro feature unlocks…
  // Then a guided tour…" Timed to the voice: each feature is on screen as it is named.
  pro: {
    setup: async (h) => {
      await h.tap('tab-account');
      await h.tap('upgrade-pro');
      await h.tid('pro-upgrade').waitFor();
      await h.wait(800);
    },
    run: async (h) => {
      // The tour needs about a second to open a screen and scroll to the feature.
      const at = (phrase, early = 0) => h.until(said('pro', phrase) - early);
      await at('upgrade to');
      await h.tap('pro-upgrade');
      await at('Pay in seconds', -0.3);
      await h.tap('pay'); // UPI: request sent, approved, payment received, turning on Studio Pro
      await h.tid('start-tour').waitFor({ timeout: 15000 }); // the welcome screen unlocks each feature
      await at('Then a guided', -0.7);
      await h.tap('start-tour'); // footfall from creator codes
      for (const phrase of ['Scorecards', 'Reach and', 'Reminders to', 'Suggested', 'And Loyalty']) {
        await at(phrase, 1.0);
        await h.tap('pro-tour-next');
        if (phrase === 'Reach and') {
          await at('fetched straight');
          await h.tap('fetch-instagram');
        }
      }
      await at('regulars', -0.3);
      await h.tap('pro-tour-next'); // Finish: "That’s Studio Pro"
      await h.wait(1300);
    },
  },
};

(async () => {
  if (!URL) {
    console.error('Usage: node scripts/pitch/record-clips.cjs <url> <work-dir> [clip ...]');
    process.exit(1);
  }
  const browser = await chromium.launch();
  for (const [name, clip] of Object.entries(CLIPS)) {
    if (ONLY.length && !ONLY.includes(name)) continue;
    const h = await openApp(browser);
    await clip.setup(h);
    await record(h, name, clip.run);
    await h.context.close();
  }
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
