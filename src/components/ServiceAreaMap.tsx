import { useEffect, useState } from 'react';
import {
  Map as GoogleMap,
  AdvancedMarker,
  InfoWindow,
  useAdvancedMarkerRef,
  useMap,
} from '@vis.gl/react-google-maps';
import { ArrowUpRight, MapPin } from 'lucide-react';
import { SERVICE_AREAS, ServiceAreaPoint } from '../lib/constants';

interface ServiceAreaMarkerProps {
  area: ServiceAreaPoint;
  isSelected: boolean;
  onSelect: (area: ServiceAreaPoint) => void;
  onCloseInfo: () => void;
  onQuoteFromArea: (area: ServiceAreaPoint) => void;
}

function ServiceAreaMarker({
  area,
  isSelected,
  onSelect,
  onCloseInfo,
  onQuoteFromArea,
}: ServiceAreaMarkerProps) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const isAirport = area.category === 'Airport';

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={area.coordinates}
        title={area.name}
        onClick={() => onSelect(area)}
        zIndex={isSelected ? 50 : isAirport ? 20 : 10}
      >
        <div
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium shadow-sm border transition-transform cursor-pointer whitespace-nowrap ${
            isSelected
              ? 'bg-[#111111] text-white border-[#111111] scale-105'
              : isAirport
              ? 'bg-[#E8E8E5] text-[#111111] border-[#111111]/30'
              : 'bg-white text-[#111111] border-[#111111]/15'
          }`}
        >
          <span>{isAirport ? area.id.toUpperCase() : area.name}</span>
        </div>
      </AdvancedMarker>

      {isSelected && marker && (
        <InfoWindow anchor={marker} onCloseClick={onCloseInfo} maxWidth={260}>
          <div className="text-[#111111]">
            <p className="text-xs font-medium text-[#7C7C78] mb-0.5">{area.category}</p>
            <h4 className="font-display text-base font-semibold leading-tight mb-1">{area.name}</h4>
            <p className="text-xs text-[#5A5A56] leading-relaxed mb-3">{area.description}</p>
            <button
              type="button"
              onClick={() => onQuoteFromArea(area)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#111111] underline underline-offset-4 hover:opacity-70"
            >
              <span>{isAirport ? 'Quote airport transfer' : 'Quote from this area'}</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function MapPanController({ selected }: { selected: ServiceAreaPoint | null }) {
  const map = useMap();

  useEffect(() => {
    if (!map || !selected) return;
    map.panTo(selected.coordinates);
    map.setZoom(selected.category === 'Airport' ? 11 : 12);
  }, [map, selected]);

  return null;
}

interface ServiceAreaMapProps {
  hasMapsKey: boolean;
  onQuoteFromArea: (area: ServiceAreaPoint) => void;
}

export function ServiceAreaMap({ hasMapsKey, onQuoteFromArea }: ServiceAreaMapProps) {
  const [selectedId, setSelectedId] = useState<string>('rpv');
  const [activeFilter, setActiveFilter] = useState<'All' | 'Core Peninsula' | 'South Bay' | 'Airport'>('All');

  const visibleAreas =
    activeFilter === 'All'
      ? SERVICE_AREAS
      : SERVICE_AREAS.filter((a) => a.category === activeFilter);

  const selectedArea =
    selectedId ? SERVICE_AREAS.find((a) => a.id === selectedId) ?? null : null;
  const displayArea = selectedArea ?? SERVICE_AREAS[0];

  const categories: Array<'All' | 'Core Peninsula' | 'South Bay' | 'Airport'> = [
    'All',
    'Core Peninsula',
    'South Bay',
    'Airport',
  ];

  return (
    <div className="grid lg:grid-cols-12 gap-8 items-stretch">
      <div className="lg:col-span-5 flex flex-col justify-between bg-white border border-[#111111]/8 rounded-xl p-6">
        <div>
          <div className="flex flex-wrap gap-1.5 mb-5" role="tablist" aria-label="Filter service areas">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={activeFilter === cat}
                onClick={() => setActiveFilter(cat)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeFilter === cat
                    ? 'bg-[#111111] text-white'
                    : 'bg-[#F0F0ED] text-[#5E5E5A] hover:text-[#111111]'
                }`}
              >
                {cat === 'Airport' ? 'Airports' : cat}
              </button>
            ))}
          </div>

          <div className="divide-y divide-[#111111]/8 border-y border-[#111111]/8">
            {visibleAreas.map((area) => {
              const active = area.id === selectedId;
              return (
                <button
                  key={area.id}
                  type="button"
                  onClick={() => setSelectedId(area.id)}
                  className={`w-full text-left py-3 px-2.5 transition-colors flex items-center justify-between gap-4 cursor-pointer rounded-md ${
                    active ? 'bg-[#F5F5F3]' : 'hover:bg-[#F5F5F3]/60'
                  }`}
                >
                  <div>
                    <span
                      className={`text-sm ${
                        active ? 'font-semibold text-[#111111]' : 'font-medium text-[#3A3A37]'
                      }`}
                    >
                      {area.name}
                    </span>
                    <p className="text-xs text-[#7C7C78] mt-0.5">{area.category}</p>
                  </div>
                  <MapPin
                    className={`w-4 h-4 shrink-0 ${
                      active ? 'text-[#111111]' : 'text-[#A0A09B]'
                    }`}
                  />
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-6 pt-5 border-t border-[#111111]/8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="max-w-xs">
            <p className="text-sm font-semibold text-[#111111]">{displayArea.name}</p>
            <p className="text-xs text-[#7C7C78] leading-relaxed mt-1">
              {displayArea.description}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onQuoteFromArea(displayArea)}
            className="inline-flex items-center gap-2 pl-4 pr-1.5 py-1.5 rounded-full bg-[#111111] text-white text-xs font-medium hover:bg-[#2A2A27] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Quote Route</span>
            <span className="w-6 h-6 rounded-full bg-white text-[#111111] inline-flex items-center justify-center">
              <ArrowUpRight className="w-3.5 h-3.5" />
            </span>
          </button>
        </div>
      </div>

      <div className="lg:col-span-7 h-[420px] lg:h-[520px] rounded-xl overflow-hidden border border-[#111111]/10 bg-[#E8E8E5] relative">
        {hasMapsKey ? (
          <GoogleMap
            mapId="DEMO_MAP_ID"
            defaultCenter={{ lat: 33.79, lng: -118.27 }}
            defaultZoom={10}
            gestureHandling="cooperative"
            disableDefaultUI={false}
            streetViewControl={false}
            mapTypeControl={false}
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            style={{ width: '100%', height: '100%' }}
            className="w-full h-full"
          >
            <MapPanController selected={selectedArea} />
            {visibleAreas.map((area) => (
              <ServiceAreaMarker
                key={area.id}
                area={area}
                isSelected={area.id === selectedId}
                onSelect={(a) => setSelectedId(a.id)}
                onCloseInfo={() => setSelectedId('')}
                onQuoteFromArea={onQuoteFromArea}
              />
            ))}
          </GoogleMap>
        ) : (
          <div className="w-full h-full min-h-[420px] flex flex-col items-center justify-center p-8 text-center">
            <MapPin className="w-8 h-8 text-[#111111] mb-3" />
            <p className="font-display text-2xl font-medium text-[#111111] mb-2">Interactive Coverage Map</p>
            <p className="text-sm text-[#7C7C78] max-w-md">
              Serving Rancho Palos Verdes, Palos Verdes Estates, Rolling Hills Estates, San Pedro, Torrance, Redondo Beach, LAX, LGB, and SNA.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
