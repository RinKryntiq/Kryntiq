/** Browser-session-only GLB selections. User-owned files are never uploaded or committed. */
export type LocalModelSlot = "weapon" | "arm";

const selected: Record<LocalModelSlot, File | null> = { weapon: null, arm: null };
const listeners = new Set<() => void>();

export function selectedLocalModel(slot: LocalModelSlot): File | null {
  return selected[slot];
}

export function selectLocalModel(slot: LocalModelSlot, file: File | null): void {
  if (file && !file.name.toLowerCase().endsWith(".glb")) throw new Error("Choose a .glb file.");
  if (file && file.size > 160 * 1024 * 1024) throw new Error("GLB files must be smaller than 160 MB.");
  selected[slot] = file;
  for (const listener of listeners) listener();
}

export function subscribeLocalModels(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
