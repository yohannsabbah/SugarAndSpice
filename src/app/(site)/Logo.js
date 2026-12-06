import styles from './site.module.css'

// The wordmark, drawn in CSS rather than loaded as an image.
//
// Why not public/logo.png: that file is white type on sky blue, baked in. It
// fights the green and it cannot be recoloured. Drawing it means the mark sits
// on any background, stays sharp on every screen, costs no download, and the
// words can change the day the shop is renamed.
//
// The checkerboard rule is the part people recognise, so it stays.
export default function Logo({ tone = 'ink', size = 'sm' }) {
  return (
    <span
      className={`${styles.logo} ${tone === 'light' ? styles.logoLight : ''} ${
        size === 'lg' ? styles.logoLg : ''
      }`}
    >
      <span className={styles.logoWord}>
        SUGAR <span className={styles.logoAmp}>&amp;</span> SPICE
        <span className={styles.logoDot}>.</span>
      </span>
      <span className={styles.logoRule} aria-hidden="true" />
    </span>
  )
}
