# Register Ring

Serve this directory over HTTP and open `index.html`. Fit either nearest with ties away from zero or truncation toward zero. Set the initial impulse to an integer from −8 through 8. Advance the actual sample clock and read the feedback register. The initial sample uses the impulse and further ticks receive zero. Each tick forms `4·input − 3·previous` in exact quarters, quantizes it, and makes that integer the next feedback state.

For a unit impulse the first state is +1 on both boards. Nearest then records −1, +1 and −1 along the zero-input run. Toward zero reaches 0 on its second tick. Clear Register is an independent operation between ticks. The next tick uses the cleared state and the earlier samples remain frozen. Four actual zeros in one era establish a quiet tail.

Listen or export single-channel 8 kHz PCM16. Each real tick has 80 identical samples with gain 2048. The native 26×4 clock PNG marks each input and output sign in rows 0 and 1. Row 2 marks a real clear at the column of the next tick. Green is positive, orange negative, lavender zero and gold a clear. Transparent original clock pixels await evidence. Save Trace keeps the exact field order, clock steps and clear history. Run `node --test` for the baseline checks.
