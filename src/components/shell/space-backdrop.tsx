"use client";

import { useMemo } from "react";
import styles from "./space-backdrop.module.css";

/**
 * Fixed, decorative starfield rendered behind the authenticated app.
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

export function SpaceBackdrop({ count = 110 }: { count?: number }) {
  const stars = useMemo(() => {
    const rand = mulberry32(19931207);
    return Array.from({ length: count }, () => {
      const size = 1 + rand() * 2;
      return {
        top: `${rand() * 100}%`,
        left: `${rand() * 100}%`,
        width: `${size}px`,
        height: `${size}px`,
        duration: `${3 + rand() * 5}s`,
        delay: `${rand() * 5}s`,
        opacity: 0.25 + rand() * 0.7,
      };
    });
  }, [count]);

  return (
    <div className={styles.backdrop} aria-hidden="true">
      <div className={styles.stars}>
        {stars.map((s, i) => (
          <span
            key={i}
            className={styles.star}
            style={
              {
                top: s.top,
                left: s.left,
                width: s.width,
                height: s.height,
                opacity: s.opacity,
                "--twinkle-duration": s.duration,
                "--twinkle-delay": s.delay,
              } as React.CSSProperties
            }
          />
        ))}
        <span className={styles.shootingStar} />
      </div>
    </div>
  );
}
