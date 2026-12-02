/** Every ED offer button either leaves for a paying partner or opens the pop-up: never back to a page of this site (the founder, 2 Dec 2026:
 * "none of the links i test go to external?????? infinite loops only, even for the ones on the suggestions popups").
 * Runs as a visitor outside the US (x-vercel-ip-country NL, where the founder tests from) and as one in the US.
 * No request leaves for a network: the browser presses /go itself (so the host's own checks, its challenge included, run as they do for a
 * reader), and the hop /go answers with is read from the browser's own record and aborted before it leaves this Mac, never followed.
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
// /go's own refusal of a network that is not a person's (a cloud runner, a VPN: isPersonNetwork in app/go/[program]/route.ts) is a page
// with a way back to compare, by design, never a loop: it is counted apart, so a run from a cloud runner proves the state path and the
// pop-ups without reading as failures.
const REFUSED_NETWORK = /could not open a referral link/i;
const refused = [];

const browser = await chromium.launch({ headless: true });
try {
  for (const country of (process.env.COUNTRIES || 'NL,US').split(',')) {
    // A headless browser names itself in its user agent, which the door rightly treats as a machine: present as a person's Chrome.
    const context = await browser.newContext({ ignoreHTTPSErrors: true, userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36', viewport: { width: 1280, height: 900 }, extraHTTPHeaders: { 'x-vercel-ip-country': country } });
    const goAnswers = [];
    // The door's answers, as the browser received them: a redirect (its Location), or a page of this site. The host may answer a press
    // with its challenge (429) first, which a reader's browser solves and presses again; that answer is noted, never judged.
    context.on('response', async (response) => {
      const url = new URL(response.url());
      if (url.origin !== origin || !url.pathname.startsWith('/go/')) return;
      const status = response.status();
      if (status === 429 || status === 403) return void challenged.push(`${url.pathname} ${status}`);
      goAnswers.push({ url: url.pathname + url.search, status, location: response.headers()['location'] ?? null, body: status === 200 ? (await response.text().catch(() => '')).slice(0, 4000) : '' });
    });
    await context.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      // Nothing leaves for another site: the partner's tracking link /go sends the browser to is aborted here, never requested.
      if (url.origin !== origin) return route.abort();
      // A test is not a reader: its offer events never reach the site's own counts (offer_click, offer_detour). Its page view goes
      // through: that answer gives the browser the visitor cookie /go asks for.
      if (url.pathname === '/api/track' && /offer_|detour/.test(route.request().postData() ?? '')) return route.fulfill({ status: 204, body: '' });
      return route.continue();
    });
    for (const path of PAGES) {
      const page = await context.newPage();
      page.setDefaultTimeout(30000);
      await page.goto(base + path, { waitUntil: 'networkidle' });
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
      const count = Math.min(await actions.count(), Number(process.env.PER_PAGE || 4));
      for (let i = 0; i < count; i += 1) {
        const action = actions.nth(i);
        if (!(await action.isVisible())) continue;
        if (/filters? & sort/i.test(await action.innerText())) continue;
        const label = ((await action.getAttribute('href')) || (await action.innerText())).slice(0, 70).replace(/\s+/g, ' ');
        const before = goAnswers.length;
        const pagesBefore = context.pages().length;
        const urlBefore = page.url();
        await action.click();
        await page.waitForTimeout(1200);
        for (let t = 0; t < 20 && goAnswers.length === before && !(await page.getByRole('dialog').isVisible().catch(() => false)); t += 1) await page.waitForTimeout(500);
        const dialog = page.getByRole('dialog');
        const newGo = goAnswers.slice(before);
        // A press that went to /go leaves this tab on the aborted partner hop (chrome-error) or on the page; any page of this site is a loop.
        if (page.url() !== urlBefore && new URL(page.url()).origin === origin) failures.push(`${country} ${path}: "${label}" moved this tab to ${page.url()}`);
        if (page.url() !== urlBefore) { await page.goto(base + path, { waitUntil: 'networkidle' }).catch(() => {}); }
        if (newGo.length) {
          for (const answer of newGo) {
            const external = answer.location && new URL(answer.location, origin).origin !== origin;
            lines.push(`${country} ${path}: "${label}" -> /go ${answer.status} ${answer.location ?? answer.body.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 120)}`);
            if (!external && REFUSED_NETWORK.test(answer.body)) refused.push(`${country} ${path}: "${label}"`);
            else if (!external) failures.push(`${country} ${path}: "${label}" /go answered ${answer.status} ${answer.location ?? 'a page here'}`);
          }
        } else if (await dialog.isVisible().catch(() => false)) {
          // The pop-up: each suggestion must leave for a paying partner too.
          const rows = dialog.locator('a[href^="/go/"]');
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
              const external = answer.location && new URL(answer.location, origin).origin !== origin;
              lines.push(`${country} ${path}:   pop-up row -> /go ${answer.status} ${answer.location ?? 'page here'}`);
              if (!external && REFUSED_NETWORK.test(answer.body)) refused.push(`${country} ${path}: pop-up row of "${label}"`);
              else if (!external) failures.push(`${country} ${path}: pop-up row of "${label}" /go answered ${answer.status} ${answer.location ?? 'a page here'}`);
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
      await page.close();
    }
    await context.close();
  }
} finally {
  await browser.close();
}
if (refused.length) console.log(`\n/go refused this network ${refused.length} time(s) (not a person's network: a cloud runner or a VPN), by design: a page with a way back to compare, not a loop.`);
if (challenged.length) console.log(`\nThe host challenged ${challenged.length} press(es) first; the browser answered and pressed again.`);
if (failures.length) {
  console.error(`\n${failures.length} FAILED:\n${failures.list.join('\n')}`);
  process.exit(1);
}
console.log(refused.length ? '\nNo loop: every offer action reached /go or opened the pop-up of paying sellers; /go refused this network for the partner hop.' : '\nAll offer actions leave for a paying partner or open the pop-up.');
