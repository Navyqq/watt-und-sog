export const GRID_SIZE = 10;
export const MIN_HEIGHT = -4;
export const MAX_HEIGHT = 4;

export type ToolId = 'dig' | 'fill' | 'trap' | 'wall' | 'anchor' | 'siphon' | 'demolish';

export type StructureType = 'none' | 'trap' | 'wall' | 'anchor' | 'siphon';

export type LootType = 'none' | 'clam' | 'scrap' | 'amber' | 'relic' | 'glow';

export type TidePhase = 'ebb' | 'flood';

export type TideEventId = 'neap' | 'brisk' | 'spring' | 'amber_drift' | 'storm' | 'glow';

export interface TideEventDef {
  id: TideEventId;
  name: string;
  shortDesc: string;
  flowMultiplier: number;
  lootMultiplier: number;
  erosionChance: number;
  accentColor: string;
}

export interface Tile {
  row: number;
  col: number;
  height: number; // -4..+4
  structure: StructureType;
  loot: LootType;
  /** Computed live from current terrain & upcoming/active tide event */
  predictedFlow: number;
  /** Stability of current structure against flow */
  stability: number;
  /** True if predictedFlow > stability (at risk during next flood) */
  atRisk: boolean;
}

export type UpgradeId = 'spade' | 'piles' | 'clock' | 'seawall' | 'nets' | 'sonar';

export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  desc: string;
  baseCostPearls: number;
  costStepPearls: number;
  maxLevel: number;
}

export type DirectiveKind = 'collect_shells' | 'survive_traps' | 'deep_digs' | 'siphon_pearls' | 'build_walls';

export interface Directive {
  kind: DirectiveKind;
  label: string;
  target: number;
  progress: number;
  rewardPearls: number;
  rewardShells: number;
}

export interface FloatingPopup {
  id: number;
  row: number;
  col: number;
  text: string;
  tone: 'good' | 'pearl' | 'warn' | 'silt';
  age: number; // 0..1
}

export interface FloodTileOutcome {
  row: number;
  col: number;
  shellsGained: number;
  pearlsGained: number;
  siltGained: number;
  washedAway: boolean;
  eroded: boolean;
  deposited: boolean;
  newLoot: LootType;
  heightDelta: number;
  resolved: boolean;
}

export interface FloodPlan {
  outcomes: FloodTileOutcome[];
  totalShells: number;
  totalPearls: number;
  totalSilt: number;
  trapsLost: number;
  trapsSurvived: number;
  siphonPearls: number;
}

export interface GameStats {
  totalTides: number;
  totalShellsEarned: number;
  totalPearlsEarned: number;
  directivesCompleted: number;
  trapsLostTotal: number;
  deepestDigReached: number;
}

export interface GameState {
  grid: Tile[][];
  shells: number;
  silt: number;
  pearls: number;
  tideNumber: number;
  phase: TidePhase;
  phaseTimer: number;
  phaseDuration: number;
  selectedTool: ToolId;
  currentEvent: TideEventId;
  nextEvent: TideEventId;
  upgrades: Record<UpgradeId, number>;
  directive: Directive;
  floodPlan: FloodPlan | null;
  floodProgress: number; // 0..1
  stats: GameStats;
  lastSummary: string;
  muted: boolean;
}
