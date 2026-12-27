// Build an intentionally lossy delivery-only vocabulary. Reapply this on the
// server even when the demo browser already filtered the input.
const vocabulary = new Set(
  `i i'm i'll im ill id i'd i've ive we we're were my me us our you your he she they it it's its this that these those
  can cannot can't could couldn't would wouldn't should will won't wont do don't dont did didn't didnt does isn't isnt
  a an the is be am are was have has had haven't never no not neither any more from for by to at in on of with out
  yes please pls only either instead another different else again here there where how what when if as and or but
  try drop bring send leave get give put come back pick up swing stop round wait move push change make switch
  collect accept take receive around available free busy outside away travelling home work office return reach
  later earlier soon now then first last next following day days today tomorrow two three after before until past during
  breakfast lunch tea dinner supper sunrise sunset night tonight early late midday noon morning evening afternoon
  schedule reschedule delivery deliver delivered parcel package shipment courier driver order ordered ordering placed
  purchase bought mine someone anyone nobody want need keep longer interested meant for sender refuse declined
  payment pay paying paid settle bill amount dues electronically digitally digital electronic cash cashless advance
  upfront online card link wallet money ahead short ready enough without prefer rather use using doing possible
  someone person speak staff agent talk team manager help support assistance issue wrong missing time slot fine works
  mujhe mera meri kal aaj parso subah dopahar sham shaam raat ko ke baad pehle se ghar pe par aana ana
  dena laana lana milunga rahunga rahungi hoon hu hoga hai nahi chahiye sakte ho main hi toh phir kar
  karna karo kardo denge bhej denge dobara fir jab wapas khane paise nahi abhi karu hai bahar mil sakta
  मुझे मैं कल आज परसों सुबह दोपहर शाम रात को के बाद पहले से घर पर आना लाना आऊंगा आऊँगा मिलूंगा रहूंगा रहूँगा
  नहीं चाहिए हो सकता है हैं फिर दोबारा भेजना भेज दो आओ खाने दफ्तर काम लौटने उपलब्ध पैसे भुगतान अभी करना
  நான் எனக்கு வீட்டில் நாளை இன்று மறுநாள் காலை மதியம் மாலை இரவு பிறகு முன் சாப்பிட்ட வேலை முடிந்து வருவேன்
  வரவும் வாங்க வேண்டும் கொடுங்கள் மீண்டும் வர பணம் இல்லை செலுத்த முடியுமா`.split(/\s+/),
)
const topics = new Set(['day', 'slot', 'reattempt', 'prepaid', 'rto'])
const sensitive =
  /[\p{N}@#:/\\_]|www\.|\b(?:otp|cvv|pin|address|landmark|road|street|flat|lane|tower|floor|near|opposite|house|phone|mail|password|tracking|name|awb|pata)\b|पता|पिन|नाम|फ़ोन|முகவரி|பெயர்|எண்/iu
export function deliveryCues(text, waitingFor) {
  if (typeof text !== 'string' || text.length > 320 || sensitive.test(text)) return null
  const words =
    text
      .normalize('NFC')
      .toLowerCase()
      .replaceAll('’', "'")
      .match(/[\p{L}\p{M}]+(?:'[\p{L}]+)?|…/gu) || []
  if (words.length > 40) return null
  const safe = words.map((word) => (vocabulary.has(word) ? word : '…'))
  const known = safe.filter((word) => word !== '…').length
  if (known < 2 || known < words.length * 0.6) return null
  return { text: safe.join(' '), waitingFor: topics.has(waitingFor) ? waitingFor : 'initial' }
}
