import type { CityLocation, UserProfile } from '../types/airQuality.ts';

export const INDIAN_CITIES: CityLocation[] = [
  { id: 'delhi', name: 'Delhi', state: 'NCT of Delhi', latitude: 28.6139, longitude: 77.209 },
  { id: 'lucknow', name: 'Lucknow', state: 'Uttar Pradesh', latitude: 26.8467, longitude: 80.9462 },
  { id: 'patna', name: 'Patna', state: 'Bihar', latitude: 25.5941, longitude: 85.1376 },
  { id: 'jaipur', name: 'Jaipur', state: 'Rajasthan', latitude: 26.9124, longitude: 75.7873 },
  { id: 'mumbai', name: 'Mumbai', state: 'Maharashtra', latitude: 19.076, longitude: 72.8777 },
  { id: 'kolkata', name: 'Kolkata', state: 'West Bengal', latitude: 22.5726, longitude: 88.3639 },
  { id: 'bengaluru', name: 'Bengaluru', state: 'Karnataka', latitude: 12.9716, longitude: 77.5946 },
  { id: 'hyderabad', name: 'Hyderabad', state: 'Telangana', latitude: 17.385, longitude: 78.4867 },
  { id: 'chennai', name: 'Chennai', state: 'Tamil Nadu', latitude: 13.0827, longitude: 80.2707 },
  { id: 'pune', name: 'Pune', state: 'Maharashtra', latitude: 18.5204, longitude: 73.8567 },
];

export interface EvaluatorPreset {
  id: string;
  label: string;
  shortSubtitle: string;
  description: string;
  profile: UserProfile;
}

export const EVALUATOR_PRESETS: EvaluatorPreset[] = [
  {
    id: 'working_professional',
    label: 'Working Professional',
    shortSubtitle: 'Delhi · 45 min car commute · morning runner',
    description:
      'Commutes by car across Delhi NCR during peak hours, jogs early mornings, and has kitchen exhaust plus N95 masks at home.',
    profile: {
      presetId: 'working_professional',
      cityId: 'delhi',
      householdMembers: [],
      commuteMode: 'car',
      commuteDurationMin: 45,
      carpoolOccupancy: 2,
      outdoorActivities: ['morning_walk_jog', 'market_errands'],
      workSchoolTiming: 'standard_day',
      indoorResources: ['closable_windows', 'exhaust_fan', 'n95_masks', 'wet_mop'],
      budget: 'moderate',
    },
  },
  {
    id: 'family_young_children',
    label: 'Family with Young Children',
    shortSubtitle: 'Lucknow · school run · asthma sensitivity',
    description:
      'Household with school-age children and mild respiratory sensitivity, daily school drop-off, evening park routine, and one HEPA purifier.',
    profile: {
      presetId: 'family_young_children',
      cityId: 'lucknow',
      householdMembers: ['children', 'asthma_respiratory'],
      commuteMode: 'car',
      commuteDurationMin: 30,
      carpoolOccupancy: 2,
      outdoorActivities: ['school_playground', 'market_errands'],
      workSchoolTiming: 'early_morning',
      indoorResources: ['closable_windows', 'exhaust_fan', 'hepa_purifier', 'n95_masks', 'wet_mop'],
      budget: 'moderate',
    },
  },
  {
    id: 'senior_citizen',
    label: 'Senior Citizen',
    shortSubtitle: 'Patna · 65+ respiratory & heart care · low-cost',
    description:
      'Retired senior resident with cardiopulmonary sensitivity, morning walk habit, local market errands, focusing on zero-to-low-cost indoor protection.',
    profile: {
      presetId: 'senior_citizen',
      cityId: 'patna',
      householdMembers: ['seniors', 'asthma_respiratory', 'heart_condition'],
      commuteMode: 'walk_cycle',
      commuteDurationMin: 20,
      outdoorActivities: ['morning_walk_jog', 'market_errands'],
      workSchoolTiming: 'flexible_home',
      indoorResources: ['closable_windows', 'n95_masks', 'wet_mop'],
      budget: 'low_cost',
    },
  },
];

export function findCityById(cityId: string): CityLocation {
  return INDIAN_CITIES.find((c) => c.id === cityId) ?? INDIAN_CITIES[0];
}

export function findNearestIndianCity(lat: number, lon: number): { city: CityLocation; distanceKm: number } {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return { city: INDIAN_CITIES[0], distanceKm: 0 };
  }

  const toRad = (deg: number) => (deg * Math.PI) / 180;
  let nearest = INDIAN_CITIES[0];
  let bestDistance = Number.POSITIVE_INFINITY;

  for (const city of INDIAN_CITIES) {
    const dLat = toRad(city.latitude - lat);
    const dLon = toRad(city.longitude - lon);
    const rawA =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat)) *
        Math.cos(toRad(city.latitude)) *
        Math.sin(dLon / 2) *
        Math.sin(dLon / 2);
    const a = Math.min(1, Math.max(0, rawA));
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    const km = 6371 * c;
    if (km < bestDistance) {
      bestDistance = km;
      nearest = city;
    }
  }

  return { city: nearest, distanceKm: Math.round(bestDistance) };
}
