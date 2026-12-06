import Link from 'next/link'
import { Assistant, Heebo } from 'next/font/google'
import styles from './site.module.css'
import OpenNow from './OpenNow'
import Logo from './Logo'
import { SHOP, HOURS_HE } from '@/lib/menuData'

// Hebrew subsets. The root layout stays `lang="en"` because the admin and
// employee screens share it, so the public site sets its own language and
// direction on its own wrapper instead.
const assistant = Assistant({
  subsets: ['hebrew', 'latin'],
  weight: ['400', '600', '700'],
  variable: '--font-assistant',
})
const heebo = Heebo({
  subsets: ['hebrew', 'latin'],
  weight: ['500', '700', '900'],
  variable: '--font-heebo',
})

export const metadata = {
  title: 'צהריים בנתנזון 14, חיפה',
  description:
    'קערות, סלטים ומרקים לאיסוף בעיר התחתית בחיפה. כשר בהשגחת הרבנות חיפה. סיבוס בדלפק.',
}

export default function SiteLayout({ children }) {
  return (
    <div
      lang="he"
      dir="rtl"
      className={`${styles.site} ${assistant.variable} ${heebo.variable}`}
    >
      <header className={styles.header}>
        <div className={`${styles.wrap} ${styles.headerInner}`}>
          <Link href="/menu" className={styles.brand} aria-label="SUGAR & SPICE">
            <Logo />
            <span className={styles.brandMark}>נתנזון 14</span>
          </Link>
          <nav className={styles.nav}>
            <Link href="/menu">תפריט</Link>
            <Link href="/cakes">עוגות</Link>
            <Link href="/catering">קייטרינג</Link>
            <Link href="/menu#find">איך מגיעים</Link>
          </nav>
        </div>
      </header>

      {children}

      <footer id="find" className={styles.footer}>
        <div className={`${styles.wrap} ${styles.footerGrid}`}>
          <div>
            <h3 className={styles.footerTitle}>איפה אנחנו</h3>
            <p className={styles.footerText}>
              {SHOP.street}, {SHOP.city}
              <br />
              {SHOP.area}
            </p>
          </div>
          <div>
            <h3 className={styles.footerTitle}>שעות</h3>
            <div className={styles.footerText}>
              {HOURS_HE.map((h) => (
                <div key={h.days} className={styles.hoursRow}>
                  <span>{h.days}</span>
                  <span className={h.closed ? styles.closed : undefined}>{h.label}</span>
                </div>
              ))}
            </div>
          </div>
          <div>
            <h3 className={styles.footerTitle}>תשלום וכשרות</h3>
            <p className={styles.footerText}>
              סיבוס בדלפק
              <br />
              תן ביס — בקרוב
              <br />
              {SHOP.kashrut}
            </p>
          </div>
        </div>
        <div className={styles.wrap}>
          <p className={styles.colophon}>
            <span className={styles.caveat}>
              גרסת טיוטה · המחירים עדיין לא סופיים והתמונות בדרך
            </span>
            <br />
            {SHOP.street}, {SHOP.city} · {SHOP.kashrut}
          </p>
        </div>
      </footer>

      <div className={styles.stickyBar}>
        <OpenNow />
        <Link href="/menu#bowls">לתפריט</Link>
      </div>
    </div>
  )
}
