"use client";

import {
  Button,
  FormControl,
  Heading,
  Text,
  TextInput,
  Flash,
  Label,
} from "@primer/react";
import {
  RocketIcon,
  MailIcon,
  LockIcon,
  GraphIcon,
  GoalIcon,
  ShieldLockIcon,
  NorthStarIcon,
  CheckCircleFillIcon,
} from "@primer/octicons-react";
import { login, signup } from "@/server/actions/auth";
import { Starfield } from "./starfield";
import styles from "./mission-control.module.css";

const objectives = [
  { icon: GraphIcon, label: "Chart every dollar's trajectory" },
  { icon: GoalIcon, label: "Lock onto savings & debt targets" },
  { icon: ShieldLockIcon, label: "Keep the mission on course" },
];

interface LoginConsoleProps {
  isSignup: boolean;
  error?: string;
  notice?: string;
  redirect?: string;
}

export function LoginConsole({
  isSignup,
  error,
  notice,
  redirect,
}: LoginConsoleProps) {
  return (
    <main className={styles.scene}>
      <Starfield />
      <span
        className={`${styles.orbit} ${styles.orbitOne}`}
        aria-hidden="true"
      />
      <span
        className={`${styles.orbit} ${styles.orbitTwo}`}
        aria-hidden="true"
      />

      <div className={styles.console}>
        {/* Mission briefing */}
        <section className={`${styles.panel} ${styles.hero}`}>
          <div>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "0.875rem",
                marginBottom: "1.5rem",
              }}
            >
              <span className={styles.rocket}>
                <RocketIcon size={26} />
              </span>
              <div>
                <Text
                  size="small"
                  weight="semibold"
                  style={{
                    color: "var(--fgColor-muted)",
                    letterSpacing: "0.14em",
                    textTransform: "uppercase",
                    display: "block",
                  }}
                >
                  Flight Deck
                </Text>
                <Heading as="h1" variant="medium">
                  Mission Control
                </Heading>
              </div>
            </div>

            <Text
              as="p"
              size="large"
              style={{
                color: "var(--fgColor-default)",
                marginBottom: "0.5rem",
              }}
            >
              Rocket your money management to reach your mission.
            </Text>
            <Text
              as="p"
              style={{ color: "var(--fgColor-muted)", marginBottom: "1.75rem" }}
            >
              Strap in, commander. Your budget is the fuel &mdash; let&apos;s
              reach orbit.
            </Text>

            <ul className={styles.checklist}>
              {objectives.map((o) => {
                const Icon = o.icon;
                return (
                  <li key={o.label} className={styles.checkItem}>
                    <span className={styles.checkDot}>
                      <CheckCircleFillIcon size={16} />
                    </span>
                    <Icon size={16} />
                    <Text size="medium">{o.label}</Text>
                  </li>
                );
              })}
            </ul>
          </div>

          <div
            style={{
              marginTop: "2rem",
              display: "flex",
              alignItems: "center",
              gap: "0.5rem",
            }}
          >
            <Label variant="success" size="large">
              <NorthStarIcon size={14} /> All systems go
            </Label>
            <span className={styles.thrust} aria-hidden="true" />
          </div>
        </section>

        {/* Login console */}
        <section className={`${styles.panel} ${styles.consolePanel}`}>
          <Heading as="h2" variant="small" style={{ marginBottom: "0.25rem" }}>
            {isSignup ? "Register your crew" : "Pre-flight sign in"}
          </Heading>
          <Text
            as="p"
            style={{ color: "var(--fgColor-muted)", marginBottom: "1.5rem" }}
          >
            {isSignup
              ? "Create your commander credentials to begin the mission."
              : "Enter your credentials to resume the mission."}
          </Text>

          {error ? (
            <Flash variant="danger" style={{ marginBottom: "1rem" }}>
              {error}
            </Flash>
          ) : null}

          {notice ? (
            <Flash variant="success" style={{ marginBottom: "1rem" }}>
              {notice}
            </Flash>
          ) : null}

          <form
            action={isSignup ? signup : login}
            style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}
          >
            <input type="hidden" name="redirect" value={redirect ?? ""} />

            <FormControl required>
              <FormControl.Label>Commander email</FormControl.Label>
              <TextInput
                name="email"
                type="email"
                autoComplete="email"
                leadingVisual={MailIcon}
                placeholder="commander@mission.io"
                size="large"
                block
              />
            </FormControl>

            <FormControl required>
              <FormControl.Label>Access code</FormControl.Label>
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
              <FormControl.Caption>
                Minimum 8 characters keeps the hatch sealed.
              </FormControl.Caption>
            </FormControl>

            <Button
              type="submit"
              variant="primary"
              size="large"
              leadingVisual={RocketIcon}
              block
            >
              {isSignup ? "Launch mission" : "Initiate launch"}
            </Button>
          </form>

          <div
            style={{
              marginTop: "1.5rem",
              paddingTop: "1.25rem",
              borderTop: "1px solid var(--borderColor-muted)",
              textAlign: "center",
            }}
          >
            <Text size="small" style={{ color: "var(--fgColor-muted)" }}>
              {isSignup ? "Already have clearance? " : "New to the crew? "}
            </Text>
            <Text
              as="a"
              size="small"
              weight="semibold"
              href={isSignup ? "/login" : "/login?mode=signup"}
              style={{ color: "var(--fgColor-accent)", textDecoration: "none" }}
            >
              {isSignup ? "Sign in" : "Request clearance"}
            </Text>
          </div>
        </section>
      </div>
    </main>
  );
}
