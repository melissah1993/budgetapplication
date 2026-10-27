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
import {
  login,
  requestPasswordReset,
  signup,
  updatePassword,
} from "@/server/actions/auth";
import { EXPIRED_RESET_MESSAGE } from "@/lib/auth/messages";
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
 * Disabled while the request is in flight. A second click asks Supabase for
 * another email, which it refuses for a minute — and that refusal used to be
 * shown as an error.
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

export type LoginMode = "signin" | "signup" | "reset" | "update";

interface LoginConsoleProps {
  mode: LoginMode;
  colorMode: ColorModePreference;
  error?: string;
  notice?: string;
  redirect?: string;
  /** The reset link did not leave a session, so a new password cannot be saved. */
  linkExpired?: boolean;
}

export function LoginConsole({
  mode,
  colorMode,
  error,
  notice,
  redirect,
  linkExpired = false,
}: LoginConsoleProps) {
  const expired = mode === "update" && linkExpired;
  const heading =
    mode === "signup"
      ? "Create your account"
      : mode === "reset"
        ? "Reset your password"
        : mode === "update"
          ? expired
            ? "This link no longer works"
            : "Choose a new password"
          : "Sign in";
  const lede =
    mode === "signup"
      ? "Create an account to get started."
      : mode === "reset"
        ? "Enter your email. If an account exists for it, we'll send a link to choose a new password."
        : mode === "update"
          ? expired
            ? EXPIRED_RESET_MESSAGE
            : "This replaces the password on your account."
          : "Sign in to your account.";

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
            {heading}
          </Heading>
          <Text as="p" className={styles.formLede}>
            {lede}
          </Text>

          <div aria-live="polite">
            {!expired && error ? (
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

          {mode === "reset" ? (
            <form action={requestPasswordReset} className={styles.form}>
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
              <SubmitButton label="Send reset link" />
            </form>
          ) : null}

          {mode === "update" && !expired ? (
            <form action={updatePassword} className={styles.form}>
              <FormControl required>
                <FormControl.Label>New password</FormControl.Label>
                <TextInput
                  name="password"
                  type="password"
                  minLength={8}
                  autoComplete="new-password"
                  leadingVisual={LockIcon}
                  placeholder="At least 8 characters"
                  size="large"
                  block
                />
                <FormControl.Caption>Minimum 8 characters.</FormControl.Caption>
              </FormControl>
              <FormControl required>
                <FormControl.Label>Confirm password</FormControl.Label>
                <TextInput
                  name="confirm"
                  type="password"
                  minLength={8}
                  autoComplete="new-password"
                  leadingVisual={LockIcon}
                  placeholder="Type it again"
                  size="large"
                  block
                />
              </FormControl>
              <SubmitButton label="Save new password" />
            </form>
          ) : null}

          {mode === "signin" || mode === "signup" ? (
            <form
              action={mode === "signup" ? signup : login}
              className={styles.form}
            >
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
                  autoComplete={
                    mode === "signup" ? "new-password" : "current-password"
                  }
                  leadingVisual={LockIcon}
                  placeholder="At least 8 characters"
                  size="large"
                  block
                />
                <FormControl.Caption>Minimum 8 characters.</FormControl.Caption>
              </FormControl>

              {mode === "signin" ? (
                <p className={styles.forgot}>
                  <Link as={NextLink} href="/login?mode=reset">
                    Forgot your password?
                  </Link>
                </p>
              ) : null}

              <SubmitButton
                label={mode === "signup" ? "Create account" : "Sign in"}
              />
            </form>
          ) : null}

          <p className={styles.switch}>
            {mode === "signup" ? (
              <>
                Already have an account?{" "}
                <Link as={NextLink} href="/login">
                  Sign in
                </Link>
              </>
            ) : mode === "signin" ? (
              <>
                New here?{" "}
                <Link as={NextLink} href="/login?mode=signup">
                  Sign up
                </Link>
              </>
            ) : expired ? (
              <>
                <Link as={NextLink} href="/login?mode=reset">
                  Request a new link
                </Link>
                <span className={styles.switchLine}>
                  <Link as={NextLink} href="/login">
                    Back to sign in
                  </Link>
                </span>
              </>
            ) : mode === "reset" ? (
              <Link as={NextLink} href="/login">
                Back to sign in
              </Link>
            ) : (
              <Link as={NextLink} href="/dashboard">
                Go to the dashboard
              </Link>
            )}
          </p>
          {mode === "signup" ? (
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
