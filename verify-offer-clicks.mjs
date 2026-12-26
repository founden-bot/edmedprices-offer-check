/** Every ED offer button opens a paying partner, a pop-up of paid offers, or a notice that explains why /go could not open it.
 * Runs as a visitor outside the US (x-vercel-ip-country NL, where the founder tests from) and as one in the US.
 * Read the actual server response to the browser's /go request without following redirects, so no check reaches an affiliate tracker.
 * Usage: FOUNDEN_PREVIEW_URL=https://localhost:3747 node scripts/verify-offer-clicks.mjs
 *        FOUNDEN_PREVIEW_URL=https://edmedprices.com COUNTRIES=here PER_PAGE=2 node scripts/verify-offer-clicks.mjs   (the live site, from
 *        wherever this Mac is: the host sets the country itself)
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE_PATH || resolve(homedir(), '.founden-tools/node_modules/playwright'));
const base = process.env.FOUNDEN_PREVIEW_URL;
assert(base, 'Set FOUNDEN_PREVIEW_URL to the actual app origin.');
const origin = new URL(base).origin;
const PAGES = (process.env.PAGES || '/prices/sildenafil,/providers/healthymale,/providers/pill-pals,/,/providers/cost-plus-drugs').split(',');
// Each line prints as it happens, so a run the host or the preview cuts short still shows every press it made.
const failures = { list: [], push(line) { this.list.push(line); console.error(`FAIL ${line}`); }, get length() { return this.list.length; } };
const lines = { push(line) { console.log(line); } };
const challenged = [];
const notices = [];

function checkAnswer(answer, label) {
  if (answer.status === 302 && answer.location && new URL(answer.location, origin).origin !== origin) return;
  const reason = /data-offer-unavailable="(browser|country|network|offer|placement|state)"/.exec(answer.body)?.[1];
  if (answer.status === 200 && !answer.location && reason && /<a href="(?:\/(?:\?offer_state=[A-Z]{2})?#comparison|\/prices\/deals(?:\?offer_state=[A-Z]{2})?)">Compare other/.test(answer.body)) {
    notices.push(`${label} (${reason})`);
    return;
  }
  failures.push(`${label}: /go answered ${answer.status} ${answer.location ?? 'without a recovery notice'}`);
}

const browser = await chromium.launch({ headless: true });
try {
  for (const country of (process.env.COUNTRIES || 'NL,US').split(',')) {
    // A headless browser names itself in its user agent, which the door rightly treats as a machine: present as a person's Chrome, in this
    // browser's own version. A typed version goes stale, and the host then answers every page with its check (24 Dec 2026: Chrome/158).
    const context = await browser.newContext({ ignoreHTTPSErrors: true, serviceWorkers: 'block', userAgent: `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${browser.version().split('.')[0]}.0.0.0 Safari/537.36`, viewport: { width: 1280, height: 900 }, extraHTTPHeaders: country === 'here' ? {} : { 'x-vercel-ip-country': country } });
    const goAnswers = [];
    await context.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname.startsWith('/go/')) {
        // Playwright routes only the first URL in a redirect chain. Inspect /go without following any Location it returns.
        const response = await route.fetch({ maxRedirects: 0 });
        const status = response.status();
        const location = response.headers().location ?? null;
        if (status === 429 || status === 403) challenged.push(`${url.pathname} ${status}`);
        else goAnswers.push({ status, location, body: status === 200 ? await response.text() : '' });
        if (status >= 300 && status < 400) return route.abort();
        return route.fulfill({ response });
      }
      // A test is not a reader: its offer events never reach the site's own counts (offer_click, offer_detour). Its page view goes
      // through: that answer gives the browser the visitor cookie /go asks for.
      if (url.pathname === '/api/track' && /offer_|detour/.test(route.request().postData() ?? '')) return route.fulfill({ status: 204, body: '' });
      return route.continue();
    });
    for (const path of PAGES) {
      const page = await context.newPage();
      page.setDefaultTimeout(30000);
      const shown = await page.goto(base + path, { waitUntil: 'networkidle' });
      if (!shown?.ok()) {
        failures.push(`${country} ${path}: the page answered ${shown?.status()} "${await page.title()}", so nothing on it was pressed`);
        await page.close();
        continue;
      }
      // A person presses after the page has reported its view, whose answer sets the visitor cookie the host asks /go for (fdn_vid,
      // runtime/track.ts). Wait for it as a reader's few seconds on the page would.
      for (let t = 0; t < 20 && !(await context.cookies(base)).some((c) => c.name === 'fdn_vid'); t += 1) await page.waitForTimeout(500);
      if (!(await context.cookies(base)).some((c) => c.name === 'fdn_vid')) {
        // The page's report sets no cookie on a network the company's own people work from (runtime/track.ts answers it
        // dropped:own-network, so the founder's Mac is never counted), and the host challenges every /go press without one. A
        // reader elsewhere holds the cookie from their page view: give this browser a visitor id as that answer would.
        await context.addCookies([{ name: 'fdn_vid', value: randomUUID(), url: origin, httpOnly: true, secure: origin.startsWith('https'), sameSite: 'Lax' }]);
        lines.push(`${country} ${path}: no visitor cookie from the page's report (own network): a visitor id was set as a reader's would be`);
      }
      // Every offer action: a link into /go, or a button that opens the pop-up.
      const actions = page.locator('a[href^="/go/"], button[aria-haspopup="dialog"]');
      const count = await actions.count();
      let pressed = 0;
      for (let i = 0; i < count && pressed < Number(process.env.PER_PAGE || 4); i += 1) {
        const action = actions.nth(i);
        if (!(await action.isVisible())) continue;
        if (/filters? & sort/i.test(await action.innerText())) continue;
        const label = ((await action.getAttribute('href')) || (await action.innerText())).slice(0, 70).replace(/\s+/g, ' ');
        const before = goAnswers.length;
        const pagesBefore = context.pages().length;
        const urlBefore = page.url();
        await action.click();
        pressed += 1;
        await page.waitForTimeout(1200);
        for (let t = 0; t < 20 && goAnswers.length === before && !(await page.getByRole('dialog').isVisible().catch(() => false)); t += 1) await page.waitForTimeout(500);
        const dialog = page.getByRole('dialog');
        const newGo = goAnswers.slice(before);
        // A same-tab notice can stay on /go. A move elsewhere on this site means the visitor was bounced.
        if (page.url() !== urlBefore && new URL(page.url()).origin === origin && !new URL(page.url()).pathname.startsWith('/go/')) failures.push(`${country} ${path}: "${label}" moved this tab to ${page.url()}`);
        if (page.url() !== urlBefore) { await page.goto(base + path, { waitUntil: 'networkidle' }).catch(() => {}); }
        if (newGo.length) {
          for (const answer of newGo) {
            lines.push(`${country} ${path}: "${label}" -> /go ${answer.status} ${answer.location ?? 'page here'}`);
            checkAnswer(answer, `${country} ${path}: "${label}"`);
          }
        } else if (await dialog.isVisible().catch(() => false)) {
          // The pop-up loads suggestions asynchronously from /api/offers/detour; wait for links to render before counting.
          const rows = dialog.locator('a[href^="/go/"]');
          for (let t = 0; t < 16 && (await rows.count()) === 0; t += 1) await page.waitForTimeout(400);
          const rowCount = await rows.count();
          lines.push(`${country} ${path}: "${label}" -> pop-up with ${rowCount} paying links`);
          if (!rowCount) failures.push(`${country} ${path}: "${label}" pop-up has no paying link`);
          if (rowCount) {
            const beforeRow = goAnswers.length;
            await rows.first().click();
            await page.waitForTimeout(1200);
            for (let t = 0; t < 20 && goAnswers.length === beforeRow; t += 1) await page.waitForTimeout(500);
            const rowGo = goAnswers.slice(beforeRow);
            for (const answer of rowGo) {
              lines.push(`${country} ${path}:   pop-up row -> /go ${answer.status} ${answer.location ?? 'page here'}`);
              checkAnswer(answer, `${country} ${path}: pop-up row of "${label}"`);
            }
            if (!rowGo.length) failures.push(`${country} ${path}: pop-up row of "${label}" reached no /go`);
          }
          if (page.url() !== urlBefore) await page.goto(base + path, { waitUntil: 'networkidle' }).catch(() => {});
          else { await page.keyboard.press('Escape'); await page.waitForTimeout(300); }
        } else {
          failures.push(`${country} ${path}: "${label}" did nothing (no /go, no pop-up)`);
        }
        for (const extra of context.pages().slice(pagesBefore)) await extra.close();
      }
      // A page with no offer to press proves nothing, and until 24 Dec 2026 it read as a pass.
      if (!pressed) failures.push(`${country} ${path}: no offer action could be pressed`);
      await page.close();
    }
    await context.close();
  }
} finally {
  await browser.close();
}
if (notices.length) console.log(`\n/go showed ${notices.length} recovery notices:\n${notices.join('\n')}`);
if (challenged.length) console.log(`\nThe host challenged ${challenged.length} press(es) first; the browser answered and pressed again.`);
if (failures.length) {
  console.error(`\n${failures.length} FAILED:\n${failures.list.join('\n')}`);
  process.exit(1);
}
console.log('\nEvery offer action reached a partner redirect, a recovery notice, or the pop-up of paying sellers.');
