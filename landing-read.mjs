// Opens a page as an ordinary US visitor and prints which script hosts it asks for before and after its cookie banner is accepted, and whether the
// made-up id in the address is still there after its first button. The measuring hosts named in CUT are never reached.
import { chromium } from "playwright";
const ID = "t9x7k2m4q8w1e5r3";
const CUT = /(revoffers|katalys|awin1|dwin1|impactcdn|pxf|mczbf|emjcd)\./;
const urls = (process.env.URLS ?? "").split(",").filter(Boolean);
const b = await chromium.launch();
const ver = b.version().split(".")[0];
const UA = `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${ver}.0.0.0 Safari/537.36`;
async function read(url, accept) {
  const c = await b.newContext({ userAgent: UA, locale: "en-US", timezoneId: "America/Chicago", viewport: { width: 1280, height: 900 } });
  const p = await c.newPage(); const cut = []; let stage = "landing";
  await c.route("**/*", (r) => { const u = r.request().url(); if (u.startsWith("http") && CUT.test(new URL(u).hostname)) { cut.push(`${stage}:${new URL(u).hostname}`); return r.abort(); } return r.continue(); });
  const u = new URL(url); u.searchParams.set("transaction_id", ID);
  const o = { page: u.hostname + u.pathname, accept };
  try { o.status = (await p.goto(u.href, { waitUntil: "domcontentloaded", timeout: 35000 }))?.status(); } catch (e) { o.status = String(e).slice(0, 80); }
  await p.waitForTimeout(8000);
  o.banner = await p.getByRole("button", { name: /accept|allow all|agree/i }).allTextContents().catch(() => []);
  if (accept && o.banner.length) { stage = "accepted"; await p.getByRole("button", { name: /accept|allow all|agree/i }).first().click({ timeout: 5000 }).catch((e) => { o.acceptError = String(e).slice(0, 80); }); await p.waitForTimeout(5000); }
  o.title = (await p.title().catch(() => "")).slice(0, 70);
  o.words = await p.evaluate(() => (document.body?.innerText ?? "").split(/\s+/).length).catch(() => 0);
  o.scripts = await p.evaluate(() => [...new Set(performance.getEntriesByType("resource").filter((r) => r.initiatorType === "script").map((r) => new URL(r.name).hostname))].slice(0, 20)).catch(() => []);
  o.kept = [...(await c.cookies()).filter((k) => k.value.includes(ID)).map((k) => "cookie " + k.name), ...(await p.evaluate((id) => [localStorage, sessionStorage].flatMap((s) => Object.keys(s).filter((k) => (s.getItem(k) ?? "").includes(id))), ID).catch(() => []))];
  o.consent = await p.evaluate(() => (window.dataLayer ?? []).map((x) => { try { return JSON.stringify(x); } catch { return ""; } }).filter((x) => /consent/i.test(x)).map((x) => x.slice(0, 300)).slice(0, 4)).catch(() => []);
  o.gcs = await p.evaluate(() => { const e = window.google_tag_data?.ics?.entries; return e ? JSON.stringify(Object.fromEntries(Object.entries(e).map(([k, v]) => [k, { default: v.default, update: v.update, implicit: v.implicit, region: v.region }]))).slice(0, 700) : null; }).catch(() => null);
  const next = await p.evaluate(() => [...document.querySelectorAll("a[href]")].map((a) => a.href).find((h) => new URL(h).hostname !== location.hostname && new URL(h).hostname.split(".").slice(-2).join(".") === location.hostname.split(".").slice(-2).join(".")) ?? null).catch(() => null);
  if (next) { stage = "next"; const link = p.locator(`a[href="${next}"]`).first(); const pop = c.waitForEvent("page", { timeout: 9000 }).catch(() => null);
    await link.evaluate((a) => a.click()).catch(() => {}); await p.waitForTimeout(8000); const q = (await Promise.race([pop, Promise.resolve(null)])) ?? p; o.next = q.url().split("?")[0]; o.nextHasId = q.url().includes(ID); }
  o.asked = [...new Set(cut)]; await c.close(); return o;
}
const jobs = urls.flatMap((u) => [[u, false], [u, true]]);
const out = await Promise.all(jobs.map((j) => read(...j).catch((e) => ({ page: j[0], accept: j[1], error: String(e).slice(0, 200) }))));
for (const o of out) console.log(JSON.stringify(o));
await b.close();
