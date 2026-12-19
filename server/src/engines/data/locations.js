// مواقع لعبة الجاسوس — كل موقع مع أدوار للاعبين (بالعربية والإنجليزية)
const w = (ar, en) => ({ ar, en });
const L = (name, roles) => ({ name, roles });
export const LOCATIONS = [
  L(w('مطار', 'Airport'), [w('طيار', 'Pilot'), w('مضيفة', 'Flight attendant'), w('مسافر', 'Passenger'), w('موظف جوازات', 'Passport officer')]),
  L(w('مستشفى', 'Hospital'), [w('طبيب', 'Doctor'), w('ممرض', 'Nurse'), w('مريض', 'Patient'), w('زائر', 'Visitor')]),
  L(w('مدرسة', 'School'), [w('معلم', 'Teacher'), w('طالب', 'Student'), w('مدير', 'Principal'), w('حارس', 'Guard')]),
  L(w('مطعم', 'Restaurant'), [w('طباخ', 'Chef'), w('نادل', 'Waiter'), w('زبون', 'Customer'), w('كاشير', 'Cashier')]),
  L(w('سينما', 'Cinema'), [w('مشاهد', 'Viewer'), w('بائع فشار', 'Popcorn seller'), w('عامل التذاكر', 'Ticket clerk'), w('مخرج', 'Director')]),
  L(w('شاطئ', 'Beach'), [w('سباح', 'Swimmer'), w('منقذ', 'Lifeguard'), w('بائع آيسكريم', 'Ice cream seller'), w('مصوّر', 'Photographer')]),
  L(w('ملعب كرة قدم', 'Football stadium'), [w('لاعب', 'Player'), w('حكم', 'Referee'), w('مشجع', 'Fan'), w('مدرب', 'Coach')]),
  L(w('بنك', 'Bank'), [w('صرّاف', 'Teller'), w('مدير البنك', 'Manager'), w('عميل', 'Customer'), w('حارس أمن', 'Security guard')]),
  L(w('محطة فضاء', 'Space station'), [w('رائد فضاء', 'Astronaut'), w('مهندس', 'Engineer'), w('عالم', 'Scientist'), w('قائد المهمة', 'Commander')]),
  L(w('سفينة سياحية', 'Cruise ship'), [w('قبطان', 'Captain'), w('سائح', 'Tourist'), w('طباخ', 'Cook'), w('بحّار', 'Sailor')]),
  L(w('سوبرماركت', 'Supermarket'), [w('كاشير', 'Cashier'), w('متسوق', 'Shopper'), w('عامل رفوف', 'Stocker'), w('جزّار', 'Butcher')]),
  L(w('صالة رياضية', 'Gym'), [w('مدرب', 'Trainer'), w('لاعب حديد', 'Bodybuilder'), w('موظف استقبال', 'Receptionist'), w('مبتدئ', 'Beginner')]),
  L(w('حديقة حيوانات', 'Zoo'), [w('حارس الحديقة', 'Zookeeper'), w('طبيب بيطري', 'Vet'), w('زائر', 'Visitor'), w('طفل', 'Kid')]),
  L(w('فندق', 'Hotel'), [w('موظف استقبال', 'Receptionist'), w('نزيل', 'Guest'), w('عامل نظافة', 'Housekeeper'), w('حامل الحقائب', 'Bellboy')]),
  L(w('مخيم بري', 'Desert camp'), [w('مخيّم', 'Camper'), w('طباخ', 'Cook'), w('دليل', 'Guide'), w('صاحب الجمال', 'Camel owner')]),
  L(w('محطة قطار', 'Train station'), [w('سائق القطار', 'Driver'), w('مسافر', 'Traveler'), w('مفتش تذاكر', 'Conductor'), w('بائع قهوة', 'Coffee seller')]),
  L(w('استوديو تلفزيون', 'TV studio'), [w('مذيع', 'Host'), w('مصوّر', 'Camera operator'), w('ضيف', 'Guest'), w('مخرج', 'Director')]),
  L(w('مركز شرطة', 'Police station'), [w('ضابط', 'Officer'), w('محقق', 'Detective'), w('مُبلّغ', 'Reporter'), w('محامٍ', 'Lawyer')]),
];
