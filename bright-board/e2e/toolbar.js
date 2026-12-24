// Which toolbar the browser suites work with. Most were written for the full one and set it here
// before a page opens; m6-simple.js checks the clean board a person sees first, by setting
// `toolbar.mode` to 'simple' before it opens a page.
export const toolbar = { mode: 'full' };
export function withToolbar(chromium) {
  const launch = chromium.launch.bind(chromium);
  return {
    async launch(...a) {
      const browser = await launch(...a), make = browser.newContext.bind(browser);
      browser.newContext = async (o) => {
        const ctx = await make(o);
        if (toolbar.mode === 'full') await ctx.addInitScript(() => { try { localStorage.getItem('bb-toolbar') || localStorage.setItem('bb-toolbar', 'full'); } catch { /* a page without storage */ } });
        return ctx;
      };
      browser.newPage = async (o) => (await browser.newContext(o)).newPage();
      return browser;
    },
  };
}
// Presses B and opens one of its groups: in the card with the full toolbar, as a tray at the foot of
// the clean board.
export async function openTools(page, group) {
  await page.locator('.launcher').click();
  if (!group) return page.locator('.launcher-menu');
  await page.locator('.launcher-menu .cat').filter({ hasText: new RegExp(`^${group}`) }).click();
  return page.locator('.launcher-menu, .tray').first();
}
// The way home, and the name of the board: on the bar of the full toolbar, behind B on the clean board.
export async function goHome(page) {
  const b = page.getByRole('button', { name: 'Bright Board home' });
  if (!await b.count()) await openTools(page);
  await b.click();
}
export async function boardTitle(page, name) {
  await openTools(page); const t = page.getByLabel('Board title');
  if (name) await t.fill(name);
  const now = await t.inputValue(); await page.getByRole('button', { name: 'Close tools' }).click();
  return now;
}
