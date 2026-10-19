"use client";

import { useCallback, useRef, useState } from "react";

/**
 * Runs a save — a server action and what follows it — with its own pending
 * flag, in place of `useTransition`'s `startTransition(async …)`.
 *
 * Why not a transition: React holds every transition update made while an
 * async transition runs until that transition ends, so the router's update
 * from a server action is tied to the dialog that started it. The dialog
 * closes itself when the save returns. In CI that sometimes left the page
 * showing the old data for good, although the action's response held the
 * new data (traced in PR #42). Without our transition, Next applies the
 * action's result through its own, as it does for every navigation.
 *
 * An error thrown by `run` reaches the nearest error boundary, as it would
 * from a transition.
 */
export function usePendingSave(): [
  pending: boolean,
  startSave: (run: () => Promise<void>) => void,
] {
  const [pending, setPending] = useState(false);
  const [, setFailure] = useState<null>(null);
  const busy = useRef(false);

  const startSave = useCallback((run: () => Promise<void>) => {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    run()
      .catch((error: unknown) => {
        setFailure(() => {
          throw error;
        });
      })
      .finally(() => {
        busy.current = false;
        setPending(false);
      });
  }, []);

  return [pending, startSave];
}
