# Browser two-page end-to-end evidence

These files were produced by a real Chromium (headless shell 1255, driven by
Playwright 1.65) opening the served `index.html` (`python3 -m http.server 8000`),
exercising the actual UI — no module calls substituted for clicks.

Script: `/tmp/e2e/ui_e2e.py` (outside the repo; the run result is captured here).
`e2e-result.json` records zero uncaught page errors and zero console errors.

## Page A — sender bench

1. Select `Nearest · ties away`, set pulse **+2**, Fit quantizer.
2. Advance the sample clock **3 real times** → header `Tick 3 · State +2`;
   receipt registers `2, -2, 2`.
3. Work-order inputs clock limit **4**, peak **2** → Compute compliant plan:
   5 candidate rows; the recommended radio is plan #1 `k4:+1 k5:-2 k6:+1`
   (`[+1,-2,+1]`, 3 clocks, peak 2).
4. Adopt selected plan; click **Walk next correction clock** once
   (clock 4, c=+1) → `Tick 4 · State -1`; progress `1/3`, next comp `-2`.
5. **Save trace** (`ui-after-first-comp.json`), reload the page, use the
   original **Open trace** entry on that file → header restored to
   `Tick 4 · State -1`, work-order inputs restored to 4/2, plan position
   `1/3` with next comp `-2` (genuine save → reopen → continue in the
   original bench).
6. Walk the remaining two planned corrections (clocks 5 c=−2 → r−1;
   clock 6 c=+1 → r+2, segment complete 3/3), then use the original
   **Advance sample clock** twice for the zero-input witnesses
   (clocks 7, 8 → r−2, r+2). Final receipt registers:
   `2,-2,2,-1,-1,2,-2,2`.
7. Exported from the UI: `ui-sender.wav` (8-clock original-spec WAV),
   `ui-sender-clock.png` (native 26×4 canvas export),
   `ui-final-record.json` (reopenable trace with work order + plan).
8. Original entries re-checked against the UI exports:
   **Check WAV** → `Original sample data verified.`;
   **Check clock PNG** → `Original clock evidence verified.`;
   Listen button loads the WAV player without errors.

## Page B — receiving/second page

A second browser page opened the same bench, same `away` quantizer and **+2**
pulse, with **no intervention**, advanced to clock 8
(`Tick 8 · State -2`; registers `2,-2,2,-2,2,-2,2,-2`), and exported
`ui-receiver-clock8.wav` + `ui-receiver-clock.png`.

## Receiving panel on Page A

The panel genuinely parsed the two downloaded WAVs and the opened record/PNG:

- Record replay + sender WAV byte check: **verified identical to recorded samples**.
- Sender clock PNG pixel check: **Original clock evidence verified.**
- With record-derived start **7** (`ui-final-record.json` witness range [7,8]):
  rows `k7↔local k7` 80/80 zero frames max|sum| 0 `ZERO SUM`;
  `k8↔local k8` 80/80 zero frames max|sum| 0 `ZERO SUM` →
  verdict **LINE MERGE ALLOWED**.
- **Use start 6** (off by one): both blocks 0/80 zero frames, max|sum| 8192,
  gates `MISMATCH` → **MERGE BLOCKED**, guidance to shift one clock and re-check.
- **Run 6 / 7 / record matrix**: `start 6: 160 nonzero frames; start 7:
  ZERO-SUM PASS`.

`page-a-receive.png` is the final receiving panel with this matrix visible;
`page-a-final.png` is the completed sender bench; `page-b-receiver.png` is the
untouched second page at clock 8.

Independent Node re-check of these browser downloads (`/tmp/e2e/crosscheck-ui.mjs`):
`ui-sender.wav` is 640 PCM frames, byte-matches `ui-final-record.json`;
against both `ui-receiver-clock8.wav` and the CLI-generated
`../receiver-original-clock8.wav`, start 7 is 160/160 zero and start 6 is
160/160 nonzero with max|sum| 8192.
