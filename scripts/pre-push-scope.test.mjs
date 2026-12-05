import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SCOPED = ["test-gate", "mod-and-script-tests", "e2e"];

const TEMPLATE_ONLY = [
  ".copier-answers.yml",
  ".claude/rules/held-docs-fallback.md",
  ".claude/skills/delete-comment/SKILL.md",
  ".github/actionlint.yaml",
  "setup.sh",
  "docs/prompts/goal/riders/README.md",
  "docs/adr/template/0004-pre-commit-hook-set.md",
  "docs/procedures/comment-ratchet.md",
  "scripts/comment_ratchet.py",
  "scripts/check_ruff_version_sync.py",
];

const RUNS_THE_GATE = [
  ".pre-commit-config.yaml",
  "package.json",
  "package-lock.json",
  "turbo.json",
  "README.md",
  "docs/procedures/web-run.md",
  "docs/held/example/record.md",
  "scripts/test-jobs.mjs",
  "scripts/plugin-version.mjs",
  "plugins/beads-ui/refresher/refresher.mjs",
  "plugins/beads-ui/test/hygiene.spec.ts",
  "apps/web/package.json",
  "packages/core/package.json",
];

function hook(id) {
  const block = readFileSync(join(ROOT, ".pre-commit-config.yaml"), "utf8")
    .split(/^ {6}- id: /m)
    .slice(1)
    .find((b) => b.startsWith(`${id}\n`));
  assert.ok(block, `no ${id} hook in .pre-commit-config.yaml`);
  return {
    stages: block.match(/^ {8}stages: \[(.*)\]$/m)?.[1],
    alwaysRun: block.match(/^ {8}always_run: (.*)$/m)?.[1],
    exclude: block.match(/^ {8}exclude: '(.*)'$/m)?.[1],
  };
}

for (const id of SCOPED) {
  test(`should run the ${id} pre-push hook only when a push changes a path the suites exercise`, () => {
    const { stages, alwaysRun, exclude } = hook(id);
    assert.equal(stages, "pre-push");
    assert.equal(alwaysRun, "false");
    assert.ok(exclude, `${id} declares no exclude`);
    const skipped = new RegExp(exclude);
    for (const path of TEMPLATE_ONLY) {
      assert.ok(skipped.test(path), `${path} should not trigger ${id}`);
    }
    for (const path of RUNS_THE_GATE) {
      assert.ok(!skipped.test(path), `${path} should trigger ${id}`);
    }
  });
}

test("should skip the same template-only paths in every scoped pre-push hook", () => {
  const excludes = new Set(SCOPED.map((id) => hook(id).exclude));
  assert.equal(excludes.size, 1);
});
