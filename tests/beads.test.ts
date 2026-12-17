import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  ASYNC_BEAD_PARTS,
  BEAD_PARTS,
  BEAD_RUN_OUT,
  BEAD_SLOW_FACTOR,
  BEAD_SPEED_MANUAL,
  MANUAL_BEAD_PARTS,
  advanceBead,
  beadCount,
  beadParts,
  beadPositionsForPhase,
  beadSpeed,
  beadStart,
  beadVisible,
  diamondPoints,
  wireTraffic,
} from '../src/core/beads.ts';

describe('traffic beads', () => {
  it('carries about one bead per 300 px, at least one', () => {
    assert.strictEqual(beadCount(0), 1);
    assert.strictEqual(beadCount(120), 1);
    assert.strictEqual(beadCount(600), 2);
    assert.strictEqual(beadCount(1000), 3);
  });

  it('gives a two-way wire a bead each way', () => {
    assert.strictEqual(beadCount(120, true), 2);
    assert.strictEqual(beadCount(1000, true), 3);
  });

  it('runs sync at 150 px/s and async at 105 px/s, scaled by latency', () => {
    assert.strictEqual(beadSpeed(false), 150);
    assert.strictEqual(beadSpeed(true), 105);
    assert.strictEqual(beadSpeed(false, 2), 75);
    assert.strictEqual(beadSpeed(false, 0), 150);
  });

  it('spreads beads evenly along the wire', () => {
    const starts = [0, 1, 2].map((i) => beadStart(i, 3, 900, 'e'));
    assert.ok(Math.abs(starts[1] - starts[0] - 300) < 1e-9);
    assert.ok(Math.abs(starts[2] - starts[1] - 300) < 1e-9);
  });

  it('advances by speed x time and wraps after the run-out', () => {
    assert.strictEqual(advanceBead(0, 150, 1000, 400), 150);
    const loop = 400 + BEAD_RUN_OUT;
    assert.ok(Math.abs(advanceBead(loop - 10, 150, 100, 400) - 5) < 1e-9);
  });

  it('hides a bead while it is past the end of the wire', () => {
    assert.strictEqual(beadVisible(399, 400), true);
    assert.strictEqual(beadVisible(420, 400), false);
  });

  it('preserves live px/s speed across wire configurations while looping seamlessly', () => {
    assert.deepStrictEqual(beadPositionsForPhase(1, { phase: 0, loopDurationMs: 1800 }), []);
    const loopDurationMs = 1800;
    const frames = 36;
    const dtSec = loopDurationMs / 1000 / frames;
    const cases = [
      { length: 300, twoWay: false, async: false, flowScale: 0.5, slow: false, id: 'fast' },
      { length: 300, twoWay: false, async: false, flowScale: 1, slow: false, id: 'sync' },
      { length: 300, twoWay: false, async: true, flowScale: 1, slow: false, id: 'async' },
      { length: 300, twoWay: false, async: false, flowScale: 2, slow: false, id: 'slow-lat' },
      { length: 300, twoWay: false, async: true, flowScale: 2, slow: true, id: 'degraded' },
      { length: 650, twoWay: true, async: false, flowScale: 1, slow: false, id: 'two-way' },
      { length: 120, twoWay: false, async: false, flowScale: 1, slow: false, id: 'short' },
    ];

    const observedSteps: number[] = [];
    for (const cfg of cases) {
      const atZero = beadPositionsForPhase(cfg.length, { ...cfg, phase: 0, loopDurationMs });
      const atOne = beadPositionsForPhase(cfg.length, { ...cfg, phase: 1, loopDurationMs });
      assert.strictEqual(atZero.length, atOne.length);
      for (let i = 0; i < atZero.length; i += 1) {
        assert.strictEqual(atZero[i].reverse, atOne[i].reverse);
        assert.ok(Math.abs(atZero[i].pos - atOne[i].pos) < 1e-9);
      }

      const step1 = beadPositionsForPhase(cfg.length, { ...cfg, phase: 1 / frames, loopDurationMs });
      const expectedStep =
        beadSpeed(cfg.async, cfg.flowScale) * (cfg.slow ? BEAD_SLOW_FACTOR : 1) * dtSec;
      const forward0 = atZero.find((b) => !b.reverse && b.pos + expectedStep <= cfg.length);
      assert.ok(forward0, `expected at least one forward bead to stay in-bounds on ${cfg.id}`);
      const moved = step1.find((b) => !b.reverse && Math.abs(b.pos - (forward0.pos + expectedStep)) < 1e-9);
      assert.ok(moved, `expected ${cfg.id} bead to advance by exact ${expectedStep}px`);
      observedSteps.push(moved.pos - forward0.pos);
    }

    // Distinct speeds on equal-length wires advance at strictly distinct px/frame rates:
    // fast (0.5x latency) > sync (1x) > async > slow-lat (2x) > degraded (async + 2x + slow factor).
    assert.ok(observedSteps[0] > observedSteps[1]);
    assert.ok(observedSteps[1] > observedSteps[2]);
    assert.ok(observedSteps[2] > observedSteps[3]);
    assert.ok(observedSteps[3] > observedSteps[4]);
    // Same speed on different wire lengths (300px vs 120px) moves at the exact same px/frame.
    assert.ok(Math.abs(observedSteps[1] - observedSteps[6]) < 1e-9);
  });

  it('uses solid comet dots for sync and discrete separated hollow rings for async', () => {
    const syncParts = beadParts(false);
    assert.strictEqual(syncParts, BEAD_PARTS);
    assert.ok(syncParts.every((p) => !p.ring));
    assert.ok(syncParts.some((p) => p.core));

    const asyncParts = beadParts(true);
    assert.strictEqual(asyncParts, ASYNC_BEAD_PARTS);
    assert.ok(asyncParts.length >= 2);
    assert.ok(asyncParts.every((p) => p.ring && !p.core));
    assert.notStrictEqual(asyncParts[0].back, asyncParts[1].back);
    assert.strictEqual(diamondPoints(10, 20, 5), '10.0,15.0 15.0,20.0 10.0,25.0 5.0,20.0');

    assert.strictEqual(beadSpeed('manual'), BEAD_SPEED_MANUAL);
    assert.strictEqual(beadCount(600, false, 'manual'), 1);
    const manualParts = beadParts('manual');
    assert.strictEqual(manualParts, MANUAL_BEAD_PARTS);
    assert.ok(manualParts.some((p) => p.halo) && manualParts.every((p) => !p.ring));
    const m0 = beadPositionsForPhase(300, { sync: 'manual', phase: 0, loopDurationMs: 1800 });
    const m1 = beadPositionsForPhase(300, { sync: 'manual', phase: 1 / 36, loopDurationMs: 1800 });
    const mEnd = beadPositionsForPhase(300, { sync: 'manual', phase: 1, loopDurationMs: 1800 });
    assert.strictEqual(m0.length, mEnd.length);
    assert.ok(Math.abs(m0[0].pos - mEnd[0].pos) < 1e-9);
    const expectedManualStep = BEAD_SPEED_MANUAL * (1.8 / 36);
    assert.ok(m1.some((b) => Math.abs(b.pos - (m0[0].pos + expectedManualStep)) < 1e-9));

    // Sparse wires never crowd beads on long slow/manual wires.
    const longManual = beadPositionsForPhase(600, { sync: 'manual', phase: 0, loopDurationMs: 1800 });
    assert.strictEqual(longManual.length, 1);
    assert.strictEqual(longManual[0].opacity, 1);
    const longManualEnd = beadPositionsForPhase(600, { sync: 'manual', phase: 1, loopDurationMs: 1800 });
    assert.ok(Math.abs(longManual[0].pos - longManualEnd[0].pos) < 1e-9);

    const slowManual = beadPositionsForPhase(600, { sync: 'manual', flowScale: 4, phase: 0, loopDurationMs: 1800 });
    const slowManualNext = beadPositionsForPhase(600, { sync: 'manual', flowScale: 4, phase: 1 / 36, loopDurationMs: 1800 });
    assert.strictEqual(slowManual.length, 1);
    assert.ok(Math.abs(slowManualNext[0].pos - slowManual[0].pos - (BEAD_SPEED_MANUAL / 4) * (1.8 / 36)) < 1e-9);

    const slowSync = beadPositionsForPhase(600, { sync: 'sync', flowScale: 4, phase: 0, loopDurationMs: 1800 });
    assert.strictEqual(slowSync.length, beadCount(600));
  });
});

describe('wire traffic under failures', () => {
  it('flows when nothing has happened to either end', () => {
    assert.strictEqual(wireTraffic(null, null), 'live');
  });

  it('carries nothing into or out of a failed component', () => {
    assert.strictEqual(wireTraffic('failed', null), 'cut');
    assert.strictEqual(wireTraffic(null, 'failed'), 'cut');
  });

  it('carries nothing to or from a component the failure cut off', () => {
    assert.strictEqual(wireTraffic('unreachable', 'unreachable'), 'cut');
    assert.strictEqual(wireTraffic('unreachable', null), 'cut');
    assert.strictEqual(wireTraffic('buffering', 'delayed'), 'cut');
  });

  it('keeps flowing through components that still serve', () => {
    for (const s of ['buffering', 'bypassed', 'rerouted', 'at-risk']) assert.strictEqual(wireTraffic(s, null), 'live', s);
    // A caller at risk still reaches its other dependencies; only its wire to the failed one is cut.
    assert.strictEqual(wireTraffic('at-risk', 'failed'), 'cut');
  });

  it('slows down at a degraded or slowed component', () => {
    assert.strictEqual(wireTraffic('degraded', null), 'slow');
    assert.strictEqual(wireTraffic(null, 'slowed'), 'slow');
    assert.strictEqual(wireTraffic('slowed', 'failed'), 'cut');
  });
});
