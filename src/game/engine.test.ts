import { describe, expect, it } from 'vitest';
import {
  applyTileAction,
  buyUpgrade,
  createInitialState,
  deserializeState,
  recomputeFlowPreview,
  serializeState,
  startFlood,
  stepSimulation,
} from './engine';
import { GRID_SIZE } from './types';

function fixedRng(val = 0.5): () => number {
  return () => val;
}

describe('Watt & Sog Simulation Engine', () => {
  it('initializes a 10x10 grid with computed flow preview', () => {
    const state = createInitialState(fixedRng(0.5));
    expect(state.grid).toHaveLength(GRID_SIZE);
    expect(state.grid[0]).toHaveLength(GRID_SIZE);
    expect(state.phase).toBe('ebb');
    expect(state.grid[9][0].predictedFlow).toBeGreaterThan(0);
  });

  it('digging lowers height, grants silt + shells, and amplifies flood flow in the trench', () => {
    const state = createInitialState(fixedRng(0.5));
    // Ensure target tile is empty & flat
    const tile = state.grid[7][4];
    tile.loot = 'none';
    tile.height = 0;
    recomputeFlowPreview(state);
    const flowBefore = tile.predictedFlow;

    const res = applyTileAction(state, 7, 4, 'dig', fixedRng(0.5));
    expect(res.changed).toBe(true);
    expect(tile.height).toBe(-1);
    expect(res.siltDelta).toBe(1);
    expect(res.shellsDelta).toBeGreaterThan(0);
    expect(tile.predictedFlow).toBeGreaterThan(flowBefore);
  });

  it('unanchored trap in a deep channel is marked atRisk and washed away during flood', () => {
    const state = createInitialState(fixedRng(0.5));
    state.shells = 100;
    state.currentEvent = 'storm';

    // Carve deep channel at (9,4) and (8,4)
    for (const r of [9, 8]) {
      state.grid[r][4].loot = 'none';
      state.grid[r][4].height = -3;
    }
    state.grid[7][4].loot = 'none';
    state.grid[7][4].height = -2;

    const placed = applyTileAction(state, 7, 4, 'trap', fixedRng(0.5));
    expect(placed.changed).toBe(true);
    expect(state.grid[7][4].atRisk).toBe(true);

    startFlood(state, false, fixedRng(0.5));
    expect(state.floodPlan?.trapsLost).toBeGreaterThanOrEqual(1);

    // Step simulation past flood duration
    for (let i = 0; i < 30; i++) {
      stepSimulation(state, 0.25, fixedRng(0.5));
    }
    expect(state.phase).toBe('ebb');
    expect(state.grid[7][4].structure).toBe('none');
  });

  it('anchor stake and seaward wall protect a trap in strong flow', () => {
    const state = createInitialState(fixedRng(0.5));
    state.shells = 200;
    state.currentEvent = 'spring';

    for (const r of [8, 7, 6]) {
      state.grid[r][3].loot = 'none';
      state.grid[r][3].height = 0;
    }
    state.grid[7][2].loot = 'none';
    state.grid[7][2].height = 0;

    // Place wall south of trap and anchor west of trap
    applyTileAction(state, 8, 3, 'wall', fixedRng(0.5));
    applyTileAction(state, 7, 2, 'anchor', fixedRng(0.5));
    applyTileAction(state, 7, 3, 'trap', fixedRng(0.5));

    expect(state.grid[7][3].stability).toBeGreaterThan(4);
    expect(state.grid[7][3].atRisk).toBe(false);

    startFlood(state, false, fixedRng(0.5));
    expect(state.floodPlan?.trapsSurvived).toBe(1);
    expect(state.floodPlan?.trapsLost).toBe(0);
  });

  it('upgrades spend pearls and increase ebb duration', () => {
    const state = createInitialState(fixedRng(0.5));
    state.pearls = 10;
    const baseDur = state.phaseDuration;
    const ok = buyUpgrade(state, 'clock');
    expect(ok).toBe(true);
    expect(state.upgrades.clock).toBe(1);
    expect(state.phaseDuration).toBe(baseDur + 4);
  });

  it('serializes and deserializes state cleanly', () => {
    const state = createInitialState(fixedRng(0.5));
    state.shells = 123;
    state.pearls = 7;
    const raw = serializeState(state);
    const restored = deserializeState(raw);
    expect(restored).not.toBeNull();
    expect(restored?.shells).toBe(123);
    expect(restored?.pearls).toBe(7);
    expect(restored?.grid).toHaveLength(GRID_SIZE);
  });
});
