export const TIME_SCALE_VAR = "BEADS_UI_E2E_TIME_SCALE";

export function timeScale(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env[TIME_SCALE_VAR];
  if (raw === undefined || raw === "") return 1;
  const scale = Number(raw);
  if (!Number.isFinite(scale) || scale <= 0) {
    throw new Error(`${TIME_SCALE_VAR}=${raw}: expected a positive number, such as 3`);
  }
  return scale;
}

export const budget = (ms: number): number => Math.round(ms * timeScale());
