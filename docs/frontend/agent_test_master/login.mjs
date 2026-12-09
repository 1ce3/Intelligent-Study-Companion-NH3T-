// usage: node login.mjs <a|b|c|d> <width> <height>  -> saves state-<x>.json + login-<x>.png
import { chromium } from 'playwright';
const [x = 'a', w = '1440', h = '900'] = process.argv.slice(2);
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: +w, height: +h } });
const p = await ctx.newPage();
const r = await p.request.post('http://localhost:8000/api/auth/login', { data: { email: `aerostudy.uxagent.${x}@gmail.com`, password: 'UxAgent!Test2026' } });
console.log('login', r.status());
await p.goto('http://localhost:8000/'); await p.waitForTimeout(2500);
await p.screenshot({ path: `login-${x}.png` });
await ctx.storageState({ path: `state-${x}.json` });
await b.close();
