# Register Ring

Serve this directory over HTTP and open `index.html`. Fit either nearest with ties away from zero or truncation toward zero. Set the initial impulse to an integer from −8 through 8. Advance the actual sample clock and read the feedback register. The initial sample uses the impulse and further ticks receive zero. Each tick forms `4·input − 3·previous` in exact quarters, quantizes it, and makes that integer the next feedback state.

For a unit impulse the first state is +1 on both boards. Nearest then records −1, +1 and −1 along the zero-input run. Toward zero reaches 0 on its second tick. Clear Register is an independent operation between ticks. The next tick uses the cleared state and the earlier samples remain frozen. Four actual zeros in one era establish a quiet tail.

Listen or export single-channel 8 kHz PCM16. Each real tick has 80 identical samples with gain 2048. The native 26×4 clock PNG marks each input and output sign in rows 0 and 1. Row 2 marks a real clear at the column of the next tick. Green is positive, orange negative, lavender zero and gold a clear. Transparent original clock pixels await evidence. Save Trace keeps the exact field order, clock steps and clear history. Run `node --test` for the baseline checks plus the compensation and line-check suites.

## Dual-path cancellation work order

The `away` quantizer with a `+2` pulse produces the amplitude-2 alternating residual `+2, −2, +2` at clocks 1–3. The next shift must move this path to the opposite phase while keeping an amplitude-2 residual, using integer compensation on the original sampling clock. Clearing feedback and editing the WAV sign are forbidden; every compensation still passes through `4·input − 3·before` exact quarters, the same rounding and the register writeback.

The **Dual-path cancellation work order** panel enumerates every continuous correction segment from the current real stop under two daily-tightenable conditions:

- **Clock limit** `maxClocks` (this order: 4 correction clocks; a slot may send 0)
- **Peak limit** `maxPeak` (this order: `|c| ≤ 2` per clock)

Hard job conditions enforced by `src/correction.mjs`: compensation sum is 0; every register in the correction segment and in the two following zero-input witness clocks has `|r| ≤ 2`; the last correction clock lands exactly on `−r_original` at that same clock; the two real zero-input witnesses retain the inversion. Plans are filtered by the work-order dominance rule (fewer clocks with no higher peak, or lower peak with no more clocks); the non-dominated Pareto plans are listed and the bench adopts the fewest-clocks choice unless the operator picks the tradeoff alternative. A computed schedule is stored as plan metadata only — never in `log`/`samples` — and each compensation is recorded only when its real clock is advanced with **Walk next correction clock**. The original **Advance sample clock**, **Clear register**, **Listen**, clock/WAV/CSV/clip export, Save/Open trace and both original file checks are unchanged.

For the shipped order the workbench adopts **`[+1, −2, +1]` at clocks 4–6** (3 correction clocks, peak 2, sum 0):

| Clock | Actual input (comp) | Raw ×4 | Written register | Role |
|---|---|---|---|---|
| 1 | +2 pulse | 8 | +2 | actual first shift |
| 2 | 0 | −6 | −2 | actual first shift |
| 3 | 0 | +6 | +2 | stop / save-reopen point |
| 4 | +1 | −2 | −1 | correction 1 |
| 5 | −2 | −5 | −1 | correction 2 |
| 6 | +1 | +7 | +2 | last correction = inverted target at clock 6 |
| 7 | 0 | −6 | −2 | real zero-input witness 1 (`−r_orig(7)`) |
| 8 | 0 | +6 | +2 | real zero-input witness 2 (`−r_orig(8)`) |

The documented Pareto tradeoff is **`[+1, −1, +1, −1]`** (4 clocks, peak 1): it costs one more correction clock but lowers the per-clock peak from 2 to 1; its witnesses are clocks 8–9 and cancel an untouched `+2` board at local start 6. The three other 4-clock peak-2 sequences are dominated by `[+1, −2, +1]` and are excluded.

After the first compensation (clock 4) Save Trace and Open trace from the original bench restores the plan position (`1/3`, next comp −2) and the run continues on the same real clock numbering. Reopening the delivered record replays every logged tick including the `comp` markers and rejects forged writebacks.

## Handover package and receiving merge check

`node tools/handover.mjs all` (or the staged `npm run handover:staged`) reproduces the whole shift and writes `handover/`:

- `milestone-clock3-trace.json` / `.wav` / `.png` — first shift saved at clock 3.
- `milestone-after-first-comp.json` — save/reopen milestone after clock 4.
- `register-ring-handover.json` — the reopenable delivery record (actual walked ticks, work order, full candidate/selection record with correction and witness ranges).
- `register-ring-sender.wav` — original-spec mono 8 kHz PCM16, 80 frames/tick, gain 2048 (the delivered sound).
- `register-ring-clock.png` — the native 26×4 original clock diagram of the delivered walk.
- `receiver-original-clock8.wav` / `receiver-clock8.png` / `receiver-original-clock8-trace.json` — the receiving bench's independent same-spec `+2` no-intervention capture to clock 8 (equivalent to a second page).
- `plan-report.json`, `alternative-peak1-plan.json` — enumeration, dominance and tradeoff evidence.
- `verification.json` — upstream replay/WAV/PNG checks and the frame-wise merge matrix; `HANDOVER.md` is the handover note.

The **Receiving bench · frame-wise line merge** panel really parses the two WAV files, loads the sender record for the witness range, optionally re-checks the record WAV byte identity and the clock PNG pixels, then adds each of the 80 frames of the two sender witness blocks to the corresponding two local blocks. For the adopted plan the sender witnesses are clocks 7–8 (`−2, +2`): local start **7** against the independent clock-8 original (`+2, −2` at local 7–8) gives **all 160 frame sums exactly zero**; the prescribed off-by-one start **6** gives 160 nonzero frames (`±8192`). The merge is allowed only on the all-zero alignment after the upstream checks; a missing second local clock reports WAIT until both real clocks are captured. The same checker demonstrates the traded peak-1 plan zeroing at local start 6.

## Modules

- `src/clock.mjs` — mount/tick/clear; `tick(state,{type:'tick',comp:c})` for correction clocks; 24-tick cap.
- `src/quantizer.mjs` — exact-quarter rounding (`away` ties away, `toward`).
- `src/correction.mjs` — work-order normalization, exhaustive compliant-plan enumeration, dominance/Pareto selection, adoption and walk progress.
- `src/linecheck.mjs` — strict WAV/PCM parsing and frame-wise witness sum gate.
- `src/archive.mjs` — trace save/load/replay (schema `register-ring@1`, additive `workOrder`/`plan`), `openRecord` handover envelope support.
- `src/receipt.mjs`, `src/waveform.mjs`, `src/cycle.mjs` — original clock plate/PNG inspection, WAV export/byte inspection, tail characterization.
- `src/png.mjs` — Node-only dependency-free PNG encode/decode used by the handover tool and tests.
- `tools/handover.mjs` — staged or full handover execution and evidence generation.
