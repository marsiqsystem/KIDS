/**
 * Every word the guided entry shows, in the four languages (Dec 2026).
 *
 * The scene lines are Claude Design's ("KIDS EDU UDAAN - Onboarding Film",
 * udaan-film-data.js), at most about six words, because the students this is
 * for read very little. The long sentence for each scene is SPOKEN, not shown
 * (the voice clips, assets/udaan/voice).
 *
 * ⚠️ The Bengali, Hindi and Urdu of cardbirthday, whichone, staffclass, the
 * extra button words and the class names were written by Claude, not a native
 * speaker. They need the same native check as the voice script.
 */
export type Lang = "bn" | "hi" | "ur" | "en";
export const LANGS: Lang[] = ["bn", "hi", "ur", "en"];
export type Words = Record<Lang, string>;

export const LANG_NAME: Words = { bn: "বাংলা", hi: "हिन्दी", ur: "اردو", en: "English" };
export const RTL: Record<Lang, boolean> = { bn: false, hi: false, ur: true, en: false };

export const LINE: Record<string, Words> = {
  lang: { en: "Language", bn: "ভাষা", hi: "भाषा", ur: "زبان" },
  who: { en: "Who is holding the phone?", bn: "ফোনটা কার হাতে?", hi: "फ़ोन किसके हाथ में है?", ur: "فون کس کے ہاتھ میں ہے؟" },
  card: { en: "Do you have your KIDS card?", bn: "তোমার KIDS কার্ড আছে?", hi: "क्या तुम्हारे पास KIDS कार्ड है?", ur: "آپ کا KIDS کارڈ ہے؟" },
  scan: { en: "Show your card", bn: "কার্ডটা দেখাও", hi: "अपना कार्ड दिखाओ", ur: "اپنا کارڈ دکھائیں" },
  typeid: { en: "Type your card number", bn: "কার্ডের নম্বর লেখো", hi: "कार्ड का नंबर लिखो", ur: "کارڈ کا نمبر لکھیں" },
  findname: { en: "Let's find you. Your name?", bn: "চলো খুঁজি। তোমার নাম?", hi: "चलो ढूँढें। तुम्हारा नाम?", ur: "آئیے ڈھونڈیں۔ آپ کا نام؟" },
  finddob: { en: "When were you born?", bn: "তোমার জন্মদিন কবে?", hi: "तुम्हारा जन्मदिन कब है?", ur: "آپ کب پیدا ہوئے؟" },
  cardbirthday: { en: "Your birthday, please", bn: "তোমার জন্মদিন বলো", hi: "अपना जन्मदिन बताओ", ur: "اپنی تاریخِ پیدائش بتائیں" },
  deciding: { en: "Looking for you…", bn: "তোমাকে খুঁজছি…", hi: "तुम्हें ढूँढ रहे हैं…", ur: "آپ کو ڈھونڈ رہے ہیں…" },
  isyou: { en: "Is this you?", bn: "এটা কি তুমি?", hi: "क्या यह तुम हो?", ur: "کیا یہ آپ ہیں؟" },
  whichone: { en: "Which one is you?", bn: "কোনটা তুমি?", hi: "इनमें से तुम कौन?", ur: "ان میں آپ کون ہیں؟" },
  mobile: { en: "Family mobile number", bn: "বাড়ির মোবাইল নম্বর", hi: "घर का मोबाइल नंबर", ur: "گھر کا موبائل نمبر" },
  password: { en: "Make your own password", bn: "নিজের পাসওয়ার্ড বানাও", hi: "अपना पासवर्ड बनाओ", ur: "اپنا پاس ورڈ بنائیں" },
  celebrate: { en: "You're in!", bn: "তুমি ঢুকে পড়েছ!", hi: "तुम अंदर हो!", ur: "آپ اندر آ گئے!" },
  welcomeback: { en: "Welcome back", bn: "আবার স্বাগত", hi: "फिर से स्वागत", ur: "خوش آمدید" },
  pending: { en: "The office has your form", bn: "অফিসে তোমার ফর্ম আছে", hi: "दफ़्तर में तुम्हारा फ़ॉर्म है", ur: "دفتر میں آپ کا فارم ہے" },
  approved: { en: "The office said yes!", bn: "অফিস হ্যাঁ বলেছে!", hi: "दफ़्तर ने हाँ कहा!", ur: "دفتر نے ہاں کہہ دی!" },
  class: { en: "Welcome! Which class are you?", bn: "স্বাগত! তুমি কোন ক্লাসে?", hi: "स्वागत! तुम किस कक्षा में?", ur: "خوش آمدید! کون سی جماعت؟" },
  school: { en: "Which is your school?", bn: "তোমার স্কুল কোনটা?", hi: "तुम्हारा स्कूल कौन सा?", ur: "آپ کا اسکول کون سا؟" },
  sent: { en: "Sent!", bn: "পাঠানো হয়েছে!", hi: "भेज दिया!", ur: "بھیج دیا!" },
  staffname: { en: "Your name, please", bn: "আপনার নাম", hi: "आपका नाम", ur: "آپ کا نام" },
  staffclass: { en: "Which class's lessons?", bn: "কোন ক্লাসের পড়া দেখবেন?", hi: "किस कक्षा के पाठ?", ur: "کس جماعت کے اسباق؟" },
  staffmobile: { en: "Your mobile number", bn: "আপনার মোবাইল নম্বর", hi: "आपका मोबाइल नंबर", ur: "آپ کا موبائل نمبر" },
  staffsent: { en: "Sent to the KIDS office", bn: "KIDS অফিসে পাঠানো হল", hi: "KIDS दफ़्तर भेज दिया", ur: "KIDS دفتر بھیج دیا" },
  help: { en: "KIDS will call your family", bn: "KIDS তোমার বাড়িতে ফোন করবে", hi: "KIDS तुम्हारे घर फ़ोन करेगा", ur: "KIDS آپ کے گھر فون کرے گا" },
  "err-net": { en: "No internet right now", bn: "এখন ইন্টারনেট নেই", hi: "अभी इंटरनेट नहीं है", ur: "ابھی انٹرنیٹ نہیں ہے" },
  "err-camera": { en: "The camera is switched off", bn: "ক্যামেরা বন্ধ আছে", hi: "कैमरा बंद है", ur: "کیمرا بند ہے" },
  "err-card": { en: "Couldn't read the card", bn: "কার্ডটা পড়া গেল না", hi: "कार्ड पढ़ा नहीं गया", ur: "کارڈ پڑھا نہیں گیا" },
  "err-pass": { en: "Password didn't match", bn: "পাসওয়ার্ড মিলল না", hi: "पासवर्ड नहीं मिला", ur: "پاس ورڈ نہیں ملا" },
  "err-notfound": { en: "We couldn't find you yet", bn: "এখনও তোমাকে পাইনি", hi: "अभी तुम्हें नहीं ढूँढ पाए", ur: "ابھی آپ نہیں ملے" },
};

export const WORD = {
  yes: { en: "Yes", bn: "হ্যাঁ", hi: "हाँ", ur: "ہاں" },
  no: { en: "No", bn: "না", hi: "नहीं", ur: "نہیں" },
  retry: { en: "Try again", bn: "আবার চেষ্টা", hi: "फिर कोशिश", ur: "دوبارہ کوشش" },
  ok: { en: "OK", bn: "ঠিক আছে", hi: "ठीक है", ur: "ٹھیک ہے" },
  next: { en: "Next", bn: "এগিয়ে চলো", hi: "आगे", ur: "آگے" },
  done: { en: "Done", bn: "হয়ে গেছে", hi: "हो गया", ur: "ہو گیا" },
  enter: { en: "Go in", bn: "ভিতরে যাও", hi: "अंदर जाएँ", ur: "اندر جائیں" },
  open: { en: "Open app", bn: "অ্যাপ খোলো", hi: "ऐप खोलें", ur: "ایپ کھولیں" },
  forgot: { en: "Forgot it", bn: "ভুলে গেছি", hi: "भूल गया", ur: "بھول گیا" },
  call: { en: "Call my family", bn: "বাড়িতে ফোন করুক", hi: "घर फ़ोन करें", ur: "گھر فون کریں" },
  goback: { en: "Go back", bn: "ফিরে যাও", hi: "वापस", ur: "واپس" },
  latinOnly: { en: "Type in English letters: A B C", bn: "ইংরেজি অক্ষরে লেখো: A B C", hi: "अंग्रेज़ी अक्षरों में लिखो: A B C", ur: "انگریزی حروف میں لکھیں: A B C" },
  type: { en: "Type the number", bn: "নম্বর লেখো", hi: "नंबर लिखें", ur: "نمبر لکھیں" },
  notlisted: { en: "Not here", bn: "তালিকায় নেই", hi: "सूची में नहीं", ur: "فہرست میں نہیں" },
  student: { en: "Student", bn: "শিক্ষার্থী", hi: "विद्यार्थी", ur: "طالب علم" },
  parent: { en: "Parent", bn: "অভিভাবক", hi: "अभिभावक", ur: "سرپرست" },
  staff: { en: "Teacher / Staff", bn: "শিক্ষক / কর্মী", hi: "शिक्षक / स्टाफ़", ur: "استاد / عملہ" },
  makepw: { en: "Make password", bn: "পাসওয়ার্ড বানাও", hi: "पासवर्ड बनाओ", ur: "پاس ورڈ بنائیں" },
  stuck: { en: "I'm stuck", bn: "আটকে গেছি", hi: "मैं अटक गया", ur: "میں پھنس گیا" },
  skip: { en: "Skip", bn: "এড়িয়ে যাও", hi: "छोड़ें", ur: "چھوڑیں" },
  scanAgain: { en: "Scan again", bn: "আবার স্ক্যান", hi: "फिर स्कैन", ur: "دوبارہ اسکین" },
  again: { en: "Once more", bn: "আরেকবার", hi: "एक बार और", ur: "ایک بار پھر" },
  year: { en: "Year", bn: "বছর", hi: "साल", ur: "سال" },
  month: { en: "Month", bn: "মাস", hi: "महीना", ur: "مہینہ" },
  day: { en: "Day", bn: "দিন", hi: "दिन", ur: "دن" },
  typeName: { en: "Name in English letters", bn: "ইংরেজি অক্ষরে নাম", hi: "अंग्रेज़ी अक्षरों में नाम", ur: "انگریزی حروف میں نام" },
  typeSchool: { en: "First letters of the school", bn: "স্কুলের নামের শুরু", hi: "स्कूल के नाम के अक्षर", ur: "اسکول کے نام کے حروف" },
  password1: { en: "New password", bn: "নতুন পাসওয়ার্ড", hi: "नया पासवर्ड", ur: "نیا پاس ورڈ" },
  password2: { en: "Same again", bn: "আবার একই", hi: "फिर से वही", ur: "دوبارہ وہی" },
  yourPassword: { en: "Your password", bn: "তোমার পাসওয়ার্ড", hi: "तुम्हारा पासवर्ड", ur: "آپ کا پاس ورڈ" },
  sending: { en: "One moment…", bn: "একটু দাঁড়াও…", hi: "एक पल…", ur: "ایک لمحہ…" },
  other: { en: "Other", bn: "অন্য", hi: "अन्य", ur: "دیگر" },
  // 19 Dec 2026, Claude-written bn/hi/ur: need the native check.
  checkName: { en: "Check your name", bn: "নামটা দেখে নাও", hi: "अपना नाम देख लो", ur: "اپنا نام دیکھ لیں" },
  fixName: { en: "Fix my name", bn: "নাম ঠিক করো", hi: "नाम ठीक करो", ur: "نام ٹھیک کریں" },
  oldScreens: { en: "Use the old screens", bn: "পুরোনো পাতা", hi: "पुराने पन्ने", ur: "پرانے صفحات" },
} satisfies Record<string, Words>;

export function say(w: Words, lang: Lang): string {
  return w[lang] ?? w.en;
}

/** Numbers stay in Western digits everywhere: they are typed and checked that way. */
export const MONTHS: Record<Lang, string[]> = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  bn: ["জানু", "ফেব্রু", "মার্চ", "এপ্রি", "মে", "জুন", "জুলা", "আগ", "সেপ্টে", "অক্টো", "নভে", "ডিসে"],
  hi: ["जन", "फ़र", "मार्च", "अप्रै", "मई", "जून", "जुला", "अग", "सित", "अक्टू", "नव", "दिस"],
  ur: ["جنوری", "فروری", "مارچ", "اپریل", "مئی", "جون", "جولائی", "اگست", "ستمبر", "اکتوبر", "نومبر", "دسمبر"],
};
