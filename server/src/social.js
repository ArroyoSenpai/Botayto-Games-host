// الأصدقاء: طلب صداقة ← الطرف الثاني يقبل أو يرفض (ويوصل للمرسل إشعار بالنتيجة). نعرض مين متصل ووين هو.
// الدعوة للغرفة من داخل اللعبة (بدل دعوة Discord): للأصدقاء بس، وتشتغل حتى لو الغرفة خاصة أو بسيرفر Discord ثاني.
import { store } from './store.js';
import * as Rooms from './rooms.js';

const E = (code, extra) => Object.assign(new Error(code), { code, ...extra });
const MAX_FRIENDS = 200, MAX_PENDING = 50;
const rate = new Map();   // userId -> [timestamps] لطلبات الصداقة
function limit(userId, n = 20, ms = 60_000) {
  const now = Date.now(), ts = (rate.get(userId) ?? []).filter(t => now - t < ms);
  if (ts.length >= n) throw E('rate_limited');
  ts.push(now); rate.set(userId, ts);
}
const avUrl = (id, a) => (!a ? null : String(a).startsWith('http') ? a : `https://cdn.discordapp.com/avatars/${id}/${a}.png?size=128`);
const pub = (u) => (u ? { id: u.id, name: u.name || u.global_name || u.username || '—', avatar: avUrl(u.id, u.avatar) } : null);
// الضيوف (بدون حساب Discord) ما لهم أصدقاء — هويتهم تتغير كل مرة. (مسموح بوضع التطوير/الاختبار فقط)
const guestsOk = () => process.env.ECON_ALLOW_GUEST === 'true';
function needReal(user) { if (user.guest && !guestsOk()) throw E('guest_no_friends'); }

export async function list(user) {
  const rows = await store.friendsOf(user.id);
  const users = await Promise.all(rows.map(r => store.getUser(r.other)));
  const pres = Rooms.presenceOf(rows.map(r => r.other));
  const out = { friends: [], incoming: [], outgoing: [] };
  rows.forEach((r, i) => {
    const u = pub(users[i]); if (!u) return;
    const item = { ...u, since: r.at };
    if (r.status === 'accepted') out.friends.push({ ...item, ...pres[r.other] });
    else if (r.from === user.id) out.outgoing.push(item);
    else out.incoming.push(item);
  });
  // المتصلين أول، وبعدين حسب الاسم
  out.friends.sort((a, b) => (b.online - a.online) || a.name.localeCompare(b.name));
  return out;
}

export async function request(user, targetId) {
  needReal(user); limit(user.id);
  const id = String(targetId ?? '');
  if (!id || id === user.id) throw E('bad_target');
  const target = await store.getUser(id);
  if (!target || (target.guest && !guestsOk())) throw E('user_not_found');
  const cur = await store.friendGet(user.id, id);
  if (cur?.status === 'accepted') throw E('already_friends');
  if (cur?.status === 'pending' && cur.from === user.id) throw E('already_sent');
  if (cur?.status === 'pending' && cur.from === id) return respond(user, id, true);   // هو أرسل لك قبل: نقبل على طول
  const mine = await store.friendsOf(user.id);
  if (mine.filter(r => r.status === 'accepted').length >= MAX_FRIENDS) throw E('too_many_friends');
  if (mine.filter(r => r.status === 'pending' && r.from === user.id).length >= MAX_PENDING) throw E('too_many_pending');
  await store.friendPut(user.id, id, { status: 'pending', from: user.id, at: Date.now() });
  Rooms.emitTo(id, 'notify', { kind: 'friend_request', from: pub(user) });
  return { ok: true, status: 'pending' };
}

export async function respond(user, otherId, accept) {
  const id = String(otherId ?? '');
  const cur = await store.friendGet(user.id, id);
  if (!cur || cur.status !== 'pending' || cur.from === user.id) throw E('no_request');
  if (accept) await store.friendPut(user.id, id, { status: 'accepted', from: cur.from, at: Date.now() });
  else await store.friendDel(user.id, id);
  Rooms.emitTo(id, 'notify', { kind: accept ? 'friend_accepted' : 'friend_declined', from: pub(user) });   // المرسل يعرف النتيجة
  Rooms.emitTo(user.id, 'friends', {}); Rooms.emitTo(id, 'friends', {});
  return { ok: true, status: accept ? 'accepted' : 'declined' };
}

export async function remove(user, otherId) {
  const id = String(otherId ?? '');
  const cur = await store.friendGet(user.id, id);
  if (!cur) throw E('not_friends');
  await store.friendDel(user.id, id);
  Rooms.emitTo(id, 'friends', {});
  return { ok: true };
}

export async function search(user, q) {
  const rows = await store.searchUsers(q, 12);
  const mine = Object.fromEntries((await store.friendsOf(user.id)).map(r => [r.other, r]));
  return { users: rows.filter(r => r.id !== user.id).map(r => ({ ...r, avatar: avUrl(r.id, r.avatar), rel: !mine[r.id] ? 'none' : mine[r.id].status === 'accepted' ? 'friend' : mine[r.id].from === user.id ? 'outgoing' : 'incoming' })) };
}

export async function areFriends(a, b) { const f = await store.friendGet(a, b); return f?.status === 'accepted'; }
