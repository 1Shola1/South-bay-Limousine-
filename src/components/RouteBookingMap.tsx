import { useEffect, useRef, useState } from 'react';
import {
  Map as GoogleMap,
  AdvancedMarker,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { Navigation, Clock, Route, RefreshCw, MapPin } from 'lucide-react';

export interface RouteMetrics {
  distanceMiles: number;
  durationMinutes: number;
}

interface RouteOverlayProps {
  origin: string | google.maps.LatLngLiteral | null;
  destination: string | google.maps.LatLngLiteral | null;
  originCoords: { lat: number; lng: number } | null;
  destinationCoords: { lat: number; lng: number } | null;
  retryNonce: number;
  onMetrics: (metrics: RouteMetrics | null) => void;
  onError: (err: string | null) => void;
}

function serializeEndpoint(ep: string | google.maps.LatLngLiteral | null): string {
  if (!ep) return '';
  if (typeof ep === 'string') return ep.trim();
  return `${ep.lat.toFixed(5)},${ep.lng.toFixed(5)}`;
}

// Session-level metrics cache so revisiting routes responds instantly without extra API quota spend
const routeMetricsCache: Record<string, RouteMetrics> = {};

type ComputeRoutesPromise = ReturnType<typeof google.maps.routes.Route.computeRoutes>;

function RouteOverlay({
  origin,
  destination,
  originCoords,
  destinationCoords,
  retryNonce,
  onMetrics,
  onError,
}: RouteOverlayProps) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const coreLib = useMapsLibrary('core');

  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{ key: string; promise: ComputeRoutesPromise } | null>(null);
  const originRef = useRef(origin);
  const destinationRef = useRef(destination);
  const onMetricsRef = useRef(onMetrics);
  const onErrorRef = useRef(onError);

  useEffect(() => {
    originRef.current = origin;
    destinationRef.current = destination;
    onMetricsRef.current = onMetrics;
    onErrorRef.current = onError;
  });

  const originKey = serializeEndpoint(origin);
  const destKey = serializeEndpoint(destination);
  const isTextInput = typeof origin === 'string' || typeof destination === 'string';

  const oLat = originCoords?.lat ?? null;
  const oLng = originCoords?.lng ?? null;
  const dLat = destinationCoords?.lat ?? null;
  const dLng = destinationCoords?.lng ?? null;

  // Immediately keep map camera framed on selected pickup & destination pins
  useEffect(() => {
    if (!map || !coreLib) return;
    if (oLat !== null && oLng !== null && dLat !== null && dLng !== null) {
      const bounds = new coreLib.LatLngBounds();
      bounds.extend({ lat: oLat, lng: oLng });
      bounds.extend({ lat: dLat, lng: dLng });
      map.fitBounds(bounds, 56);
    } else if (oLat !== null && oLng !== null) {
      map.panTo({ lat: oLat, lng: oLng });
      map.setZoom(12);
    } else if (dLat !== null && dLng !== null) {
      map.panTo({ lat: dLat, lng: dLng });
      map.setZoom(12);
    }
  }, [map, coreLib, oLat, oLng, dLat, dLng]);

  useEffect(() => {
    if (!originKey || !destKey) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;
      inFlightRef.current = null;
      onMetricsRef.current(null);
      onErrorRef.current(null);
      return;
    }

    if (!routesLib || !map) return;

    const requestKey = `${originKey}->${destKey}#${retryNonce}`;
    const cacheKey = `${originKey}->${destKey}`;

    if (lastFetchedKeyRef.current === requestKey) {
      polylinesRef.current.forEach((p) => {
        if (p.getMap() !== map) p.setMap(map);
      });
      return;
    }

    if (
      retryNonce === 0 &&
      routeMetricsCache[cacheKey] &&
      polylinesRef.current.length > 0 &&
      lastFetchedKeyRef.current?.startsWith(cacheKey)
    ) {
      onMetricsRef.current(routeMetricsCache[cacheKey]);
      return;
    }

    let cancelled = false;

    const executeFetch = () => {
      if (cancelled) return;

      const reuse = inFlightRef.current?.key === requestKey;
      let promise: ComputeRoutesPromise;

      if (reuse && inFlightRef.current) {
        promise = inFlightRef.current.promise;
      } else {
        polylinesRef.current.forEach((p) => p.setMap(null));
        polylinesRef.current = [];
        lastFetchedKeyRef.current = null;

        const request: google.maps.routes.ComputeRoutesRequest = {
          origin: originRef.current!,
          destination: destinationRef.current!,
          travelMode: 'DRIVING',
          fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
        };

        promise = routesLib.Route.computeRoutes(request);
        inFlightRef.current = { key: requestKey, promise };
      }

      onErrorRef.current(null);

      promise
        .then(({ routes }) => {
          if (cancelled) return;
          if (inFlightRef.current?.key === requestKey) {
            inFlightRef.current = null;
          }
          lastFetchedKeyRef.current = requestKey;

          if (!routes || routes.length === 0) {
            onMetricsRef.current(null);
            onErrorRef.current('Could not calculate a driving route between those points.');
            return;
          }

          const primary = routes[0];
          const newPolylines = primary.createPolylines ? primary.createPolylines() : [];
          newPolylines.forEach((poly: google.maps.Polyline) => {
            poly.setOptions({
              strokeColor: '#111111',
              strokeWeight: 4,
              strokeOpacity: 0.9,
            });
            poly.setMap(map);
          });
          polylinesRef.current = newPolylines;

          if (primary.viewport) {
            map.fitBounds(primary.viewport, 48);
          }

          const distanceMiles = (primary.distanceMeters ?? 0) / 1609.344;
          const durationMinutes = Math.max(1, Math.round((primary.durationMillis ?? 0) / 60000));
          const metrics: RouteMetrics = { distanceMiles, durationMinutes };
          routeMetricsCache[cacheKey] = metrics;
          onMetricsRef.current(metrics);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          if (inFlightRef.current?.key === requestKey) {
            inFlightRef.current = null;
          }
          lastFetchedKeyRef.current = requestKey;
          const msg = err instanceof Error ? err.message : String(err);
          if (
            msg.includes('RESOURCE_EXHAUSTED') ||
            msg.includes('OVER_QUERY_LIMIT') ||
            msg.includes('429')
          ) {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          }
          onMetricsRef.current(null);
          onErrorRef.current('Live map route unavailable. Showing estimated route distance below.');
        });
    };

    const delayMs = isTextInput && retryNonce === 0 ? 650 : 0;
    const timerId = window.setTimeout(executeFetch, delayMs);

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
    };
  }, [routesLib, map, originKey, destKey, isTextInput, retryNonce]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
}

interface RouteBookingMapProps {
  hasMapsKey: boolean;
  origin: string | google.maps.LatLngLiteral | null;
  destination: string | google.maps.LatLngLiteral | null;
  originLabel: string;
  destinationLabel: string;
  originCoords: { lat: number; lng: number } | null;
  destinationCoords: { lat: number; lng: number } | null;
  fallbackDistanceMiles: number | null;
  metrics: RouteMetrics | null;
  onMetrics: (metrics: RouteMetrics | null) => void;
}

export function RouteBookingMap({
  hasMapsKey,
  origin,
  destination,
  originLabel,
  destinationLabel,
  originCoords,
  destinationCoords,
  fallbackDistanceMiles,
  metrics,
  onMetrics,
}: RouteBookingMapProps) {
  const [routeError, setRouteError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  const hasPickupText = originLabel.trim().length > 0;
  const hasDestText = destinationLabel.trim().length > 0;
  const hasBothEndpoints = hasPickupText && hasDestText;

  // Instant estimated metrics whenever live Google Routes metrics aren't settled yet
  const estimatedMetrics: RouteMetrics | null =
    metrics ??
    (fallbackDistanceMiles !== null
      ? {
          distanceMiles: fallbackDistanceMiles,
          durationMinutes: Math.max(8, Math.round((fallbackDistanceMiles / 26) * 60)),
        }
      : null);

  return (
    <div className="flex flex-col h-full">
      <div className="relative h-[290px] sm:h-[330px] lg:h-[360px] w-full rounded-xl overflow-hidden border border-[#111111]/10 bg-[#E8E8E5]">
        {hasMapsKey ? (
          <GoogleMap
            mapId="DEMO_MAP_ID"
            defaultCenter={{ lat: 33.79, lng: -118.33 }}
            defaultZoom={11}
            gestureHandling="cooperative"
            streetViewControl={false}
            mapTypeControl={false}
            fullscreenControl={false}
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            style={{ width: '100%', height: '100%' }}
            className="w-full h-full"
          >
            <RouteOverlay
              origin={origin}
              destination={destination}
              originCoords={originCoords}
              destinationCoords={destinationCoords}
              retryNonce={retryNonce}
              onMetrics={onMetrics}
              onError={setRouteError}
            />
            {originCoords && (
              <AdvancedMarker position={originCoords} title="Pickup location">
                <Pin background="#111111" borderColor="#FFFFFF" glyphColor="#FFFFFF" />
              </AdvancedMarker>
            )}
            {destinationCoords && (
              <AdvancedMarker position={destinationCoords} title="Destination">
                <Pin background="#FFFFFF" borderColor="#111111" glyphColor="#111111" />
              </AdvancedMarker>
            )}
          </GoogleMap>
        ) : hasPickupText || hasDestText ? (
          <div className="w-full h-full flex flex-col justify-between p-6 bg-gradient-to-br from-[#F2F2EF] via-[#ECECE9] to-[#E2E2DE] text-[#111111]">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 text-xs font-medium text-[#5A5A56]">
                <Navigation className="w-3.5 h-3.5 text-[#111111]" />
                <span>Route summary preview</span>
              </div>
              {estimatedMetrics && (
                <span className="px-2.5 py-1 rounded-full bg-white border border-[#111111]/10 text-[11.5px] font-semibold tabular-nums text-[#111111]">
                  ~{estimatedMetrics.distanceMiles.toFixed(1)} mi
                </span>
              )}
            </div>

            {/* Live bound pickup -> destination route schematic */}
            <div className="my-auto py-4">
              <div className="flex items-stretch gap-3.5">
                <div className="flex flex-col items-center pt-1.5 pb-1.5 shrink-0" aria-hidden="true">
                  <span className="w-3 h-3 rounded-full bg-[#111111] ring-4 ring-white" />
                  <span className="flex-1 w-px border-l-2 border-dashed border-[#111111]/35 my-1.5 min-h-[44px]" />
                  <span className="w-3 h-3 rounded-full bg-white border-2 border-[#111111] ring-4 ring-[#111111]/5" />
                </div>
                <div className="flex-1 flex flex-col justify-between space-y-5 min-w-0">
                  <div className="bg-white/90 border border-[#111111]/8 rounded-lg px-3.5 py-2.5">
                    <p className="text-[11px] font-medium text-[#7C7C78]">Pickup</p>
                    <p className="text-sm font-medium text-[#111111] truncate mt-0.5">
                      {hasPickupText ? originLabel : 'Add pickup location'}
                    </p>
                  </div>
                  <div className="bg-white/90 border border-[#111111]/8 rounded-lg px-3.5 py-2.5">
                    <p className="text-[11px] font-medium text-[#7C7C78]">Destination</p>
                    <p className="text-sm font-medium text-[#111111] truncate mt-0.5">
                      {hasDestText ? destinationLabel : 'Add destination address'}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 text-xs text-[#5A5A56] pt-3 border-t border-[#111111]/8">
              <MapPin className="w-3.5 h-3.5 shrink-0" />
              <span>
                {hasBothEndpoints
                  ? estimatedMetrics
                    ? 'Route distance updates immediately from selected locations.'
                    : 'Exact mileage confirmed by owner upon route review.'
                  : 'Enter the remaining address to calculate route distance.'}
              </span>
            </div>
          </div>
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center text-[#111111]">
            <Navigation className="w-6 h-6 text-[#111111] mb-2" />
            <p className="text-sm font-medium">Route preview ready</p>
            <p className="text-xs text-[#7C7C78] mt-1">
              Enter pickup and destination addresses to estimate your journey.
            </p>
          </div>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-b border-[#111111]/10 pb-4 text-sm">
        {estimatedMetrics ? (
          <>
            <div className="flex items-center gap-2 text-[#111111] tabular-nums">
              <Route className="w-4 h-4 text-[#7C7C78]" />
              <span className="font-medium">
                {metrics ? '' : '~'}
                {estimatedMetrics.distanceMiles.toFixed(1)} miles
                {metrics ? '' : ' (est.)'}
              </span>
            </div>
            <div className="flex items-center gap-2 text-[#111111] tabular-nums">
              <Clock className="w-4 h-4 text-[#7C7C78]" />
              <span className="font-medium">
                Est. {estimatedMetrics.durationMinutes} min drive
              </span>
            </div>
            {routeError && hasMapsKey && (
              <div className="flex items-center justify-between gap-3 w-full text-xs text-[#7C7C78]">
                <span>{routeError}</span>
                <button
                  type="button"
                  onClick={() => setRetryNonce((n) => n + 1)}
                  className="inline-flex items-center gap-1 font-medium text-[#111111] underline underline-offset-4 hover:opacity-70 shrink-0 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Retry</span>
                </button>
              </div>
            )}
          </>
        ) : (
          <div className="flex items-center justify-between gap-3 w-full">
            <p className="text-xs text-[#7C7C78]">
              {routeError ||
                (hasBothEndpoints
                  ? 'Route preview captured. Distance confirmed directly upon booking review.'
                  : 'Enter pickup and destination addresses to calculate route distance and travel time.')}
            </p>
            {routeError && hasMapsKey && (
              <button
                type="button"
                onClick={() => setRetryNonce((n) => n + 1)}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#111111] underline underline-offset-4 hover:opacity-70 shrink-0 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Retry</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
