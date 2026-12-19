// محتوى ألعاب المجموعة الأولى — كله أصلي أو حقائق عامة. أضف عناصر بنفس الشكل.
const w = (ar, en) => ({ ar, en });

// الدول: [رمز ISO, الاسم, العاصمة]
export const COUNTRIES = [
  ['sa', w('السعودية', 'Saudi Arabia'), w('الرياض', 'Riyadh')], ['ae', w('الإمارات', 'UAE'), w('أبوظبي', 'Abu Dhabi')], ['kw', w('الكويت', 'Kuwait'), w('الكويت', 'Kuwait City')],
  ['qa', w('قطر', 'Qatar'), w('الدوحة', 'Doha')], ['bh', w('البحرين', 'Bahrain'), w('المنامة', 'Manama')], ['om', w('عُمان', 'Oman'), w('مسقط', 'Muscat')],
  ['ye', w('اليمن', 'Yemen'), w('صنعاء', "Sana'a")], ['iq', w('العراق', 'Iraq'), w('بغداد', 'Baghdad')], ['jo', w('الأردن', 'Jordan'), w('عمّان', 'Amman')],
  ['sy', w('سوريا', 'Syria'), w('دمشق', 'Damascus')], ['lb', w('لبنان', 'Lebanon'), w('بيروت', 'Beirut')], ['ps', w('فلسطين', 'Palestine'), w('القدس', 'Jerusalem')],
  ['eg', w('مصر', 'Egypt'), w('القاهرة', 'Cairo')], ['sd', w('السودان', 'Sudan'), w('الخرطوم', 'Khartoum')], ['ly', w('ليبيا', 'Libya'), w('طرابلس', 'Tripoli')],
  ['tn', w('تونس', 'Tunisia'), w('تونس', 'Tunis')], ['dz', w('الجزائر', 'Algeria'), w('الجزائر', 'Algiers')], ['ma', w('المغرب', 'Morocco'), w('الرباط', 'Rabat')],
  ['mr', w('موريتانيا', 'Mauritania'), w('نواكشوط', 'Nouakchott')], ['so', w('الصومال', 'Somalia'), w('مقديشو', 'Mogadishu')], ['tr', w('تركيا', 'Turkey'), w('أنقرة', 'Ankara')],
  ['ir', w('إيران', 'Iran'), w('طهران', 'Tehran')], ['pk', w('باكستان', 'Pakistan'), w('إسلام آباد', 'Islamabad')], ['in', w('الهند', 'India'), w('نيودلهي', 'New Delhi')],
  ['cn', w('الصين', 'China'), w('بكين', 'Beijing')], ['jp', w('اليابان', 'Japan'), w('طوكيو', 'Tokyo')], ['kr', w('كوريا الجنوبية', 'South Korea'), w('سول', 'Seoul')],
  ['id', w('إندونيسيا', 'Indonesia'), w('جاكرتا', 'Jakarta')], ['my', w('ماليزيا', 'Malaysia'), w('كوالالمبور', 'Kuala Lumpur')], ['th', w('تايلاند', 'Thailand'), w('بانكوك', 'Bangkok')],
  ['ru', w('روسيا', 'Russia'), w('موسكو', 'Moscow')], ['gb', w('بريطانيا', 'United Kingdom'), w('لندن', 'London')], ['fr', w('فرنسا', 'France'), w('باريس', 'Paris')],
  ['de', w('ألمانيا', 'Germany'), w('برلين', 'Berlin')], ['it', w('إيطاليا', 'Italy'), w('روما', 'Rome')], ['es', w('إسبانيا', 'Spain'), w('مدريد', 'Madrid')],
  ['pt', w('البرتغال', 'Portugal'), w('لشبونة', 'Lisbon')], ['nl', w('هولندا', 'Netherlands'), w('أمستردام', 'Amsterdam')], ['se', w('السويد', 'Sweden'), w('ستوكهولم', 'Stockholm')],
  ['no', w('النرويج', 'Norway'), w('أوسلو', 'Oslo')], ['gr', w('اليونان', 'Greece'), w('أثينا', 'Athens')], ['ch', w('سويسرا', 'Switzerland'), w('برن', 'Bern')],
  ['us', w('أمريكا', 'United States'), w('واشنطن', 'Washington')], ['ca', w('كندا', 'Canada'), w('أوتاوا', 'Ottawa')], ['mx', w('المكسيك', 'Mexico'), w('مكسيكو سيتي', 'Mexico City')],
  ['br', w('البرازيل', 'Brazil'), w('برازيليا', 'Brasília')], ['ar', w('الأرجنتين', 'Argentina'), w('بوينس آيرس', 'Buenos Aires')], ['au', w('أستراليا', 'Australia'), w('كانبرا', 'Canberra')],
  ['ng', w('نيجيريا', 'Nigeria'), w('أبوجا', 'Abuja')], ['za', w('جنوب أفريقيا', 'South Africa'), w('بريتوريا', 'Pretoria')], ['ke', w('كينيا', 'Kenya'), w('نيروبي', 'Nairobi')],
  ['ua', w('أوكرانيا', 'Ukraine'), w('كييف', 'Kyiv')],
].map(([code, name, capital]) => ({ code, name, capital }));

// كلمات للحروف المبعثرة (كلمة واحدة 4–8 حروف)
export const SCRAMBLE = {
  ar: ['مدرسة', 'سيارة', 'طائرة', 'مكتبة', 'برتقال', 'حديقة', 'شمس', 'قمر', 'نجمة', 'بحر', 'جبل', 'صحراء', 'فراشة', 'زرافة', 'تمساح', 'قهوة', 'شاي', 'خبز', 'عصير', 'كرسي',
    'نافذة', 'مفتاح', 'هاتف', 'حاسوب', 'ملعب', 'مستشفى', 'مطار', 'سفينة', 'قطار', 'دراجة', 'بطيخ', 'موز', 'تفاح', 'عنب', 'ليمون', 'وردة', 'شجرة', 'مطر', 'ثلج', 'رياح'],
  en: ['school', 'planet', 'garden', 'rocket', 'castle', 'dragon', 'pirate', 'jungle', 'island', 'winter', 'summer', 'camera', 'guitar', 'pencil', 'window', 'basket', 'bottle', 'mirror', 'candle', 'turtle',
    'falcon', 'desert', 'orange', 'banana', 'cookie', 'coffee', 'bridge', 'stadium', 'helmet', 'puzzle', 'magnet', 'anchor', 'forest', 'thunder', 'balloon', 'diamond', 'kitchen', 'monster', 'penguin', 'volcano'],
};

// جمل سباق الكتابة (أصلية)
export const SENTENCES = {
  ar: [
    'القهوة في الصباح تجعل اليوم أجمل وأخف',
    'سافرنا إلى البحر وشاهدنا غروب الشمس معا',
    'الصبر مفتاح الفرج والعمل طريق النجاح',
    'اشترى أخي دراجة جديدة باللون الأزرق',
    'نلعب كل ليلة مع الأصدقاء في القناة الصوتية',
    'الجمل يستطيع أن يمشي أياما بدون ماء',
    'من جد وجد ومن زرع حصد',
    'تعلم البرمجة يحتاج إلى وقت وتجربة وصبر',
    'السماء صافية اليوم والنجوم واضحة جدا',
    'وضعت الكتاب على الطاولة بجانب النافذة',
    'أسرع لاعب في السباق يحصل على الكأس الذهبية',
    'الحديقة مليئة بالورود الحمراء والصفراء',
  ],
  en: [
    'the quick brown fox jumps over the lazy dog',
    'we played games with friends until midnight',
    'practice makes progress and progress makes champions',
    'a cup of tea and a good book make a perfect evening',
    'the falcon flew high above the golden desert',
    'every great journey starts with a single step',
    'my keyboard sounds loud when i type very fast',
    'the stadium was full of fans singing together',
    'pizza tastes better when you share it with friends',
    'the rocket launched into the bright blue sky',
    'never give up on a dream just because of time',
    'the turtle won the race by staying calm and steady',
  ],
};

// ألغاز الإيموجي: الإيموجي + الإجابات المقبولة (بعد التطبيع)
export const EMOJI_PUZZLES = [
  ['🌧️🌈', w('قوس قزح', 'rainbow'), ['قوس قزح', 'قوس المطر', 'rainbow']],
  ['🐝🍯', w('عسل', 'honey'), ['عسل', 'العسل', 'honey']],
  ['🌙⭐', w('ليل', 'night'), ['ليل', 'الليل', 'night', 'nighttime']],
  ['🔥🚒', w('إطفائي', 'firefighter'), ['اطفائي', 'رجل الاطفاء', 'الاطفاء', 'firefighter', 'fireman']],
  ['☕🥐', w('فطور', 'breakfast'), ['فطور', 'الفطور', 'افطار', 'breakfast']],
  ['🎂🎉', w('عيد ميلاد', 'birthday'), ['عيد ميلاد', 'عيد الميلاد', 'birthday', 'birthday party']],
  ['🐪🏜️', w('صحراء', 'desert'), ['صحراء', 'الصحراء', 'desert']],
  ['❄️⛄', w('رجل الثلج', 'snowman'), ['رجل الثلج', 'رجل ثلج', 'snowman']],
  ['🌊🏄', w('ركوب الأمواج', 'surfing'), ['ركوب الامواج', 'تزلج على الماء', 'surfing', 'surf']],
  ['📚🏫', w('مدرسة', 'school'), ['مدرسه', 'المدرسه', 'school']],
  ['✈️🧳', w('سفر', 'travel'), ['سفر', 'السفر', 'travel', 'trip', 'vacation']],
  ['🍿🎬', w('سينما', 'cinema'), ['سينما', 'السينما', 'فيلم', 'cinema', 'movie', 'movies']],
  ['⚽🥅', w('هدف', 'goal'), ['هدف', 'قول', 'goal']],
  ['🦷🪥', w('فرشاة أسنان', 'toothbrush'), ['فرشاه اسنان', 'فرشاه الاسنان', 'toothbrush']],
  ['🌞🕶️', w('صيف', 'summer'), ['صيف', 'الصيف', 'summer']],
  ['🍂🍁', w('خريف', 'autumn'), ['خريف', 'الخريف', 'autumn', 'fall']],
  ['👑👸', w('ملكة', 'queen'), ['ملكه', 'الملكه', 'اميره', 'queen', 'princess']],
  ['🐟🎣', w('صيد السمك', 'fishing'), ['صيد السمك', 'صيد', 'fishing']],
  ['🎮🕹️', w('ألعاب فيديو', 'video games'), ['العاب فيديو', 'العاب', 'قيمز', 'video games', 'gaming', 'games']],
  ['🍕🇮🇹', w('بيتزا', 'pizza'), ['بيتزا', 'pizza']],
  ['🧊🥤', w('مشروب بارد', 'cold drink'), ['مشروب بارد', 'عصير بارد', 'cold drink', 'iced drink']],
  ['🏠🔑', w('مفتاح البيت', 'house key'), ['مفتاح البيت', 'مفتاح', 'house key', 'key', 'home key']],
  ['⏰😴', w('منبه', 'alarm clock'), ['منبه', 'ساعه منبه', 'alarm', 'alarm clock']],
  ['🚀🌕', w('رحلة إلى القمر', 'moon landing'), ['رحله الى القمر', 'القمر', 'فضاء', 'moon landing', 'moon', 'space']],
  ['🐄🥛', w('حليب', 'milk'), ['حليب', 'الحليب', 'لبن', 'milk']],
  ['💤🛏️', w('نوم', 'sleep'), ['نوم', 'النوم', 'sleep', 'bedtime']],
  ['🌵☀️', w('حر', 'heat'), ['حر', 'حراره', 'صحراء', 'heat', 'hot', 'desert']],
  ['🥚🐣', w('فقس', 'hatch'), ['فقس', 'كتكوت', 'hatch', 'chick', 'hatching']],
  ['🎤🎶', w('غناء', 'singing'), ['غناء', 'اغنيه', 'مغني', 'singing', 'song', 'singer', 'karaoke']],
  ['🧑‍🍳🍳', w('طباخ', 'chef'), ['طباخ', 'شيف', 'طبخ', 'chef', 'cook', 'cooking']],
  ['🏃💨', w('سرعة', 'speed'), ['سرعه', 'ركض', 'جري', 'speed', 'running', 'fast']],
  ['🌴🥥', w('جوز الهند', 'coconut'), ['جوز الهند', 'نارجيل', 'coconut']],
  ['🐘🥜', w('فيل', 'elephant'), ['فيل', 'الفيل', 'elephant']],
  ['🧠💡', w('فكرة', 'idea'), ['فكره', 'ذكاء', 'idea', 'smart', 'genius']],
  ['💍💒', w('زواج', 'wedding'), ['زواج', 'عرس', 'زفاف', 'wedding', 'marriage']],
  ['🦁👑', w('ملك الغابة', 'king of the jungle'), ['ملك الغابه', 'اسد', 'الاسد', 'king of the jungle', 'lion', 'lion king']],
].map(([emoji, answer, accept]) => ({ emoji, answer, accept }));

// عناصر "وش اللي تغيّر" و"البحث عن الشيء": إيموجي مع أسماء
export const OBJECTS = [
  ['🍎', w('تفاحة', 'apple')], ['🍌', w('موزة', 'banana')], ['🍇', w('عنب', 'grapes')], ['🍉', w('بطيخ', 'watermelon')], ['🍓', w('فراولة', 'strawberry')],
  ['🥕', w('جزرة', 'carrot')], ['🌽', w('ذرة', 'corn')], ['🍩', w('دونات', 'donut')], ['🍪', w('كوكيز', 'cookie')], ['🧁', w('كب كيك', 'cupcake')],
  ['⚽', w('كرة قدم', 'football')], ['🏀', w('كرة سلة', 'basketball')], ['🎈', w('بالون', 'balloon')], ['🎁', w('هدية', 'gift')], ['🔑', w('مفتاح', 'key')],
  ['⏰', w('منبه', 'alarm clock')], ['📱', w('جوال', 'phone')], ['💡', w('لمبة', 'light bulb')], ['🕶️', w('نظارة شمسية', 'sunglasses')], ['🎩', w('قبعة', 'top hat')],
  ['🐱', w('قطة', 'cat')], ['🐶', w('كلب', 'dog')], ['🐸', w('ضفدع', 'frog')], ['🦊', w('ثعلب', 'fox')], ['🐼', w('باندا', 'panda')],
  ['🐢', w('سلحفاة', 'turtle')], ['🦋', w('فراشة', 'butterfly')], ['🐙', w('أخطبوط', 'octopus')], ['🦉', w('بومة', 'owl')], ['🐪', w('جمل', 'camel')],
  ['🚗', w('سيارة', 'car')], ['🚲', w('دراجة', 'bicycle')], ['✈️', w('طائرة', 'airplane')], ['🚀', w('صاروخ', 'rocket')], ['⛵', w('قارب', 'sailboat')],
  ['🌵', w('صبار', 'cactus')], ['🌻', w('دوار الشمس', 'sunflower')], ['🍄', w('فطر', 'mushroom')], ['⭐', w('نجمة', 'star')], ['🌙', w('هلال', 'crescent moon')],
  ['🎸', w('جيتار', 'guitar')], ['🥁', w('طبل', 'drum')], ['🎲', w('نرد', 'dice')], ['🧩', w('قطعة أحجية', 'puzzle piece')], ['🪁', w('طائرة ورقية', 'kite')],
].map(([e, name]) => ({ e, name }));

// كلمات قصيرة وسهلة لسباق الكتابة (سهل ≤ 4 حروف، متوسط ≤ 6 حروف)
export const TYPING_WORDS = {
  ar: {
    easy: ['باب', 'بيت', 'قلم', 'ورد', 'نور', 'شمس', 'قمر', 'بحر', 'نهر', 'جبل', 'كتب', 'لعب', 'أكل', 'شرب', 'نام', 'قام', 'ماء', 'خبز', 'تمر', 'لبن', 'عين', 'يد', 'رجل', 'أب', 'أم', 'أخ', 'ولد', 'بنت', 'سوق', 'طير', 'قط', 'فيل', 'نمر', 'حب', 'سلم', 'كرة', 'فوز', 'جري', 'ليل', 'يوم', 'حر', 'برد', 'ثلج', 'مطر', 'ريح', 'وقت', 'صوت', 'لون', 'حلو', 'مر'],
    medium: ['مدرسة', 'سيارة', 'طائرة', 'حديقة', 'صديق', 'لاعب', 'مباراة', 'قهوة', 'شاي', 'كتاب', 'نافذة', 'مفتاح', 'هاتف', 'ساعة', 'طاولة', 'كرسي', 'سريع', 'جميل', 'كبير', 'صغير', 'جديد', 'قديم', 'سعيد', 'مدينة', 'شارع', 'سماء', 'نجمة', 'زهرة', 'فراشة', 'غابة'],
  },
  en: {
    easy: ['cat', 'dog', 'sun', 'run', 'big', 'red', 'cup', 'hat', 'box', 'win', 'fun', 'top', 'map', 'bus', 'car', 'egg', 'pen', 'sky', 'sea', 'ice', 'fox', 'joy', 'yes', 'go', 'up', 'day', 'key', 'bed', 'toy', 'jam', 'mix', 'zip', 'fast', 'play', 'game', 'love', 'home', 'blue', 'cake', 'fish', 'bird', 'tree', 'rain', 'moon', 'star', 'king', 'gold', 'ball', 'door', 'book'],
    medium: ['happy', 'music', 'pizza', 'water', 'green', 'quick', 'smile', 'river', 'light', 'dream', 'party', 'house', 'apple', 'chair', 'tiger', 'snake', 'beach', 'cloud', 'brave', 'magic', 'rocket', 'friend', 'garden', 'planet', 'winter', 'coffee', 'player', 'little', 'yellow', 'orange'],
  },
};
