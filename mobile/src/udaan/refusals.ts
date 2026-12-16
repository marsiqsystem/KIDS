import type { Lang } from "./words";

/**
 * The server's refusals, in the child's language (16 Dec 2026).
 *
 * The server says no in English, one copy for the website and the app
 * (src/lib/app/door-sentences.ts). A child who chose Bengali saw "That date of
 * birth does not match…" under a Bengali line. Each known sentence is matched
 * here and said again in the chosen language; anything unknown (a sentence the
 * server gains later) stays in English rather than being guessed at.
 *
 * ⚠️ The Bengali, Hindi and Urdu were written by Claude, not a native speaker,
 * and need the same native check as the rest of words.ts.
 */
type Say = Record<Exclude<Lang, "en">, (v: string[]) => string>;

const RULES: { match: RegExp; say: Say }[] = [
  {
    match: /^No student with that number/,
    say: {
      bn: () => "এই নম্বরে কোনো ছাত্রছাত্রী নেই। KIDS কার্ডের 9টা সংখ্যা দেখে নাও।",
      hi: () => "इस नंबर से कोई छात्र नहीं मिला। अपने KIDS कार्ड के 9 अंक जाँच लो।",
      ur: () => "اس نمبر سے کوئی طالب علم نہیں ملا۔ اپنے KIDS کارڈ کے 9 ہندسے دیکھ لیں۔",
    },
  },
  {
    match: /^Type the 9 digits on your KIDS card/,
    say: { bn: () => "KIDS কার্ডের 9টা সংখ্যা লেখো।", hi: () => "KIDS कार्ड के 9 अंक लिखो।", ur: () => "KIDS کارڈ کے 9 ہندسے لکھیں۔" },
  },
  {
    match: /^This account is already open/,
    say: {
      bn: () => "এই অ্যাকাউন্ট আগেই খোলা হয়েছে। নিজের পাসওয়ার্ড দিয়ে ঢোকো।",
      hi: () => "यह खाता पहले से खुला है। अपने पासवर्ड से अंदर आओ।",
      ur: () => "یہ اکاؤنٹ پہلے سے کھلا ہے۔ اپنے پاس ورڈ سے داخل ہوں۔",
    },
  },
  {
    match: /^We have no date of birth for you/,
    say: {
      bn: () => "তোমার জন্মতারিখ আমাদের কাছে নেই। KIDS অফিসকে বলো — ওরা হ্যাঁ বললে অ্যাপ নিজেই খুলে যাবে।",
      hi: () => "तुम्हारी जन्मतिथि हमारे पास नहीं है। KIDS दफ़्तर से कहो — उनके हाँ कहते ही ऐप अपने आप खुल जाएगा।",
      ur: () => "آپ کی تاریخِ پیدائش ہمارے پاس نہیں ہے۔ KIDS دفتر سے کہیں — ان کے ہاں کہتے ہی ایپ خود کھل جائے گی۔",
    },
  },
  {
    match: /^That date of birth does not match/,
    say: {
      bn: () => "জন্মতারিখ মিলল না। স্কুলের খাতায় যে তারিখ আছে, সেটা দাও।",
      hi: () => "जन्मतिथि मेल नहीं खाई। स्कूल के रिकॉर्ड वाली तारीख़ डालो।",
      ur: () => "تاریخِ پیدائش نہیں ملی۔ اسکول کے ریکارڈ والی تاریخ ڈالیں۔",
    },
  },
  {
    match: /^Too many wrong dates of birth/,
    say: {
      bn: () => "আজ এই অ্যাকাউন্টে অনেকবার ভুল জন্মতারিখ দেওয়া হয়েছে। KIDS অফিসকে খুলে দিতে বলো।",
      hi: () => "आज इस खाते पर कई बार ग़लत जन्मतिथि डाली गई। KIDS दफ़्तर से खुलवाओ।",
      ur: () => "آج اس اکاؤنٹ پر کئی بار غلط تاریخِ پیدائش ڈالی گئی۔ KIDS دفتر سے کھلوائیں۔",
    },
  },
  {
    match: /^Check your User ID and/,
    say: { bn: () => "User ID আর বাকি তথ্য মিলিয়ে দেখো।", hi: () => "User ID और बाकी जानकारी जाँच लो।", ur: () => "User ID اور باقی معلومات دیکھ لیں۔" },
  },
  {
    match: /^Type your date of birth/,
    say: { bn: () => "জন্মতারিখ দাও — দিন, মাস, বছর।", hi: () => "जन्मतिथि डालो — दिन, महीना, साल।", ur: () => "تاریخِ پیدائش ڈالیں — دن، مہینہ، سال۔" },
  },
  {
    match: /^Type your family's 10-digit mobile number/,
    say: { bn: () => "বাড়ির 10 সংখ্যার মোবাইল নম্বর লেখো।", hi: () => "घर का 10 अंकों का मोबाइल नंबर लिखो।", ur: () => "گھر کا 10 ہندسوں کا موبائل نمبر لکھیں۔" },
  },
  {
    match: /^Type your 10-digit mobile number/,
    say: { bn: () => "আপনার 10 সংখ্যার মোবাইল নম্বর লিখুন।", hi: () => "अपना 10 अंकों का मोबाइल नंबर लिखिए।", ur: () => "اپنا 10 ہندسوں کا موبائل نمبر لکھیں۔" },
  },
  {
    match: /^Your password needs at least 6/,
    say: { bn: () => "পাসওয়ার্ডে অন্তত 6টা অক্ষর লাগবে।", hi: () => "पासवर्ड में कम से कम 6 अक्षर चाहिए।", ur: () => "پاس ورڈ میں کم از کم 6 حروف چاہئیں۔" },
  },
  {
    match: /^That password is too long/,
    say: { bn: () => "পাসওয়ার্ডটা খুব লম্বা।", hi: () => "पासवर्ड बहुत लंबा है।", ur: () => "پاس ورڈ بہت لمبا ہے۔" },
  },
  {
    match: /^Your password cannot be your User ID/,
    say: {
      bn: () => "User ID পাসওয়ার্ড হতে পারে না — কার্ড দেখলেই সবাই জেনে যাবে।",
      hi: () => "User ID पासवर्ड नहीं हो सकता — कार्ड देखकर कोई भी जान लेगा।",
      ur: () => "User ID پاس ورڈ نہیں ہو سکتا — کارڈ دیکھ کر کوئی بھی جان لے گا۔",
    },
  },
  {
    match: /^(.+), this account has no password yet/,
    say: {
      bn: ([n]) => `${n}, এই অ্যাকাউন্টের এখনও পাসওয়ার্ড নেই। আগে খুলে নাও।`,
      hi: ([n]) => `${n}, इस खाते का अभी पासवर्ड नहीं है। पहले इसे खोलो।`,
      ur: ([n]) => `${n}، اس اکاؤنٹ کا ابھی پاس ورڈ نہیں ہے۔ پہلے اسے کھولیں۔`,
    },
  },
  {
    match: /^Three wrong tries\. The app rests for (\d+)/,
    say: {
      bn: ([m]) => `তিনবার ভুল হয়েছে। অ্যাপ ${m} মিনিট বিশ্রাম নেবে — অথবা অফিসকে বলো।`,
      hi: ([m]) => `तीन बार ग़लत हुआ। ऐप ${m} मिनट आराम करेगा — या दफ़्तर से कहो।`,
      ur: ([m]) => `تین بار غلط ہوا۔ ایپ ${m} منٹ آرام کرے گی — یا دفتر سے کہیں۔`,
    },
  },
  {
    match: /^We could not find you/,
    say: {
      bn: () => "তোমাকে পাওয়া গেল না। KIDS অ্যাডমিট কার্ডে যেমন লেখা, ঠিক তেমন নাম লেখো, আর জন্মতারিখ মিলিয়ে দেখো।",
      hi: () => "तुम नहीं मिले। नाम वैसे ही लिखो जैसे KIDS एडमिट कार्ड पर है, और जन्मतिथि जाँच लो।",
      ur: () => "آپ نہیں ملے۔ نام ویسے ہی لکھیں جیسے KIDS ایڈمٹ کارڈ پر ہے، اور تاریخِ پیدائش دیکھ لیں۔",
    },
  },
  {
    match: /^Too many searches from this phone today/,
    say: {
      bn: () => "আজ এই ফোন থেকে অনেকবার খোঁজা হয়েছে। কাল আবার চেষ্টা করো, বা KIDS অফিসে ফোন করো।",
      hi: () => "आज इस फ़ोन से बहुत बार ढूँढा गया। कल फिर कोशिश करो, या KIDS दफ़्तर को फ़ोन करो।",
      ur: () => "آج اس فون سے بہت بار تلاش کیا گیا۔ کل دوبارہ کوشش کریں، یا KIDS دفتر کو فون کریں۔",
    },
  },
  {
    match: /^(Choose your school from the list|We do not know that school)/,
    say: { bn: () => "তালিকা থেকে তোমার স্কুল বেছে নাও।", hi: () => "सूची से अपना स्कूल चुनो।", ur: () => "فہرست سے اپنا اسکول چنیں۔" },
  },
  {
    match: /^Type your name, date of birth and school/,
    say: { bn: () => "নাম, জন্মতারিখ আর স্কুল দাও।", hi: () => "नाम, जन्मतिथि और स्कूल डालो।", ur: () => "نام، تاریخِ پیدائش اور اسکول ڈالیں۔" },
  },
  {
    match: /^Type the student's own name/,
    say: {
      bn: () => "এখানে ছাত্রছাত্রীর নিজের নাম লেখো, স্কুলের নাম নয়।",
      hi: () => "यहाँ छात्र का अपना नाम लिखो, स्कूल का नाम नहीं।",
      ur: () => "یہاں طالب علم کا اپنا نام لکھیں، اسکول کا نام نہیں۔",
    },
  },
  {
    match: /^Type your father's or guardian's full name/,
    say: { bn: () => "বাবা বা অভিভাবকের পুরো নাম লেখো।", hi: () => "पिता या अभिभावक का पूरा नाम लिखो।", ur: () => "والد یا سرپرست کا پورا نام لکھیں۔" },
  },
  {
    match: /^(This phone could not be recognised)/,
    say: {
      bn: () => "এই ফোনটা চেনা গেল না। অ্যাপ বন্ধ করে আবার খোলো, বা KIDS অফিসে ফোন করো।",
      hi: () => "यह फ़ोन पहचाना नहीं गया। ऐप बंद करके फिर खोलो, या KIDS दफ़्तर को फ़ोन करो।",
      ur: () => "یہ فون پہچانا نہیں گیا۔ ایپ بند کر کے دوبارہ کھولیں، یا KIDS دفتر کو فون کریں۔",
    },
  },
  {
    match: /^Choose (which class's app|the class you are in)/,
    say: { bn: () => "ক্লাস বেছে নাও।", hi: () => "कक्षा चुनो।", ur: () => "جماعت چنیں۔" },
  },
  {
    match: /^Something is missing/,
    say: { bn: () => "কিছু একটা বাকি আছে। আবার দেখে নাও।", hi: () => "कुछ छूट गया है। फिर से देख लो।", ur: () => "کچھ رہ گیا ہے۔ دوبارہ دیکھ لیں۔" },
  },
  {
    match: /^An application for this name and date of birth was already sent on (.+?)\. /,
    say: {
      bn: ([d]) => `এই নাম আর জন্মতারিখে ${d} তারিখে আবেদন পাঠানো হয়েছে। KIDS অফিস দেখবে — আর পাঠিও না।`,
      hi: ([d]) => `इस नाम और जन्मतिथि से ${d} को आवेदन भेजा जा चुका है। KIDS दफ़्तर देखेगा — दोबारा मत भेजो।`,
      ur: ([d]) => `اس نام اور تاریخِ پیدائش سے ${d} کو درخواست بھیجی جا چکی ہے۔ KIDS دفتر دیکھے گا — دوبارہ نہ بھیجیں۔`,
    },
  },
];

/** The server's sentence in the child's language; unknown sentences stay as sent. */
export function localRefusal(message: string | undefined, lang: Lang): string | undefined {
  if (!message || lang === "en") return message;
  for (const r of RULES) {
    const m = r.match.exec(message);
    if (m) return r.say[lang](m.slice(1));
  }
  return message;
}

/** "Find my User ID" found nobody: a miss, not a refusal (the server says it as one). */
export const isNotFound = (message: string | undefined) => Boolean(message && /^We could not find you/.test(message));
