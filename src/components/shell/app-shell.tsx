"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Button, Heading, Text, UnderlineNav } from "@primer/react";
import {
  RocketIcon,
  GraphIcon,
  ArrowSwitchIcon,
  CreditCardIcon,
  FlameIcon,
  MeterIcon,
  GoalIcon,
  UploadIcon,
  GearIcon,
  SignOutIcon,
  type Icon,
} from "@primer/octicons-react";
import { logout } from "@/server/actions/auth";
import { SpaceBackdrop } from "./space-backdrop";
import styles from "./app-shell.module.css";

const navItems: { href: string; label: string; icon: Icon }[] = [
  { href: "/dashboard", label: "Dashboard", icon: GraphIcon },
  { href: "/transactions", label: "Transactions", icon: ArrowSwitchIcon },
  { href: "/paychecks", label: "Paychecks", icon: CreditCardIcon },
  { href: "/debts", label: "Debts", icon: FlameIcon },
  { href: "/budgets", label: "Budgets", icon: MeterIcon },
  { href: "/goals", label: "Goals", icon: GoalIcon },
  { href: "/imports", label: "Imports", icon: UploadIcon },
  { href: "/settings", label: "Settings", icon: GearIcon },
];

export function AppShell({
  userEmail,
  children,
}: {
  userEmail: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  return (
    <div className={styles.shell}>
      <SpaceBackdrop />

      <header className={styles.header}>
        <div className={styles.headerRow}>
          <div className={styles.brand}>
            <span className={styles.rocket} aria-hidden="true">
              <RocketIcon size={20} />
            </span>
            <div className={styles.brandText}>
              <Heading as="h1" variant="small" style={{ fontSize: "1rem" }}>
                Mission Control
              </Heading>
              <Text
                size="small"
                className={styles.email}
                style={{ color: "var(--fgColor-muted)" }}
              >
                {userEmail}
              </Text>
            </div>
          </div>

          <form action={logout} className={styles.crew}>
            <Button
              type="submit"
              variant="invisible"
              leadingVisual={SignOutIcon}
            >
              Sign out
            </Button>
          </form>
        </div>

        <div className={styles.navBar}>
          <div className={styles.navRow}>
            <UnderlineNav aria-label="Primary navigation">
              {navItems.map((item) => {
                const isCurrent =
                  pathname === item.href ||
                  pathname.startsWith(`${item.href}/`);
                return (
                  <UnderlineNav.Item
                    key={item.href}
                    as={Link}
                    href={item.href}
                    icon={item.icon}
                    aria-current={isCurrent ? "page" : undefined}
                  >
                    {item.label}
                  </UnderlineNav.Item>
                );
              })}
            </UnderlineNav>
          </div>
        </div>
      </header>

      <main className={styles.main}>{children}</main>
    </div>
  );
}
