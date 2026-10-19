"use client";

import { CheckIcon } from "@primer/octicons-react";
import styles from "./setup.module.css";

export const SETUP_STEPS = [
  "Welcome",
  "Budget Buckets",
  "Financial Goals",
  "Review Plan",
  "Complete",
] as const;

interface SetupStepperProps {
  current: number;
  furthest: number;
  onJump: (index: number) => void;
  /** The steps of the chosen path; the manual path's by default. */
  steps?: readonly string[];
}

export function SetupStepper({
  current,
  furthest,
  onJump,
  steps = SETUP_STEPS,
}: SetupStepperProps) {
  return (
    <nav aria-label="Setup progress">
      <ol className={styles.stepper}>
        {steps.map((label, i) => {
          const isActive = i === current;
          const isDone = i < current;
          const reachable = i <= furthest;
          return (
            <li key={label}>
              <button
                type="button"
                className={[
                  styles.stepItem,
                  isActive ? styles.active : "",
                  isDone ? styles.done : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                aria-current={isActive ? "step" : undefined}
                disabled={!reachable || isActive}
                onClick={() => reachable && onJump(i)}
              >
                <span className={styles.stepDot}>
                  {isDone ? <CheckIcon size={14} /> : i + 1}
                </span>
                <span className={styles.stepLabel}>{label}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
