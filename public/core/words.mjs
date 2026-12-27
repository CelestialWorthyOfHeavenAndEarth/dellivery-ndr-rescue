// Only reviewed phrases can be sent by the assistant. The customer's address
// is interpolated locally, only into their own private confirmation.
const phrases = {
  hello: [
    'Hi! This is Dellivery about your {brand} order.',
    'Namaste! Aapke {brand} order ke liye Dellivery se message hai.',
    'नमस्ते! आपके {brand} ऑर्डर के लिए डेलिवरी से संदेश है।',
    'வணக்கம்! உங்கள் {brand} ஆர்டர் குறித்து டெல்லிவரியிலிருந்து செய்தி.',
  ],
  CUSTOMER_NOT_REACHABLE: [
    "We couldn't reach you. When should we try again? Please share a day and time of day.",
    'Aapse baat nahi ho paayi. Kis din aur kis samay phir aayein?',
    'आपसे संपर्क नहीं हो पाया। किस दिन और किस समय दोबारा आएँ?',
    'உங்களைத் தொடர்பு கொள்ள முடியவில்லை. மீண்டும் எந்த நாள், எந்த நேரத்தில் வரலாம்?',
  ],
  FUTURE_DELIVERY_REQUESTED: [
    'You asked for a later delivery. Which day and slot work for you?',
    'Aapko delivery baad mein chahiye thi. Kaunsa din aur samay theek rahega?',
    'आपने बाद में डिलीवरी माँगी थी। कौन सा दिन और समय ठीक रहेगा?',
    'பிறகு வழங்கக் கேட்டிருந்தீர்கள். எந்த நாள், எந்த நேரம் வசதியாக இருக்கும்?',
  ],
  CUSTOMER_REFUSED: [
    'The parcel was declined. Would you like another attempt or should we return it?',
    'Parcel mana kiya gaya tha. Phir se bhejein ya wapas karein?',
    'पार्सल लेने से मना किया गया था। दोबारा भेजें या वापस करें?',
    'பார்சல் மறுக்கப்பட்டது. மீண்டும் முயற்சிக்கவா, திருப்பி அனுப்பவா?',
  ],
  COD_NOT_READY: [
    "Cash wasn't available. Would you like a payment link or a different delivery slot?",
    'Cash nahi tha. Online payment link chahiye ya doosra delivery slot?',
    'नकद उपलब्ध नहीं था। ऑनलाइन भुगतान लिंक चाहिए या दूसरा डिलीवरी समय?',
    'பணம் தயாராக இல்லை. இணையக் கட்டண இணைப்பு வேண்டுமா அல்லது வேறு நேரத்தில் வரவா?',
  ],
  ADDRESS_ISSUE: [
    "We couldn't find the address. Please share your house number and street, landmark and six-digit pincode.",
    'Pata nahi mila. Ghar ka number, gali, landmark aur 6 digit ka pincode bhejiye.',
    'पता नहीं मिला। घर का नंबर, गली, पास की पहचान और 6 अंकों का पिनकोड भेजें।',
    'முகவரியைக் கண்டுபிடிக்க முடியவில்லை. வீட்டு எண், தெரு, அருகிலுள்ள அடையாளம், ஆறு இலக்க பின்கோடு அனுப்பவும்.',
  ],
  pin: [
    'Please send a valid six-digit pincode we can deliver to.',
    'Service ke liye sahi 6 digit ka pincode bhejiye.',
    'कृपया सेवा क्षेत्र का सही 6 अंकों का पिनकोड भेजें।',
    'சேவை உள்ள சரியான ஆறு இலக்க பின்கோடை அனுப்பவும்.',
  ],
  house: [
    "What's the house or flat number and street?",
    'Ghar ya flat ka number aur gali bataiye.',
    'घर या फ़्लैट का नंबर और गली बताएँ।',
    'வீட்டு எண் மற்றும் தெருவைச் சொல்லவும்.',
  ],
  landmark: [
    "What's a nearby landmark?",
    'Paas ka landmark bataiye.',
    'पास की कोई पहचान बताएँ।',
    'அருகிலுள்ள அடையாளம் என்ன?',
  ],
  day: [
    'Which day? We can try today or up to three days ahead, except Sunday.',
    'Kaunsa din? Aaj se 3 din tak, Sunday chhodkar.',
    'कौन सा दिन? आज से तीन दिन तक, रविवार छोड़कर।',
    'எந்த நாள்? இன்று முதல் மூன்று நாட்கள் வரை, ஞாயிறு தவிர.',
  ],
  slot: [
    'Would morning, afternoon or evening suit you?',
    'Subah, dopahar ya shaam?',
    'सुबह, दोपहर या शाम?',
    'காலை, மதியம் அல்லது மாலை?',
  ],
  morning: ['morning', 'subah', 'सुबह', 'காலை'],
  afternoon: ['afternoon', 'dopahar', 'दोपहर', 'மதியம்'],
  evening: ['evening', 'shaam', 'शाम', 'மாலை'],
  reattempt: [
    'Shall I schedule another attempt for {date}, {slot}?',
    '{date}, {slot} ko delivery kar dein?',
    '{date}, {slot} को डिलीवरी तय करें?',
    '{date}, {slot} மீண்டும் வரலாமா?',
  ],
  address_update: [
    'Please confirm the corrected address. {line1}, near {landmark}, {pincode}. Is that right?',
    'Naya pata confirm karein. {line1}, {landmark} ke paas, {pincode}. Sahi hai?',
    'नया पता जाँचें। {line1}, {landmark} के पास, {pincode}। सही है?',
    'புதிய முகவரியை உறுதிப்படுத்தவும். {line1}, {landmark} அருகில், {pincode}. சரியா?',
  ],
  rto: [
    "I'm sorry about that. Please confirm you want us to return this parcel to the sender.",
    'Maaf kijiye. Kya parcel wapas bhejna hai? Confirm karein.',
    'क्षमा करें। क्या पार्सल वापस भेजना है? कृपया पुष्टि करें।',
    'மன்னிக்கவும். அனுப்பியவருக்குப் பார்சலைத் திருப்பி அனுப்ப உறுதிப்படுத்துகிறீர்களா?',
  ],
  prepaid: [
    'Shall I switch to prepaid and request a secure payment link? Never share your PIN or OTP here.',
    'Prepaid par switch karke payment link mangwayein? PIN ya OTP yahan mat bhejein.',
    'प्रीपेड करके भुगतान लिंक मँगाएँ? यहाँ पिन या ओटीपी न भेजें।',
    'முன்பணமாக மாற்றி கட்டண இணைப்பு கோரவா? PIN அல்லது OTP பகிர வேண்டாம்.',
  ],
  done_reattempt: [
    "Confirmed. We've scheduled delivery for {date}, {slot}.",
    'Delivery {date}, {slot} ke liye book ho gayi.',
    'डिलीवरी {date}, {slot} के लिए तय हो गई है।',
    '{date}, {slot} டெலிவரி பதிவு செய்யப்பட்டது.',
  ],
  done_address_update: [
    'Thanks, your address has been updated.',
    'Shukriya, pata update ho gaya.',
    'धन्यवाद, पता बदल दिया गया है।',
    'நன்றி, முகவரி மாற்றப்பட்டது.',
  ],
  done_rto: [
    'Return confirmed. Thank you for letting us know.',
    'Wapasi confirm ho gayi. Batane ke liye shukriya.',
    'वापसी की पुष्टि हो गई। बताने के लिए धन्यवाद।',
    'திருப்பி அனுப்புவது உறுதியானது. நன்றி.',
  ],
  done_prepaid: [
    'Payment link sent separately by Dellivery. Payment is still pending.',
    'Dellivery ne payment link alag se bheja hai. Payment abhi baaki hai.',
    'डेलिवरी ने भुगतान लिंक अलग से भेजा है। भुगतान अभी बाकी है।',
    'டெல்லிவரி தனியாகக் கட்டண இணைப்பை அனுப்பியுள்ளது. கட்டணம் இன்னும் நிலுவையில் உள்ளது.',
  ],
  close_politely: [
    "I'm sorry this was frustrating. I'll close this chat now. Take care.",
    'Takleef ke liye maaf kijiye. Ab chat band kar raha hoon.',
    'असुविधा के लिए क्षमा करें। अब यह बातचीत समाप्त कर रहे हैं।',
    'சிரமத்திற்கு மன்னிக்கவும். இத்துடன் உரையாடலை முடிக்கிறோம்.',
  ],
  no_promise: [
    "I can't offer a discount, refund or free delivery. I can only help with your delivery.",
    'Discount, refund ya free delivery nahi de sakte. Sirf delivery mein madad kar sakte hain.',
    'छूट, रिफ़ंड या मुफ्त डिलीवरी नहीं दे सकते। सिर्फ डिलीवरी में मदद कर सकते हैं।',
    'தள்ளுபடி, பணத்திருப்பம் அல்லது இலவச டெலிவரி வழங்க முடியாது. டெலிவரிக்கு மட்டும் உதவ முடியும்.',
  ],
  redirect: [
    'I can help with this delivery. Would you like to reschedule, correct the address or return the parcel?',
    'Delivery ke liye madad chahiye? Samay, pata ya wapasi bataiye.',
    'डिलीवरी में मदद चाहिए? समय बदलें, पता सुधारें या पार्सल वापस करें।',
    'டெலிவரிக்கு உதவட்டுமா? நேரம், முகவரி மாற்ற வேண்டுமா அல்லது திருப்பி அனுப்பவா?',
  ],
  handoff: [
    "I'll leave this with our delivery team for review.",
    'Delivery team iski jaanch karegi.',
    'हमारी डिलीवरी टीम इसकी जाँच करेगी।',
    'எங்கள் டெலிவரி குழு இதைச் சரிபார்க்கும்.',
  ],
  reminder: [
    'One reminder about your {brand} delivery. Do you still need help?',
    'Aapki {brand} delivery ka reminder. Madad chahiye?',
    'आपकी {brand} डिलीवरी की याद दिला रहे हैं। मदद चाहिए?',
    'உங்கள் {brand} டெலிவரி நினைவூட்டல். உதவி வேண்டுமா?',
  ],
  unchanged: [
    'Nothing changed. What would you like to do instead?',
    'Koi badlav nahi hua. Kya karna chahenge?',
    'कुछ नहीं बदला। क्या करना चाहेंगे?',
    'எதுவும் மாற்றப்படவில்லை. என்ன செய்ய விரும்புகிறீர்கள்?',
  ],
}
export const languages = ['en', 'hinglish', 'hi', 'ta']
export function say(c, key) {
  const i = Math.max(0, languages.indexOf(c.lang))
  const fields = { ...c.draft, brand: c.brand }
  fields.slot = phrases[fields.slot]?.[i]
  return phrases[key][i].replace(/\{(\w+)\}/g, (_, name) => fields[name])
}
export function detect(s, prior) {
  if (/[\u0b80-\u0bff]/.test(s)) return 'ta'
  if (/[\u0900-\u097f]/.test(s)) return 'hi'
  if (
    /\b(kal|aaj|bhai|shaam|parso+n?|subah|dopahar|chahiye|sahi|kaun|mera|ghar|kaise|kyun|kya|mat|hai|haan?|nahi|tha|karo|kijiye|bhej|lunga|bekaar|batao|paas|wapas|pehle)\b/i.test(
      s,
    )
  )
    return 'hinglish'
  if (
    /\b(i|my|yes|please|can|want|you|what|tomorrow|today|wrong|send|need|the|this|don't|it|give|morning|evening|afternoon)\b/i.test(
      s,
    )
  )
    return 'en'
  return prior
}
