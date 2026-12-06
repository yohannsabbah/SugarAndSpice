import Link from 'next/link'
import styles from '../site.module.css'
import { DishCard, PriceList, SectionHead } from '../pieces'
import { SECTIONS, FEATURED_CAKES, CAKE_RULES, SHOP } from '@/lib/menuData'

export const metadata = {
  title: 'עוגות להזמנה — נתנזון 14, חיפה',
  description:
    'עוגות באסקיות, רד וולווט, טרופל שוקולד ועוגת דבש. הזמנה שלושה ימים מראש, איסוף מהחנות בעיר התחתית בחיפה. כשר בהשגחת הרבנות חיפה.',
}

export default function CakesPage() {
  const cakes = SECTIONS.find((s) => s.id === 'cakes')

  return (
    <main>
      <section className={styles.hero}>
        <div className={`${styles.wrap} ${styles.heroInner}`}>
          <div>
            <p className={styles.eyebrow}>עוגות שלמות</p>
            <h1 className={styles.h1}>עוגה ליום שקבעתם</h1>
            <p className={styles.lede}>
              אנחנו אופים כאן, בנתנזון 14. הזמנה {CAKE_RULES.leadDays} ימים מראש, ואיסוף
              מהחנות ביום ובשעה שבחרתם.
            </p>
            <div className={styles.badges}>
              <span className={styles.badge}>{SHOP.kashrut}</span>
              <span className={styles.badge}>איסוף מהחנות</span>
            </div>
            <div className={styles.actions}>
              <Link href="#list" className={styles.btnPrimary}>
                לרשימה ולמחירים
              </Link>
            </div>
          </div>

          <aside className={styles.heroCard}>
            <h2 className={styles.heroCardTitle}>איך מזמינים</h2>
            <p className={styles.heroCardSub}>ארבעה שלבים</p>
            <div className={styles.heroRow}>
              <span className={styles.heroRowName}>בוחרים עוגה ותאריך</span>
            </div>
            <div className={styles.heroRow}>
              <span className={styles.heroRowName}>
                שולחים בקשה עד {CAKE_RULES.cutoff}
              </span>
            </div>
            <div className={styles.heroRow}>
              <span className={styles.heroRowName}>
                מאשרים ומשלמים מקדמה {CAKE_RULES.deposit}
              </span>
            </div>
            <div className={styles.heroRow}>
              <span className={styles.heroRowName}>אוספים מהחנות</span>
            </div>
          </aside>
        </div>
      </section>

      <section className={`${styles.wrap} ${styles.section}`}>
        <SectionHead title="הנבחרות" sub="שלוש שאנשים חוזרים אליהן." />
        <div className={styles.cards}>
          {FEATURED_CAKES.map((cake) => (
            <DishCard key={cake.id} item={cake} />
          ))}
        </div>
      </section>

      <section id="list" className={styles.sectionAlt}>
        <div className={`${styles.wrap} ${styles.section}`}>
          <SectionHead title={cakes.title} />
          <PriceList items={cakes.items} />
          <p className={styles.sectionNote}>{cakes.note}</p>
        </div>
      </section>

      <section className={styles.band}>
        <div className={`${styles.wrap} ${styles.bandGrid}`}>
          <div>
            <h2 className={styles.bandTitle}>הכללים, בקצרה</h2>
            <ul className={styles.bandFacts}>
              <li>הזמנה {CAKE_RULES.leadDays} ימים מראש</li>
              <li>בקשה שמגיעה אחרי {CAKE_RULES.cutoff} נספרת מהיום הבא</li>
              <li>מקדמה {CAKE_RULES.deposit} מאשרת את ההזמנה</li>
              <li>כיתוב על העוגה עד {CAKE_RULES.messageChars} תווים</li>
              <li>איסוף בלבד. שבת סגור.</li>
            </ul>
          </div>
          <div>
            <h2 className={styles.bandTitle}>רוצים להזמין?</h2>
            <p className={styles.bandText}>
              טופס ההזמנה עדיין נבנה. בינתיים אפשר לפנות אלינו בחנות או בטלפון.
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
