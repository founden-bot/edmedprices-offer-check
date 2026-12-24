// Opens pages as a new visitor, with and without the browser privacy signal, before and after "Accept", and prints whether an address parameter
// (a made-up id) is still held by the site itself. With the signal, tag containers are blocked too, as a blocking browser does. Advertising networks' own hosts are never reached.
import { chromium } from "playwright";
const ID = "t9x7k2m4q8w1e5r3"; const NET = /(revoffers|awin1|dwin1|emjcd|mczbf|everflow|katalys|impactcdn|pxf)\./;
const TAGS = /(googletagmanager|google-analytics|doubleclick|googlesyndication|googleadservices|clarity|facebook|bing|tiktok|hotjar|posthog)\./;
const b = await chromium.launch({ headless: true });
const UA = `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${b.version().split(".")[0]}.0.0.0 Safari/537.36`;
for (const u of process.env.URLS.split(",")) for (const signal of [false, true]) {
  const c = await b.newContext({ userAgent: UA, locale: "en-US", extraHTTPHeaders: signal ? { "Sec-GPC": "1" } : {} });
  if (signal) await c.addInitScript(() => Object.defineProperty(Navigator.prototype, "globalPrivacyControl", { get: () => true }));
  await c.route("**/*", (r) => { try { const h = new URL(r.request().url()).hostname; return NET.test(h) || (signal && TAGS.test(h)) ? r.abort() : r.continue(); } catch { return r.continue(); } });
  const own = new Set(); c.on("request", (r) => { if (r.method() === "POST" && new URL(r.url()).hostname.endsWith(new URL(u).hostname.replace(/^www\./, "")) && (r.postData() ?? "").includes(ID)) own.add(new URL(r.url()).pathname.slice(0, 60)); });
  const p = await c.newPage(); const look = async () => { const ck = await c.cookies(); const st = await p.evaluate((id) => [localStorage, sessionStorage].flatMap((s) => Object.keys(s).filter((k) => (s.getItem(k) ?? "").includes(id))), ID).catch(() => []); const w = await p.evaluate(() => ({ off: window.dhwMarketingDisabled ?? null, cb: window.Cookiebot?.consent?.marketing ?? null, resp: window.Cookiebot?.hasResponse ?? null })).catch(() => null); return { kept: ck.filter((k) => decodeURIComponent(k.value.replace(/%(?![0-9a-f]{2})/gi, "")).includes(ID)).map((k) => `${k.name} ${k.expires > 0 ? Math.round((k.expires - Date.now() / 1000) / 86400) + "d" : "session"}`), store: st, consent: ck.find((k) => /wt_consent|CookieConsent/.test(k.name))?.value.slice(0, 120) ?? null, page: w }; };
  const out = { page: new URL(u).hostname, signal };
  try { await p.goto(u, { waitUntil: "domcontentloaded", timeout: 40000 }); await p.waitForTimeout(8000); out.title = (await p.title()).slice(0, 60); out.words = await p.evaluate(() => document.body.innerText.split(/\s+/).length).catch(() => 0); out.load = await look();
    out.accept = await p.evaluate(() => { const e = [...document.querySelectorAll("button,a,[role=button]")].find((x) => /^(accept( all)?( cookies)?|allow all( cookies)?|i accept|got it)$/i.test((x.textContent ?? "").trim()) && x.getClientRects().length); if (e) e.click(); return e ? e.textContent.trim() : null; }); await p.waitForTimeout(5000); out.accepted = await look();
    await p.reload({ waitUntil: "domcontentloaded" }); await p.waitForTimeout(5000); out.reloaded = await look(); } catch (e) { out.error = String(e).slice(0, 120); }
  if (own.size) out.sentToItself = [...own]; console.log(JSON.stringify(out)); await c.close();
}
await b.close();
