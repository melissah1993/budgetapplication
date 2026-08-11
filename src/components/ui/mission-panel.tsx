"use client";

import { Heading, Text, Label } from "@primer/react";
import {
  ArrowSwitchIcon,
  CreditCardIcon,
  FlameIcon,
  MeterIcon,
  GoalIcon,
  UploadIcon,
  GearIcon,
  ClockIcon,
  type Icon,
} from "@primer/octicons-react";
import surface from "./surface.module.css";

const iconMap: Record<string, Icon> = {
  transactions: ArrowSwitchIcon,
  paychecks: CreditCardIcon,
  debts: FlameIcon,
  budgets: MeterIcon,
  goals: GoalIcon,
  imports: UploadIcon,
  settings: GearIcon,
};

interface MissionPanelProps {
  icon: keyof typeof iconMap;
  title: string;
  description: string;
  email?: string;
  objectives: string[];
}

/**
 * Themed "flight plan" placeholder for app sections that aren't wired up yet.
 * Keeps the space/mission language consistent while backend work lands.
 */
export function MissionPanel({
  icon,
  title,
  description,
  email,
  objectives,
}: MissionPanelProps) {
  const IconCmp = iconMap[icon] ?? ClockIcon;

  return (
    <section className={surface.grid}>
      <div className={`${surface.panel} ${surface.hero} ${surface.span2}`}>
        <div className={surface.panelHead}>
          <span className={surface.iconChip}>
            <IconCmp size={20} />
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
              Flight Plan
            </Text>
            <Heading as="h1" variant="medium">
              {title}
            </Heading>
          </div>
        </div>

        <Text
          as="p"
          size="large"
          style={{ color: "var(--fgColor-default)", maxWidth: "52ch" }}
        >
          {description}
        </Text>

        <div style={{ marginTop: "1rem" }}>
          <Label variant="accent">
            <ClockIcon size={12} /> Preparing for launch
          </Label>
        </div>

        {email ? (
          <Text
            as="p"
            size="small"
            style={{ color: "var(--fgColor-muted)", marginTop: "1rem" }}
          >
            Signed in as {email}
          </Text>
        ) : null}
      </div>

      <div className={`${surface.panel} ${surface.span2}`}>
        <div className={surface.panelHead}>
          <Heading as="h2" variant="small">
            On the mission checklist
          </Heading>
        </div>
        <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
          {objectives.map((o) => (
            <li key={o} className={surface.rowBetween}>
              <Text size="medium" style={{ color: "var(--fgColor-muted)" }}>
                {o}
              </Text>
              <Label variant="secondary">Queued</Label>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
