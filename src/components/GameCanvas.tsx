import React, { useEffect, useRef } from 'react';
import { soundEngine } from '../game/audio';
import { GameState, HudSnapshot, VehicleSpec, ViewMode } from '../game/types';

export interface ControlInputs {
  steerDir: number; // -1 left, 0 neutral, 1 right
  boost: boolean;
}

interface GameCanvasProps {
  gameState: GameState;
  viewMode: ViewMode;
  vehicle: VehicleSpec;
  runId: number;
  externalControlsRef: React.MutableRefObject<ControlInputs>;
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onGameOver: (finalSnapshot: HudSnapshot) => void;
}

type EntityKind =
  | 'traffic'
  | 'cone'
  | 'orb'
  | 'supercharger'
  | 'autopilot'
  | 'magnet'
  | 'rainbow';

type FunPropKind = 'billboard' | 'falcon' | 'optimus' | 'starman' | 'starlink' | 'gantry';

interface FunProp {
  kind: FunPropKind;
  side: -1 | 1;
  x: number;
  y: number;
  vx: number;
  vyFactor: number;
  label: string;
  phase: number;
}

interface RoadEntity {
  id: number;
  kind: EntityKind;
  lane: number;
  x: number;
  y: number;
  w: number;
  h: number;
  speedDiff: number;
  color: string;
  vehicleShape?: 'compact' | 'sedan' | 'suv' | 'truck';
  collected?: boolean;
  nearMissAwarded?: boolean;
  cautionPlayed?: boolean;
  pulsePhase: number;
  blinkerSide?: -1 | 0 | 1;
}

interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  life: number;
  maxLife: number;
}

interface TireMark {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  alpha: number;
}

interface WindStreak {
  x: number;
  y: number;
  len: number;
  speed: number;
  alpha: number;
}

const LANE_COUNT = 4;

const TRAFFIC_PAINTS = [
  '#475569',
  '#64748B',
  '#334155',
  '#1E293B',
  '#52525B',
  '#3F3F46',
  '#71717A',
  '#1E3A5F',
];

const STARS = Array.from({ length: 48 }, (_, i) => ({
  xFrac: ((i * 73 + 17) % 100) / 100,
  yFrac: ((i * 41 + 11) % 92) / 100,
  size: (i % 3 === 0 ? 1.8 : 1.1),
  phase: i * 0.7,
}));

function getSectorInfo(distanceKm: number): {
  name: string;
  bgTint: string;
  skyTop: string;
  skyHorizon: string;
  edgeGlow: string;
  lampColor: string;
} {
  const cycle = distanceKm % 9;
  if (cycle < 3) {
    return {
      name: 'Autoroute Nocturne',
      bgTint: '#080B11',
      skyTop: '#04060B',
      skyHorizon: '#111A2E',
      edgeGlow: '#3E6AE1',
      lampColor: 'rgba(226, 232, 240, 0.14)',
    };
  }
  if (cycle < 6) {
    return {
      name: 'Côte Pacifique',
      bgTint: '#091019',
      skyTop: '#0A0F24',
      skyHorizon: '#1E294A',
      edgeGlow: '#0EA5E9',
      lampColor: 'rgba(253, 224, 171, 0.14)',
    };
  }
  return {
    name: 'Tunnel Giga',
    bgTint: '#0C0C12',
    skyTop: '#09090E',
    skyHorizon: '#23131A',
    edgeGlow: '#E82127',
    lampColor: 'rgba(248, 113, 113, 0.13)',
  };
}

function createAsphaltPattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  const off = document.createElement('canvas');
  off.width = 128;
  off.height = 128;
  const octx = off.getContext('2d');
  if (!octx) return null;

  octx.fillStyle = '#151A24';
  octx.fillRect(0, 0, 128, 128);

  for (let i = 0; i < 650; i++) {
    const x = Math.random() * 128;
    const y = Math.random() * 128;
    const bright = Math.random() > 0.5;
    octx.fillStyle = bright ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.22)';
    octx.fillRect(x, y, 1.5, 1.5);
  }
  return ctx.createPattern(off, 'repeat');
}

export const GameCanvas: React.FC<GameCanvasProps> = ({
  gameState,
  viewMode,
  vehicle,
  runId,
  externalControlsRef,
  onHudUpdate,
  onGameOver,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const gameStateRef = useRef<GameState>(gameState);
  const viewModeRef = useRef<ViewMode>(viewMode);
  const vehicleRef = useRef<VehicleSpec>(vehicle);

  gameStateRef.current = gameState;
  useEffect(() => {
    if (gameState !== 'PLAYING') {
      keyInputRef.current = { left: false, right: false, boost: false };
    }
  }, [gameState]);
  viewModeRef.current = viewMode;
  vehicleRef.current = vehicle;

  const keyInputRef = useRef<{ left: boolean; right: boolean; boost: boolean }>({
    left: false,
    right: false,
    boost: false,
  });

  const pointerSteerRef = useRef<{ active: boolean; targetX: number | null }>({
    active: false,
    targetX: null,
  });

  // Track road geometry in ref for 3D pointer mapping
  const roadGeomRef = useRef<{ roadLeft: number; roadWidth: number; width: number }>({
    roadLeft: 0,
    roadWidth: 460,
    width: window.innerWidth,
  });

  useEffect(() => {
    if (gameState !== 'PLAYING') {
      soundEngine.updateEngine(0, false, false);
    }
  }, [gameState]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (gameStateRef.current !== 'PLAYING') return;
      if (e.code === 'ArrowLeft' || e.code === 'KeyA' || e.code === 'KeyQ') {
        keyInputRef.current.left = true;
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        keyInputRef.current.right = true;
      } else if (
        e.code === 'Space' ||
        e.code === 'ArrowUp' ||
        e.code === 'KeyW' ||
        e.code === 'KeyZ'
      ) {
        keyInputRef.current.boost = true;
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA' || e.code === 'KeyQ') {
        keyInputRef.current.left = false;
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        keyInputRef.current.right = false;
      } else if (
        e.code === 'Space' ||
        e.code === 'ArrowUp' ||
        e.code === 'KeyW' ||
        e.code === 'KeyZ'
      ) {
        keyInputRef.current.boost = false;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const asphaltPattern = createAsphaltPattern(ctx);
    let animId = 0;
    let lastTime = performance.now();
    let entityIdCounter = 1;

    const sim = {
      width: window.innerWidth,
      height: window.innerHeight,
      roadLeft: 0,
      roadWidth: 460,
      laneWidth: 115,
      playerPixelX: window.innerWidth / 2,
      playerY: window.innerHeight * 0.78,
      playerTilt: 0,
      camU: 0,
      speedKmh: vehicleRef.current.baseSpeedKmh,
      prevSpeedKmh: vehicleRef.current.baseSpeedKmh,
      powerKw: 48,
      brakingVisual: false,
      score: 0,
      distanceKm: 0,
      batteryPct: 100,
      armor: vehicleRef.current.maxArmor,
      maxArmor: vehicleRef.current.maxArmor,
      combo: 1,
      maxCombo: 1,
      comboDecayTimer: 0,
      autopilotTimer: 0,
      overchargeTimer: 0,
      magnetTimer: 0,
      invulnTimer: 0,
      shakeTimer: 0,
      regenFlashTimer: 0,
      rainbowTimer: 0,
      roadScroll: 0,
      trafficSpawnTimer: 0.7,
      pickupSpawnTimer: 0.9,
      specialSpawnTimer: 6.0,
      funPropTimer: 3.0,
      hudSyncAccum: 0,
      finished: false,
      entities: [] as RoadEntity[],
      funProps: [] as FunProp[],
      particles: [] as Particle[],
      texts: [] as FloatingText[],
      tireMarks: [] as TireMark[],
      windStreaks: [] as WindStreak[],
    };

    const computeRoadGeometry = (w: number, h: number) => {
      sim.width = w;
      sim.height = h;
      const maxRoad = Math.min(560, Math.max(300, w * 0.56));
      sim.roadWidth = Math.min(w - 32, maxRoad);
      sim.laneWidth = sim.roadWidth / LANE_COUNT;
      sim.roadLeft = (w - sim.roadWidth) / 2;
      sim.playerY = h - Math.max(125, h * 0.2);
      if (sim.playerPixelX === 0) {
        sim.playerPixelX = w / 2;
      }
      const halfCar = 26;
      sim.playerPixelX = Math.max(
        sim.roadLeft + halfCar,
        Math.min(sim.roadLeft + sim.roadWidth - halfCar, sim.playerPixelX)
      );
      roadGeomRef.current = {
        roadLeft: sim.roadLeft,
        roadWidth: sim.roadWidth,
        width: w,
      };
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = window.innerWidth;
      const h = window.innerHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      computeRoadGeometry(w, h);
    };

    resize();
    sim.playerPixelX = sim.width / 2;
    window.addEventListener('resize', resize);

    const getLaneCenter = (lane: number) => sim.roadLeft + sim.laneWidth * (lane + 0.5);

    const addFloatingText = (x: number, y: number, text: string, color: string) => {
      sim.texts.push({ x, y, text, color, life: 0.95, maxLife: 0.95 });
    };

    const spawnBurst = (x: number, y: number, color: string, count = 12) => {
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
        const spd = 70 + Math.random() * 190;
        sim.particles.push({
          x,
          y,
          vx: Math.cos(angle) * spd,
          vy: Math.sin(angle) * spd,
          radius: 1.8 + Math.random() * 3.2,
          color,
          life: 0.4 + Math.random() * 0.25,
          maxLife: 0.65,
        });
      }
    };

    const spawnTrafficOrCone = () => {
      const difficulty = Math.min(1, sim.distanceKm / 8);
      const isCone = Math.random() < 0.2;
      const lane = Math.floor(Math.random() * LANE_COUNT);
      const x = getLaneCenter(lane);

      const tooClose = sim.entities.some(
        (e) => (e.kind === 'traffic' || e.kind === 'cone') && e.lane === lane && e.y < 145
      );
      if (tooClose) return;

      const blockedLanes = new Set(
        sim.entities
          .filter((e) => (e.kind === 'traffic' || e.kind === 'cone') && e.y < 165)
          .map((e) => e.lane)
      );
      if (blockedLanes.size >= LANE_COUNT - 1 && !blockedLanes.has(lane)) {
        return;
      }

      if (isCone) {
        sim.entities.push({
          id: entityIdCounter++,
          kind: 'cone',
          lane,
          x,
          y: -60,
          w: 28,
          h: 28,
          speedDiff: 0,
          color: '#F97316',
          pulsePhase: Math.random() * Math.PI * 2,
        });
      } else {
        const roll = Math.random();
        const vehicleShape: 'compact' | 'sedan' | 'suv' | 'truck' =
          roll < 0.28 ? 'compact' : roll < 0.62 ? 'sedan' : roll < 0.85 ? 'suv' : 'truck';
        const w = vehicleShape === 'truck' ? 50 : vehicleShape === 'suv' ? 44 : 40;
        const h =
          vehicleShape === 'truck'
            ? 124
            : vehicleShape === 'suv'
            ? 88
            : vehicleShape === 'sedan'
            ? 80
            : 68;
        const speedDiff =
          vehicleShape === 'truck'
            ? 245 + difficulty * 60
            : 175 + Math.random() * 115 + difficulty * 70;
        const blinkerSide: -1 | 0 | 1 =
          Math.random() < 0.18 ? (Math.random() < 0.5 ? -1 : 1) : 0;

        sim.entities.push({
          id: entityIdCounter++,
          kind: 'traffic',
          lane,
          x,
          y: -h,
          w,
          h,
          speedDiff,
          color: TRAFFIC_PAINTS[Math.floor(Math.random() * TRAFFIC_PAINTS.length)],
          vehicleShape,
          pulsePhase: Math.random() * Math.PI * 2,
          blinkerSide,
        });
      }
    };

    const spawnPickup = () => {
      const lane = Math.floor(Math.random() * LANE_COUNT);
      const x = getLaneCenter(lane);
      const blocked = sim.entities.some(
        (e) => (e.kind === 'traffic' || e.kind === 'cone') && e.lane === lane && e.y < 110
      );
      if (blocked) return;

      sim.entities.push({
        id: entityIdCounter++,
        kind: 'orb',
        lane,
        x,
        y: -40,
        w: 28,
        h: 28,
        speedDiff: 40,
        color: '#10B981',
        pulsePhase: Math.random() * Math.PI * 2,
      });
    };

    const spawnSpecialPickup = () => {
      const lane = Math.floor(Math.random() * LANE_COUNT);
      const x = getLaneCenter(lane);
      const roll = Math.random();
      const kind: EntityKind =
        roll < 0.36
          ? 'supercharger'
          : roll < 0.66
          ? 'autopilot'
          : roll < 0.86
          ? 'magnet'
          : 'rainbow';

      sim.entities.push({
        id: entityIdCounter++,
        kind,
        lane,
        x,
        y: -60,
        w: kind === 'supercharger' ? sim.laneWidth * 0.84 : 34,
        h: kind === 'supercharger' ? 32 : 34,
        speedDiff: 20,
        color:
          kind === 'supercharger'
            ? '#10B981'
            : kind === 'autopilot'
            ? '#3E6AE1'
            : kind === 'magnet'
            ? '#F59E0B'
            : '#EC4899',
        pulsePhase: 0,
      });
    };

    const FUN_MESSAGES = [
      'SORTIE : MARS 225M KM',
      'MODE PLAID : ACCROCHEZ-VOUS',
      'GIGA FACTORY -> 42 KM',
      '100% ÉLECTRIQUE · 0% STRESS',
      'ATTENTION : CYBERTRUCK',
      'SUPERCHARGEUR V4 · 250 KW',
    ];

    const GANTRY_MESSAGES = [
      'VITESSE PLAID AUTORISÉE',
      'AUTOPILOT EN VEILLE',
      'BON TRAJET EN TESLA',
      'SECTEUR HYPERLOOP',
    ];

    const spawnFunProp = () => {
      const side: -1 | 1 = Math.random() < 0.5 ? -1 : 1;
      const shoulderWidth = sim.roadLeft;
      const hasShoulderRoom = shoulderWidth > 90;
      const roll = Math.random();

      let kind: FunPropKind;
      if (!hasShoulderRoom && viewModeRef.current === '2d') {
        kind = roll < 0.5 ? 'gantry' : 'starlink';
      } else if (roll < 0.28) {
        kind = 'billboard';
      } else if (roll < 0.48) {
        kind = 'falcon';
      } else if (roll < 0.66) {
        kind = 'optimus';
      } else if (roll < 0.82) {
        kind = 'starman';
      } else if (roll < 0.92) {
        kind = 'starlink';
      } else {
        kind = 'gantry';
      }

      const marginX =
        side < 0
          ? Math.max(48, sim.roadLeft - 85)
          : Math.min(sim.width - 48, sim.roadLeft + sim.roadWidth + 85);

      const label =
        kind === 'billboard'
          ? FUN_MESSAGES[Math.floor(Math.random() * FUN_MESSAGES.length)]
          : kind === 'gantry'
          ? GANTRY_MESSAGES[Math.floor(Math.random() * GANTRY_MESSAGES.length)]
          : kind === 'starman'
          ? "DON'T PANIC"
          : kind === 'optimus'
          ? 'SALUT !'
          : '';

      sim.funProps.push({
        kind,
        side,
        x: kind === 'gantry' ? sim.roadLeft + sim.roadWidth / 2 : marginX,
        y: -140,
        vx: kind === 'starman' ? -side * 14 : kind === 'starlink' ? -side * 22 : 0,
        vyFactor: kind === 'starlink' ? 0.45 : kind === 'starman' ? 0.65 : 1.0,
        label,
        phase: Math.random() * Math.PI * 2,
      });
    };

    const emitHud = () => {
      const sector = getSectorInfo(sim.distanceKm);
      const boosting =
        (keyInputRef.current.boost || externalControlsRef.current.boost) && sim.batteryPct > 6;
      onHudUpdate({
        score: Math.floor(sim.score),
        distanceKm: sim.distanceKm,
        speedKmh: Math.round(sim.speedKmh),
        powerKw: Math.round(sim.powerKw),
        batteryPct: Math.max(0, Math.min(100, sim.batteryPct)),
        armor: sim.armor,
        maxArmor: sim.maxArmor,
        combo: sim.combo,
        isBoosting: boosting,
        autopilotTimer: sim.autopilotTimer,
        overchargeTimer: sim.overchargeTimer,
        magnetTimer: sim.magnetTimer,
        sectorName: sector.name,
        gameOverReason: null,
      });
    };

    emitHud();

    // =========================================================================
    // 2D TOP-DOWN RENDER HELPERS
    // =========================================================================

    const drawPlayerTesla2D = (cx: number, cy: number, tilt: number, spec: VehicleSpec) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(tilt);

      const isCyber = spec.id === 'cybertruck';
      const isModelS = spec.id === 'model-s';
      const w = isCyber ? 46 : isModelS ? 44 : 41;
      const h = isCyber ? 92 : isModelS ? 90 : 84;

      if (sim.autopilotTimer > 0) {
        const pulse = 0.75 + Math.sin(performance.now() * 0.01) * 0.25;
        ctx.save();
        ctx.strokeStyle = `rgba(62, 106, 225, ${0.85 * pulse})`;
        ctx.fillStyle = 'rgba(62, 106, 225, 0.13)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(0, 0, w * 0.94, h * 0.72, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      if (sim.invulnTimer > 0 && Math.floor(sim.invulnTimer * 14) % 2 === 0) {
        ctx.globalAlpha = 0.45;
      }

      const beamLength = 210;
      const leftBeam = ctx.createLinearGradient(-w * 0.28, -h / 2, -w * 0.55, -h / 2 - beamLength);
      leftBeam.addColorStop(0, 'rgba(241, 245, 249, 0.34)');
      leftBeam.addColorStop(0.45, 'rgba(226, 232, 240, 0.12)');
      leftBeam.addColorStop(1, 'rgba(226, 232, 240, 0)');
      ctx.fillStyle = leftBeam;
      ctx.beginPath();
      ctx.moveTo(-w * 0.36, -h / 2 + 4);
      ctx.lineTo(-w * 1.45, -h / 2 - beamLength);
      ctx.lineTo(w * 0.2, -h / 2 - beamLength);
      ctx.lineTo(-w * 0.12, -h / 2 + 4);
      ctx.closePath();
      ctx.fill();

      const rightBeam = ctx.createLinearGradient(w * 0.28, -h / 2, w * 0.55, -h / 2 - beamLength);
      rightBeam.addColorStop(0, 'rgba(241, 245, 249, 0.34)');
      rightBeam.addColorStop(0.45, 'rgba(226, 232, 240, 0.12)');
      rightBeam.addColorStop(1, 'rgba(226, 232, 240, 0)');
      ctx.fillStyle = rightBeam;
      ctx.beginPath();
      ctx.moveTo(w * 0.12, -h / 2 + 4);
      ctx.lineTo(-w * 0.2, -h / 2 - beamLength);
      ctx.lineTo(w * 1.45, -h / 2 - beamLength);
      ctx.lineTo(w * 0.36, -h / 2 + 4);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
      ctx.beginPath();
      ctx.ellipse(0, 3, w * 0.58, h * 0.53, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#090B0F';
      ctx.save();
      ctx.translate(-w * 0.49, -h * 0.28);
      ctx.rotate(tilt * 1.4);
      ctx.fillRect(-3, -9, 5, 18);
      ctx.restore();

      ctx.save();
      ctx.translate(w * 0.49, -h * 0.28);
      ctx.rotate(tilt * 1.4);
      ctx.fillRect(-2, -9, 5, 18);
      ctx.restore();

      ctx.fillRect(-w * 0.51, h * 0.18, 5, 18);
      ctx.fillRect(w * 0.46, h * 0.18, 5, 18);

      if (isCyber) {
        const steelGrad = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
        steelGrad.addColorStop(0, '#CBD5E1');
        steelGrad.addColorStop(0.45, '#94A3B8');
        steelGrad.addColorStop(1, '#64748B');
        ctx.fillStyle = steelGrad;
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 1.2;

        ctx.beginPath();
        ctx.moveTo(-w * 0.44, -h * 0.38);
        ctx.lineTo(-w * 0.28, -h * 0.5);
        ctx.lineTo(w * 0.28, -h * 0.5);
        ctx.lineTo(w * 0.44, -h * 0.38);
        ctx.lineTo(w * 0.48, h * 0.45);
        ctx.lineTo(w * 0.34, h * 0.5);
        ctx.lineTo(-w * 0.34, h * 0.5);
        ctx.lineTo(-w * 0.48, h * 0.45);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = 'rgba(255,255,255,0.14)';
        ctx.beginPath();
        ctx.moveTo(-w * 0.28, -h * 0.5);
        ctx.lineTo(0, -h * 0.5);
        ctx.lineTo(0, h * 0.5);
        ctx.lineTo(-w * 0.34, h * 0.5);
        ctx.lineTo(-w * 0.48, h * 0.45);
        ctx.lineTo(-w * 0.44, -h * 0.38);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#090D16';
        ctx.beginPath();
        ctx.moveTo(-w * 0.36, -h * 0.24);
        ctx.lineTo(w * 0.36, -h * 0.24);
        ctx.lineTo(w * 0.3, -h * 0.02);
        ctx.lineTo(-w * 0.3, -h * 0.02);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#1E293B';
        ctx.fillRect(-w * 0.34, h * 0.03, w * 0.68, h * 0.39);

        ctx.fillStyle = '#E0F2FE';
        ctx.fillRect(-w * 0.33, -h * 0.49, w * 0.66, 3.5);
        ctx.fillStyle = '#EF4444';
        ctx.fillRect(-w * 0.36, h * 0.46, w * 0.72, 3.5);
      } else {
        const bodyGrad = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
        if (isModelS) {
          bodyGrad.addColorStop(0, '#CBD5E1');
          bodyGrad.addColorStop(0.32, '#FFFFFF');
          bodyGrad.addColorStop(0.7, '#F1F5F9');
          bodyGrad.addColorStop(1, '#94A3B8');
        } else {
          bodyGrad.addColorStop(0, '#991B1B');
          bodyGrad.addColorStop(0.32, '#EF4444');
          bodyGrad.addColorStop(0.65, '#DC2626');
          bodyGrad.addColorStop(1, '#7F1D1D');
        }

        ctx.fillStyle = bodyGrad;
        ctx.beginPath();
        ctx.roundRect(-w / 2, -h / 2, w, h, 14);
        ctx.fill();

        ctx.strokeStyle = 'rgba(255,255,255,0.28)';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = 'rgba(255,255,255,0.14)';
        ctx.beginPath();
        ctx.moveTo(-w * 0.28, -h * 0.44);
        ctx.quadraticCurveTo(0, -h * 0.48, w * 0.28, -h * 0.44);
        ctx.lineTo(w * 0.22, -h * 0.16);
        ctx.lineTo(-w * 0.22, -h * 0.16);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = spec.bodyColor;
        ctx.beginPath();
        ctx.ellipse(-w * 0.54, -h * 0.16, 4.5, 2.5, -0.25, 0, Math.PI * 2);
        ctx.ellipse(w * 0.54, -h * 0.16, 4.5, 2.5, 0.25, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#090E1A';
        ctx.beginPath();
        ctx.roundRect(-w * 0.36, -h * 0.19, w * 0.72, h * 0.56, 9);
        ctx.fill();

        ctx.fillStyle = 'rgba(255,255,255,0.05)';
        ctx.fillRect(-w * 0.28, -h * 0.04, w * 0.22, h * 0.14);
        ctx.fillRect(w * 0.06, -h * 0.04, w * 0.22, h * 0.14);

        ctx.fillStyle = 'rgba(255,255,255,0.09)';
        ctx.beginPath();
        ctx.moveTo(-w * 0.28, -h * 0.15);
        ctx.lineTo(-w * 0.05, -h * 0.15);
        ctx.lineTo(-w * 0.16, h * 0.32);
        ctx.lineTo(-w * 0.3, h * 0.32);
        ctx.closePath();
        ctx.fill();

        if (isModelS) {
          ctx.fillStyle = '#1E293B';
          ctx.fillRect(-w * 0.35, h * 0.43, w * 0.7, 2.5);
        }

        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(-w * 0.38, -h * 0.48, w * 0.22, 3);
        ctx.fillRect(w * 0.16, -h * 0.48, w * 0.22, 3);

        ctx.fillStyle = '#EF4444';
        ctx.fillRect(-w * 0.38, h * 0.45, w * 0.24, 3.5);
        ctx.fillRect(w * 0.14, h * 0.45, w * 0.24, 3.5);
      }

      if (sim.brakingVisual || sim.regenFlashTimer > 0) {
        ctx.fillStyle =
          sim.regenFlashTimer > 0 ? 'rgba(16, 185, 129, 0.35)' : 'rgba(239, 68, 68, 0.55)';
        ctx.beginPath();
        ctx.ellipse(-w * 0.26, h * 0.48, 12, 7, 0, 0, Math.PI * 2);
        ctx.ellipse(w * 0.26, h * 0.48, 12, 7, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      const boosting =
        (keyInputRef.current.boost || externalControlsRef.current.boost) && sim.batteryPct > 6;
      if (boosting) {
        const flicker = 16 + Math.random() * 16;
        const grad = ctx.createLinearGradient(0, h / 2, 0, h / 2 + flicker + 18);
        grad.addColorStop(0, 'rgba(96, 165, 250, 0.95)');
        grad.addColorStop(0.5, 'rgba(62, 106, 225, 0.5)');
        grad.addColorStop(1, 'rgba(62, 106, 225, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(-w * 0.26, h / 2);
        ctx.lineTo(w * 0.26, h / 2);
        ctx.lineTo(0, h / 2 + flicker + 18);
        ctx.closePath();
        ctx.fill();
      }

      ctx.restore();
    };

    const drawTrafficCar2D = (e: RoadEntity, nowSec: number) => {
      ctx.save();
      ctx.translate(e.x, e.y);

      const dy = sim.playerY - e.y;
      const dx = Math.abs(sim.playerPixelX - e.x);
      if (dy > 0 && dy < 230 && dx < sim.laneWidth * 0.8) {
        const critical = dy < 120;
        ctx.strokeStyle = critical ? 'rgba(239, 68, 68, 0.85)' : 'rgba(245, 158, 11, 0.65)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(-e.w / 2 - 6, -e.h / 2 - 6, e.w + 12, e.h + 12, 12);
        ctx.stroke();
      }

      const headGrad = ctx.createLinearGradient(0, -e.h / 2, 0, -e.h / 2 - 75);
      headGrad.addColorStop(0, 'rgba(226, 232, 240, 0.16)');
      headGrad.addColorStop(1, 'rgba(226, 232, 240, 0)');
      ctx.fillStyle = headGrad;
      ctx.beginPath();
      ctx.moveTo(-e.w * 0.35, -e.h / 2);
      ctx.lineTo(-e.w * 0.85, -e.h / 2 - 75);
      ctx.lineTo(e.w * 0.85, -e.h / 2 - 75);
      ctx.lineTo(e.w * 0.35, -e.h / 2);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.beginPath();
      ctx.roundRect(-e.w / 2 + 2, -e.h / 2 + 5, e.w, e.h, 10);
      ctx.fill();

      const carGrad = ctx.createLinearGradient(-e.w / 2, 0, e.w / 2, 0);
      carGrad.addColorStop(0, '#1E293B');
      carGrad.addColorStop(0.5, e.color);
      carGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = carGrad;
      ctx.beginPath();
      ctx.roundRect(-e.w / 2, -e.h / 2, e.w, e.h, e.vehicleShape === 'truck' ? 5 : 10);
      ctx.fill();

      if (e.vehicleShape === 'truck') {
        ctx.fillStyle = '#334155';
        ctx.beginPath();
        ctx.roundRect(-e.w * 0.44, -e.h * 0.48, e.w * 0.88, e.h * 0.2, 4);
        ctx.fill();
        ctx.fillStyle = '#090D16';
        ctx.fillRect(-e.w * 0.38, -e.h * 0.45, e.w * 0.76, e.h * 0.08);
        ctx.fillStyle = '#CBD5E1';
        ctx.fillRect(-e.w * 0.45, -e.h * 0.24, e.w * 0.9, e.h * 0.7);
        ctx.strokeStyle = 'rgba(15,23,42,0.18)';
        ctx.lineWidth = 1;
        for (let y = -e.h * 0.16; y < e.h * 0.44; y += 14) {
          ctx.beginPath();
          ctx.moveTo(-e.w * 0.44, y);
          ctx.lineTo(e.w * 0.44, y);
          ctx.stroke();
        }
      } else {
        ctx.fillStyle = '#090D16';
        ctx.beginPath();
        ctx.roundRect(-e.w * 0.36, -e.h * 0.26, e.w * 0.72, e.h * 0.56, 6);
        ctx.fill();

        ctx.fillStyle = e.color;
        ctx.beginPath();
        ctx.roundRect(-e.w * 0.32, -e.h * 0.08, e.w * 0.64, e.h * 0.28, 4);
        ctx.fill();
      }

      ctx.fillStyle = '#E2E8F0';
      ctx.fillRect(-e.w * 0.38, -e.h * 0.48, e.w * 0.2, 2.5);
      ctx.fillRect(e.w * 0.18, -e.h * 0.48, e.w * 0.2, 2.5);

      ctx.fillStyle = '#EF4444';
      ctx.fillRect(-e.w * 0.38, e.h * 0.45, e.w * 0.22, 3.5);
      ctx.fillRect(e.w * 0.16, e.h * 0.45, e.w * 0.22, 3.5);
      ctx.fillStyle = 'rgba(239, 68, 68, 0.22)';
      ctx.beginPath();
      ctx.ellipse(0, e.h * 0.48, e.w * 0.46, 8, 0, 0, Math.PI * 2);
      ctx.fill();

      if (e.blinkerSide && Math.floor(nowSec * 3.2) % 2 === 0) {
        ctx.fillStyle = '#F59E0B';
        const bx = e.blinkerSide < 0 ? -e.w * 0.44 : e.w * 0.34;
        ctx.fillRect(bx, e.h * 0.42, 4, 4);
      }

      ctx.restore();
    };

    const drawEntity2D = (e: RoadEntity, nowSec: number) => {
      if (e.kind === 'traffic') {
        drawTrafficCar2D(e, nowSec);
        return;
      }

      ctx.save();
      ctx.translate(e.x, e.y);

      if (e.kind === 'cone') {
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.beginPath();
        ctx.ellipse(0, 4, 14, 10, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#EA580C';
        ctx.beginPath();
        ctx.roundRect(-12, -12, 24, 24, 4);
        ctx.fill();

        ctx.fillStyle = '#F97316';
        ctx.beginPath();
        ctx.arc(0, 0, 9, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#F8FAFC';
        ctx.beginPath();
        ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (e.kind === 'orb') {
        const scale = 1 + Math.sin(nowSec * 6 + e.pulsePhase) * 0.1;
        ctx.scale(scale, scale);

        const glow = ctx.createRadialGradient(0, 0, 3, 0, 0, 24);
        glow.addColorStop(0, 'rgba(16, 185, 129, 0.85)');
        glow.addColorStop(1, 'rgba(16, 185, 129, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, 0, 24, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#10B981';
        ctx.beginPath();
        ctx.arc(0, 0, 12, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ECFDF5';
        ctx.beginPath();
        ctx.moveTo(2, -7);
        ctx.lineTo(-5, 1);
        ctx.lineTo(0, 1);
        ctx.lineTo(-2, 7);
        ctx.lineTo(5, -1);
        ctx.lineTo(0, -1);
        ctx.closePath();
        ctx.fill();
      } else if (e.kind === 'supercharger') {
        ctx.fillStyle = 'rgba(16, 185, 129, 0.22)';
        ctx.strokeStyle = '#10B981';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(-e.w / 2, -e.h / 2, e.w, e.h, 8);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#ECFDF5';
        ctx.font = '700 11px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('V4 +25%', 0, 1);
      } else if (e.kind === 'autopilot') {
        const scale = 1 + Math.sin(nowSec * 5) * 0.08;
        ctx.scale(scale, scale);

        ctx.fillStyle = 'rgba(62, 106, 225, 0.28)';
        ctx.strokeStyle = '#60A5FA';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#EFF6FF';
        ctx.font = '700 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('FSD', 0, 1);
      } else if (e.kind === 'magnet') {
        const scale = 1 + Math.sin(nowSec * 5) * 0.08;
        ctx.scale(scale, scale);

        ctx.fillStyle = 'rgba(245, 158, 11, 0.25)';
        ctx.strokeStyle = '#FBBF24';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#FEF3C7';
        ctx.font = '700 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('REGEN', 0, 1);
      } else if (e.kind === 'rainbow') {
        const scale = 1 + Math.sin(nowSec * 7) * 0.12;
        ctx.scale(scale, scale);

        const hue = (nowSec * 180) % 360;
        ctx.fillStyle = `hsla(${hue}, 90%, 60%, 0.28)`;
        ctx.strokeStyle = `hsl(${hue}, 95%, 65%)`;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, 17, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('FÊTE', 0, 1);
      }

      ctx.restore();
    };

    const drawFunProp2D = (fp: FunProp, nowSec: number) => {
      ctx.save();
      ctx.translate(fp.x, fp.y);

      if (fp.kind === 'billboard') {
        const w = 132;
        const h = 46;
        ctx.fillStyle = '#0F172A';
        ctx.strokeStyle = '#3E6AE1';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(-w / 2, -h / 2, w, h, 8);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#475569';
        ctx.fillRect(fp.side < 0 ? w / 2 - 4 : -w / 2 - 12, -3, 16, 6);

        ctx.fillStyle = '#E2E8F0';
        ctx.font = '700 9.5px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(fp.label, 0, 0, w - 12);
      } else if (fp.kind === 'falcon') {
        ctx.fillStyle = '#1E293B';
        ctx.strokeStyle = '#94A3B8';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(0, 26, 26, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.font = '700 14px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = 'rgba(248, 250, 252, 0.35)';
        ctx.fillText('X', 0, 26);

        const hoverY = Math.sin(nowSec * 5 + fp.phase) * 4;
        const flameH = 16 + Math.random() * 10;
        const fGrad = ctx.createLinearGradient(0, 6 + hoverY, 0, 6 + hoverY + flameH);
        fGrad.addColorStop(0, '#FEF08A');
        fGrad.addColorStop(0.5, '#F97316');
        fGrad.addColorStop(1, 'rgba(239, 68, 68, 0)');
        ctx.fillStyle = fGrad;
        ctx.beginPath();
        ctx.moveTo(-6, 6 + hoverY);
        ctx.lineTo(6, 6 + hoverY);
        ctx.lineTo(0, 6 + hoverY + flameH);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#F8FAFC';
        ctx.fillRect(-6, -34 + hoverY, 12, 40);
        ctx.fillStyle = '#0F172A';
        ctx.fillRect(-6, -24 + hoverY, 12, 5);
        ctx.strokeStyle = '#94A3B8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-6, 2 + hoverY);
        ctx.lineTo(-14, 12 + hoverY);
        ctx.moveTo(6, 2 + hoverY);
        ctx.lineTo(14, 12 + hoverY);
        ctx.stroke();
      } else if (fp.kind === 'optimus') {
        ctx.fillStyle = '#1E293B';
        ctx.beginPath();
        ctx.roundRect(-24, -18, 48, 36, 8);
        ctx.fill();

        ctx.fillStyle = '#E2E8F0';
        ctx.beginPath();
        ctx.roundRect(-8, -4, 16, 18, 4);
        ctx.fill();
        ctx.fillStyle = '#0F172A';
        ctx.beginPath();
        ctx.arc(0, -10, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#38BDF8';
        ctx.fillRect(-4, -11, 8, 2.5);

        const wave = Math.sin(nowSec * 9 + fp.phase) * 0.6;
        ctx.save();
        ctx.translate(8, -1);
        ctx.rotate(-0.8 + wave);
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(14, -6);
        ctx.stroke();
        ctx.restore();

        ctx.fillStyle = '#93C5FD';
        ctx.font = '700 10px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(fp.label, 0, -24);
      } else if (fp.kind === 'starman') {
        ctx.rotate(0.28 * fp.side);
        ctx.fillStyle = '#DC2626';
        ctx.beginPath();
        ctx.roundRect(-14, -26, 28, 52, 9);
        ctx.fill();
        ctx.fillStyle = '#0F172A';
        ctx.fillRect(-10, -8, 20, 22);
        ctx.fillStyle = '#F8FAFC';
        ctx.beginPath();
        ctx.arc(0, 2, 5.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.rotate(-0.28 * fp.side);
        ctx.fillStyle = '#FCA5A5';
        ctx.font = '700 9.5px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(fp.label, 0, -34);
      } else if (fp.kind === 'starlink') {
        for (let s = 0; s < 5; s++) {
          const sx = (s - 2) * 14;
          const sy = (s - 2) * -8;
          ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
          ctx.beginPath();
          ctx.arc(sx, sy, 2.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
          ctx.beginPath();
          ctx.arc(sx, sy, 6, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (fp.kind === 'gantry') {
        const gw = sim.roadWidth + 16;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
        ctx.lineWidth = 1.5;
        ctx.fillRect(-gw / 2, -16, gw, 32);
        ctx.strokeRect(-gw / 2, -16, gw, 32);

        ctx.fillStyle = '#38BDF8';
        ctx.font = '700 12px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(fp.label, 0, 0);
      }

      ctx.restore();
    };

    const render2DScene = (nowSec: number, spec: VehicleSpec, state: GameState) => {
      const sector = getSectorInfo(sim.distanceKm);
      const { width, height, roadLeft, roadWidth, laneWidth } = sim;

      ctx.fillStyle = sector.bgTint;
      ctx.fillRect(0, 0, width, height);

      ctx.save();
      ctx.beginPath();
      ctx.rect(roadLeft, 0, roadWidth, height);
      ctx.clip();

      if (asphaltPattern) {
        ctx.translate(0, sim.roadScroll % 128);
        ctx.fillStyle = asphaltPattern;
        ctx.fillRect(roadLeft, -128, roadWidth, height + 256);
      } else {
        ctx.fillStyle = '#151A24';
        ctx.fillRect(roadLeft, 0, roadWidth, height);
      }
      ctx.restore();

      const edgeShadowLeft = ctx.createLinearGradient(roadLeft, 0, roadLeft + 26, 0);
      edgeShadowLeft.addColorStop(0, 'rgba(0,0,0,0.45)');
      edgeShadowLeft.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = edgeShadowLeft;
      ctx.fillRect(roadLeft, 0, 26, height);

      const edgeShadowRight = ctx.createLinearGradient(
        roadLeft + roadWidth - 26,
        0,
        roadLeft + roadWidth,
        0
      );
      edgeShadowRight.addColorStop(0, 'rgba(0,0,0,0)');
      edgeShadowRight.addColorStop(1, 'rgba(0,0,0,0.45)');
      ctx.fillStyle = edgeShadowRight;
      ctx.fillRect(roadLeft + roadWidth - 26, 0, 26, height);

      ctx.fillStyle = '#1E2430';
      ctx.fillRect(roadLeft - 14, 0, 14, height);
      ctx.fillRect(roadLeft + roadWidth, 0, 14, height);

      const postSpacing = 280;
      const offset = sim.roadScroll % postSpacing;
      for (let y = offset - postSpacing; y < height + postSpacing; y += postSpacing) {
        const poolLeft = ctx.createRadialGradient(roadLeft + 45, y, 8, roadLeft + 45, y, 130);
        poolLeft.addColorStop(0, sector.lampColor);
        poolLeft.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = poolLeft;
        ctx.fillRect(roadLeft, y - 130, 175, 260);

        const poolRight = ctx.createRadialGradient(
          roadLeft + roadWidth - 45,
          y,
          8,
          roadLeft + roadWidth - 45,
          y,
          130
        );
        poolRight.addColorStop(0, sector.lampColor);
        poolRight.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = poolRight;
        ctx.fillRect(roadLeft + roadWidth - 175, y - 130, 175, 260);

        ctx.fillStyle = '#334155';
        ctx.fillRect(roadLeft - 36, y - 2, 42, 4);
        ctx.fillRect(roadLeft + roadWidth - 6, y - 2, 42, 4);

        ctx.fillStyle = '#F8FAFC';
        ctx.fillRect(roadLeft + 2, y - 3, 6, 6);
        ctx.fillRect(roadLeft + roadWidth - 8, y - 3, 6, 6);

        ctx.fillStyle = sector.edgeGlow;
        ctx.fillRect(roadLeft - 10, y + 120, 4, 10);
        ctx.fillRect(roadLeft + roadWidth + 6, y + 120, 4, 10);
      }

      const stationCycle = 1400;
      const stationY = (sim.roadScroll % stationCycle) - 180;
      if (stationY > -160 && stationY < height + 160 && roadLeft > 72) {
        const sx = roadLeft + roadWidth + 24;
        ctx.fillStyle = '#1E293B';
        ctx.fillRect(sx, stationY, 44, 120);
        ctx.strokeStyle = '#E82127';
        ctx.lineWidth = 2;
        ctx.strokeRect(sx, stationY, 44, 120);
        for (let k = 0; k < 4; k++) {
          ctx.fillStyle = '#F8FAFC';
          ctx.fillRect(sx + 10, stationY + 14 + k * 26, 16, 10);
          ctx.fillStyle = '#E82127';
          ctx.fillRect(sx + 26, stationY + 14 + k * 26, 5, 10);
        }
      }

      ctx.fillStyle = sim.autopilotTimer > 0 ? '#3E6AE1' : 'rgba(241, 245, 249, 0.65)';
      ctx.fillRect(roadLeft + 4, 0, 3, height);
      ctx.fillRect(roadLeft + roadWidth - 7, 0, 3, height);

      const dashCycle = 96;
      const dashOffset = sim.roadScroll % dashCycle;
      ctx.fillStyle =
        sim.autopilotTimer > 0 ? 'rgba(96, 165, 250, 0.6)' : 'rgba(203, 213, 225, 0.36)';
      for (let i = 1; i < LANE_COUNT; i++) {
        const lx = roadLeft + laneWidth * i;
        for (let y = dashOffset - dashCycle; y < height + dashCycle; y += dashCycle) {
          ctx.fillRect(lx - 1.5, y, 3, 42);
        }
      }

      for (const m of sim.tireMarks) {
        ctx.strokeStyle = `rgba(5, 7, 11, ${m.alpha})`;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(m.x1, m.y1);
        ctx.lineTo(m.x2, m.y2);
        ctx.stroke();
      }

      if (state === 'PLAYING' || state === 'PAUSED') {
        if (sim.rainbowTimer > 0) {
          const bands = ['#EF4444', '#F59E0B', '#10B981', '#3B82F6', '#8B5CF6'];
          const bandW = 36 / bands.length;
          for (let b = 0; b < bands.length; b++) {
            const xOffset = -18 + b * bandW;
            const rGrad = ctx.createLinearGradient(0, sim.playerY, 0, sim.playerY - 230);
            rGrad.addColorStop(0, bands[b]);
            rGrad.addColorStop(1, 'rgba(255,255,255,0)');
            ctx.globalAlpha = 0.45;
            ctx.fillStyle = rGrad;
            ctx.beginPath();
            ctx.moveTo(sim.playerPixelX + xOffset, sim.playerY - 20);
            ctx.lineTo(sim.playerPixelX + xOffset + bandW, sim.playerY - 20);
            ctx.lineTo(
              sim.playerPixelX + xOffset + bandW + sim.playerTilt * 140,
              sim.playerY - 230
            );
            ctx.lineTo(sim.playerPixelX + xOffset + sim.playerTilt * 140, sim.playerY - 230);
            ctx.closePath();
            ctx.fill();
          }
          ctx.globalAlpha = 1;
        } else {
          const pathGrad = ctx.createLinearGradient(0, sim.playerY, 0, sim.playerY - 220);
          pathGrad.addColorStop(
            0,
            sim.autopilotTimer > 0 ? 'rgba(62, 106, 225, 0.44)' : 'rgba(62, 106, 225, 0.18)'
          );
          pathGrad.addColorStop(1, 'rgba(62, 106, 225, 0)');
          ctx.fillStyle = pathGrad;
          ctx.beginPath();
          ctx.moveTo(sim.playerPixelX - 18, sim.playerY - 20);
          ctx.lineTo(sim.playerPixelX + 18, sim.playerY - 20);
          ctx.lineTo(sim.playerPixelX + 18 + sim.playerTilt * 140, sim.playerY - 220);
          ctx.lineTo(sim.playerPixelX - 18 + sim.playerTilt * 140, sim.playerY - 220);
          ctx.closePath();
          ctx.fill();
        }
      }

      for (const fp of sim.funProps) {
        if (fp.kind !== 'gantry') drawFunProp2D(fp, nowSec);
      }

      for (const e of sim.entities) {
        drawEntity2D(e, nowSec);
      }

      if (state !== 'TITLE_MENU') {
        drawPlayerTesla2D(sim.playerPixelX, sim.playerY, sim.playerTilt, spec);
      } else {
        drawPlayerTesla2D(sim.width / 2, sim.height * 0.78, 0, spec);
      }

      for (const fp of sim.funProps) {
        if (fp.kind === 'gantry') drawFunProp2D(fp, nowSec);
      }

      for (const ws of sim.windStreaks) {
        ctx.strokeStyle = `rgba(226, 232, 240, ${ws.alpha})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(ws.x, ws.y);
        ctx.lineTo(ws.x, ws.y + ws.len);
        ctx.stroke();
      }

      for (const p of sim.particles) {
        ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      for (const t of sim.texts) {
        ctx.globalAlpha = Math.max(0, t.life / t.maxLife);
        ctx.fillStyle = t.color;
        ctx.font = '700 14px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(t.text, t.x, t.y);
      }
      ctx.globalAlpha = 1;
    };

    // =========================================================================
    // 3D PERSPECTIVE CHASE-CAM RENDERER
    // =========================================================================

    const render3DScene = (nowSec: number, spec: VehicleSpec, state: GameState) => {
      const sector = getSectorInfo(sim.distanceKm);
      const { width, height, roadLeft, roadWidth } = sim;

      const horizonY = height * 0.34;
      const Z_PLAYER = 9.0;
      const Z_NEAR = 2.6;
      const Z_FAR = 150.0;
      const ROAD_HALF_M = width < 520 ? 6.8 : 5.8;
      const focal = width * 0.56;
      const camH = (0.45 * height * Z_PLAYER) / Math.max(120, focal);

      const toNormU = (px: number) => ((px - roadLeft) / Math.max(1, roadWidth)) * 2 - 1;
      const playerU = state === 'TITLE_MENU' ? 0 : toNormU(sim.playerPixelX);
      const targetCamU = playerU * 0.58;
      sim.camU += (targetCamU - sim.camU) * 0.14;

      const mapYToZ = (y: number) => {
        if (y <= sim.playerY) {
          const t = Math.max(0, (sim.playerY - y) / Math.max(1, sim.playerY));
          return Z_PLAYER + Math.pow(t, 1.55) * (Z_FAR - Z_PLAYER);
        }
        return Math.max(2.1, Z_PLAYER - ((y - sim.playerY) / 140) * (Z_PLAYER - 2.1));
      };

      const project = (worldU: number, worldZ: number, worldY = 0) => {
        const dx = (worldU - sim.camU) * ROAD_HALF_M;
        const dy = worldY - camH;
        const scale = focal / Math.max(0.5, worldZ);
        return {
          x: width * 0.5 + dx * scale,
          y: horizonY - dy * scale,
          scale,
        };
      };

      // 1. Atmospheric Sky + Stars + Distant Horizon Silhouette
      const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY + 12);
      skyGrad.addColorStop(0, sector.skyTop);
      skyGrad.addColorStop(1, sector.skyHorizon);
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, width, horizonY + 12);

      // Twinkling stars & tiny Mars red dot
      for (const st of STARS) {
        const tw = 0.4 + 0.5 * Math.sin(nowSec * 2 + st.phase);
        ctx.fillStyle = `rgba(226, 232, 240, ${tw})`;
        ctx.fillRect(st.xFrac * width, st.yFrac * (horizonY * 0.88), st.size, st.size);
      }

      // Glowing Moon / Mars
      ctx.fillStyle = 'rgba(248, 113, 113, 0.75)';
      ctx.beginPath();
      ctx.arc(width * 0.18, horizonY * 0.28, 3, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(241, 245, 249, 0.9)';
      ctx.beginPath();
      ctx.arc(width * 0.82 - sim.camU * 14, horizonY * 0.26, 14, 0, Math.PI * 2);
      ctx.fill();

      // Distant mountain / skyline ridge along horizon
      ctx.fillStyle = '#0D1322';
      ctx.beginPath();
      ctx.moveTo(0, horizonY + 2);
      const ridgePoints = 10;
      for (let i = 0; i <= ridgePoints; i++) {
        const rx = (i / ridgePoints) * width;
        const rh = 12 + ((i * 29 + 7) % 24);
        ctx.lineTo(rx, horizonY - rh);
      }
      ctx.lineTo(width, horizonY + 2);
      ctx.closePath();
      ctx.fill();

      // Ground terrain below horizon
      ctx.fillStyle = sector.bgTint;
      ctx.fillRect(0, horizonY, width, height - horizonY);

      // 2. 3D Perspective Roadbed & Scrolling Tarmac Slices
      const segmentSizeM = 6.5;
      const scrollM = (sim.roadScroll * 0.055) % (segmentSizeM * 2);
      const numSlices = 28;
      // Build z boundaries from Z_FAR down to Z_NEAR
      const zList: number[] = [];
      for (let i = 0; i <= numSlices; i++) {
        const frac = i / numSlices;
        const z = Z_NEAR + Math.pow(1 - frac, 2.2) * (Z_FAR - Z_NEAR);
        zList.push(z);
      }

      for (let i = 0; i < numSlices; i++) {
        const zFar = zList[i];
        const zNear = zList[i + 1];

        const worldCoord = zFar + scrollM;
        const stripeIndex = Math.floor(worldCoord / segmentSizeM);
        const isAlt = ((stripeIndex % 2) + 2) % 2 === 0;

        const pFL = project(-1, zFar, 0);
        const pFR = project(1, zFar, 0);
        const pNL = project(-1, zNear, 0);
        const pNR = project(1, zNear, 0);

        // Asphalt polygon
        ctx.fillStyle = isAlt ? '#171D29' : '#131822';
        ctx.beginPath();
        ctx.moveTo(pFL.x, pFL.y);
        ctx.lineTo(pFR.x, pFR.y);
        ctx.lineTo(pNR.x, pNR.y);
        ctx.lineTo(pNL.x, pNL.y);
        ctx.closePath();
        ctx.fill();

        // 3D Raised Concrete Jersey Barriers (left & right)
        const bHeight = 0.65;
        const bWidthU = 0.065;
        const pFL_out = project(-1 - bWidthU, zFar, bHeight);
        const pFL_top = project(-1, zFar, bHeight);
        const pNL_out = project(-1 - bWidthU, zNear, bHeight);
        const pNL_top = project(-1, zNear, bHeight);

        // Left barrier inner face + top face
        ctx.fillStyle = isAlt ? '#283244' : '#1F2736';
        ctx.beginPath();
        ctx.moveTo(pFL.x, pFL.y);
        ctx.lineTo(pFL_top.x, pFL_top.y);
        ctx.lineTo(pNL_top.x, pNL_top.y);
        ctx.lineTo(pNL.x, pNL.y);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = isAlt ? '#334155' : '#293447';
        ctx.beginPath();
        ctx.moveTo(pFL_out.x, pFL_out.y);
        ctx.lineTo(pFL_top.x, pFL_top.y);
        ctx.lineTo(pNL_top.x, pNL_top.y);
        ctx.lineTo(pNL_out.x, pNL_out.y);
        ctx.closePath();
        ctx.fill();

        const pFR_out = project(1 + bWidthU, zFar, bHeight);
        const pFR_top = project(1, zFar, bHeight);
        const pNR_out = project(1 + bWidthU, zNear, bHeight);
        const pNR_top = project(1, zNear, bHeight);

        // Right barrier inner face + top face
        ctx.fillStyle = isAlt ? '#283244' : '#1F2736';
        ctx.beginPath();
        ctx.moveTo(pFR.x, pFR.y);
        ctx.lineTo(pFR_top.x, pFR_top.y);
        ctx.lineTo(pNR_top.x, pNR_top.y);
        ctx.lineTo(pNR.x, pNR.y);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = isAlt ? '#334155' : '#293447';
        ctx.beginPath();
        ctx.moveTo(pFR_out.x, pFR_out.y);
        ctx.lineTo(pFR_top.x, pFR_top.y);
        ctx.lineTo(pNR_top.x, pNR_top.y);
        ctx.lineTo(pNR_out.x, pNR_out.y);
        ctx.closePath();
        ctx.fill();

        // Shoulder glow lines
        ctx.strokeStyle = sim.autopilotTimer > 0 ? '#3E6AE1' : 'rgba(241, 245, 249, 0.55)';
        ctx.lineWidth = Math.max(1, pNL.scale * 0.08);
        ctx.beginPath();
        ctx.moveTo(pFL.x, pFL.y);
        ctx.lineTo(pNL.x, pNL.y);
        ctx.moveTo(pFR.x, pFR.y);
        ctx.lineTo(pNR.x, pNR.y);
        ctx.stroke();

        // Dashed lane lines
        if (isAlt) {
          ctx.strokeStyle =
            sim.autopilotTimer > 0 ? 'rgba(96, 165, 250, 0.72)' : 'rgba(203, 213, 225, 0.42)';
          ctx.lineWidth = Math.max(1, pNL.scale * 0.07);
          for (let laneIdx = 1; laneIdx < LANE_COUNT; laneIdx++) {
            const laneU = -1 + (laneIdx / LANE_COUNT) * 2;
            const lF = project(laneU, zFar, 0);
            const lN = project(laneU, zNear, 0);
            ctx.beginPath();
            ctx.moveTo(lF.x, lF.y);
            ctx.lineTo(lN.x, lN.y);
            ctx.stroke();
          }
        }
      }

      // 3. 3D Highway Lampposts & Light Cones (far to near)
      const lampStep = 24;
      const lampOffset = (sim.roadScroll * 0.055) % lampStep;
      for (let zBase = Z_FAR - ((Z_FAR + lampOffset) % lampStep); zBase >= Z_NEAR; zBase -= lampStep) {
        if (zBase <= Z_NEAR) continue;
        // Left & Right lamppost poles
        for (const side of [-1, 1] as const) {
          const base = project(side * 1.12, zBase, 0);
          const top = project(side * 1.12, zBase, 5.2);
          const armTip = project(side * 0.85, zBase, 5.1);
          const roadSpot = project(side * 0.65, zBase, 0);

          // Ground light pool on asphalt
          const spotR = Math.max(8, roadSpot.scale * 3.8);
          const pool = ctx.createRadialGradient(roadSpot.x, roadSpot.y, 1, roadSpot.x, roadSpot.y, spotR);
          pool.addColorStop(0, sector.lampColor);
          pool.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = pool;
          ctx.beginPath();
          ctx.ellipse(roadSpot.x, roadSpot.y, spotR, spotR * 0.35, 0, 0, Math.PI * 2);
          ctx.fill();

          // Pole & arm
          ctx.strokeStyle = '#334155';
          ctx.lineWidth = Math.max(1, base.scale * 0.14);
          ctx.beginPath();
          ctx.moveTo(base.x, base.y);
          ctx.lineTo(top.x, top.y);
          ctx.lineTo(armTip.x, armTip.y);
          ctx.stroke();

          // Lamp bulb
          ctx.fillStyle = '#F8FAFC';
          ctx.beginPath();
          ctx.arc(armTip.x, armTip.y, Math.max(1.5, armTip.scale * 0.22), 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Roadside 3D Supercharger V4 station passing every ~180m
      const scCycle = 175;
      const scZ = scCycle - ((sim.roadScroll * 0.055) % scCycle);
      if (scZ > Z_NEAR && scZ < Z_FAR - 10) {
        const pBase = project(1.32, scZ, 0);
        const pTop = project(1.32, scZ, 3.2);
        const pOut = project(1.75, scZ, 3.2);
        const pOutBot = project(1.75, scZ, 0);
        // Canopy roof
        ctx.fillStyle = '#1E293B';
        ctx.strokeStyle = '#E82127';
        ctx.lineWidth = Math.max(1.2, pTop.scale * 0.12);
        ctx.beginPath();
        ctx.moveTo(pTop.x, pTop.y);
        ctx.lineTo(pOut.x, pOut.y);
        ctx.lineTo(pOut.x, pOut.y + pOut.scale * 0.35);
        ctx.lineTo(pTop.x, pTop.y + pTop.scale * 0.35);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Glowing stalls
        ctx.fillStyle = '#F8FAFC';
        const stallW = Math.max(3, pBase.scale * 0.32);
        const stallH = Math.max(6, pBase.scale * 1.4);
        ctx.fillRect((pBase.x + pOutBot.x) * 0.5 - stallW, pBase.y - stallH, stallW, stallH);
        ctx.fillStyle = '#E82127';
        ctx.fillRect((pBase.x + pOutBot.x) * 0.5, pBase.y - stallH, stallW * 0.45, stallH);
      }

      // 4. 3D FSD Trajectory / Rainbow Road Ribbon ahead of player
      if (state === 'PLAYING' || state === 'PAUSED') {
        const steps = 10;
        const zStart = Z_PLAYER + 1.8;
        const zEnd = 46;
        if (sim.rainbowTimer > 0) {
          const bands = ['#EF4444', '#F59E0B', '#10B981', '#3B82F6', '#8B5CF6'];
          const halfSpanU = 0.2;
          const bandU = (halfSpanU * 2) / bands.length;
          for (let b = 0; b < bands.length; b++) {
            ctx.fillStyle = bands[b];
            ctx.globalAlpha = 0.46;
            ctx.beginPath();
            for (let s = 0; s <= steps; s++) {
              const frac = s / steps;
              const z = zStart + frac * (zEnd - zStart);
              const curveU = playerU + sim.playerTilt * 1.6 * frac * frac;
              const p = project(curveU - halfSpanU + b * bandU, z, 0.03);
              if (s === 0) ctx.moveTo(p.x, p.y);
              else ctx.lineTo(p.x, p.y);
            }
            for (let s = steps; s >= 0; s--) {
              const frac = s / steps;
              const z = zStart + frac * (zEnd - zStart);
              const curveU = playerU + sim.playerTilt * 1.6 * frac * frac;
              const p = project(curveU - halfSpanU + (b + 1) * bandU, z, 0.03);
              ctx.lineTo(p.x, p.y);
            }
            ctx.closePath();
            ctx.fill();
          }
          ctx.globalAlpha = 1;
        } else {
          const halfSpanU = 0.17;
          const pNear = project(playerU, zStart, 0.03);
          const pFar = project(playerU + sim.playerTilt * 1.6, zEnd, 0.03);
          const grad = ctx.createLinearGradient(0, pNear.y, 0, pFar.y);
          grad.addColorStop(
            0,
            sim.autopilotTimer > 0 ? 'rgba(62, 106, 225, 0.48)' : 'rgba(62, 106, 225, 0.24)'
          );
          grad.addColorStop(1, 'rgba(62, 106, 225, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          for (let s = 0; s <= steps; s++) {
            const frac = s / steps;
            const z = zStart + frac * (zEnd - zStart);
            const curveU = playerU + sim.playerTilt * 1.6 * frac * frac;
            const p = project(curveU - halfSpanU, z, 0.03);
            if (s === 0) ctx.moveTo(p.x, p.y);
            else ctx.lineTo(p.x, p.y);
          }
          for (let s = steps; s >= 0; s--) {
            const frac = s / steps;
            const z = zStart + frac * (zEnd - zStart);
            const curveU = playerU + sim.playerTilt * 1.6 * frac * frac;
            const p = project(curveU + halfSpanU, z, 0.03);
            ctx.lineTo(p.x, p.y);
          }
          ctx.closePath();
          ctx.fill();
        }
      }

      // 5. Depth-sort all Entities, FunProps & Player Car back-to-front by worldZ!
      type DrawItem =
        | { kind: 'entity'; z: number; entity: RoadEntity }
        | { kind: 'prop'; z: number; prop: FunProp }
        | { kind: 'player'; z: number };

      const drawList: DrawItem[] = [];
      for (const e of sim.entities) {
        drawList.push({ kind: 'entity', z: mapYToZ(e.y), entity: e });
      }
      for (const fp of sim.funProps) {
        drawList.push({ kind: 'prop', z: mapYToZ(fp.y), prop: fp });
      }
      drawList.push({ kind: 'player', z: Z_PLAYER });

      drawList.sort((a, b) => b.z - a.z);

      const draw3DBoxCar = (
        uCenter: number,
        zRear: number,
        halfWU: number,
        lengthZ: number,
        bodyH: number,
        cabinH: number,
        bodyColor: string,
        isTruck: boolean,
        blinkerSide?: -1 | 0 | 1,
        hasProximityWarning?: boolean,
        criticalWarning?: boolean
      ) => {
        const zFront = zRear + lengthZ;
        const rBL = project(uCenter - halfWU, zRear, 0);
        const rBR = project(uCenter + halfWU, zRear, 0);
        const rTL = project(uCenter - halfWU, zRear, bodyH);
        const rTR = project(uCenter + halfWU, zRear, bodyH);

        const fBL = project(uCenter - halfWU, zFront, 0);
        const fBR = project(uCenter + halfWU, zFront, 0);
        const fTL = project(uCenter - halfWU, zFront, bodyH);
        const fTR = project(uCenter + halfWU, zFront, bodyH);

        // Ground shadow
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.beginPath();
        ctx.moveTo(rBL.x - rBL.scale * 0.1, rBL.y + 2);
        ctx.lineTo(rBR.x + rBR.scale * 0.1, rBR.y + 2);
        ctx.lineTo(fBR.x + fBR.scale * 0.1, fBR.y + 2);
        ctx.lineTo(fBL.x - fBL.scale * 0.1, fBL.y + 2);
        ctx.closePath();
        ctx.fill();

        // FSD bounding proximity frame around vehicle
        if (hasProximityWarning) {
          ctx.strokeStyle = criticalWarning
            ? 'rgba(239, 68, 68, 0.9)'
            : 'rgba(245, 158, 11, 0.75)';
          ctx.lineWidth = Math.max(1.5, rBL.scale * 0.14);
          ctx.strokeRect(
            rBL.x - rBL.scale * 0.15,
            rTL.y - rBL.scale * 0.45,
            rBR.x - rBL.x + rBL.scale * 0.3,
            rBL.y - rTL.y + rBL.scale * 0.55
          );
        }

        // Visible side flank depending on camera offset
        if (uCenter > sim.camU + 0.04) {
          // Left side visible
          ctx.fillStyle = isTruck ? '#94A3B8' : '#1E293B';
          ctx.beginPath();
          ctx.moveTo(rBL.x, rBL.y);
          ctx.lineTo(rTL.x, rTL.y);
          ctx.lineTo(fTL.x, fTL.y);
          ctx.lineTo(fBL.x, fBL.y);
          ctx.closePath();
          ctx.fill();
        } else if (uCenter < sim.camU - 0.04) {
          // Right side visible
          ctx.fillStyle = isTruck ? '#94A3B8' : '#1E293B';
          ctx.beginPath();
          ctx.moveTo(rBR.x, rBR.y);
          ctx.lineTo(rTR.x, rTR.y);
          ctx.lineTo(fTR.x, fTR.y);
          ctx.lineTo(fBR.x, fBR.y);
          ctx.closePath();
          ctx.fill();
        }

        // Top face (cargo roof or hood/trunk)
        ctx.fillStyle = isTruck ? '#E2E8F0' : bodyColor;
        ctx.beginPath();
        ctx.moveTo(rTL.x, rTL.y);
        ctx.lineTo(rTR.x, rTR.y);
        ctx.lineTo(fTR.x, fTR.y);
        ctx.lineTo(fTL.x, fTL.y);
        ctx.closePath();
        ctx.fill();

        // Rear face
        ctx.fillStyle = isTruck ? '#CBD5E1' : bodyColor;
        ctx.beginPath();
        ctx.moveTo(rBL.x, rBL.y);
        ctx.lineTo(rTL.x, rTL.y);
        ctx.lineTo(rTR.x, rTR.y);
        ctx.lineTo(rBR.x, rBR.y);
        ctx.closePath();
        ctx.fill();

        // Rear tires
        const tireW = Math.max(2, (rBR.x - rBL.x) * 0.16);
        const tireH = Math.max(2, (rBL.y - rTL.y) * 0.25);
        ctx.fillStyle = '#090B0F';
        ctx.fillRect(rBL.x + 1, rBL.y - tireH * 0.5, tireW, tireH);
        ctx.fillRect(rBR.x - tireW - 1, rBR.y - tireH * 0.5, tireW, tireH);

        if (isTruck) {
          // Cargo trailer vertical seam
          ctx.strokeStyle = 'rgba(15,23,42,0.3)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo((rBL.x + rBR.x) * 0.5, rTL.y);
          ctx.lineTo((rBL.x + rBR.x) * 0.5, rBL.y);
          ctx.stroke();
        } else {
          // 3D Cabin greenhouse on top of body
          const cPad = halfWU * 0.14;
          const cBL = project(uCenter - halfWU + cPad, zRear + lengthZ * 0.16, bodyH);
          const cBR = project(uCenter + halfWU - cPad, zRear + lengthZ * 0.16, bodyH);
          const cTL = project(uCenter - halfWU + cPad * 1.4, zRear + lengthZ * 0.34, bodyH + cabinH);
          const cTR = project(uCenter + halfWU - cPad * 1.4, zRear + lengthZ * 0.34, bodyH + cabinH);
          const cFTL = project(uCenter - halfWU + cPad * 1.4, zRear + lengthZ * 0.72, bodyH + cabinH);
          const cFTR = project(uCenter + halfWU - cPad * 1.4, zRear + lengthZ * 0.72, bodyH + cabinH);

          // Roof
          ctx.fillStyle = bodyColor;
          ctx.beginPath();
          ctx.moveTo(cTL.x, cTL.y);
          ctx.lineTo(cTR.x, cTR.y);
          ctx.lineTo(cFTR.x, cFTR.y);
          ctx.lineTo(cFTL.x, cFTL.y);
          ctx.closePath();
          ctx.fill();

          // Rear slanted window
          ctx.fillStyle = '#090D16';
          ctx.beginPath();
          ctx.moveTo(cBL.x, cBL.y);
          ctx.lineTo(cTL.x, cTL.y);
          ctx.lineTo(cTR.x, cTR.y);
          ctx.lineTo(cBR.x, cBR.y);
          ctx.closePath();
          ctx.fill();
        }

        // Red tail lights + glow
        const rw = rBR.x - rBL.x;
        const rh = rBL.y - rTL.y;
        const tlY = isTruck ? rBL.y - rh * 0.18 : rTL.y + rh * 0.25;
        const tlH = Math.max(2, rh * 0.16);
        ctx.fillStyle = '#EF4444';
        ctx.fillRect(rBL.x + rw * 0.08, tlY, rw * 0.24, tlH);
        ctx.fillRect(rBR.x - rw * 0.32, tlY, rw * 0.24, tlH);

        if (blinkerSide && Math.floor(nowSec * 3.2) % 2 === 0) {
          ctx.fillStyle = '#F59E0B';
          const bx = blinkerSide < 0 ? rBL.x + rw * 0.05 : rBR.x - rw * 0.16;
          ctx.fillRect(bx, tlY + tlH + 1, Math.max(2, rw * 0.1), tlH * 0.8);
        }
      };

      const drawPlayerTesla3D = () => {
        const isCyber = spec.id === 'cybertruck';
        const isModelS = spec.id === 'model-s';
        const uC = playerU;
        const halfWU = isCyber ? 0.175 : isModelS ? 0.17 : 0.16;
        const lenZ = isCyber ? 5.2 : 4.8;
        const zRear = Z_PLAYER;
        const zFront = zRear + lenZ;

        // Forward volumetric headlight beams on 3D roadbed
        const hlL = project(uC - halfWU * 0.65, zFront, 0.15);
        const hlR = project(uC + halfWU * 0.65, zFront, 0.15);
        const farL = project(uC - halfWU * 2.2 + sim.playerTilt * 1.4, zFront + 28, 0.02);
        const farR = project(uC + halfWU * 2.2 + sim.playerTilt * 1.4, zFront + 28, 0.02);
        const hGrad = ctx.createLinearGradient(0, hlL.y, 0, farL.y);
        hGrad.addColorStop(0, 'rgba(241, 245, 249, 0.3)');
        hGrad.addColorStop(1, 'rgba(241, 245, 249, 0)');
        ctx.fillStyle = hGrad;
        ctx.beginPath();
        ctx.moveTo(hlL.x, hlL.y);
        ctx.lineTo(hlR.x, hlR.y);
        ctx.lineTo(farR.x, farR.y);
        ctx.lineTo(farL.x, farL.y);
        ctx.closePath();
        ctx.fill();

        // Autopilot FSD 3D protective shield dome
        if (sim.autopilotTimer > 0) {
          const centerP = project(uC, zRear + lenZ * 0.4, 0.85);
          const rx = centerP.scale * 1.55;
          const ry = centerP.scale * 1.15;
          const pulse = 0.75 + Math.sin(nowSec * 9) * 0.25;
          ctx.strokeStyle = `rgba(62, 106, 225, ${0.85 * pulse})`;
          ctx.fillStyle = 'rgba(62, 106, 225, 0.14)';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.ellipse(centerP.x, centerP.y, rx, ry, sim.playerTilt * 0.4, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }

        ctx.save();
        if (sim.invulnTimer > 0 && Math.floor(sim.invulnTimer * 14) % 2 === 0) {
          ctx.globalAlpha = 0.45;
        }

        // Ground shadow
        const sBL = project(uC - halfWU * 1.12, zRear, 0);
        const sBR = project(uC + halfWU * 1.12, zRear, 0);
        const sFL = project(uC - halfWU * 1.12, zFront, 0);
        const sFR = project(uC + halfWU * 1.12, zFront, 0);
        ctx.fillStyle = 'rgba(0,0,0,0.68)';
        ctx.beginPath();
        ctx.moveTo(sBL.x, sBL.y + 3);
        ctx.lineTo(sBR.x, sBR.y + 3);
        ctx.lineTo(sFR.x, sFR.y + 3);
        ctx.lineTo(sFL.x, sFL.y + 3);
        ctx.closePath();
        ctx.fill();

        const bankShift = sim.playerTilt * 0.25;

        if (isCyber) {
          // Cybertruck angular wedge rear + peaked apex
          const bH = 1.05;
          const peakH = 1.82;
          const rBL = project(uC - halfWU, zRear, 0.14);
          const rBR = project(uC + halfWU, zRear, 0.14);
          const rTL = project(uC - halfWU * 0.96, zRear, bH);
          const rTR = project(uC + halfWU * 0.96, zRear, bH);
          const apexL = project(uC - halfWU * 0.78 + bankShift, zRear + lenZ * 0.46, peakH);
          const apexR = project(uC + halfWU * 0.78 + bankShift, zRear + lenZ * 0.46, peakH);
          const fTL = project(uC - halfWU * 0.9, zFront, 0.9);
          const fTR = project(uC + halfWU * 0.9, zFront, 0.9);

          // Rear tires
          ctx.fillStyle = '#090B0F';
          const tW = (rBR.x - rBL.x) * 0.17;
          ctx.fillRect(rBL.x - 2, rBL.y - 6, tW, 18);
          ctx.fillRect(rBR.x - tW + 2, rBR.y - 6, tW, 18);

          // Side stainless flank on turn
          if (uC > sim.camU + 0.03) {
            ctx.fillStyle = '#64748B';
            ctx.beginPath();
            ctx.moveTo(rBL.x, rBL.y);
            ctx.lineTo(rTL.x, rTL.y);
            ctx.lineTo(apexL.x, apexL.y);
            ctx.lineTo(fTL.x, fTL.y);
            ctx.lineTo(sFL.x, sFL.y);
            ctx.closePath();
            ctx.fill();
          } else if (uC < sim.camU - 0.03) {
            ctx.fillStyle = '#64748B';
            ctx.beginPath();
            ctx.moveTo(rBR.x, rBR.y);
            ctx.lineTo(rTR.x, rTR.y);
            ctx.lineTo(apexR.x, apexR.y);
            ctx.lineTo(fTR.x, fTR.y);
            ctx.lineTo(sFR.x, sFR.y);
            ctx.closePath();
            ctx.fill();
          }

          // Sloped dark vault tonneau cover
          ctx.fillStyle = '#1E293B';
          ctx.strokeStyle = '#94A3B8';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(rTL.x, rTL.y);
          ctx.lineTo(apexL.x, apexL.y);
          ctx.lineTo(apexR.x, apexR.y);
          ctx.lineTo(rTR.x, rTR.y);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          // Rear tailgate
          const tailGrad = ctx.createLinearGradient(rBL.x, rTL.y, rBR.x, rBR.y);
          tailGrad.addColorStop(0, '#CBD5E1');
          tailGrad.addColorStop(0.5, '#94A3B8');
          tailGrad.addColorStop(1, '#64748B');
          ctx.fillStyle = tailGrad;
          ctx.beginPath();
          ctx.moveTo(rBL.x, rBL.y);
          ctx.lineTo(rTL.x, rTL.y);
          ctx.lineTo(rTR.x, rTR.y);
          ctx.lineTo(rBR.x, rBR.y);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          // Full-width red rear lightbar
          ctx.fillStyle = '#EF4444';
          ctx.fillRect(rTL.x + 4, rTL.y + 4, rTR.x - rTL.x - 8, 4.5);
        } else {
          // Model 3 / Model S sculpted 3D fastback rear
          const bH = 0.88;
          const roofH = 1.46;
          const rBL = project(uC - halfWU, zRear, 0.14);
          const rBR = project(uC + halfWU, zRear, 0.14);
          const rTL = project(uC - halfWU * 0.94, zRear, bH);
          const rTR = project(uC + halfWU * 0.94, zRear, bH);

          const cTL = project(uC - halfWU * 0.72 + bankShift, zRear + lenZ * 0.34, roofH);
          const cTR = project(uC + halfWU * 0.72 + bankShift, zRear + lenZ * 0.34, roofH);
          const cFTL = project(uC - halfWU * 0.68 + bankShift, zRear + lenZ * 0.68, roofH);
          const cFTR = project(uC + halfWU * 0.68 + bankShift, zRear + lenZ * 0.68, roofH);

          // Rear tires
          ctx.fillStyle = '#090B0F';
          const tW = (rBR.x - rBL.x) * 0.17;
          ctx.fillRect(rBL.x - 2, rBL.y - 6, tW, 16);
          ctx.fillRect(rBR.x - tW + 2, rBR.y - 6, tW, 16);

          // Side flank
          const sideColor = isModelS ? '#CBD5E1' : '#991B1B';
          if (uC > sim.camU + 0.03) {
            ctx.fillStyle = sideColor;
            ctx.beginPath();
            ctx.moveTo(rBL.x, rBL.y);
            ctx.lineTo(rTL.x, rTL.y);
            ctx.lineTo(cTL.x, cTL.y);
            ctx.lineTo(cFTL.x, cFTL.y);
            ctx.lineTo(sFL.x, sFL.y);
            ctx.closePath();
            ctx.fill();
          } else if (uC < sim.camU - 0.03) {
            ctx.fillStyle = sideColor;
            ctx.beginPath();
            ctx.moveTo(rBR.x, rBR.y);
            ctx.lineTo(rTR.x, rTR.y);
            ctx.lineTo(cTR.x, cTR.y);
            ctx.lineTo(cFTR.x, cFTR.y);
            ctx.lineTo(sFR.x, sFR.y);
            ctx.closePath();
            ctx.fill();
          }

          // Panoramic glass roof & fastback rear glass
          ctx.fillStyle = '#090D16';
          ctx.beginPath();
          ctx.moveTo(rTL.x + (rTR.x - rTL.x) * 0.1, rTL.y);
          ctx.lineTo(cTL.x, cTL.y);
          ctx.lineTo(cFTL.x, cFTL.y);
          ctx.lineTo(cFTR.x, cFTR.y);
          ctx.lineTo(cTR.x, cTR.y);
          ctx.lineTo(rTR.x - (rTR.x - rTL.x) * 0.1, rTR.y);
          ctx.closePath();
          ctx.fill();

          // C-pillars painted body color
          ctx.strokeStyle = spec.bodyColor;
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(rTL.x + 2, rTL.y);
          ctx.lineTo(cTL.x, cTL.y);
          ctx.moveTo(rTR.x - 2, rTR.y);
          ctx.lineTo(cTR.x, cTR.y);
          ctx.stroke();

          // Rear trunk + bumper fascia
          const rearGrad = ctx.createLinearGradient(rBL.x, rTL.y, rBR.x, rBR.y);
          if (isModelS) {
            rearGrad.addColorStop(0, '#CBD5E1');
            rearGrad.addColorStop(0.5, '#FFFFFF');
            rearGrad.addColorStop(1, '#94A3B8');
          } else {
            rearGrad.addColorStop(0, '#991B1B');
            rearGrad.addColorStop(0.5, '#E82127');
            rearGrad.addColorStop(1, '#7F1D1D');
          }
          ctx.fillStyle = rearGrad;
          ctx.beginPath();
          ctx.moveTo(rBL.x, rBL.y);
          ctx.lineTo(rTL.x, rTL.y);
          ctx.lineTo(rTR.x, rTR.y);
          ctx.lineTo(rBR.x, rBR.y);
          ctx.closePath();
          ctx.fill();

          // Lower aerodynamic diffuser
          const rw = rBR.x - rBL.x;
          const rh = rBL.y - rTL.y;
          ctx.fillStyle = '#0F172A';
          ctx.fillRect(rBL.x + rw * 0.08, rBL.y - rh * 0.24, rw * 0.84, rh * 0.24);

          // Plaid carbon spoiler lip
          if (isModelS) {
            ctx.fillStyle = '#1E293B';
            ctx.fillRect(rTL.x + rw * 0.06, rTL.y - 2, rw * 0.88, 3);
          }

          // Signature Tesla rear tail lights
          ctx.fillStyle = '#EF4444';
          ctx.fillRect(rTL.x + rw * 0.06, rTL.y + rh * 0.22, rw * 0.25, Math.max(3, rh * 0.16));
          ctx.fillRect(rTR.x - rw * 0.31, rTL.y + rh * 0.22, rw * 0.25, Math.max(3, rh * 0.16));

          // License plate + T emblem
          ctx.fillStyle = 'rgba(248, 250, 252, 0.8)';
          ctx.fillRect(rTL.x + rw * 0.42, rTL.y + rh * 0.34, rw * 0.16, rh * 0.18);
        }

        // Brake / regen glow
        if (sim.brakingVisual || sim.regenFlashTimer > 0) {
          const pGlow = project(uC, zRear, 0.55);
          ctx.fillStyle =
            sim.regenFlashTimer > 0 ? 'rgba(16, 185, 129, 0.35)' : 'rgba(239, 68, 68, 0.5)';
          ctx.beginPath();
          ctx.ellipse(pGlow.x, pGlow.y, pGlow.scale * 1.1, pGlow.scale * 0.28, 0, 0, Math.PI * 2);
          ctx.fill();
        }

        // Plaid Boost blue plasma jets
        const boosting =
          (keyInputRef.current.boost || externalControlsRef.current.boost) && sim.batteryPct > 6;
        if (boosting) {
          const pJetL = project(uC - halfWU * 0.45, zRear, 0.32);
          const pJetR = project(uC + halfWU * 0.45, zRear, 0.32);
          const jr = Math.max(5, pJetL.scale * 0.28 + Math.random() * 5);
          for (const jp of [pJetL, pJetR]) {
            const jGrad = ctx.createRadialGradient(jp.x, jp.y, 1, jp.x, jp.y, jr * 1.9);
            jGrad.addColorStop(0, 'rgba(224, 242, 254, 0.95)');
            jGrad.addColorStop(0.45, 'rgba(59, 130, 246, 0.65)');
            jGrad.addColorStop(1, 'rgba(59, 130, 246, 0)');
            ctx.fillStyle = jGrad;
            ctx.beginPath();
            ctx.arc(jp.x, jp.y, jr * 1.9, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        ctx.restore();
      };

      const drawEntity3D = (e: RoadEntity, z: number) => {
        if (z < 1.8 || z > Z_FAR + 10) return;
        const u = toNormU(e.x);

        if (e.kind === 'traffic') {
          const isTruck = e.vehicleShape === 'truck';
          const halfWU = isTruck ? 0.19 : e.vehicleShape === 'suv' ? 0.17 : 0.15;
          const lengthZ = isTruck ? 9.5 : 4.6;
          const bodyH = isTruck ? 2.85 : e.vehicleShape === 'suv' ? 0.98 : 0.8;
          const cabinH = isTruck ? 0 : e.vehicleShape === 'suv' ? 0.62 : 0.54;
          const dy = sim.playerY - e.y;
          const dx = Math.abs(sim.playerPixelX - e.x);
          const warn = dy > 0 && dy < 230 && dx < sim.laneWidth * 0.8;
          const crit = dy < 120;

          draw3DBoxCar(
            u,
            z,
            halfWU,
            lengthZ,
            bodyH,
            cabinH,
            e.color,
            isTruck,
            e.blinkerSide,
            warn,
            crit
          );
          return;
        }

        const groundP = project(u, z, 0);
        const s = groundP.scale;

        if (e.kind === 'cone') {
          const tip = project(u, z, 0.85);
          const baseW = Math.max(4, s * 0.42);
          ctx.fillStyle = 'rgba(0,0,0,0.45)';
          ctx.beginPath();
          ctx.ellipse(groundP.x, groundP.y, baseW * 1.2, baseW * 0.4, 0, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#F97316';
          ctx.beginPath();
          ctx.moveTo(groundP.x - baseW, groundP.y);
          ctx.lineTo(tip.x, tip.y);
          ctx.lineTo(groundP.x + baseW, groundP.y);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = '#F8FAFC';
          ctx.beginPath();
          ctx.moveTo(groundP.x - baseW * 0.55, (groundP.y + tip.y) * 0.52);
          ctx.lineTo(groundP.x - baseW * 0.35, (groundP.y + tip.y) * 0.42);
          ctx.lineTo(groundP.x + baseW * 0.35, (groundP.y + tip.y) * 0.42);
          ctx.lineTo(groundP.x + baseW * 0.55, (groundP.y + tip.y) * 0.52);
          ctx.closePath();
          ctx.fill();
        } else if (e.kind === 'supercharger') {
          // 3D Green Supercharger V4 Arch Gate standing over the lane
          const halfGateU = 0.21;
          const pBL = project(u - halfGateU, z, 0);
          const pBR = project(u + halfGateU, z, 0);
          const pTL = project(u - halfGateU, z, 2.7);
          const pTR = project(u + halfGateU, z, 2.7);

          ctx.fillStyle = 'rgba(16, 185, 129, 0.16)';
          ctx.beginPath();
          ctx.moveTo(pBL.x, pBL.y);
          ctx.lineTo(pTL.x, pTL.y);
          ctx.lineTo(pTR.x, pTR.y);
          ctx.lineTo(pBR.x, pBR.y);
          ctx.closePath();
          ctx.fill();

          ctx.strokeStyle = '#10B981';
          ctx.lineWidth = Math.max(2, s * 0.22);
          ctx.beginPath();
          ctx.moveTo(pBL.x, pBL.y);
          ctx.lineTo(pTL.x, pTL.y);
          ctx.lineTo(pTR.x, pTR.y);
          ctx.lineTo(pBR.x, pBR.y);
          ctx.stroke();

          if (s > 18) {
            ctx.fillStyle = '#ECFDF5';
            ctx.font = `700 ${Math.max(9, Math.min(16, Math.round(s * 0.42)))}px "JetBrains Mono", monospace`;
            ctx.textAlign = 'center';
            ctx.fillText('V4 +25%', (pTL.x + pTR.x) * 0.5, pTL.y - Math.max(4, s * 0.2));
          }
        } else {
          // Floating 3D orb (kWh, FSD, Magnet, Rainbow)
          const hoverH = 0.72 + Math.sin(nowSec * 5 + e.pulsePhase) * 0.14;
          const orbP = project(u, z, hoverH);
          const r = Math.max(3, orbP.scale * 0.46);

          // Ground shadow
          ctx.fillStyle = 'rgba(0,0,0,0.45)';
          ctx.beginPath();
          ctx.ellipse(groundP.x, groundP.y, r * 1.1, r * 0.35, 0, 0, Math.PI * 2);
          ctx.fill();

          const col =
            e.kind === 'rainbow'
              ? `hsl(${(nowSec * 180) % 360}, 95%, 62%)`
              : e.color;

          const glow = ctx.createRadialGradient(orbP.x, orbP.y, 1, orbP.x, orbP.y, r * 1.9);
          glow.addColorStop(0, col);
          glow.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(orbP.x, orbP.y, r * 1.9, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.arc(orbP.x, orbP.y, r, 0, Math.PI * 2);
          ctx.fill();

          if (r > 9) {
            ctx.fillStyle = '#FFFFFF';
            ctx.font = `700 ${Math.round(r * 0.78)}px "JetBrains Mono", monospace`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            const tag =
              e.kind === 'orb'
                ? '⚡'
                : e.kind === 'autopilot'
                ? 'FSD'
                : e.kind === 'magnet'
                ? 'REG'
                : 'FÊTE';
            ctx.fillText(tag, orbP.x, orbP.y + 1);
          }
        }
      };

      const drawFunProp3D = (fp: FunProp, z: number) => {
        if (z < 2 || z > Z_FAR + 10) return;

        if (fp.kind === 'starlink') {
          // Diagonal Starlink train gliding across the sky
          const skyBase = project(fp.side * 1.5, z, 9.5);
          for (let s = 0; s < 5; s++) {
            const sx = skyBase.x + (s - 2) * Math.max(4, skyBase.scale * 0.55);
            const sy = skyBase.y + (s - 2) * -Math.max(2, skyBase.scale * 0.25);
            ctx.fillStyle = 'rgba(241, 245, 249, 0.9)';
            ctx.beginPath();
            ctx.arc(sx, sy, Math.max(1.2, skyBase.scale * 0.09), 0, Math.PI * 2);
            ctx.fill();
          }
          return;
        }

        if (fp.kind === 'gantry') {
          const pL = project(-1.08, z, 0);
          const pR = project(1.08, z, 0);
          const pTL = project(-1.08, z, 4.4);
          const pTR = project(1.08, z, 4.4);
          const pTopL = project(-1.08, z, 5.8);
          const pTopR = project(1.08, z, 5.8);

          // Steel side pillars
          ctx.strokeStyle = '#475569';
          ctx.lineWidth = Math.max(1.5, pL.scale * 0.2);
          ctx.beginPath();
          ctx.moveTo(pL.x, pL.y);
          ctx.lineTo(pTopL.x, pTopL.y);
          ctx.moveTo(pR.x, pR.y);
          ctx.lineTo(pTopR.x, pTopR.y);
          ctx.stroke();

          // Overhead digital LED board
          ctx.fillStyle = '#0F172A';
          ctx.strokeStyle = '#38BDF8';
          ctx.lineWidth = Math.max(1, pL.scale * 0.1);
          ctx.beginPath();
          ctx.moveTo(pTL.x, pTL.y);
          ctx.lineTo(pTopL.x, pTopL.y);
          ctx.lineTo(pTopR.x, pTopR.y);
          ctx.lineTo(pTR.x, pTR.y);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          const bw = pTR.x - pTL.x;
          if (bw > 85) {
            ctx.fillStyle = '#38BDF8';
            ctx.font = `700 ${Math.max(8, Math.min(16, Math.round(bw * 0.04)))}px "JetBrains Mono", monospace`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(fp.label, (pTL.x + pTR.x) * 0.5, (pTL.y + pTopL.y) * 0.5);
          }
          return;
        }

        const sideU = fp.side * 1.48;
        const ground = project(sideU, z, 0);
        const s = ground.scale;

        if (fp.kind === 'billboard') {
          const postTop = project(sideU, z, 3.6);
          const boardW = Math.max(24, s * 3.8);
          const boardH = Math.max(12, s * 1.4);

          ctx.strokeStyle = '#475569';
          ctx.lineWidth = Math.max(1.5, s * 0.22);
          ctx.beginPath();
          ctx.moveTo(ground.x, ground.y);
          ctx.lineTo(postTop.x, postTop.y);
          ctx.stroke();

          ctx.fillStyle = '#0F172A';
          ctx.strokeStyle = '#3E6AE1';
          ctx.lineWidth = Math.max(1, s * 0.1);
          ctx.beginPath();
          ctx.roundRect(postTop.x - boardW / 2, postTop.y - boardH, boardW, boardH, 4);
          ctx.fill();
          ctx.stroke();

          if (boardW > 48) {
            ctx.fillStyle = '#E2E8F0';
            ctx.font = `700 ${Math.max(7, Math.min(13, Math.round(boardH * 0.34)))}px "JetBrains Mono", monospace`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(fp.label, postTop.x, postTop.y - boardH / 2, boardW - 8);
          }
        } else if (fp.kind === 'falcon') {
          // Vertical SpaceX Falcon 9 descending onto roadside landing pad!
          const pad = project(sideU * 1.25, z, 0);
          const hoverM = 1.4 + Math.sin(nowSec * 5 + fp.phase) * 0.25;
          const rocketBase = project(sideU * 1.25, z, hoverM);
          const rocketTop = project(sideU * 1.25, z, hoverM + 5.8);
          const rW = Math.max(3, s * 0.42);

          // Landing pad
          ctx.fillStyle = '#1E293B';
          ctx.beginPath();
          ctx.ellipse(pad.x, pad.y, rW * 3.2, rW * 1.0, 0, 0, Math.PI * 2);
          ctx.fill();

          // Landing burn flame
          const fGrad = ctx.createLinearGradient(0, rocketBase.y, 0, pad.y);
          fGrad.addColorStop(0, '#FEF08A');
          fGrad.addColorStop(0.5, '#F97316');
          fGrad.addColorStop(1, 'rgba(239, 68, 68, 0)');
          ctx.fillStyle = fGrad;
          ctx.beginPath();
          ctx.moveTo(rocketBase.x - rW * 0.7, rocketBase.y);
          ctx.lineTo(rocketBase.x + rW * 0.7, rocketBase.y);
          ctx.lineTo(pad.x, pad.y);
          ctx.closePath();
          ctx.fill();

          // White fuselage
          ctx.fillStyle = '#F8FAFC';
          ctx.fillRect(rocketTop.x - rW / 2, rocketTop.y, rW, rocketBase.y - rocketTop.y);
          ctx.fillStyle = '#0F172A';
          ctx.fillRect(rocketTop.x - rW / 2, rocketTop.y + rW * 1.2, rW, rW * 0.8);
        } else if (fp.kind === 'optimus') {
          const base = project(sideU, z, 0);
          const top = project(sideU, z, 2.4);
          const h = base.y - top.y;
          const w = Math.max(4, h * 0.42);

          ctx.fillStyle = '#E2E8F0';
          ctx.fillRect(base.x - w / 2, top.y + h * 0.28, w, h * 0.45);
          ctx.fillStyle = '#0F172A';
          ctx.beginPath();
          ctx.arc(base.x, top.y + h * 0.16, w * 0.42, 0, Math.PI * 2);
          ctx.fill();

          if (h > 26) {
            ctx.fillStyle = '#93C5FD';
            ctx.font = `700 ${Math.max(8, Math.min(13, Math.round(h * 0.24)))}px "Outfit", sans-serif`;
            ctx.textAlign = 'center';
            ctx.fillText(fp.label, base.x, top.y - 6);
          }
        } else if (fp.kind === 'starman') {
          const airP = project(sideU * 1.15, z, 4.2 + Math.sin(nowSec * 3) * 0.4);
          const rw = Math.max(8, airP.scale * 1.1);
          ctx.save();
          ctx.translate(airP.x, airP.y);
          ctx.rotate(0.25 * fp.side);
          ctx.fillStyle = '#DC2626';
          ctx.beginPath();
          ctx.roundRect(-rw, -rw * 0.45, rw * 2, rw * 0.9, 4);
          ctx.fill();
          ctx.fillStyle = '#F8FAFC';
          ctx.beginPath();
          ctx.arc(0, -rw * 0.35, rw * 0.28, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          if (rw > 14) {
            ctx.fillStyle = '#FCA5A5';
            ctx.font = '700 10px "JetBrains Mono", monospace';
            ctx.textAlign = 'center';
            ctx.fillText(fp.label, airP.x, airP.y - rw * 0.9);
          }
        }
      };

      for (const item of drawList) {
        if (item.kind === 'entity') {
          drawEntity3D(item.entity, item.z);
        } else if (item.kind === 'prop') {
          drawFunProp3D(item.prop, item.z);
        } else {
          drawPlayerTesla3D();
        }
      }

      // 6. High-speed wind streaks & HUD feedback popups in 3D space
      for (const ws of sim.windStreaks) {
        ctx.strokeStyle = `rgba(226, 232, 240, ${ws.alpha})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(ws.x, ws.y);
        ctx.lineTo(ws.x, ws.y + ws.len);
        ctx.stroke();
      }

      for (const p of sim.particles) {
        const pu = toNormU(p.x);
        const pz = mapYToZ(p.y);
        const pp = project(pu, pz, 0.7);
        ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(pp.x, pp.y, Math.max(1.5, p.radius * 0.9), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      for (const t of sim.texts) {
        const tu = toNormU(t.x);
        const tp = project(tu, Z_PLAYER, 2.1 + (1 - t.life / t.maxLife) * 1.4);
        ctx.globalAlpha = Math.max(0, t.life / t.maxLife);
        ctx.fillStyle = t.color;
        ctx.font = '700 15px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(t.text, tp.x, tp.y);
      }
      ctx.globalAlpha = 1;
    };

    // =========================================================================
    // SIMULATION LOOP
    // =========================================================================

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const state = gameStateRef.current;
      const spec = vehicleRef.current;

      if (state === 'PLAYING' && !sim.finished) {
        let steer = 0;
        if (keyInputRef.current.left) steer -= 1;
        if (keyInputRef.current.right) steer += 1;
        if (externalControlsRef.current.steerDir !== 0) {
          steer = externalControlsRef.current.steerDir;
        }

        const isBoosting =
          (keyInputRef.current.boost || externalControlsRef.current.boost) && sim.batteryPct > 6;

        const distanceBonusKmh = Math.min(65, sim.distanceKm * 5.5);
        const targetKmh = isBoosting
          ? spec.boostSpeedKmh + distanceBonusKmh * 0.5
          : spec.baseSpeedKmh + distanceBonusKmh;

        sim.prevSpeedKmh = sim.speedKmh;
        sim.speedKmh += (targetKmh - sim.speedKmh) * Math.min(1, dt * 4.5);

        const accelDelta = (sim.speedKmh - sim.prevSpeedKmh) / dt;
        if (sim.regenFlashTimer > 0) {
          sim.powerKw = -65;
        } else if (isBoosting) {
          sim.powerKw = spec.id === 'model-s' ? 750 : 580;
        } else if (accelDelta < -12) {
          sim.powerKw = Math.max(-75, accelDelta * 1.4);
          sim.brakingVisual = true;
        } else {
          sim.brakingVisual = false;
          sim.powerKw = 28 + Math.max(0, accelDelta * 2.2) + (sim.speedKmh - 140) * 0.35;
        }

        soundEngine.updateEngine(sim.speedKmh, isBoosting, true);

        const pixelsPerSec = sim.speedKmh * 3.8;
        sim.roadScroll += pixelsPerSec * dt;

        if ((sim.speedKmh > 205 || isBoosting) && Math.random() < (isBoosting ? 0.55 : 0.25)) {
          const onLeft = Math.random() < 0.5;
          const sx = onLeft
            ? sim.roadLeft + Math.random() * 45
            : sim.roadLeft + sim.roadWidth - Math.random() * 45;
          sim.windStreaks.push({
            x: sx,
            y: -40,
            len: 35 + Math.random() * 55,
            speed: pixelsPerSec * 1.35,
            alpha: isBoosting ? 0.28 : 0.14,
          });
        }

        for (let i = sim.windStreaks.length - 1; i >= 0; i--) {
          const ws = sim.windStreaks[i];
          ws.y += ws.speed * dt;
          if (ws.y > sim.height + 60) sim.windStreaks.splice(i, 1);
        }

        const deltaKm = (sim.speedKmh / 3600) * dt * 16;
        sim.distanceKm += deltaKm;
        const mult = sim.combo * (sim.overchargeTimer > 0 ? 2 : 1);
        sim.score += deltaKm * 120 * mult;

        const baseDrainPerSec = 2.0 * spec.efficiency;
        const boostDrain = isBoosting ? 5.6 * spec.efficiency : 0;
        const overchargeOffset = sim.overchargeTimer > 0 ? -3.0 : 0;
        sim.batteryPct = Math.max(
          0,
          Math.min(100, sim.batteryPct - (baseDrainPerSec + boostDrain + overchargeOffset) * dt)
        );

        if (sim.autopilotTimer > 0) sim.autopilotTimer = Math.max(0, sim.autopilotTimer - dt);
        if (sim.overchargeTimer > 0) sim.overchargeTimer = Math.max(0, sim.overchargeTimer - dt);
        if (sim.magnetTimer > 0) sim.magnetTimer = Math.max(0, sim.magnetTimer - dt);
        if (sim.invulnTimer > 0) sim.invulnTimer = Math.max(0, sim.invulnTimer - dt);
        if (sim.shakeTimer > 0) sim.shakeTimer = Math.max(0, sim.shakeTimer - dt);
        if (sim.regenFlashTimer > 0) sim.regenFlashTimer = Math.max(0, sim.regenFlashTimer - dt);
        if (sim.rainbowTimer > 0) sim.rainbowTimer = Math.max(0, sim.rainbowTimer - dt);

        if (sim.combo > 1) {
          sim.comboDecayTimer -= dt;
          if (sim.comboDecayTimer <= 0) {
            sim.combo = 1;
          }
        }

        const minX = sim.roadLeft + 26;
        const maxX = sim.roadLeft + sim.roadWidth - 26;
        const prevX = sim.playerPixelX;

        if (pointerSteerRef.current.active && pointerSteerRef.current.targetX !== null) {
          const clampedTarget = Math.max(minX, Math.min(maxX, pointerSteerRef.current.targetX));
          const diff = clampedTarget - sim.playerPixelX;
          const maxStep = 640 * spec.handling * dt;
          if (Math.abs(diff) <= maxStep) {
            sim.playerPixelX = clampedTarget;
          } else {
            sim.playerPixelX += Math.sign(diff) * maxStep;
          }
        } else {
          const moveSpeed = 385 * spec.handling;
          sim.playerPixelX = Math.max(
            minX,
            Math.min(maxX, sim.playerPixelX + steer * moveSpeed * dt)
          );
        }

        const vx = (sim.playerPixelX - prevX) / dt;
        const targetTilt = Math.max(-0.18, Math.min(0.18, vx * 0.00038));
        sim.playerTilt += (targetTilt - sim.playerTilt) * Math.min(1, dt * 12);

        if (Math.abs(vx) > 290) {
          sim.tireMarks.push(
            {
              x1: prevX - 15,
              y1: sim.playerY + 26,
              x2: sim.playerPixelX - 15,
              y2: sim.playerY + 26 + pixelsPerSec * dt,
              alpha: 0.25,
            },
            {
              x1: prevX + 15,
              y1: sim.playerY + 26,
              x2: sim.playerPixelX + 15,
              y2: sim.playerY + 26 + pixelsPerSec * dt,
              alpha: 0.25,
            }
          );
        }
        for (let i = sim.tireMarks.length - 1; i >= 0; i--) {
          const m = sim.tireMarks[i];
          m.y1 += pixelsPerSec * dt;
          m.y2 += pixelsPerSec * dt;
          m.alpha -= dt * 0.35;
          if (m.alpha <= 0 || m.y1 > sim.height + 40) sim.tireMarks.splice(i, 1);
        }

        const spawnScale = Math.max(0.45, 1 - sim.distanceKm * 0.045);
        sim.trafficSpawnTimer -= dt;
        if (sim.trafficSpawnTimer <= 0) {
          spawnTrafficOrCone();
          sim.trafficSpawnTimer = (0.58 + Math.random() * 0.65) * spawnScale;
        }

        sim.pickupSpawnTimer -= dt;
        if (sim.pickupSpawnTimer <= 0) {
          spawnPickup();
          sim.pickupSpawnTimer = 0.85 + Math.random() * 0.85;
        }

        sim.specialSpawnTimer -= dt;
        if (sim.specialSpawnTimer <= 0) {
          spawnSpecialPickup();
          sim.specialSpawnTimer = 6.5 + Math.random() * 4.5;
        }

        sim.funPropTimer -= dt;
        if (sim.funPropTimer <= 0) {
          spawnFunProp();
          sim.funPropTimer = 4.5 + Math.random() * 4.5;
        }

        for (let i = sim.funProps.length - 1; i >= 0; i--) {
          const fp = sim.funProps[i];
          fp.x += fp.vx * dt;
          fp.y += pixelsPerSec * fp.vyFactor * dt;
          if (fp.y > sim.height + 220) sim.funProps.splice(i, 1);
        }

        const magnetRange = sim.magnetTimer > 0 ? spec.magnetRadius * 2.2 : spec.magnetRadius;
        const playerHalfW = 19;
        const playerHalfH = 38;

        for (let i = sim.entities.length - 1; i >= 0; i--) {
          const e = sim.entities[i];
          const entityVel = pixelsPerSec - e.speedDiff;
          e.y += entityVel * dt;

          if (e.kind === 'orb' && !e.collected) {
            const dx = sim.playerPixelX - e.x;
            const dy = sim.playerY - e.y;
            const dist = Math.hypot(dx, dy);
            if (dist < magnetRange) {
              const pull = 360 * dt;
              e.x += (dx / Math.max(1, dist)) * pull;
              e.y += (dy / Math.max(1, dist)) * pull;
            }
          }

          if (e.kind === 'traffic' && !e.cautionPlayed) {
            const dy = sim.playerY - e.y;
            const dx = Math.abs(sim.playerPixelX - e.x);
            if (dy > 55 && dy < 130 && dx < 28) {
              e.cautionPlayed = true;
              soundEngine.playCautionPing();
            }
          }

          if (e.kind === 'traffic' && !e.nearMissAwarded && !e.collected) {
            const dy = Math.abs(sim.playerY - e.y);
            const dx = Math.abs(sim.playerPixelX - e.x);
            if (dy < 46 && dx >= playerHalfW + e.w * 0.42 && dx < playerHalfW + e.w * 0.42 + 24) {
              e.nearMissAwarded = true;
              sim.score += 35 * sim.combo;
              soundEngine.playNearMissWhoosh();
              addFloatingText(sim.playerPixelX, sim.playerY - 48, 'FRÔLEMENT +35', '#93C5FD');
            }
          }

          const overlapX = Math.abs(e.x - sim.playerPixelX) < playerHalfW + e.w * 0.42;
          const overlapY = Math.abs(e.y - sim.playerY) < playerHalfH + e.h * 0.42;

          if (overlapX && overlapY && !e.collected) {
            if (e.kind === 'orb') {
              e.collected = true;
              sim.batteryPct = Math.min(100, sim.batteryPct + 7.5);
              sim.regenFlashTimer = 0.25;
              sim.combo = Math.min(8, sim.combo + 1);
              sim.maxCombo = Math.max(sim.maxCombo, sim.combo);
              sim.comboDecayTimer = 4.2;
              sim.score += 50 * sim.combo;
              soundEngine.playOrb();
              spawnBurst(e.x, e.y, '#10B981', 10);
              addFloatingText(e.x, e.y - 18, '+7% kWh', '#34D399');
            } else if (e.kind === 'supercharger') {
              e.collected = true;
              sim.batteryPct = Math.min(100, sim.batteryPct + 25);
              sim.regenFlashTimer = 0.45;
              sim.overchargeTimer = 6.0;
              sim.score += 250;
              soundEngine.playSupercharge();
              spawnBurst(e.x, e.y, '#10B981', 18);
              addFloatingText(e.x, e.y - 22, 'SUPERCHARGE +25%', '#6EE7B7');
            } else if (e.kind === 'autopilot') {
              e.collected = true;
              sim.autopilotTimer = 7.5;
              soundEngine.playAutopilot();
              spawnBurst(e.x, e.y, '#3E6AE1', 16);
              addFloatingText(e.x, e.y - 22, 'AUTOPILOT FSD', '#93C5FD');
            } else if (e.kind === 'magnet') {
              e.collected = true;
              sim.magnetTimer = 9.0;
              soundEngine.playSupercharge();
              spawnBurst(e.x, e.y, '#F59E0B', 14);
              addFloatingText(e.x, e.y - 22, 'AIMANT REGEN', '#FDE68A');
            } else if (e.kind === 'rainbow') {
              e.collected = true;
              sim.rainbowTimer = 6.0;
              sim.batteryPct = Math.min(100, sim.batteryPct + 12);
              sim.score += 350 * sim.combo;
              soundEngine.playRainbowEgg();
              spawnBurst(e.x, e.y, '#EC4899', 22);
              addFloatingText(e.x, e.y - 24, 'ROUTE ARC-EN-CIEL!', '#F9A8D4');
            } else if (e.kind === 'traffic' || e.kind === 'cone') {
              if (sim.autopilotTimer > 0) {
                e.collected = true;
                sim.autopilotTimer = 0;
                sim.invulnTimer = 1.2;
                soundEngine.playAutopilot();
                spawnBurst(e.x, e.y, '#60A5FA', 20);
                addFloatingText(sim.playerPixelX, sim.playerY - 40, 'BOUCLIER FSD', '#93C5FD');
              } else if (sim.invulnTimer <= 0) {
                e.collected = true;
                sim.armor -= 1;
                sim.combo = 1;
                sim.invulnTimer = 1.4;
                sim.shakeTimer = 0.35;
                sim.speedKmh = Math.max(95, sim.speedKmh * 0.65);
                soundEngine.playHit();
                spawnBurst(sim.playerPixelX, sim.playerY - 12, '#EF4444', 20);
                addFloatingText(sim.playerPixelX, sim.playerY - 42, 'IMPACT!', '#FCA5A5');

                if (sim.armor <= 0) {
                  sim.finished = true;
                  soundEngine.playGameOver();
                  onGameOver({
                    score: Math.floor(sim.score),
                    distanceKm: sim.distanceKm,
                    speedKmh: 0,
                    powerKw: 0,
                    batteryPct: sim.batteryPct,
                    armor: 0,
                    maxArmor: sim.maxArmor,
                    combo: sim.maxCombo,
                    isBoosting: false,
                    autopilotTimer: 0,
                    overchargeTimer: 0,
                    magnetTimer: 0,
                    sectorName: getSectorInfo(sim.distanceKm).name,
                    gameOverReason: 'damage',
                  });
                }
              }
            }
          }

          if (e.collected || e.y > sim.height + 160) {
            sim.entities.splice(i, 1);
          }
        }

        if (!sim.finished && sim.batteryPct <= 0) {
          sim.finished = true;
          soundEngine.playGameOver();
          onGameOver({
            score: Math.floor(sim.score),
            distanceKm: sim.distanceKm,
            speedKmh: 0,
            powerKw: 0,
            batteryPct: 0,
            armor: sim.armor,
            maxArmor: sim.maxArmor,
            combo: sim.maxCombo,
            isBoosting: false,
            autopilotTimer: 0,
            overchargeTimer: 0,
            magnetTimer: 0,
            sectorName: getSectorInfo(sim.distanceKm).name,
            gameOverReason: 'battery',
          });
        }

        for (let i = sim.particles.length - 1; i >= 0; i--) {
          const p = sim.particles[i];
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.life -= dt;
          if (p.life <= 0) sim.particles.splice(i, 1);
        }

        for (let i = sim.texts.length - 1; i >= 0; i--) {
          const t = sim.texts[i];
          t.y -= 48 * dt;
          t.life -= dt;
          if (t.life <= 0) sim.texts.splice(i, 1);
        }

        sim.hudSyncAccum += dt;
        if (sim.hudSyncAccum >= 0.065) {
          sim.hudSyncAccum = 0;
          emitHud();
        }
      } else if (state === 'TITLE_MENU') {
        sim.roadScroll += 250 * dt;
      }

      ctx.save();
      if (sim.shakeTimer > 0 && state === 'PLAYING') {
        const mag = (sim.shakeTimer / 0.35) * 9;
        ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
      }

      const nowSec = now * 0.001;
      if (viewModeRef.current === '3d') {
        render3DScene(nowSec, spec, state);
      } else {
        render2DScene(nowSec, spec, state);
      }

      ctx.restore();
      animId = requestAnimationFrame(tick);
    };

    animId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', resize);
      soundEngine.updateEngine(0, false, false);
    };
  }, [runId, externalControlsRef, onHudUpdate, onGameOver]);

  const mapPointerXToRoad = (clientX: number, rect: DOMRect) => {
    const rawX = clientX - rect.left;
    if (viewModeRef.current === '2d') {
      return rawX;
    }
    // Map screen drag across 74% central screen width smoothly into 3D road bounds
    const { roadLeft, roadWidth, width } = roadGeomRef.current;
    const span = width * 0.72;
    const start = (width - span) * 0.5;
    const norm = Math.max(0, Math.min(1, (rawX - start) / Math.max(1, span)));
    return roadLeft + norm * roadWidth;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (gameState !== 'PLAYING') return;
    soundEngine.unlock();
    const rect = e.currentTarget.getBoundingClientRect();
    pointerSteerRef.current.active = true;
    pointerSteerRef.current.targetX = mapPointerXToRoad(e.clientX, rect);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!pointerSteerRef.current.active || gameState !== 'PLAYING') return;
    const rect = e.currentTarget.getBoundingClientRect();
    pointerSteerRef.current.targetX = mapPointerXToRoad(e.clientX, rect);
  };

  const handlePointerUp = () => {
    pointerSteerRef.current.active = false;
    pointerSteerRef.current.targetX = null;
  };

  return (
    <canvas
      ref={canvasRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerLeave={handlePointerUp}
      className="fixed inset-0 w-full h-full block touch-none cursor-crosshair"
    />
  );
};
