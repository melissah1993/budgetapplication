"use client";

import { useMemo } from "react";
import styles from "./mission-control.module.css";

/**
 * Decorative animated starfield rendered behind the login console.
 * Star positions are generated with a seeded PRNG so the server and client
 * markup match (no hydration mismatch) while still looking scattered.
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

export function Starfield({ count = 90 }: { count?: number }) {
  const stars = useMemo(() => {
    const rand = mulberry32(20260809);
    return Array.from({ length: count }, () => {
      const size = 1 + rand() * 2.2;
      return {
        top: `${rand() * 100}%`,
        left: `${rand() * 100}%`,
        width: `${size}px`,
        height: `${size}px`,
        duration: `${3 + rand() * 5}s`,
        delay: `${rand() * 5}s`,
        opacity: 0.3 + rand() * 0.7,
      };
    });
  }, [count]);

  return (
    <div className={styles.stars} aria-hidden="true">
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
  );
}
