import { VehicleSpec } from './types';

export const VEHICLES: VehicleSpec[] = [
  {
    id: 'model-3',
    name: 'Model 3',
    trim: 'Performance',
    bodyColor: '#E82127',
    accentColor: '#F87171',
    roofColor: '#111827',
    baseSpeedKmh: 155,
    boostSpeedKmh: 262,
    handling: 1.25,
    efficiency: 0.88,
    maxArmor: 3,
    magnetRadius: 68,
    description: 'Direction ultra-vive et efficience optimisée sur longue distance.',
  },
  {
    id: 'model-s',
    name: 'Model S',
    trim: 'Plaid',
    bodyColor: '#F8FAFC',
    accentColor: '#3E6AE1',
    roofColor: '#0F172A',
    baseSpeedKmh: 175,
    boostSpeedKmh: 322,
    handling: 1.05,
    efficiency: 1.0,
    maxArmor: 3,
    magnetRadius: 64,
    description: 'Vitesse de pointe Plaid inégalée et accélération instantanée.',
  },
  {
    id: 'cybertruck',
    name: 'Cybertruck',
    trim: 'Cyberbeast',
    bodyColor: '#94A3B8',
    accentColor: '#38BDF8',
    roofColor: '#475569',
    baseSpeedKmh: 150,
    boostSpeedKmh: 245,
    handling: 0.92,
    efficiency: 1.08,
    maxArmor: 4,
    magnetRadius: 112,
    description: 'Exosquelette blindé (+1 résistance) et large rayon d’attraction kWh.',
  },
];

export function getVehicleById(id: string): VehicleSpec {
  return VEHICLES.find((v) => v.id === id) ?? VEHICLES[0];
}
