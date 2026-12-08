import { useEffect, useState } from 'react';
import type { ControllerSnapshot, ReportController } from '../../app/controller';

/**
 * Subscribes safely to `ReportController` snapshots.
 * Uses local React state instead of `useSyncExternalStore` because `controller.getState()`
 * returns a fresh cloned snapshot object on every call.
 */
export function useControllerState(controller: ReportController): ControllerSnapshot {
  const [snapshot, setSnapshot] = useState<ControllerSnapshot>(() => controller.getState());

  useEffect(() => {
    setSnapshot(controller.getState());
    return controller.subscribe(setSnapshot);
  }, [controller]);

  return snapshot;
}
