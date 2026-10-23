"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  GraphIcon,
  ArrowSwitchIcon,
  CalendarIcon,
  ChecklistIcon,
  CreditCardIcon,
  MeterIcon,
  OrganizationIcon,
  GoalIcon,
  UploadIcon,
  GearIcon,
  SignOutIcon,
  SidebarCollapseIcon,
  SidebarExpandIcon,
  ThreeBarsIcon,
  XIcon,
  type Icon,
} from "@primer/octicons-react";
import { logout } from "@/server/actions/auth";
import { BrandLockup, BrandMark } from "@/components/brand/brand-mark";
import { ThemeToggle } from "@/components/settings/theme-toggle";
import type { ColorModePreference } from "@/lib/theme/color-mode";
import styles from "./app-shell.module.css";

interface NavItem {
  href: string;
  label: string;
  icon: Icon;
}

const dashboardItem: NavItem = {
  href: "/dashboard",
  label: "Dashboard",
  icon: GraphIcon,
};

/** Only routes that exist today — no dead links (docs/ui-tracking.md). */
const navGroups: { label: string; items: NavItem[] }[] = [
  {
    label: "Plan",
    items: [
      { href: "/paychecks", label: "Paychecks", icon: CalendarIcon },
      { href: "/bills", label: "Bills", icon: ChecklistIcon },
      { href: "/budgets", label: "Budgets", icon: MeterIcon },
    ],
  },
  {
    label: "Track",
    items: [
      { href: "/accounts", label: "Accounts", icon: OrganizationIcon },
      { href: "/transactions", label: "Transactions", icon: ArrowSwitchIcon },
      { href: "/imports", label: "Imports", icon: UploadIcon },
    ],
  },
  {
    label: "Grow",
    items: [
      { href: "/goals", label: "Goals", icon: GoalIcon },
      { href: "/debts", label: "Debts", icon: CreditCardIcon },
    ],
  },
];

const settingsItem: NavItem = {
  href: "/settings",
  label: "Settings",
  icon: GearIcon,
};

const COLLAPSED_KEY = "mc.sidebar.collapsed";

function NavLink({ item, pathname }: { item: NavItem; pathname: string }) {
  const isCurrent =
    pathname === item.href || pathname.startsWith(`${item.href}/`);
  const ItemIcon = item.icon;
  return (
    <Link
      href={item.href}
      className={styles.item}
      aria-current={isCurrent ? "page" : undefined}
      title={item.label}
    >
      <ItemIcon size={16} />
      <span className={styles.itemLabel}>{item.label}</span>
    </Link>
  );
}

export function AppShell({
  userEmail,
  colorMode,
  children,
}: {
  userEmail: string;
  colorMode: ColorModePreference;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Per-viewer convenience only; read after mount so server and client
  // markup match.
  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(COLLAPSED_KEY) === "1");
    } catch {
      // Storage may be unavailable (private mode); default to expanded.
    }
  }, []);

  // The drawer is a narrow-viewport overlay: close it once navigation lands.
  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!drawerOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setDrawerOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen]);

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(COLLAPSED_KEY, next ? "1" : "0");
      } catch {
        // no-op
      }
      return next;
    });
  }

  return (
    <div className={styles.shell} data-collapsed={collapsed}>
      <a href="#main" className={styles.skipLink}>
        Skip to content
      </a>

      <header className={styles.mobileBar}>
        <Link href="/dashboard" className={styles.brandLink}>
          <BrandLockup size={24} />
        </Link>
        <button
          type="button"
          className={styles.iconButton}
          aria-label={drawerOpen ? "Close navigation" : "Open navigation"}
          aria-expanded={drawerOpen}
          aria-controls="primary-sidebar"
          onClick={() => setDrawerOpen((open) => !open)}
        >
          {drawerOpen ? <XIcon size={16} /> : <ThreeBarsIcon size={16} />}
        </button>
      </header>

      {drawerOpen ? (
        <div
          className={styles.scrim}
          aria-hidden="true"
          onClick={() => setDrawerOpen(false)}
        />
      ) : null}

      <aside
        id="primary-sidebar"
        className={styles.sidebar}
        data-open={drawerOpen}
      >
        <Link href="/dashboard" className={styles.brandLink}>
          <span className={styles.brandFull}>
            <BrandLockup />
          </span>
          <span className={styles.brandCompact}>
            <BrandMark />
            <span className={styles.srOnly}>Mission Control</span>
          </span>
        </Link>

        <nav aria-label="Primary" className={styles.nav}>
          <ul className={styles.list}>
            <li>
              <NavLink item={dashboardItem} pathname={pathname} />
            </li>
          </ul>

          {navGroups.map((group) => {
            const headingId = `nav-group-${group.label.toLowerCase()}`;
            return (
              <div key={group.label} className={styles.group}>
                <p id={headingId} className={styles.groupLabel}>
                  {group.label}
                </p>
                <ul className={styles.list} aria-labelledby={headingId}>
                  {group.items.map((item) => (
                    <li key={item.href}>
                      <NavLink item={item} pathname={pathname} />
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}

          <ul className={`${styles.list} ${styles.navFoot}`}>
            <li>
              <NavLink item={settingsItem} pathname={pathname} />
            </li>
            <li>
              <Link
                href="/privacy"
                className={styles.item}
                title="Privacy policy"
              >
                <span className={styles.itemLabel}>Privacy policy</span>
              </Link>
            </li>
            <li>
              <Link href="/terms" className={styles.item} title="Terms">
                <span className={styles.itemLabel}>Terms</span>
              </Link>
            </li>
          </ul>
        </nav>

        <div className={styles.account}>
          <p className={styles.email} title={userEmail}>
            {userEmail}
          </p>
          <ThemeToggle
            mode={colorMode}
            className={styles.item}
            labelClassName={styles.itemLabel}
          />
          <form action={logout}>
            <button type="submit" className={styles.item} title="Sign out">
              <SignOutIcon size={16} />
              <span className={styles.itemLabel}>Sign out</span>
            </button>
          </form>
          <button
            type="button"
            className={`${styles.item} ${styles.collapseToggle}`}
            aria-expanded={!collapsed}
            aria-controls="primary-sidebar"
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            onClick={toggleCollapsed}
          >
            {collapsed ? (
              <SidebarCollapseIcon size={16} />
            ) : (
              <SidebarExpandIcon size={16} />
            )}
            <span className={styles.itemLabel}>
              {collapsed ? "Expand sidebar" : "Collapse sidebar"}
            </span>
          </button>
        </div>
      </aside>

      <main id="main" tabIndex={-1} className={styles.main}>
        <div className={styles.content}>{children}</div>
      </main>
    </div>
  );
}
