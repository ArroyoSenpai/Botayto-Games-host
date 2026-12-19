// =====================================================================
//  Botayto Games — مشغّل استضافة البوتات (nex-host / Pterodactyl)
//  ارفع الملفات، عدّل settings.env، واضغط Start. هذا الملف:
//   1) يقرأ الإعدادات من settings.env
//   2) ينزّل cloudflared (مرة واحدة) ويفتح نفق HTTPS مجاني لـ Discord
//   3) يشغّل خادم اللعبة، ويعيد فتح النفق تلقائياً لو انقطع
//  الرابط يتغير عند كل تشغيل جديد للنفق — يُطبع هنا وفي LINK.txt (وفي Discord لو وضعت Webhook)
// =====================================================================
import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import os from 'node:os';
import { spawn } from 'node:child_process';
import tls from 'node:tls';

const ROOT = import.meta.dirname;
const log = (...a) => console.log('[Botayto]', ...a);

// ---------- 1) الإعدادات ----------
const envFile = path.join(ROOT, 'settings.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !line.trim().startsWith('#') && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
const need = { DISCORD_CLIENT_ID: /^\d{17,20}$/, DISCORD_CLIENT_SECRET: /^.{10,}$/, OWNER_IDS: /^[\d,]+$/ };
const bad = Object.entries(need).filter(([k, re]) => !re.test(process.env[k] ?? '') || /PUT_/.test(process.env[k] ?? ''));
if (bad.length) {
  log('✖ عدّل ملف settings.env أولاً (من لوحة الملفات) ثم اضغط Restart. القيم الناقصة:', bad.map(([k]) => k).join(', '));
  process.exit(1);
}
const PORT = Number(process.env.BOTAYTO_PORT || 3001);
Object.assign(process.env, {
  NODE_ENV: 'production', PORT: String(PORT), HOST: '127.0.0.1', TRUST_PROXY: '1',
  DATA_DIR: process.env.DATA_DIR || path.join(ROOT, 'data'),
  DEV_ALLOW_GUEST: 'false', ECON_ALLOW_GUEST: 'false', DEV_ADMIN_LOGIN: 'false',
});
if (!process.env.DISCORD_BOT_TOKEN) delete process.env.DISCORD_BOT_TOKEN;

// ---------- 2) cloudflared ----------
const arch = { x64: 'amd64', arm64: 'arm64', arm: 'arm' }[os.arch()] ?? 'amd64';
const BIN = path.join(ROOT, 'bin', 'cloudflared');
function download(url, dest, hops = 0) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'user-agent': 'botayto' } }, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && hops < 6) { res.resume(); return download(new URL(res.headers.location, url).href, dest, hops + 1).then(resolve, reject); }
      if (res.statusCode !== 200) { res.resume(); return reject(new Error('HTTP ' + res.statusCode)); }
      const tmp = dest + '.part'; const f = fs.createWriteStream(tmp);
      res.pipe(f); f.on('finish', () => f.close(() => { fs.renameSync(tmp, dest); resolve(); })); f.on('error', reject);
    }).on('error', reject);
  });
}
async function ensureCloudflared() {
  if (fs.existsSync(BIN) && fs.statSync(BIN).size > 1e6) return;
  fs.mkdirSync(path.dirname(BIN), { recursive: true });
  log(`⬇️  تنزيل cloudflared (${arch}) — مرة واحدة فقط…`);
  await download(`https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-${arch}`, BIN);
  fs.chmodSync(BIN, 0o755);
}

let currentLink = null;
async function announce(link) {
  currentLink = link;
  const host = link.replace('https://', '');
  fs.writeFileSync(path.join(ROOT, 'LINK.txt'), `${link}\n\nDiscord Developer Portal:\n  Activities -> URL Mappings -> "/" : ${host}\n  OAuth2 -> Redirects : ${link}/admin/callback\n`);
  console.log(`\n==================== Botayto Games ====================\n  الرابط الجديد: ${link}\n  1) Discord Developer Portal > Activities > URL Mappings > سطر "/" :\n       ${host}\n  2) OAuth2 > Redirects (للوحة الإدارة):\n       ${link}/admin/callback\n  لوحة الإدارة: ${link}/admin/\n=======================================================\n`);
  const hook = process.env.DISCORD_WEBHOOK_URL;
  if (hook && /^https:\/\/(discord|discordapp)\.com\/api\/webhooks\//.test(hook)) {
    const body = JSON.stringify({ content: `🥔 **Botayto Games** — رابط جديد للنفق:\nURL Mapping \`/\` ← \`${host}\`\nRedirect ← \`${link}/admin/callback\`` });
    const req = https.request(hook, { method: 'POST', headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) } }, (r) => r.resume());
    req.on('error', () => {}); req.end(body);
  }
}
// بعض الاستضافات ما فيها شهادات النظام (x509: certificate signed by unknown authority).
// نكتب شهادات Node الموثوقة في ملف ونعطيه لـ cloudflared عبر SSL_CERT_FILE.
const CA_FILE = path.join(ROOT, 'bin', 'ca-certificates.pem');
function caEnv() {
  try { fs.mkdirSync(path.dirname(CA_FILE), { recursive: true }); fs.writeFileSync(CA_FILE, tls.rootCertificates.join('\n') + '\n'); }
  catch (e) { log('تعذر كتابة ملف الشهادات:', e.message); return process.env; }
  return { ...process.env, SSL_CERT_FILE: CA_FILE };
}
let backoff = 5000;
function startTunnel() {
  // http2 (TCP 443) يعمل في استضافات تمنع QUIC/UDP
  const p = spawn(BIN, ['tunnel', '--no-autoupdate', '--protocol', 'http2', '--url', `http://127.0.0.1:${PORT}`], { stdio: ['ignore', 'pipe', 'pipe'], env: caEnv() });
  const started = Date.now();
  const onData = (buf) => {
    const s = buf.toString();
    const m = s.match(/https:\/\/(?!api\.)[a-z0-9]+(?:-[a-z0-9]+)+\.trycloudflare\.com/); // الرابط العشوائي (كلمات بشرطات)، وليس api.trycloudflare.com في رسائل الخطأ
    if (m && m[0] !== currentLink) announce(m[0]);
  };
  p.stdout.on('data', onData); p.stderr.on('data', onData);
  let lastErr = '';
  p.stderr.on('data', (b) => { const l = b.toString().split('\n').filter(x => / ERR |failed/i.test(x)).pop(); if (l) lastErr = l.slice(0, 200); });
  p.on('exit', (code) => {
    if (lastErr) log('سبب توقف النفق:', lastErr);
    backoff = Date.now() - started > 60000 ? 5000 : Math.min(backoff * 2, 120000);
    log(`⚠️  النفق توقف (${code}) — إعادة فتحه بعد ${Math.round(backoff / 1000)} ثانية…`);
    setTimeout(startTunnel, backoff);
  });
}

// ---------- 3) التشغيل ----------
process.on('unhandledRejection', (e) => log('خطأ:', e?.message ?? e));
await import('./server/src/index.js');
try { await ensureCloudflared(); startTunnel(); }
catch (e) { log('✖ تعذر تنزيل cloudflared:', e.message, '— الاستضافة قد تمنع التنزيل. ارفع الملف يدوياً إلى bin/cloudflared'); }
