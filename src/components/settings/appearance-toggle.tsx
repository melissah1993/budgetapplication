"use client";

import { useOptimistic, useTransition } from "react";
import { SegmentedControl } from "@primer/react";
import { SunIcon, MoonIcon, DeviceDesktopIcon } from "@primer/octicons-react";
import { setColorModePreference } from "@/server/actions/preferences";
import type { ColorModePreference } from "@/lib/theme/color-mode";
import { Card } from "@/components/ui/card";
import styles from "./appearance-toggle.module.css";

const OPTIONS: {
  value: ColorModePreference;
  label: string;
  icon: typeof SunIcon;
}[] = [
  { value: "light", label: "Light", icon: SunIcon },
  { value: "dark", label: "Dark", icon: MoonIcon },
  { value: "auto", label: "Match system", icon: DeviceDesktopIcon },
];

export function AppearanceToggle({
  initialMode,
}: {
  initialMode: ColorModePreference;
}) {
  // Optimistic over the prop (not local state) so this stays in step when
  // the theme is changed elsewhere, e.g. the sidebar toggle.
  const [mode, setMode] = useOptimistic(initialMode);
  const [isPending, startTransition] = useTransition();

  function handleChange(index: number) {
    const next = OPTIONS[index]?.value;
    if (!next) return;
    startTransition(async () => {
      setMode(next);
      const formData = new FormData();
      formData.set("mode", next);
      await setColorModePreference(formData);
    });
  }

  const selectedIndex = OPTIONS.findIndex((o) => o.value === mode);

  return (
    <Card as="section" padding="large" aria-labelledby="appearance-heading">
      <h2 id="appearance-heading" className={styles.heading}>
        Appearance
      </h2>
      <p className={styles.description}>
        Choose how Mission Control looks on this device.
      </p>

      <SegmentedControl aria-label="Appearance" onChange={handleChange}>
        {OPTIONS.map((option, index) => (
          <SegmentedControl.Button
            key={option.value}
            selected={index === selectedIndex}
            leadingVisual={option.icon}
          >
            {option.label}
          </SegmentedControl.Button>
        ))}
      </SegmentedControl>

      <p className={styles.status} aria-live="polite">
        {isPending ? "Updating…" : ""}
      </p>
    </Card>
  );
}
