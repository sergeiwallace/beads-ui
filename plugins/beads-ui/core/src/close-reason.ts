export const DEFAULT_CLOSE_REASON_CLASSES = [
  "done",
  "superseded",
  "duplicate",
  "stale",
  "rejected",
] as const;

export const CLOSE_REASON_CLASS = /^[a-z][a-z_-]*$/;

export function validCloseReason(reason: string, classes: readonly string[]): boolean {
  const match = /^([a-z][a-z_-]*):\s+\S/.exec(reason.trim());
  return match?.[1] !== undefined && classes.includes(match[1]);
}

export function closeReasonHelp(classes: readonly string[]): string {
  return `A close needs a reason in the form "<class>: <text>". Valid classes are ${classes.join(", ")}.`;
}
