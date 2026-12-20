// اختيار طبقة التخزين: PostgreSQL إذا وُجد DATABASE_URL، وإلا ملف JSON (للتطوير)
import { createJsonStore } from './store/json.js';
import { createPgStore } from './store/pg.js';
import { adminJson } from './store/admin-json.js';
import { adminPg } from './store/admin-pg.js';
import { econJson } from './store/econ-json.js';
import { econPg } from './store/econ-pg.js';
import { progJson } from './store/prog-json.js';
import { progPg } from './store/prog-pg.js';
import { socialJson } from './store/social-json.js';
import { socialPg } from './store/social-pg.js';
export { levelOf, REWARD } from './store/rewards.js';

const base = process.env.DATABASE_URL ? createPgStore(process.env.DATABASE_URL) : createJsonStore();
const extra = process.env.DATABASE_URL ? adminPg(base) : adminJson(base);
const econ = process.env.DATABASE_URL ? econPg(base) : econJson(base);
const prog = process.env.DATABASE_URL ? progPg(base) : progJson(base);
const social = process.env.DATABASE_URL ? socialPg(base) : socialJson(base);
const baseInit = base.init.bind(base);
export const store = Object.assign(base, extra, econ, prog, social, { async init() { await baseInit(); await extra.initAdmin(); await econ.initEcon(); await prog.initProg(); await social.initSocial(); await prog.backfillCounters(); } });
