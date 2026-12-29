// Blueprint-synchronized validation limits matching firebase-blueprint.json & firestore.rules
export const FIELD_LIMITS = {
  referenceCode: { min: 6, max: 24, pattern: /^[A-Z0-9-]+$/ },
  customerName: { min: 2, max: 120 },
  customerEmail: { min: 5, max: 160, pattern: /^[^@\s]+@[^@\s]+\.[^@\s]+$/ },
  customerPhone: { min: 7, max: 30 },
  pickupAddress: { min: 3, max: 300 },
  destinationAddress: { min: 3, max: 300 },
  pickupDate: { pattern: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/ },
  pickupTime: { pattern: /^[0-9]{2}:[0-9]{2}$/ },
  flightNumber: { max: 32 },
  notes: { max: 1000 },
  ownerNotes: { max: 1000 },
  pricingDisclaimer: { max: 300 },
  reasonLabel: { max: 80 },
} as const;

export function generateReferenceCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `SBL-${suffix}`;
}

export interface QuoteFormInput {
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  pickupAddress: string;
  destinationAddress: string;
  pickupDate: string;
  pickupTime: string;
  passengers: number;
  luggageCount: number;
  waitMinutes: number;
  flightNumber: string;
  notes: string;
}

export function validateQuoteForm(
  input: QuoteFormInput,
  blockedDates: Set<string>
): Record<string, string> {
  const errors: Record<string, string> = {};

  const name = input.customerName.trim();
  if (name.length < FIELD_LIMITS.customerName.min || name.length > FIELD_LIMITS.customerName.max) {
    errors.customerName = 'Please enter your full name.';
  }

  const email = input.customerEmail.trim();
  if (
    email.length < FIELD_LIMITS.customerEmail.min ||
    email.length > FIELD_LIMITS.customerEmail.max ||
    !FIELD_LIMITS.customerEmail.pattern.test(email)
  ) {
    errors.customerEmail = 'Please enter a valid email address.';
  }

  const phone = input.customerPhone.trim();
  const digitCount = phone.replace(/\D/g, '').length;
  if (phone.length < FIELD_LIMITS.customerPhone.min || phone.length > FIELD_LIMITS.customerPhone.max || digitCount < 7) {
    errors.customerPhone = 'Please enter a valid phone number.';
  }

  const pickup = input.pickupAddress.trim();
  if (pickup.length < FIELD_LIMITS.pickupAddress.min || pickup.length > FIELD_LIMITS.pickupAddress.max) {
    errors.pickupAddress = 'Please enter a pickup address or neighborhood.';
  }

  const dest = input.destinationAddress.trim();
  if (dest.length < FIELD_LIMITS.destinationAddress.min || dest.length > FIELD_LIMITS.destinationAddress.max) {
    errors.destinationAddress = 'Please enter a destination or airport.';
  }

  if (!FIELD_LIMITS.pickupDate.pattern.test(input.pickupDate)) {
    errors.pickupDate = 'Please select a valid pickup date.';
  } else if (blockedDates.has(input.pickupDate)) {
    errors.pickupDate = 'This date is currently fully booked. Please choose another date or call us.';
  }

  if (!FIELD_LIMITS.pickupTime.pattern.test(input.pickupTime)) {
    errors.pickupTime = 'Please select a pickup time.';
  }

  if (!Number.isInteger(input.passengers) || input.passengers < 1 || input.passengers > 7) {
    errors.passengers = 'Select between 1 and 6 passengers.';
  }

  if (input.flightNumber.trim().length > FIELD_LIMITS.flightNumber.max) {
    errors.flightNumber = 'Flight number is too long.';
  }

  if (input.notes.trim().length > FIELD_LIMITS.notes.max) {
    errors.notes = 'Please keep notes under 1,000 characters.';
  }

  return errors;
}

export function sanitizeStr(val: string, maxLen: number): string {
  return val.trim().slice(0, maxLen);
}
