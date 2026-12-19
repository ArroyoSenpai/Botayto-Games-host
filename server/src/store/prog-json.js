// طبقة التقدم (JSON): معاملات ذرية بقفل واحد + سجل تراجع عند أي خطأ
// ملفات التعريف، العدادات (للإنجازات ولوحات الصدارة)، المطالبات لمرة واحدة (claims)
const E = (code) => Object.assign(new Error(code), { code });
const nm = (u) => u?.global_name || u?.username || '—';

export function progJson(base) {
  const C = base._ctx;
  const D = () => { const db = C.db; db.profiles ??= {}; db.counters ??= {}; db.claims ??= {}; db.inv ??= {}; db.ids ??= {}; return db; };
  const nextId = (k) => { const db = D(); db.ids[k] = (db.ids[k] ?? 0) + 1; return db.ids[k]; };
  let chain = Promise.resolve();

  function makeOp(undo) {
    const user = (id) => { const u = C.db.users[id]; if (!u) throw E('not_found'); return u; };
    return {
      async lockUser(id) { const u = user(id); return { id: u.id, coins: u.coins, xp: u.xp, guest: !!u.guest }; },
      async coins(id, delta, reason, ref) {
        const u = user(id); if (!Number.isInteger(delta)) throw E('bad_amount'); if (!delta) return u.coins;
        if (u.coins + delta < 0) throw E('insufficient');
        u.coins += delta; C.db.ledger.push({ user: id, delta, reason, ref: ref == null ? null : String(ref), balance: u.coins, at: Date.now() });
        undo.push(() => { u.coins -= delta; C.db.ledger.pop(); });
        return u.coins;
      },
      async xp(id, delta) { const u = user(id); if (u.xp + delta < 0) throw E('insufficient'); u.xp += delta; undo.push(() => { u.xp -= delta; }); return u.xp; },
      async give(id, itemId, src) {
        user(id); const iid = nextId('inv');
        D().inv[iid] = { id: iid, itemId, owner: id, lock: null, at: Date.now(), src };
        undo.push(() => { delete D().inv[iid]; });
        return { id: String(iid), itemId, owner: id, lock: null, at: new Date().toISOString() };
      },
      async ownedCount(id, itemId) { return Object.values(D().inv).filter(i => i.owner === id && i.itemId === itemId).length; },
      async consume(id, invId) {
        const it = D().inv[invId]; if (!it || it.owner !== id) throw E('not_owner'); if (it.lock) throw E('locked');
        delete D().inv[invId]; undo.push(() => { D().inv[invId] = it; });
        return { id: String(it.id), itemId: it.itemId };
      },
      async once(kind, key, userId = null) {
        const k = `${kind}|${key}`; if (D().claims[k]) return false;
        D().claims[k] = { kind, key, user: userId, at: Date.now() }; undo.push(() => { delete D().claims[k]; }); return true;
      },
      async counter(id, key, delta) {
        const m = (D().counters[id] ??= {}); const prev = m[key] ?? 0; m[key] = prev + delta;
        undo.push(() => { if (prev) m[key] = prev; else delete m[key]; }); return m[key];
      },
      async lockKey() {},
      async claimCount(kind, prefix = '') { return Object.values(D().claims).filter(c => c.kind === kind && c.key.startsWith(prefix)).length; },
      async profile(id) { return structuredClone(D().profiles[id] ?? {}); },
      async setProfile(id, data) { const prev = D().profiles[id]; D().profiles[id] = structuredClone(data); undo.push(() => { if (prev) D().profiles[id] = prev; else delete D().profiles[id]; }); },
    };
  }

  return {
    async initProg() { D(); },
    /** تنفيذ ذري: كل العمليات تنجح معاً أو تُلغى معاً */
    txn(fn) {
      const run = chain.then(async () => {
        const undo = [];
        try { const r = await fn(makeOp(undo)); C.save(); return r; }
        catch (e) { for (const u of undo.reverse()) u(); throw e; }
      });
      chain = run.catch(() => {});
      return run;
    },
    async getProfile(id) { return structuredClone(D().profiles[id] ?? {}); },
    async profilesOf(ids) { return Object.fromEntries(ids.map(id => [id, structuredClone(D().profiles[id] ?? {})])); },
    async countersOf(id) { return { ...(D().counters[id] ?? {}) }; },
    async counterOf(id, key) { return D().counters[id]?.[key] ?? 0; },
    async topCounters(key, limit = 20) {
      return Object.entries(D().counters).filter(([, m]) => (m[key] ?? 0) > 0).map(([id, m]) => ({ id, value: m[key] }))
        .sort((a, b) => b.value - a.value).slice(0, limit * 3).map(r => ({ ...r, name: nm(C.db.users[r.id]), avatar: C.db.users[r.id]?.avatar ?? null, guest: !!C.db.users[r.id]?.guest })).filter(r => C.db.users[r.id]);
    },
    async topUsers(by = 'coins', limit = 20) {
      return Object.values(C.db.users).filter(u => u[by] > 0).sort((a, b) => b[by] - a[by]).slice(0, limit * 3).map(u => ({ id: u.id, name: nm(u), avatar: u.avatar, value: u[by], xp: u.xp, guest: !!u.guest }));
    },
    async claimsOf(userId, kind) { return Object.values(D().claims).filter(c => c.user === userId && c.kind === kind).map(c => ({ key: c.key, at: new Date(c.at).toISOString() })); },
    async claimCount(kind, keyPrefix = '') { return Object.values(D().claims).filter(c => c.kind === kind && c.key.startsWith(keyPrefix)).length; },
    async listClaims(kind, prefix = '') { return Object.values(D().claims).filter(c => c.kind === kind && c.key.startsWith(prefix)).map(c => ({ key: c.key, user: c.user, at: new Date(c.at).toISOString() })); },
    async hasClaim(kind, key) { return !!D().claims[`${kind}|${key}`]; },
    async ledgerSummary(days = 7) {
      const since = Date.now() - days * 86400000, by = {};
      for (const l of C.db.ledger) if (l.at >= since) { const r = (by[l.reason] ??= { reason: l.reason, in: 0, out: 0, n: 0 }); if (l.delta > 0) r.in += l.delta; else r.out -= l.delta; r.n++; }
      return Object.values(by).sort((a, b) => (b.in + b.out) - (a.in + a.out));
    },
    async backfillCounters() {
      for (const u of Object.values(C.db.users)) {
        const m = (D().counters[u.id] ??= {});
        if (m._backfilled) continue;
        let w = 0, p = 0;
        for (const [g, s] of Object.entries(u.stats?.byGame ?? {})) { w += s.wins ?? 0; p += s.played ?? 0; if (s.wins) m['wins:g:' + g] = (m['wins:g:' + g] ?? 0) + s.wins; if (s.played) m['plays:g:' + g] = (m['plays:g:' + g] ?? 0) + s.played; }
        if (w) m.wins = (m.wins ?? 0) + w; if (p) m.plays = (m.plays ?? 0) + p;
        m._backfilled = 1;
      }
      C.save();
    },
  };
}
