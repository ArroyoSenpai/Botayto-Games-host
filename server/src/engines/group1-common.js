// إعدادات مشتركة لألعاب المجموعة الأولى
export const LANG_OPT = { lang: { values: ['ar', 'en'], default: 'ar', labels: { ar: { ar: 'العربية', en: 'Arabic' }, en: { ar: 'الإنجليزية', en: 'English' } } } };
export const shuffleStr = (s) => {
  const a = [...s];
  for (let k = 0; k < 10; k++) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    if (a.join('') !== s) break;
  }
  return a.join('');
};
