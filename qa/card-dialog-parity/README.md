# Desktop card and retirement parity
Run `npm run build:client` first. With dependencies installed in an unchanged
checkout of original Poorup, run:

```sh
node qa/card-dialog-parity/check.mjs /path/to/original
```

Everything runs in disposable loopback rooms. The script compares a normal
cash-card draw for each deck and both confirmation states at 1920×1080 and
2560×1440. It proves Escape sends no retirement action and confirmation sends
one, seen by both seats. It does not cover effects that chain more movement.
Use `POORUP_QA_BROWSER` for an installed Chromium binary and
`POORUP_CARD_EVIDENCE` for the output directory.
