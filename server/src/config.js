// إعدادات حساسة في مكان واحد. في الإنتاج (NODE_ENV=production) تُعطَّل كل مفاتيح التطوير مهما كانت قيمتها في .env
export const PROD = process.env.NODE_ENV === 'production';
const dev = (k) => !PROD && process.env[k] === 'true';
if (PROD) {
  // نغلق مفاتيح التطوير فعلياً حتى لا تقرأها أي وحدة أخرى بالخطأ
  for (const k of ['DEV_ALLOW_GUEST', 'ECON_ALLOW_GUEST', 'DEV_ADMIN_LOGIN']) if (process.env[k] === 'true') { console.warn(`⚠️  ${k}=true مُتجاهَل في الإنتاج`); process.env[k] = 'false'; }
  delete process.env.DISCORD_API_BASE;
}
export const ALLOW_GUEST = dev('DEV_ALLOW_GUEST');
/** عنوان Discord API — يمكن استبداله بخادم وهمي في الاختبارات فقط (يُتجاهل في الإنتاج) */
export const DISCORD_API = (!PROD && process.env.DISCORD_API_BASE) || 'https://discord.com/api';
