import styles from "./space-backdrop.module.css";

/**
 * Fixed, decorative backdrop for brand moments only (login, setup welcome
 * and completion) — never behind working screens. Static by design: a
 * sparse starfield, two soft glows, and one orbit arc.
 *
 * Star positions use a seeded PRNG so server and client markup match
 * (no hydration mismatch) while still looking randomly scattered.
 */
function mulberry32(seed: number) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildStars(count: number) {
  const rand = mulberry32(19931207);
  return Array.from({ length: count }, () => {
    const size = 0.75 + rand() * 1.25;
    return {
      top: `${rand() * 100}%`,
      left: `${rand() * 100}%`,
      width: `${size}px`,
      height: `${size}px`,
      opacity: 0.15 + rand() * 0.5,
    };
  });
}

export function SpaceBackdrop({ count = 70 }: { count?: number }) {
  const stars = buildStars(count);

  return (
    <div className={styles.backdrop} aria-hidden="true">
      <div className={styles.stars}>
        {stars.map((star, i) => (
          <span key={i} className={styles.star} style={star} />
        ))}
      </div>
      <span className={styles.orbit} />
    </div>
  );
}
