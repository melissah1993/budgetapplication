"use client";

import NextLink from "next/link";
import { useFormStatus } from "react-dom";
import {
  Button,
  FormControl,
  Heading,
  Link,
  Text,
  TextInput,
  Flash,
} from "@primer/react";
import {
  MailIcon,
  LockIcon,
  GraphIcon,
  GoalIcon,
  ShieldLockIcon,
} from "@primer/octicons-react";
import { login, signup } from "@/server/actions/auth";
import { BrandLockup } from "@/components/brand/brand-mark";
import { ThemeToggle } from "@/components/settings/theme-toggle";
import type { ColorModePreference } from "@/lib/theme/color-mode";
import { SpaceBackdrop } from "@/components/shell/space-backdrop";
import { Card } from "@/components/ui/card";
import styles from "./login.module.css";

const highlights = [
  { icon: GraphIcon, label: "Track every dollar" },
  { icon: GoalIcon, label: "Set savings & debt targets" },
  { icon: ShieldLockIcon, label: "Stay on top of your plan" },
];

/**
 * Disabled while the request is in flight. A second click on "Create account"
 * asks Supabase for a second confirmation email, which it refuses for a
 * minute — and that refusal used to be shown as an error.
 */
function SubmitButton({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <Button
      type="submit"
      variant="primary"
      size="large"
      block
      loading={pending}
      disabled={pending}
    >
      {label}
    </Button>
  );
}

interface LoginConsoleProps {
  isSignup: boolean;
  colorMode: ColorModePreference;
  error?: string;
  notice?: string;
  redirect?: string;
}

export function LoginConsole({
  isSignup,
  colorMode,
  error,
  notice,
  redirect,
}: LoginConsoleProps) {
  return (
    <main className={styles.scene}>
      <SpaceBackdrop />

      <div className={styles.themeToggle}>
        <ThemeToggle mode={colorMode} />
      </div>

      <div className={styles.layout}>
        <section className={styles.intro}>
          <BrandLockup size={32} />

          <Heading as="h1" className={styles.headline}>
            Plan your finances with confidence.
          </Heading>
          <Text as="p" className={styles.lede}>
            See what your money can safely do before your next paycheck, and how
            each decision affects your goals.
          </Text>

          <ul className={styles.highlights}>
            {highlights.map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.label} className={styles.highlight}>
                  <span className={styles.highlightIcon}>
                    <Icon size={16} />
                  </span>
                  {item.label}
                </li>
              );
            })}
          </ul>
        </section>

        <Card as="section" padding="large" className={styles.formCard}>
          <Heading as="h2" variant="medium">
            {isSignup ? "Create your account" : "Sign in"}
          </Heading>
          <Text as="p" className={styles.formLede}>
            {isSignup
              ? "Create an account to get started."
              : "Sign in to your account."}
          </Text>

          <div aria-live="polite">
            {error ? (
              <Flash variant="danger" className={styles.flash}>
                {error}
              </Flash>
            ) : null}

            {notice ? (
              <Flash variant="success" className={styles.flash}>
                {notice}
              </Flash>
            ) : null}
          </div>

          <form action={isSignup ? signup : login} className={styles.form}>
            <input type="hidden" name="redirect" value={redirect ?? ""} />

            <FormControl required>
              <FormControl.Label>Email</FormControl.Label>
              <TextInput
                name="email"
                type="email"
                autoComplete="email"
                spellCheck={false}
                leadingVisual={MailIcon}
                placeholder="you@example.com"
                size="large"
                block
              />
            </FormControl>

            <FormControl required>
              <FormControl.Label>Password</FormControl.Label>
              <TextInput
                name="password"
                type="password"
                minLength={8}
                autoComplete={isSignup ? "new-password" : "current-password"}
                leadingVisual={LockIcon}
                placeholder="At least 8 characters"
                size="large"
                block
              />
              <FormControl.Caption>Minimum 8 characters.</FormControl.Caption>
            </FormControl>

            <SubmitButton label={isSignup ? "Create account" : "Sign in"} />
          </form>

          <p className={styles.switch}>
            {isSignup ? "Already have an account? " : "New here? "}
            <Link
              as={NextLink}
              href={isSignup ? "/login" : "/login?mode=signup"}
            >
              {isSignup ? "Sign in" : "Sign up"}
            </Link>
          </p>
          {isSignup ? (
            <p className={styles.legal}>
              By creating an account you agree to the{" "}
              <Link as={NextLink} href="/terms">
                Terms
              </Link>{" "}
              and the{" "}
              <Link as={NextLink} href="/privacy">
                Privacy policy
              </Link>
              .
            </p>
          ) : null}
        </Card>
      </div>
    </main>
  );
}
