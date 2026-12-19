// سجل الألعاب — المصدر الوحيد للحقيقة (الواجهة تجلبه من /api/games)
// status: "ready" قابلة للتشغيل | "soon" تظهر بالبطاقات مع شارة "قريباً"
// cover: صورة الغلاف من client/public/covers (محلية لأن Discord يمنع الصور الخارجية بدون URL Mapping)

export const CATEGORIES = [
  { id: 'party',   name: { ar: 'جماعية', en: 'Party' },   icon: '🎉' },
  { id: 'board',   name: { ar: 'لوحية', en: 'Board' },    icon: '♟️' },
  { id: 'puzzle',  name: { ar: 'ذكاء',   en: 'Puzzle' },   icon: '🧩' },
  { id: 'quiz',    name: { ar: 'معلومات', en: 'Trivia' },  icon: '❓' },
  { id: 'creative',name: { ar: 'إبداع',  en: 'Creative' }, icon: '🎨' },
  { id: 'speed',   name: { ar: 'سرعة',   en: 'Speed' },    icon: '⚡' },
  { id: 'economy', name: { ar: 'اقتصاد ومغامرات', en: 'Economy & adventure' }, icon: '💰' },
];

const g = (o) => ({ cover: `/covers/${o.id}.svg`, ...o });

export const GAMES = [
  g({
    id: 'sync-test', category: 'speed', status: 'ready', color: '#22c55e', addedAt: '2026-12-18',
    minPlayers: 1, maxPlayers: 16, duration: 2, featured: true,
    name: { ar: 'تحدي الضغط', en: 'Tap Rush' },
    tagline: { ar: 'من الأسرع في القناة؟', en: 'Who is the fastest in the channel?' },
    description: {
      ar: 'اضغط الزر بأسرع ما يمكن. العداد المشترك يتحدّث عند كل اللاعبين لحظياً — أفضل طريقة لاختبار المزامنة والتحمية قبل الألعاب الكبيرة.',
      en: 'Smash the button as fast as you can. The shared counter updates live for every player — a great warm-up and a real-time sync check.',
    },
    howTo: {
      ar: ['المضيف يضغط ابدأ اللعب', 'كل لاعب يضغط الزر الكبير', 'الأكثر ضغطات يتصدّر الترتيب'],
      en: ['The host presses Start', 'Everyone taps the big button', 'Most taps tops the board'],
    },
  }),
  g({
    id: 'xo', category: 'board', status: 'ready', color: '#3b82f6', addedAt: '2026-12-18', featured: true,
    minPlayers: 2, maxPlayers: 2, duration: 3,
    name: { ar: 'إكس أو', en: 'Tic-Tac-Toe' },
    tagline: { ar: 'الكلاسيكية الأسرع', en: 'The quick classic' },
    description: {
      ar: 'تحدٍّ مباشر بين لاعبين على لوحة 3×3. كل حركة تظهر عند الخصم والمشاهدين فوراً، ولكل دور وقت محدد. بعد المباراة يمكنكما طلب إعادة وتُحسب السلسلة بينكما.',
      en: 'A head-to-head duel on a 3×3 board. Every move appears instantly for your opponent and spectators, and each turn is timed. Rematch after each game and keep a running series score.',
    },
    howTo: {
      ar: ['أول لاعبَين في الغرفة يلعبان (المضيف + أول جاهز)، والباقي يشاهدون', 'X يبدأ، والأدوار تتبادل في كل إعادة', 'ثلاث علامات في صف أو عمود أو قطر = فوز', 'إذا انتهى وقتك تُلعب حركة عشوائية عنك، وبعد مرتين متتاليتين تخسر'],
      en: ['The first two in the room play (host + first ready), others spectate', 'X goes first; sides swap on every rematch', 'Three in a row, column or diagonal wins', 'If your time runs out a random move is played; twice in a row and you lose'],
    },
  }),
  g({
    id: 'rps', category: 'speed', status: 'ready', color: '#f97316', addedAt: '2026-12-18',
    minPlayers: 2, maxPlayers: 2, duration: 2,
    name: { ar: 'حجر ورقة مقص', en: 'Rock Paper Scissors' },
    tagline: { ar: 'تحدَّ صديقك — اختيارك سرّي', en: 'Challenge a friend — picks stay secret' },
    description: {
      ar: 'تحدٍّ بين لاعبين. كل لاعب يختار سراً ولا يرى خصمه اختياره حتى يختار الاثنان، ثم يُكشف الاختياران معاً. الفوز لمن يصل أولاً إلى غالبية الجولات (أفضل من 1 أو 3 أو 5 أو 7).',
      en: 'A two-player duel. Picks are secret until both have chosen, then revealed together. First to win the majority of rounds (best of 1, 3, 5 or 7) takes the match.',
    },
    howTo: {
      ar: ['المضيف يختار الخصم من قائمة اللاعبين', 'اختر حجر أو ورقة أو مقص قبل انتهاء الوقت', 'الحجر يكسر المقص، المقص يقص الورقة، الورقة تغطي الحجر', 'من لا يختار في الوقت يخسر الجولة'],
      en: ['The host picks the two players', 'Choose rock, paper or scissors before time runs out', 'Rock beats scissors, scissors beat paper, paper beats rock', 'No pick in time = you lose the round'],
    },
  }),
  g({
    id: 'oot', category: 'party', status: 'ready', color: '#0ea5e9', addedAt: '2026-12-18', featured: true,
    minPlayers: 3, maxPlayers: 12, duration: 8,
    name: { ar: 'برا السالفة', en: 'Out of the Loop' },
    tagline: { ar: 'واحد منكم ما يعرف السالفة!', en: 'One of you is out of the loop!' },
    description: {
      ar: 'الكل يعرف الكلمة السرية إلا لاعب واحد "برا السالفة". تسألون بعض بالدور في القناة الصوتية بأسئلة ذكية لا تفضح الكلمة، ثم تصوتون على من تظنونه برا السالفة. وهو يحاول يكتشف الكلمة ويقدر يخمّنها في أي وقت.',
      en: 'Everyone knows the secret word except one player who is "out of the loop". Take turns asking each other clever questions in voice chat, then vote for who you think is out. They can try to guess the word at any time.',
    },
    howTo: {
      ar: ['كل لاعب يرى بطاقته سراً: الكلمة، أو "أنت برا السالفة" مع التصنيف', 'بالدور: السائل يسأل اللاعب المحدد بصوته ثم يضغط "التالي"', 'برا السالفة يقدر يضغط "أعرف الكلمة" ويخمّن من 8 خيارات', 'التصويت: إذا انكشف يحصل على فرصة أخيرة لتخمين الكلمة', 'النقاط: نجا = 2، خمّن مبكراً صح = 3، كل من صوّت صح = 1'],
      en: ['Everyone sees a secret card: the word, or "You are out" plus the category', 'In turn, the asker asks the named player out loud, then presses "Next"', 'The outsider can press "I know the word" and pick from 8 options', 'Vote — if caught, the outsider gets one last guess', 'Points: escaped = 2, correct early guess = 3, each correct voter = 1'],
    },
  }),
  g({
    id: 'spyfall', category: 'party', status: 'ready', color: '#10b981', addedAt: '2026-12-18',
    minPlayers: 3, maxPlayers: 12, duration: 8,
    name: { ar: 'الجاسوس', en: 'Spyfall' },
    tagline: { ar: 'اكشف الجاسوس قبل أن يكشف المكان', en: 'Find the spy before they find the place' },
    description: {
      ar: 'كل اللاعبين يعرفون الموقع السري ولكل واحد دور فيه — إلا الجاسوس. تتبادلون الأسئلة بالصوت: كل من يُسأل يصبح السائل التالي. يمكن لأي لاعب اتهام شخص مرة واحدة في الجولة، والجاسوس يستطيع في أي وقت كشف نفسه وتخمين الموقع.',
      en: 'Everyone knows the secret location and has a role there — except the spy. Ask each other questions out loud; whoever is asked becomes the next asker. Each player can accuse someone once per round, and the spy can reveal themselves at any time to guess the location.',
    },
    howTo: {
      ar: ['اقرأ بطاقتك سراً: الموقع ودورك، أو "أنت الجاسوس"', 'السائل يختار لاعباً ويسأله بصوته، والمسؤول يضغط "أجبت" ويصبح السائل', 'الاتهام: يحتاج موافقة كل اللاعبين ما عدا المتهم', 'عند انتهاء الوقت: تصويت أخير على الجاسوس', 'النقاط: الجاسوس يخمن صح = 4، ينجو = 2، كشفه = 1 لكل لاعب (+1 لمن اتهمه)'],
      en: ['Read your card privately: location and role, or "You are the spy"', 'The asker picks a player and asks out loud; they press "Answered" and become the asker', 'An accusation needs everyone except the accused to agree', 'When time runs out: a final vote for the spy', 'Points: spy guesses right = 4, escapes = 2, caught = 1 per player (+1 to the accuser)'],
    },
  }),
  g({
    id: 'mafia', category: 'party', status: 'ready', color: '#dc2626', addedAt: '2026-12-18', featured: true,
    minPlayers: 5, maxPlayers: 15, duration: 20,
    name: { ar: 'المافيا', en: 'Mafia' },
    tagline: { ar: 'في الليل يتحرك المافيا… وفي النهار تبدأ الاتهامات', en: 'At night the mafia strikes… by day the accusations begin' },
    description: {
      ar: 'من 5 إلى 15 لاعباً. كل لاعب يستلم دوراً سرياً: مافيا، طبيب، محقق، أو مواطن. في الليل تختار المافيا ضحية، والطبيب يحمي شخصاً، والمحقق يكشف هوية لاعب. في النهار تتناقشون بالصوت ثم تصوتون لإخراج المشتبه به. الخادم هو الراوي ولا يعرف أحد أي سر إلا صاحبه.',
      en: '5 to 15 players. Everyone gets a secret role: Mafia, Doctor, Detective or Citizen. At night the mafia picks a victim, the doctor protects someone and the detective investigates a player. By day you discuss out loud and vote someone out. The server is the narrator — no one sees a secret that is not theirs.',
    },
    howTo: {
      ar: ['اقرأ دورك سراً (المافيا يرون بعضهم)', 'الليل: المافيا تختار ضحية، الطبيب يحمي (ليس نفس الشخص ليلتين)، المحقق يفحص لاعباً', 'الصباح: يُعلن من مات أو "لم يمت أحد"', 'النهار: نقاش بالصوت، ثم تصويت علني (أو تخطٍّ)', 'تفوز البلدة بإخراج كل المافيا، وتفوز المافيا عندما يصبح عددها مساوياً للبقية', 'الأموات لا يتكلمون ولا يصوتون'],
      en: ['Read your role privately (mafia see each other)', 'Night: mafia picks a victim, the doctor protects (not the same person twice in a row), the detective investigates', 'Morning: the death is announced, or "no one died"', 'Day: discuss out loud, then an open vote (or skip)', 'Town wins when all mafia are out; mafia wins when they equal the rest', 'The dead stay silent and cannot vote'],
    },
  }),
  g({
    id: 'connect4', category: 'board', status: 'soon', color: '#f59e0b', addedAt: '2026-12-17',
    minPlayers: 2, maxPlayers: 2, duration: 6,
    name: { ar: 'أربعة بصف', en: 'Connect 4' },
    tagline: { ar: 'خطط وأسقط القطع', en: 'Plan and drop' },
    description: { ar: 'أسقط القطع في الأعمدة ورتّب أربعاً قبل خصمك.', en: 'Drop discs into columns and connect four first.' },
    howTo: { ar: ['اختر عموداً', 'أربع قطع متتالية = فوز'], en: ['Pick a column', 'Four in a line wins'] },
  }),
  g({
    id: 'draw-guess', category: 'creative', status: 'soon', color: '#ec4899', addedAt: '2026-12-16',
    minPlayers: 3, maxPlayers: 12, duration: 15, featured: true,
    name: { ar: 'ارسم وخمّن', en: 'Draw & Guess' },
    tagline: { ar: 'واحد يرسم والباقي يخمّنون', en: 'One draws, everyone guesses' },
    description: { ar: 'كل جولة يرسم لاعب كلمة سرية والبقية يحاولون تخمينها بأسرع وقت.', en: 'Each round one player draws a secret word while the rest race to guess it.' },
    howTo: { ar: ['الرسّام يرى الكلمة', 'الباقون يكتبون تخميناتهم', 'نقاط للأسرع'], en: ['The drawer sees the word', 'Others type guesses', 'Fastest guess scores most'] },
  }),
  g({
    id: 'trivia', category: 'quiz', status: 'soon', color: '#8b5cf6', addedAt: '2026-12-15',
    minPlayers: 1, maxPlayers: 16, duration: 10,
    name: { ar: 'سؤال وجواب', en: 'Trivia Night' },
    tagline: { ar: 'اختبر ثقافتك', en: 'Test your knowledge' },
    description: { ar: 'أسئلة متنوعة بمؤقت ونقاط، بالعربية والإنجليزية.', en: 'Timed questions with points, in Arabic and English.' },
    howTo: { ar: ['اقرأ السؤال', 'اختر الإجابة قبل نهاية الوقت'], en: ['Read the question', 'Answer before time runs out'] },
  }),
  g({
    id: 'chess', category: 'board', status: 'soon', color: '#64748b', addedAt: '2026-12-12',
    minPlayers: 2, maxPlayers: 2, duration: 20,
    name: { ar: 'شطرنج', en: 'Chess' },
    tagline: { ar: 'مباراة العقول', en: 'Battle of minds' },
    description: { ar: 'مباراة شطرنج كاملة لشخصين مع مؤقت.', en: 'A full two-player chess match with clocks.' },
    howTo: { ar: ['الأبيض يبدأ', 'كش ملك = فوز'], en: ['White moves first', 'Checkmate wins'] },
  }),
];

// ميزات الصفحات (الجاتشا/السوق/التبادل) ليست ألعاب غرف
export const getGame = (id) => GAMES.find(x => x.id === id && !x.page);

import { GROUP1 } from './games-group1.js';
import { GROUP2 } from './games-group2.js';
import { GROUP3 } from './games-group3.js';
GAMES.push(...GROUP1, ...GROUP2, ...GROUP3);

// منطق كل لعبة في وحدة مستقلة داخل engines/ (الخادم هو الحَكَم دائماً)
export { ENGINES } from './engines/index.js';
