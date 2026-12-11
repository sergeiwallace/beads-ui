# Build the Beads UI mod

The [catalog declaration](catalog.json) covers the Beads UI entry in
[the marketplace](../.claude-plugin/marketplace.json). The compiler copies
Claude's native files with their original paths and uses the same portable
`core/src` files for the Pi binding. The parity gate compares the Claude tree
with Git object `e731e08e0c36820446a52c6aa874654bba90da05`.

From this checkout, using the compiler CLI from the harness package:

```sh
out=$(mktemp -d)
mod-translation-compiler build translation/catalog.json --catalog \
  --source-root "$PWD" --output "$out" --target claude
mod-translation-compiler build translation/catalog.json --catalog \
  --source-root "$PWD" --output "$out" --target pi --allow-incomplete
```

Append `--check` to verify a generated tree and receipt. Find the Pi package
under `$out/beads-ui/pi-development/current/pi`, with its receipt in the same
generation. The binding uses the existing Beads UI snapshot for the current
working directory. It exposes a read-only task list through `/show-beads-ui` and
`/bu` and reports when the snapshot is unavailable.

Pi load and terminal behavior are **UNVERIFIED**. Band behavior, configured
visibility, board, review, timeline, detail, comments, confirmed mutations and
full refusal parity remain pending. A paired build holds Beads UI's generation
while its capability profile lacks the required evidence.
