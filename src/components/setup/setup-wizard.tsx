"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { BrandLockup } from "@/components/brand/brand-mark";
import { SpaceBackdrop } from "@/components/shell/space-backdrop";
import { saveSetupPlan, type SetupPlanInput } from "@/server/actions/setup";
import { SetupStepper } from "./setup-stepper";
import { WelcomeStep } from "./welcome-step";
import { BucketsStep } from "./buckets-step";
import { GoalsStep } from "./goals-step";
import { ReviewStep } from "./review-step";
import { CompletionStep } from "./completion-step";
import { ImportFlow } from "./import/import-flow";
import { PathChoiceStep } from "./import/path-choice-step";
import type { OnboardingAccount } from "@/features/onboarding";
import {
  type Bucket,
  type Goal,
  type SetupState,
  buildInitialState,
} from "./setup-types";
import styles from "./setup.module.css";

const STORAGE_KEY = "mc.setup.v1";

interface PersistedShape {
  state: SetupState;
  step: number;
}

interface SetupWizardProps {
  /** Server-derived YYYY-MM-DD, threaded to the review step's projections. */
  asOfDate: string;
  /**
   * Statement-first onboarding (ONB-10 onward). Off unless the build enables
   * it; when off, setup is exactly the manual wizard.
   */
  statementOnboarding?: boolean;
  /** The user's open accounts, for the import path. */
  accounts?: OnboardingAccount[];
}

export function SetupWizard({
  asOfDate,
  statementOnboarding = false,
  accounts = [],
}: SetupWizardProps) {
  const router = useRouter();
  const [state, setState] = useState<SetupState>(() => buildInitialState());
  const [step, setStep] = useState(0);
  const [launching, setLaunching] = useState(false);
  const [launchError, setLaunchError] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  // Which way the user is starting; never persisted (statement data lives in
  // the import flow's memory only).
  const [path, setPath] = useState<"choosing" | "import" | null>(null);

  // Restore persisted progress on mount (survives refresh in the prototype).
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as PersistedShape;
        if (parsed.state) {
          setState({
            ...parsed.state,
            goals: (parsed.state.goals ?? []).map((goal) => ({
              ...goal,
              fundingBucketId: goal.fundingBucketId ?? null,
            })),
          });
        }
        // Never restore straight into the completion screen.
        if (typeof parsed.step === "number") {
          setStep(Math.min(parsed.step, 3));
        }
      }
    } catch {
      // Ignore malformed storage and start fresh.
    }
    setHydrated(true);
  }, []);

  // Persist whenever meaningful state changes (after initial hydration).
  useEffect(() => {
    if (!hydrated) return;
    try {
      const payload: PersistedShape = { state, step };
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Storage may be unavailable (private mode); progress just won't persist.
    }
  }, [state, step, hydrated]);

  const goTo = useCallback((next: number) => {
    setState((prev) => ({
      ...prev,
      furthestStep: Math.max(prev.furthestStep, next),
    }));
    setStep(next);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, []);

  const setBuckets = useCallback(
    (buckets: Bucket[]) => setState((prev) => ({ ...prev, buckets })),
    [],
  );
  const setGoals = useCallback(
    (goals: Goal[]) => setState((prev) => ({ ...prev, goals })),
    [],
  );

  /** Setup is done — the plan is saved, so the draft is no longer needed. */
  const finishAndExit = useCallback(() => {
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // no-op
    }
    router.push("/dashboard");
  }, [router]);

  /**
   * "Maybe later" is a pause, not a completion: nothing has been saved yet, so
   * keep the draft in sessionStorage. Clearing it here meant a commander who
   * stepped out lost everything they had entered.
   */
  const skipForNow = useCallback(() => {
    router.push("/dashboard");
  }, [router]);

  const launch = useCallback(async () => {
    setLaunchError(null);
    setLaunching(true);

    // Send exactly what the review step showed: a blank name reads as
    // "Untitled …" there, and a goal whose funding bucket was deselected reads
    // as unfunded. The server rejects both rather than guessing.
    const selected = state.buckets.filter((b) => b.selected);
    const selectedIds = new Set(selected.map((b) => b.id));
    const plan: SetupPlanInput = {
      buckets: selected.map((b) => ({
        id: b.id,
        name: b.name.trim() || "Untitled bucket",
        monthlyTarget: b.monthlyTarget,
        type: b.type,
        limitMode: b.limitMode,
      })),
      goals: state.goals.map((g) => ({
        id: g.id,
        name: g.name.trim() || "Untitled goal",
        type: g.type,
        targetAmount: g.targetAmount,
        currentAmount: g.currentAmount,
        targetDate: g.targetDate,
        priority: g.priority,
        fundingBucketId:
          g.fundingBucketId && selectedIds.has(g.fundingBucketId)
            ? g.fundingBucketId
            : null,
      })),
    };

    try {
      const result = await saveSetupPlan(plan);
      if (!result.ok) {
        setLaunchError(result.error);
        setLaunching(false);
        return;
      }
      try {
        sessionStorage.removeItem(STORAGE_KEY);
      } catch {
        // no-op
      }
      setLaunching(false);
      goTo(4);
    } catch {
      setLaunchError(
        "Something went wrong saving your plan. Please try again.",
      );
      setLaunching(false);
    }
  }, [state.buckets, state.goals, goTo]);

  const selectedBuckets = state.buckets.filter((b) => b.selected);
  const monthlyTotal = selectedBuckets.reduce(
    (sum, b) => sum + (b.monthlyTarget || 0),
    0,
  );

  return (
    <main className={styles.scene}>
      {/* Brand moments only: the working steps render on a plain canvas. */}
      {(step === 0 && path === null) || step === 4 ? <SpaceBackdrop /> : null}

      <header className={styles.topbar}>
        <BrandLockup />
        <span className={styles.topbarNote}>Financial setup</span>
      </header>

      {step < 4 && path === null ? (
        <div className={styles.stepperWrap}>
          <SetupStepper
            current={step}
            furthest={state.furthestStep}
            onJump={goTo}
          />
        </div>
      ) : null}

      <div className={styles.stage}>
        {step === 0 && path === null ? (
          <WelcomeStep
            onBegin={() =>
              statementOnboarding ? setPath("choosing") : goTo(1)
            }
            onSkip={skipForNow}
          />
        ) : null}

        {step === 0 && path === "choosing" ? (
          <PathChoiceStep
            onImport={() => setPath("import")}
            onManual={() => {
              setPath(null);
              goTo(1);
            }}
            onBack={() => setPath(null)}
          />
        ) : null}

        {step === 0 && path === "import" ? (
          <ImportFlow accounts={accounts} onExit={() => setPath("choosing")} />
        ) : null}

        {step === 1 ? (
          <BucketsStep
            buckets={state.buckets}
            onChange={setBuckets}
            onBack={() => goTo(0)}
            onContinue={() => goTo(2)}
          />
        ) : null}

        {step === 2 ? (
          <GoalsStep
            goals={state.goals}
            buckets={state.buckets}
            onChange={setGoals}
            onBack={() => goTo(1)}
            onContinue={() => goTo(3)}
          />
        ) : null}

        {step === 3 ? (
          <ReviewStep
            buckets={state.buckets}
            goals={state.goals}
            asOfDate={asOfDate}
            onEditBuckets={() => goTo(1)}
            onEditGoals={() => goTo(2)}
            onBack={() => goTo(2)}
            onLaunch={launch}
            launching={launching}
            error={launchError}
          />
        ) : null}

        {step === 4 ? (
          <CompletionStep
            bucketCount={selectedBuckets.length}
            goalCount={state.goals.length}
            monthlyTotal={monthlyTotal}
            onEnter={finishAndExit}
          />
        ) : null}
      </div>
    </main>
  );
}
