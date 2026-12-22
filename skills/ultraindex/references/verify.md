# Prove that each citation supports its claim

`check --answer` proves a citation points at a real line. This gate records, for
each claim, whether the cited lines support it. The judgement is yours; the commands
split the answer, keep the verdicts and refuse stale ones.

`UI` below is `node <skill folder>/scripts/ultraindex.mjs`. Start from an answer that
passes `UI check --answer <file> --repo <dir>`.

1. `UI verify --answer <file> --repo <dir> --complete` writes, next to the answer,
   `VERIFY.md` and the batch files it lists. Without `--complete` one
   `VERIFY.todo.json` holds at most 40 pairs (`--max-verify`): that is a sample, and
   must be called one.
2. Read each pair's excerpt, opening the file when it is cut or not enough. Try to
   refute the claim. Fill `verdict` and a one-line `note`:
   - `supported`: the lines establish the claim as written
   - `partial`: they establish part of it; counts as support
   - `unsupported`: they do not settle it
   - `refuted`: they contradict it

   In doubt, take the harsher one. Any other word is an error. Copy `claimId` as it
   is: it changes with the claim and its excerpt, so old verdicts are refused. Save
   the rows as an array or as `{ "pairs": [...] }`.
3. `UI verify --answer <file> --repo <dir> --complete --apply <file>[,<file>…]`
   fails when a claim has a `refuted` citation, or none that supports it, or when a
   pair of the worklist has no verdict: give every file at once.
4. `UI check --answer <file> --repo <dir> --semantic --complete` is the final gate. It
   reads the verdicts and the cited lines again, so it fails when the source, the
   answer or a verdict changed since. Then run steps 1 to 3 again.

A failed claim is corrected or removed from the answer, and the answer verified again.
Do not change a verdict to get a pass. Do not call an answer fully verified while
pairs are uncovered.

With subagents, `UI orchestrate --phase verify-answer --answer <file>` writes a
contract (`agents/refuter.md`). They return rows; you merge all of them before step 3,
because the citations of one claim can be in different batches.
