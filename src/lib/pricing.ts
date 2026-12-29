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
}

export interface QuoteEstimateResult {
  minPrice: number;
  maxPrice: number;
  basisLabel: string;
}

function roundTo5(val: number): number {
  return Math.max(0, Math.round(val / 5) * 5);
}

export function calculateQuoteEstimate(
  input: QuoteEstimateInput,
  config: PricingConfig
): QuoteEstimateResult {
  const waitCharge = (Math.max(0, input.waitMinutes) / 60) * config.waitHourlyRate;
  const suvPremium = input.vehicleClass === 'luxury_suv' ? 1.32 : 1.0;

  // If Google Routes returned an exact distance, compute route-aware range
  if (input.distanceMiles !== null && input.distanceMiles > 0 && input.serviceType !== 'hourly') {
    const base = input.vehicleClass === 'luxury_suv' ? config.suvBase : config.sedanBase;
    const distanceCost = input.distanceMiles * config.perMileRate * (input.vehicleClass === 'luxury_suv' ? 1.18 : 1);
    const serviceBuffer =
      input.serviceType === 'special_event'
        ? 45
        : input.serviceType === 'airport_lax'
        ? 18
        : input.serviceType === 'airport_sna'
        ? 20
        : 10;

    const raw = base + distanceCost + waitCharge + serviceBuffer;
    const minPrice = roundTo5(raw * 0.92);
    const maxPrice = roundTo5(raw * 1.16);
    return {
      minPrice,
      maxPrice: Math.max(minPrice + 20, maxPrice),
      basisLabel: `Estimated for ${input.distanceMiles.toFixed(1)} mi route`,
    };
  }

  // Otherwise return owner's configured indicative range for the selected service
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
    case 'hourly':
      baseMin = config.hourlyMin * 2;
      baseMax = config.hourlyMax * 2;
      basisLabel = 'Indicative 2-hr minimum charter';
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

  const adjustedMin = roundTo5(baseMin * (input.serviceType === 'hourly' ? (input.vehicleClass === 'luxury_suv' ? 1.25 : 1) : suvPremium) + waitCharge);
  const adjustedMax = roundTo5(baseMax * (input.serviceType === 'hourly' ? (input.vehicleClass === 'luxury_suv' ? 1.25 : 1) : suvPremium) + waitCharge);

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
