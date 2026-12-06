import Link from 'next/link'
import styles from '../site.module.css'
import { PriceList, SectionHead } from '../pieces'
import { SECTIONS, CATERING_RULES, SHOP } from '@/lib/menuData'

export const metadata = {
  title: 'קייטרינג למשרד — נתנזון 14, חיפה',
  description:
    'מגשי קערות, כריכים וקינוחים לישיבות ולאירועי חברה בעיר התחתית בחיפה. כשר בהשגחת הרבנות חיפה. מינימום עשרה אנשים.',
}

const TRAYS = [
  {
    name: 'מגש קערות אישיות',
    blurb: 'כל אחד מקבל קערה משלו, סגורה ומסומנת.',
    per: 'לאדם',
    price: 58,
  },
  {
    name: 'מגש כריכים',
    blurb: 'כריכים חתוכים לחצאים, מגוון טעמים.',
    per: 'לאדם',
    price: 42,
  },
  {
    name: 'מגש קינוחים',
    blurb: "מוצ'י, קוקיז, בראוניז ופחזניות.",
    per: 'לאדם',
    price: 34,
  },
  {
    name: 'מגש בוקר',
    blurb: 'קפה, מאפים, פירות וקערות יוגורט.',
    per: 'לאדם',
    price: 46,
  },
]

export default function CateringPage() {
  const bowls = SECTIONS.find((s) => s.id === 'bowls')

  return (
    <main>
      <section className={styles.hero}>
        <div className={`${styles.wrap} ${styles.heroInner}`}>
          <div>
            <p className={styles.eyebrow}>לעסקים</p>
            <h1 className={styles.h1}>קייטרינג לישיבה שלכם</h1>
            <p className={styles.lede}>
              מגשי קערות, כריכים וקינוחים למשרדים בעיר התחתית. אנחנו ברחוב שלכם, אז המגש
              מגיע טרי ובזמן.
            </p>
            <div className={styles.badges}>
              <span className={styles.badge}>{SHOP.kashrut}</span>
              <span className={styles.badge}>מינימום {CATERING_RULES.minPeople} אנשים</span>
              <span className={styles.badge}>{CATERING_RULES.leadDays} ימי עסקים מראש</span>
            </div>
            <div className={styles.actions}>
              <Link href="#trays" className={styles.btnPrimary}>
                למגשים ולמחירים
              </Link>
            </div>
          </div>

          <aside className={styles.heroCard}>
            <h2 className={styles.heroCardTitle}>למה מאיתנו</h2>
            <p className={styles.heroCardSub}>ארבע סיבות</p>
            <div className={styles.heroRow}>
              <span className={styles.heroRowName}>כשר, בהשגחת הרבנות חיפה</span>
            </div>
            <div className={styles.heroRow}>
              <span className={styles.heroRowName}>אותה כתובת, {SHOP.street}</span>
            </div>
            <div className={styles.heroRow}>
              <span className={styles.heroRowName}>אוכל וקינוחים ממטבח אחד</span>
            </div>
            <div className={styles.heroRow}>
              <span className={styles.heroRowName}>חשבונית לחברה</span>
            </div>
          </aside>
        </div>
      </section>

      <section id="trays" className={`${styles.wrap} ${styles.section}`}>
        <SectionHead
          title="המגשים"
          sub={`המחיר לאדם. מינימום ${CATERING_RULES.minPeople} אנשים או ₪${CATERING_RULES.minOrder} להזמנה.`}
        />
        <PriceList
          items={TRAYS.map((t) => ({ name: `${t.name} — ${t.blurb}`, price: t.price }))}
        />
      </section>

      <section className={styles.sectionAlt}>
        <div className={`${styles.wrap} ${styles.section}`}>
          <SectionHead
            title="מה נכנס למגש הקערות"
            sub="בוחרים מתוך התפריט. אפשר לערבב."
          />
          <PriceList items={bowls.items} />
        </div>
      </section>

      <section className={styles.band}>
        <div className={`${styles.wrap} ${styles.bandGrid}`}>
          <div>
            <h2 className={styles.bandTitle}>הכללים, בקצרה</h2>
            <ul className={styles.bandFacts}>
              <li>מינימום {CATERING_RULES.minPeople} אנשים</li>
              <li>מינימום ₪{CATERING_RULES.minOrder} להזמנה</li>
              <li>{CATERING_RULES.leadDays} ימי עסקים מראש</li>
              <li>משלוח ב{CATERING_RULES.area}, או איסוף מהחנות</li>
              <li>שבת סגור</li>
            </ul>
          </div>
          <div>
            <h2 className={styles.bandTitle}>לבקשת הצעה</h2>
            <p className={styles.bandText}>
              טופס הבקשה עדיין נבנה. בינתיים אפשר לפנות אלינו בחנות או בטלפון, ונחזור
              אליכם עם הצעה.
            </p>
            <Link href="/menu#find" className={styles.btnPrimary}>
              פרטי קשר
            </Link>
          </div>
        </div>
      </section>
    </main>
  )
}
