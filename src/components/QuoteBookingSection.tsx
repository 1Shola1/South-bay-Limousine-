import { FormEvent, useEffect, useMemo, useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { User } from 'firebase/auth';
import {
  CheckCircle2,
  Crosshair,
  Loader2,
  Phone,
  AlertCircle,
  Calendar,
  ArrowUpRight,
} from 'lucide-react';
import {
  BUSINESS_INFO,
  FLEET,
  GENERATED_IMAGES,
  SERVICES,
  SERVICE_AREAS,
  ServiceTypeId,
  VehicleClassId,
} from '../lib/constants';
import {
  PricingConfig,
  calculateQuoteEstimate,
  estimateRoadDistanceMiles,
  formatPriceRange,
} from '../lib/pricing';
import {
  FIELD_LIMITS,
  generateReferenceCode,
  sanitizeStr,
  validateQuoteForm,
} from '../lib/validation';
import { OperationType, db, handleFirestoreError } from '../lib/firebase';
import {
  PlacesAutocompleteInput,
  SelectedPlaceValue,
} from './PlacesAutocompleteInput';
import { RouteBookingMap, RouteMetrics } from './RouteBookingMap';
import { LuxuryImage } from './LuxuryImage';

export interface QuotePrefill {
  serviceType?: ServiceTypeId;
  vehicleClass?: VehicleClassId;
  pickupAddress?: string;
  pickupCoords?: { lat: number; lng: number } | null;
  destinationAddress?: string;
  destinationCoords?: { lat: number; lng: number } | null;
  nonce: number;
}

interface QuoteBookingSectionProps {
  hasMapsKey: boolean;
  pricing: PricingConfig;
  blockedDates: Set<string>;
  currentUser: User | null;
  prefill: QuotePrefill | null;
  showBanner?: boolean;
}

interface ConfirmedSubmission {
  referenceCode: string;
  customerName: string;
  customerEmail: string;
  serviceLabel: string;
  vehicleLabel: string;
  pickupAddress: string;
  destinationAddress: string;
  pickupDate: string;
  pickupTime: string;
  estimatedRange: string;
}

function getTomorrowIso(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toISOString().slice(0, 10);
}

const AIRPORT_COORDS: Record<'airport_lax' | 'airport_lgb' | 'airport_sna', { lat: number; lng: number }> = {
  airport_lax: { lat: 33.9416, lng: -118.4085 },
  airport_lgb: { lat: 33.8177, lng: -118.1516 },
  airport_sna: { lat: 33.6762, lng: -117.8675 },
};

function isDefaultAirportAddress(addr: string): boolean {
  const clean = addr.trim();
  return (
    clean === 'Los Angeles International Airport (LAX), Los Angeles, CA' ||
    clean === 'Long Beach Airport (LGB), Long Beach, CA' ||
    clean === 'John Wayne Airport (SNA), Santa Ana, CA'
  );
}

function detectAirportDestination(
  addr: string
): { serviceId: 'airport_lax' | 'airport_lgb' | 'airport_sna'; label: string } | null {
  const lower = addr.toLowerCase();
  if (lower.includes('long beach airport') || /\blgb\b/.test(lower)) {
    return { serviceId: 'airport_lgb', label: 'Long Beach Airport (LGB)' };
  }
  if (lower.includes('los angeles international') || /\blax\b/.test(lower)) {
    return { serviceId: 'airport_lax', label: 'LAX Airport' };
  }
  if (lower.includes('john wayne') || /\bsna\b/.test(lower)) {
    return { serviceId: 'airport_sna', label: 'John Wayne Airport (SNA)' };
  }
  return null;
}

function resolveKnownAreaCoords(addr: string): { lat: number; lng: number } | null {
  const lower = addr.toLowerCase().trim();
  if (lower.length < 3) return null;
  const airport = detectAirportDestination(addr);
  if (airport) return AIRPORT_COORDS[airport.serviceId];
  const match = SERVICE_AREAS.find(
    (area) =>
      lower.includes(area.name.toLowerCase()) ||
      lower.includes(area.typicalAddress.toLowerCase())
  );
  return match ? match.coordinates : null;
}

export function QuoteBookingSection({
  hasMapsKey,
  pricing,
  blockedDates,
  currentUser,
  prefill,
  showBanner = true,
}: QuoteBookingSectionProps) {
  const [serviceType, setServiceType] = useState<ServiceTypeId>('airport_lax');
  const [vehicleClass, setVehicleClass] = useState<VehicleClassId>('executive_sedan');
  const [pickupAddress, setPickupAddress] = useState('Rancho Palos Verdes, CA');
  const [pickupCoords, setPickupCoords] = useState<{ lat: number; lng: number } | null>({
    lat: 33.7445,
    lng: -118.387,
  });
  const [destinationAddress, setDestinationAddress] = useState(
    'Los Angeles International Airport (LAX), Los Angeles, CA'
  );
  const [destinationCoords, setDestinationCoords] = useState<{
    lat: number;
    lng: number;
  } | null>({ lat: 33.9416, lng: -118.4085 });

  const [pickupDate, setPickupDate] = useState(getTomorrowIso);
  const [pickupTime, setPickupTime] = useState('09:00');
  const [passengers, setPassengers] = useState(2);
  const [luggageCount, setLuggageCount] = useState(2);
  const [waitMinutes, setWaitMinutes] = useState(0);
  const [flightNumber, setFlightNumber] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [notes, setNotes] = useState('');

  const [routeMetrics, setRouteMetrics] = useState<RouteMetrics | null>(null);
  const [locating, setLocating] = useState(false);
  const [geoNotice, setGeoNotice] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmed, setConfirmed] = useState<ConfirmedSubmission | null>(null);

  useEffect(() => {
    if (!prefill) return;
    setRouteMetrics(null);
    const detectedFromDest =
      prefill.destinationAddress !== undefined
        ? detectAirportDestination(prefill.destinationAddress)
        : null;

    if (prefill.serviceType) {
      setServiceType(prefill.serviceType);
      const meta = SERVICES.find((s) => s.id === prefill.serviceType);
      if (prefill.destinationAddress === undefined) {
        if (meta?.defaultDestination) {
          setDestinationAddress(meta.defaultDestination);
          if (
            prefill.serviceType === 'airport_lax' ||
            prefill.serviceType === 'airport_lgb' ||
            prefill.serviceType === 'airport_sna'
          ) {
            setDestinationCoords(AIRPORT_COORDS[prefill.serviceType]);
          }
        } else if (isDefaultAirportAddress(destinationAddress)) {
          setDestinationAddress('');
          setDestinationCoords(null);
        }
      }
    } else if (detectedFromDest) {
      setServiceType(detectedFromDest.serviceId);
    }

    if (prefill.vehicleClass) setVehicleClass(prefill.vehicleClass);
    if (prefill.pickupAddress !== undefined) {
      setPickupAddress(prefill.pickupAddress);
      setPickupCoords(prefill.pickupCoords ?? null);
    }
    if (prefill.destinationAddress !== undefined) {
      setDestinationAddress(prefill.destinationAddress);
      setDestinationCoords(prefill.destinationCoords ?? null);
    }
    setConfirmed(null);
  }, [prefill]);

  useEffect(() => {
    if (currentUser?.displayName && !customerName) {
      setCustomerName(currentUser.displayName);
    }
    if (currentUser?.email && !customerEmail) {
      setCustomerEmail(currentUser.email);
    }
  }, [currentUser, customerName, customerEmail]);

  const handleServiceChange = (nextService: ServiceTypeId) => {
    setServiceType(nextService);
    setRouteMetrics(null);
    const meta = SERVICES.find((s) => s.id === nextService);
    if (meta?.defaultDestination) {
      setDestinationAddress(meta.defaultDestination);
      if (
        nextService === 'airport_lax' ||
        nextService === 'airport_lgb' ||
        nextService === 'airport_sna'
      ) {
        setDestinationCoords(AIRPORT_COORDS[nextService]);
      }
    } else if (isDefaultAirportAddress(destinationAddress)) {
      setDestinationAddress('');
      setDestinationCoords(null);
    }
  };

  const handleVehicleChange = (nextVehicle: VehicleClassId) => {
    setVehicleClass(nextVehicle);
    if (nextVehicle === 'executive_sedan' && passengers > 3) {
      setPassengers(3);
    }
  };

  const handlePickupSelect = (place: SelectedPlaceValue) => {
    setPickupAddress(place.address);
    setPickupCoords(place.location);
    setRouteMetrics(null);
    setGeoNotice(null);
  };

  const handleDestinationSelect = (place: SelectedPlaceValue) => {
    setDestinationAddress(place.address);
    setDestinationCoords(place.location);
    setRouteMetrics(null);
  };

  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) {
      setGeoNotice('Location services are unavailable on this browser. Please type your address.');
      return;
    }
    setLocating(true);
    setGeoNotice(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setPickupCoords(coords);
        setPickupAddress(`Current location (${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)})`);
        setRouteMetrics(null);
        setLocating(false);
        setGeoNotice('Current GPS coordinates applied to your pickup pin and route.');
      },
      () => {
        setLocating(false);
        setGeoNotice('Location permission was declined. Please enter your pickup address.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const fallbackDistanceMiles = useMemo(
    () => estimateRoadDistanceMiles(pickupCoords, destinationCoords),
    [pickupCoords, destinationCoords]
  );

  const estimate = useMemo(() => {
    const activeDistance = routeMetrics?.distanceMiles ?? fallbackDistanceMiles;
    const isEstimated = routeMetrics === null && fallbackDistanceMiles !== null;
    return calculateQuoteEstimate(
      {
        serviceType,
        vehicleClass,
        distanceMiles: activeDistance,
        waitMinutes,
        passengers,
        luggageCount,
        isEstimatedDistance: isEstimated,
      },
      pricing
    );
  }, [
    serviceType,
    vehicleClass,
    routeMetrics,
    fallbackDistanceMiles,
    waitMinutes,
    passengers,
    luggageCount,
    pricing,
  ]);

  const isDateBlocked = blockedDates.has(pickupDate);
  const isAirportService =
    serviceType === 'airport_lax' || serviceType === 'airport_lgb' || serviceType === 'airport_sna';

  const detectedAirport = detectAirportDestination(destinationAddress);
  const airportMismatch = serviceType === 'hourly' && detectedAirport ? detectedAirport : null;

  const missingContactFields: string[] = [];
  if (!customerName.trim()) missingContactFields.push('Full name');
  if (!customerEmail.trim()) missingContactFields.push('Email');
  if (!customerPhone.trim()) missingContactFields.push('Phone');

  const routeOrigin = pickupCoords ?? (pickupAddress.trim().length >= 3 ? pickupAddress.trim() : null);
  const routeDestination =
    destinationCoords ??
    (destinationAddress.trim().length >= 3 ? destinationAddress.trim() : null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    const validationErrors = validateQuoteForm(
      {
        customerName,
        customerEmail,
        customerPhone,
        pickupAddress,
        destinationAddress,
        pickupDate,
        pickupTime,
        passengers,
        luggageCount,
        waitMinutes,
        flightNumber,
        notes,
      },
      blockedDates
    );

    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      const firstKey = Object.keys(validationErrors)[0];
      const fieldIdMap: Record<string, string> = {
        pickupAddress: hasMapsKey ? 'pickupAddress' : 'pickupPlain',
        destinationAddress: hasMapsKey ? 'destinationAddress' : 'destPlain',
        customerName: 'customerName',
        customerEmail: 'customerEmail',
        customerPhone: 'customerPhone',
      };
      const targetEl = document.getElementById(fieldIdMap[firstKey] ?? 'booking-details-panel');
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        if ('focus' in targetEl && typeof (targetEl as HTMLElement).focus === 'function') {
          window.setTimeout(() => (targetEl as HTMLElement).focus(), 200);
        }
      }
      return;
    }

    setErrors({});
    setIsSubmitting(true);

    const referenceCode = generateReferenceCode();
    const docId = referenceCode;
    const path = `quoteRequests/${docId}`;

    const isVerifiedSignedIn = Boolean(currentUser && currentUser.emailVerified);

    const payload: Record<string, unknown> = {
      referenceCode,
      customerUid: isVerifiedSignedIn ? currentUser!.uid : 'guest',
      customerName: sanitizeStr(customerName, FIELD_LIMITS.customerName.max),
      customerEmail: sanitizeStr(customerEmail, FIELD_LIMITS.customerEmail.max),
      customerPhone: sanitizeStr(customerPhone, FIELD_LIMITS.customerPhone.max),
      serviceType,
      vehicleClass,
      pickupAddress: sanitizeStr(pickupAddress, FIELD_LIMITS.pickupAddress.max),
      destinationAddress: sanitizeStr(destinationAddress, FIELD_LIMITS.destinationAddress.max),
      pickupDate,
      pickupTime,
      passengers: Number(passengers),
      luggageCount: Number(luggageCount),
      waitMinutes: Number(waitMinutes),
      estimatedMinPrice: Number(estimate.minPrice),
      estimatedMaxPrice: Number(estimate.maxPrice),
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (routeMetrics) {
      payload.estimatedDistanceMiles = Number(routeMetrics.distanceMiles.toFixed(1));
      payload.estimatedDurationMinutes = Math.round(routeMetrics.durationMinutes);
    }

    const trimmedFlight = sanitizeStr(flightNumber, FIELD_LIMITS.flightNumber.max);
    if (trimmedFlight) payload.flightNumber = trimmedFlight;

    const trimmedNotes = sanitizeStr(notes, FIELD_LIMITS.notes.max);
    if (trimmedNotes) payload.notes = trimmedNotes;

    try {
      await setDoc(doc(db, 'quoteRequests', docId), payload);
      const serviceMeta = SERVICES.find((s) => s.id === serviceType);
      const vehicleMeta = FLEET.find((v) => v.id === vehicleClass);
      setConfirmed({
        referenceCode,
        customerName: sanitizeStr(customerName, FIELD_LIMITS.customerName.max),
        customerEmail: sanitizeStr(customerEmail, FIELD_LIMITS.customerEmail.max),
        serviceLabel: serviceMeta?.title ?? 'Private Chauffeur',
        vehicleLabel: vehicleMeta?.name ?? 'Luxury Vehicle',
        pickupAddress: sanitizeStr(pickupAddress, FIELD_LIMITS.pickupAddress.max),
        destinationAddress: sanitizeStr(destinationAddress, FIELD_LIMITS.destinationAddress.max),
        pickupDate,
        pickupTime,
        estimatedRange: formatPriceRange(estimate.minPrice, estimate.maxPrice),
      });
    } catch (err) {
      setSubmitError(
        'We could not submit your quote request right now. Please try again or call 310-756-2838 directly.'
      );
      try {
        handleFirestoreError(err, OperationType.CREATE, path);
      } catch {
        // Logged
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  if (confirmed) {
    return (
      <div className="max-w-3xl mx-auto px-6 py-12">
        <div className="bg-white border border-[#111111]/10 rounded-2xl p-8 md:p-12 text-[#111111]">
          <div className="flex items-center gap-2.5 text-[#111111] mb-4">
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            <span className="text-sm font-medium">Quote request received</span>
          </div>
          <h3 className="font-display text-3xl md:text-4xl font-medium tracking-tight leading-tight mb-3">
            Thank you, {confirmed.customerName}.
          </h3>
          <p className="text-sm md:text-base text-[#7C7C78] leading-relaxed mb-8">
            Your request has been logged for review. We will check vehicle availability and reply to{' '}
            <span className="font-medium text-[#111111]">{confirmed.customerEmail}</span> with your
            confirmed reservation details and final price.
          </p>

          <div className="grid sm:grid-cols-2 gap-6 py-6 border-y border-[#111111]/10 text-sm">
            <div>
              <p className="text-xs text-[#7C7C78] mb-1">Reference</p>
              <p className="font-semibold text-[#111111] tabular-nums">{confirmed.referenceCode}</p>
            </div>
            <div>
              <p className="text-xs text-[#7C7C78] mb-1">Indicative Guidance</p>
              <p className="font-semibold text-[#111111] tabular-nums">{confirmed.estimatedRange}</p>
            </div>
            <div>
              <p className="text-xs text-[#7C7C78] mb-1">Service &amp; Vehicle</p>
              <p className="text-[#111111]">
                {confirmed.serviceLabel} · {confirmed.vehicleLabel}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#7C7C78] mb-1">Scheduled Pickup</p>
              <p className="text-[#111111] tabular-nums">
                {confirmed.pickupDate} at {confirmed.pickupTime}
              </p>
            </div>
            <div className="sm:col-span-2">
              <p className="text-xs text-[#7C7C78] mb-1">Route</p>
              <p className="text-[#111111]">
                {confirmed.pickupAddress} to {confirmed.destinationAddress}
              </p>
            </div>
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => setConfirmed(null)}
              className="inline-flex items-center gap-2 pl-5 pr-1.5 py-1.5 rounded-full bg-[#111111] text-white text-sm font-medium hover:bg-[#2A2A27] transition-colors cursor-pointer"
            >
              <span>Request Another Ride</span>
              <span className="w-7 h-7 rounded-full bg-white text-[#111111] inline-flex items-center justify-center">
                <ArrowUpRight className="w-4 h-4" />
              </span>
            </button>
            <a
              href={BUSINESS_INFO.phoneHref}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full border border-[#111111]/15 text-sm font-medium text-[#111111] hover:border-[#111111]/40 transition-colors"
            >
              <Phone className="w-4 h-4" />
              <span>Urgent? Call {BUSINESS_INFO.phoneDisplay}</span>
            </a>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      {/* Reference-Matched Full-Bleed Photographic Quote Request Banner */}
      {showBanner && (
        <div className="relative overflow-hidden py-20 md:py-28 px-6 text-white">
          <LuxuryImage
            src={GENERATED_IMAGES.cabin}
            alt="Luxury passenger cabin interior looking out over the twilight coastline"
            containerClassName="absolute inset-0 w-full h-full"
            className="w-full h-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-[#0D0F0E]/68 backdrop-blur-[1px]" />

          <div className="relative z-10 max-w-2xl mx-auto text-center">
            <h2 className="font-display text-[1.9rem] sm:text-[2.4rem] lg:text-[2.65rem] font-medium tracking-[-0.03em] leading-[1.08] mb-8">
              Submit a Ride Request
            </h2>

            <div className="max-w-[380px] mx-auto space-y-2.5 text-left">
              <input
                type="text"
                value={pickupAddress}
                onChange={(e) => {
                  setPickupAddress(e.target.value);
                  setPickupCoords(null);
                }}
                aria-label="Quick pickup location"
                placeholder="Pickup location (e.g. Rancho Palos Verdes)"
                className="w-full h-[42px] px-4 rounded-full bg-white/10 border border-white/45 text-[12.5px] text-white placeholder:text-white/75 backdrop-blur-sm focus:outline-none focus:border-white"
              />
              <select
                value={serviceType}
                onChange={(e) => handleServiceChange(e.target.value as ServiceTypeId)}
                aria-label="Quick service type"
                className="w-full h-[42px] px-4 rounded-full bg-white/10 border border-white/45 text-[12.5px] text-white backdrop-blur-sm focus:outline-none focus:border-white"
              >
                {SERVICES.map((service) => (
                  <option key={service.id} value={service.id} className="text-[#111111] bg-white">
                    {service.title}
                  </option>
                ))}
              </select>
              <div className="w-full h-[42px] px-4 rounded-full bg-white/10 border border-white/45 text-[12.5px] text-white/90 backdrop-blur-sm flex items-center justify-between tabular-nums">
                <span>Indicative range</span>
                <span className="font-semibold text-white">
                  {formatPriceRange(estimate.minPrice, estimate.maxPrice)}
                </span>
              </div>

              <div className="pt-2 flex items-center justify-start">
                <button
                  type="button"
                  onClick={() => {
                    const panel = document.getElementById('booking-details-panel');
                    if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                  className="inline-flex items-center gap-3 pl-5 pr-1.5 py-1.5 rounded-full bg-white text-[#111111] text-[12.5px] font-medium hover:bg-[#F5F5F3] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <span>Complete Booking Details</span>
                  <span className="w-7 h-7 rounded-full bg-[#111111] text-white inline-flex items-center justify-center">
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Crisp White Detailed Quote Form & Live Google Routes Map */}
      <div
        id="booking-details-panel"
        className={`max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 scroll-mt-20 ${
          showBanner ? 'py-16 md:py-20' : 'pt-4 pb-20 md:pb-24'
        }`}
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
          <form
            onSubmit={handleSubmit}
            noValidate
            className="lg:col-span-7 bg-white border border-[#111111]/8 rounded-2xl p-5 sm:p-8 lg:p-10 text-[#111111]"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2 pb-6 mb-6 border-b border-[#111111]/8">
              <div>
                <h3 className="font-display text-2xl sm:text-3xl font-medium tracking-[-0.025em]">
                  Trip details &amp; contact
                </h3>
                <p className="text-sm text-[#7C7C78] mt-1">
                  No payment required now. Owner reviews availability and confirms final pricing.
                </p>
              </div>
            </div>

            <div className="space-y-5">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="serviceType" className="block text-sm font-medium mb-1.5">
                    Service type
                  </label>
                  <select
                    id="serviceType"
                    value={serviceType}
                    onChange={(e) => handleServiceChange(e.target.value as ServiceTypeId)}
                    className="w-full min-h-[46px] px-3.5 py-2.5 rounded-lg border border-[#111111]/15 bg-[#F9F9F8] text-sm text-[#111111] focus:border-[#111111] focus:outline-none"
                  >
                    {SERVICES.map((service) => (
                      <option key={service.id} value={service.id}>
                        {service.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="vehicleClass" className="block text-sm font-medium mb-1.5">
                    Vehicle class
                  </label>
                  <select
                    id="vehicleClass"
                    value={vehicleClass}
                    onChange={(e) => handleVehicleChange(e.target.value as VehicleClassId)}
                    className="w-full min-h-[46px] px-3.5 py-2.5 rounded-lg border border-[#111111]/15 bg-[#F9F9F8] text-sm text-[#111111] focus:border-[#111111] focus:outline-none"
                  >
                    {FLEET.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name} (Up to {v.passengers} guests)
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {hasMapsKey ? (
                <>
                  <PlacesAutocompleteInput
                    id="pickupAddress"
                    label="Pickup location"
                    value={pickupAddress}
                    placeholder="Street address, neighborhood, or hotel"
                    error={errors.pickupAddress}
                    onChangeText={(txt) => {
                      setPickupAddress(txt);
                      setPickupCoords(null);
                      setRouteMetrics(null);
                    }}
                    onSelectPlace={handlePickupSelect}
                    rightAction={
                      <button
                        type="button"
                        onClick={handleUseCurrentLocation}
                        disabled={locating}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#111111] hover:opacity-70 transition-opacity cursor-pointer disabled:opacity-50"
                      >
                        {locating ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Crosshair className="w-3.5 h-3.5" />
                        )}
                        <span>Use my location</span>
                      </button>
                    }
                  />
                  {geoNotice && <p className="text-xs text-[#7C7C78] -mt-3">{geoNotice}</p>}

                  <PlacesAutocompleteInput
                    id="destinationAddress"
                    label="Destination"
                    value={destinationAddress}
                    placeholder="Airport terminal, hotel, or venue"
                    error={errors.destinationAddress}
                    onChangeText={(txt) => {
                      setDestinationAddress(txt);
                      setDestinationCoords(null);
                      setRouteMetrics(null);
                    }}
                    onSelectPlace={handleDestinationSelect}
                  />
                </>
              ) : (
                <div className="space-y-4">
                  <div>
                    <label htmlFor="pickupPlain" className="block text-sm font-medium mb-1.5">
                      Pickup location
                    </label>
                    <input
                      id="pickupPlain"
                      type="text"
                      value={pickupAddress}
                      onChange={(e) => {
                        const next = e.target.value;
                        setPickupAddress(next);
                        setPickupCoords(resolveKnownAreaCoords(next));
                        setRouteMetrics(null);
                      }}
                      className="w-full min-h-[46px] px-3.5 py-2.5 rounded-lg border border-[#111111]/15 bg-[#F9F9F8] text-sm"
                    />
                    {errors.pickupAddress && (
                      <p className="mt-1 text-xs text-red-700 font-medium">{errors.pickupAddress}</p>
                    )}
                  </div>
                  <div>
                    <label htmlFor="destPlain" className="block text-sm font-medium mb-1.5">
                      Destination
                    </label>
                    <input
                      id="destPlain"
                      type="text"
                      value={destinationAddress}
                      onChange={(e) => {
                        const next = e.target.value;
                        setDestinationAddress(next);
                        setDestinationCoords(resolveKnownAreaCoords(next));
                        setRouteMetrics(null);
                      }}
                      className="w-full min-h-[46px] px-3.5 py-2.5 rounded-lg border border-[#111111]/15 bg-[#F9F9F8] text-sm"
                    />
                    {errors.destinationAddress && (
                      <p className="mt-1 text-xs text-red-700 font-medium">{errors.destinationAddress}</p>
                    )}
                  </div>
                </div>
              )}

              {airportMismatch && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg bg-[#F5F5F3] border border-[#111111]/15 px-4 py-3 text-xs text-[#111111]">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#111111]" />
                    <span>
                      <strong>Hourly Private Chauffeur</strong> (2-hr minimum) is selected for{' '}
                      <strong>{airportMismatch.label}</strong>. Switch for one-way airport transfer pricing?
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleServiceChange(airportMismatch.serviceId)}
                    className="px-3.5 py-1.5 rounded-full bg-[#111111] text-white text-xs font-medium hover:bg-[#2A2A27] transition-colors whitespace-nowrap shrink-0 cursor-pointer w-fit"
                  >
                    Switch to {airportMismatch.serviceId.replace('airport_', '').toUpperCase()} Transfer
                  </button>
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="col-span-2 sm:col-span-1">
                  <label htmlFor="pickupDate" className="block text-sm font-medium mb-1.5">
                    Pickup date
                  </label>
                  <input
                    id="pickupDate"
                    type="date"
                    value={pickupDate}
                    min={new Date().toISOString().slice(0, 10)}
                    onChange={(e) => setPickupDate(e.target.value)}
                    className="w-full min-h-[46px] px-3 py-2.5 rounded-lg border border-[#111111]/15 bg-[#F9F9F8] text-sm tabular-nums focus:border-[#111111] focus:outline-none"
                  />
                </div>

                <div className="col-span-2 sm:col-span-1">
                  <label htmlFor="pickupTime" className="block text-sm font-medium mb-1.5">
                    Pickup time
                  </label>
                  <input
                    id="pickupTime"
                    type="time"
                    value={pickupTime}
                    onChange={(e) => setPickupTime(e.target.value)}
                    className="w-full min-h-[46px] px-3 py-2.5 rounded-lg border border-[#111111]/15 bg-[#F9F9F8] text-sm tabular-nums focus:border-[#111111] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="passengers" className="block text-sm font-medium mb-1.5">
                    Passengers
                  </label>
                  <select
                    id="passengers"
                    value={passengers}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setPassengers(val);
                      if (val > 3) setVehicleClass('luxury_suv');
                    }}
                    className="w-full min-h-[46px] px-3 py-2.5 rounded-lg border border-[#111111]/15 bg-[#F9F9F8] text-sm tabular-nums focus:border-[#111111] focus:outline-none"
                  >
                    {[1, 2, 3, 4, 5, 6].map((n) => (
                      <option key={n} value={n}>
                        {n} {n === 1 ? 'guest' : 'guests'}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="luggageCount" className="block text-sm font-medium mb-1.5">
                    Suitcases
                  </label>
                  <select
                    id="luggageCount"
                    value={luggageCount}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setLuggageCount(val);
                      if (val > 4) setVehicleClass('luxury_suv');
                    }}
                    className="w-full min-h-[46px] px-3 py-2.5 rounded-lg border border-[#111111]/15 bg-[#F9F9F8] text-sm tabular-nums focus:border-[#111111] focus:outline-none"
                  >
                    {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                      <option key={n} value={n}>
                        {n} {n === 1 ? 'bag' : 'bags'}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {(isDateBlocked || errors.pickupDate || errors.pickupTime) && (
                <div className="flex items-start gap-2 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
                  <Calendar className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    {errors.pickupDate ||
                      errors.pickupTime ||
                      'Selected date is currently marked unavailable. Please select another date or call us.'}
                  </span>
                </div>
              )}

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="waitMinutes" className="block text-sm font-medium mb-1.5">
                    Planned waiting / stop time
                  </label>
                  <select
                    id="waitMinutes"
                    value={waitMinutes}
                    onChange={(e) => setWaitMinutes(Number(e.target.value))}
                    className="w-full min-h-[46px] px-3.5 py-2.5 rounded-lg border border-[#111111]/15 bg-[#F9F9F8] text-sm focus:border-[#111111] focus:outline-none"
                  >
                    <option value={0}>Direct transfer (no extra wait)</option>
                    <option value={30}>30 minutes</option>
                    <option value={60}>1 hour</option>
                    <option value={120}>2 hours</option>
                    <option value={180}>3 hours</option>
                  </select>
                </div>

                {isAirportService ? (
                  <div>
                    <label htmlFor="flightNumber" className="block text-sm font-medium mb-1.5">
                      Airline &amp; flight number (optional)
                    </label>
                    <input
                      id="flightNumber"
                      type="text"
                      value={flightNumber}
                      onChange={(e) => setFlightNumber(e.target.value)}
                      maxLength={32}
                      placeholder="e.g. DL 1422"
                      className="w-full min-h-[46px] px-3.5 py-2.5 rounded-lg border border-[#111111]/15 bg-[#F9F9F8] text-sm focus:border-[#111111] focus:outline-none"
                    />
                  </div>
                ) : (
                  <div>
                    <label htmlFor="notes" className="block text-sm font-medium mb-1.5">
                      Trip details or requests (optional)
                    </label>
                    <input
                      id="notes"
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      maxLength={1000}
                      placeholder="Child seat, extra stop, dress attire"
                      className="w-full min-h-[46px] px-3.5 py-2.5 rounded-lg border border-[#111111]/15 bg-[#F9F9F8] text-sm focus:border-[#111111] focus:outline-none"
                    />
                  </div>
                )}
              </div>

              <div className="pt-5 mt-2 border-t border-[#111111]/8 grid sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label htmlFor="customerName" className="block text-sm font-medium mb-1.5">
                    Full name <span className="text-red-600" aria-hidden="true">*</span>
                  </label>
                  <input
                    id="customerName"
                    type="text"
                    required
                    autoComplete="name"
                    value={customerName}
                    onChange={(e) => {
                      setCustomerName(e.target.value);
                      if (errors.customerName) setErrors((prev) => ({ ...prev, customerName: '' }));
                    }}
                    maxLength={120}
                    placeholder="Your full name"
                    className="w-full min-h-[46px] px-3.5 py-2.5 rounded-lg border border-[#111111]/15 bg-[#F9F9F8] text-sm focus:border-[#111111] focus:outline-none"
                  />
                  {errors.customerName && (
                    <p className="mt-1 text-xs text-red-700 font-medium">{errors.customerName}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="customerEmail" className="block text-sm font-medium mb-1.5">
                    Email address <span className="text-red-600" aria-hidden="true">*</span>
                  </label>
                  <input
                    id="customerEmail"
                    type="email"
                    required
                    autoComplete="email"
                    value={customerEmail}
                    onChange={(e) => {
                      setCustomerEmail(e.target.value);
                      if (errors.customerEmail) setErrors((prev) => ({ ...prev, customerEmail: '' }));
                    }}
                    maxLength={160}
                    placeholder="you@example.com"
                    className="w-full min-h-[46px] px-3.5 py-2.5 rounded-lg border border-[#111111]/15 bg-[#F9F9F8] text-sm focus:border-[#111111] focus:outline-none"
                  />
                  {errors.customerEmail && (
                    <p className="mt-1 text-xs text-red-700 font-medium">{errors.customerEmail}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="customerPhone" className="block text-sm font-medium mb-1.5">
                    Phone number <span className="text-red-600" aria-hidden="true">*</span>
                  </label>
                  <input
                    id="customerPhone"
                    type="tel"
                    required
                    autoComplete="tel"
                    value={customerPhone}
                    onChange={(e) => {
                      setCustomerPhone(e.target.value);
                      if (errors.customerPhone) setErrors((prev) => ({ ...prev, customerPhone: '' }));
                    }}
                    maxLength={30}
                    placeholder="(310) 555-0199"
                    className="w-full min-h-[46px] px-3.5 py-2.5 rounded-lg border border-[#111111]/15 bg-[#F9F9F8] text-sm tabular-nums focus:border-[#111111] focus:outline-none"
                  />
                  {errors.customerPhone && (
                    <p className="mt-1 text-xs text-red-700 font-medium">{errors.customerPhone}</p>
                  )}
                </div>

                {isAirportService && (
                  <div className="sm:col-span-2">
                    <label htmlFor="airportNotes" className="block text-sm font-medium mb-1.5">
                      Additional notes (optional)
                    </label>
                    <textarea
                      id="airportNotes"
                      rows={2}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      maxLength={1000}
                      placeholder="Meet-and-greet request, extra luggage, golf bags, or child seat"
                      className="w-full px-3.5 py-2.5 rounded-lg border border-[#111111]/15 bg-[#F9F9F8] text-sm focus:border-[#111111] focus:outline-none resize-none"
                    />
                  </div>
                )}
              </div>

              {submitError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg px-4 py-3"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{submitError}</span>
                </div>
              )}

              {missingContactFields.length > 0 && (
                <p className="text-xs text-[#7C7C78]">
                  Required to submit: <span className="font-medium text-[#111111]">{missingContactFields.join(', ')}</span>.
                </p>
              )}

              <div className="pt-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <button
                  type="submit"
                  disabled={isSubmitting || isDateBlocked}
                  className="inline-flex items-center justify-center gap-3 pl-6 pr-1.5 py-1.5 rounded-full bg-[#111111] text-white text-sm font-medium hover:bg-[#2A2A27] transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  <span>{isSubmitting ? 'Submitting...' : 'Submit Request'}</span>
                  <span className="w-8 h-8 rounded-full bg-white text-[#111111] inline-flex items-center justify-center">
                    {isSubmitting ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <ArrowUpRight className="w-4 h-4" />
                    )}
                  </span>
                </button>

                <a
                  href={BUSINESS_INFO.phoneHref}
                  className="text-sm text-[#7C7C78] hover:text-[#111111] transition-colors whitespace-nowrap"
                >
                  Urgent? Call{' '}
                  <span className="font-semibold text-[#111111] tabular-nums">
                    {BUSINESS_INFO.phoneDisplay}
                  </span>
                </a>
              </div>
            </div>
          </form>

          <div className="lg:col-span-5 space-y-6 lg:sticky lg:top-24">
            <RouteBookingMap
              hasMapsKey={hasMapsKey}
              origin={routeOrigin}
              destination={routeDestination}
              originLabel={pickupAddress}
              destinationLabel={destinationAddress}
              originCoords={pickupCoords}
              destinationCoords={destinationCoords}
              fallbackDistanceMiles={fallbackDistanceMiles}
              metrics={routeMetrics}
              onMetrics={setRouteMetrics}
            />

            <div className="bg-[#E8E8E5] rounded-2xl p-6 text-[#111111]">
              <p className="text-xs font-medium text-[#5A5A56] mb-1">Indicative estimate</p>
              <div className="font-display text-4xl font-medium tabular-nums tracking-[-0.03em]">
                {formatPriceRange(estimate.minPrice, estimate.maxPrice)}
              </div>
              <p className="text-xs text-[#5A5A56] mt-1.5">{estimate.basisLabel}</p>

              <div className="mt-5 pt-4 border-t border-[#111111]/10 space-y-2 text-xs text-[#5A5A56]">
                <div className="flex items-center justify-between gap-4">
                  <span>Selected vehicle</span>
                  <span className="font-medium text-[#111111]">
                    {FLEET.find((v) => v.id === vehicleClass)?.name}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-4 tabular-nums">
                  <span>Party &amp; luggage</span>
                  <span className="font-medium text-[#111111]">
                    {passengers} {passengers === 1 ? 'guest' : 'guests'} · {luggageCount}{' '}
                    {luggageCount === 1 ? 'bag' : 'bags'}
                  </span>
                </div>
                {waitMinutes > 0 && (
                  <div className="flex items-center justify-between gap-4 tabular-nums">
                    <span>Extra wait time</span>
                    <span className="font-medium text-[#111111]">{waitMinutes} min included</span>
                  </div>
                )}
              </div>

              <p className="mt-4 pt-4 border-t border-[#111111]/10 text-xs text-[#5A5A56] leading-relaxed">
                {pricing.pricingDisclaimer}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
