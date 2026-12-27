export const locales = { en: 'en-IN', hi: 'hi-IN', hinglish: 'hi-IN', ta: 'ta-IN' }
export function voicePrompt(lang) {
  return (
    {
      en: 'This is the automated Dellivery assistant. We missed you. What day and time should we try again? Say stop or press nine to opt out.',
      hi: 'यह डेलिवरी का स्वचालित सहायक है। हम आपसे नहीं मिल पाए। किस दिन और किस समय दोबारा आएँ? संदेश बंद करने के लिए नौ दबाएँ।',
      hinglish:
        'Dellivery ka automated assistant bol raha hai. Kis din aur kis samay phir aayein? Opt out ke liye nine dabayein.',
      ta: 'இது டெல்லிவரியின் தானியங்கி உதவியாளர். எந்த நாள், எந்த நேரத்தில் மீண்டும் வரலாம்? தொடர்பை நிறுத்த ஒன்பதை அழுத்தவும்.',
    }[lang] || 'When should we try again?'
  )
}
