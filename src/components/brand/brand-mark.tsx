import styles from "./brand-mark.module.css";

/**
 * Mission Control logomark: a body with one satellite on a tilted orbit.
 * Decorative — always pair it with the visible "Mission Control" name.
 */
export function BrandMark({ size = 28 }: { size?: number }) {
  return (
    <svg
      className={styles.mark}
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <ellipse
        cx="16"
        cy="16"
        rx="13"
        ry="5.2"
        transform="rotate(-28 16 16)"
        stroke="currentColor"
        strokeWidth="1.5"
        opacity="0.5"
      />
      <circle cx="16" cy="16" r="5.5" fill="currentColor" />
      <circle cx="27.5" cy="9.9" r="1.9" fill="currentColor" />
    </svg>
  );
}

/** Logomark + uppercase wordmark, used in the shell, login, and setup. */
export function BrandLockup({ size = 28 }: { size?: number }) {
  return (
    <span className={styles.lockup}>
      <BrandMark size={size} />
      <span className={styles.wordmark} translate="no">
        Mission Control
      </span>
    </span>
  );
}
