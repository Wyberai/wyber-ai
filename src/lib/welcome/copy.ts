// The welcome questions and tour, in the languages a new person can pick.
export const LANGS = [
  { id: 'en', label: 'English', rtl: false }, { id: 'hi', label: 'हिन्दी', rtl: false },
  { id: 'kn', label: 'ಕನ್ನಡ', rtl: false }, { id: 'ar', label: 'العربية', rtl: true },
] as const
export type Lang = (typeof LANGS)[number]['id']
export const isLang = (v: unknown): v is Lang => LANGS.some(l => l.id === v)

type T = Record<Lang, string>
export const QUESTION_IDS = ['who', 'work', 'goal', 'built', 'style'] as const
export type QuestionId = (typeof QUESTION_IDS)[number]
export interface Question { id: QuestionId; text: T; options: { id: string; label: T }[]; free: boolean }

const t = (en: string, hi: string, kn: string, ar: string): T => ({ en, hi, kn, ar })

export const QUESTIONS: Question[] = [
  { id: 'who', free: true, text: t('Which sounds most like you?', 'आप इनमें से कौन हैं?', 'ಇವುಗಳಲ್ಲಿ ನೀವು ಯಾರು?', 'أيّ هذه يصفك؟'), options: [
    { id: 'student', label: t('Student', 'विद्यार्थी', 'ವಿದ್ಯಾರ್ಥಿ', 'طالب') },
    { id: 'business', label: t('I run a business', 'मेरा बिज़नेस है', 'ನನ್ನದು ವ್ಯಾಪಾರ ಇದೆ', 'لديّ نشاط تجاري') },
    { id: 'freelancer', label: t('I build for clients', 'मैं क्लाइंट के लिए बनाता हूँ', 'ನಾನು ಗ್ರಾಹಕರಿಗಾಗಿ ಮಾಡುತ್ತೇನೆ', 'أبني لعملاء') },
    { id: 'developer', label: t('I am a developer', 'मैं डेवलपर हूँ', 'ನಾನು ಡೆವಲಪರ್', 'أنا مطوّر') },
    { id: 'idea', label: t('I have an idea', 'मेरे पास एक आइडिया है', 'ನನ್ನ ಬಳಿ ಒಂದು ಐಡಿಯಾ ಇದೆ', 'لديّ فكرة') },
  ] },
  { id: 'work', free: true, options: [], text: t('What do you study, sell or work on?', 'आप क्या पढ़ते, बेचते या करते हैं?', 'ನೀವು ಏನು ಓದುತ್ತೀರಿ, ಮಾರುತ್ತೀರಿ ಅಥವಾ ಮಾಡುತ್ತೀರಿ?', 'ماذا تدرس أو تبيع أو تعمل؟') },
  { id: 'goal', free: true, text: t('What would you like first?', 'सबसे पहले आपको क्या चाहिए?', 'ಮೊದಲು ನಿಮಗೆ ಏನು ಬೇಕು?', 'ما الذي تريده أولاً؟'), options: [
    { id: 'web', label: t('An app', 'एक ऐप', 'ಒಂದು ಆ್ಯಪ್', 'تطبيق') },
    { id: 'website', label: t('A website', 'एक वेबसाइट', 'ಒಂದು ವೆಬ್‌ಸೈಟ್', 'موقع') },
    { id: 'mobile', label: t('A phone app', 'मोबाइल ऐप', 'ಮೊಬೈಲ್ ಆ್ಯಪ್', 'تطبيق جوّال') },
    { id: 'customers', label: t('More customers', 'ज़्यादा ग्राहक', 'ಹೆಚ್ಚು ಗ್ರಾಹಕರು', 'زبائن أكثر') },
  ] },
  { id: 'built', free: false, text: t('Have you built software before?', 'क्या आपने पहले कभी सॉफ़्टवेयर बनाया है?', 'ನೀವು ಮೊದಲು ಸಾಫ್ಟ್‌ವೇರ್ ಮಾಡಿದ್ದೀರಾ?', 'هل بنيت برنامجاً من قبل؟'), options: [
    { id: 'never', label: t('Never', 'कभी नहीं', 'ಇಲ್ಲ', 'أبداً') },
    { id: 'little', label: t('A little', 'थोड़ा', 'ಸ್ವಲ್ಪ', 'قليلاً') },
    { id: 'yes', label: t('Yes, I write code', 'हाँ, मैं कोड लिखता हूँ', 'ಹೌದು, ನಾನು ಕೋಡ್ ಬರೆಯುತ್ತೇನೆ', 'نعم، أكتب الشيفرة') },
  ] },
  { id: 'style', free: false, text: t('How should we work with you?', 'हम आपके साथ कैसे काम करें?', 'ನಾವು ನಿಮ್ಮೊಂದಿಗೆ ಹೇಗೆ ಕೆಲಸ ಮಾಡಬೇಕು?', 'كيف تريدنا أن نعمل معك؟'), options: [
    { id: 'explain', label: t('Explain each step', 'हर कदम समझाएँ', 'ಪ್ರತಿ ಹಂತವನ್ನು ವಿವರಿಸಿ', 'اشرح كل خطوة') },
    { id: 'brief', label: t('Keep it short', 'छोटा रखें', 'ಚಿಕ್ಕದಾಗಿ ಹೇಳಿ', 'باختصار') },
    { id: 'do', label: t('Just do it', 'बस कर दें', 'ಸುಮ್ಮನೆ ಮಾಡಿಬಿಡಿ', 'نفّذ مباشرة') },
  ] },
]

export const UI = {
  intro: t('Five quick questions, so we can suit WyberAi to you. Skip any of them.', 'पाँच छोटे सवाल, ताकि WyberAi आपके हिसाब से चले। कोई भी छोड़ सकते हैं।', 'ಐದು ಚಿಕ್ಕ ಪ್ರಶ್ನೆಗಳು, WyberAi ನಿಮಗೆ ಹೊಂದುವಂತೆ. ಯಾವುದನ್ನಾದರೂ ಬಿಡಬಹುದು.', 'خمسة أسئلة سريعة لنلائم WyberAi معك. يمكنك تخطّي أيّ منها.'),
  typeHere: t('Or say it your way', 'या अपने शब्दों में लिखें', 'ಅಥವಾ ನಿಮ್ಮ ಮಾತಿನಲ್ಲಿ ಬರೆಯಿರಿ', 'أو اكتبها بطريقتك'),
  speak: t('Answer by voice', 'बोलकर जवाब दें', 'ಧ್ವನಿಯಲ್ಲಿ ಉತ್ತರಿಸಿ', 'أجب بصوتك'),
  stop: t('Stop recording', 'रिकॉर्डिंग रोकें', 'ರೆಕಾರ್ಡಿಂಗ್ ನಿಲ್ಲಿಸಿ', 'إيقاف التسجيل'),
  listen: t('Hear the question', 'सवाल सुनें', 'ಪ್ರಶ್ನೆ ಕೇಳಿ', 'استمع إلى السؤال'),
  next: t('Next', 'आगे', 'ಮುಂದೆ', 'التالي'),
  back: t('Back', 'पीछे', 'ಹಿಂದೆ', 'السابق'),
  skip: t('Skip this', 'इसे छोड़ें', 'ಇದನ್ನು ಬಿಡಿ', 'تخطّي هذا'),
  skipAll: t('Skip all', 'सब छोड़ें', 'ಎಲ್ಲಾ ಬಿಡಿ', 'تخطّي الكل'),
  done: t('Done', 'पूरा हुआ', 'ಮುಗಿಯಿತು', 'تمّ'),
  noVoice: t('Voice did not work. You can type instead.', 'आवाज़ काम नहीं की। आप लिख सकते हैं।', 'ಧ್ವನಿ ಕೆಲಸ ಮಾಡಲಿಲ್ಲ. ನೀವು ಬರೆಯಬಹುದು.', 'لم يعمل الصوت. يمكنك الكتابة.'),
}

export type TourId = 'start' | 'preview' | 'change' | 'memory' | 'safe' | 'launch' | 'grow' | 'help'
export const TOUR: Record<TourId, { title: T; text: T }> = {
  start: { title: t('Start here', 'यहाँ से शुरू करें', 'ಇಲ್ಲಿಂದ ಶುರುಮಾಡಿ', 'ابدأ هنا'), text: t('Describe what you want in plain words. The dashboard keeps all your projects.', 'जो चाहिए उसे सीधे शब्दों में लिखें। डैशबोर्ड में आपके सारे प्रोजेक्ट रहते हैं।', 'ನಿಮಗೆ ಬೇಕಾದದ್ದನ್ನು ಸರಳ ಮಾತಿನಲ್ಲಿ ಬರೆಯಿರಿ. ಡ್ಯಾಶ್‌ಬೋರ್ಡ್‌ನಲ್ಲಿ ನಿಮ್ಮ ಎಲ್ಲಾ ಪ್ರಾಜೆಕ್ಟ್‌ಗಳು ಇರುತ್ತವೆ.', 'صف ما تريده بكلمات بسيطة. لوحة التحكم تحفظ كل مشاريعك.') },
  preview: { title: t('Your preview', 'आपका प्रीव्यू', 'ನಿಮ್ಮ ಪ್ರಿವ್ಯೂ', 'المعاينة'), text: t('The chat is on one side and your app runs live beside it. Use it like a real customer.', 'एक तरफ़ चैट है और साथ में आपका ऐप चलता है। इसे असली ग्राहक की तरह इस्तेमाल करें।', 'ಒಂದು ಕಡೆ ಚಾಟ್, ಪಕ್ಕದಲ್ಲಿ ನಿಮ್ಮ ಆ್ಯಪ್ ನೇರವಾಗಿ ಓಡುತ್ತದೆ. ನಿಜವಾದ ಗ್ರಾಹಕರಂತೆ ಬಳಸಿ.', 'المحادثة في جانب وتطبيقك يعمل مباشرة بجانبها. جرّبه كأنك زبون حقيقي.') },
  change: { title: t('Change anything', 'कुछ भी बदलें', 'ಏನನ್ನಾದರೂ ಬದಲಿಸಿ', 'غيّر أيّ شيء'), text: t('Ask for one change at a time. History lets you go back to an earlier version.', 'एक बार में एक बदलाव कहें। History से पुराने वर्शन पर लौट सकते हैं।', 'ಒಮ್ಮೆಗೆ ಒಂದು ಬದಲಾವಣೆ ಕೇಳಿ. History ಯಿಂದ ಹಳೆಯ ಆವೃತ್ತಿಗೆ ಮರಳಬಹುದು.', 'اطلب تغييراً واحداً في كل مرة. من History ترجع إلى نسخة سابقة.') },
  memory: { title: t('Memory and skills', 'मेमोरी और स्किल्स', 'ಮೆಮೊರಿ ಮತ್ತು ಸ್ಕಿಲ್ಸ್', 'الذاكرة والمهارات'), text: t('In Settings, open Memory to write what WyberAi should know about you and each project. Add your own rules and skills in Knowledge inside a project.', 'Settings में Memory खोलें और लिखें कि WyberAi आपके और हर प्रोजेक्ट के बारे में क्या जाने। अपने नियम और स्किल्स प्रोजेक्ट के Knowledge में जोड़ें।', 'Settings ನಲ್ಲಿ Memory ತೆರೆದು, ನಿಮ್ಮ ಮತ್ತು ಪ್ರತಿ ಪ್ರಾಜೆಕ್ಟ್ ಬಗ್ಗೆ WyberAi ಏನು ತಿಳಿದಿರಬೇಕು ಎಂದು ಬರೆಯಿರಿ. ನಿಮ್ಮ ನಿಯಮ ಮತ್ತು ಸ್ಕಿಲ್ಸ್ ಅನ್ನು ಪ್ರಾಜೆಕ್ಟ್‌ನ Knowledge ನಲ್ಲಿ ಸೇರಿಸಿ.', 'في Settings افتح Memory واكتب ما يجب أن يعرفه WyberAi عنك وعن كل مشروع. أضف قواعدك ومهاراتك في Knowledge داخل المشروع.') },
  safe: { title: t('Check it is safe', 'सुरक्षा जाँचें', 'ಸುರಕ್ಷತೆ ಪರಿಶೀಲಿಸಿ', 'تحقّق من الأمان'), text: t('Run the security check before strangers use your app.', 'अनजान लोग ऐप इस्तेमाल करें, उससे पहले सुरक्षा जाँच चलाएँ।', 'ಅಪರಿಚಿತರು ಬಳಸುವ ಮೊದಲು ಸುರಕ್ಷತಾ ಪರಿಶೀಲನೆ ಮಾಡಿ.', 'شغّل فحص الأمان قبل أن يستخدم الغرباء تطبيقك.') },
  launch: { title: t('Put it online', 'ऑनलाइन डालें', 'ಆನ್‌ಲೈನ್‌ಗೆ ಹಾಕಿ', 'انشره'), text: t('Publish gives you a link to share. You can also download your work.', 'Publish से शेयर करने का लिंक मिलता है। अपना काम डाउनलोड भी कर सकते हैं।', 'Publish ನಿಂದ ಹಂಚಿಕೊಳ್ಳುವ ಲಿಂಕ್ ಸಿಗುತ್ತದೆ. ನಿಮ್ಮ ಕೆಲಸವನ್ನು ಡೌನ್‌ಲೋಡ್ ಕೂಡ ಮಾಡಬಹುದು.', 'زر Publish يعطيك رابطاً للمشاركة، ويمكنك تنزيل عملك أيضاً.') },
  grow: { title: t('Find customers', 'ग्राहक पाएँ', 'ಗ್ರಾಹಕರನ್ನು ಪಡೆಯಿರಿ', 'اجذب الزبائن'), text: t('Social media writes your next posts. You approve them and post them yourself.', 'Social media आपकी अगली पोस्ट लिखता है। आप मंज़ूर करके खुद पोस्ट करते हैं।', 'Social media ನಿಮ್ಮ ಮುಂದಿನ ಪೋಸ್ಟ್‌ಗಳನ್ನು ಬರೆಯುತ್ತದೆ. ನೀವು ಒಪ್ಪಿ ನೀವೇ ಪೋಸ್ಟ್ ಮಾಡುತ್ತೀರಿ.', 'قسم Social media يكتب منشوراتك القادمة، وأنت توافق وتنشرها بنفسك.') },
  help: { title: t('Not sure what a button does?', 'बटन का मतलब नहीं पता?', 'ಬಟನ್ ಏನು ಮಾಡುತ್ತದೆ ಎಂದು ಗೊತ್ತಿಲ್ಲವೇ?', 'لا تعرف ما يفعله زر؟'), text: t('Press "?" at the bottom left, then tap any button to see what it does. This tour is in Settings too.', 'नीचे बाईं ओर "?" दबाएँ, फिर किसी भी बटन पर टैप करें। यह टूर Settings में भी है।', 'ಕೆಳಗೆ ಎಡಭಾಗದ "?" ಒತ್ತಿ, ನಂತರ ಯಾವುದೇ ಬಟನ್ ಒತ್ತಿ. ಈ ಟೂರ್ Settings ನಲ್ಲೂ ಇದೆ.', 'اضغط "?" أسفل اليسار ثم المس أي زر لتعرف وظيفته. الجولة موجودة في Settings أيضاً.') },
}
