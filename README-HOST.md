# Botayto Games على nex-host (استضافة البوتات)

## التشغيل
1. من لوحة nex-host افتح **Files** وارفع `Botayto-Games-host.zip`.
2. اضغط على الملف واختر **Unarchive / Extract**. لازم يكون `index.js` في المجلد الرئيسي مباشرة. إذا انفك داخل مجلد، انقل محتواه للخارج.
3. افتح `settings.env` وعدّل القيم التالية، ثم احفظ:
   - `DISCORD_CLIENT_ID`: رقم التطبيق من Developer Portal.
   - `DISCORD_CLIENT_SECRET`: تكتبه هنا فقط، ولا ترسله لأحد.
   - `OWNER_IDS`: Discord User ID حقك.
   - اختياري `DISCORD_WEBHOOK_URL`: رابط Webhook لقناة خاصة، يرسل لك الرابط الجديد تلقائياً كل ما تغيّر.
4. في **Startup** خلّ الملف الرئيسي `index.js`، أو أمر التشغيل `npm start`. واختر Node.js 20 أو أحدث إذا كان فيه خيار.
5. اضغط **Start**، وانتظر في **Console** حتى يظهر مربع «الرابط الجديد».

## بعد كل تشغيل جديد
الرابط **يتغير** كل ما انعاد تشغيل الاستضافة. انسخه من Console أو من ملف `LINK.txt`، وحدّث Discord Developer Portal:
- **Activities ← URL Mappings ← سطر `/`:** الرابط بدون https://
- **OAuth2 ← Redirects:** الرابط + `/admin/callback` (للوحة الإدارة)

## ملاحظات
- **البيانات:** تنحفظ في مجلد `data`. لا تحذفه.
- **إذا ظهر «تعذر تنزيل cloudflared»:** الاستضافة تمنع التنزيل. نزّل `cloudflared-linux-amd64` من GitHub الرسمي لـ cloudflared، وارفعه إلى `bin/cloudflared`.
- **إذا ظهر «سبب توقف النفق» باستمرار:** الاستضافة غالباً تمنع الأنفاق. اسأل دعمهم.
