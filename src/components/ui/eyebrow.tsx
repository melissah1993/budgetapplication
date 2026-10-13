import type { ReactNode } from "react";
import styles from "./eyebrow.module.css";

/** The "Label" type role: small uppercase monospace tag above a heading. */
export function Eyebrow({
  children,
  as: Component = "span",
  id,
}: {
  children: ReactNode;
  as?: "span" | "p" | "h2" | "h3";
  id?: string;
}) {
  return (
    <Component id={id} className={styles.eyebrow}>
      {children}
    </Component>
  );
}
