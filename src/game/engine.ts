import {
  Directive,
  FloodTileOutcome,
  GameState,
  GRID_SIZE,
  LootType,
  MAX_HEIGHT,
  MIN_HEIGHT,
  StructureType,
  TideEventDef,
  TideEventId,
  Tile,
  ToolId,
  UpgradeDef,
  UpgradeId,
} from './types';

export const TIDE_EVENTS: Record<TideEventId, TideEventDef> = {
  neap: {
    id: 'neap',
    name: 'Nippflut',
    shortDesc: 'Ruhige Strömung, sicheres Bauen und sanfte Ablagerung.',
    flowMultiplier: 0.78,
    lootMultiplier: 0.9,
    erosionChance: 0.12,
    accentColor: '#2A7B6F',
  },
  brisk: {
    id: 'brisk',
    name: 'Frische Brise',
    shortDesc: 'Ausgeglichene Tide, extra Treibgut in mittleren Rinnen.',
    flowMultiplier: 1.15,
    lootMultiplier: 1.1,
    erosionChance: 0.25,
    accentColor: '#246A82',
  },
  spring: {
    id: 'spring',
    name: 'Springflut',
    shortDesc: '+55% Strömung und +75% Fang – ungesicherte Reusen droht der Sog.',
    flowMultiplier: 1.65,
    lootMultiplier: 1.75,
    erosionChance: 0.45,
    accentColor: '#D95D39',
  },
  amber_drift: {
    id: 'amber_drift',
    name: 'Bernstein-Drift',
    shortDesc: 'Schwere Strömung spült Bernstein auf mittlere Bänke.',
    flowMultiplier: 1.3,
    lootMultiplier: 1.3,
    erosionChance: 0.3,
    accentColor: '#B87A14',
  },
  storm: {
    id: 'storm',
    name: 'Sturmflut',
    shortDesc: 'Brutaler Sog von Süden – Dämme nötig, Relikte am Hochufer!',
    flowMultiplier: 2.15,
    lootMultiplier: 2.0,
    erosionChance: 0.65,
    accentColor: '#B9382C',
  },
  glow: {
    id: 'glow',
    name: 'Leucht-Tide',
    shortDesc: 'Nacht-Biolumineszenz: Tiefe Gruben (-2 bis -4) liefern Perlen.',
    flowMultiplier: 1.4,
    lootMultiplier: 1.35,
    erosionChance: 0.35,
    accentColor: '#1E7E8C',
  },
};

export const STRUCTURE_COSTS: Record<Exclude<StructureType, 'none'>, number> = {
  trap: 12,
  wall: 18,
  anchor: 24,
  siphon: 40,
};

export const STRUCTURE_LABELS: Record<Exclude<StructureType, 'none'>, string> = {
  trap: 'Reuse',
  wall: 'Damm',
  anchor: 'Anker',
  siphon: 'Sog-Pumpe',
};

export const UPGRADE_DEFS: UpgradeDef[] = [
  {
    id: 'spade',
    name: 'Stahlspaten',
    desc: '+25% Grab-Ertrag & höhere Relikt-Chance.',
    baseCostPearls: 3,
    costStepPearls: 3,
    maxLevel: 8,
  },
  {
    id: 'piles',
    name: 'Tiefe Pfähle',
    desc: '+1 Stabilität für alle Reusen, Dämme und Pumpen.',
    baseCostPearls: 4,
    costStepPearls: 4,
    maxLevel: 5,
  },
  {
    id: 'clock',
    name: 'Gezeiten-Uhr',
    desc: '+4 Sekunden Ebbe-Bauzeit pro Stufe.',
    baseCostPearls: 3,
    costStepPearls: 3,
    maxLevel: 5,
  },
  {
    id: 'seawall',
    name: 'Küstenschutz',
    desc: 'Dämme schützen auch diagonal & heilen Erosion.',
    baseCostPearls: 5,
    costStepPearls: 5,
    maxLevel: 4,
  },
  {
    id: 'nets',
    name: 'Goldenes Netz',
    desc: '+30% Ertrag für Reusen und Sog-Pumpen.',
    baseCostPearls: 4,
    costStepPearls: 4,
    maxLevel: 8,
  },
  {
    id: 'sonar',
    name: 'Watt-Kompass',
    desc: 'Mehr Bernstein & Relikte nach jeder Flut.',
    baseCostPearls: 5,
    costStepPearls: 4,
    maxLevel: 6,
  },
];

export const BASE_EBB_SECONDS = 20;
export const FLOOD_SECONDS = 5.5;

const ORTHO_DIRS = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
] as const;

export function getUpgradeCost(def: UpgradeDef, currentLevel: number): number {
  return def.baseCostPearls + currentLevel * def.costStepPearls;
}

export function getEbbDuration(upgrades: Record<UpgradeId, number>): number {
  return BASE_EBB_SECONDS + upgrades.clock * 4;
}

export function getProsperityMultiplier(tideNumber: number): number {
  const milestones = Math.floor(Math.max(0, tideNumber - 1) / 5);
  return 1 + milestones * 0.12;
}

export function createInitialGrid(rng: () => number = Math.random): Tile[][] {
  const grid: Tile[][] = [];
  for (let r = 0; r < GRID_SIZE; r++) {
    const row: Tile[] = [];
    for (let c = 0; c < GRID_SIZE; c++) {
      // Gentle coastal slope: higher at top (r=0), lower toward sea (r=9)
      const slopeBias = r <= 2 ? 1 : r >= 8 ? -1 : 0;
      const jitter = rng() < 0.28 ? -1 : rng() > 0.72 ? 1 : 0;
      const height = clampHeight(slopeBias + jitter);
      let loot: LootType = 'none';
      if (rng() < 0.24) {
        loot = height < 0 ? 'scrap' : 'clam';
      }
      row.push({
        row: r,
        col: c,
        height,
        structure: 'none',
        loot,
        predictedFlow: 0,
        stability: 0,
        atRisk: false,
      });
    }
    grid.push(row);
  }
  return grid;
}

export function createDirective(tideNumber: number, rng: () => number = Math.random): Directive {
  const tier = 1 + Math.floor(tideNumber / 3);
  const pool: Array<() => Directive> = [
    () => ({
      kind: 'collect_shells',
      label: `Sammle ${25 * tier} Muscheln durch Graben oder Fänge`,
      target: 25 * tier,
      progress: 0,
      rewardPearls: 2 + Math.floor(tier / 2),
      rewardShells: 15 * tier,
    }),
    () => ({
      kind: 'survive_traps',
      label: `Bringe ${Math.min(6, 2 + Math.floor(tier / 2))} Reusen heil durch eine Flut`,
      target: Math.min(6, 2 + Math.floor(tier / 2)),
      progress: 0,
      rewardPearls: 3,
      rewardShells: 20 * tier,
    }),
    () => ({
      kind: 'deep_digs',
      label: `Grabe ${Math.min(8, 2 + tier)} Gruben auf Tiefe -2 oder tiefer`,
      target: Math.min(8, 2 + tier),
      progress: 0,
      rewardPearls: 3,
      rewardShells: 18 * tier,
    }),
    () => ({
      kind: 'build_walls',
      label: `Errichte ${Math.min(4, 1 + Math.floor(tier / 2))} neue Dämme gegen den Sog`,
      target: Math.min(4, 1 + Math.floor(tier / 2)),
      progress: 0,
      rewardPearls: 2 + Math.floor(tier / 2),
      rewardShells: 20 * tier,
    }),
    () => ({
      kind: 'siphon_pearls',
      label: `Ernte ${Math.min(6, 1 + Math.floor(tier / 2))} Perlen (Gruben, Bernstein, Pumpen)`,
      target: Math.min(6, 1 + Math.floor(tier / 2)),
      progress: 0,
      rewardPearls: 4,
      rewardShells: 25 * tier,
    }),
  ];
  const idx = Math.floor(rng() * pool.length);
  return pool[idx]();
}

export function createInitialState(rng: () => number = Math.random): GameState {
  const upgrades: Record<UpgradeId, number> = {
    spade: 0,
    piles: 0,
    clock: 0,
    seawall: 0,
    nets: 0,
    sonar: 0,
  };
  const state: GameState = {
    grid: createInitialGrid(rng),
    shells: 32,
    silt: 4,
    pearls: 0,
    tideNumber: 1,
    phase: 'ebb',
    phaseTimer: BASE_EBB_SECONDS,
    phaseDuration: BASE_EBB_SECONDS,
    selectedTool: 'dig',
    currentEvent: 'brisk',
    nextEvent: 'spring',
    upgrades,
    directive: createDirective(1, rng),
    floodPlan: null,
    floodProgress: 0,
    stats: {
      totalTides: 0,
      totalShellsEarned: 0,
      totalPearlsEarned: 0,
      directivesCompleted: 0,
      trapsLostTotal: 0,
      deepestDigReached: 0,
    },
    lastSummary: 'Ebbe! Grabe im Schlick, sammle Muscheln und sichere deine Reusen.',
    muted: false,
  };
  recomputeFlowPreview(state);
  return state;
}

export function clampHeight(h: number): number {
  return Math.max(MIN_HEIGHT, Math.min(MAX_HEIGHT, Math.round(h)));
}

export function pickNextTideEvent(tideNumber: number, current: TideEventId, rng: () => number = Math.random): TideEventId {
  // Early tides follow a gentle onboarding curve before opening full variety
  if (tideNumber === 1) return 'spring';
  if (tideNumber === 2) return 'amber_drift';
  if (tideNumber === 3) return 'glow';
  if (tideNumber === 4) return 'storm';

  const candidates: TideEventId[] = ['neap', 'brisk', 'spring', 'amber_drift', 'storm', 'glow'];
  const filtered = candidates.filter((id) => id !== current);
  return filtered[Math.floor(rng() * filtered.length)];
}

/**
 * Computes flow and structural stability across all tiles for a given TideEvent.
 * Water surges northward from row 9 (sea) toward row 0 (upper bank).
 * Deeper pits amplify local suction; walls & high banks dampen flow behind them.
 */
export function recomputeFlowPreview(state: GameState, eventOverride?: TideEventId): void {
  const eventId = eventOverride ?? state.currentEvent;
  const event = TIDE_EVENTS[eventId];
  const grid = state.grid;

  const flowGrid: number[][] = Array.from({ length: GRID_SIZE }, () => Array(GRID_SIZE).fill(0));

  for (let r = GRID_SIZE - 1; r >= 0; r--) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const tile = grid[r][c];
      let incoming = 0;

      if (r === GRID_SIZE - 1) {
        incoming = 0.85 * event.flowMultiplier;
      } else {
        const southTile = grid[r + 1][c];
        let southFlow = flowGrid[r + 1][c];
        if (southTile.structure === 'wall') {
          southFlow = Math.max(0.15, southFlow - 1.35);
        }
        incoming = southFlow * 0.88;

        // Lateral suction bleed from lower adjacent south-diagonals
        for (const dc of [-1, 1]) {
          const nc = c + dc;
          if (nc >= 0 && nc < GRID_SIZE) {
            const diag = grid[r + 1][nc];
            if (diag.structure !== 'wall' && tile.height < diag.height) {
              incoming += flowGrid[r + 1][nc] * 0.16;
            }
          }
        }
      }

      // Depth amplifies vortex/suction; elevated banks dampen it
      const depthBoost = tile.height < 0 ? Math.abs(tile.height) * 0.58 : -tile.height * 0.32;
      let localFlow = Math.max(0.1, incoming + depthBoost * event.flowMultiplier * 0.72);

      // Wall reduces flow on its own tile as well
      if (tile.structure === 'wall') {
        localFlow = Math.max(0.1, localFlow - 0.9);
      }

      // Coastal defense upgrade: diagonal neighbors behind a wall get extra shelter
      if (state.upgrades.seawall > 0 && r < GRID_SIZE - 1) {
        let diagWallCount = 0;
        for (const dc of [-1, 1]) {
          const nc = c + dc;
          if (nc >= 0 && nc < GRID_SIZE && grid[r + 1][nc].structure === 'wall') {
            diagWallCount++;
          }
        }
        if (diagWallCount > 0) {
          localFlow = Math.max(0.1, localFlow - diagWallCount * 0.35 * state.upgrades.seawall);
        }
      }

      flowGrid[r][c] = Math.min(5.5, Number(localFlow.toFixed(2)));
    }
  }

  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const tile = grid[r][c];
      tile.predictedFlow = flowGrid[r][c];
      tile.stability = computeTileStability(grid, r, c, state.upgrades);
      tile.atRisk =
        (tile.structure === 'trap' || tile.structure === 'siphon') &&
        tile.predictedFlow > tile.stability;
    }
  }
}

export function computeTileStability(
  grid: Tile[][],
  row: number,
  col: number,
  upgrades: Record<UpgradeId, number>,
): number {
  const tile = grid[row][col];
  if (tile.structure === 'none') return 0;
  if (tile.structure === 'anchor') return 99;

  let base = 1.1;
  if (tile.structure === 'wall') base = 3.2;
  if (tile.structure === 'siphon') base = 3.4;

  base += upgrades.piles * 0.85;

  // Check orthogonal neighbors for Anchor (+2.2) and seaward Wall (+1.0)
  for (const [dr, dc] of ORTHO_DIRS) {
    const nr = row + dr;
    const nc = col + dc;
    if (nr >= 0 && nr < GRID_SIZE && nc >= 0 && nc < GRID_SIZE) {
      const neighbor = grid[nr][nc];
      if (neighbor.structure === 'anchor') {
        base += 2.2;
      }
      if (dr === 1 && neighbor.structure === 'wall') {
        base += 1.0;
      }
    }
  }

  // Higher ground adds stability; deep pit weakens footing slightly
  if (tile.height > 0) base += tile.height * 0.25;
  if (tile.height < -1) base -= 0.25;

  return Number(Math.max(0.5, base).toFixed(2));
}

export interface TileActionResult {
  changed: boolean;
  shellsDelta: number;
  pearlsDelta: number;
  siltDelta: number;
  message?: string;
  popupText?: string;
  popupTone?: 'good' | 'pearl' | 'warn' | 'silt';
  sound?: 'dig' | 'fill' | 'loot' | 'build' | 'error';
  directiveCompleted?: boolean;
}

export function applyTileAction(
  state: GameState,
  row: number,
  col: number,
  toolOverride?: ToolId,
  rng: () => number = Math.random,
): TileActionResult {
  if (state.phase !== 'ebb') {
    return { changed: false, shellsDelta: 0, pearlsDelta: 0, siltDelta: 0 };
  }
  const tile = state.grid[row]?.[col];
  if (!tile) return { changed: false, shellsDelta: 0, pearlsDelta: 0, siltDelta: 0 };

  const tool = toolOverride ?? state.selectedTool;

  // Collecting visible loot always takes priority when clicking with dig/fill/demolish
  if (tile.loot !== 'none' && (tool === 'dig' || tool === 'fill' || tool === 'demolish')) {
    return collectTileLoot(state, tile);
  }

  switch (tool) {
    case 'dig': {
      if (tile.structure !== 'none') {
        return {
          changed: false,
          shellsDelta: 0,
          pearlsDelta: 0,
          siltDelta: 0,
          message: 'Feld ist bebaut – erst abreißen oder anderes Feld wählen.',
          sound: 'error',
        };
      }
      if (tile.height <= MIN_HEIGHT) {
        return {
          changed: false,
          shellsDelta: 0,
          pearlsDelta: 0,
          siltDelta: 0,
          message: 'Maximale Grabtiefe (-4) erreicht.',
          sound: 'error',
        };
      }
      tile.height = clampHeight(tile.height - 1);
      state.silt += 1;
      state.stats.deepestDigReached = Math.min(state.stats.deepestDigReached, tile.height);

      const { shells, pearls, label } = rollDigReward(state, tile.height, rng);
      state.shells += shells;
      state.pearls += pearls;
      state.stats.totalShellsEarned += shells;
      state.stats.totalPearlsEarned += pearls;

      let dirCompleted = false;
      if (shells > 0) dirCompleted = advanceDirective(state, 'collect_shells', shells) || dirCompleted;
      if (pearls > 0) dirCompleted = advanceDirective(state, 'siphon_pearls', pearls) || dirCompleted;
      if (tile.height <= -2) dirCompleted = advanceDirective(state, 'deep_digs', 1) || dirCompleted;

      recomputeFlowPreview(state);

      const popupText = pearls > 0 ? `+${shells}M +${pearls}P` : label ? `${label} +${shells}` : `+${shells}M +1S`;
      return {
        changed: true,
        shellsDelta: shells,
        pearlsDelta: pearls,
        siltDelta: 1,
        popupText,
        popupTone: pearls > 0 ? 'pearl' : 'good',
        sound: 'dig',
        directiveCompleted: dirCompleted,
      };
    }

    case 'fill': {
      if (tile.height >= MAX_HEIGHT) {
        return {
          changed: false,
          shellsDelta: 0,
          pearlsDelta: 0,
          siltDelta: 0,
          message: 'Maximale Höhe (+4) erreicht.',
          sound: 'error',
        };
      }
      if (state.silt < 1) {
        return {
          changed: false,
          shellsDelta: 0,
          pearlsDelta: 0,
          siltDelta: 0,
          message: 'Kein Schlick übrig – grabe zuerst ein Feld auf!',
          sound: 'error',
        };
      }
      state.silt -= 1;
      tile.height = clampHeight(tile.height + 1);
      recomputeFlowPreview(state);
      return {
        changed: true,
        shellsDelta: 0,
        pearlsDelta: 0,
        siltDelta: -1,
        popupText: `Höhe ${tile.height > 0 ? `+${tile.height}` : tile.height}`,
        popupTone: 'silt',
        sound: 'fill',
      };
    }

    case 'trap':
    case 'wall':
    case 'anchor':
    case 'siphon': {
      if (tile.loot !== 'none') {
        collectTileLoot(state, tile);
      }
      if (tile.structure !== 'none') {
        return {
          changed: false,
          shellsDelta: 0,
          pearlsDelta: 0,
          siltDelta: 0,
          message: 'Hier steht bereits eine Struktur.',
          sound: 'error',
        };
      }
      const cost = STRUCTURE_COSTS[tool];
      if (state.shells < cost) {
        return {
          changed: false,
          shellsDelta: 0,
          pearlsDelta: 0,
          siltDelta: 0,
          message: `${cost} Muscheln benötigt (du hast ${state.shells}).`,
          sound: 'error',
        };
      }
      state.shells -= cost;
      tile.structure = tool;
      recomputeFlowPreview(state);

      let dirCompleted = false;
      if (tool === 'wall') {
        dirCompleted = advanceDirective(state, 'build_walls', 1);
      }

      return {
        changed: true,
        shellsDelta: -cost,
        pearlsDelta: 0,
        siltDelta: 0,
        popupText: tile.atRisk ? `${STRUCTURE_LABELS[tool]} (!)` : STRUCTURE_LABELS[tool],
        popupTone: tile.atRisk ? 'warn' : 'good',
        sound: 'build',
        directiveCompleted: dirCompleted,
      };
    }

    case 'demolish': {
      if (tile.structure === 'none') {
        return { changed: false, shellsDelta: 0, pearlsDelta: 0, siltDelta: 0 };
      }
      const refund = Math.floor(STRUCTURE_COSTS[tile.structure] * 0.5);
      tile.structure = 'none';
      state.shells += refund;
      recomputeFlowPreview(state);
      return {
        changed: true,
        shellsDelta: refund,
        pearlsDelta: 0,
        siltDelta: 0,
        popupText: `+${refund}M`,
        popupTone: 'silt',
        sound: 'fill',
      };
    }
  }
}

function collectTileLoot(state: GameState, tile: Tile): TileActionResult {
  const loot = tile.loot;
  if (loot === 'none') {
    return { changed: false, shellsDelta: 0, pearlsDelta: 0, siltDelta: 0 };
  }
  const mult = getProsperityMultiplier(state.tideNumber);
  let shells = 0;
  let pearls = 0;
  let silt = 0;

  switch (loot) {
    case 'clam':
      shells = Math.round(4 * mult);
      break;
    case 'scrap':
      shells = Math.round(7 * mult);
      silt = 1;
      break;
    case 'amber':
      shells = Math.round(12 * mult);
      pearls = 1;
      break;
    case 'relic':
      shells = Math.round(22 * mult);
      pearls = 3;
      break;
    case 'glow':
      shells = Math.round(8 * mult);
      pearls = 2;
      break;
  }

  tile.loot = 'none';
  state.shells += shells;
  state.pearls += pearls;
  state.silt += silt;
  state.stats.totalShellsEarned += shells;
  state.stats.totalPearlsEarned += pearls;

  let dirCompleted = advanceDirective(state, 'collect_shells', shells);
  if (pearls > 0) {
    dirCompleted = advanceDirective(state, 'siphon_pearls', pearls) || dirCompleted;
  }

  return {
    changed: true,
    shellsDelta: shells,
    pearlsDelta: pearls,
    siltDelta: silt,
    popupText: pearls > 0 ? `+${shells}M +${pearls}P` : `+${shells}M`,
    popupTone: pearls > 0 ? 'pearl' : 'good',
    sound: 'loot',
    directiveCompleted: dirCompleted,
  };
}

function rollDigReward(
  state: GameState,
  depth: number,
  rng: () => number,
): { shells: number; pearls: number; label: string } {
  const spadeMult = 1 + state.upgrades.spade * 0.25;
  const prosperity = getProsperityMultiplier(state.tideNumber);
  const absDepth = Math.max(0, -depth);

  const baseShells = Math.round((2 + absDepth * 2.5 + rng() * 2) * spadeMult * prosperity);
  let pearls = 0;
  let label = '';

  const relicChance = Math.min(0.45, absDepth * 0.06 + state.upgrades.spade * 0.03);
  if (depth <= -2 && rng() < relicChance) {
    pearls = depth <= -3 ? 2 : 1;
    label = 'Relikt!';
  } else if (depth <= -1 && rng() < 0.14 + state.upgrades.sonar * 0.03) {
    pearls = 1;
    label = 'Bernstein!';
  }

  return { shells: baseShells, pearls, label };
}

export function advanceDirective(state: GameState, kind: Directive['kind'], amount: number): boolean {
  if (state.directive.kind !== kind || amount <= 0) return false;
  state.directive.progress = Math.min(state.directive.target, state.directive.progress + amount);
  if (state.directive.progress >= state.directive.target) {
    state.pearls += state.directive.rewardPearls;
    state.shells += state.directive.rewardShells;
    state.stats.totalPearlsEarned += state.directive.rewardPearls;
    state.stats.totalShellsEarned += state.directive.rewardShells;
    state.stats.directivesCompleted += 1;
    state.lastSummary = `Auftrag erfüllt! +${state.directive.rewardPearls} Perlen, +${state.directive.rewardShells} Muscheln.`;
    state.directive = createDirective(state.tideNumber + 1);
    return true;
  }
  return false;
}

export function buyUpgrade(state: GameState, id: UpgradeId): boolean {
  const def = UPGRADE_DEFS.find((u) => u.id === id);
  if (!def) return false;
  const level = state.upgrades[id];
  if (level >= def.maxLevel) return false;
  const cost = getUpgradeCost(def, level);
  if (state.pearls < cost) return false;

  state.pearls -= cost;
  state.upgrades[id] = level + 1;

  if (id === 'clock' && state.phase === 'ebb') {
    state.phaseDuration = getEbbDuration(state.upgrades);
    state.phaseTimer = Math.min(state.phaseDuration, state.phaseTimer + 4);
  }
  recomputeFlowPreview(state);
  return true;
}

/**
 * Transitions from Ebb to Flood, computing exact row-by-row outcomes cleanly.
 */
export function startFlood(state: GameState, earlyCall = false, rng: () => number = Math.random): void {
  if (state.phase === 'flood') return;

  recomputeFlowPreview(state, state.currentEvent);
  const event = TIDE_EVENTS[state.currentEvent];
  const netMult = 1 + state.upgrades.nets * 0.3;
  const prosperity = getProsperityMultiplier(state.tideNumber);
  const earlyBonus = earlyCall ? 1.15 : 1.0;

  const outcomes: FloodTileOutcome[] = [];
  let totalShells = 0;
  let totalPearls = 0;
  let totalSilt = 0;
  let trapsLost = 0;
  let trapsSurvived = 0;
  let siphonPearls = 0;

  for (let r = GRID_SIZE - 1; r >= 0; r--) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const tile = state.grid[r][c];
      const flow = tile.predictedFlow;
      const stability = tile.stability;

      let shellsGained = 0;
      let pearlsGained = 0;
      let siltGained = 0;
      let washedAway = false;
      let eroded = false;
      let deposited = false;
      let heightDelta = 0;
      let newLoot: LootType = tile.loot;

      // Structure resolution
      if (tile.structure === 'trap') {
        if (flow > stability) {
          washedAway = true;
          trapsLost++;
        } else {
          trapsSurvived++;
          const flowQuality = flow >= 1.2 && flow <= 3.0 ? 1.45 : 1.0;
          shellsGained = Math.round(9 * event.lootMultiplier * netMult * prosperity * flowQuality * earlyBonus);
          if (flow >= 2.0 && rng() < 0.28 + state.upgrades.sonar * 0.04) {
            pearlsGained = 1;
          }
        }
      } else if (tile.structure === 'siphon') {
        if (flow > stability) {
          washedAway = true;
        } else {
          const highFlow = flow >= 1.8;
          shellsGained = Math.round((highFlow ? 12 : 6) * netMult * prosperity * earlyBonus);
          pearlsGained = highFlow ? 1 + (flow >= 2.8 ? 1 : 0) : rng() < 0.35 ? 1 : 0;
          siltGained = 1;
          siphonPearls += pearlsGained;
        }
      } else if (tile.structure === 'anchor') {
        if (flow >= 2.3 && rng() < 0.45) {
          shellsGained = Math.round(7 * prosperity);
        }
      } else if (tile.structure === 'wall') {
        // Extreme storm wear if way above stability
        if (flow > stability + 1.2 && rng() < 0.35) {
          washedAway = true;
        }
      }

      // Terrain erosion & loot deposition on unbuilt tiles
      if (tile.structure === 'none') {
        const hasWallRepair =
          state.upgrades.seawall > 0 &&
          ORTHO_DIRS.some(([dr, dc]) => {
            const nr = r + dr;
            const nc = c + dc;
            return state.grid[nr]?.[nc]?.structure === 'wall';
          });

        if (flow >= 2.1 && tile.height > MIN_HEIGHT && rng() < event.erosionChance) {
          if (!hasWallRepair || rng() < 0.4) {
            heightDelta = -1;
            eroded = true;
          }
        } else if (flow < 0.9 && tile.height < 1 && rng() < 0.25) {
          heightDelta = 1;
          deposited = true;
          siltGained += 1;
        }

        // Spawn fresh tidal loot if empty
        if (newLoot === 'none') {
          const spawnRoll = rng();
          const sonarBonus = state.upgrades.sonar * 0.03;
          if (state.currentEvent === 'glow' && tile.height <= -2 && spawnRoll < 0.42) {
            newLoot = 'glow';
          } else if (state.currentEvent === 'amber_drift' && tile.height >= -1 && tile.height <= 1 && spawnRoll < 0.26 + sonarBonus) {
            newLoot = 'amber';
          } else if (state.currentEvent === 'storm' && tile.height >= 1 && spawnRoll < 0.24 + sonarBonus) {
            newLoot = 'relic';
          } else if (spawnRoll < 0.22 * event.lootMultiplier) {
            newLoot = tile.height < 0 ? (rng() < 0.4 + sonarBonus ? 'amber' : 'scrap') : 'clam';
          }
        }
      }

      totalShells += shellsGained;
      totalPearls += pearlsGained;
      totalSilt += siltGained;

      outcomes.push({
        row: r,
        col: c,
        shellsGained,
        pearlsGained,
        siltGained,
        washedAway,
        eroded,
        deposited,
        newLoot,
        heightDelta,
        resolved: false,
      });
    }
  }

  state.phase = 'flood';
  state.phaseDuration = FLOOD_SECONDS;
  state.phaseTimer = FLOOD_SECONDS;
  state.floodProgress = 0;
  state.floodPlan = {
    outcomes,
    totalShells,
    totalPearls,
    totalSilt,
    trapsLost,
    trapsSurvived,
    siphonPearls,
  };
}

/**
 * Advances simulation by dt seconds. Returns list of newly resolved FloodTileOutcomes for UI/audio feedback.
 */
export function stepSimulation(
  state: GameState,
  dt: number,
  rng: () => number = Math.random,
): { resolvedTiles: FloodTileOutcome[]; completedFlood: boolean; directiveCompleted: boolean } {
  const clampedDt = Math.max(0, Math.min(0.25, dt));
  const resolvedTiles: FloodTileOutcome[] = [];
  let completedFlood = false;
  let directiveCompleted = false;

  if (state.phase === 'ebb') {
    state.phaseTimer -= clampedDt;
    if (state.phaseTimer <= 0) {
      startFlood(state, false, rng);
    }
    return { resolvedTiles, completedFlood, directiveCompleted };
  }

  // Flood phase
  state.phaseTimer = Math.max(0, state.phaseTimer - clampedDt);
  state.floodProgress = Math.min(1, 1 - state.phaseTimer / Math.max(0.01, state.phaseDuration));

  if (state.floodPlan) {
    // Wave crest moves from row 9 (progress 0.05) up to row 0 (progress 0.85)
    const crestRow = 9 - Math.floor((state.floodProgress / 0.85) * 10);
    for (const outcome of state.floodPlan.outcomes) {
      if (!outcome.resolved && outcome.row >= crestRow) {
        outcome.resolved = true;
        applyOutcomeToTile(state, outcome);
        resolvedTiles.push(outcome);
      }
    }
  }

  if (state.phaseTimer <= 0) {
    directiveCompleted = finishFloodAndStartNextEbb(state, rng);
    completedFlood = true;
  }

  return { resolvedTiles, completedFlood, directiveCompleted };
}

function applyOutcomeToTile(state: GameState, o: FloodTileOutcome): void {
  const tile = state.grid[o.row][o.col];
  if (o.washedAway) {
    if (tile.structure === 'trap') {
      state.stats.trapsLostTotal += 1;
    }
    tile.structure = 'none';
  }
  if (o.heightDelta !== 0) {
    tile.height = clampHeight(tile.height + o.heightDelta);
  }
  if (o.newLoot !== 'none') {
    tile.loot = o.newLoot;
  }
  state.shells += o.shellsGained;
  state.pearls += o.pearlsGained;
  state.silt += o.siltGained;
  state.stats.totalShellsEarned += o.shellsGained;
  state.stats.totalPearlsEarned += o.pearlsGained;
}

function finishFloodAndStartNextEbb(state: GameState, rng: () => number): boolean {
  const plan = state.floodPlan;
  let dirCompleted = false;

  if (plan) {
    for (const o of plan.outcomes) {
      if (!o.resolved) {
        o.resolved = true;
        applyOutcomeToTile(state, o);
      }
    }
    if (plan.totalShells > 0) {
      dirCompleted = advanceDirective(state, 'collect_shells', plan.totalShells) || dirCompleted;
    }
    if (plan.trapsSurvived > 0) {
      dirCompleted = advanceDirective(state, 'survive_traps', plan.trapsSurvived) || dirCompleted;
    }
    if (plan.totalPearls > 0) {
      dirCompleted = advanceDirective(state, 'siphon_pearls', plan.totalPearls) || dirCompleted;
    }

    const lostText = plan.trapsLost > 0 ? ` (${plan.trapsLost} weggespült!)` : '';
    state.lastSummary = `Flut #${state.tideNumber} vorbei: +${plan.totalShells}M${plan.totalPearls > 0 ? `, +${plan.totalPearls}P` : ''}${lostText}`;
  }

  state.floodPlan = null;
  state.floodProgress = 0;
  state.tideNumber += 1;
  state.stats.totalTides += 1;
  state.currentEvent = state.nextEvent;
  state.nextEvent = pickNextTideEvent(state.tideNumber, state.currentEvent, rng);

  const ebbDur = getEbbDuration(state.upgrades);
  state.phase = 'ebb';
  state.phaseDuration = ebbDur;
  state.phaseTimer = ebbDur;
  recomputeFlowPreview(state);

  return dirCompleted;
}

export const SAVE_STORAGE_KEY = 'watt_und_sog_save_v1';

export function serializeState(state: GameState): string {
  // Always persist safe ebb snapshot if currently mid-flood? No, finish or save cleanly:
  return JSON.stringify(state);
}

export function deserializeState(raw: string): GameState | null {
  try {
    const parsed = JSON.parse(raw) as Partial<GameState>;
    if (!parsed || !Array.isArray(parsed.grid) || parsed.grid.length !== GRID_SIZE) {
      return null;
    }
    const base = createInitialState();
    const merged: GameState = {
      ...base,
      ...parsed,
      upgrades: { ...base.upgrades, ...(parsed.upgrades ?? {}) },
      stats: { ...base.stats, ...(parsed.stats ?? {}) },
      directive: parsed.directive ?? base.directive,
    };
    // If saved mid-flood, settle immediately to avoid stuck timer
    if (merged.phase === 'flood') {
      finishFloodAndStartNextEbb(merged, Math.random);
    }
    recomputeFlowPreview(merged);
    return merged;
  } catch {
    return null;
  }
}
