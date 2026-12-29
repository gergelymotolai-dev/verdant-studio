/* Chromium for the test suites. The tutorial opens by itself in a browser that has never run the app, and to the app
 * every test is one, so it is skipped with its own button as soon as the page is ready. Pass { tour: true } to
 * newContext or newPage for a real first start (e2e_tutorial.js).
 * Don't write to localStorage from an init script instead: that early, a reloaded page can get the storage as it was
 * before the last edits, and tests that reopen a design fail now and then. */
const { chromium } = require('playwright');
const skip = () => addEventListener('DOMContentLoaded', () => { const b = document.querySelector('[data-tour="skip"]'); if (b) b.click(); });
async function launch(options) {
  const b = await chromium.launch(options), context = b.newContext.bind(b);
  b.newContext = async ({ tour, ...o } = {}) => { const ctx = await context({ locale: 'en-US', ...o }); ctx.setDefaultNavigationTimeout(180000); if (!tour) await ctx.addInitScript(skip); return ctx; };   // the same language on every computer (“Nov 14”). With several suites side by side a page can take a minute to load
  b.newPage = async (o) => (await b.newContext(o)).newPage();
  return b;
}
module.exports = { chromium: { launch } };
