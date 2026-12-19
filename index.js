// =====================================================================
//  Botayto Games — مشغّل استضافة البوتات (nex-host / Pterodactyl)
//  ارفع الملفات، عدّل settings.env، واضغط Start. هذا الملف:
//   1) يقرأ الإعدادات من settings.env
//   2) ينزّل cloudflared (مرة واحدة) ويفتح نفق HTTPS مجاني لـ Discord
//   3) يتحقق من GitHub: إذا فيه نسخة جديدة ينزّلها ويركّبها (لا يلمس settings.env ولا data)
//   4) يشغّل خادم اللعبة، ويعيد فتح النفق تلقائياً لو انقطع
//  الرابط يتغير عند كل تشغيل جديد للنفق — يُطبع هنا وفي LINK.txt (وفي Discord لو وضعت Webhook)
// =====================================================================
import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import http from 'node:http';
import os from 'node:os';
import { spawn } from 'node:child_process';
import tls from 'node:tls';
import zlib from 'node:zlib';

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


// ---------- التحديث التلقائي من GitHub ----------
// update.json يحدد المستودع. لإيقافه: AUTO_UPDATE=false في settings.env. لمستودع خاص: GITHUB_TOKEN=... (قراءة فقط)
const UPD = (() => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'update.json'), 'utf8')); } catch { return {}; } })();
const REPO = process.env.AUTO_UPDATE_REPO || UPD.repo || 'ArroyoSenpai/botayto-games-host', BRANCH = process.env.AUTO_UPDATE_BRANCH || UPD.branch || 'main';
const PARTS = ['server/src', 'server/public', 'server/package.json', 'client/dist', 'shared', 'node_modules', 'package.json', 'package-lock.json', 'index.js', 'update.json', 'README-HOST.md', 'logo-1024.png'];
const API = process.env.UPDATE_API_BASE || 'https://api.github.com';   // للاختبار فقط
const VFILE = path.join(ROOT, '.version'), SKIP = path.join(ROOT, '.skip-version'), NEW = path.join(ROOT, '.update-new'), OLD = path.join(ROOT, '.update-old');
const readOr = (f, d = '') => { try { return fs.readFileSync(f, 'utf8').trim(); } catch { return d; } };
function fetchBuf(url, hops = 0) {
  return new Promise((resolve, reject) => {
    const h = { 'user-agent': 'botayto-updater', accept: url.includes('/commits/') ? 'application/vnd.github.sha' : '*/*' };
    if (process.env.GITHUB_TOKEN && /api\.github\.com/.test(url)) h.authorization = 'Bearer ' + process.env.GITHUB_TOKEN;
    const req = (url.startsWith('http:') ? http : https).get(url, { headers: h, timeout: 60000 }, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && hops < 6) { res.resume(); return fetchBuf(new URL(res.headers.location, url).href, hops + 1).then(resolve, reject); }
      if (res.statusCode !== 200) { res.resume(); return reject(new Error('HTTP ' + res.statusCode)); }
      const chunks = []; res.on('data', c => chunks.push(c)); res.on('end', () => resolve(Buffer.concat(chunks))); res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('timeout'))); req.on('error', reject);
  });
}
// فك tar.gz بدون أي مكتبة (يدعم أسماء pax الطويلة والروابط الرمزية)
function untar(buf, dest) {
  const tar = zlib.gunzipSync(buf); let off = 0, pax = {}, files = 0;
  const str = (a, b) => tar.subarray(off + a, off + b).toString('utf8').replace(/\0.*$/s, '');
  while (off + 512 <= tar.length) {
    if (tar[off] === 0) break;
    const size = parseInt(str(124, 136).trim() || '0', 8), type = String.fromCharCode(tar[off + 156] || 48), mode = parseInt(str(100, 108).trim() || '644', 8);
    let name = str(345, 500) ? str(345, 500) + '/' + str(0, 100) : str(0, 100), link = str(157, 257);
    const body = tar.subarray(off + 512, off + 512 + size); off += 512 + Math.ceil(size / 512) * 512;
    if (type === 'x' || type === 'g') { if (type === 'x') { pax = {}; for (const rec of body.toString('utf8').split('\n')) { const m = rec.match(/^\d+ ([^=]+)=(.*)$/s); if (m) pax[m[1]] = m[2]; } } continue; }
    if (type === 'L') { pax = { path: body.toString('utf8').replace(/\0.*$/s, '') }; continue; }
    if (pax.path) name = pax.path; if (pax.linkpath) link = pax.linkpath; pax = {};
    const rel = name.split('/').slice(1).join('/'); if (!rel) continue;               // أول مجلد = repo-sha
    const out = path.join(dest, rel); if (!out.startsWith(dest + path.sep)) continue;     // حماية من ../
    if (type === '5') fs.mkdirSync(out, { recursive: true });
    else if (type === '2') { fs.mkdirSync(path.dirname(out), { recursive: true }); try { fs.symlinkSync(link, out); } catch {} }
    else if (type === '0' || type === '\0' || type === '7') { fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, body); if (mode & 0o111) fs.chmodSync(out, 0o755); files++; }
  }
  return files;
}
function swapIn() {
  fs.rmSync(OLD, { recursive: true, force: true });
  for (const p of PARTS) {
    const n = path.join(NEW, p), cur = path.join(ROOT, p), bak = path.join(OLD, p);
    if (!fs.existsSync(n)) continue;
    if (fs.existsSync(cur)) { fs.mkdirSync(path.dirname(bak), { recursive: true }); fs.renameSync(cur, bak); }
    fs.mkdirSync(path.dirname(cur), { recursive: true }); fs.renameSync(n, cur);
  }
  fs.rmSync(NEW, { recursive: true, force: true });
}
function rollback() {
  if (!fs.existsSync(OLD)) return false;
  for (const p of PARTS) { const bak = path.join(OLD, p), cur = path.join(ROOT, p); if (!fs.existsSync(bak)) continue; fs.rmSync(cur, { recursive: true, force: true }); fs.renameSync(bak, cur); }
  fs.rmSync(OLD, { recursive: true, force: true }); return true;
}
async function autoUpdate() {
  if (process.env.AUTO_UPDATE === 'false' || !REPO || !/^[\w.-]+\/[\w.-]+$/.test(REPO)) return;
  try {
    const sha = (await fetchBuf(`${API}/repos/${REPO}/commits/${encodeURIComponent(BRANCH)}`)).toString().trim();
    if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error('رد غير متوقع من GitHub');
    if (sha === readOr(VFILE)) { log(`✔ النسخة محدّثة (${sha.slice(0, 7)})`); return; }
    if (sha === readOr(SKIP)) { log(`⚠️ النسخة ${sha.slice(0, 7)} فشلت سابقاً — تشغيل النسخة الحالية`); return; }
    log(`⬇️  تحديث جديد من GitHub (${sha.slice(0, 7)}) — جاري التنزيل…`);
    const tgz = await fetchBuf(`${API}/repos/${REPO}/tarball/${sha}`);
    fs.rmSync(NEW, { recursive: true, force: true }); fs.mkdirSync(NEW, { recursive: true });
    const n = untar(tgz, NEW);
    if (!fs.existsSync(path.join(NEW, 'server/src/index.js'))) throw new Error('الحزمة لا تحتوي server/src/index.js');
    swapIn(); fs.writeFileSync(VFILE, sha);
    log(`✔ تم التحديث (${n} ملف) — settings.env والبيانات لم تتغير`);
  } catch (e) { fs.rmSync(NEW, { recursive: true, force: true }); log('⚠️ تعذر التحقق من التحديثات (' + e.message + ') — تشغيل النسخة الحالية'); }
}

// ---------- 3) التشغيل ----------
process.on('unhandledRejection', (e) => log('خطأ:', e?.message ?? e));
await autoUpdate();
if (process.argv.includes('--update-only')) process.exit(0);
try { await import('./server/src/index.js'); setTimeout(() => fs.rmSync(OLD, { recursive: true, force: true }), 90000).unref(); }
catch (e) {
  log('✖ الخادم لم يشتغل:', e?.stack ?? e);
  if (rollback()) { fs.writeFileSync(SKIP, readOr(VFILE)); fs.rmSync(VFILE, { force: true }); log('↩️ رجّعت النسخة السابقة. اضغط Restart.'); }
  process.exit(1);
}
try { await ensureCloudflared(); startTunnel(); }
catch (e) { log('✖ تعذر تنزيل cloudflared:', e.message, '— الاستضافة قد تمنع التنزيل. ارفع الملف يدوياً إلى bin/cloudflared'); }
