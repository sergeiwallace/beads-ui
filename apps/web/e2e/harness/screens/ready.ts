import { type Page, type ReadyState, readyOn } from "@sergeiwallace/frontend-test-harness";

/** The terminal evidence of one view: rendered data, its declared empty state, its error alert. */
export interface ViewEvidence {
  content: string;
  empty?: string;
  error: string;
}

export async function viewReady(page: Page, evidence: ViewEvidence): Promise<ReadyState> {
  return readyOn(page, { busy: ".app-main [aria-busy='true']", ...evidence });
}
