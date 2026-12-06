import Link from 'next/link'
import styles from '../site.module.css'
import OpenNow from '../OpenNow'
import Logo from '../Logo'
import { DishCard, PriceList, SectionHead } from '../pieces'
import {
  SHOP,
  TODAY,
  SECTIONS,
  FEATURED_CAKES,
  CAKE_RULES,
  CATERING_RULES,
} from '@/lib/menuData'

function section(id) {
  return SECTIONS.find((s) => s.id === id)
}

export default function MenuPage() {
  const bowls = section('bowls')
  const sandwiches = section('sandwiches')
  const soups = section('soups')
  const mochi = section('mochi')
  const drinks = section('drinks')

  return (
    <main>
      {/* Hero */}
      <section className={styles.hero}>
        <div className={`${styles.wrap} ${styles.heroInner}`}>
          <div>
            <div style={{ marginBottom: 26 }}>
              <Logo tone="light" size="lg" />
            </div>
            <p className={styles.eyebrow}>
              {SHOP.street} · {SHOP.area}
            </p>
            <h1 className={styles.h1}>צהריים במרחק הליכה</h1>
            <p className={styles.lede}>
              קערות, סלטים ומרקים. מוכן לאיסוף, בלי להמתין למשלוח ובלי דמי משלוח.
            </p>

            <div className={styles.badges}>
              <span className={styles.badge}>{SHOP.kashrut}</span>
              <span className={styles.badge}>סיבוס בדלפק</span>
              <span className={`${styles.badge} ${styles.badgeSoon}`}>תן ביס — בקרוב</span>
            </div>

            <div className={styles.actions}>
              <Link href="#bowls" className={styles.btnPrimary}>
                לתפריט הצהריים
              </Link>
              <Link href="#find" className={styles.btnGhost}>
                שעות ומיקום
              </Link>
            </div>
          </div>

          <aside className={styles.heroCard}>
            <h2 className={styles.heroCardTitle}>היום בצהריים</h2>
            <p className={styles.heroCardSub}>שלוש מנות שמוכנות עכשיו</p>
            {TODAY.map((item) => (
              <div key={item.id} className={styles.heroRow}>
                <span className={styles.heroRowName}>{item.name}</span>
                <span className={styles.heroRowPrice}>₪{item.price}</span>
              </div>
            ))}
            <div style={{ marginTop: 18 }}>
              <OpenNow />
            </div>
          </aside>
        </div>
      </section>

      {/* Today, with photo slots */}
      <section className={`${styles.wrap} ${styles.section}`}>
        <SectionHead title="מה יוצא מהמטבח" sub="מתחלף לפי העונה ולפי מה שיש טרי." />
        <div className={styles.cards}>
          {TODAY.map((item) => (
            <DishCard key={item.id} item={item} />
          ))}
        </div>
      </section>

      {/* Bowls */}
      <section id="bowls" className={styles.sectionAlt}>
        <div className={`${styles.wrap} ${styles.section}`}>
          <SectionHead title={bowls.title} />
          <PriceList items={bowls.items} />
          <p className={styles.sectionNote}>{bowls.note}</p>
        </div>
      </section>

      {/* Sandwiches and soups */}
      <section className={`${styles.wrap} ${styles.section}`}>
        <div className={styles.twoCol}>
          <div>
            <SectionHead title={sandwiches.title} />
            <PriceList items={sandwiches.items} />
          </div>
          <div>
            <SectionHead title={soups.title} />
            <PriceList items={soups.items} warn />
            <p className={styles.warn}>{soups.warning}</p>
          </div>
        </div>
      </section>

      {/* Cakes, on the homepage as well as their own page */}
      <section className={styles.band}>
        <div className={`${styles.wrap} ${styles.bandGrid}`}>
          <div>
            <h2 className={styles.bandTitle}>עוגה גדולה לאירוע</h2>
            <p className={styles.bandText}>
              עוגות באסקיות, רד וולווט, טרופל שוקולד ועוגת דבש. אנחנו אופים אותן כאן,
              ליום שקבעתם.
            </p>
            <ul className={styles.bandFacts}>
              <li>הזמנה {CAKE_RULES.leadDays} ימים מראש</li>
              <li>איסוף מהחנות</li>
              <li>מקדמה {CAKE_RULES.deposit} לאישור ההזמנה</li>
            </ul>
            <Link href="/cakes" className={styles.btnPrimary}>
              לכל העוגות
            </Link>
          </div>
          <div>
            {FEATURED_CAKES.map((cake) => (
              <div key={cake.id} className={styles.heroRow}>
                <span className={styles.heroRowName}>{cake.name}</span>
                <span className={styles.heroRowPrice}>₪{cake.price}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Catering */}
      <section className={`${styles.wrap} ${styles.section}`}>
        <div className={styles.twoCol}>
          <div>
            <SectionHead title="קייטרינג למשרד" />
            <p className={styles.sub} style={{ marginTop: 0 }}>
              מגשי קערות, כריכים וקינוחים לישיבות ולאירועי חברה. מינימום{' '}
              {CATERING_RULES.minPeople} אנשים, {CATERING_RULES.leadDays} ימי עסקים מראש.
            </p>
            <div className={styles.actions} style={{ marginTop: 18 }}>
              <Link href="/catering" className={styles.btnDark}>
                לפרטים ולבקשת הצעה
              </Link>
            </div>
          </div>
          <div>
            <SectionHead title={mochi.title} more="כל המארזים" moreHref="#mochi" />
            <PriceList items={mochi.items.slice(0, 5)} />
          </div>
        </div>
      </section>

      {/* Mochi and drinks, full lists */}
      <section id="mochi" className={styles.sectionAlt}>
        <div className={`${styles.wrap} ${styles.section}`}>
          <div className={styles.twoCol}>
            <div>
              <SectionHead title={mochi.title} />
              <PriceList items={mochi.items} />
            </div>
            <div>
              <SectionHead title={drinks.title} />
              <PriceList items={drinks.items} />
              <p className={styles.sectionNote}>{drinks.note}</p>
            </div>
          </div>
        </div>
      </section>
    </main>
  )
}
