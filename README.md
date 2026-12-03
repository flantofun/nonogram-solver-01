# Nonogram solver

A deterministic nonogram (paint-by-numbers) solver written in TypeScript for
Node 22. It reads a set of instances from `/input/<id>/puzzle.txt` and writes
`/output/<id>/solution.txt` for each.

Method: exact per-line solving (forward/backward dynamic programming over
block placements) iterated with row/column propagation to a fixed point, then
probing (each unknown cell tried both ways; contradictions rule values out),
then depth-first search with probing at every node. All budgets are counted in
line solves, never the wall clock, so two executions write identical bytes.

Entry for make.fun's "Build the best nonogram solver, 2 December 2026" bounty.
