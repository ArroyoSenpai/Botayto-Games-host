// الأصدقاء (JSON): طلب صداقة واحد بين كل اثنين، حالته pending ثم accepted. الرفض أو الإزالة يحذفه.
const E = (code) => Object.assign(new Error(code), { code });
export function socialJson(base) {
  const C = base._ctx;
  const D = () => { C.db.friends ??= {}; return C.db.friends; };
  const key = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  return {
    async initSocial() { D(); },
    async friendGet(a, b) { const f = D()[key(a, b)]; return f ? { ...f } : null; },
    async friendPut(a, b, row) { D()[key(a, b)] = { a: a < b ? a : b, b: a < b ? b : a, ...row }; C.save(); },
    async friendDel(a, b) { if (!D()[key(a, b)]) return false; delete D()[key(a, b)]; C.save(); return true; },
    async friendsOf(id) {
      return Object.values(D()).filter(f => (f.a === id || f.b === id) && C.db.users[f.a] && C.db.users[f.b])
        .map(f => ({ other: f.a === id ? f.b : f.a, status: f.status, from: f.from, at: f.at }));
    },
    async searchUsers(q, limit = 10) {
      const s = String(q ?? '').trim().toLowerCase(); if (s.length < 2) return [];
      return Object.values(C.db.users).filter(u => (!u.guest || process.env.ECON_ALLOW_GUEST === 'true') && !(C.db.bans?.[u.id] && (!C.db.bans[u.id].until || C.db.bans[u.id].until > Date.now())) && ((u.global_name ?? '').toLowerCase().includes(s) || (u.username ?? '').toLowerCase().includes(s)))
        .slice(0, limit).map(u => ({ id: u.id, name: u.global_name || u.username, avatar: u.avatar ?? null }));
    },
  };
}
void E;
