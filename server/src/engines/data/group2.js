// محتوى ألعاب المجموعة الثانية — أصلي
const w = (ar, en) => ({ ar, en });

// لعبة المواقف: موقف + "وش تسوي؟"
export const SITUATIONS = [
  w('صحيت ولقيت نفسك في جسم قطتك ليوم كامل. وش أول شي تسويه؟', 'You wake up as your cat for a day. What do you do first?'),
  w('وصلت للمطار وتذكرت إنك نسيت الجواز في البيت. وش تقول للموظف؟', 'You reach the airport and realize your passport is at home. What do you tell the agent?'),
  w('صرت مدير المدرسة ليوم واحد. أول قرار؟', "You're the school principal for one day. First decision?"),
  w('اكتشفت إن عندك قوة خارقة وحدة بس: تقدر تكلم الأجهزة. وش تسأل الثلاجة؟', 'Your only superpower: talking to appliances. What do you ask the fridge?'),
  w('أعطوك مليون ريال بشرط تصرفها في ساعة. وش تشتري؟', 'You get a million but must spend it in one hour. What do you buy?'),
  w('علقت في المصعد مع شخص مشهور. وش تقول له؟', "You're stuck in an elevator with a celebrity. What do you say?"),
  w('صديقك طبخ أكلة سيئة جداً وسألك عن رأيك. وش ترد؟', 'Your friend cooked a terrible meal and asks your opinion. Your reply?'),
  w('دخلت اجتماع مهم بالخطأ وكلهم ينتظرون كلمتك. وش تقول؟', 'You walk into an important meeting by mistake and everyone waits for your speech. What do you say?'),
  w('لو تقدر ترجع بالزمن لمرة وحدة، وين تروح؟', 'You can time-travel once. Where do you go?'),
  w('اخترعت تطبيق جديد. وش اسمه ووش يسوي؟', 'You invented a new app. Its name and what it does?'),
  w('جارك يزعجك كل ليلة بالطبل. وش الحل الذكي؟', 'Your neighbor plays drums every night. Smart solution?'),
  w('طلعت فجأة على البث المباشر قدام مليون شخص. أول جملة؟', 'You are suddenly live in front of a million people. First sentence?'),
  w('لو الحيوانات تتكلم، أي حيوان راح يكون أكثر شخص مزعج؟ وليش؟', 'If animals could talk, which would be the most annoying and why?'),
  w('حصلت على فرصة تسمي يوم جديد في الأسبوع. وش اسمه ووش يصير فيه؟', 'You get to add a new weekday. Its name and what happens on it?'),
  w('وش أسوأ هدية ممكن تجيبها لمديرك؟', 'Worst possible gift for your boss?'),
  w('لو تقدر تحذف شي واحد من العالم للأبد، وش هو؟', 'You can delete one thing from the world forever. What is it?'),
  w('اكتب عنوان خبر عاجل عن نفسك بعد 10 سنوات.', 'Write a breaking-news headline about yourself in 10 years.'),
  w('روبوت صار يقلدك في كل شي. وش أغرب عادة راح يقلدها؟', 'A robot copies you. What weird habit will it copy?'),
  w('وش الشي اللي لو قلته في مقابلة عمل تنقبل فوراً؟', 'What could you say in a job interview to get hired instantly?'),
  w('اخترع قانون جديد لازم الكل يطبقه.', 'Invent a new law everyone must follow.'),
];

// المزوّر: سؤال حقيقي + سؤال مختلف قليلاً للمزوّر (إجابات أرقام أو كلمات قصيرة)
export const FAKER = [
  [w('كم ساعة تنام في الليلة؟', 'How many hours do you sleep a night?'), w('كم ساعة تقضي على الجوال يومياً؟', 'How many hours a day are you on your phone?')],
  [w('كم كوب قهوة تشرب في اليوم؟', 'How many coffees do you drink a day?'), w('كم مرة تغسل يدينك في اليوم؟', 'How many times a day do you wash your hands?')],
  [w('وش أفضل أكلة عندك؟', 'What is your favorite food?'), w('وش أكلة ما تحبها أبداً؟', 'What food do you hate?')],
  [w('كم عمرك لما تعلمت السباحة؟', 'How old were you when you learned to swim?'), w('كم عمرك لما سافرت أول مرة؟', 'How old were you on your first trip?')],
  [w('كم دولة زرت؟', 'How many countries have you visited?'), w('كم مرة انتقلت من بيت لبيت؟', 'How many times have you moved house?')],
  [w('وش لونك المفضل؟', 'Your favorite color?'), w('وش لون سيارة أحلامك؟', 'The color of your dream car?')],
  [w('كم عدد أصدقائك المقربين؟', 'How many close friends do you have?'), w('كم شخص في عائلتك؟', 'How many people in your family?')],
  [w('وش أول شي تسويه إذا صحيت؟', 'First thing you do when you wake up?'), w('وش آخر شي تسويه قبل النوم؟', 'Last thing you do before sleeping?')],
  [w('وش أفضل فصل في السنة؟', 'Best season of the year?'), w('في أي فصل تمرض أكثر؟', 'Which season do you get sick most?')],
  [w('كم ساعة تلعب ألعاب في الأسبوع؟', 'How many hours a week do you play games?'), w('كم ساعة تذاكر أو تشتغل يومياً؟', 'How many hours a day do you study or work?')],
  [w('وش أفضل حيوان أليف؟', 'Best pet?'), w('وش أكثر حيوان تخاف منه؟', 'Which animal scares you most?')],
  [w('كم درجة حرارة الجو اللي تحبها؟', 'Your ideal weather temperature?'), w('كم سرعة السيارة اللي تسوق فيها عادة؟', 'Your usual driving speed?')],
  [w('وش أفضل مكان تجلس فيه بالبيت؟', 'Favorite spot at home?'), w('وش أكثر مكان تكره تنظفه؟', 'Place you hate cleaning most?')],
  [w('كم مرة تطلب أكل من برا بالأسبوع؟', 'How many times a week do you order food?'), w('كم مرة تروح النادي بالأسبوع؟', 'How many times a week do you go to the gym?')],
  [w('وش أول تطبيق تفتحه بالصباح؟', 'First app you open in the morning?'), w('وش التطبيق اللي تتمنى ينحذف؟', 'Which app do you wish was deleted?')],
  [w('كم عدد أكواب الماء اللي تشربها يومياً؟', 'How many glasses of water a day?'), w('كم حبة تمر تاكل في الجلسة؟', 'How many dates do you eat in one sitting?')],
];

// المزاد الأعمى: أغراض بقيمة سرية تُكشف بعد الفوز
export const AUCTION_ITEMS = [
  ['🏺', w('مزهرية قديمة', 'Ancient vase'), [50, 600]], ['💎', w('حجر لامع', 'Shiny gem'), [100, 900]], ['🗝️', w('مفتاح غامض', 'Mystery key'), [0, 700]],
  ['📦', w('صندوق مغلق', 'Sealed box'), [0, 1000]], ['🎻', w('كمان عتيق', 'Old violin'), [150, 650]], ['🖼️', w('لوحة مجهولة', 'Unknown painting'), [20, 950]],
  ['⌚', w('ساعة ذهبية', 'Golden watch'), [200, 700]], ['🧸', w('دمية نادرة', 'Rare teddy'), [10, 500]], ['🪙', w('عملة أثرية', 'Ancient coin'), [80, 800]],
  ['🎮', w('جهاز ألعاب قديم', 'Retro console'), [100, 550]], ['🧭', w('بوصلة قرصان', "Pirate's compass"), [30, 850]], ['👟', w('حذاء موقّع', 'Signed sneakers'), [120, 600]],
  ['📜', w('خريطة كنز', 'Treasure map'), [0, 1000]], ['🥚', w('بيضة غريبة', 'Strange egg'), [0, 900]], ['🚲', w('دراجة كلاسيكية', 'Classic bike'), [150, 500]],
].map(([e, name, range]) => ({ e, name, range }));

// المحكمة: قضايا طريفة
export const CASES = [
  w('المتهم أكل آخر قطعة بيتزا بدون ما يسأل أحد.', 'The defendant ate the last slice of pizza without asking.'),
  w('المتهم يرد على الرسائل بـ "ok" فقط منذ 3 سنوات.', 'The defendant has replied "ok" to every message for 3 years.'),
  w('المتهم شغّل منبه الساعة 5 الفجر يوم الإجازة.', 'The defendant set a 5 AM alarm on a holiday.'),
  w('المتهم حرق أحداث المسلسل للمجموعة كلها.', 'The defendant spoiled the series finale for the whole group.'),
  w('المتهم ترك المكيف شغال وطلع مسافر.', 'The defendant left the AC on and went on a trip.'),
  w('المتهم يقول "خمس دقايق وأوصل" وهو لسا في البيت.', 'The defendant says "5 minutes away" while still at home.'),
  w('المتهم أخذ الشاحن ولا رجعه.', 'The defendant borrowed the charger and never returned it.'),
  w('المتهم يلعب بصوت عالي في القناة الصوتية الساعة 3 الفجر.', 'The defendant plays loudly in voice chat at 3 AM.'),
  w('المتهم حط ملح بدل سكر في الشاي عمداً.', 'The defendant put salt instead of sugar in the tea on purpose.'),
  w('المتهم فاز في اللعبة وصار يتفاخر لمدة أسبوع.', 'The defendant won the game and bragged for a whole week.'),
  w('المتهم يطلب نص الطلب من أكلك كل مرة.', 'The defendant always eats half of your order.'),
  w('المتهم سمّى الواي فاي باسم محرج.', 'The defendant renamed the Wi-Fi to something embarrassing.'),
];

// أكمل القصة: بدايات
export const STORY_STARTS = [
  w('في ليلة ممطرة، طرق شخص غريب الباب و', 'On a rainy night, a stranger knocked on the door and'),
  w('فتحت الثلاجة ولقيت', 'I opened the fridge and found'),
  w('كان القطار سيصل بعد دقيقة، لكن', 'The train was one minute away, but'),
  w('في أول يوم في المدرسة الجديدة،', 'On the first day at the new school,'),
  w('وجدت خريطة قديمة تحت السرير تقول', 'I found an old map under the bed that said'),
  w('قرر الجمل أن يسافر إلى القمر لأن', 'The camel decided to travel to the moon because'),
];

// الرسام الأعمى: كلمات + لوحة إيموجي
export const EMOJI_WORDS = [
  w('عيد ميلاد', 'birthday'), w('مستشفى', 'hospital'), w('شاطئ', 'beach'), w('مطار', 'airport'), w('مطعم', 'restaurant'), w('مدرسة', 'school'), w('فضاء', 'space'),
  w('حفلة', 'party'), w('مطر', 'rain'), w('كرة القدم', 'football'), w('شتاء', 'winter'), w('حديقة حيوانات', 'zoo'), w('سينما', 'cinema'), w('رحلة بحرية', 'cruise'),
  w('مزرعة', 'farm'), w('طبيب أسنان', 'dentist'), w('عرس', 'wedding'), w('قرصان', 'pirate'), w('ساحر', 'wizard'), w('صحراء', 'desert'), w('بركان', 'volcano'),
  w('سوبرماركت', 'supermarket'), w('مكتبة', 'library'), w('شرطي', 'police'), w('إطفائي', 'firefighter'), w('رائد فضاء', 'astronaut'), w('طباخ', 'chef'), w('ديناصور', 'dinosaur'),
];
export const EMOJI_PALETTE = ('😀😂😍😎😴🤔😱😡🥳🤢👶👨‍🍳👮🧙🏴‍☠️🧑‍🚀👰🤵💃🕺🐶🐱🐄🐔🐪🦁🐘🦖🐟🐝🌧️☀️❄️🔥🌊🌋🏜️🌳🌙⭐🍕🍔🍰🎂🍦☕🍎🥕🧀🛒✈️🚀🚗🚢🚂🚲⚽🏀🎾🎮🎬🎤🎸🎁🎈🎉💍🏥🏫🏠🏰⛺🦷💉📚📖🔑💰💎⏰📱💡🔨🪄⚔️🗺️🧭⛄🌈🎭🍿').match(/\p{Extended_Pictographic}(\u200d\p{Extended_Pictographic}|\ufe0f)*/gu);

// كلمة السر (Codenames): كلمات اللوحة
export const CODE_WORDS = {
  ar: ['قمر', 'شمس', 'بحر', 'جبل', 'نار', 'ثلج', 'قلم', 'كتاب', 'باب', 'مفتاح', 'سيف', 'تاج', 'ملك', 'لص', 'طبيب', 'نجم', 'قلب', 'عين', 'يد', 'ساعة', 'سيارة', 'طائرة', 'قطار', 'سفينة', 'حصان', 'أسد', 'نمر', 'صقر', 'سمكة', 'نحلة',
    'وردة', 'شجرة', 'تفاحة', 'برتقال', 'خبز', 'عسل', 'حليب', 'قهوة', 'شاي', 'ذهب', 'فضة', 'ماس', 'كرة', 'ملعب', 'مدرسة', 'مستشفى', 'سوق', 'قصر', 'كهف', 'جسر',
    'شبح', 'روبوت', 'ديناصور', 'قرصان', 'كنز', 'خريطة', 'بوصلة', 'مرآة', 'شمعة', 'مصباح', 'هاتف', 'حاسوب', 'كاميرا', 'موسيقى', 'طبل', 'غيمة', 'مطر', 'رعد', 'ريح', 'رمل'],
  en: ['moon', 'sun', 'sea', 'mountain', 'fire', 'snow', 'pen', 'book', 'door', 'key', 'sword', 'crown', 'king', 'thief', 'doctor', 'star', 'heart', 'eye', 'hand', 'watch', 'car', 'plane', 'train', 'ship', 'horse', 'lion', 'tiger', 'falcon', 'fish', 'bee',
    'rose', 'tree', 'apple', 'orange', 'bread', 'honey', 'milk', 'coffee', 'tea', 'gold', 'silver', 'diamond', 'ball', 'stadium', 'school', 'hospital', 'market', 'palace', 'cave', 'bridge',
    'ghost', 'robot', 'dinosaur', 'pirate', 'treasure', 'map', 'compass', 'mirror', 'candle', 'lamp', 'phone', 'computer', 'camera', 'music', 'drum', 'cloud', 'rain', 'thunder', 'wind', 'sand'],
};
