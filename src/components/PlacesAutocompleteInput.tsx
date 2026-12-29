import { useCallback, useEffect, useRef, useState } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import { MapPin, Loader2 } from 'lucide-react';

export interface SelectedPlaceValue {
  address: string;
  location: { lat: number; lng: number } | null;
}

interface PlacesAutocompleteInputProps {
  id: string;
  label: string;
  value: string;
  placeholder: string;
  error?: string;
  onChangeText: (text: string) => void;
  onSelectPlace: (place: SelectedPlaceValue) => void;
  rightAction?: React.ReactNode;
  theme?: 'light' | 'dark';
}

function isQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('429') ||
    msg.includes('Quota')
  );
}

export function PlacesAutocompleteInput({
  id,
  label,
  value,
  placeholder,
  error,
  onChangeText,
  onSelectPlace,
  rightAction,
  theme = 'light',
}: PlacesAutocompleteInputProps) {
  const placesLib = useMapsLibrary('places');
  const [suggestions, setSuggestions] = useState<google.maps.places.AutocompleteSuggestion[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [isFocused, setIsFocused] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const skipNextFetchRef = useRef(false);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const trimmed = value.trim();

  useEffect(() => {
    if (!placesLib || !isFocused) return;

    if (skipNextFetchRef.current) {
      skipNextFetchRef.current = false;
      return;
    }

    if (trimmed.length < 3) {
      lastFetchedKeyRef.current = null;
      setSuggestions([]);
      setApiError(null);
      setIsLoading(false);
      return;
    }

    const requestKey = `${trimmed}::${retryCount}`;
    if (lastFetchedKeyRef.current === requestKey) return;

    let cancelled = false;
    let completed = false;

    const timerId = window.setTimeout(() => {
      if (cancelled) return;
      lastFetchedKeyRef.current = requestKey;

      const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib;
      if (!sessionTokenRef.current) {
        sessionTokenRef.current = new AutocompleteSessionToken();
      }

      setIsLoading(true);
      setApiError(null);

      AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: trimmed,
        sessionToken: sessionTokenRef.current,
        region: 'us',
        includedRegionCodes: ['us'],
        locationBias: {
          center: { lat: 33.78, lng: -118.35 },
          radius: 50000,
        },
      })
        .then((res) => {
          if (cancelled) return;
          completed = true;
          setSuggestions(res.suggestions ?? []);
          setIsOpen(true);
          setIsLoading(false);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          completed = true;
          setSuggestions([]);
          setIsLoading(false);
          if (isQuotaError(err)) {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          }
          setApiError('Address suggestions unavailable. You can still type the full address.');
        });
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
      if (!completed && lastFetchedKeyRef.current === requestKey) {
        lastFetchedKeyRef.current = null;
        setIsLoading(false);
      }
    };
  }, [placesLib, trimmed, isFocused, retryCount]);

  const handleSelectSuggestion = useCallback(
    async (suggestion: google.maps.places.AutocompleteSuggestion) => {
      const pred = suggestion.placePrediction;
      if (!pred) return;

      const displayText = pred.text.text;
      skipNextFetchRef.current = true;
      setIsOpen(false);
      setSuggestions([]);
      onChangeText(displayText);

      try {
        const place = pred.toPlace();
        await place.fetchFields({
          fields: ['formattedAddress', 'location', 'displayName'],
        });
        const formatted = place.formattedAddress || displayText;
        const loc = place.location
          ? { lat: place.location.lat(), lng: place.location.lng() }
          : null;
        onSelectPlace({ address: formatted, location: loc });
      } catch (err: unknown) {
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        onSelectPlace({ address: displayText, location: null });
      } finally {
        sessionTokenRef.current = null;
        lastFetchedKeyRef.current = null;
      }
    },
    [onChangeText, onSelectPlace]
  );

  const isLight = theme === 'light';
  const inputClasses = isLight
    ? 'bg-[#F9F9F8] border-[#111111]/15 text-[#111111] placeholder:text-[#7C7C78]/70 focus:border-[#111111]'
    : 'bg-[#141417] border-[#F6F2EB]/15 text-[#F6F2EB] placeholder:text-[#A9A39A]/60 focus:border-[#C5A265]';

  return (
    <div ref={wrapperRef} className="relative">
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <label
          htmlFor={id}
          className={`text-sm font-medium ${isLight ? 'text-[#111111]' : 'text-[#F6F2EB]'}`}
        >
          {label}
        </label>
        {rightAction}
      </div>

      <div className="relative">
        <MapPin
          className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none ${
            isLight ? 'text-[#5A5A56]' : 'text-[#C5A265]'
          }`}
        />
        <input
          id={id}
          type="text"
          value={value}
          onFocus={() => {
            setIsFocused(true);
            if (suggestions.length > 0) setIsOpen(true);
          }}
          onChange={(e) => {
            onChangeText(e.target.value);
            setIsFocused(true);
          }}
          placeholder={placeholder}
          autoComplete="off"
          maxLength={300}
          className={`w-full min-h-[46px] pl-10 pr-10 py-2.5 rounded-lg border text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C5A265]/40 ${inputClasses}`}
        />
        {isLoading && (
          <Loader2
            className={`w-4 h-4 absolute right-3.5 top-1/2 -translate-y-1/2 animate-spin ${
              isLight ? 'text-[#856834]' : 'text-[#C5A265]'
            }`}
          />
        )}
      </div>

      {isOpen && suggestions.length > 0 && (
        <ul
          role="listbox"
          className={`absolute z-30 left-0 right-0 mt-1.5 rounded-lg border shadow-xl overflow-hidden max-h-60 overflow-y-auto ${
            isLight
              ? 'bg-white border-[#171614]/15 text-[#171614]'
              : 'bg-[#18181C] border-[#F6F2EB]/15 text-[#F6F2EB]'
          }`}
        >
          {suggestions.map((suggestion, idx) => {
            const pred = suggestion.placePrediction;
            if (!pred) return null;
            return (
              <li key={pred.placeId || idx}>
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    void handleSelectSuggestion(suggestion);
                  }}
                  className={`w-full text-left px-3.5 py-2.5 text-sm flex items-start gap-2.5 transition-colors border-b last:border-b-0 ${
                    isLight
                      ? 'border-[#171614]/8 hover:bg-[#F6F2EB]'
                      : 'border-[#F6F2EB]/8 hover:bg-[#232329]'
                  }`}
                >
                  <MapPin className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${isLight ? 'text-[#856834]' : 'text-[#C5A265]'}`} />
                  <span className="leading-snug">{pred.text.text}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {apiError && (
        <div className="mt-1 flex items-center justify-between gap-2 text-xs text-[#856834]">
          <span>{apiError}</span>
          <button
            type="button"
            onClick={() => {
              lastFetchedKeyRef.current = null;
              setRetryCount((c) => c + 1);
            }}
            className="underline shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {error && <p className="mt-1 text-xs text-red-700 font-medium">{error}</p>}
    </div>
  );
}
