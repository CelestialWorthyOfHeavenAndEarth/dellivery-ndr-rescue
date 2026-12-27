// Nearest-neighbour intent model. Character trigrams handle spelling variants
// across scripts. Inputs are ephemeral and never sent over the network.
const training = {
  prepaid: [
    'switch me to online payment',
    'cashless payment please',
    'can i pay in advance',
    'card se pay karna hai',
    'bhugtan online',
    'ऑनलाइन पेमेंट',
    'ஆன்லைனில் பணம்',
  ],
  rto: [
    'send the package back',
    "i didn't buy this",
    'this order is not mine',
    "don't need it any more",
    'i have not placed an order',
    'not interested',
    'maine nahi mangwaya',
    'mujhe parcel nahi lena',
    'ऑर्डर मैंने नहीं किया',
    'எனக்கு தேவையில்லை',
  ],
  address_update: [
    'incorrect delivery location',
    'fix my shipping details',
    'apartment number is missing',
    'pata badalna hai',
    'घर का पता',
    'வீட்டு எண்',
  ],
  reattempt: [
    'schedule a different time',
    'deliver some other day',
    'try delivery again',
    'dobara delivery karna',
    'फिर से भेजें',
    'மீண்டும் வரவும்',
  ],
  close_politely: [
    'you are pathetic',
    'shut the hell up',
    'stupid fools',
    'bakwaas service',
    'तुम पागल हो',
    'முட்டாள்கள்',
  ],
  handoff: [
    'talk to someone',
    'call your supervisor',
    'connect to customer care',
    'agent se baat',
    'प्रतिनिधि से बात',
    'மனிதரிடம் பேச',
  ],
}
function grams(text) {
  const s =
    ' ' +
    text
      .toLowerCase()
      .replace(/[^\p{L}\p{M}]+/gu, ' ')
      .trim() +
    ' '
  return new Set(Array.from({ length: Math.max(0, s.length - 2) }, (_, i) => s.slice(i, i + 3)))
}
const vectors = Object.entries(training).flatMap(([intent, examples]) =>
  examples.map((x) => [intent, grams(x)]),
)
export function classify(text) {
  const x = grams(text)
  let score = 0.51,
    best = 'redirect'
  for (const [label, y] of vectors) {
    let count = 0
    for (const g of y) if (x.has(g)) count++
    const cosine = count / Math.sqrt(x.size * y.size)
    if (cosine > score) {
      score = cosine
      best = label
    }
  }
  return best
}

export const promise =
  /refund|cashback|discount|free (?:delivery|shipping)|money back|%\s*off|paise wapas|muft|ch[h]?oot|छूट|मुफ़?्त|रिफ[़]?ं?ड|पैसे वापस|தள்ளுபடி|இலவச|பணத்தைத்? திருப்பி/i
export const stop =
  /^(?:please\s+)?stop\b(?!\s+(?:wasting|at|near))|\b(?:unsubscribe|opt[ -]?out|stop (?:sending|messag|text|contact)|(?:do not|don't|dont) (?:text|contact|message)|message mat (?:bhej|kar)|bhejna band)\b|मैसेज (?:बंद|मत)|संदेश (?:बंद|मत)|செய்தி அனுப்ப வேண்டாம்|செய்திகளை நிறுத்த/i
export const abuse =
  /idiot|useless|go to hell|stupid|fuck|asshole|bastard|shut up|moron|pagal|bekaar|bekar|bakwaas|chutiya|बेवकूफ|बकवास|बेकार|पागल|பயனற்ற|முட்டாள்/i
export const refusal =
  /cancel|never ordered|(?:not|n't|nt) (?:order|want|need|place|accept)|not ordered|return (?:this|it|the|to)|send (?:it )?back|refuse|reject|nahi?n? (?:chahi|kiya|mang|lena)|wap[ai]s|वापस|नहीं (?:चाहिए|किया|मंगाया)|रद्द|வேண்டாம்|திருப்பி அனுப்ப|ரத்து|ஆர்டர் செய்யவில்லை/i
export const payment =
  /pre[ -]?paid|pay(?:ment)? (?:by |via )?(?:online|upi|link|now)|online (?:pay|kar)|\bupi\b|payment link|ऑनलाइन|प्रीपेड|भुगतान लिंक|ஆன்லை|இணையக் கட்டண/i
export const confirm =
  /^(?:yes(?: please)?|yep|yeah|y|confirm(?:ed)?|correct|sure|ok(?:ay)?|go ahead|please do|sounds good|that's right|haan?|han|sahi hai|theek hai|thik hai|kar do|हां|हाँ|हा|ठीक है|सही है|जी|ஆம்|ஆமாம்|சரி|உறுதி|👍)(?:[\s,.!।]*(?:yes|go ahead|please|confirm(?:ed)?|do it|correct|right|that['’]?s correct|thanks|ok|sahi hai|kar do|ji|जी|सही है|ठीक है|कर दो|சரி|நன்றி))*[\s,.!।👍]*$/iu

export const dayAt = (ms, n = 0) => new Date(ms + 19800000 + n * 86400000).toISOString().slice(0, 10)
export function validDate(date, now) {
  return [0, 1, 2, 3].some((i) => dayAt(now, i) === date) && new Date(date).getUTCDay() !== 0
}
export function timing(text, now) {
  const s = text.toLowerCase()
  const slot = /morning|suba+h?|savere|सुबह|सवेरे|காலை|\b(?:[6-9]|10|11)\s*am/.test(s)
    ? 'morning'
    : /afternoon|noon|dop[ae]h?[ae]?r|dupehar|दोपहर|மதிய|பிற்பகல்|\b[1-4]\s*pm/.test(s)
      ? 'afternoon'
      : /evening|sha+a?m|sham|शाम|மாலை|\b[5-8]\s*pm/.test(s)
        ? 'evening'
        : null
  let days = /day after (?:tomorrow|tmrw)|parso|परस|மறுநாள்/.test(s)
    ? 2
    : /tom+or+ow|tmr[w]?|2moro|\bkal\b|कल|நாளை/.test(s)
      ? 1
      : /today|\baaj\b|आज|இன்று/.test(s)
        ? 0
        : null
  const distance = s.match(/(?:after |in )?(\d+|three|two|four|five) days?|\b(\d+) din (?:baad|bad)/)
  if (distance)
    days = { two: 2, three: 3, four: 4, five: 5 }[distance[1]] ?? Number(distance[1] || distance[2])
  const weekday = [
    /sunday|रविवार|ஞாயிறு/,
    /monday|सोमवार|திங்கள்/,
    /tuesday|मंगलवार|செவ்வாய்/,
    /wednesday|बुधवार|புதன்/,
    /thursday|गुरुवार|வியாழன்/,
    /friday|शुक्रवार|வெள்ளி/,
    /saturday|शनिवार|சனி/,
  ].findIndex((w) => w.test(s))
  if (weekday >= 0) days = (7 + weekday - new Date(dayAt(now)).getUTCDay()) % 7
  if (/next week|sunday|रविवार|ஞாயிறு|अगले हफ़?्ते|அடுத்த வாரம்/.test(s)) days = 8
  return {
    slot,
    date: s.match(/\b\d{4}-\d\d-\d\d\b/)?.[0] || (days === null ? null : dayAt(now, Math.min(days, 9))),
  }
}

export function address(text, draft) {
  const out = { ...draft }
  let s = text
    .replace(/(\d{3})\s+(\d{3})\b/, '$1$2')
    .replace(/(?:pin\s*code|pin|पिनकोड|पिन|பின்கோடு)?\s*[:=-]?\s*\b(\d{5,7})\b/i, (_, p) => {
      out.pincode = p
      return ''
    })
    .replace(/^.*(?:[।.]\s+|full address\s*:\s*|(?:address|pata) (?:is|hai)[: ]+)/i, '')
    .replace(
      /^(it is|it's|my new address[: ]+|new address[: ]+|correct address[: ]+|address:|sorry,?)\s*/i,
      '',
    )
    .replace(/[,\s.।]+$/, '')
    .trim()
  const landmark =
    s.match(
      /(?:^|[,\s]+)(?:near(?: to)?|opposite|landmark(?: is)?|next to|beside|पास में)[:\s-]+(.+)$/i,
    ) || s.match(/(?:^|,\s*)([^,]+?)\s*(?:ke paas|के पास|அருகில்)$/i)
  if (landmark) {
    out.landmark = landmark[1].trim()
    s = s.slice(0, landmark.index).replace(/[,\s]+$/, '')
  }
  if (/\d/.test(s) && !/\d{9}/.test(s)) out.line1 = s
  else if (
    out.line1 &&
    !out.landmark &&
    !landmark &&
    s.length > 2 &&
    !/sorry|माफ़|மன்னி|address|wrong|pincode/i.test(s)
  )
    out.landmark = s
  return out
}
