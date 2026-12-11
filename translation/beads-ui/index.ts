import { open } from "node:fs/promises";
import { stripVTControlCharacters } from "node:util";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { parseIssueRows, parseStatusesJson } from "./core/src/parsers.ts";
import {
  BOARD_MAX_BYTES,
  boardFileName,
  boardPath,
  isRefresherToken,
  LEASE_FILE,
  parseBoardSnapshot,
  parseFileLease,
  parseSnapshot,
  SNAPSHOT_FILE,
  snapshotFileName,
  STALE_MS,
  stateDirOf,
} from "./core/src/snapshot.ts";
import { DEFAULT_PANEL_SETTINGS, taskListView } from "./core/src/views/panel.ts";

const plain = (value: string) => stripVTControlCharacters(value).replace(/\p{Cc}/gu, " ");

async function readSnapshot(path: string): Promise<string | undefined> {
  const file = await open(path, "r").catch(() => undefined);
  if (!file) return undefined;
  try {
    const bytes = Buffer.alloc(BOARD_MAX_BYTES + 1);
    const { bytesRead } = await file.read(bytes);
    return bytesRead > BOARD_MAX_BYTES ? undefined : bytes.toString("utf8", 0, bytesRead);
  } finally {
    await file.close();
  }
}

async function taskSnapshot(cwd: string) {
  const dir = stateDirOf({ xdgStateHome: process.env.XDG_STATE_HOME, home: process.env.HOME });
  if (!dir) return;
  const lease = parseFileLease((await readSnapshot(`${dir}/${LEASE_FILE}`)) ?? "");
  if (lease && !isRefresherToken(lease.token)) return;
  const countsFile = lease ? snapshotFileName(lease.token) : SNAPSHOT_FILE;
  const counts = parseSnapshot((await readSnapshot(`${dir}/${countsFile}`)) ?? "");
  if (!counts.ok || !isRefresherToken(counts.value.token)) return;
  if (lease && counts.value.token !== lease.token) return;
  const entry = counts.value.boards?.find((one) => one.path === cwd);
  const file = boardFileName(cwd);
  if (!entry?.ok || entry.file !== file || Date.now() - entry.checkedAt > STALE_MS) return;
  const board = parseBoardSnapshot(
    (await readSnapshot(`${dir}/${boardPath(counts.value.token, file)}`)) ?? "",
  );
  if (!board.ok || board.value.path !== cwd || board.value.head !== entry.head) return;
  const issues = parseIssueRows(board.value.issues);
  const statuses = parseStatusesJson(board.value.statuses);
  if (!issues.ok || !statuses.ok || statuses.value.length === 0) return;
  return { name: board.value.name, issues: issues.value, statuses: statuses.value };
}

export default function register(pi: ExtensionAPI) {
  const handler = async (_args: string, ctx: ExtensionContext) => {
    if (!ctx.hasUI) return;
    const board = await taskSnapshot(ctx.cwd).catch(() => undefined);
    if (!board) {
      ctx.ui.notify("Beads task snapshot unavailable", "warning");
      return;
    }
    const issues = board.issues.map((issue) => ({
      ...issue,
      id: plain(issue.id),
      title: plain(issue.title),
      ...(issue.displayId === undefined ? {} : { displayId: plain(issue.displayId) }),
    }));
    const view = taskListView(issues, {
      statuses: board.statuses,
      settings: DEFAULT_PANEL_SETTINGS,
      expanded: false,
      width: 72,
    });
    if (view.rows.length === 0) {
      ctx.ui.notify("No tasks in the Beads snapshot", "info");
      return;
    }
    await ctx.ui.select(
      plain(board.name),
      view.rows.map((row) => row.label),
    );
  };
  const description = "View tasks from the current Beads store snapshot";
  pi.registerCommand("show-beads-ui", { description, handler });
  pi.registerCommand("bu", { description, handler });
}
