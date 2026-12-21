// الغرف + تشغيل الألعاب. يعمل مع Socket.IO.
// - غرفة تلقائية لكل Activity instance (القناة الصوتية) + غرف عامة + غرف خاصة برمز
// - كل لاعب يستلم نسخة خاصة به من حالة اللعبة (engine.view) — لا تُرسل أسرار الآخرين
// - انقطاع الاتصال: يبقى اللاعب في الغرفة GRACE_MS ثم يُخرج، ويعود تلقائياً إن رجع خلالها
// - منع التكرار: كل أمر يحمل id، والمكرر يُتجاهل
import crypto from 'node:crypto';
import { getGame, ENGINES } from './games.js';
import { store } from './store.js';
import { gameGate, playerLimits, multiplierFor, onMatch, settings as platformSettings } from './platform.js';
import * as Prog from './progression/service.js';

const GRACE_MS = Number(process.env.RECONNECT_GRACE_MS) || 45000;
const IDLE_MS = Number(process.env.IDLE_MS) || 10 * 60 * 1000;
const MAX_MEMBERS = 16;
const TICK_MS = 250;

const rooms = new Map();   // roomId -> room
const users = new Map();   // userId -> { user, sockets:Set, roomId, scope, recent:Set }

const code6 = () => {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s; do { s = Array.from(crypto.randomBytes(6), b => A[b % A.length]).join(''); } while ([...rooms.values()].some(r => r.code === s));
  return s;
};
const clean = (s, n = 30) => String(s ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n);
export const emitTo = (userId, type, data) => { const u = users.get(userId); if (u) for (const s of u.sockets) s.emit(type, data); };

// ---------- العرض ----------
// ---------- شكل اللاعب (إطار + لقب + شارات) ----------
// يُحمّل من قاعدة البيانات عند دخول الغرفة ويتخزن مؤقتاً، ويتحدث فوراً لما اللاعب يغيّر إطاره أو لقبه
const looks = new Map();            // userId -> { look, at }
const LOOK_TTL = 5 * 60_000;
export async function refreshLook(userId) {
  let look = null;
  try { look = await Prog.lookOf(userId); } catch (e) { if (e?.code !== 'not_found') console.error('[look]', e?.message ?? e); }
  looks.set(userId, { look, at: Date.now() });
  const r = rooms.get(users.get(userId)?.roomId);
  if (r?.members.has(userId)) broadcastRoom(r);
  return look;
}
const ensureLook = (userId) => { const c = looks.get(userId); if (!c || Date.now() - c.at > LOOK_TTL) refreshLook(userId); };

// ---------- شات الغرفة ----------
const CHAT_KEEP = 40, CHAT_MAX = 200, KICK_MS = 365 * 24 * 3600_000;   // المطرود ما يرجع لنفس الغرفة طول ما هي موجودة
const chatRate = new Map();        // userId -> [timestamps]
function chatAllowed(userId, now = Date.now()) {
  const ts = (chatRate.get(userId) ?? []).filter(t => now - t < 10_000);
  if (ts.length && now - ts[ts.length - 1] < 400) return false;   // أسرع من 0.4 ثانية
  if (ts.length >= 8) return false;                               // أكثر من 8 رسائل في 10 ثواني
  ts.push(now); chatRate.set(userId, ts); return true;
}

function baseView(room) {
  return {
    id: room.id, name: room.name, visibility: room.visibility, kind: room.kind,
    code: room.visibility === 'private' ? room.code : null,
    hostId: room.hostId, gameId: room.gameId, status: room.status, options: room.options,
    players: room.players, selected: room.selected, series: room.series, points: room.points, rematch: [...room.rematch],
    members: [...room.members.entries()].map(([id, m]) => ({ ...users.get(id)?.user, id, ready: m.ready, online: m.online, look: looks.get(id)?.look ?? null })),
    lastResult: room.lastResult ?? null, chat: room.chat.slice(-CHAT_KEEP),
  };
}
function broadcastRoom(room) {
  const base = baseView(room);
  const engine = room.gameId && ENGINES[room.gameId];
  const serverNow = Date.now();
  for (const id of room.members.keys()) {
    const gameState = room.state && engine ? engine.view(room.state, room.players.includes(id) ? id : null) : null;
    emitTo(id, 'room', { room: { ...base, gameState, me: id }, serverNow });
  }
}
const listView = (r) => ({ id: r.id, name: r.name, kind: r.kind, gameId: r.gameId, status: r.status, count: r.members.size });
function broadcastList(scope) {
  const list = [...rooms.values()].filter(r => r.scope === scope && r.visibility === 'public' && r.members.size > 0).map(listView);
  for (const [id, u] of users) if (u.scope === scope) emitTo(id, 'rooms', { rooms: list });
}

// ---------- دورة حياة الغرفة ----------
function createRoom({ name, visibility, kind = 'custom', scope, hostId, id }) {
  const room = {
    id: id ?? 'r_' + crypto.randomUUID().slice(0, 8),
    chat: [], chatSeq: 0,
    name: clean(name) || 'Room', visibility: visibility === 'private' ? 'private' : 'public',
    kind, scope, hostId, code: visibility === 'private' ? code6() : null,
    gameId: null, status: 'lobby', state: null, options: {}, players: [], selected: [], series: {}, points: {}, rematch: new Set(),
    members: new Map(), // userId -> { ready, online, leaveTimer, joinedAt }
    createdAt: Date.now(),
  };
  rooms.set(room.id, room);
  return room;
}

// lang: لغة واجهة المضيف — ألعاب الكلمات تبدأ بنفس لغته (يقدر يغيّرها من خيارات الغرفة)
function defaultOptions(gameId, lang) {
  const o = {};
  for (const [k, spec] of Object.entries(ENGINES[gameId]?.options ?? {})) o[k] = spec.default;
  if (o.lang !== undefined && ENGINES[gameId].options.lang.values.includes(lang)) o.lang = lang;
  return o;
}

function removeMember(room, userId) {
  const m = room.members.get(userId);
  if (!m) return;
  clearTimeout(m.leaveTimer);
  room.members.delete(userId);
  room.rematch.delete(userId);
  room.selected = room.selected.filter(id => id !== userId);
  const u = users.get(userId);
  if (u?.roomId === room.id) u.roomId = null;

  // خروج لاعب أثناء المباراة = انسحاب (يقرره المحرّك)
  if (room.status === 'playing' && room.players.includes(userId)) {
    const engine = ENGINES[room.gameId];
    if (engine.playerLeft?.(room.state, userId, Date.now())) settle(room);
  }
  if (room.members.size === 0) { rooms.delete(room.id); broadcastList(room.scope); return; }
  if (room.hostId === userId) room.hostId = [...room.members.keys()][0];
  broadcastRoom(room);
  broadcastList(room.scope);
}

function joinRoom(userId, room) {
  const u = users.get(userId);
  if (u.roomId === room.id) return broadcastRoom(room);
  if (!room.members.has(userId) && room.members.size >= MAX_MEMBERS) return { error: 'room_full' };
  if ((room.kicked?.get(userId) ?? 0) > Date.now()) return { error: 'kicked' };   // طرده المضيف: ما يرجع لنفس الغرفة فترة
  if (u.roomId && rooms.get(u.roomId)) removeMember(rooms.get(u.roomId), userId);
  room.members.set(userId, { ready: false, online: true, leaveTimer: null, joinedAt: Date.now() });
  if (!room.hostId || !room.members.has(room.hostId)) room.hostId = userId;
  u.roomId = room.id;
  ensureLook(userId);
  broadcastRoom(room);
  broadcastList(room.scope);
  return { ok: true };
}

// المباراة انتهت؟ احفظ النتيجة مرة واحدة فقط
function settle(room, force = false) {
  const engine = ENGINES[room.gameId];
  if (!room.state || room.state._recorded) return;
  if (!force && !engine.isFinished(room.state)) return;
  const r = engine.result(room.state);
  room.state._recorded = true;
  const gameId = room.gameId;
  const players = [...room.players];
  for (const id of room.players) {
    const s = (room.series[id] ??= { wins: 0, losses: 0, draws: 0 });
    if (r.draw) s.draws++; else if (r.winners.includes(id)) s.wins++; else if (r.losers.includes(id)) s.losses++;
  }
  for (const [id, n] of Object.entries(r.points ?? {})) room.points[id] = (room.points[id] ?? 0) + n;
  room.lastResult = { gameId, winners: r.winners, draw: r.draw, reason: r.reason, points: r.points ?? null, rewards: null, at: Date.now() };
  const result = room.lastResult;
  // الحفظ + المكافآت على الخادم (لا يُنتظر داخل حلقة اللعب)
  const multiplier = multiplierFor(gameId);
  store.recordMatch({ gameId, roomId: room.id, players, ...r }, { cfg: platformSettings().economy, multiplier })
    .then(async ({ rewards }) => {
      result.rewards = rewards; if (rooms.has(room.id)) broadcastRoom(room);
      // التحديات والفعاليات
      const done = await onMatch({ gameId, players, winners: r.winners });
      for (const d of done) notifyUser(d.userId, { kind: 'challenge', title: d.event.title, reward: d.reward });
      // التقدم الموحد: عدادات، إنجازات، مستويات، نقاط الموسم — لكل الألعاب الحالية والمستقبلية
      await Prog.afterMatch({ gameId, players, winners: r.winners, draw: r.draw, meta: { difficulty: room.state?.options?.difficulty, points: r.points } });
    })
    .catch(e => console.error('[recordMatch]', e.message));
}

// اختيار اللاعبين: المضيف أولاً، ثم الجاهزون بالترتيب، ثم البقية — حتى الحد الأقصى للعبة
function pickPlayers(room, engine) {
  const lim = playerLimits(room.gameId, engine);
  // اختيار يدوي من المضيف (إن كان صالحاً)
  const sel = room.selected.filter(id => room.members.get(id)?.online);
  if (sel.length >= lim.min && sel.length <= lim.max) return sel;
  const entries = [...room.members.entries()].filter(([, m]) => m.online);
  const host = entries.filter(([id]) => id === room.hostId);
  const ready = entries.filter(([id, m]) => id !== room.hostId && m.ready);
  const rest = entries.filter(([id, m]) => id !== room.hostId && !m.ready);
  return [...host, ...ready, ...rest].slice(0, lim.max).map(([id]) => id);
}

function startGame(room, prev = null) {
  const engine = ENGINES[room.gameId];
  const samePlayers = prev && (engine.rematch ?? 'all') === 'all';
  const players = samePlayers ? room.players : pickPlayers(room, engine);
  const lim = playerLimits(room.gameId, engine);
  if (players.length < lim.min) return { error: 'min_players', n: lim.min };
  const gate = gameGate(room.gameId);
  if (gate) return { error: gate };
  if (!prev && (players.length !== room.players.length || players.some(p => !room.players.includes(p)))) { room.series = {}; room.points = {}; }
  room.players = players;
  room.state = engine.init({ players, options: room.options, now: Date.now(), prev });
  room.status = 'playing'; room.lastAction = Date.now();
  scheduleWake(room);
  room.rematch.clear();
  room.lastResult = null;
  broadcastRoom(room); broadcastList(room.scope);
  return { ok: true };
}

// ---------- الأصدقاء: الحالة (متصل/وين) + الدعوة ----------
export function presenceOf(ids) {
  const out = {};
  for (const id of ids) {
    const u = users.get(id), online = !!u && u.sockets.size > 0, r = online && u.roomId ? rooms.get(u.roomId) : null;
    const g = r?.gameId ? getGame(r.gameId) : null;
    out[id] = { online, room: r ? { id: r.id, kind: r.kind, name: r.name, gameId: r.gameId, game: g ? g.name : null, status: r.status, count: r.members.size } : null };
  }
  return out;
}
// نبلّغ الأصدقاء المتصلين يحدّثون القائمة (بدون انتظار)
function pingFriends(userId) {
  store.friendsOf?.(userId).then(rows => { for (const r of rows) if (r.status === 'accepted' && users.get(r.other)?.sockets.size) emitTo(r.other, 'friends', {}); }).catch(() => {});
}
const INVITE_MS = 10 * 60_000;
export function inviteToMyRoom(fromId, toId) {
  const u = users.get(fromId), room = u?.roomId && rooms.get(u.roomId);
  if (!room?.members.has(fromId)) return { error: 'no_room' };
  if (room.members.has(toId)) return { error: 'already_in_room' };
  if ((room.kicked?.get(toId) ?? 0) > Date.now()) return { error: 'kicked_user' };
  const t = users.get(toId); if (!t || !t.sockets.size) return { error: 'friend_offline' };
  const last = room.inviteAt?.get(toId) ?? 0; if (Date.now() - last < 8000) return { error: 'rate_limited' };
  (room.invites ??= new Map()).set(toId, Date.now() + INVITE_MS); (room.inviteAt ??= new Map()).set(toId, Date.now());
  const g = room.gameId ? getGame(room.gameId) : null;
  emitTo(toId, 'notify', { kind: 'room_invite', from: { id: fromId, name: u.user?.name ?? u.user?.global_name ?? u.user?.username, avatar: u.user?.avatar ?? null }, roomId: room.id, roomName: room.kind === 'instance' ? null : room.name, game: g ? g.name : null, gameId: room.gameId, count: room.members.size });
  return { ok: true };
}

// ---------- الاتصال ----------
export function attach(socket, user, { instanceId, guildId }) {
  const scope = guildId ? 'g:' + guildId : 'dm-or-dev';
  let u = users.get(user.id);
  if (!u) { u = { user, sockets: new Set(), roomId: null, scope, recent: new Set() }; users.set(user.id, u); }
  u.user = user; u.scope = scope;
  u.sockets.add(socket);
  socket.emit('hello', { user });
  if (u.sockets.size === 1) pingFriends(user.id);   // صار متصل

  // عودة بعد انقطاع: يرجع لنفس الغرفة بدون أن يفقد مكانه في المباراة
  const prev = u.roomId && rooms.get(u.roomId);
  if (prev?.members.has(user.id)) {
    const m = prev.members.get(user.id);
    clearTimeout(m.leaveTimer); m.leaveTimer = null; m.online = true;
    broadcastRoom(prev);
  } else if (instanceId) {
    const id = 'i_' + clean(instanceId, 80);
    const room = rooms.get(id) ?? createRoom({ id, name: 'voice', visibility: 'public', kind: 'instance', scope, hostId: user.id });
    joinRoom(user.id, room);
  }
  broadcastList(scope);
}

export function detach(socket, userId) {
  const u = users.get(userId);
  if (!u) return;
  u.sockets.delete(socket);
  if (u.sockets.size > 0) return;
  pingFriends(userId);   // صار غير متصل
  const room = u.roomId && rooms.get(u.roomId);
  if (!room) { users.delete(userId); return; }
  const m = room.members.get(userId);
  if (!m) { u.roomId = null; users.delete(userId); return; }   // مؤشر غرفة قديم: لا نترك المستخدم في الذاكرة
  m.online = false;
  broadcastRoom(room);
  m.leaveTimer = setTimeout(() => { removeMember(room, userId); if (users.get(userId)?.sockets.size === 0) users.delete(userId); }, GRACE_MS);
}

// ---------- الأوامر ----------
export function handle(userId, msg) {
  const u = users.get(userId);
  if (!u || !msg || typeof msg.type !== 'string') return { error: 'bad_request' };

  // منع تكرار نفس الأمر (ضغط مزدوج / إعادة إرسال بعد انقطاع)
  if (msg.id) {
    const key = String(msg.id).slice(0, 40);
    if (u.recent.has(key)) return { ok: true, duplicate: true };
    u.recent.add(key);
    if (u.recent.size > 200) u.recent.delete(u.recent.values().next().value);
  }

  const room = u.roomId ? rooms.get(u.roomId) : null;
  const isHost = room?.hostId === userId;
  const engine = room?.gameId ? ENGINES[room.gameId] : null;

  switch (msg.type) {
    case 'room.list': broadcastList(u.scope); return { ok: true };

    case 'room.create': {
      const g = msg.gameId ? getGame(msg.gameId) : null;
      const gate = g ? gameGate(g.id) : (platformSettings().maintenance.enabled ? 'maintenance' : null);
      if (gate) return { error: gate };
      const r = createRoom({ name: msg.name, visibility: msg.visibility, scope: u.scope, hostId: userId });
      if (g?.status === 'ready' && ENGINES[g.id] && !gameGate(g.id)) { r.gameId = g.id; r.options = defaultOptions(g.id, msg.lang); }
      return joinRoom(userId, r);
    }
    case 'room.join': {
      let r = null;
      if (msg.code) r = [...rooms.values()].find(x => x.code && x.code === clean(msg.code, 6).toUpperCase());
      else if (msg.roomId) {
        r = rooms.get(msg.roomId);
        const invited = r && (r.invites?.get(userId) ?? 0) > Date.now();   // دعوة من صديق: تدخل حتى لو الغرفة خاصة أو بسيرفر ثاني
        if (r && !invited && (r.visibility !== 'public' || r.scope !== u.scope)) r = null;
      }
      if (!r) return { error: 'room_not_found' };
      return joinRoom(userId, r);
    }
    case 'room.leave':
      if (room) removeMember(room, userId);
      emitTo(userId, 'room', { room: null });   // الشاشة نفسها لازم تعرف إنه طلع (قبل: كانت تبقى تعرض الغرفة)
      return { ok: true };

    case 'room.kick': {   // المضيف يطرد أحد من الغرفة
      if (!room) return { error: 'no_room' };
      if (!isHost) return { error: 'host_only' };
      const target = String(msg.userId ?? '');
      if (!target || target === userId || !room.members.has(target)) return { error: 'bad_target' };
      (room.kicked ??= new Map()).set(target, Date.now() + KICK_MS);
      removeMember(room, target);
      emitTo(target, 'room', { room: null }); emitTo(target, 'notify', { kind: 'host_kicked', room: room.name });
      return { ok: true };
    }
    case 'room.transfer_host': {   // المضيف يعطي المضيف لشخص ثاني بالغرفة
      if (!room) return { error: 'no_room' };
      if (!isHost) return { error: 'host_only' };
      const target = String(msg.userId ?? '');
      if (!target || target === userId || !room.members.has(target)) return { error: 'bad_target' };
      if (room.members.get(target).online === false) return { error: 'target_offline' };
      room.hostId = target;
      room.members.get(target).ready = false;
      const old = room.members.get(userId); if (old) old.ready = false;   // صار لاعب عادي: يضغط جاهز مثل الباقين
      const by = users.get(userId)?.user;
      emitTo(target, 'notify', { kind: 'host_given', by: by?.name ?? by?.username ?? '' });
      broadcastRoom(room); broadcastList(room.scope);
      return { ok: true };
    }
    case 'room.chat': {
      if (!room) return { error: 'no_room' };
      const text = String(msg.text ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, CHAT_MAX);
      if (!text) return { error: 'empty' };
      if (!chatAllowed(userId)) return { error: 'rate_limited' };
      const m = { id: ++room.chatSeq, u: userId, name: u.user?.name || u.user?.global_name || u.user?.username || '?', text, at: Date.now() };
      room.chat.push(m); if (room.chat.length > CHAT_KEEP) room.chat.splice(0, room.chat.length - CHAT_KEEP);
      for (const id of room.members.keys()) emitTo(id, 'chat', { roomId: room.id, msg: m });   // بدون إعادة إرسال الغرفة كاملة
      return { ok: true };
    }

    case 'room.select_game': {
      if (!room) return { error: 'no_room' };
      if (!isHost) return { error: 'host_only' };
      if (room.status === 'playing') return { error: 'in_game' };
      const g = getGame(msg.gameId);
      if (!g || g.status !== 'ready' || !ENGINES[g.id]) return { error: 'game_soon' };
      const gate = gameGate(g.id); if (gate) return { error: gate };
      if (room.gameId !== g.id) { room.gameId = g.id; room.options = defaultOptions(g.id, msg.lang); room.series = {}; room.points = {}; room.players = []; room.selected = []; }
      room.state = null;
      broadcastRoom(room); broadcastList(room.scope);
      return { ok: true };
    }
    case 'room.options': {
      if (!room || !engine) return { error: 'no_game' };
      if (!isHost) return { error: 'host_only' };
      if (room.status === 'playing') return { error: 'in_game' };
      for (const [k, v] of Object.entries(msg.options ?? {})) {
        const spec = engine.options?.[k];
        if (spec && spec.values.includes(v)) room.options[k] = v;
      }
      broadcastRoom(room);
      return { ok: true };
    }
    case 'room.select_players': {
      if (!room || !engine) return { error: 'no_game' };
      if (!isHost) return { error: 'host_only' };
      if (room.status === 'playing') return { error: 'in_game' };
      const ids = [...new Set((Array.isArray(msg.userIds) ? msg.userIds : []).map(String))].filter(id => room.members.has(id));
      const lim = playerLimits(room.gameId, engine);
      if (ids.length > lim.max) return { error: 'max_players', n: lim.max };
      room.selected = ids;
      broadcastRoom(room);
      return { ok: true };
    }
    case 'room.ready': {
      const m = room?.members.get(userId);
      if (!m) return { error: 'no_room' };
      m.ready = !!msg.ready;
      broadcastRoom(room);
      return { ok: true };
    }
    case 'room.start': {
      if (!room || !engine) return { error: 'no_game' };
      if (!isHost) return { error: 'host_only' };
      if (room.status === 'playing') return { error: 'in_game' };
      { // المضيف ما يبدأ لين الكل يضغط جاهز (المختارين لو اختار لاعبين، وإلا كل اللي بالغرفة)
        const need = (room.selected.length ? room.selected : [...room.members.keys()]).filter(id => id !== room.hostId && room.members.get(id)?.online !== false);
        const notReady = need.filter(id => !room.members.get(id)?.ready);
        if (notReady.length) return { error: 'not_all_ready', n: notReady.length };
      }
      return startGame(room);
    }
    case 'game.rematch': {
      // إعادة: يجب أن يوافق كل اللاعبين
      if (!room || room.status !== 'playing' || !engine.isFinished(room.state)) return { error: 'not_finished' };
      if ((engine.rematch ?? 'all') === 'host') {
        if (!isHost) return { error: 'host_only' };
        return startGame(room, room.state);
      }
      if (!room.players.includes(userId)) return { error: 'not_player' };
      room.rematch.add(userId);
      if (room.players.every(id => room.rematch.has(id) && room.members.get(id)?.online)) return startGame(room, room.state);
      broadcastRoom(room);
      return { ok: true };
    }
    case 'room.end': {
      if (!room || room.status !== 'playing') return { error: 'not_playing' };
      if (!isHost) return { error: 'host_only' };
      if (engine.resultOnEnd) settle(room, true);
      room.status = 'lobby'; room.state = null; room.rematch.clear();
      for (const m of room.members.values()) m.ready = false;
      broadcastRoom(room); broadcastList(room.scope);
      return { ok: true };
    }
    case 'game.action': {
      if (!room || room.status !== 'playing') return { error: 'not_playing' };
      if (!room.players.includes(userId)) return { error: 'not_player' };
      // تعويض تأخر الشبكة (يقيسه الخادم بنفسه) — بحد أقصى 50ms حتى لا يُستغل
      const now = Date.now() - Math.min(50, (u.rtt ?? 0) / 2);
      room.lastAction = Date.now();
      const res = engine.action(room.state, userId, msg.payload, now);
      if (res?.error) return res;
      settle(room);
      broadcastRoom(room);
      scheduleWake(room);
      // نعيد للاعب نتيجة حركته فقط (صح/خطأ وسبب الرفض) — بدون أي سر
      return { ok: true, ...(res && 'correct' in res ? { correct: !!res.correct } : {}), ...(typeof res?.note === 'string' ? { note: res.note } : {}), ...(res?.late ? { late: true } : {}) };
    }
    default: return { error: 'bad_request' };
  }
}

// مؤقتات الألعاب على الخادم (دور XO، مراحل الألعاب القادمة...)
// ألعاب تحتاج توقيت أدق من النبضة العامة (250ms) — مثل «ذهب الأفعى»: الذيل يوقف أقل من ثانية.
// اللعبة تقول متى تتغير حالتها (wakeAt) ونصحى بالضبط وقتها ونبث للكل.
function scheduleWake(room) {
  clearTimeout(room.wakeT); room.wakeT = null;
  const engine = ENGINES[room.gameId];
  if (room.status !== 'playing' || !room.state || !engine?.wakeAt) return;
  const at = engine.wakeAt(room.state); if (!at) return;
  room.wakeT = setTimeout(() => {
    room.wakeT = null;
    if (room.status !== 'playing' || !room.state || !rooms.has(room.id)) return;
    try { if (engine.tick(room.state, Date.now())) { settle(room); broadcastRoom(room); } } catch (err) { console.error(`[wake ${room.gameId}]`, err); }
    scheduleWake(room);
  }, Math.max(0, at - Date.now()));
  room.wakeT.unref?.();
}

setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    if (room.status !== 'playing' || !room.state) continue;
    const engine = ENGINES[room.gameId];
    try {
      // حارس الخمول: مباراة بلا أي حركة لمدة طويلة تُنهى بدون نتيجة (تمنع الغرف المعلقة للأبد)
      if (now - (room.lastAction ?? now) > IDLE_MS) { room.status = 'lobby'; room.state = null; room.rematch.clear(); for (const id of room.members.keys()) emitTo(id, 'notify', { kind: 'idle_end' }); broadcastRoom(room); broadcastList(room.scope); continue; }
      if (engine.tick?.(room.state, now)) { settle(room); broadcastRoom(room); scheduleWake(room); }
    } catch (err) { console.error(`[tick ${room.gameId}]`, err); }   // خطأ لعبة واحدة لا يوقف بقية الغرف
  }
}, TICK_MS).unref();

export function playingNow() {
  const c = {};
  for (const r of rooms.values()) if (r.gameId && r.status === 'playing') c[r.gameId] = (c[r.gameId] ?? 0) + r.members.size;
  return c;
}
// ---------- أدوات الإدارة (تُستدعى فقط من مسارات /admin/api بعد التحقق من الصلاحيات) ----------
export function notifyUser(userId, payload) { emitTo(userId, 'notify', payload); }
export function notifyAll(payload) { for (const id of users.keys()) emitTo(id, 'notify', payload); }
export function listRooms() {
  return [...rooms.values()].map(r => ({ id: r.id, name: r.name, kind: r.kind, visibility: r.visibility, code: r.code, scope: r.scope, gameId: r.gameId, status: r.status,
    hostId: r.hostId, players: r.players, createdAt: r.createdAt, phase: r.state?.phase ?? null,
    members: [...r.members.entries()].map(([id, m]) => ({ id, name: users.get(id)?.user?.name ?? id, online: m.online })) }));
}
/** إنهاء مباراة جارية بدون احتساب نتيجة */
export function adminEndMatch(roomId) {
  const room = rooms.get(roomId); if (!room) return false;
  room.status = 'lobby'; room.state = null; room.rematch.clear();
  broadcastRoom(room); broadcastList(room.scope); return true;
}
export function adminCloseRoom(roomId) {
  const room = rooms.get(roomId); if (!room) return false;
  for (const id of [...room.members.keys()]) { emitTo(id, 'notify', { kind: 'room_closed' }); removeMember(room, id); emitTo(id, 'room', { room: null }); }
  rooms.delete(roomId); return true;
}
export function adminKick(roomId, userId) {
  const room = rooms.get(roomId); if (!room?.members.has(userId)) return false;
  removeMember(room, userId); emitTo(userId, 'room', { room: null }); emitTo(userId, 'notify', { kind: 'kicked' }); return true;
}
/** فصل كل اتصالات مستخدم (عند الحظر) */
export function disconnectUser(userId, reason = 'banned') {
  const u = users.get(userId); if (!u) return 0;
  const room = u.roomId && rooms.get(u.roomId); if (room) removeMember(room, userId);
  let n = 0; for (const s of [...u.sockets]) { s.emit('notify', { kind: reason }); s.disconnect(true); n++; }
  users.delete(userId); return n;
}
export const onlineCount = () => [...users.values()].filter(u => u.sockets.size).length;

export function setRtt(userId, rtt) { const u = users.get(userId); if (u) u.rtt = u.rtt == null ? rtt : u.rtt * 0.7 + rtt * 0.3; }
export const stats = () => ({ rooms: rooms.size, users: users.size });
