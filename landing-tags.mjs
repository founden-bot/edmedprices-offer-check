// Opens sellers' own pages as a new US visitor with a made-up id in the address and prints where that id is still held (cookies, storage), which
// requests carried it, and which outside hosts the page asked. Advertising networks' own hosts are never reached.
import { chromium } from "playwright";
const ID = "t9x7k2m4q8w1e5r3"; const NET = /(revoffers|awin1|dwin1|emjcd|mczbf|everflow|katalys|impactcdn|pxf|trackcb|cbdaffs|t\.firstpromoter|vgpwm8trk|xfnjwej33dd|hic8pmwa5i|afftrack|tkqlhce|kqzyfj|anrdoezrs)\b/;
const b = await chromium.launch({ headless: true });
const UA = `Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1`;
const DESK = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${b.version().split(".")[0]}.0.0.0 Safari/537.36`;
const run = async (u) => {
  const site = new URL(u).hostname.split(".").slice(-2).join(".");
  const c = await b.newContext({ userAgent: u.includes("&phone") ? UA : DESK, locale: "en-US" });
  const cut = new Set(), carried = new Set(), hosts = new Set();
  await c.route("**/*", (r) => { const q = r.request(); let h = ""; try { h = new URL(q.url()).hostname; } catch {} const has = (q.url() + (q.postData() ?? "")).includes(ID);
    if (!h.endsWith(site)) hosts.add(h); if (has && q.resourceType() !== "document") carried.add(`${q.method()} ${h}${new URL(q.url()).pathname.slice(0, 50)}`);
    if (NET.test(h)) { cut.add(`${h}${has ? " WITH ID" : ""}`); return r.abort(); } return r.continue(); });
  const p = await c.newPage(); const out = { page: u.replace(/[?&]?[\w]+=[^&]*t9x7k2m4q8w1e5r3[^&]*/g, "").slice(0, 90) };
  const look = async () => { const ck = await c.cookies(); const st = await p.evaluate((id) => [localStorage, sessionStorage].flatMap((s, i) => Object.keys(s).filter((k) => (s.getItem(k) ?? "").includes(id)).map((k) => (i ? "session:" : "local:") + k)), ID).catch(() => []);
    return [...ck.filter((k) => k.value.includes(ID)).map((k) => `${k.name}@${k.domain} ${k.expires > 0 ? Math.round((k.expires - Date.now() / 1000) / 86400) + "d" : "session"}`), ...st]; };
  try { await p.goto(u, { waitUntil: "domcontentloaded", timeout: 40000 }); await p.waitForTimeout(9000); out.title = (await p.title()).slice(0, 60); out.at = p.url().slice(0, 160); out.load = await look();
    const links = await p.evaluate((id) => [...document.querySelectorAll("a[href]")].filter((a) => a.href.includes(id)).map((a) => a.href.slice(0, 120)).slice(0, 3), ID); if (links.length) out.links = links;
    const next = await p.evaluate(() => { const e = [...document.querySelectorAll("a[href],button")].find((x) => /get started|start (now|your|my|visit)|begin|see if|continue|order now|add to cart|buy now|free (visit|consult)/i.test(x.textContent ?? "") && x.getClientRects().length); if (e) e.click(); return e ? e.textContent.trim().slice(0, 40) : null; });
    if (next) { await p.waitForTimeout(7000); out.pressed = next; out.then = p.url().slice(0, 160); out.after = await look(); }
  } catch (e) { out.error = String(e).slice(0, 140); }
  out.cut = [...cut]; out.carried = [...carried].slice(0, 12); out.hosts = [...hosts].slice(0, 30); await c.close(); console.log(JSON.stringify(out)); };
const q = process.env.URLS.split(","); await Promise.all([0, 1, 2, 3].map(async () => { for (let u; (u = q.shift());) await run(u); })); await b.close();
