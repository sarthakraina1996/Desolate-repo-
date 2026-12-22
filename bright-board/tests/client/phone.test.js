import test from 'node:test';
import assert from 'node:assert/strict';
import { phoneLike, phoneMayOpen } from '../../client/src/lib/phone.js';

const UA = {
  android: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/143.0 Mobile Safari/537.36',
  tab: 'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 Chrome/143.0 Safari/537.36',
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Version/18.0 Mobile/15E148 Safari/604.1',
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/18.0 Safari/605.1.15',
  win: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/143.0 Safari/537.36',
};
test('phones are phones, whichever way up and however they name themselves', () => {
  assert.ok(phoneLike({ side: 412, ua: UA.android, mobile: true, touch: 5 }));
  assert.ok(phoneLike({ side: 527, long: 1174, ua: UA.android, mobile: true, touch: 5 }), 'a big phone set to small text');
  assert.ok(phoneLike({ side: 390, ua: UA.iphone, touch: 5 }));
  assert.ok(phoneLike({ side: 430, ua: UA.mac, touch: 5 }), 'an iPhone asking for the desktop site');
  assert.ok(phoneLike({ side: 412, ua: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/143.0', touch: 5 }), 'an Android phone doing the same');
});
test('tablets, laptops, panels and small windows are not', () => {
  assert.ok(!phoneLike({ side: 800, ua: UA.tab, touch: 10 }));
  assert.ok(!phoneLike({ side: 744, ua: UA.mac, touch: 5 }), 'iPad mini');
  assert.ok(!phoneLike({ side: 540, long: 960, ua: UA.android, mobile: true, touch: 5 }), 'a 75-inch panel, which Chrome calls mobile');
  assert.ok(!phoneLike({ side: 768, ua: UA.win, touch: 0 }));
  assert.ok(!phoneLike({ side: 432, ua: UA.win, touch: 10 }), 'a Windows panel at a very large text size');
  assert.ok(!phoneLike({ side: 673, ua: UA.android, mobile: true, touch: 5 }), 'a foldable, open');
  assert.ok(!phoneLike({ side: 0 }), 'unknown is let in');
});
test('a phone may join, check in, watch and administer, but not open a board or share one live', () => {
  for (const p of ['/live', '/live/ABCD', '/checkin/x', '/admin']) assert.ok(phoneMayOpen(p), p);
  for (const p of ['/', '/board/1', '/live/ABCD/share', '/prepare', '/livestock']) assert.ok(!phoneMayOpen(p), p);
});
