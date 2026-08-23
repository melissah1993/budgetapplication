"use client";

import NextLink from "next/link";
import { Heading, Text, Label, ProgressBar, Flash, Link } from "@primer/react";
import {
  RocketIcon,
  MeterIcon,
  GoalIcon,
  NorthStarIcon,
  InfoIcon,
  TelescopeIcon,
} from "@primer/octicons-react";
import surface from "@/components/ui/surface.module.css";

export interface DashboardViewProps {
  safeToSpend: {
    amount: string;
    nextPaycheckDate: string | null;
    lineItems: { key: string; label: string; amount: string }[];
    warnings: string[];
    assumptions: string[];
  };
  budget: {
    discretionary: string;
    buckets: { id: string; name: string; type: string; remaining: string }[];
  } | null;
  goals: {
    id: string;
    name: string;
    current: string;
    target: string;
    progress: number;
    fundingLabel: string | null;
    trajectoryLabel: string | null;
  }[];
  /**
   * True until `profiles.onboarded_at` is stamped. Nothing else in the app
   * links back to /setup, so skipping first-run setup left no way to resume it.
   */
  setupIncomplete?: boolean;
}

export function DashboardView({
  safeToSpend,
  budget,
  goals,
  setupIncomplete = false,
}: DashboardViewProps) {
  return (
    <section className={surface.grid}>
      {setupIncomplete ? (
        <Flash variant="warning">
          <InfoIcon />
          <Text>
            Your financial setup isn&apos;t finished, so these projections are
            based on defaults.{" "}
            <Link as={NextLink} href="/setup">
              Finish setup
            </Link>
            .
          </Text>
        </Flash>
      ) : null}

      {/* Mission status hero */}
      <div className={`${surface.panel} ${surface.hero}`}>
        <div className={surface.panelHead}>
          <span className={surface.iconChip}>
            <RocketIcon size={18} />
          </span>
          <div>
            <Text
              size="small"
              weight="semibold"
              style={{
                color: "var(--fgColor-muted)",
                letterSpacing: "0.12em",
                textTransform: "uppercase",
                display: "block",
              }}
            >
              Mission Status
            </Text>
            <Heading as="h2" variant="small">
              Safe to spend
            </Heading>
          </div>
        </div>

        <p className={surface.statBig}>{safeToSpend.amount}</p>
        <Text
          as="p"
          size="small"
          style={{ color: "var(--fgColor-muted)", marginTop: "0.5rem" }}
        >
          Safe to spend until your next paycheck on{" "}
          {safeToSpend.nextPaycheckDate ?? "not set"}
        </Text>

        <div
          style={{
            marginTop: "1rem",
            display: "flex",
            gap: "0.5rem",
            flexWrap: "wrap",
          }}
        >
          <Label variant="success">
            <NorthStarIcon size={12} /> All systems go
          </Label>
          {safeToSpend.warnings.length > 0 ? (
            <Label variant="attention">
              {safeToSpend.warnings.length} caution
              {safeToSpend.warnings.length === 1 ? "" : "s"}
            </Label>
          ) : null}
        </div>

        {safeToSpend.lineItems.length > 0 ? (
          <ul className={surface.rows}>
            {safeToSpend.lineItems.map((item) => (
              <li key={item.key} className={surface.rowBetween}>
                <Text size="small" style={{ color: "var(--fgColor-muted)" }}>
                  {item.label}
                </Text>
                <Text size="small" className={surface.num}>
                  {item.amount}
                </Text>
              </li>
            ))}
          </ul>
        ) : null}

        {safeToSpend.warnings.length > 0 ? (
          <Flash variant="warning" style={{ marginTop: "1rem" }}>
            <ul style={{ margin: 0, paddingLeft: "1.1rem" }}>
              {safeToSpend.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </Flash>
        ) : null}

        {safeToSpend.assumptions.length > 0 ? (
          <details style={{ marginTop: "1rem" }}>
            <summary
              style={{
                cursor: "pointer",
                color: "var(--fgColor-muted)",
                fontSize: "0.75rem",
                display: "flex",
                alignItems: "center",
                gap: "0.375rem",
              }}
            >
              <InfoIcon size={12} />
              <span>Flight assumptions</span>
            </summary>
            <ul
              style={{
                margin: "0.5rem 0 0",
                paddingLeft: "1.1rem",
                color: "var(--fgColor-muted)",
                fontSize: "0.75rem",
              }}
            >
              {safeToSpend.assumptions.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          </details>
        ) : null}
      </div>

      {/* Budget remaining */}
      <div className={surface.panel}>
        <div className={surface.panelHead}>
          <span className={surface.iconChip}>
            <MeterIcon size={18} />
          </span>
          <Heading as="h2" variant="small">
            Budget remaining
          </Heading>
        </div>

        {budget ? (
          <>
            <p className={surface.statBig} style={{ fontSize: "2rem" }}>
              {budget.discretionary}
            </p>
            <Text
              as="p"
              size="small"
              style={{ color: "var(--fgColor-muted)", marginTop: "0.25rem" }}
            >
              Discretionary budget remaining &mdash; a different number than
              safe to spend.
            </Text>
            {budget.buckets.length > 0 ? (
              <ul className={surface.rows}>
                {budget.buckets.map((b) => (
                  <li key={b.id} className={surface.rowBetween}>
                    <Text
                      size="small"
                      style={{ color: "var(--fgColor-muted)" }}
                    >
                      {b.name}{" "}
                      <Text size="small" style={{ opacity: 0.7 }}>
                        ({b.type})
                      </Text>
                    </Text>
                    <Text size="small" className={surface.num}>
                      {b.remaining} left
                    </Text>
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        ) : (
          <Text as="p" size="small" style={{ color: "var(--fgColor-muted)" }}>
            No monthly budget period configured for today.
          </Text>
        )}
      </div>

      {/* Active goals */}
      <div className={surface.panel}>
        <div className={surface.panelHead}>
          <span className={surface.iconChip}>
            <GoalIcon size={18} />
          </span>
          <Heading as="h2" variant="small">
            Active goals
          </Heading>
        </div>

        {goals.length === 0 ? (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              textAlign: "center",
              gap: "0.5rem",
              padding: "1.5rem 0",
              color: "var(--fgColor-muted)",
            }}
          >
            <TelescopeIcon size={24} />
            <Text size="small">
              No active goals yet. Committed goal contributions still reduce
              safe-to-spend when allocated.
            </Text>
          </div>
        ) : (
          <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {goals.map((goal) => (
              <li key={goal.id} className={surface.goal}>
                <div className={surface.goalTop}>
                  <Text size="medium" weight="semibold">
                    {goal.name}
                  </Text>
                  <Text size="small" className={surface.num}>
                    {goal.current} / {goal.target}
                  </Text>
                </div>
                <ProgressBar
                  progress={goal.progress}
                  aria-label={`${goal.name} progress`}
                />
                {goal.fundingLabel ? (
                  <Text size="small" style={{ color: "var(--fgColor-muted)" }}>
                    {goal.fundingLabel}
                  </Text>
                ) : null}
                {goal.trajectoryLabel ? (
                  <Text size="small" style={{ color: "var(--fgColor-muted)" }}>
                    {goal.trajectoryLabel}
                  </Text>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
