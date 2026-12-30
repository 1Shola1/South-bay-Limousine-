import { FormEvent, lazy, Suspense, useEffect, useRef, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { onAuthStateChanged, User } from 'firebase/auth';
import { collection, doc, getDoc, getDocs, limit, query, where } from 'firebase/firestore';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Clock,
  Equal,
  FileCheck2,
  MapPin,
  Minus,
  Navigation,
  Plus,
  Route,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  BUSINESS_INFO,
  FAQS,
  FLEET,
  GENERATED_IMAGES,
  SERVICES,
  SERVICE_STANDARDS,
  ServiceAreaPoint,
  ServiceTypeId,
  TESTIMONIALS,
  VehicleClassId,
} from './lib/constants';
import {
  DEFAULT_PRICING_CONFIG,
  PricingConfig,
  calculateQuoteEstimate,
  formatPriceRange,
} from './lib/pricing';
import { auth, db, testConnection } from './lib/firebase';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LuxuryImage } from './components/LuxuryImage';
import { ServiceAreaMap } from './components/ServiceAreaMap';
import { QuoteBookingSection, QuotePrefill } from './components/QuoteBookingSection';

const OwnerPortal = lazy(() =>
  import('./components/OwnerPortal').then((m) => ({ default: m.OwnerPortal }))
);
import {
  BrandKnotMark,
  ConciergeLineIllustration,
  FleetLineIllustration,
  RouteLineIllustration,
} from './components/ReferenceGraphics';

type PageId = 'home' | 'services' | 'about' | 'testimonies' | 'quote';

const PAGE_HASH_MAP: Record<PageId, string> = {
  home: '#home',
  services: '#services',
  about: '#about',
  testimonies: '#testimonies',
  quote: '#quote',
};

const HEADER_PAGES: { id: PageId; label: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'services', label: 'Services' },
  { id: 'about', label: 'About Us' },
  { id: 'testimonies', label: 'Testimonies' },
];

function parsePageFromHash(): PageId {
  if (typeof window === 'undefined') return 'home';
  const raw = window.location.hash.replace(/^#/, '').toLowerCase();
  if (raw === 'services' || raw === 'areas' || raw === 'pricing') return 'services';
  if (raw === 'about' || raw === 'about-us' || raw === 'faq') return 'about';
  if (raw === 'testimonies' || raw === 'testimonials') return 'testimonies';
  if (raw === 'quote' || raw === 'book') return 'quote';
  return 'home';
}

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() || '';
const HAS_MAPS_KEY = Boolean(MAPS_API_KEY);

const HOW_IT_WORKS_STEPS = [
  {
    number: '01',
    title: 'Submit a Request',
    description:
      'Enter your pickup, destination, travel date, passenger count, and vehicle preference in under a minute.',
    icon: FileCheck2,
  },
  {
    number: '02',
    title: 'Route Confirmation',
    description:
      'The owner personally reviews availability, flight details, and timing, then sends your confirmed final price.',
    icon: Route,
  },
  {
    number: '03',
    title: 'Monitored Dispatch',
    description:
      'Your chauffeur stages ahead of schedule with active traffic and flight tracking for LAX, LGB, and SNA.',
    icon: Clock,
  },
  {
    number: '04',
    title: 'Effortless Arrival',
    description:
      'Step into a quiet, prepared luxury cabin and arrive calmly at your terminal, hotel, or coastal residence.',
    icon: ShieldCheck,
  },
] as const;

interface ShowcaseCard {
  index: string;
  location: string;
  title: string;
  caption: string;
  image: string;
  alt: string;
  actionType: 'service' | 'fleet';
  serviceId?: ServiceTypeId;
  vehicleClass?: VehicleClassId;
  defaultDestination?: string;
}

const SHOWCASE_SERVICES: ShowcaseCard[] = SERVICES.map((s) => ({
  index: s.index,
  location: s.shortLabel,
  title: s.title,
  caption: s.summary,
  image: s.image,
  alt: s.imageAlt,
  actionType: 'service',
  serviceId: s.id,
  defaultDestination: s.defaultDestination,
}));

const SHOWCASE_FLEET: ShowcaseCard[] = [
  ...FLEET.map((v, i) => ({
    index: `0${i + 1}`,
    location: `${v.passengers} Guests · ${v.luggage} Bags`,
    title: v.name,
    caption: v.description,
    image: v.image,
    alt: v.imageAlt,
    actionType: 'fleet' as const,
    vehicleClass: v.id,
  })),
  {
    index: '03',
    location: 'Cabin Comfort',
    title: 'Private Rear Cabin',
    caption:
      'Hand-finished leather seating, tinted privacy glass, climate control, and chilled bottled water on every trip.',
    image: GENERATED_IMAGES.cabin,
    alt: 'Spacious rear luxury passenger cabin with ivory leather captain chairs overlooking the coast',
    actionType: 'fleet',
    vehicleClass: 'luxury_suv',
  },
];

function ReferenceLuxuryApp() {
  const [activePage, setActivePage] = useState<PageId>(parsePageFromHash);
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [ownerPortalOpen, setOwnerPortalOpen] = useState(false);

  const [activeStepIndex, setActiveStepIndex] = useState(0);
  const [collectionTab, setCollectionTab] = useState<'services' | 'fleet'>('services');
  const [showcaseOffset, setShowcaseOffset] = useState(0);
  const [testimonialOffset, setTestimonialOffset] = useState(0);
  const [openFaqIndex, setOpenFaqIndex] = useState<number>(1);
  const [footerCity, setFooterCity] = useState('');

  const stepsTrackRef = useRef<HTMLDivElement | null>(null);
  const showcaseTrackRef = useRef<HTMLDivElement | null>(null);
  const testimonialsTrackRef = useRef<HTMLDivElement | null>(null);
  const scrollRafRef = useRef<number | null>(null);

  // Quick request banner state on Home (flows directly into Book page)
  const [quickPickup, setQuickPickup] = useState('Rancho Palos Verdes, CA');
  const [quickService, setQuickService] = useState<ServiceTypeId>('airport_lax');

  const [authReady, setAuthReady] = useState(false);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [pricing, setPricing] = useState<PricingConfig>(DEFAULT_PRICING_CONFIG);
  const [blockedDates, setBlockedDates] = useState<Set<string>>(new Set());
  const [prefill, setPrefill] = useState<QuotePrefill | null>(null);

  useEffect(() => {
    void testConnection();
  }, []);

  useEffect(() => {
    const onQuota = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  useEffect(() => {
    const onHashChange = () => {
      const next = parsePageFromHash();
      setActivePage(next);
      window.scrollTo({ top: 0, behavior: 'auto' });
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 80);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  useEffect(() => {
    getDoc(doc(db, 'pricingConfig', 'default'))
      .then((snap) => {
        if (snap.exists()) {
          const d = snap.data();
          setPricing({
            laxMin: Number(d.laxMin ?? DEFAULT_PRICING_CONFIG.laxMin),
            laxMax: Number(d.laxMax ?? DEFAULT_PRICING_CONFIG.laxMax),
            lgbMin: Number(d.lgbMin ?? DEFAULT_PRICING_CONFIG.lgbMin),
            lgbMax: Number(d.lgbMax ?? DEFAULT_PRICING_CONFIG.lgbMax),
            snaMin: Number(d.snaMin ?? DEFAULT_PRICING_CONFIG.snaMin),
            snaMax: Number(d.snaMax ?? DEFAULT_PRICING_CONFIG.snaMax),
            hourlyMin: Number(d.hourlyMin ?? DEFAULT_PRICING_CONFIG.hourlyMin),
            hourlyMax: Number(d.hourlyMax ?? DEFAULT_PRICING_CONFIG.hourlyMax),
            corporateMin: Number(d.corporateMin ?? DEFAULT_PRICING_CONFIG.corporateMin),
            corporateMax: Number(d.corporateMax ?? DEFAULT_PRICING_CONFIG.corporateMax),
            eventMin: Number(d.eventMin ?? DEFAULT_PRICING_CONFIG.eventMin),
            eventMax: Number(d.eventMax ?? DEFAULT_PRICING_CONFIG.eventMax),
            sedanBase: Number(d.sedanBase ?? DEFAULT_PRICING_CONFIG.sedanBase),
            suvBase: Number(d.suvBase ?? DEFAULT_PRICING_CONFIG.suvBase),
            perMileRate: Number(d.perMileRate ?? DEFAULT_PRICING_CONFIG.perMileRate),
            waitHourlyRate: Number(d.waitHourlyRate ?? DEFAULT_PRICING_CONFIG.waitHourlyRate),
            pricingDisclaimer:
              typeof d.pricingDisclaimer === 'string'
                ? d.pricingDisclaimer
                : DEFAULT_PRICING_CONFIG.pricingDisclaimer,
          });
        }
      })
      .catch(() => {
        // Default guidance remains active
      });

    getDocs(query(collection(db, 'blockedDates'), where('isBlocked', '==', true), limit(50)))
      .then((snap) => {
        const next = new Set<string>();
        snap.forEach((item) => {
          const data = item.data();
          if (typeof data.date === 'string') next.add(data.date);
        });
        setBlockedDates(next);
      })
      .catch(() => {
        // Keep empty set
      });
  }, []);

  useEffect(() => {
    const els = document.querySelectorAll('.reveal');
    if (typeof IntersectionObserver === 'undefined') {
      els.forEach((el) => el.classList.add('is-visible'));
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.1 }
    );
    els.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [activePage]);

  const navigateToPage = (page: PageId, scrollTargetId?: string) => {
    setMenuOpen(false);
    const targetHash = PAGE_HASH_MAP[page];
    if (window.location.hash !== targetHash) {
      window.history.pushState(null, '', targetHash);
    }
    setActivePage(page);

    if (scrollTargetId) {
      window.setTimeout(() => {
        const el = document.getElementById(scrollTargetId);
        if (el) el.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const triggerQuotePrefill = (patch: Omit<QuotePrefill, 'nonce'>) => {
    setPrefill({ ...patch, nonce: Date.now() });
    navigateToPage('quote');
  };

  const handleQuoteFromArea = (area: ServiceAreaPoint) => {
    if (area.category === 'Airport') {
      const sType: ServiceTypeId =
        area.id === 'lax' ? 'airport_lax' : area.id === 'lgb' ? 'airport_lgb' : 'airport_sna';
      triggerQuotePrefill({
        serviceType: sType,
        destinationAddress: area.typicalAddress,
        destinationCoords: area.coordinates,
      });
    } else {
      triggerQuotePrefill({
        pickupAddress: area.typicalAddress,
        pickupCoords: area.coordinates,
      });
    }
  };

  const activeShowcaseList = collectionTab === 'services' ? SHOWCASE_SERVICES : SHOWCASE_FLEET;
  const maxOffset = Math.max(0, activeShowcaseList.length - 1);
  const clampedOffset = Math.min(showcaseOffset, maxOffset);

  const maxTestimonialOffset = Math.max(0, TESTIMONIALS.length - 1);
  const clampedTestimonialOffset = Math.min(testimonialOffset, maxTestimonialOffset);

  const scrollTrackToIndex = (
    ref: React.RefObject<HTMLDivElement | null>,
    index: number
  ) => {
    const container = ref.current;
    if (!container) return;
    const card = container.children[index] as HTMLElement | undefined;
    if (card) {
      container.scrollTo({
        left: card.offsetLeft - container.offsetLeft,
        behavior: 'smooth',
      });
    }
  };

  const handleTrackScroll = (
    ref: React.RefObject<HTMLDivElement | null>,
    setter: React.Dispatch<React.SetStateAction<number>>,
    maxIndex: number
  ) => {
    if (scrollRafRef.current !== null) return;
    scrollRafRef.current = window.requestAnimationFrame(() => {
      scrollRafRef.current = null;
      const container = ref.current;
      if (!container || container.children.length === 0) return;
      const scrollLeft = container.scrollLeft;
      let closest = 0;
      let minDist = Infinity;
      Array.from(container.children).forEach((child, idx) => {
        const el = child as HTMLElement;
        const dist = Math.abs(el.offsetLeft - container.offsetLeft - scrollLeft);
        if (dist < minDist) {
          minDist = dist;
          closest = idx;
        }
      });
      setter(Math.min(maxIndex, closest));
    });
  };

  const quickEstimate = calculateQuoteEstimate(
    {
      serviceType: quickService,
      vehicleClass: 'executive_sedan',
      distanceMiles: null,
      waitMinutes: 0,
      passengers: 2,
    },
    pricing
  );

  const handleQuickBannerContinue = () => {
    const meta = SERVICES.find((s) => s.id === quickService);
    const nextPatch: Omit<QuotePrefill, 'nonce'> = {
      serviceType: quickService,
      pickupAddress: quickPickup.trim() || 'Rancho Palos Verdes, CA',
      pickupCoords: null,
    };
    if (meta?.defaultDestination) {
      nextPatch.destinationAddress = meta.defaultDestination;
      if (quickService === 'airport_lax') {
        nextPatch.destinationCoords = { lat: 33.9416, lng: -118.4085 };
      } else if (quickService === 'airport_lgb') {
        nextPatch.destinationCoords = { lat: 33.8177, lng: -118.1516 };
      } else if (quickService === 'airport_sna') {
        nextPatch.destinationCoords = { lat: 33.6762, lng: -117.8675 };
      }
    }
    triggerQuotePrefill(nextPatch);
  };

  const handleFooterStartQuote = (e: FormEvent) => {
    e.preventDefault();
    const city = footerCity.trim();
    if (city) {
      triggerQuotePrefill({ pickupAddress: city, pickupCoords: null });
      setFooterCity('');
    } else {
      navigateToPage('quote');
    }
  };

  const pricingGuideRows = [
    {
      label: 'LAX Airport Transfer',
      detail: 'South Bay & Palos Verdes to/from Los Angeles International',
      range: formatPriceRange(pricing.laxMin, pricing.laxMax),
      serviceType: 'airport_lax' as ServiceTypeId,
    },
    {
      label: 'Long Beach Airport (LGB)',
      detail: 'Door-to-terminal transfer across the harbor corridor',
      range: formatPriceRange(pricing.lgbMin, pricing.lgbMax),
      serviceType: 'airport_lgb' as ServiceTypeId,
    },
    {
      label: 'John Wayne Airport (SNA)',
      detail: 'Private coastal transfer to Orange County',
      range: formatPriceRange(pricing.snaMin, pricing.snaMax),
      serviceType: 'airport_sna' as ServiceTypeId,
    },
    {
      label: 'Hourly Chauffeur Service',
      detail: 'Dedicated vehicle and driver (indicative hourly rate)',
      range: `${formatPriceRange(pricing.hourlyMin, pricing.hourlyMax)} / hr`,
      serviceType: 'hourly' as ServiceTypeId,
    },
    {
      label: 'Corporate Transportation',
      detail: 'Point-to-point executive travel and multi-stop schedules',
      range: formatPriceRange(pricing.corporateMin, pricing.corporateMax),
      serviceType: 'corporate' as ServiceTypeId,
    },
    {
      label: 'Special Events',
      detail: 'Weddings, galas, coastal dining, and evenings out',
      range: formatPriceRange(pricing.eventMin, pricing.eventMax),
      serviceType: 'special_event' as ServiceTypeId,
    },
  ];

  // Split FAQ items into two independent columns matching the reference layout
  const leftFaqs = FAQS.filter((_, i) => i % 2 === 0).map((item, idx) => ({ item, origIndex: idx * 2 }));
  const rightFaqs = FAQS.filter((_, i) => i % 2 === 1).map((item, idx) => ({ item, origIndex: idx * 2 + 1 }));

  return (
    <div className="min-h-screen bg-[#F5F5F3] text-[#111111] flex flex-col overflow-x-clip">
      {/* Conditional Google Maps Demo Key Quota Notice */}
      {mapsQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* Floating Header — Brand / Menu (L) — Page Links (C) — Get a Quote Pill (R) */}
      <header
        className={`fixed top-0 left-0 right-0 z-40 transition-all duration-300 ${
          scrolled || activePage !== 'home'
            ? 'bg-[#F5F5F3]/92 backdrop-blur-md border-b border-[#111111]/8'
            : 'bg-transparent'
        }`}
      >
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 h-[66px] sm:h-[74px] flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 shrink">
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white text-[#111111] shadow-sm inline-flex items-center justify-center hover:scale-[1.03] transition-transform shrink-0 cursor-pointer border border-[#111111]/8"
            >
              {menuOpen ? <X className="w-4 h-4" /> : <Equal className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => navigateToPage('home')}
              className={`font-display text-[14px] sm:text-[15.5px] font-medium tracking-[-0.02em] truncate whitespace-nowrap transition-colors cursor-pointer ${
                scrolled || activePage !== 'home' ? 'text-[#111111]' : 'text-white drop-shadow-sm'
              }`}
            >
              {BUSINESS_INFO.name}
            </button>
          </div>

          {/* Primary Page Links — Visible on Desktop (>= 1024px) for zero tablet crowding */}
          <nav
            aria-label="Primary navigation"
            className={`hidden lg:flex items-center gap-1 px-1.5 py-1.5 rounded-full transition-colors shrink-0 ${
              scrolled || activePage !== 'home'
                ? 'bg-white/85 border border-[#111111]/8'
                : 'bg-[#111111]/25 backdrop-blur-md border border-white/25'
            }`}
          >
            {HEADER_PAGES.map(({ id, label }) => {
              const isActive = activePage === id;
              const isDarkHeader = scrolled || activePage !== 'home';
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => navigateToPage(id)}
                  className={`px-4 py-1.5 rounded-full text-[13.5px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    isActive
                      ? isDarkHeader
                        ? 'bg-[#111111] text-white'
                        : 'bg-white text-[#111111]'
                      : isDarkHeader
                        ? 'text-[#5A5A56] hover:text-[#111111]'
                        : 'text-white/92 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </nav>

          <a
            href={BUSINESS_INFO.phoneHref}
            className="inline-flex items-center gap-2 sm:gap-2.5 pl-3.5 sm:pl-4 pr-1 sm:pr-1.5 py-1 sm:py-1.5 rounded-full bg-[#111111] text-white text-[12px] sm:text-[13px] font-medium hover:bg-[#2A2A27] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Call Us Now</span>
            <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-white text-[#111111] inline-flex items-center justify-center">
              <ArrowUpRight className="w-3.5 h-3.5" />
            </span>
          </a>
        </div>

        {/* Slide-down Minimalist Navigation Panel */}
        {menuOpen && (
          <div className="mx-4 sm:mx-6 lg:mx-10 mt-1.5 rounded-2xl bg-white border border-[#111111]/10 shadow-xl p-5 sm:p-6 max-w-sm">
            <nav className="flex flex-col space-y-1 text-sm sm:text-[15px]">
              {[
                ...HEADER_PAGES,
                { id: 'quote' as PageId, label: 'Get a Quote' },
              ].map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => navigateToPage(id)}
                  className={`text-left px-3.5 py-2.5 rounded-xl transition-colors font-medium cursor-pointer flex items-center justify-between ${
                    activePage === id
                      ? 'bg-[#111111] text-white'
                      : 'text-[#111111] hover:bg-[#F5F5F3]'
                  }`}
                >
                  <span>{label}</span>
                  <ArrowUpRight className="w-4 h-4 opacity-70" />
                </button>
              ))}

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setOwnerPortalOpen(true);
                }}
                className="text-left px-3.5 py-2.5 rounded-xl text-[#7C7C78] hover:text-[#111111] hover:bg-[#F5F5F3] transition-colors border-t border-[#111111]/8 mt-2 pt-3 cursor-pointer"
              >
                Owner Portal
              </button>
            </nav>
          </div>
        )}
      </header>

      <main id="top" className="flex-1">
        {activePage === 'home' && (
          <>
            {/* 01. HERO — Headline Remains Current Size; Supporting Contents Reduced & Responsive */}
            <section className="relative min-h-[680px] sm:min-h-[760px] lg:min-h-[820px] xl:min-h-[880px] flex flex-col justify-between overflow-hidden bg-[#1D2421]">
              <LuxuryImage
                src={GENERATED_IMAGES.hero}
                alt="Black luxury SUV parked on a Rancho Palos Verdes coastal overlook at golden hour"
                containerClassName="absolute inset-0 w-full h-full"
                className="w-full h-full object-cover object-center"
                priority
              />
              {/* Balanced scrim matching reference atmospheric legibility */}
              <div className="absolute inset-0 bg-gradient-to-b from-[#0E1311]/45 via-[#0E1311]/12 to-[#0E1311]/75" />
              <div className="absolute inset-0 bg-gradient-to-r from-[#0E1311]/55 via-transparent to-[#0E1311]/25" />

              {/* Top-Left Stacked Hero Headline — Exact Requested Size Preserved */}
              <div className="relative z-10 max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-10 pt-28 sm:pt-36 lg:pt-40">
                <h1 className="font-display text-[3.25rem] sm:text-[4.5rem] lg:text-[5.75rem] xl:text-[6.5rem] font-medium leading-[1.02] tracking-[-0.035em] text-white max-w-4xl">
                  Arrive Calm.
                  <br />
                  Travel with Care.
                </h1>
              </div>

              {/* Open Center Spacer so the coastal vehicle & horizon breathe */}
              <div className="relative z-10 flex-1 min-h-[80px] sm:min-h-[140px] lg:min-h-[180px]" />

              {/* Bottom Split: Compact Reference-Proportioned Feature Stack & CTA */}
              <div className="relative z-10 max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-10 pb-10 sm:pb-14 lg:pb-16">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-8 md:gap-10 items-end">
                  {/* Bottom-Left 3-Item Icon Stack */}
                  <div className="md:col-span-5 lg:col-span-4 space-y-4 sm:space-y-5">
                    <div className="flex items-start gap-3.5 text-white">
                      <span className="w-9 h-9 rounded-full border border-white/35 inline-flex items-center justify-center shrink-0 mt-0.5">
                        <Clock className="w-4 h-4 text-white/95 stroke-[1.5]" />
                      </span>
                      <div>
                        <p className="text-[13px] sm:text-[14px] font-semibold leading-snug">
                          24/7 Flight &amp; Timing Care
                        </p>
                        <p className="text-[11.5px] sm:text-[12.5px] text-white/80 leading-[1.42] mt-0.5 max-w-[260px]">
                          Every airport pickup adjusts smoothly around early arrivals or delayed landings.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-start gap-3.5 text-white">
                      <span className="w-9 h-9 rounded-full border border-white/35 inline-flex items-center justify-center shrink-0 mt-0.5">
                        <MapPin className="w-4 h-4 text-white/95 stroke-[1.5]" />
                      </span>
                      <div>
                        <p className="text-[13px] sm:text-[14px] font-semibold leading-snug">
                          South Bay &amp; Airport Routes
                        </p>
                        <p className="text-[11.5px] sm:text-[12.5px] text-white/80 leading-[1.42] mt-0.5 max-w-[260px]">
                          Direct rides between Rancho Palos Verdes, San Pedro, LAX, LGB, and SNA.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-start gap-3.5 text-white">
                      <span className="w-9 h-9 rounded-full border border-white/35 inline-flex items-center justify-center shrink-0 mt-0.5">
                        <Navigation className="w-4 h-4 text-white/95 stroke-[1.5]" />
                      </span>
                      <div>
                        <p className="text-[13px] sm:text-[14px] font-semibold leading-snug">
                          Transparent Quote Guidance
                        </p>
                        <p className="text-[11.5px] sm:text-[12.5px] text-white/80 leading-[1.42] mt-0.5 max-w-[260px]">
                          Preview indicative pricing ranges online before owner confirmation.
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Bottom-Right Supporting Copy + Single Crisp White Pill Button */}
                  <div className="md:col-span-6 md:col-start-7 lg:col-span-5 lg:col-start-8 flex flex-col items-start">
                    <p className="font-display text-[1.15rem] sm:text-[1.35rem] lg:text-[1.5rem] font-medium leading-[1.28] tracking-[-0.02em] text-white max-w-[440px] mb-5">
                      Your journey deserves to arrive as calm as it began — we handle every mile.
                    </p>
                    <button
                      type="button"
                      onClick={() => navigateToPage('quote')}
                      className="inline-flex items-center gap-3.5 pl-5 pr-1.5 py-1.5 rounded-full bg-white text-[#111111] text-[13px] sm:text-[13.5px] font-medium hover:bg-[#F5F5F3] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <span>Get a Quote</span>
                      <span className="w-8 h-8 rounded-full bg-[#111111] text-white inline-flex items-center justify-center">
                        <ArrowUpRight className="w-4 h-4" />
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* 02. BRAND MANIFESTO BAND — Knot Mark + Centered Muted Grey Statement */}
            <section className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 pt-12 pb-20 md:pt-16 md:pb-28">
              <BrandKnotMark className="w-9 h-9 sm:w-10 sm:h-10 text-[#111111] mb-14 md:mb-20" />
              <div className="max-w-[820px] mx-auto text-center reveal">
                <h2 className="font-display text-[1.4rem] sm:text-[1.85rem] lg:text-[2.2rem] font-medium leading-[1.28] tracking-[-0.025em] text-[#7C7C78]">
                  Private chauffeur service, prepared fleet, personal care
                  <br className="hidden sm:block" /> Serving Rancho Palos Verdes, Palos Verdes &amp; the South Bay
                  <br className="hidden sm:block" /> Discreet travel, flight tracking, reliable arrivals
                </h2>
              </div>
            </section>

            {/* 03. WHY CHOOSE US — Exact Reference 3 Light-Grey Line-Art Cards (Swipeable on Mobile) */}
            <section id="why-choose-us" className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 pb-20 md:pb-28 scroll-mt-20">
              <h2 className="font-display text-[1.95rem] sm:text-[2.35rem] lg:text-[2.65rem] font-medium tracking-[-0.03em] text-[#111111] mb-8 reveal">
                Why Choose Us
              </h2>

              <div className="flex overflow-x-auto snap-x snap-mandatory no-scrollbar gap-4 -mx-4 px-4 sm:mx-0 sm:px-0 sm:grid sm:grid-cols-3 sm:gap-5 lg:gap-6 sm:overflow-visible reveal">
                {[
                  {
                    num: '01',
                    kicker: 'Fleet',
                    title: 'Prepared Luxury Sedan & SUV Fleet',
                    Illustration: FleetLineIllustration,
                  },
                  {
                    num: '02',
                    kicker: 'Routing',
                    title: 'Smart Route & Flight Monitoring',
                    Illustration: RouteLineIllustration,
                  },
                  {
                    num: '03',
                    kicker: 'Booking',
                    title: 'Direct Owner Quote Confirmation',
                    Illustration: ConciergeLineIllustration,
                  },
                ].map(({ num, kicker, title, Illustration }) => (
                  <div
                    key={num}
                    className="flex flex-col w-[82vw] shrink-0 snap-start sm:w-auto sm:shrink"
                  >
                    <div className="relative bg-[#E7E7E5] rounded-lg aspect-[4/3.6] flex items-center justify-center p-6 sm:p-8 overflow-hidden">
                      <span className="absolute top-3.5 left-3.5 w-8 h-8 rounded-full bg-[#111111] text-white text-[12px] font-medium inline-flex items-center justify-center tabular-nums">
                        {num}
                      </span>
                      <Illustration />
                    </div>
                    <div className="pt-3.5 sm:pt-4">
                      <p className="text-[12px] text-[#7C7C78] flex items-center gap-1.5 mb-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#7C7C78]" aria-hidden="true" />
                        <span>{kicker}</span>
                      </p>
                      <h3 className="font-display text-[15.5px] sm:text-[17px] font-medium leading-snug tracking-[-0.015em] text-[#111111]">
                        {title}
                      </h3>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* 04. HOW IT WORKS (Step-by-step) — Exact Reference Right-Offset Horizontal Swipe Track + Split Pill Rail */}
            <section id="how-it-works" className="pb-20 md:pb-28 scroll-mt-20 overflow-x-clip">
              <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
                <div className="flex items-end justify-between gap-4 mb-10 reveal">
                  <h2 className="font-display text-[1.95rem] sm:text-[2.35rem] lg:text-[2.65rem] font-medium leading-[1.06] tracking-[-0.03em]">
                    <span className="text-[#111111] block">How it works</span>
                    <span className="text-[#8E8E8A] block">(Step-by-step)</span>
                  </h2>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      aria-label="Previous step"
                      onClick={() => {
                        const next = Math.max(0, activeStepIndex - 1);
                        setActiveStepIndex(next);
                        const container = stepsTrackRef.current;
                        const card = container?.children[next] as HTMLElement | undefined;
                        if (container && card) {
                          const padLeft =
                            parseFloat(window.getComputedStyle(container).paddingLeft) || 0;
                          container.scrollTo({
                            left: Math.max(0, card.offsetLeft - padLeft),
                            behavior: 'smooth',
                          });
                        }
                      }}
                      disabled={activeStepIndex === 0}
                      className="w-10 h-10 rounded-full border border-[#111111]/15 bg-white text-[#111111] inline-flex items-center justify-center hover:border-[#111111] disabled:opacity-40 transition-colors cursor-pointer"
                    >
                      <ArrowLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      aria-label="Next step"
                      onClick={() => {
                        const next = Math.min(HOW_IT_WORKS_STEPS.length - 1, activeStepIndex + 1);
                        setActiveStepIndex(next);
                        const container = stepsTrackRef.current;
                        const card = container?.children[next] as HTMLElement | undefined;
                        if (container && card) {
                          const padLeft =
                            parseFloat(window.getComputedStyle(container).paddingLeft) || 0;
                          container.scrollTo({
                            left: Math.max(0, card.offsetLeft - padLeft),
                            behavior: 'smooth',
                          });
                        }
                      }}
                      disabled={activeStepIndex === HOW_IT_WORKS_STEPS.length - 1}
                      className="w-10 h-10 rounded-full bg-[#111111] text-white inline-flex items-center justify-center hover:bg-[#2A2A27] disabled:opacity-40 transition-colors cursor-pointer"
                    >
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Right-offset swipeable strip — clean spacing with scroll-padding-left so cards never overlap */}
              <div className="max-w-[1440px] mx-auto reveal">
                <div
                  ref={stepsTrackRef}
                  onScroll={() => {
                    const container = stepsTrackRef.current;
                    if (!container || container.children.length === 0) return;
                    const padLeft = parseFloat(window.getComputedStyle(container).paddingLeft) || 0;
                    const scrollLeft = container.scrollLeft;
                    let closest = 0;
                    let minDist = Infinity;
                    Array.from(container.children).forEach((child, idx) => {
                      const el = child as HTMLElement;
                      const dist = Math.abs(el.offsetLeft - padLeft - scrollLeft);
                      if (dist < minDist) {
                        minDist = dist;
                        closest = idx;
                      }
                    });
                    setActiveStepIndex(Math.min(HOW_IT_WORKS_STEPS.length - 1, closest));
                  }}
                  className="relative flex flex-nowrap items-stretch gap-4 sm:gap-5 overflow-x-auto snap-x snap-mandatory no-scrollbar pl-4 pr-6 sm:pl-6 sm:pr-10 lg:pl-[22%] lg:pr-12 scroll-pl-4 sm:scroll-pl-6 lg:scroll-pl-[22%] py-1"
                >
                  {HOW_IT_WORKS_STEPS.map((step, idx) => {
                    const Icon = step.icon;
                    const isActive = idx === activeStepIndex;
                    return (
                      <button
                        key={step.number}
                        type="button"
                        onClick={() => {
                          setActiveStepIndex(idx);
                          const container = stepsTrackRef.current;
                          const card = container?.children[idx] as HTMLElement | undefined;
                          if (container && card) {
                            const padLeft =
                              parseFloat(window.getComputedStyle(container).paddingLeft) || 0;
                            container.scrollTo({
                              left: Math.max(0, card.offsetLeft - padLeft),
                              behavior: 'smooth',
                            });
                          }
                        }}
                        className={`box-border text-left items-start rounded-xl p-6 w-[280px] sm:w-[320px] lg:w-[340px] max-w-[82vw] shrink-0 snap-start min-h-[240px] sm:min-h-[255px] flex flex-col justify-between transition-all cursor-pointer border ${
                          isActive
                            ? 'bg-white border-[#111111]/16 shadow-sm'
                            : 'bg-white/85 border-[#111111]/8 hover:bg-white'
                        }`}
                      >
                        <div className="w-full">
                          <h3 className="font-display text-[16.5px] sm:text-[17.5px] font-semibold tracking-[-0.015em] text-[#111111] mb-2">
                            {step.title}
                          </h3>
                          <p className="text-[13px] sm:text-[13.5px] text-[#7C7C78] leading-[1.48]">
                            {step.description}
                          </p>
                        </div>
                        <div className="mt-8 w-10 h-10 rounded-lg border border-[#111111]/12 bg-[#F9F9F8] inline-flex items-center justify-center text-[#111111] shrink-0">
                          <Icon className="w-4 h-4 stroke-[1.6]" />
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Split Hairline Step Rail — Centered Rule Behind Pills, Zero Negative Margins */}
                <div className="px-4 sm:px-6 lg:pl-[22%] lg:pr-10 mt-8">
                  <div className="overflow-x-auto no-scrollbar py-2">
                    <div className="relative flex items-center justify-between gap-4 min-w-[260px]">
                      <div
                        aria-hidden="true"
                        className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-px bg-[#111111]/12 pointer-events-none"
                      />
                      <div className="relative z-10 flex items-center gap-2 bg-[#F5F5F3] pr-2">
                        {HOW_IT_WORKS_STEPS.slice(0, activeStepIndex + 1).map((step, idx) => (
                          <button
                            key={step.number}
                            type="button"
                            onClick={() => {
                              setActiveStepIndex(idx);
                              const container = stepsTrackRef.current;
                              const card = container?.children[idx] as HTMLElement | undefined;
                              if (container && card) {
                                const padLeft =
                                  parseFloat(window.getComputedStyle(container).paddingLeft) || 0;
                                container.scrollTo({
                                  left: Math.max(0, card.offsetLeft - padLeft),
                                  behavior: 'smooth',
                                });
                              }
                            }}
                            className={`px-3.5 py-1.5 rounded-full text-[12px] font-medium tabular-nums transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                              idx === activeStepIndex
                                ? 'bg-[#111111] text-white'
                                : 'bg-white border border-[#111111]/12 text-[#7C7C78] hover:text-[#111111]'
                            }`}
                          >
                            {step.number}
                          </button>
                        ))}
                      </div>
                      {activeStepIndex < HOW_IT_WORKS_STEPS.length - 1 && (
                        <div className="relative z-10 flex items-center gap-2 bg-[#F5F5F3] pl-2">
                          {HOW_IT_WORKS_STEPS.slice(activeStepIndex + 1).map((step, relIdx) => {
                            const idx = activeStepIndex + 1 + relIdx;
                            return (
                              <button
                                key={step.number}
                                type="button"
                                onClick={() => {
                                  setActiveStepIndex(idx);
                                  const container = stepsTrackRef.current;
                                  const card = container?.children[idx] as HTMLElement | undefined;
                                  if (container && card) {
                                    const padLeft =
                                      parseFloat(window.getComputedStyle(container).paddingLeft) ||
                                      0;
                                    container.scrollTo({
                                      left: Math.max(0, card.offsetLeft - padLeft),
                                      behavior: 'smooth',
                                    });
                                  }
                                }}
                                className="px-3.5 py-1.5 rounded-full text-[12px] font-medium tabular-nums bg-white border border-[#111111]/12 text-[#7C7C78] hover:text-[#111111] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                              >
                                {step.number}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* 05. SIGNATURE SERVICES & LUXURY FLEET — Exact Reference Photographic Overlay Cards (Swipeable Right-to-Left) */}
            <section id="services" className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 pb-20 md:pb-28 scroll-mt-20">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6 mb-8 reveal">
                <h2 className="font-display text-[1.95rem] sm:text-[2.35rem] lg:text-[2.65rem] font-medium leading-[1.06] tracking-[-0.03em]">
                  <span className="text-[#111111] block">Signature Services</span>
                  <span className="text-[#8E8E8A] block">&amp; Luxury Fleet</span>
                </h2>

                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-1 p-1 bg-[#E8E8E5] rounded-full">
                    <button
                      type="button"
                      onClick={() => {
                        setCollectionTab('services');
                        setShowcaseOffset(0);
                        showcaseTrackRef.current?.scrollTo({ left: 0, behavior: 'smooth' });
                      }}
                      className={`px-4 py-1.5 rounded-full text-[12px] sm:text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        collectionTab === 'services'
                          ? 'bg-[#111111] text-white'
                          : 'text-[#5A5A56] hover:text-[#111111]'
                      }`}
                    >
                      Services
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCollectionTab('fleet');
                        setShowcaseOffset(0);
                        showcaseTrackRef.current?.scrollTo({ left: 0, behavior: 'smooth' });
                      }}
                      className={`px-4 py-1.5 rounded-full text-[12px] sm:text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        collectionTab === 'fleet'
                          ? 'bg-[#111111] text-white'
                          : 'text-[#5A5A56] hover:text-[#111111]'
                      }`}
                    >
                      Fleet
                    </button>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      aria-label="Previous cards"
                      disabled={clampedOffset === 0}
                      onClick={() => {
                        const next = Math.max(0, clampedOffset - 1);
                        setShowcaseOffset(next);
                        scrollTrackToIndex(showcaseTrackRef, next);
                      }}
                      className="w-10 h-10 rounded-full border border-[#111111]/15 bg-white text-[#111111] inline-flex items-center justify-center hover:border-[#111111] disabled:opacity-40 transition-colors cursor-pointer"
                    >
                      <ArrowLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      aria-label="Next cards"
                      disabled={clampedOffset >= maxOffset}
                      onClick={() => {
                        const next = Math.min(maxOffset, clampedOffset + 1);
                        setShowcaseOffset(next);
                        scrollTrackToIndex(showcaseTrackRef, next);
                      }}
                      className="w-10 h-10 rounded-full bg-[#111111] text-white inline-flex items-center justify-center hover:bg-[#2A2A27] disabled:opacity-40 transition-colors cursor-pointer"
                    >
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

              <div
                ref={showcaseTrackRef}
                onScroll={() => handleTrackScroll(showcaseTrackRef, setShowcaseOffset, maxOffset)}
                className="flex gap-4 sm:gap-5 lg:gap-6 overflow-x-auto snap-x snap-mandatory no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0 pb-2 reveal"
              >
                {activeShowcaseList.map((card, idx) => (
                  <button
                    key={`${collectionTab}-${card.index}`}
                    type="button"
                    onClick={() => {
                      if (card.actionType === 'fleet' && card.vehicleClass) {
                        triggerQuotePrefill({ vehicleClass: card.vehicleClass });
                      } else if (card.serviceId) {
                        triggerQuotePrefill({
                          serviceType: card.serviceId,
                          ...(card.defaultDestination
                            ? { destinationAddress: card.defaultDestination }
                            : {}),
                        });
                      }
                    }}
                    className="group relative rounded-xl overflow-hidden aspect-[4/4.2] text-left bg-[#1A1A1A] cursor-pointer w-[82vw] sm:w-[calc((100%-1.25rem)/2)] lg:w-[calc((100%-3rem)/3)] shrink-0 snap-start"
                  >
                    <LuxuryImage
                      src={card.image}
                      alt={card.alt}
                      containerClassName="absolute inset-0 w-full h-full"
                      className="w-full h-full object-cover object-center transition-transform duration-500 group-hover:scale-[1.03]"
                    />
                    <div className="absolute inset-0 bg-gradient-to-b from-[#0E1110]/55 via-transparent to-[#0E1110]/85" />

                    <div className="absolute top-4 left-4 right-4 flex items-start justify-between gap-3 text-white">
                      <div className="flex items-start gap-3">
                        <span className="font-display text-[2.45rem] sm:text-[2.75rem] font-medium tracking-[-0.04em] text-white/80 tabular-nums leading-none">
                          {card.index}
                        </span>
                        <div className="pt-0.5">
                          <p className="text-[11px] sm:text-[11.5px] text-white/75 font-medium leading-tight">
                            {card.location}
                          </p>
                          <p className="text-[13.5px] sm:text-[15px] font-semibold leading-snug mt-0.5">
                            {card.title}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 pt-2 shrink-0" aria-hidden="true">
                        {[0, 1, 2, 3].map((dotIdx) => (
                          <span
                            key={dotIdx}
                            className={
                              dotIdx === idx % 4
                                ? 'w-2 h-1 rounded-full bg-white'
                                : 'w-1 h-1 rounded-full bg-white/45'
                            }
                          />
                        ))}
                      </div>
                    </div>

                    <div className="absolute bottom-4 left-4 right-4 flex items-end justify-between gap-3 text-white">
                      <p className="text-[13px] sm:text-[13.5px] text-white/95 leading-[1.38] max-w-[270px]">
                        {card.caption}
                      </p>
                      <span className="w-8 h-8 rounded-full bg-white text-[#111111] inline-flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </section>

            {/* 06. TRUSTED BY OUR CLIENTS (Testimonials) — Swipeable Right-to-Left Cards */}
            <section id="testimonials" className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 pb-20 md:pb-28 scroll-mt-20">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6 mb-8 reveal">
                <h2 className="font-display text-[1.95rem] sm:text-[2.35rem] lg:text-[2.65rem] font-medium leading-[1.06] tracking-[-0.03em]">
                  <span className="text-[#111111] block">Trusted by</span>
                  <span className="text-[#8E8E8A] block">Our Clients</span>
                </h2>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => navigateToPage('testimonies')}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-[#111111]/15 bg-white text-[12.5px] font-medium text-[#111111] hover:border-[#111111] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <span>All Testimonies</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      aria-label="Previous testimonials"
                      disabled={clampedTestimonialOffset === 0}
                      onClick={() => {
                        const next = Math.max(0, clampedTestimonialOffset - 1);
                        setTestimonialOffset(next);
                        scrollTrackToIndex(testimonialsTrackRef, next);
                      }}
                      className="w-10 h-10 rounded-full border border-[#111111]/15 bg-white text-[#111111] inline-flex items-center justify-center hover:border-[#111111] disabled:opacity-40 transition-colors cursor-pointer"
                    >
                      <ArrowLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      aria-label="Next testimonials"
                      disabled={clampedTestimonialOffset >= maxTestimonialOffset}
                      onClick={() => {
                        const next = Math.min(maxTestimonialOffset, clampedTestimonialOffset + 1);
                        setTestimonialOffset(next);
                        scrollTrackToIndex(testimonialsTrackRef, next);
                      }}
                      className="w-10 h-10 rounded-full bg-[#111111] text-white inline-flex items-center justify-center hover:bg-[#2A2A27] disabled:opacity-40 transition-colors cursor-pointer"
                    >
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

              <div
                ref={testimonialsTrackRef}
                onScroll={() =>
                  handleTrackScroll(testimonialsTrackRef, setTestimonialOffset, maxTestimonialOffset)
                }
                className="flex gap-4 sm:gap-5 lg:gap-6 overflow-x-auto snap-x snap-mandatory no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0 pb-2 reveal"
              >
                {TESTIMONIALS.map((item) => (
                  <article
                    key={item.index}
                    className="bg-white border border-[#111111]/8 rounded-xl p-6 sm:p-7 flex flex-col justify-between min-h-[245px] sm:min-h-[260px] w-[82vw] sm:w-[calc((100%-1.25rem)/2)] lg:w-[calc((100%-3rem)/3)] shrink-0 snap-start"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-3 mb-5">
                        <span className="font-display text-[1.9rem] font-medium tracking-[-0.04em] text-[#111111]/25 tabular-nums leading-none">
                          {item.index}
                        </span>
                        <span className="text-[11.5px] font-medium text-[#7C7C78]">
                          {item.route}
                        </span>
                      </div>
                      <p className="font-display text-[15px] sm:text-[16px] leading-[1.5] tracking-[-0.01em] text-[#111111]">
                        “{item.quote}”
                      </p>
                    </div>
                    <div className="mt-6 pt-4 border-t border-[#111111]/8">
                      <p className="text-[13.5px] font-semibold text-[#111111] leading-tight">
                        {item.author}
                      </p>
                      <p className="text-[12px] text-[#7C7C78] mt-0.5">{item.context}</p>
                    </div>
                  </article>
                ))}
              </div>
            </section>

            {/* 07. SUBMIT A RIDE REQUEST BANNER — Exact Reference Centered Outlined Pill Stack */}
            <section id="booking" className="relative overflow-hidden py-20 sm:py-24 lg:py-28 px-4 sm:px-6 text-white">
              <LuxuryImage
                src={GENERATED_IMAGES.cabin}
                alt="Luxury passenger cabin interior looking out over the twilight coastline"
                containerClassName="absolute inset-0 w-full h-full"
                className="w-full h-full object-cover object-center"
              />
              <div className="absolute inset-0 bg-[#0D0F0E]/68 backdrop-blur-[1px]" />

              <div className="relative z-10 max-w-2xl mx-auto text-center reveal">
                <h2 className="font-display text-[2rem] sm:text-[2.6rem] lg:text-[3rem] font-medium tracking-[-0.03em] leading-[1.08] mb-9">
                  Submit a Ride Request
                </h2>

                <div className="max-w-[440px] mx-auto space-y-3 text-left">
                  <input
                    type="text"
                    value={quickPickup}
                    onChange={(e) => setQuickPickup(e.target.value)}
                    aria-label="Quick pickup location"
                    placeholder="Pickup location (e.g. Rancho Palos Verdes)"
                    className="w-full h-[46px] px-5 rounded-full bg-white/8 border border-white/55 text-[13px] text-white placeholder:text-white/80 backdrop-blur-sm focus:outline-none focus:border-white"
                  />
                  <select
                    value={quickService}
                    onChange={(e) => setQuickService(e.target.value as ServiceTypeId)}
                    aria-label="Quick service type"
                    className="w-full h-[46px] px-5 rounded-full bg-white/8 border border-white/55 text-[13px] text-white backdrop-blur-sm focus:outline-none focus:border-white"
                  >
                    {SERVICES.map((service) => (
                      <option key={service.id} value={service.id} className="text-[#111111] bg-white">
                        {service.title}
                      </option>
                    ))}
                  </select>
                  <div className="w-full h-[46px] px-5 rounded-full bg-white/8 border border-white/55 text-[13px] text-white/92 backdrop-blur-sm flex items-center justify-between tabular-nums">
                    <span>Get estimated price instantly</span>
                    <span className="font-semibold text-white">
                      {formatPriceRange(quickEstimate.minPrice, quickEstimate.maxPrice)}
                    </span>
                  </div>

                  <div className="pt-2 flex items-center justify-start">
                    <button
                      type="button"
                      onClick={handleQuickBannerContinue}
                      className="inline-flex items-center gap-3 pl-5 pr-1.5 py-1.5 rounded-full bg-white text-[#111111] text-[13px] font-medium hover:bg-[#F5F5F3] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <span>Submit Request</span>
                      <span className="w-8 h-8 rounded-full bg-[#111111] text-white inline-flex items-center justify-center">
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* 08. GOT ANY QUESTIONS? WE'VE GOT ANSWERS — Exact Reference 2-Column Accordion */}
            <section id="faq" className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 pt-20 pb-20 md:pt-28 md:pb-24 scroll-mt-20">
              <h2 className="font-display text-[1.95rem] sm:text-[2.35rem] lg:text-[2.65rem] font-medium leading-[1.06] tracking-[-0.03em] mb-10 reveal">
                <span className="text-[#111111] block">Got any questions?</span>
                <span className="text-[#8E8E8A] block">We’ve got answers</span>
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 items-start reveal">
                {[leftFaqs, rightFaqs].map((col, colIdx) => (
                  <div key={colIdx} className="space-y-3.5">
                    {col.map(({ item, origIndex }) => {
                      const isOpen = openFaqIndex === origIndex;
                      return (
                        <div
                          key={item.question}
                          className="bg-white border border-[#111111]/6 rounded-lg overflow-hidden"
                        >
                          <button
                            type="button"
                            onClick={() => setOpenFaqIndex(isOpen ? -1 : origIndex)}
                            aria-expanded={isOpen}
                            className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left cursor-pointer"
                          >
                            <span className="font-display text-[14px] sm:text-[15px] font-medium text-[#111111]">
                              {item.question}
                            </span>
                            <span className="text-[#111111] shrink-0">
                              {isOpen ? (
                                <Minus className="w-4 h-4 stroke-[1.75]" />
                              ) : (
                                <Plus className="w-4 h-4 stroke-[1.75]" />
                              )}
                            </span>
                          </button>
                          {isOpen && (
                            <div className="px-5 pb-5 pt-2.5 border-t border-[#111111]/6">
                              <p className="text-[13px] sm:text-[13.5px] text-[#7C7C78] leading-[1.58]">
                                {item.answer}
                              </p>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </section>

            {/* 09. CLOSING MANIFESTO BAND — Exact Reference Symmetry with Top Emblem */}
            <section className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 pt-4 pb-24 md:pb-32">
              <BrandKnotMark className="w-9 h-9 sm:w-10 sm:h-10 text-[#111111] mb-12 md:mb-16" />
              <div className="max-w-[820px] mx-auto text-center reveal">
                <h2 className="font-display text-[1.4rem] sm:text-[1.85rem] lg:text-[2.2rem] font-medium leading-[1.28] tracking-[-0.025em] text-[#7C7C78]">
                  Questions or special travel needs?
                  <br className="hidden sm:block" /> We’re here to help — for private guests and
                  executive teams alike.
                  <br className="hidden sm:block" /> Let your next ride be simple, calm, and on time.
                </h2>
              </div>
            </section>
          </>
        )}

        {/* DEDICATED PAGE: SERVICES (All Services, Fleet, Pricing Guidance & Service Area Map) */}
        {activePage === 'services' && (
          <div className="pt-24 sm:pt-28 pb-20 md:pb-24 space-y-20">
            <section className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
              <button
                type="button"
                onClick={() => navigateToPage('home')}
                className="inline-flex items-center gap-2 text-[13px] font-medium text-[#7C7C78] hover:text-[#111111] transition-colors mb-8 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back to Home</span>
              </button>
              <div className="max-w-2xl mb-10 reveal">
                <h1 className="font-display text-[2.1rem] sm:text-[2.75rem] lg:text-[3.25rem] font-medium leading-[1.06] tracking-[-0.03em] mb-3">
                  <span className="text-[#111111]">Signature Services </span>
                  <span className="text-[#8E8E8A]">&amp; Luxury Fleet</span>
                </h1>
                <p className="text-sm sm:text-[15px] text-[#7C7C78] leading-relaxed">
                  Explore private airport transfers, hourly chauffeur service, executive travel, and coastal event transportation across Rancho Palos Verdes and the South Bay.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 lg:gap-6 reveal">
                {SERVICES.map((service) => (
                  <article
                    key={service.id}
                    className="bg-white border border-[#111111]/8 rounded-2xl overflow-hidden flex flex-col"
                  >
                    <div className="relative aspect-[16/10] bg-[#1A1A1A] overflow-hidden">
                      <LuxuryImage
                        src={service.image}
                        alt={service.imageAlt}
                        containerClassName="absolute inset-0 w-full h-full"
                        className="w-full h-full object-cover object-center"
                      />
                      <span className="absolute top-3.5 left-3.5 w-8 h-8 rounded-full bg-[#111111] text-white text-[12px] font-medium inline-flex items-center justify-center tabular-nums">
                        {service.index}
                      </span>
                    </div>
                    <div className="p-6 flex-1 flex flex-col justify-between">
                      <div>
                        <p className="text-[11.5px] font-medium text-[#7C7C78] mb-1">
                          {service.shortLabel}
                        </p>
                        <h2 className="font-display text-[17px] sm:text-[18px] font-medium tracking-[-0.015em] text-[#111111] mb-2">
                          {service.title}
                        </h2>
                        <p className="text-[13px] sm:text-[13.5px] text-[#7C7C78] leading-relaxed">
                          {service.detail}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          triggerQuotePrefill({
                            serviceType: service.id,
                            ...(service.defaultDestination
                              ? { destinationAddress: service.defaultDestination }
                              : {}),
                          })
                        }
                        className="mt-6 inline-flex items-center gap-2 text-[12.5px] font-semibold text-[#111111] hover:opacity-65 transition-opacity w-fit cursor-pointer"
                      >
                        <span>Get a Quote for this Service</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </section>

            {/* Fleet Section */}
            <section className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
              <h2 className="font-display text-[1.9rem] sm:text-[2.3rem] lg:text-[2.65rem] font-medium leading-[1.08] tracking-[-0.03em] mb-8 reveal">
                <span className="text-[#111111]">Our </span>
                <span className="text-[#8E8E8A]">Prepared Fleet</span>
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 reveal">
                {FLEET.map((vehicle) => (
                  <article
                    key={vehicle.id}
                    className="bg-white border border-[#111111]/8 rounded-2xl overflow-hidden flex flex-col"
                  >
                    <div className="relative aspect-[16/10] bg-[#1A1A1A]">
                      <LuxuryImage
                        src={vehicle.image}
                        alt={vehicle.imageAlt}
                        containerClassName="absolute inset-0 w-full h-full"
                        className="w-full h-full object-cover object-center"
                      />
                    </div>
                    <div className="p-6 sm:p-8 flex-1 flex flex-col justify-between">
                      <div>
                        <p className="text-[11.5px] font-medium text-[#7C7C78] mb-1">
                          {vehicle.category} · Up to {vehicle.passengers} guests · {vehicle.luggage} bags
                        </p>
                        <h3 className="font-display text-xl sm:text-2xl font-medium tracking-[-0.02em] text-[#111111] mb-2">
                          {vehicle.name}
                        </h3>
                        <p className="text-sm text-[#7C7C78] leading-relaxed mb-5">
                          {vehicle.description}
                        </p>
                        <ul className="space-y-1.5 text-[13px] text-[#5A5A56]">
                          {vehicle.features.map((feat) => (
                            <li key={feat} className="flex items-start gap-2.5">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#111111] mt-1.5 shrink-0" />
                              <span>{feat}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                      <div className="mt-6 pt-5 border-t border-[#111111]/8">
                        <button
                          type="button"
                          onClick={() => triggerQuotePrefill({ vehicleClass: vehicle.id })}
                          className="inline-flex items-center gap-3 pl-5 pr-1.5 py-1.5 rounded-full bg-[#111111] text-white text-[13px] font-medium hover:bg-[#2A2A27] transition-colors cursor-pointer"
                        >
                          <span>Get a Quote</span>
                          <span className="w-8 h-8 rounded-full bg-white text-[#111111] inline-flex items-center justify-center">
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </span>
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </section>

            {/* Transparent Pricing Guidance */}
            <section className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
              <div className="max-w-2xl mb-8 reveal">
                <h2 className="font-display text-[1.9rem] sm:text-[2.3rem] lg:text-[2.65rem] font-medium leading-[1.08] tracking-[-0.03em] mb-2.5">
                  <span className="text-[#111111]">Transparent </span>
                  <span className="text-[#8E8E8A]">Pricing Guidance</span>
                </h2>
                <p className="text-sm sm:text-[15px] text-[#7C7C78]">
                  Review typical ranges below before submitting your route for confirmed owner pricing.
                </p>
              </div>
              <div className="bg-white border border-[#111111]/8 rounded-2xl divide-y divide-[#111111]/8 overflow-hidden reveal">
                {pricingGuideRows.map((row) => (
                  <div
                    key={row.label}
                    className="px-5 py-4 sm:px-6 sm:py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4"
                  >
                    <div>
                      <h3 className="font-display text-[15px] sm:text-[16.5px] font-semibold text-[#111111] tracking-[-0.015em]">
                        {row.label}
                      </h3>
                      <p className="text-[12.5px] text-[#7C7C78] mt-0.5">{row.detail}</p>
                    </div>
                    <div className="flex items-center justify-between sm:justify-end gap-6">
                      <span className="font-display text-[17px] sm:text-[19px] font-semibold text-[#111111] tabular-nums whitespace-nowrap">
                        {row.range}
                      </span>
                      <button
                        type="button"
                        onClick={() => triggerQuotePrefill({ serviceType: row.serviceType })}
                        className="text-[12.5px] font-semibold text-[#111111] underline underline-offset-4 hover:opacity-65 whitespace-nowrap cursor-pointer"
                      >
                        Get a Quote
                      </button>
                    </div>
                  </div>
                ))}
                <div className="px-5 py-3.5 sm:px-6 bg-[#E8E8E5]/55 text-[12px] text-[#5A5A56]">
                  {pricing.pricingDisclaimer}
                </div>
              </div>
            </section>

            {/* Interactive Service Areas Map */}
            <section className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
              <div className="max-w-2xl mb-8 reveal">
                <h2 className="font-display text-[1.9rem] sm:text-[2.3rem] lg:text-[2.65rem] font-medium leading-[1.08] tracking-[-0.03em] mb-2.5">
                  <span className="text-[#111111]">Coverage across </span>
                  <span className="text-[#8E8E8A]">South Bay &amp; Airports</span>
                </h2>
                <p className="text-sm sm:text-[15px] text-[#7C7C78]">
                  Select any neighborhood or terminal pin to view coverage notes or prefill your quote route.
                </p>
              </div>
              <div className="reveal">
                <ServiceAreaMap
                  hasMapsKey={HAS_MAPS_KEY}
                  onQuoteFromArea={handleQuoteFromArea}
                />
              </div>
            </section>
          </div>
        )}

        {/* DEDICATED PAGE: ABOUT US (Story, Standards & FAQ) */}
        {activePage === 'about' && (
          <div className="pt-24 sm:pt-28 pb-20 md:pb-24 space-y-20">
            <section className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
              <button
                type="button"
                onClick={() => navigateToPage('home')}
                className="inline-flex items-center gap-2 text-[13px] font-medium text-[#7C7C78] hover:text-[#111111] transition-colors mb-8 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back to Home</span>
              </button>
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center reveal">
                <div className="lg:col-span-6 space-y-5">
                  <h1 className="font-display text-[2.1rem] sm:text-[2.75rem] lg:text-[3.25rem] font-medium leading-[1.06] tracking-[-0.03em]">
                    <span className="text-[#111111]">About </span>
                    <span className="text-[#8E8E8A]">{BUSINESS_INFO.name}</span>
                  </h1>
                  <p className="text-sm sm:text-[15.5px] text-[#5A5A56] leading-relaxed">
                    Operating out of {BUSINESS_INFO.location} on a reservation-only basis, we provide calm, punctual private chauffeur service tailored to coastal residents, visiting executives, and families across the South Bay.
                  </p>
                  <p className="text-sm sm:text-[15.5px] text-[#7C7C78] leading-relaxed">
                    Every trip is reviewed personally before confirmation — no automated dispatch roulette or unexpected fees. From early-morning LAX departures to milestone evenings on the peninsula, your driver stages ahead of time so every mile feels unhurried.
                  </p>
                  <div className="pt-2 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => navigateToPage('quote')}
                      className="inline-flex items-center gap-3 pl-5 pr-1.5 py-1.5 rounded-full bg-[#111111] text-white text-[13px] font-medium hover:bg-[#2A2A27] transition-colors cursor-pointer"
                    >
                      <span>Get a Quote</span>
                      <span className="w-8 h-8 rounded-full bg-white text-[#111111] inline-flex items-center justify-center">
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </span>
                    </button>
                    <a
                      href={BUSINESS_INFO.phoneHref}
                      className="px-5 py-2.5 rounded-full border border-[#111111]/18 bg-white text-[13px] font-medium text-[#111111] hover:border-[#111111] transition-colors tabular-nums"
                    >
                      Call {BUSINESS_INFO.phoneDisplay}
                    </a>
                  </div>
                </div>
                <div className="lg:col-span-6">
                  <div className="relative rounded-2xl overflow-hidden aspect-[4/3] bg-[#1A1A1A]">
                    <LuxuryImage
                      src={GENERATED_IMAGES.chauffeur}
                      alt="Tailored chauffeur opening the rear door of a black luxury sedan at a coastal estate"
                      containerClassName="absolute inset-0 w-full h-full"
                      className="w-full h-full object-cover object-center"
                    />
                  </div>
                </div>
              </div>
            </section>

            {/* Service Standards */}
            <section className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
              <h2 className="font-display text-[1.9rem] sm:text-[2.3rem] lg:text-[2.65rem] font-medium tracking-[-0.03em] text-[#111111] mb-8 reveal">
                Our Standards
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 lg:gap-5 reveal">
                {SERVICE_STANDARDS.map((item, idx) => (
                  <div
                    key={item.title}
                    className="bg-white border border-[#111111]/8 rounded-xl p-6 flex flex-col justify-between min-h-[195px] sm:min-h-[215px]"
                  >
                    <span className="font-display text-[1.75rem] font-medium text-[#111111]/20 tabular-nums leading-none mb-4">
                      0{idx + 1}
                    </span>
                    <div>
                      <h3 className="font-display text-[15.5px] sm:text-[16.5px] font-semibold text-[#111111] mb-1.5">
                        {item.title}
                      </h3>
                      <p className="text-[13px] sm:text-[13.5px] text-[#7C7C78] leading-relaxed">
                        {item.detail}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* FAQ Accordion */}
            <section className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
              <h2 className="font-display text-[1.9rem] sm:text-[2.3rem] lg:text-[2.65rem] font-medium leading-[1.06] tracking-[-0.03em] mb-8 reveal">
                <span className="text-[#111111] block">Got any questions?</span>
                <span className="text-[#8E8E8A] block">We’ve got answers</span>
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 items-start reveal">
                {[leftFaqs, rightFaqs].map((col, colIdx) => (
                  <div key={colIdx} className="space-y-3.5">
                    {col.map(({ item, origIndex }) => {
                      const isOpen = openFaqIndex === origIndex;
                      return (
                        <div
                          key={item.question}
                          className="bg-white border border-[#111111]/6 rounded-lg overflow-hidden"
                        >
                          <button
                            type="button"
                            onClick={() => setOpenFaqIndex(isOpen ? -1 : origIndex)}
                            aria-expanded={isOpen}
                            className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left cursor-pointer"
                          >
                            <span className="font-display text-[14px] sm:text-[15px] font-medium text-[#111111]">
                              {item.question}
                            </span>
                            <span className="text-[#111111] shrink-0">
                              {isOpen ? (
                                <Minus className="w-4 h-4 stroke-[1.75]" />
                              ) : (
                                <Plus className="w-4 h-4 stroke-[1.75]" />
                              )}
                            </span>
                          </button>
                          {isOpen && (
                            <div className="px-5 pb-5 pt-2 border-t border-[#111111]/6">
                              <p className="text-[13px] sm:text-[13.5px] text-[#7C7C78] leading-[1.55]">
                                {item.answer}
                              </p>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {/* DEDICATED PAGE: TESTIMONIES */}
        {activePage === 'testimonies' && (
          <section className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 pt-24 sm:pt-28 pb-20 md:pb-24">
            <button
              type="button"
              onClick={() => navigateToPage('home')}
              className="inline-flex items-center gap-2 text-[13px] font-medium text-[#7C7C78] hover:text-[#111111] transition-colors mb-8 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Home</span>
            </button>
            <div className="max-w-2xl mb-10 reveal">
              <h1 className="font-display text-[2.1rem] sm:text-[2.75rem] lg:text-[3.25rem] font-medium leading-[1.06] tracking-[-0.03em] mb-3">
                <span className="text-[#111111]">Client </span>
                <span className="text-[#8E8E8A]">Testimonies</span>
              </h1>
              <p className="text-sm sm:text-[15px] text-[#7C7C78] leading-relaxed">
                Reflections from residents, families, and executive travelers across Rancho Palos Verdes and the South Bay.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 lg:gap-6 reveal">
              {TESTIMONIALS.map((item) => (
                <article
                  key={item.index}
                  className="bg-white border border-[#111111]/8 rounded-2xl p-6 sm:p-8 flex flex-col justify-between min-h-[240px]"
                >
                  <div>
                    <div className="flex items-center justify-between gap-3 mb-5">
                      <span className="font-display text-[2rem] font-medium tracking-[-0.04em] text-[#111111]/20 tabular-nums leading-none">
                        {item.index}
                      </span>
                      <span className="text-[12px] font-medium text-[#7C7C78]">
                        {item.route}
                      </span>
                    </div>
                    <p className="font-display text-[16.5px] sm:text-[18px] leading-[1.5] tracking-[-0.015em] text-[#111111]">
                      “{item.quote}”
                    </p>
                  </div>
                  <div className="mt-7 pt-5 border-t border-[#111111]/8">
                    <p className="text-[14px] font-semibold text-[#111111] leading-tight">
                      {item.author}
                    </p>
                    <p className="text-[12.5px] text-[#7C7C78] mt-0.5">{item.context}</p>
                  </div>
                </article>
              ))}
            </div>

            <div className="mt-12 bg-[#E8E8E5] rounded-2xl p-6 sm:p-9 flex flex-col sm:flex-row sm:items-center justify-between gap-6 reveal">
              <div>
                <h2 className="font-display text-xl sm:text-2xl font-medium tracking-[-0.02em] text-[#111111]">
                  Ready to plan your next ride?
                </h2>
                <p className="text-sm text-[#5A5A56] mt-1">
                  Request an indicative quote online with direct owner confirmation.
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigateToPage('quote')}
                className="inline-flex items-center gap-3 pl-5 pr-1.5 py-1.5 rounded-full bg-[#111111] text-white text-[13px] font-medium hover:bg-[#2A2A27] transition-colors w-fit shrink-0 cursor-pointer"
              >
                <span>Get a Quote</span>
                <span className="w-8 h-8 rounded-full bg-white text-[#111111] inline-flex items-center justify-center">
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </span>
              </button>
            </div>
          </section>
        )}

        {/* DEDICATED PAGE: GET A QUOTE */}
        {activePage === 'quote' && (
          <div className="pt-24 sm:pt-28">
            <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 mb-6">
              <button
                type="button"
                onClick={() => navigateToPage('home')}
                className="inline-flex items-center gap-2 text-[13px] font-medium text-[#7C7C78] hover:text-[#111111] transition-colors mb-8 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back to Home</span>
              </button>
              <div className="max-w-2xl">
                <h1 className="font-display text-[2.1rem] sm:text-[2.75rem] lg:text-[3.25rem] font-medium leading-[1.06] tracking-[-0.03em] mb-3">
                  <span className="text-[#111111]">Get a </span>
                  <span className="text-[#8E8E8A]">Private Quote</span>
                </h1>
                <p className="text-sm sm:text-[15px] text-[#7C7C78] leading-relaxed">
                  Enter your route and schedule below to view live distance, indicative pricing, and submit for direct owner confirmation.
                </p>
              </div>
            </div>
            <QuoteBookingSection
              hasMapsKey={HAS_MAPS_KEY}
              pricing={pricing}
              blockedDates={blockedDates}
              currentUser={currentUser}
              prefill={prefill}
              showBanner={false}
            />
          </div>
        )}
      </main>

      {/* SOFT SAGE-GREY FOOTER — Responsive Reference Scale */}
      <footer className="bg-[#AEB0AB] text-white pt-14 pb-8">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-12 gap-10 pb-14">
            {/* Column 1: Contact */}
            <div className="md:col-span-4 space-y-4">
              <h3 className="font-display text-[15.5px] sm:text-[16px] font-medium">
                Let’s talk travel!
              </h3>
              <div className="text-[12.5px] sm:text-[13px] text-white/90 space-y-2.5 leading-relaxed">
                <div>
                  <p className="font-semibold text-white">Service Base:</p>
                  <p>{BUSINESS_INFO.location}</p>
                </div>
                <div>
                  <p className="font-semibold text-white">Phone:</p>
                  <a href={BUSINESS_INFO.phoneHref} className="hover:underline tabular-nums">
                    {BUSINESS_INFO.phoneDisplay}
                  </a>
                </div>
                <div>
                  <p className="font-semibold text-white">Email:</p>
                  <a href={BUSINESS_INFO.emailHref} className="hover:underline break-all">
                    {BUSINESS_INFO.email}
                  </a>
                </div>
              </div>
            </div>

            {/* Column 2: Navigation */}
            <div className="md:col-span-4 flex flex-col space-y-1.5 font-display text-[15px] sm:text-[16px] font-medium leading-[1.6] text-white/92">
              {HEADER_PAGES.map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => navigateToPage(id)}
                  className="text-left hover:text-white transition-colors w-fit cursor-pointer"
                >
                  {label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => navigateToPage('quote')}
                className="text-left hover:text-white transition-colors w-fit cursor-pointer"
              >
                Get a Quote
              </button>
              <button
                type="button"
                onClick={() => setOwnerPortalOpen(true)}
                className="text-left hover:text-white transition-colors w-fit underline underline-offset-4 cursor-pointer"
              >
                Owner Portal
              </button>
            </div>

            {/* Column 3: Quick Quote Shortcut Pill */}
            <div className="sm:col-span-2 md:col-span-4">
              <h3 className="text-[13px] font-medium text-white mb-1">Start a quick quote</h3>
              <p className="text-[12px] text-white/85 leading-relaxed mb-4 max-w-xs">
                Enter your pickup neighborhood or city to prefill our live route estimator.
              </p>
              <form
                onSubmit={handleFooterStartQuote}
                className="flex items-center bg-white/15 border border-white/45 rounded-full p-1 pl-4 max-w-[320px]"
              >
                <input
                  type="text"
                  value={footerCity}
                  onChange={(e) => setFooterCity(e.target.value)}
                  placeholder="Enter pickup city"
                  aria-label="Enter pickup city to start a quote"
                  className="flex-1 bg-transparent text-[12.5px] text-white placeholder:text-white/80 focus:outline-none min-w-0 h-[36px]"
                />
                <button
                  type="submit"
                  aria-label="Start quote with entered city"
                  className="w-8 h-8 rounded-full bg-[#111111] text-white inline-flex items-center justify-center shrink-0 hover:bg-[#2A2A27] transition-colors cursor-pointer"
                >
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </form>
            </div>
          </div>

          <div className="pt-5 border-t border-white/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[11.5px] sm:text-[12px] text-white/88">
            <span>{BUSINESS_INFO.name}</span>
            <div className="flex flex-wrap items-center gap-4">
              <span>• {BUSINESS_INFO.availability}</span>
              <a
                href="https://maps.google.com/help/terms_maps/?utm_campaign=gmp_mcp_codeassist_v1_aistudio"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:underline"
              >
                • Google Maps Terms
              </a>
            </div>
          </div>
        </div>
      </footer>

      {/* Owner Portal Overlay (Lazy-loaded on demand for faster initial load) */}
      {ownerPortalOpen && (
        <Suspense fallback={null}>
          <OwnerPortal
            open={ownerPortalOpen}
            onClose={() => setOwnerPortalOpen(false)}
            authReady={authReady}
            currentUser={currentUser}
            pricing={pricing}
            onPricingSaved={(next) => setPricing(next)}
          />
        </Suspense>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      {HAS_MAPS_KEY ? (
        <APIProvider
          apiKey={MAPS_API_KEY}
          language="en"
          region="US"
          libraries={['places', 'routes', 'marker']}
        >
          <ReferenceLuxuryApp />
        </APIProvider>
      ) : (
        <ReferenceLuxuryApp />
      )}
    </ErrorBoundary>
  );
}
