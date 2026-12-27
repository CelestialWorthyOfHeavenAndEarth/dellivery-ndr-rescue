import { openCase, turn, timer, log } from './core/agent.mjs'
import { operate } from './core/ops.mjs'
import { dayAt, validDate } from './core/intent.mjs'
export const reasons = {
  ADDRESS_ISSUE: 'Address issue',
  CUSTOMER_NOT_REACHABLE: 'Unreachable',
  COD_NOT_READY: 'Cash not ready',
  FUTURE_DELIVERY_REQUESTED: 'Future delivery',
  CUSTOMER_REFUSED: 'Refused',
}
export const languages = { en: 'English', hi: 'हिन्दी', hinglish: 'Hinglish', ta: 'தமிழ்' }
const names = [
  'Ananya Rao',
  'Rohan Mehta',
  'Priya Sharma',
  'Arjun Nair',
  'Kavya Iyer',
  'Kabir Singh',
  'Meera Joshi',
  'Nikhil Shah',
  'Aarav Roy',
  'Sneha Kumar',
  'Dev Patel',
  'Pooja Jain',
  'Aditi Sen',
  'Ravi Menon',
  'Anjali Desai',
  'Vijay Gupta',
  'Lakshmi Devi',
  'Manish Bansal',
  'Sara Khan',
  'Rekha Das',
  'Nitin Kumar',
  'Shreya Gupta',
  'Aditya Verma',
  'Maya Kapoor',
  'Aryan Garg',
  'Neha Kapoor',
  'Arun Das',
  'Rhea Bose',
  'Mohan Shah',
  'Nandini Sen',
  'Rakesh Jain',
  'Ayaan Akhtar',
]
const brands = ['Mamaearth', 'boAt', 'Snitch', 'Plum', 'Wakefit', 'Bewakoof', 'Sugar Cosmetics']
const cities = ['Bengaluru', 'Mumbai', 'New Delhi', 'Kochi', 'Chennai', 'Jaipur', 'Pune', 'Ahmedabad']
const storage = 'rescue.demo.v3'
export const fake = {
  async pin(code) {
    return { serviceable: /^[1-9]\d{5}$/.test(code) && !['999999', '123456', '111111'].includes(code) }
  },
  async write(c, p) {
    log(c, 'Simulated write · ' + p.action, c.messages.at(-1).at)
  },
  async suppress() {},
  async checkpoint() {},
}
export const save = (rows) => localStorage.setItem(storage, JSON.stringify(rows))
export function make(i, at, reason = Object.keys(reasons)[i % 5], lang = 'en', brand, rules) {
  const awb = 'DLV' + (4281796352 + i * 317)
  const e = {
    awb,
    ndr_id: 'NDR' + i,
    attempted_at: new Date(at - 120000).toISOString(),
    city: cities[i % 8],
    customer: { name: names[i % names.length], preferred_language: lang },
    brand: brand || brands[i % 7],
    attempt_no: 1 + (i % 2),
    cod_amount: [1299, 899, 1499, 599, 1899, 799, 1199][i % 7],
    reason_code: reason,
  }
  return openCase(e, awb, at, false, rules)
}
export function nextDay(at = Date.now()) {
  return validDate(dayAt(at, 1), at) ? 'Tomorrow' : 'Day after tomorrow'
}
export async function samples(reset = false) {
  const old = localStorage.getItem(storage)
  if (old && !reset) {
    const data = JSON.parse(old)
    for (const c of data) timer(c, Date.now())
    if (JSON.stringify(data) !== old) save(data)
    return data
  }
  const rows = []
  for (let i = 0; i < 32; i++) {
    const start = Date.now() - (i * 4 + 5) * 60000
    const c = make(i, start, undefined, ['en', 'hinglish', 'hi', 'en', 'ta'][i % 5])
    const day = nextDay(start)
    if (i === 0)
      await turn(c, 'It’s Flat 302, Shanti Apartments, near SBI ATM, 560038', fake, start + 240000)
    else if (i === 1 || i === 7 || i === 11)
      await turn(c, 'Can I speak to a human?', fake, start + 180000)
    else if (i === 2 || i === 5) {
    } else if (i === 3) await turn(c, day + ' evening please', fake, start + 120000)
    else if (i === 4) await turn(c, 'நாளை காலை வாருங்கள்', fake, start + 120000)
    else if (i === 6 || i === 9 || i === 13) await turn(c, 'What are my options?', fake, start + 60000)
    else if (i === 8) operate(c, 'take', '', start + 90000)
    else {
      const s = [
        'Flat 14, Lake Road, near City Park, 560038',
        day + ' morning',
        'Please send a UPI link',
        day + ' evening',
        'Please return it',
      ][i % 5]
      await turn(c, s, fake, start + 180000)
      await turn(c, 'Yes, correct', fake, start + (6 + (i % 15)) * 60000)
    }
    rows.push(c)
  }
  save(rows)
  return rows
}
