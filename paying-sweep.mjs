// Every buyer page of the live sitemap: does it offer a paying seller (a /go/ link) and say the referral line once?
import { createRequire } from 'node:module'; import { homedir } from 'node:os'; import { resolve } from 'node:path'; import { readFileSync, appendFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE_PATH || resolve(homedir(), '.founden-tools/node_modules/playwright'));
const base = 'https://edmedprices.com';
const LINE = 'Some of the links are from our partners. We might earn a commission if you click one.';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';
const [listFile, outFile] = process.argv.slice(2);
const paths = readFileSync(listFile, 'utf8').split('\n').filter(Boolean);
const browser = await chromium.launch({ headless: true, args: ['--blink-settings=imagesEnabled=false'] });
for (const p of paths) {
  const ctx = await browser.newContext({ userAgent: UA, viewport: { width: 390, height: 844 } });
  await ctx.route('**/*', r => { const u = new URL(r.request().url()); return (u.origin !== base && !u.hostname.endsWith('vercel.com') && !u.hostname.endsWith('vercel.app')) || ['image','media','font'].includes(r.request().resourceType()) || u.pathname.startsWith('/go/') || u.pathname === '/api/track' ? r.abort() : r.continue(); });
  const page = await ctx.newPage();
  let row;
  try {
    const res = await page.goto(base + p, { waitUntil: 'domcontentloaded', timeout: 90000 });
    for (let i = 0; i < 12 && /Security Checkpoint|Vercel/i.test(await page.title()); i++) await page.waitForTimeout(2500);
    await page.waitForTimeout(1500);
    const r = await page.evaluate((LINE) => {
      const text = document.body.innerText.replace(/\s+/g, ' ');
      const go = [...document.querySelectorAll('a[href^="/go/"]')];
      const firstGo = go.length ? go[0].getBoundingClientRect().top + window.scrollY : null;
      return { go: go.length, firstGoY: firstGo === null ? null : Math.round(firstGo), popups: document.querySelectorAll('button[aria-haspopup="dialog"]').length,
        lines: text.split(LINE).length - 1, old: (text.match(/referral fee/gi) || []).length, h1: document.querySelector('h1')?.innerText.slice(0, 60) ?? null };
    }, LINE);
    row = { p, status: res?.status() ?? 0, title: (await page.title()).slice(0, 40), ...r };
  } catch (e) { row = { p, error: String(e).slice(0, 100) }; }
  appendFileSync(outFile, JSON.stringify(row) + '\n');
  await ctx.close();
  await new Promise(r => setTimeout(r, 3000));
}
await browser.close();
