import type { ReactNode } from "react";
import Link from "next/link";
import styles from "./legal-document.module.css";

/** A public legal page. Same links as sign-up and the site footer. */
export function LegalDocument({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <main className={styles.page}>
      <article className={styles.article}>
        <p className={styles.home}>
          <Link href="/">Mission Control</Link>
        </p>
        <h1>{title}</h1>
        {children}
        <footer className={styles.footer}>
          <Link href="/privacy">Privacy policy</Link>
          <Link href="/terms">Terms</Link>
        </footer>
      </article>
    </main>
  );
}
