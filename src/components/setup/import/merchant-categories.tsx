"use client";

import { useId, useState } from "react";
import { Button, Checkbox, FormControl } from "@primer/react";
import type { CategoryKey } from "@/domain/categorization/categories";
import { formatMoney, plural, type MerchantTotal } from "@/features/onboarding";
import { CategorySelect } from "./category-select";
import styles from "./import.module.css";

const FIRST = 8;

interface MerchantCategoriesProps {
  merchants: MerchantTotal[];
  /** The category these merchants are in now; null for uncategorized. */
  categoryKey: CategoryKey | null;
  onMove: (merchantKey: string, to: CategoryKey, remember: boolean) => void;
}

/**
 * The merchants behind one category, each movable to another category.
 * Moving recomputes the observed figures (§5 step 7).
 */
export function MerchantCategories({
  merchants,
  categoryKey,
  onMove,
}: MerchantCategoriesProps) {
  const id = useId();
  const [remember, setRemember] = useState(false);
  const [all, setAll] = useState(false);
  const shown = all ? merchants : merchants.slice(0, FIRST);

  if (merchants.length === 0) return null;
  return (
    <div className={styles.merchants}>
      <ul className={styles.merchantList}>
        {shown.map((merchant, index) => (
          <li
            key={merchant.merchantKey || `blank-${index}`}
            className={styles.merchantRow}
          >
            <div className={styles.merchantWhat}>
              <span className={styles.accountName} id={`${id}-${index}`}>
                {merchant.merchantDisplay}
              </span>
              <span className={styles.accountMeta}>
                {plural(merchant.count, "transaction", "transactions")} ·{" "}
                {formatMoney(merchant.totalCents)}
                {merchant.remembered ? " · remembered" : ""}
              </span>
            </div>
            <div className={styles.merchantSelect}>
              <CategorySelect
                aria-label={`Category for ${merchant.merchantDisplay}`}
                value={categoryKey}
                placeholder="No category"
                onChange={(to) => {
                  if (to && to !== categoryKey) {
                    onMove(merchant.merchantKey, to, remember);
                  }
                }}
              />
            </div>
          </li>
        ))}
      </ul>
      {merchants.length > FIRST ? (
        <Button size="small" variant="invisible" onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `Show all ${merchants.length}`}
        </Button>
      ) : null}
      <FormControl layout="horizontal">
        <Checkbox
          checked={remember}
          onChange={(e) => setRemember(e.target.checked)}
        />
        <FormControl.Label>
          Remember changes for future imports
        </FormControl.Label>
      </FormControl>
    </div>
  );
}
