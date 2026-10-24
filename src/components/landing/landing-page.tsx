import Link from "next/link";
import { IBM_Plex_Serif } from "next/font/google";
import {
  ArrowRightIcon,
  ArrowSwitchIcon,
  CalendarIcon,
  ChecklistIcon,
  CreditCardIcon,
  GoalIcon,
  MeterIcon,
  ShieldCheckIcon,
  TelescopeIcon,
  type Icon,
} from "@primer/octicons-react";
import { BrandLockup } from "@/components/brand/brand-mark";
import { ThemeToggle } from "@/components/settings/theme-toggle";
import { SpaceBackdrop } from "@/components/shell/space-backdrop";
import { Card } from "@/components/ui/card";
import { Eyebrow } from "@/components/ui/eyebrow";
import { FinancialMetric } from "@/components/ui/financial-metric";
import { StatusBadge, type Status } from "@/components/ui/status-badge";
import type { ColorModePreference } from "@/lib/theme/color-mode";
import styles from "./landing-page.module.css";

// Display face for this page only; the app itself stays on Plex Sans.
const serif = IBM_Plex_Serif({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-serif",
  display: "swap",
});

const SIGN_UP_HREF = "/login?mode=signup";

type Availability = "available" | "in-progress" | "planned";

const AVAILABILITY: Record<Availability, { status: Status; label: string }> = {
  available: { status: "success", label: "Available" },
  "in-progress": { status: "info", label: "In progress" },
  planned: { status: "neutral", label: "Planned" },
};

/**
 * Keep `availability` in step with docs/mission-control-mvp-sprint-tracker.md —
 * this page must not present an unbuilt feature as working.
 */
const features: {
  icon: Icon;
  title: string;
  body: string;
  availability: Availability;
}[] = [
  {
    icon: MeterIcon,
    title: "Budget buckets",
    body: "Divide each month into buckets, with a target for every one.",
    availability: "in-progress",
  },
  {
    icon: GoalIcon,
    title: "Goals",
    body: "Link a goal to the bucket that funds it and see a projected timeline.",
    availability: "in-progress",
  },
  {
    icon: ShieldCheckIcon,
    title: "Safe to spend",
    body: "What is left before your next paycheck after bills, debt payments, savings, and your cash buffer.",
    availability: "in-progress",
  },
  {
    icon: CalendarIcon,
    title: "Paychecks & bills",
    body: "Assign every bill to a paycheck, including three-paycheck months.",
    availability: "planned",
  },
  {
    icon: ArrowSwitchIcon,
    title: "Transactions & imports",
    body: "Import CSV statements, review each row, and keep transfers out of spending.",
    availability: "planned",
  },
  {
    icon: CreditCardIcon,
    title: "Debt payoff",
    body: "Compare payoff strategies and protect promotional deadlines.",
    availability: "planned",
  },
  {
    icon: TelescopeIcon,
    title: "Purchase simulator",
    body: "See how a purchase changes cash, debt, and goals before you buy.",
    availability: "planned",
  },
  {
    icon: ChecklistIcon,
    title: "Monthly review",
    body: "Reconcile what you expected against what actually happened.",
    availability: "planned",
  },
];

const principles = [
  {
    title: "Every number is explained.",
    body: "Each result shows the inputs and assumptions behind it. Nothing is calculated out of sight.",
  },
  {
    title: "Uncertain money doesn’t count.",
    body: "Expected reimbursements, pending deposits, and emergency savings stay out of what you can spend.",
  },
  {
    title: "Your data stays yours.",
    body: "No bank logins. Every record is scoped to your account with row-level security.",
  },
];

/** Synthetic figures from docs/financial-domain.md's explainability example. */
const exampleLineItems = [
  { label: "Spendable cash", amount: "$4,500.00" },
  { label: "Bills due before next paycheck", amount: "−$3,000.00" },
  { label: "Pending charges", amount: "−$150.00" },
  { label: "Required cash buffer", amount: "−$250.00" },
];

function CallToAction({ label }: { label: string }) {
  return (
    <Link href={SIGN_UP_HREF} className={styles.cta}>
      {label}
      <ArrowRightIcon size={16} />
    </Link>
  );
}

export function LandingPage({ colorMode }: { colorMode: ColorModePreference }) {
  return (
    <div className={`${styles.page} ${serif.variable}`}>
      <SpaceBackdrop />

      <a href="#main" className={styles.skipLink}>
        Skip to content
      </a>

      <header className={styles.nav}>
        <div className={styles.navInner}>
          <Link href="/" className={styles.brandLink}>
            <BrandLockup />
          </Link>
          <nav aria-label="Page sections" className={styles.navLinks}>
            <a href="#product">Product</a>
            <a href="#features">Features</a>
            <a href="#principles">Principles</a>
          </nav>
          <div className={styles.navActions}>
            <ThemeToggle mode={colorMode} />
            <Link href="/login" className={styles.textLink}>
              Sign in
            </Link>
            <Link
              href={SIGN_UP_HREF}
              className={`${styles.cta} ${styles.ctaSmall}`}
            >
              Get started
            </Link>
          </div>
        </div>
      </header>

      <main id="main">
        <section className={styles.hero}>
          <h1 className={styles.heroTitle}>
            Know what your money can safely do.
          </h1>
          <p className={styles.heroLede}>
            Mission Control turns your paychecks, bills, and goals into one
            clear plan, so you can see the consequence of a decision before you
            make it.
          </p>
          <Eyebrow as="p">Private by design · No bank login</Eyebrow>
          <CallToAction label="Build your plan" />
        </section>

        <section
          id="product"
          className={styles.section}
          aria-labelledby="product-heading"
        >
          <h2 id="product-heading" className={styles.sectionTitle}>
            One number, with every line that produced it.
          </h2>

          <figure className={styles.frame}>
            <Card variant="emphasis" padding="large">
              <div className={styles.preview}>
                <div>
                  <p className={styles.previewLabel}>Safe to spend</p>
                  <FinancialMetric className={styles.previewMetric}>
                    $1,100.00
                  </FinancialMetric>
                  <p className={styles.previewCaption}>
                    Safe to spend until your next paycheck
                  </p>
                  <div className={styles.previewBadges}>
                    <StatusBadge status="info">Projection</StatusBadge>
                  </div>
                </div>
                <div className={styles.previewBreakdown}>
                  <Eyebrow as="p">Breakdown</Eyebrow>
                  <ul className={styles.rows}>
                    {exampleLineItems.map((item) => (
                      <li key={item.label} className={styles.row}>
                        <span className={styles.rowLabel}>{item.label}</span>
                        <span className={styles.num}>{item.amount}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </Card>
            <figcaption className={styles.frameCaption}>
              Illustrative example. These are not real account figures.
            </figcaption>
          </figure>
        </section>

        <section
          id="features"
          className={styles.section}
          aria-labelledby="features-heading"
        >
          <Eyebrow as="p">Feature set</Eyebrow>
          <h2 id="features-heading" className={styles.sectionTitle}>
            Built around the decisions you actually make.
          </h2>
          <p className={styles.sectionLede}>
            Mission Control is being built in stages. Each feature is marked
            with where it stands today.
          </p>

          <ul className={styles.featureGrid}>
            {features.map((feature) => {
              const FeatureIcon = feature.icon;
              const availability = AVAILABILITY[feature.availability];
              return (
                <Card as="li" key={feature.title} className={styles.feature}>
                  <div className={styles.featureTop}>
                    <span className={styles.featureIcon}>
                      <FeatureIcon size={20} />
                    </span>
                    <StatusBadge status={availability.status}>
                      {availability.label}
                    </StatusBadge>
                  </div>
                  <h3 className={styles.featureTitle}>{feature.title}</h3>
                  <p className={styles.featureBody}>{feature.body}</p>
                </Card>
              );
            })}
          </ul>
        </section>

        <section
          id="principles"
          className={styles.band}
          aria-labelledby="principles-heading"
        >
          <div className={styles.bandInner}>
            <div>
              <Eyebrow as="p">Principles</Eyebrow>
              <h2 id="principles-heading" className={styles.sectionTitle}>
                The rules it won&rsquo;t bend.
              </h2>
            </div>
            <ol className={styles.principles}>
              {principles.map((principle, index) => (
                <li key={principle.title} className={styles.principle}>
                  <span className={styles.principleIndex} aria-hidden="true">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <div>
                    <h3 className={styles.principleTitle}>{principle.title}</h3>
                    <p className={styles.principleBody}>{principle.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className={styles.closing} aria-labelledby="closing-heading">
          <Eyebrow as="p">Get started</Eyebrow>
          <h2 id="closing-heading" className={styles.closingTitle}>
            Decide with the full picture.
          </h2>
          <p className={styles.sectionLede}>
            Set up your buckets and goals in about three minutes. You can change
            everything later.
          </p>
          <div className={styles.closingActions}>
            <CallToAction label="Build your plan" />
            <Link href="/login" className={styles.textLink}>
              Sign in
            </Link>
          </div>
        </section>
      </main>

      <footer className={styles.footer}>
        <BrandLockup size={22} />
        <p>Projections are estimates, not guarantees.</p>
        <p className={styles.footerLinks}>
          <Link href="/privacy">Privacy policy</Link>
          <Link href="/terms">Terms</Link>
        </p>
      </footer>
    </div>
  );
}
