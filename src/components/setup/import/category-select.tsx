"use client";

import { Select } from "@primer/react";
import {
  CATEGORIES,
  CATEGORY_KEYS,
  type CategoryGroup,
  type CategoryKey,
} from "@/domain/categorization/categories";

const GROUP_LABELS: Record<CategoryGroup, string> = {
  essentials: "Essentials",
  lifestyle: "Lifestyle",
  costs_of_debt: "Costs of debt",
  obligations: "Obligations",
  savings: "Savings",
};

const GROUP_ORDER: CategoryGroup[] = [
  "essentials",
  "lifestyle",
  "costs_of_debt",
  "obligations",
  "savings",
];

interface CategorySelectProps {
  value: CategoryKey | null;
  onChange: (value: CategoryKey | null) => void;
  /** Shown when nothing is chosen. */
  placeholder?: string;
  "aria-label"?: string;
  id?: string;
}

/** The suggestion categories, grouped as statement-onboarding.md §6.1 lists them. */
export function CategorySelect({
  value,
  onChange,
  placeholder = "Choose a category",
  id,
  ...rest
}: CategorySelectProps) {
  return (
    <Select
      block
      id={id}
      aria-label={rest["aria-label"]}
      value={value ?? ""}
      onChange={(e) =>
        onChange(e.target.value === "" ? null : (e.target.value as CategoryKey))
      }
    >
      <Select.Option value="">{placeholder}</Select.Option>
      {GROUP_ORDER.map((group) => (
        <Select.OptGroup key={group} label={GROUP_LABELS[group]}>
          {CATEGORY_KEYS.filter((key) => CATEGORIES[key].group === group).map(
            (key) => (
              <Select.Option key={key} value={key}>
                {CATEGORIES[key].label}
              </Select.Option>
            ),
          )}
        </Select.OptGroup>
      ))}
    </Select>
  );
}
