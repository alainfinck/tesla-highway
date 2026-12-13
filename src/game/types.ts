export type GameState = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';

export type ViewMode = '3d' | '2d';

export type VehicleId = 'model-y' | 'model-3' | 'model-s' | 'cybertruck';

export interface VehicleSpec {
  id: VehicleId;
  name: string;
  trim: string;
  bodyColor: string;
  accentColor: string;
  roofColor: string;
  baseSpeedKmh: number;
  boostSpeedKmh: number;
  handling: number;
  efficiency: number;
  maxArmor: number;
  magnetRadius: number;
  description: string;
}

export interface HudSnapshot {
  score: number;
  distanceKm: number;
  speedKmh: number;
  powerKw: number; // positive = acceleration/cruise kW, negative = regen kW
  batteryPct: number;
  armor: number;
  maxArmor: number;
  combo: number;
  isBoosting: boolean;
  autopilotTimer: number;
  overchargeTimer: number;
  magnetTimer: number;
  sectorName: string;
  gameOverReason: 'battery' | 'damage' | null;
}

export interface BestRecords {
  bestScore: number;
  bestDistanceKm: number;
  bestCombo: number;
  totalRuns: number;
}
