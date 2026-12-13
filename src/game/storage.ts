import { BestRecords, VehicleId, ViewMode } from './types';

const RECORDS_KEY = 'tesla_highway_run_records_v1';
const VEHICLE_KEY = 'tesla_highway_run_vehicle_v1';
const MUTE_KEY = 'tesla_highway_run_muted_v1';
const VIEW_KEY = 'tesla_highway_run_view_v1';

const DEFAULT_RECORDS: BestRecords = {
  bestScore: 0,
  bestDistanceKm: 0,
  bestCombo: 0,
  totalRuns: 0,
};

export function loadRecords(): BestRecords {
  try {
    const raw = localStorage.getItem(RECORDS_KEY);
    if (!raw) return DEFAULT_RECORDS;
    const parsed = JSON.parse(raw) as Partial<BestRecords>;
    return {
      bestScore: typeof parsed.bestScore === 'number' ? parsed.bestScore : 0,
      bestDistanceKm: typeof parsed.bestDistanceKm === 'number' ? parsed.bestDistanceKm : 0,
      bestCombo: typeof parsed.bestCombo === 'number' ? parsed.bestCombo : 0,
      totalRuns: typeof parsed.totalRuns === 'number' ? parsed.totalRuns : 0,
    };
  } catch {
    return DEFAULT_RECORDS;
  }
}

export function saveRunRecord(score: number, distanceKm: number, maxCombo: number): BestRecords {
  const prev = loadRecords();
  const next: BestRecords = {
    bestScore: Math.max(prev.bestScore, Math.floor(score)),
    bestDistanceKm: Math.max(prev.bestDistanceKm, Number(distanceKm.toFixed(2))),
    bestCombo: Math.max(prev.bestCombo, maxCombo),
    totalRuns: prev.totalRuns + 1,
  };
  try {
    localStorage.setItem(RECORDS_KEY, JSON.stringify(next));
  } catch {
    // Ignore quota errors
  }
  return next;
}

export function loadSelectedVehicle(): VehicleId {
  try {
    const val = localStorage.getItem(VEHICLE_KEY);
    if (val === 'model-y' || val === 'model-3' || val === 'model-s' || val === 'cybertruck') {
      return val;
    }
  } catch {
    // Ignore
  }
  return 'model-3';
}

export function saveSelectedVehicle(id: VehicleId): void {
  try {
    localStorage.setItem(VEHICLE_KEY, id);
  } catch {
    // Ignore
  }
}

export function loadMutedPref(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveMutedPref(muted: boolean): void {
  try {
    localStorage.setItem(MUTE_KEY, muted ? 'true' : 'false');
  } catch {
    // Ignore
  }
}

export function loadViewMode(): ViewMode {
  try {
    const val = localStorage.getItem(VIEW_KEY);
    if (val === '2d' || val === '3d') return val;
  } catch {
    // Ignore
  }
  return '3d';
}

export function saveViewMode(mode: ViewMode): void {
  try {
    localStorage.setItem(VIEW_KEY, mode);
  } catch {
    // Ignore
  }
}
