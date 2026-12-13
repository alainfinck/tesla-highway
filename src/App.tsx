import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BatteryCharging,
  Box,
  ChevronLeft,
  ChevronRight,
  Layers,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { ControlInputs, GameCanvas } from './components/GameCanvas';
import { VehiclePreview } from './components/VehiclePreview';
import { soundEngine } from './game/audio';
import {
  loadMutedPref,
  loadRecords,
  loadSelectedVehicle,
  loadViewMode,
  saveMutedPref,
  saveRunRecord,
  saveSelectedVehicle,
  saveViewMode,
} from './game/storage';
import { BestRecords, GameState, HudSnapshot, VehicleId, ViewMode } from './game/types';
import { getVehicleById, VEHICLES } from './game/vehicles';

const INITIAL_HUD: HudSnapshot = {
  score: 0,
  distanceKm: 0,
  speedKmh: 0,
  powerKw: 0,
  batteryPct: 100,
  armor: 3,
  maxArmor: 3,
  combo: 1,
  isBoosting: false,
  autopilotTimer: 0,
  overchargeTimer: 0,
  magnetTimer: 0,
  sectorName: 'Autoroute Nocturne',
  gameOverReason: null,
};

export default function App() {
  const [gameState, setGameState] = useState<GameState>('TITLE_MENU');
  const [viewMode, setViewMode] = useState<ViewMode>(() => loadViewMode());
  const [selectedVehicleId, setSelectedVehicleId] = useState<VehicleId>(() => loadSelectedVehicle());
  const [records, setRecords] = useState<BestRecords>(() => loadRecords());
  const [muted, setMuted] = useState<boolean>(() => {
    const pref = loadMutedPref();
    soundEngine.setMuted(pref);
    return pref;
  });
  const [runId, setRunId] = useState<number>(1);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [isNewBest, setIsNewBest] = useState<boolean>(false);

  const externalControlsRef = useRef<ControlInputs>({ steerDir: 0, boost: false });
  const selectedVehicle = getVehicleById(selectedVehicleId);

  const handleSelectVehicle = (id: VehicleId) => {
    soundEngine.unlock();
    setSelectedVehicleId(id);
    saveSelectedVehicle(id);
  };

  const toggleViewMode = useCallback(() => {
    soundEngine.unlock();
    setViewMode((prev) => {
      const next: ViewMode = prev === '3d' ? '2d' : '3d';
      saveViewMode(next);
      return next;
    });
  }, []);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    soundEngine.setMuted(next);
    saveMutedPref(next);
    if (!next) {
      soundEngine.unlock();
      soundEngine.playOrb();
    }
  };

  const startNewRun = useCallback(() => {
    soundEngine.unlock();
    soundEngine.playAutopilot();
    externalControlsRef.current = { steerDir: 0, boost: false };
    setIsNewBest(false);
    setHud({
      ...INITIAL_HUD,
      armor: selectedVehicle.maxArmor,
      maxArmor: selectedVehicle.maxArmor,
      speedKmh: selectedVehicle.baseSpeedKmh,
    });
    setRunId((n) => n + 1);
    setGameState('PLAYING');
  }, [selectedVehicle]);

  const handleHudUpdate = useCallback((snapshot: HudSnapshot) => {
    setHud(snapshot);
  }, []);

  const handleGameOver = useCallback(
    (finalSnapshot: HudSnapshot) => {
      externalControlsRef.current = { steerDir: 0, boost: false };
      setHud(finalSnapshot);
      const prevBest = records.bestScore;
      const updated = saveRunRecord(
        finalSnapshot.score,
        finalSnapshot.distanceKm,
        finalSnapshot.combo
      );
      setRecords(updated);
      setIsNewBest(finalSnapshot.score > prevBest && finalSnapshot.score > 0);
      setGameState('GAME_OVER');
    },
    [records.bestScore]
  );

  useEffect(() => {
    const pause = () => {
      externalControlsRef.current = { steerDir: 0, boost: false };
      setGameState(state => state === 'PLAYING' ? 'PAUSED' : state);
    };
    const checkVisibility = () => { if (document.hidden) pause(); };
    window.addEventListener('blur', pause);
    document.addEventListener('visibilitychange', checkVisibility);
    return () => {
      window.removeEventListener('blur', pause);
      document.removeEventListener('visibilitychange', checkVisibility);
    };
  }, []);

  const milestones = [1, 3, 5];
  const medals = milestones.filter(km => hud.distanceKm >= km).length;
  const target = milestones[medals];

  // Pause & quick-start keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || (e.code === 'Enter' && e.target instanceof HTMLButtonElement)) return;
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (gameState === 'PLAYING') {
          externalControlsRef.current = { steerDir: 0, boost: false };
          setGameState('PAUSED');
        } else if (gameState === 'PAUSED') {
          setGameState('PLAYING');
        }
      } else if (e.code === 'KeyV') {
        toggleViewMode();
      } else if (e.code === 'Enter') {
        if (gameState === 'TITLE_MENU' || gameState === 'GAME_OVER') {
          startNewRun();
        } else if (gameState === 'PAUSED') {
          setGameState('PLAYING');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [gameState, startNewRun, toggleViewMode]);

  // Clear stuck touch inputs if paused or ended
  const releaseControls = () => {
    externalControlsRef.current.steerDir = 0;
    externalControlsRef.current.boost = false;
  };

  const batteryColorClass =
    hud.batteryPct > 40
      ? 'bg-emerald-500'
      : hud.batteryPct > 18
      ? 'bg-amber-500'
      : 'bg-red-500';

  const batteryStateLabel =
    hud.batteryPct > 40 ? 'OPTIMAL' : hud.batteryPct > 18 ? 'MODÉRÉ' : 'CRITIQUE';

  return (
    <div className="relative w-full h-dvh overflow-hidden bg-[#090B10] text-slate-100 select-none">
      {/* 60fps Highway Canvas */}
      <GameCanvas
        gameState={gameState}
        viewMode={viewMode}
        vehicle={selectedVehicle}
        runId={runId}
        externalControlsRef={externalControlsRef}
        onHudUpdate={handleHudUpdate}
        onGameOver={handleGameOver}
      />

      {/* Top Cockpit HUD (Visible during PLAYING and PAUSED) */}
      {(gameState === 'PLAYING' || gameState === 'PAUSED') && (
        <header className="fixed top-0 inset-x-0 z-20 pointer-events-none px-4 sm:px-6 pt-3">
          <div className="max-w-6xl mx-auto bg-[#11151E]/90 backdrop-blur-md border border-white/10 rounded-xl px-4 py-2.5 flex items-center justify-between gap-4 pointer-events-auto">
            {/* Left Zone: Speed, Battery & Integrity */}
            <div className="flex items-center gap-5 sm:gap-7">
              <div className="min-w-[82px]">
                <div className="text-[11px] text-slate-400 font-medium">Vitesse</div>
                <div className="flex items-baseline gap-1">
                  <span className="font-mono-tabular text-xl sm:text-2xl font-bold text-white">
                    {hud.speedKmh}
                  </span>
                  <span className="text-xs text-slate-400">km/h</span>
                </div>
                <div className="mt-0.5 flex items-center gap-1.5">
                  <div className="w-16 h-1 bg-slate-800 rounded-sm overflow-hidden">
                    <div
                      className={`h-full transition-[width] duration-100 ${
                        hud.powerKw < 0
                          ? 'bg-emerald-400'
                          : hud.isBoosting
                          ? 'bg-[#E82127]'
                          : 'bg-slate-200'
                      }`}
                      style={{
                        width: `${Math.min(100, Math.abs(hud.powerKw) / (hud.powerKw < 0 ? 0.8 : 6.5))}%`,
                      }}
                    />
                  </div>
                  <span
                    className={`font-mono-tabular text-[10px] ${
                      hud.powerKw < 0 ? 'text-emerald-400' : 'text-slate-400'
                    }`}
                  >
                    {hud.powerKw < 0 ? `${hud.powerKw} kW` : `+${hud.powerKw} kW`}
                  </span>
                </div>
              </div>

              <div className="h-8 w-px bg-white/10 hidden sm:block" />

              <div className="min-w-[120px] sm:min-w-[156px]">
                <div className="flex items-center justify-between text-[11px] mb-1">
                  <span className="text-slate-400 flex items-center gap-1">
                    <BatteryCharging className="w-3.5 h-3.5 text-emerald-400" />
                    Batterie · {batteryStateLabel}
                  </span>
                  <span className="font-mono-tabular font-semibold text-slate-100">
                    {Math.round(hud.batteryPct)}%
                  </span>
                </div>
                <div className="w-full h-2 bg-slate-800 rounded-sm overflow-hidden">
                  <div
                    className={`h-full transition-[width] duration-150 ${batteryColorClass}`}
                    style={{ width: `${Math.max(0, Math.min(100, hud.batteryPct))}%` }}
                  />
                </div>
              </div>

              <div className="h-8 w-px bg-white/10 hidden md:block" />

              <div className="hidden md:block">
                <div className="text-[11px] text-slate-400 mb-1">
                  Intégrité ({hud.armor}/{hud.maxArmor})
                </div>
                <div className="flex items-center gap-1.5">
                  {Array.from({ length: hud.maxArmor }).map((_, idx) => (
                    <Shield
                      key={idx}
                      className={`w-4 h-4 ${
                        idx < hud.armor
                          ? 'text-[#3E6AE1] fill-[#3E6AE1]/30'
                          : 'text-slate-700'
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>

            {/* Center Zone: Score, Distance & Active Power-ups (unboxed text) */}
            <div className="flex items-center gap-4 sm:gap-6">
              <div className="text-right sm:text-center">
                <div className="text-[11px] text-slate-400 hidden sm:block">
                  {hud.sectorName}
                  <div className="text-xs text-cyan-300">
                    {target ? `Défi ${target} km · ${Math.ceil((target - hud.distanceKm) * 1000)} m restants` : '★ Or · 5 km atteints'}
                    <div className="mt-1 h-1 rounded bg-white/10">
                      <div className="h-full rounded bg-cyan-300" style={{ width: target ? (100 * hud.distanceKm / target) + '%' : '100%' }} />
                    </div>
                  </div>
                </div>
                <div className="flex items-baseline gap-2.5 font-mono-tabular">
                  <span className="text-lg sm:text-xl font-bold text-white">
                    {hud.score.toLocaleString('fr-FR')} pts
                  </span>
                  <span className="text-xs text-slate-400 hidden sm:inline">
                    · {hud.distanceKm.toFixed(2)} km
                  </span>
                  {hud.combo > 1 && (
                    <span className="text-xs font-bold text-emerald-400">
                      · x{hud.combo}
                    </span>
                  )}
                </div>
              </div>

              {(hud.autopilotTimer > 0 || hud.overchargeTimer > 0 || hud.magnetTimer > 0) && (
                <div className="hidden lg:flex items-center gap-3 text-xs font-mono-tabular border-l border-white/10 pl-4">
                  {hud.autopilotTimer > 0 && (
                    <span className="text-blue-400 font-semibold">
                      FSD {hud.autopilotTimer.toFixed(1)}s
                    </span>
                  )}
                  {hud.overchargeTimer > 0 && (
                    <span className="text-emerald-400 font-semibold">
                      V4 x2 {hud.overchargeTimer.toFixed(1)}s
                    </span>
                  )}
                  {hud.magnetTimer > 0 && (
                    <span className="text-amber-400 font-semibold">
                      Aimant {hud.magnetTimer.toFixed(1)}s
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Right Zone: View Toggle, Audio & Pause controls (>=44px touch targets) */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={toggleViewMode}
                aria-label={viewMode === '3d' ? 'Passer en vue de dessus' : 'Passer en vue 3D'}
                className="h-11 px-3 rounded-lg bg-[#3E6AE1]/20 border border-[#3E6AE1]/40 hover:bg-[#3E6AE1]/30 active:scale-95 flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-blue-200 whitespace-nowrap shrink-0 transition-transform cursor-pointer"
              >
                {viewMode === '3d' ? (
                  <>
                    <Box className="w-4 h-4" />
                    <span>3D</span>
                  </>
                ) : (
                  <>
                    <Layers className="w-4 h-4" />
                    <span>2D</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={toggleMute}
                aria-label={muted ? 'Activer le son' : 'Couper le son'}
                className="w-11 h-11 rounded-lg bg-white/5 hover:bg-white/10 active:scale-95 flex items-center justify-center text-slate-200 transition-transform"
              >
                {muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
              </button>
              <button
                type="button"
                onClick={() => {
                  releaseControls();
                  setGameState((prev) => (prev === 'PLAYING' ? 'PAUSED' : 'PLAYING'));
                }}
                aria-label={gameState === 'PAUSED' ? 'Reprendre' : 'Pause'}
                className="h-11 px-3.5 rounded-lg bg-white/10 hover:bg-white/15 active:scale-95 flex items-center gap-2 text-sm font-medium text-white whitespace-nowrap shrink-0 transition-transform"
              >
                {gameState === 'PAUSED' ? (
                  <>
                    <Play className="w-4 h-4" />
                    <span className="hidden sm:inline">Reprendre</span>
                  </>
                ) : (
                  <>
                    <Pause className="w-4 h-4" />
                    <span className="hidden sm:inline">Pause</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </header>
      )}

      {/* Ergonomic In-Car Touchscreen Pads (Bottom Left / Right corners during active play) */}
      {gameState === 'PLAYING' && (
        <div className="fixed bottom-5 inset-x-0 z-20 px-4 sm:px-8 flex items-end justify-between pointer-events-none">
          {/* Steering Pads */}
          <div className="flex items-center gap-3 pointer-events-auto">
            <button
              type="button"
              aria-label="Tourner à gauche"
              onPointerDown={() => {
                soundEngine.unlock();
                externalControlsRef.current.steerDir = -1;
              }}
              onPointerUp={() => {
                if (externalControlsRef.current.steerDir === -1) {
                  externalControlsRef.current.steerDir = 0;
                }
              }}
              onPointerLeave={() => {
                if (externalControlsRef.current.steerDir === -1) {
                  externalControlsRef.current.steerDir = 0;
                }
              }}
              onPointerCancel={() => {
                externalControlsRef.current.steerDir = 0;
              }}
              className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-[#141923]/80 border border-white/15 active:bg-[#3E6AE1]/40 active:border-[#3E6AE1] backdrop-blur-md flex items-center justify-center text-white transition-colors touch-none"
            >
              <ChevronLeft className="w-8 h-8" />
            </button>
            <button
              type="button"
              aria-label="Tourner à droite"
              onPointerDown={() => {
                soundEngine.unlock();
                externalControlsRef.current.steerDir = 1;
              }}
              onPointerUp={() => {
                if (externalControlsRef.current.steerDir === 1) {
                  externalControlsRef.current.steerDir = 0;
                }
              }}
              onPointerLeave={() => {
                if (externalControlsRef.current.steerDir === 1) {
                  externalControlsRef.current.steerDir = 0;
                }
              }}
              onPointerCancel={() => {
                externalControlsRef.current.steerDir = 0;
              }}
              className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-[#141923]/80 border border-white/15 active:bg-[#3E6AE1]/40 active:border-[#3E6AE1] backdrop-blur-md flex items-center justify-center text-white transition-colors touch-none"
            >
              <ChevronRight className="w-8 h-8" />
            </button>
          </div>

          {/* Plaid Boost Hold Button */}
          <div className="pointer-events-auto">
            <button
              type="button"
              onPointerDown={() => {
                soundEngine.unlock();
                if (hud.batteryPct > 6) {
                  soundEngine.playBoost();
                }
                externalControlsRef.current.boost = true;
              }}
              onPointerUp={() => {
                externalControlsRef.current.boost = false;
              }}
              onPointerLeave={() => {
                externalControlsRef.current.boost = false;
              }}
              onPointerCancel={() => {
                externalControlsRef.current.boost = false;
              }}
              className={`h-16 sm:h-20 px-6 sm:px-7 rounded-2xl border backdrop-blur-md flex items-center gap-2.5 font-display font-semibold text-base sm:text-lg whitespace-nowrap shrink-0 transition-colors touch-none ${
                hud.isBoosting
                  ? 'bg-[#E82127] border-red-400 text-white'
                  : 'bg-[#141923]/80 border-white/15 active:bg-[#E82127] text-slate-100'
              }`}
            >
              <Zap className="w-5 h-5" />
              <span>Boost Plaid</span>
            </button>
          </div>
        </div>
      )}

      {/* TITLE MENU */}
      {gameState === 'TITLE_MENU' && (
        <main className="fixed inset-0 z-30 bg-[#090B10]/78 backdrop-blur-sm flex items-start justify-center p-2 overflow-y-auto touch-pan-y">
          <div className="my-auto w-full max-w-5xl bg-[#11151F]/95 border border-white/10 rounded-2xl p-6 sm:p-8 shadow-2xl">
            {/* Header Row */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-white/10">
              <div>
                <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white">
                  Tesla Highway Run
                </h1>
                <p className="text-sm sm:text-base text-slate-400 mt-1">
                  Édition navigateur embarqué · Glissez sur l’écran ou utilisez les flèches pour piloter
                </p>
              </div>

              <div className="flex items-center gap-3">
                <div className="text-left sm:text-right text-xs sm:text-sm text-slate-300 font-mono-tabular mr-1">
                  <div>
                    Record : <strong className="text-white">{records.bestScore.toLocaleString('fr-FR')} pts</strong>
                  </div>
                  <div className="text-slate-400">
                    {records.bestDistanceKm.toFixed(2)} km · {records.totalRuns} trajets
                  </div>
                </div>
                <button
                  type="button"
                  onClick={toggleViewMode}
                  aria-label={viewMode === '3d' ? 'Passer en vue de dessus' : 'Passer en vue 3D'}
                  className="h-11 px-3.5 rounded-lg bg-[#3E6AE1]/20 border border-[#3E6AE1]/45 hover:bg-[#3E6AE1]/30 flex items-center gap-2 text-xs sm:text-sm font-semibold text-blue-200 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {viewMode === '3d' ? (
                    <>
                      <Box className="w-4 h-4" />
                      <span>Vue 3D</span>
                    </>
                  ) : (
                    <>
                      <Layers className="w-4 h-4" />
                      <span>Vue dessus</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={muted ? 'Activer le son' : 'Couper le son'}
                  className="w-11 h-11 rounded-lg bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-200 shrink-0"
                >
                  {muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
                </button>
              </div>
            </div>

            {/* Vehicle Selection Grid */}
            <div className="py-6">
              <h2 className="text-sm font-medium text-slate-300 mb-3">
                Choisissez votre Tesla · Médailles à 1, 3 et 5 km
              </h2>
              <div className="grid grid-cols-1 grid-cols-2 md:grid-cols-4 gap-3">
                {VEHICLES.map((v) => {
                  const active = v.id === selectedVehicleId;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => handleSelectVehicle(v.id)}
                      className={`min-w-0 text-left rounded-xl p-2 lg:p-4 border transition-colors flex flex-col justify-between gap-4 ${
                        active
                          ? 'bg-[#192030] border-[#3E6AE1] ring-1 ring-[#3E6AE1]/60'
                          : 'bg-[#141923] border-white/10 hover:border-white/25'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-1">
                        <div>
                          <div className="font-display text-xl font-bold text-white">
                            {v.name}
                          </div>
                          <div className="text-xs text-slate-400 mt-0.5">{v.trim}</div>
                        </div>
                        <div className="w-14 h-20 shrink-0 flex items-center justify-center">
                          <VehiclePreview vehicle={v} className="w-full h-full" />
                        </div>
                      </div>

                      <p className="text-xs text-slate-300 leading-relaxed">
                        {v.description}
                      </p>

                      <div className="pt-3 border-t border-white/10 flex flex-wrap gap-1 items-center justify-between text-xs font-mono-tabular text-slate-300">
                        <span>Max {v.boostSpeedKmh} km/h</span>
                        <span>·</span>
                        <span>{v.maxArmor} boucliers</span>
                        <span>·</span>
                        <span>{v.id === 'model-y' ? 'Endurance' : v.id === 'model-3' ? 'Éco +' : v.id === 'model-s' ? 'Plaid' : 'Aimant +'}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Rules Summary + Primary CTA */}
            <div className="pt-5 border-t border-white/10 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
              <div className="text-xs sm:text-sm text-slate-400 space-y-1">
                <div>
                  Collectez les cellules <span className="text-emerald-400 font-medium">kWh</span> et portiques <span className="text-emerald-400 font-medium">Supercharge V4</span> pour éviter la panne.
                </div>
                <div>
                  Activez le bouclier <span className="text-blue-400 font-medium">Autopilot FSD</span> et évitez le trafic sur les 4 voies.
                </div>
              </div>

              <button
                type="button"
                onClick={startNewRun}
                className="px-8 py-4 rounded-xl bg-[#E82127] hover:bg-[#d31b21] active:scale-[0.98] text-white font-display font-semibold text-lg flex items-center justify-center gap-2.5 whitespace-nowrap shrink-0 transition-all cursor-pointer"
              >
                <Play className="w-5 h-5 fill-current" />
                <span>Démarrer</span>
              </button>
            </div>
          </div>
        </main>
      )}

      {/* PAUSE OVERLAY */}
      {gameState === 'PAUSED' && (
        <div className="fixed inset-0 z-30 bg-[#090B10]/75 backdrop-blur-sm flex items-start justify-center p-4 overflow-y-auto touch-pan-y">
          <div className="my-auto w-full max-w-md bg-[#11151F] border border-white/10 rounded-2xl p-6 sm:p-8 text-center space-y-6">
            <div>
              <h2 className="font-display text-2xl font-bold text-white">Jeu en pause</h2>
              <p className="text-sm text-slate-400 mt-1">
                {selectedVehicle.name} {selectedVehicle.trim} · {hud.distanceKm.toFixed(2)} km parcourus
              </p>
            </div>

            <div className="flex flex-col gap-3">
              <button
                type="button"
                onClick={() => setGameState('PLAYING')}
                className="w-full py-3.5 px-6 rounded-xl bg-[#3E6AE1] hover:bg-[#3459c4] text-white font-semibold flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Reprendre</span>
              </button>
              <button
                type="button"
                onClick={startNewRun}
                className="w-full py-3.5 px-6 rounded-xl bg-white/10 hover:bg-white/15 text-slate-100 font-medium flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Recommencer</span>
              </button>
              <button
                type="button"
                onClick={() => setGameState('TITLE_MENU')}
                className="w-full py-3 px-6 rounded-xl bg-transparent hover:bg-white/5 text-slate-400 hover:text-white text-sm font-medium whitespace-nowrap cursor-pointer"
              >
                Changer de modèle
              </button>
            </div>
          </div>
        </div>
      )}

      {/* GAME OVER SUMMARY */}
      {gameState === 'GAME_OVER' && (
        <div className="fixed inset-0 z-30 bg-[#090B10]/80 backdrop-blur-sm flex items-start justify-center p-4 overflow-y-auto touch-pan-y">
          <div className="my-auto w-full max-w-lg bg-[#11151F] border border-white/10 rounded-2xl p-6 sm:p-8 space-y-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
                  {hud.gameOverReason === 'battery' ? 'Batterie épuisée' : 'Trajet terminé'}
                </h2>
                <p className="text-sm text-slate-400 mt-1">
                  {hud.gameOverReason === 'battery'
                    ? 'Rechargez plus souvent via les cellules kWh et portiques V4.'
                    : 'Trop de collisions détectées sur la trajectoire.'}
                </p>
              </div>
              {isNewBest && (
                <span className="text-xs font-semibold text-emerald-400 whitespace-nowrap pt-1">
                  Nouveau record
                </span>
              )}
            </div>

            <p className="text-cyan-300 font-semibold">
                {['Objectif · 1 km', '★ Bronze · 1 km', '★★ Argent · 3 km', '★★★ Or · 5 km'][medals]} · Combo max ×{hud.combo}
              </p>
              <div className="grid grid-cols-3 gap-4 py-4 border-y border-white/10 font-mono-tabular">
              <div>
                <div className="text-xs text-slate-400 font-sans">Score final</div>
                <div className="text-xl sm:text-2xl font-bold text-white mt-1">
                  {hud.score.toLocaleString('fr-FR')}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400 font-sans">Distance</div>
                <div className="text-xl sm:text-2xl font-bold text-white mt-1">
                  {hud.distanceKm.toFixed(2)} km
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400 font-sans">Meilleur</div>
                <div className="text-xl sm:text-2xl font-bold text-emerald-400 mt-1">
                  {records.bestScore.toLocaleString('fr-FR')}
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <button
                type="button"
                onClick={startNewRun}
                className="flex-1 py-4 px-6 rounded-xl bg-[#E82127] hover:bg-[#d31b21] text-white font-display font-semibold text-base flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Rejouer</span>
              </button>
              <button
                type="button"
                onClick={() => setGameState('TITLE_MENU')}
                className="py-4 px-6 rounded-xl bg-white/10 hover:bg-white/15 text-slate-100 font-medium text-base whitespace-nowrap cursor-pointer"
              >
                Changer de modèle
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
