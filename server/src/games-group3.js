// بطاقات المجموعة الثالثة (الاقتصاد والمغامرات)
// page = ميزة اقتصادية تُفتح كصفحة (ليست غرفة لعب). الألعاب تستخدم رقائق داخل المباراة فقط — لا مراهنة بعملات المنصة.
const w = (ar, en) => ({ ar, en });
const G = (id, color, minPlayers, maxPlayers, duration, name, tagline, description, howTo, extra = {}) =>
  ({ id, category: 'economy', status: 'ready', color, addedAt: '2026-12-19', minPlayers, maxPlayers, duration, name, tagline, description, howTo, cover: `/covers/${id}.svg`, group: 3, ...extra });

export const GROUP3 = [
  G('gacha', '#a855f7', 1, 1, 2, w('جمع الشخصيات', 'Character Gacha'), w('اسحب، اجمع، وتباهى', 'Pull, collect, show off'),
    w('اصرف عملاتك لسحب شخصيات أصلية بأربع درجات ندرة. النسب معلنة وثابتة في الخادم، ومع ضمان: ملحمي كل 10 سحبات وأسطوري مضمون عند 60.', 'Spend coins to pull original characters in four rarities. Rates are published and enforced on the server, with pity: epic every 10 pulls and a guaranteed legendary at 60.'),
    w(['سحبة واحدة أو 10 سحبات (أرخص)', 'النسب معروضة في الصفحة', 'المكررات تقدر تبيعها أو تبادلها'], ['Single pull or 10-pull (cheaper)', 'Rates are shown on the page', 'Sell or trade your duplicates']), { page: 'collection' }),
  G('trading', '#14b8a6', 2, 2, 3, w('التبادل', 'Trading'), w('بادل شخصياتك مع لاعبين آخرين', 'Swap characters with other players'),
    w('اعرض على لاعب آخر شخصيات و/أو عملات مقابل شخصياته. لا شيء ينتقل إلا إذا وافق، والتبادل يتم دفعة واحدة على الخادم — لا يمكن أن يأخذ طرف دون الآخر.', 'Offer another player characters and/or coins for theirs. Nothing moves until they accept, and the swap happens in one step on the server — nobody can take without giving.'),
    w(['اختر لاعباً واعرض عليه', 'العرض ينتهي بعد 24 ساعة', 'الشخصيات المعروضة تُقفل حتى الرد'], ['Pick a player and make an offer', 'Offers expire after 24 hours', 'Offered characters are locked until answered']), { page: 'trades' }),
  G('marketplace', '#f59e0b', 1, 1, 3, w('السوق والمزاد', 'Market & Auctions'), w('بِع واشترِ وزايد', 'Buy, sell and bid'),
    w('اعرض شخصية بسعر ثابت أو في مزاد. في المزاد يُحجز مبلغ المزايدة ويُعاد تلقائياً إذا زايد عليك أحد. رسوم السوق تُحرق لتحمي قيمة العملات.', 'List a character at a fixed price or as an auction. Bids are held and automatically refunded if you are outbid. Market fees are burned to protect coin value.'),
    w(['بيع بسعر ثابت أو مزاد بمدة', 'المزايدة في آخر دقيقة تمدد المزاد', 'رسوم 5% على البيع'], ['Fixed price or timed auction', 'Last-minute bids extend the auction', '5% fee on sales']), { page: 'market' }),
  G('boss-raid', '#dc2626', 1, 8, 6, w('قتال الزعيم', 'Boss Raid'), w('الفريق كله ضد زعيم واحد', 'The whole team vs one boss'),
    w('لعبة تعاونية: الزعيم يعلن هجومه القادم، وأنتم تقررون معاً: هجوم، ضربة قوية، دفاع، أو علاج. اهزموه قبل 12 دوراً.', 'Co-op: the boss telegraphs its next attack and you decide together: attack, heavy strike, defend or heal. Beat it within 12 turns.'),
    w(['شاهد هجوم الزعيم القادم', 'اختر فعلك قبل انتهاء الوقت', 'الضربة القوية تكشفك (+50% ضرر عليك)', 'الدفاع يقلل الضرر 70%'], ["Read the boss's next attack", 'Choose your action before time runs out', 'Heavy strike exposes you (+50% damage taken)', 'Defend cuts damage by 70%'])),
  G('roulette', '#16a34a', 1, 10, 8, w('روليت الرقائق', 'Chip Roulette'), w('راهن برقائق المباراة فقط', 'Bet match chips only'),
    w('كل لاعب يبدأ بـ 1000 رقاقة داخل المباراة (ليست عملات). راهن على لون أو زوجي/فردي أو ثلث أو رقم، والعجلة تُدار في الخادم. الأعلى رقائق في النهاية يفوز.', 'Everyone starts with 1000 in-match chips (not coins). Bet on color, even/odd, dozen or a number; the wheel spins on the server. Most chips at the end wins.'),
    w(['حتى 4 رهانات في الجولة', 'لون/زوجي/نصف = ×2، ثلث = ×3، رقم = ×36', 'الرقائق لا تتحول لعملات — المكافأة حسب ترتيبك'], ['Up to 4 bets per round', 'Color/even/half = x2, dozen = x3, number = x36', 'Chips never convert to coins — rewards follow your rank'])),
  G('live-race', '#0ea5e9', 1, 8, 2, w('السباق المباشر', 'Live Race'), w('تسارع واقفز في الوقت الصح', 'Boost and jump at the right moment'),
    w('سباق لحظي يتحكم فيه الخادم: كل متسابق يتقدم تلقائياً، واستخدم الطاقة للتسارع. اقفز قبل الحواجز مباشرة — القفز المبكر أو التأخر يوقفك.', 'A real-time race run by the server: every racer moves forward on their own; spend stamina to boost. Jump right before hurdles — jumping early or late stops you.'),
    w(['اضغط تسارع (يستهلك طاقة)', 'نفاد الطاقة = سخونة وتوقف', 'اقفز عندما يقترب الحاجز', 'أول من يصل يفوز'], ['Press boost (uses stamina)', 'No stamina = overheat and stop', 'Jump when a hurdle is close', 'First to finish wins'])),
  G('mines', '#64748b', 2, 8, 8, w('حقل الألغام', 'Minefield'), w('اكشف أو احفظ قبل الانفجار', 'Reveal or bank before it blows'),
    w('لوحة 5×5 فيها ألغام مخفية في الخادم. بالدور: كل مربع آمن يعطيك جواهر أكثر من السابق، لكن اللغم يضيّع جواهر دورك. احفظها في الوقت المناسب!', 'A 5x5 board with mines hidden on the server. In turn: each safe tile is worth more than the last, but a mine loses your unbanked gems. Bank at the right time!'),
    w(['اكشف مربعاً: 1 ثم 2 ثم 3… جواهر', 'احفظ لتضيفها لرصيدك', 'اللغم يضيع جواهر الدور', 'الأعلى بعد كل اللوحات يفوز'], ['Reveal a tile: 1, then 2, then 3… gems', 'Bank to add them to your score', 'A mine loses this turn\'s gems', 'Highest after all boards wins'])),
];
