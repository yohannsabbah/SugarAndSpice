// Draft public menu.
//
// DRAFT ONLY. Item names come from the Wolt catalog and are real.
// EVERY PRICE IS INVENTED. See docs/superpowers/specs/2026-12-06-draft-menu.md.
//
// This file stands in for the `menu_items` table described in
// docs/superpowers/specs/2026-12-05-public-website-design.md. The shape
// matches what that table will hold, so the swap is mechanical.

export const SHOP = {
  // The name is being changed. Nothing here guesses it.
  name: '[שם חדש]',
  street: 'נתנזון 14',
  city: 'חיפה',
  area: 'העיר התחתית',
  kashrut: 'כשר · בהשגחת הרבנות חיפה',
}

// Taken from src/lib/openingHours.js. One source of truth for the real hours.
export const HOURS_HE = [
  { days: 'ראשון–רביעי', label: '10:30 – 21:30' },
  { days: 'חמישי', label: '10:30 – 23:30' },
  { days: 'שישי', label: '10:00 – 18:00' },
  { days: 'שבת', label: 'סגור', closed: true },
]

export const TODAY = [
  {
    id: 'poke-salmon',
    name: 'פוקי בול סלמון',
    blurb: 'סלמון טרי, אורז, ירקות העונה ורוטב הבית.',
    price: 72,
    size: 'גדול',
  },
  {
    id: 'green-bowl',
    name: 'קערה ירוקה',
    blurb: 'עלים, אבוקדו, קינואה, זרעים ולימון.',
    price: 58,
    size: 'גדול',
  },
  {
    id: 'soup-today',
    name: 'מרק היום',
    blurb: 'מתחלף כל יום. שאלו אותנו בדלפק.',
    price: 32,
  },
]

export const SECTIONS = [
  {
    id: 'bowls',
    title: 'קערות וסלטים',
    note: 'אפשר להוסיף כדור שוקולד לכל קערה — ₪8.',
    items: [
      { name: 'פוקי בול סלמון', variants: [['קטן', 52], ['גדול', 72]] },
      { name: 'פוקי בול סלמון קינואה', variants: [['גדול', 74]] },
      { name: 'פוקי בול סלט טונה', variants: [['קטן', 46], ['גדול', 64]] },
      { name: 'פוקי בול סלט טונה קינואה', variants: [['גדול', 66]] },
      { name: 'בורגול ים תיכוני', variants: [['קטן', 42], ['גדול', 56]] },
      { name: 'קערה ירוקה', variants: [['קטן', 44], ['גדול', 58]] },
      { name: 'בול מקסיקני', variants: [['גדול', 62]] },
      { name: 'סלט פסטה פסטו ומוצרלה', price: 52 },
      { name: 'סלט טונה כפרי', price: 54 },
      { name: 'סלט ביצים ואבוקדו', price: 50 },
      { name: 'קערת יוגורט, גרנולה ופירות', price: 36 },
    ],
  },
  {
    id: 'sandwiches',
    title: 'כריכים',
    items: [
      { name: 'כריך סלט ביצים', price: 38 },
      { name: 'כריך סלט טונה', price: 42 },
      { name: 'סלמון', price: 54 },
    ],
  },
  {
    id: 'soups',
    title: 'מרקים',
    warning: 'המרקים עדיין לא קיימים בתפריט. צריך להחליט מה הם.',
    items: [
      { name: 'מרק עדשים', price: 32 },
      { name: 'מרק ירקות', price: 30 },
      { name: 'מרק דלעת ובטטה', price: 34 },
    ],
  },
  {
    id: 'cakes',
    title: 'עוגות שלמות להזמנה',
    note: 'הזמנה שלושה ימים מראש. איסוף מהחנות.',
    items: [
      { name: 'עוגת גבינה באסקית SAN SEBASTIAN', price: 220 },
      { name: 'עוגת גבינה באסקית פיסטוק', price: 260 },
      { name: 'עוגת גבינה באסקית ריבת חלב', price: 230 },
      { name: 'עוגת באסקית שוקולד', price: 230 },
      { name: 'עוגת גבינה באסקית 1500 גרם', price: 290 },
      { name: 'עוגת שוקולד Truffle Chocolate', price: 210 },
      { name: 'עוגת רד וולווט Red Velvet', price: 210 },
      { name: 'עוגת דבש', price: 180 },
      { name: 'עוגת גזר ואגוזים', price: 190 },
    ],
  },
  {
    id: 'mochi',
    title: "מוצ'י ומארזים",
    items: [
      { name: "מוצ'י בודד", price: 13 },
      { name: 'מארז 4 יחידות', price: 48 },
      { name: 'מארז 8 יחידות', price: 88 },
      { name: 'מארז 10 יחידות', price: 105 },
      { name: 'מארז 20 יחידות', price: 195 },
      { name: 'מארז 30 יחידות', price: 280 },
      { name: 'מארז שוקולד Choco Combo Box', price: 95 },
      { name: 'Sweet Box מארז קלאסי', price: 110 },
      { name: 'מארז טעימות', price: 85 },
    ],
  },
  {
    id: 'drinks',
    title: 'קפה ומשקאות',
    note: 'התפריט המלא של המשקאות נמצא בחנות ובוולט.',
    items: [
      { name: 'אספרסו', price: 10 },
      { name: 'אמריקנו', price: 14 },
      { name: 'הפוך / לאטה', price: 16 },
      { name: 'קפה קר', price: 18 },
      { name: "מאצ'ה לאטה קר", price: 26 },
      { name: "מאצ'ה פרמיום OCHA MATCHA", price: 30 },
      { name: 'סודה איטלקית', price: 18 },
      { name: 'תה וחליטות', price: 14 },
    ],
  },
]

// Three cakes to show on the homepage. The full list lives in SECTIONS.
export const FEATURED_CAKES = [
  {
    id: 'san-sebastian',
    name: 'באסקית SAN SEBASTIAN',
    blurb: 'שרופה מלמעלה, רכה במרכז. הקלאסיקה של הבית.',
    price: 220,
  },
  {
    id: 'pistachio',
    name: 'באסקית פיסטוק',
    blurb: 'פיסטוק אמיתי בבצק ובציפוי.',
    price: 260,
  },
  {
    id: 'red-velvet',
    name: 'רד וולווט',
    blurb: 'שכבות קטיפה עם קרם גבינה.',
    price: 210,
  },
]

// DRAFT RULES. Invented. Correct them and the pages follow.
export const CAKE_RULES = {
  leadDays: 3,
  cutoff: '16:00',
  deposit: '50%',
  messageChars: 30,
  pickupOnly: true,
}

export const CATERING_RULES = {
  leadDays: 5,
  minPeople: 10,
  minOrder: 600,
  area: 'העיר התחתית והסביבה',
}
