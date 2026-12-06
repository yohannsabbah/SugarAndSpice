import Image from 'next/image'
import styles from './site.module.css'

// A photo slot. Drop a real file into public/photos and set `photo` on the
// item, and the placeholder disappears. Nothing else changes.
export function Photo({ src, alt, small }) {
  const cls = `${styles.photo} ${small ? styles.photoSmall : ''}`
  if (!src) {
    return (
      <div className={cls} aria-hidden="true">
        <span className={styles.photoMark}>
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
            <rect x="3" y="4" width="18" height="16" rx="2.5" />
            <circle cx="8.5" cy="9.5" r="1.6" />
            <path d="M3.5 17l4.6-4.6a2 2 0 0 1 2.8 0l3 3M14 14.5l1.6-1.6a2 2 0 0 1 2.8 0l2.1 2.1" />
          </svg>
          תמונה חסרה
        </span>
      </div>
    )
  }
  return (
    <div className={cls}>
      <Image src={src} alt={alt} width={720} height={540} />
    </div>
  )
}

export function priceLabel(item) {
  if (item.variants) {
    return item.variants.map(([size, price]) => `${size} ₪${price}`).join('  ·  ')
  }
  return `₪${item.price}`
}

// A menu list with dotted leaders between the dish and the price.
export function PriceList({ items, warn }) {
  return (
    <div className={`${styles.list} ${warn ? styles.listWarn : ''}`}>
      {items.map((item) => (
        <div key={item.name} className={styles.row}>
          <span className={styles.rowName}>{item.name}</span>
          <span className={styles.leader} aria-hidden="true" />
          <span className={styles.rowPrice}>{priceLabel(item)}</span>
        </div>
      ))}
    </div>
  )
}

export function SectionHead({ title, sub, more, moreHref }) {
  return (
    <div className={styles.sectionHead}>
      <div>
        <h2 className={styles.h2}>{title}</h2>
        {sub ? <p className={styles.sub}>{sub}</p> : null}
      </div>
      {more ? (
        <a className={styles.moreLink} href={moreHref}>
          {more}
        </a>
      ) : null}
    </div>
  )
}

export function DishCard({ item }) {
  return (
    <article className={styles.card}>
      <Photo src={item.photo} alt={item.name} />
      <div className={styles.cardBody}>
        <h3 className={styles.cardTitle}>{item.name}</h3>
        {item.blurb ? <p className={styles.cardBlurb}>{item.blurb}</p> : null}
        <p className={styles.cardPrice}>
          ₪{item.price}
          {item.size ? <span className={styles.cardSize}> · {item.size}</span> : null}
        </p>
      </div>
    </article>
  )
}
