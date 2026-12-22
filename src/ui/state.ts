import { useSyncExternalStore } from "react";
import type { CarId } from "../cars";

export interface UiState {
  screen: "menu" | "race" | "paused" | "finish" | "map";
  freeRoam: boolean;
  car: CarId;
  track: "city" | "backroads" | "moonrise";
  ready: boolean;
  civicAvailable: boolean;
  carStatus: string;
}
let state: UiState = {
  screen: "menu", freeRoam: false, car: "gr-gt", track: "city",
  ready: false, civicAvailable: false, carStatus: "",
};
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => listeners.delete(listener); };
const snapshot = () => state;
export function publishUi(next: UiState): void {
  state = next;
  for (const listener of listeners) listener();
}
export function useUiState(): UiState {
  return useSyncExternalStore(subscribe, snapshot);
}
