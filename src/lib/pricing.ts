import { ServiceTypeId, VehicleClassId } from './constants';

export interface PricingConfig {
  laxMin: number;
  laxMax: number;
  lgbMin: number;
  lgbMax: number;
  snaMin: number;
  snaMax: number;
  hourlyMin: number;
  hourlyMax: number;
  corporateMin: number;
  corporateMax: number;
  eventMin: number;
  eventMax: number;
  sedanBase: number;
  suvBase: number;
  perMileRate: number;
  waitHourlyRate: number;
  pricingDisclaimer: string;
}

export const DEFAULT_PRICING_CONFIG: PricingConfig = {
  laxMin: 120,
  laxMax: 185,
  lgbMin: 95,
  lgbMax: 150,
  snaMin: 175,
  snaMax: 260,
  hourlyMin: 110,
  hourlyMax: 165,
  corporateMin: 130,
  corporateMax: 210,
  eventMin: 150,
  eventMax: 240,
  sedanBase: 85,
  suvBase: 125,
  perMileRate: 3.75,
  waitHourlyRate: 75,
  pricingDisclaimer:
    'Indicative guidance only. Final pricing is confirmed directly by the owner based on schedule, exact routing, tolls, and wait time.',
};

export interface QuoteEstimateInput {
  serviceType: ServiceTypeId;
  vehicleClass: VehicleClassId;
  distanceMiles: number | null;
  waitMinutes: number;
  passengers: number;
  luggageCount?: number;
  isEstimatedDistance?: boolean;
}

export interface QuoteEstimateResult {
  minPrice: number;
  maxPrice: number;
  basisLabel: string;
}

function roundTo5(val: number): number {
  return Math.max(0, Math.round(val / 5) * 5);
}

// Fast local road-distance estimate between two coordinate pairs (~1.28x straight-line factor)
export function estimateRoadDistanceMiles(
  origin: { lat: number; lng: number } | null,
  destination: { lat: number; lng: number } | null
): number | null {
  if (!origin || !destination) return null;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 3958.8; // Earth radius in miles
  const dLat = toRad(destination.lat - origin.lat);
  const dLng = toRad(destination.lng - origin.lng);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(origin.lat)) *
      Math.cos(toRad(destination.lat)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const straightMiles = R * c;
  if (!Number.isFinite(straightMiles) || straightMiles < 0.2) return null;
  return straightMiles * 1.28;
}

export function calculateQuoteEstimate(
  input: QuoteEstimateInput,
  config: PricingConfig
): QuoteEstimateResult {
  const waitCharge = (Math.max(0, input.waitMinutes) / 60) * config.waitHourlyRate;
  const isSuv =
    input.vehicleClass === 'luxury_suv' ||
    input.passengers > 3 ||
    (input.luggageCount ?? 0) > 4;
  const suvPremium = isSuv ? 1.32 : 1.0;

  // Hourly charter uses base 2-hour minimum plus any extra planned time
  if (input.serviceType === 'hourly') {
    const charterHours = Math.max(2, 2 + Math.max(0, input.waitMinutes) / 60);
    const rateMult = isSuv ? 1.28 : 1.0;
    const minPrice = roundTo5(config.hourlyMin * charterHours * rateMult);
    const maxPrice = roundTo5(config.hourlyMax * charterHours * rateMult);
    const hoursLabel =
      charterHours % 1 === 0 ? `${charterHours}-hr` : `${charterHours.toFixed(1)}-hr`;
    return {
      minPrice,
      maxPrice: Math.max(minPrice + 25, maxPrice),
      basisLabel: `Indicative ${hoursLabel} private charter`,
    };
  }

  // Use exact driving distance from Google Routes, or instant local coordinate estimate
  if (input.distanceMiles !== null && input.distanceMiles > 0) {
    const base = isSuv ? config.suvBase : config.sedanBase;
    const distanceCost = input.distanceMiles * config.perMileRate * (isSuv ? 1.18 : 1);
    const serviceBuffer =
      input.serviceType === 'special_event'
        ? 55
        : input.serviceType === 'corporate'
        ? 30
        : input.serviceType === 'airport_sna'
        ? 25
        : input.serviceType === 'airport_lax'
        ? 18
        : 10;

    const raw = base + distanceCost + waitCharge + serviceBuffer;
    const minPrice = roundTo5(raw * 0.92);
    const maxPrice = roundTo5(raw * 1.16);
    return {
      minPrice,
      maxPrice: Math.max(minPrice + 20, maxPrice),
      basisLabel: input.isEstimatedDistance
        ? `Estimated ~${input.distanceMiles.toFixed(1)} mi route`
        : `Estimated for ${input.distanceMiles.toFixed(1)} mi route`,
    };
  }

  // Immediate configured indicative range for the selected service category
  let baseMin = config.laxMin;
  let baseMax = config.laxMax;
  let basisLabel = 'Indicative service range';

  switch (input.serviceType) {
    case 'airport_lax':
      baseMin = config.laxMin;
      baseMax = config.laxMax;
      basisLabel = 'South Bay to LAX guidance';
      break;
    case 'airport_lgb':
      baseMin = config.lgbMin;
      baseMax = config.lgbMax;
      basisLabel = 'South Bay to LGB guidance';
      break;
    case 'airport_sna':
      baseMin = config.snaMin;
      baseMax = config.snaMax;
      basisLabel = 'South Bay to SNA guidance';
      break;
    case 'corporate':
      baseMin = config.corporateMin;
      baseMax = config.corporateMax;
      basisLabel = 'Corporate transfer guidance';
      break;
    case 'special_event':
      baseMin = config.eventMin;
      baseMax = config.eventMax;
      basisLabel = 'Special event guidance';
      break;
  }

  const adjustedMin = roundTo5(baseMin * suvPremium + waitCharge);
  const adjustedMax = roundTo5(baseMax * suvPremium + waitCharge);

  return {
    minPrice: adjustedMin,
    maxPrice: Math.max(adjustedMin + 25, adjustedMax),
    basisLabel,
  };
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatPriceRange(min: number, max: number): string {
  return `${formatCurrency(min)} – ${formatCurrency(max)}`;
}
