import { useEffect, useRef, useState } from 'react';
import {
  Map as GoogleMap,
  AdvancedMarker,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { Navigation, Clock, Route } from 'lucide-react';

export interface RouteMetrics {
  distanceMiles: number;
  durationMinutes: number;
}

interface RouteOverlayProps {
  origin: string | google.maps.LatLngLiteral | null;
  destination: string | google.maps.LatLngLiteral | null;
  onMetrics: (metrics: RouteMetrics | null) => void;
  onError: (err: string | null) => void;
}

function serializeEndpoint(ep: string | google.maps.LatLngLiteral | null): string {
  if (!ep) return '';
  if (typeof ep === 'string') return ep.trim();
  return `${ep.lat.toFixed(5)},${ep.lng.toFixed(5)}`;
}

type ComputeRoutesPromise = ReturnType<typeof google.maps.routes.Route.computeRoutes>;

function RouteOverlay({ origin, destination, onMetrics, onError }: RouteOverlayProps) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');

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

    const requestKey = `${originKey}->${destKey}`;
    if (lastFetchedKeyRef.current === requestKey) {
      polylinesRef.current.forEach((p) => {
        if (p.getMap() !== map) p.setMap(map);
      });
      return;
    }

    let cancelled = false;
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
        const newPolylines = primary.createPolylines();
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
        onMetricsRef.current({ distanceMiles, durationMinutes });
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
        onErrorRef.current('Route preview unavailable. Indicative pricing guidance is still active.');
      });

    return () => {
      cancelled = true;
    };
  }, [routesLib, map, originKey, destKey]);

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
  originCoords: { lat: number; lng: number } | null;
  destinationCoords: { lat: number; lng: number } | null;
  metrics: RouteMetrics | null;
  onMetrics: (metrics: RouteMetrics | null) => void;
}

export function RouteBookingMap({
  hasMapsKey,
  origin,
  destination,
  originCoords,
  destinationCoords,
  metrics,
  onMetrics,
}: RouteBookingMapProps) {
  const [routeError, setRouteError] = useState<string | null>(null);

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
            className="w-full h-full"
          >
            <RouteOverlay
              origin={origin}
              destination={destination}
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
        {metrics ? (
          <>
            <div className="flex items-center gap-2 text-[#111111] tabular-nums">
              <Route className="w-4 h-4 text-[#7C7C78]" />
              <span className="font-medium">{metrics.distanceMiles.toFixed(1)} miles</span>
            </div>
            <div className="flex items-center gap-2 text-[#111111] tabular-nums">
              <Clock className="w-4 h-4 text-[#7C7C78]" />
              <span className="font-medium">Est. {metrics.durationMinutes} min drive</span>
            </div>
          </>
        ) : (
          <p className="text-xs text-[#7C7C78]">
            {routeError || 'Select pickup and drop-off locations to calculate route distance and travel time.'}
          </p>
        )}
      </div>
    </div>
  );
}
