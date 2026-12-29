export const BUSINESS_INFO = {
  name: 'South Bay Limousine',
  phoneDisplay: '310-756-2838',
  phoneHref: 'tel:+13107562838',
  email: 'southbaylimousiness@gmail.com',
  emailHref: 'mailto:southbaylimousiness@gmail.com',
  location: 'Rancho Palos Verdes, California',
  availability: 'By advance reservation',
} as const;

export const GENERATED_IMAGES = {
  hero: '/src/assets/images/hero_escalade_coastal_1798583727996.jpg',
  chauffeur: '/src/assets/images/chauffeur_experience_1798583729722.jpg',
  sedan: '/src/assets/images/fleet_executive_sedan_1798583729890.jpg',
  suv: '/src/assets/images/fleet_luxury_suv_1798583730291.jpg',
  cabin: '/src/assets/images/fleet_cabin_interior_1798583730172.jpg',
  airport: '/src/assets/images/service_airport_arrival_1798583731511.jpg',
} as const;

export type ServiceTypeId =
  | 'airport_lax'
  | 'airport_lgb'
  | 'airport_sna'
  | 'hourly'
  | 'corporate'
  | 'special_event';

export type VehicleClassId = 'executive_sedan' | 'luxury_suv';

export type BookingStatus =
  | 'pending'
  | 'quoted'
  | 'confirmed'
  | 'completed'
  | 'declined'
  | 'cancelled';

export interface ServiceItem {
  id: ServiceTypeId;
  index: string;
  title: string;
  shortLabel: string;
  summary: string;
  detail: string;
  image: string;
  imageAlt: string;
  defaultDestination?: string;
}

export const SERVICES: ServiceItem[] = [
  {
    id: 'airport_lax',
    index: '01',
    title: 'LAX Airport Transfers',
    shortLabel: 'LAX Transfer',
    summary: 'Private curbside pickup and terminal drop-off with flight monitoring.',
    detail:
      'Direct service between Rancho Palos Verdes, the South Bay peninsula, and Los Angeles International Airport terminals, including private aviation FBOs. Your chauffeur tracks flight status and adjusts pickup timing automatically.',
    image: GENERATED_IMAGES.airport,
    imageAlt: 'Black executive sedan waiting outside a Southern California private aviation terminal at twilight',
    defaultDestination: 'Los Angeles International Airport (LAX), Los Angeles, CA',
  },
  {
    id: 'airport_lgb',
    index: '02',
    title: 'Long Beach Airport (LGB)',
    shortLabel: 'LGB Transfer',
    summary: 'Quiet, reliable departures and arrivals to Long Beach Airport.',
    detail:
      'Seamless door-to-terminal transportation connecting San Pedro, Palos Verdes Estates, and Torrance with Long Beach Airport and nearby harbor cruise terminals.',
    image: GENERATED_IMAGES.sedan,
    imageAlt: 'Black executive luxury sedan parked against dark architectural stone at dusk',
    defaultDestination: 'Long Beach Airport (LGB), Long Beach, CA',
  },
  {
    id: 'airport_sna',
    index: '03',
    title: 'John Wayne Airport (SNA)',
    shortLabel: 'SNA Transfer',
    summary: 'Uninterrupted coastal transfers to Orange County’s John Wayne Airport.',
    detail:
      'Spacious sedans and extended SUVs prepared for cross-county business trips and family departures to Santa Ana and coastal Orange County.',
    image: GENERATED_IMAGES.suv,
    imageAlt: 'Black full-size luxury SUV parked beside a modern coastal residence at evening',
    defaultDestination: 'John Wayne Airport (SNA), Santa Ana, CA',
  },
  {
    id: 'hourly',
    index: '04',
    title: 'Hourly Private Chauffeur',
    shortLabel: 'Hourly Chauffeur',
    summary: 'Flexible point-to-point scheduling with a dedicated vehicle on standby.',
    detail:
      'Ideal for multi-stop afternoons, dining across the peninsula, coastal estates, or full-day itineraries where your vehicle and driver remain ready whenever you step outside.',
    image: GENERATED_IMAGES.chauffeur,
    imageAlt: 'Tailored chauffeur opening the rear door of a black luxury sedan at a California coastal estate',
  },
  {
    id: 'corporate',
    index: '05',
    title: 'Corporate Transportation',
    shortLabel: 'Corporate',
    summary: 'Discreet, punctual travel built for executive schedules.',
    detail:
      'Quiet cabins suited for calls and preparation between South Bay offices, downtown Los Angeles meetings, and regional airports with consistent billing records.',
    image: GENERATED_IMAGES.cabin,
    imageAlt: 'Spacious rear luxury passenger cabin with ivory leather captain chairs overlooking coastal dusk',
  },
  {
    id: 'special_event',
    index: '06',
    title: 'Special Events & Evenings',
    shortLabel: 'Special Events',
    summary: 'Composed arrival for weddings, galas, concerts, and coastal dinners.',
    detail:
      'Thoughtful coordination for weddings at Terranea or Palos Verdes venues, anniversary dinners, sporting events, and milestone evenings without parking or timing stress.',
    image: GENERATED_IMAGES.hero,
    imageAlt: 'Black luxury SUV overlooking the Rancho Palos Verdes coastline at sunset',
  },
];

export interface FleetVehicle {
  id: VehicleClassId;
  name: string;
  category: string;
  passengers: number;
  luggage: number;
  description: string;
  features: string[];
  image: string;
  imageAlt: string;
}

export const FLEET: FleetVehicle[] = [
  {
    id: 'executive_sedan',
    name: 'Executive Luxury Sedan',
    category: 'Business & Airport Transfers',
    passengers: 3,
    luggage: 3,
    description:
      'Composed, whisper-quiet cabin ideal for solo executives, couples, and direct airport departures requiring understated elegance.',
    features: [
      'Up to 3 passengers and 3 standard suitcases',
      'Climate-controlled leather rear seating',
      'Complimentary chilled bottled water',
      'Rear privacy glass and quiet cabin acoustics',
    ],
    image: GENERATED_IMAGES.sedan,
    imageAlt: 'Flagship black executive sedan exterior at twilight',
  },
  {
    id: 'luxury_suv',
    name: 'Full-Size Luxury SUV',
    category: 'Families, Groups & Executive Teams',
    passengers: 6,
    luggage: 6,
    description:
      'Extended wheelbase SUV offering generous legroom, captain’s seating, and ample luggage capacity for longer journeys and group departures.',
    features: [
      'Up to 6 passengers and 6 standard suitcases',
      'Spacious captain’s chairs with power charging',
      'Generous rear cargo room for golf bags or travel trunks',
      'Elevated coastal ride comfort and tinted privacy glass',
    ],
    image: GENERATED_IMAGES.suv,
    imageAlt: 'Black extended full-size luxury SUV outside coastal residence',
  },
];

export interface ServiceAreaPoint {
  id: string;
  name: string;
  category: 'Core Peninsula' | 'South Bay' | 'Airport';
  coordinates: { lat: number; lng: number };
  description: string;
  typicalAddress: string;
  highlight?: boolean;
}

// Well-known municipal & airport center coordinates for interactive map pins
export const SERVICE_AREAS: ServiceAreaPoint[] = [
  {
    id: 'rpv',
    name: 'Rancho Palos Verdes',
    category: 'Core Peninsula',
    coordinates: { lat: 33.7445, lng: -118.387 },
    description: 'Primary home base covering cliffside residences, Terranea Resort, and coastal golf estates.',
    typicalAddress: 'Rancho Palos Verdes, CA',
    highlight: true,
  },
  {
    id: 'pve',
    name: 'Palos Verdes Estates',
    category: 'Core Peninsula',
    coordinates: { lat: 33.788, lng: -118.3964 },
    description: 'Discreet door-to-door pickups throughout Lunada Bay, Malaga Cove, and Valmonte.',
    typicalAddress: 'Palos Verdes Estates, CA',
  },
  {
    id: 'rhe',
    name: 'Rolling Hills Estates',
    category: 'Core Peninsula',
    coordinates: { lat: 33.7878, lng: -118.3581 },
    description: 'Private residential pickups and corporate travel across the Palos Verdes hills.',
    typicalAddress: 'Rolling Hills Estates, CA',
  },
  {
    id: 'san-pedro',
    name: 'San Pedro',
    category: 'South Bay',
    coordinates: { lat: 33.7361, lng: -118.2922 },
    description: 'Direct transfers to residential neighborhoods and the World Cruise Center terminal.',
    typicalAddress: 'San Pedro, CA',
  },
  {
    id: 'torrance',
    name: 'Torrance',
    category: 'South Bay',
    coordinates: { lat: 33.8358, lng: -118.3406 },
    description: 'Corporate campus pickups, hotel transfers, and airport scheduling across Torrance.',
    typicalAddress: 'Torrance, CA',
  },
  {
    id: 'redondo',
    name: 'Redondo Beach',
    category: 'South Bay',
    coordinates: { lat: 33.8492, lng: -118.3884 },
    description: 'Beachfront residences, dining corridors, and King Harbor marina departures.',
    typicalAddress: 'Redondo Beach, CA',
  },
  {
    id: 'lax',
    name: 'LAX Airport',
    category: 'Airport',
    coordinates: { lat: 33.9416, lng: -118.4085 },
    description: 'Domestic, international, and private aviation terminal transfers with flight tracking.',
    typicalAddress: 'Los Angeles International Airport (LAX), Los Angeles, CA',
    highlight: true,
  },
  {
    id: 'lgb',
    name: 'Long Beach Airport (LGB)',
    category: 'Airport',
    coordinates: { lat: 33.8177, lng: -118.1516 },
    description: 'Swift South Bay corridor pickups and curbside arrivals at Long Beach Airport.',
    typicalAddress: 'Long Beach Airport (LGB), Long Beach, CA',
    highlight: true,
  },
  {
    id: 'sna',
    name: 'John Wayne Airport (SNA)',
    category: 'Airport',
    coordinates: { lat: 33.6762, lng: -117.8675 },
    description: 'Private coastal transfers linking the peninsula to Orange County aviation terminals.',
    typicalAddress: 'John Wayne Airport (SNA), Santa Ana, CA',
    highlight: true,
  },
];

export const SERVICE_STANDARDS = [
  {
    title: 'Punctuality First',
    detail: 'Chauffeurs stage prior to your scheduled window and track traffic corridors along the 110, 405, and coastal routes.',
  },
  {
    title: 'Active Flight Monitoring',
    detail: 'Every airport pickup adjusts automatically around early arrivals or delayed landings so nobody waits outside alone.',
  },
  {
    title: 'Discreet, Quiet Cabins',
    detail: 'Prepared vehicles with spotless leather interiors, tinted glass, and calm driving tailored to work or rest.',
  },
  {
    title: 'Direct Owner Confirmation',
    detail: 'No surprise charges or automated dispatch roulette. Every quote request is reviewed personally with final pricing sent upfront.',
  },
] as const;

export const FAQS = [
  {
    question: 'Is the online quote calculator price guaranteed?',
    answer:
      'Online calculations provide transparent indicative ranges based on your route distance, vehicle selection, and waiting time. Your final price is confirmed directly by the business owner after reviewing vehicle availability and any special timing requests.',
  },
  {
    question: 'How does booking confirmation work?',
    answer:
      'Submit your pickup location, destination, date, time, passenger count, and contact details using the quote form. You receive an immediate reference number, and we review availability and reply directly to confirm your reservation and final rate.',
  },
  {
    question: 'Which airports and areas do you cover?',
    answer:
      'We serve Rancho Palos Verdes, Palos Verdes Estates, Rolling Hills Estates, San Pedro, Torrance, Redondo Beach, and the wider South Bay, with direct transfers to LAX, Long Beach Airport (LGB), John Wayne Airport (SNA), and regional private terminals.',
  },
  {
    question: 'What if my flight is delayed?',
    answer:
      'Include your airline and flight number when requesting your ride. We monitor incoming arrivals and adjust pickup timing so your chauffeur is ready when you land.',
  },
  {
    question: 'How early should I reserve a vehicle?',
    answer:
      'For early morning airport departures, weekends, and special events, reserving at least 24 to 48 hours ahead gives the widest selection. For same-day urgent rides, please call 310-756-2838 directly.',
  },
  {
    question: 'Where is your dispatch office located?',
    answer:
      'South Bay Limousine operates out of Rancho Palos Verdes, California on a reservation-only basis. We pick you up directly at your residence, hotel, office, or terminal.',
  },
] as const;

export interface TestimonialItem {
  index: string;
  quote: string;
  author: string;
  context: string;
  route: string;
}

export const TESTIMONIALS: TestimonialItem[] = [
  {
    index: '01',
    quote:
      'Always waiting at our driveway before sunrise. Our LAX runs from Rancho Palos Verdes have never felt calmer or more reliable.',
    author: 'Elena M.',
    context: 'Rancho Palos Verdes',
    route: 'LAX Airport Transfer',
  },
  {
    index: '02',
    quote:
      'Quiet cabin, spotless SUV, and zero rush when our evening flight landed late. Adjusting pickup timing automatically saved the whole night.',
    author: 'David R.',
    context: 'Palos Verdes Estates',
    route: 'Flight-Monitored Arrival',
  },
  {
    index: '03',
    quote:
      'Having direct owner confirmation and upfront pricing makes booking for visiting executives effortless. Dependable from start to finish.',
    author: 'Michelle K.',
    context: 'Torrance',
    route: 'Corporate Transportation',
  },
  {
    index: '04',
    quote:
      'We reserved the luxury SUV for a family dinner and harbor cruise departure. Composed driving, generous luggage room, and warm hospitality.',
    author: 'Thomas H.',
    context: 'San Pedro',
    route: 'Hourly Chauffeur',
  },
];

