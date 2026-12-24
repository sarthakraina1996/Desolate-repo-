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
// Presses B and opens one of its groups.
export async function openTools(page, group) {
  await page.locator('.launcher').click();
  if (group) await page.locator('.launcher-menu .cat').filter({ hasText: new RegExp(`^${group}`) }).click();
  return page.locator('.launcher-menu');
}
