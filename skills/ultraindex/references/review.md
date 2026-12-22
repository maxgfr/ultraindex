# Review a branch, a PR or staged changes

`UI` below is `node <skill folder>/scripts/ultraindex.mjs`.

1. `UI build --repo <dir>` first. `delta` maps diff lines onto indexed symbols and
   exits 1 when a changed file moved since the build.
2. `UI delta --json --base origin/main` compares with the merge-base, so commits
   already on the base are not counted. `--staged` reviews the index against HEAD.
   Without `--base`: `origin/HEAD`, then `origin/main`, `origin/master`, `main`,
   `master`. An empty diff exits 0 with empty lists: nothing to review.
3. Read the changes, riskiest first. `changes[].symbols` gives the exact lines.
   `unindexed` lists changed files the index does not hold: read them yourself.
4. Write the findings, each citing `[file:line]`, and run
   `UI check --answer <file> --repo <dir>`.

The score ranks structure, not correctness: LOW means few things depend on it, not
that it is right. History (churn, authorship) is not considered.

| Reason | Look at |
|---|---|
| `exported symbol X changed` | `symbols "X"`: its `called` sites can break; `mentioned by name` files only share the name |
| `pagerank pNN hub`, `N dependent files across M modules` | `impact <file>`; `delta` itself looks 2 hops deep unless `--depth` says more |
| `no test covers this module` | ask for a test, or check the behaviour by hand |
| `cross-community edge to Y (surprising)` | one of the only links between two subsystems: is it meant? |
| `dangling import "…" in <file>` | probably broken by this diff: confirm and report |
