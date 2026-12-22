# Search by meaning (optional, local)

`find` and `ask` match words. When the question says "invoicing" and the code only
says "billing", first try `--terms`; if words keep missing, add vectors:

    node <skill folder>/scripts/ultraindex.mjs embed --out <index>

The first run downloads the engine's model once, checksummed, into the shared
machine cache; no API key, and later runs are offline. It writes `vectors.json`,
one vector per module, your prose included. Run it again after a build or after
writing entries: `check` warns when vectors are out of date.

From then on `find` and `ask` are hybrid: the header says `(hybrid)`, rows carry a
`semanticRank`, and a row with `score 0` was found by meaning alone. Rows marked
`via: term` or `via: graph` are context, not matches.

- `CODEINDEX_EMBED_ENDPOINT` uses an embedding server instead of the local model
  (`engine embed serve` prints how to start one). It wins over the model when set, and
  its vectors are not reproducible byte for byte.
- No model or server reachable: lexical results and a warning. Delete `vectors.json`
  to turn this off.
