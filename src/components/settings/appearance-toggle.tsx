"use client";

import { useState, useTransition } from "react";
import { Heading, Text, SegmentedControl } from "@primer/react";
import { SunIcon, MoonIcon, DeviceDesktopIcon } from "@primer/octicons-react";
import { setColorModePreference } from "@/server/actions/preferences";
import type { ColorModePreference } from "@/lib/theme/color-mode";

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
  const [mode, setMode] = useState(initialMode);
  const [isPending, startTransition] = useTransition();

  function handleChange(index: number) {
    const next = OPTIONS[index]?.value;
    if (!next) return;
    setMode(next);
    startTransition(() => {
      const formData = new FormData();
      formData.set("mode", next);
      void setColorModePreference(formData);
    });
  }

  const selectedIndex = OPTIONS.findIndex((o) => o.value === mode);

  return (
    <div
      style={{
        border: "1px solid var(--borderColor-default)",
        borderRadius: "var(--mc-radius-surface, 12px)",
        padding: "1.25rem",
      }}
    >
      <Heading as="h2" variant="small" style={{ marginBottom: "0.25rem" }}>
        Appearance
      </Heading>
      <Text
        as="p"
        size="small"
        style={{ color: "var(--fgColor-muted)", marginBottom: "1rem" }}
      >
        Choose how Mission Control looks on this device.
      </Text>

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

      {isPending ? (
        <Text
          as="p"
          size="small"
          style={{ color: "var(--fgColor-muted)", marginTop: "0.75rem" }}
        >
          Updating…
        </Text>
      ) : null}
    </div>
  );
}
