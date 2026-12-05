# Register Ring

Serve this directory over HTTP and open `index.html`. Fit either nearest with ties away from zero or truncation toward zero. Set the initial impulse to an integer from −8 through 8. Advance the actual sample clock and read the feedback register. The initial sample uses the impulse and further ticks receive zero. Each tick forms `4·input − 3·previous` in exact quarters, quantizes it, and makes that integer the next feedback state.

For a unit impulse the first state is +1 on both boards. Nearest then records −1, +1 and −1 along the zero-input run. Toward zero reaches 0 on its second tick. Clear Register is an independent operation between ticks. The next tick uses the cleared state and the earlier samples remain frozen. Four actual zeros in one era establish a quiet tail.

Listen or export single-channel 8 kHz PCM16. Each real tick has 80 identical samples with gain 2048. The native 26×4 clock PNG marks each input and output sign in rows 0 and 1. Row 2 marks a real clear at the column of the next tick. Green is positive, orange negative, lavender zero and gold a clear. Transparent original clock pixels await evidence. Save Trace keeps the exact field order, clock steps and clear history. Run `node --test` for the baseline checks.

## Successor shift work order

The successor only receives the old shift's first sample (pulse +1, first input 1; every physical input after the first tick is 0, feedback −3/4). Choosing a use or predicting a tail never replaces the actual fit, sampling and signing: open an order with a real board, advance the real clock, and sign only when real evidence certifies the ticket. `node tools/run-shift.mjs` runs the whole shift and writes its artifacts under `out/`.

- **Fault-sound ticket (fidelity loop).** The unrounded value stays the exact quarter `4x−3s`; only an integer register update becomes the next feedback and output. On the nearest (ties away) board the real response is `+1, −1, +1`. A period 2 is recognised only when the same signed state returns on the third real clock — two samples never certify it.
- **Quiet ticket, natural.** On the truncation board the real response is `+1, 0, 0` and it never self-rings; four consecutive real zeros certify a natural quiet tail.
- **Quiet ticket, cleared.** Issue a real clear after actual tick 3 and before tick 4; the clear genuinely changes feedback (the next tick's prior register is 0), then observe at least four post-clear real zeros. The clear is evidence on clock row 2, not a mute overlay.
- **Refused or held tickets.** A cleared era with no clear in the log, three post-clear zeros only, a nearest board filed silent without a clear clock, or an order with too few source records cannot be signed. Those return `rejected` or `pending`.
- **Reopening.** A signed order reopens at its original clock (for example clock 3) with the signed register intact and can continue down either road; already emitted sound is never recreated, later ticks are appended. A 32-bit FNV-1a fingerprint over the exact trace bytes rejects altered registers or mismatched labels.

## Receiver originals

The receiver can independently load either original from a shift.

1. **WAV.** Legacy export is the plain 44-byte PCM16 file with no custom chunk. Shift export inserts one custom-named RIFF chunk (`rrng`, 16 bytes) before `data`, holding the four-byte shift id and the actual work-order tick range; PCM order and levels are byte-identical. The receiver walks real RIFF chunks, re-reads the signed samples in time order, requires 80 frames per tick and integer-register levels (×2048), and classifies the ticket from PCM alone: signed period-2 return → fault, four real zero tails → quiet, otherwise pending. A sign-flipped stream, the other real assembly, another shift's id, a missing shift chunk where one is required, or a truncated/non-2048 stream is rejected.
2. **Clock PNG.** Still 26×4: row 0 is input, row 1 the signed output, row 2 the column of the tick after a real clear. The last four columns of the final row may carry the same shift's four-byte id as four grayscale pixels. Transparent id or evidence pixels are reported as pending and are never read as zero. A plate that hides a real clear, carries another shift's id, or disagrees in ink is rejected.

Quick diagnosis preserves the genuine fault sound; a quiet ticket's real evidence always states whether the tail decayed naturally or exactly when the register was cleared. The same signed order can be reopened and re-checked at any time.
