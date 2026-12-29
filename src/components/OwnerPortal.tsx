import { useEffect, useState } from 'react';
import { User, signInWithPopup, signOut } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  getDoc,
} from 'firebase/firestore';
import { X, LogOut, Check, Trash2, CalendarOff, Loader2, ShieldCheck } from 'lucide-react';
import {
  BookingStatus,
  FLEET,
  SERVICES,
  ServiceTypeId,
  VehicleClassId,
} from '../lib/constants';
import { PricingConfig, formatCurrency, formatPriceRange } from '../lib/pricing';
import {
  OperationType,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  isOwnerEmail,
} from '../lib/firebase';

interface StoredQuoteRequest {
  id: string;
  referenceCode: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  serviceType: ServiceTypeId;
  vehicleClass: VehicleClassId;
  pickupAddress: string;
  destinationAddress: string;
  pickupDate: string;
  pickupTime: string;
  passengers: number;
  luggageCount: number;
  waitMinutes: number;
  estimatedDistanceMiles?: number;
  estimatedDurationMinutes?: number;
  estimatedMinPrice: number;
  estimatedMaxPrice: number;
  flightNumber?: string;
  notes?: string;
  status: BookingStatus;
  finalPrice?: number;
  ownerNotes?: string;
}

interface BlockedDateRecord {
  date: string;
  isBlocked: boolean;
  reasonLabel?: string;
}

interface OwnerPortalProps {
  open: boolean;
  onClose: () => void;
  authReady: boolean;
  currentUser: User | null;
  pricing: PricingConfig;
  onPricingSaved: (next: PricingConfig) => void;
}

const STATUS_OPTIONS: BookingStatus[] = [
  'pending',
  'quoted',
  'confirmed',
  'completed',
  'declined',
  'cancelled',
];

function getStatusLabel(status: BookingStatus): string {
  switch (status) {
    case 'pending':
      return 'Pending Review';
    case 'quoted':
      return 'Quoted';
    case 'confirmed':
      return 'Confirmed';
    case 'completed':
      return 'Completed';
    case 'declined':
      return 'Declined';
    case 'cancelled':
      return 'Cancelled';
  }
}

export function OwnerPortal({
  open,
  onClose,
  authReady,
  currentUser,
  pricing,
  onPricingSaved,
}: OwnerPortalProps) {
  const [activeTab, setActiveTab] = useState<'requests' | 'pricing' | 'availability'>('requests');
  const [isAdminVerified, setIsAdminVerified] = useState(false);
  const [checkingRole, setCheckingRole] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [requests, setRequests] = useState<StoredQuoteRequest[]>([]);
  const [statusFilter, setStatusFilter] = useState<'all' | BookingStatus>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [finalPriceDraft, setFinalPriceDraft] = useState('');
  const [ownerNotesDraft, setOwnerNotesDraft] = useState('');
  const [statusDraft, setStatusDraft] = useState<BookingStatus>('pending');
  const [savingRequest, setSavingRequest] = useState(false);
  const [requestFeedback, setRequestFeedback] = useState<string | null>(null);

  const [pricingDraft, setPricingDraft] = useState<PricingConfig>(pricing);
  const [savingPricing, setSavingPricing] = useState(false);
  const [pricingSavedMsg, setPricingSavedMsg] = useState<string | null>(null);

  const [blockedList, setBlockedList] = useState<BlockedDateRecord[]>([]);
  const [newBlockDate, setNewBlockDate] = useState('');
  const [newBlockReason, setNewBlockReason] = useState('');
  const [savingDate, setSavingDate] = useState(false);

  useEffect(() => {
    setPricingDraft(pricing);
  }, [pricing]);

  useEffect(() => {
    if (!open || !authReady || !currentUser) {
      setIsAdminVerified(false);
      return;
    }
    if (currentUser.emailVerified && isOwnerEmail(currentUser.email)) {
      setIsAdminVerified(true);
      return;
    }
    let cancelled = false;
    setCheckingRole(true);
    getDoc(doc(db, 'admins', currentUser.uid))
      .then((snap) => {
        if (!cancelled) setIsAdminVerified(snap.exists());
      })
      .catch(() => {
        if (!cancelled) setIsAdminVerified(false);
      })
      .finally(() => {
        if (!cancelled) setCheckingRole(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, authReady, currentUser]);

  useEffect(() => {
    if (!open || !isAdminVerified) {
      setRequests([]);
      return;
    }
    const q = query(collection(db, 'quoteRequests'), orderBy('createdAt', 'desc'), limit(50));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const items: StoredQuoteRequest[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<StoredQuoteRequest, 'id'>),
        }));
        setRequests(items);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'quoteRequests');
        } catch {
          // Logged
        }
      }
    );
    return unsub;
  }, [open, isAdminVerified]);

  useEffect(() => {
    if (!open || !isAdminVerified) return;
    const q = query(collection(db, 'blockedDates'), limit(50));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const items = snap.docs
          .map((d) => d.data() as BlockedDateRecord)
          .sort((a, b) => a.date.localeCompare(b.date));
        setBlockedList(items);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'blockedDates');
        } catch {
          // Logged
        }
      }
    );
    return unsub;
  }, [open, isAdminVerified]);

  const selectedRequest = requests.find((r) => r.id === selectedId) ?? null;

  useEffect(() => {
    if (!selectedRequest) return;
    setStatusDraft(selectedRequest.status);
    setFinalPriceDraft(
      selectedRequest.finalPrice !== undefined ? String(selectedRequest.finalPrice) : ''
    );
    setOwnerNotesDraft(selectedRequest.ownerNotes ?? '');
    setRequestFeedback(null);
  }, [selectedRequest]);

  if (!open) return null;

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in was interrupted.');
    }
  };

  const handleSaveRequest = async () => {
    if (!selectedRequest) return;
    setSavingRequest(true);
    setRequestFeedback(null);
    try {
      const updateData: Record<string, unknown> = {
        status: statusDraft,
        updatedAt: serverTimestamp(),
      };
      const parsedPrice = Number(finalPriceDraft);
      if (finalPriceDraft.trim() !== '' && Number.isFinite(parsedPrice) && parsedPrice >= 0) {
        updateData.finalPrice = parsedPrice;
      }
      if (ownerNotesDraft.trim() !== '') {
        updateData.ownerNotes = ownerNotesDraft.trim().slice(0, 1000);
      }
      await updateDoc(doc(db, 'quoteRequests', selectedRequest.id), updateData);
      setRequestFeedback('Booking updated.');
    } catch (err) {
      setRequestFeedback('Could not update booking.');
      try {
        handleFirestoreError(err, OperationType.UPDATE, `quoteRequests/${selectedRequest.id}`);
      } catch {
        // Logged
      }
    } finally {
      setSavingRequest(false);
    }
  };

  const handleDeleteRequest = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'quoteRequests', id));
      if (selectedId === id) setSelectedId(null);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.DELETE, `quoteRequests/${id}`);
      } catch {
        // Logged
      }
    }
  };

  const handleSavePricing = async () => {
    setSavingPricing(true);
    setPricingSavedMsg(null);
    try {
      const clean: PricingConfig = {
        laxMin: Math.max(0, Number(pricingDraft.laxMin) || 0),
        laxMax: Math.max(Number(pricingDraft.laxMin) || 0, Number(pricingDraft.laxMax) || 0),
        lgbMin: Math.max(0, Number(pricingDraft.lgbMin) || 0),
        lgbMax: Math.max(Number(pricingDraft.lgbMin) || 0, Number(pricingDraft.lgbMax) || 0),
        snaMin: Math.max(0, Number(pricingDraft.snaMin) || 0),
        snaMax: Math.max(Number(pricingDraft.snaMin) || 0, Number(pricingDraft.snaMax) || 0),
        hourlyMin: Math.max(0, Number(pricingDraft.hourlyMin) || 0),
        hourlyMax: Math.max(Number(pricingDraft.hourlyMin) || 0, Number(pricingDraft.hourlyMax) || 0),
        corporateMin: Math.max(0, Number(pricingDraft.corporateMin) || 0),
        corporateMax: Math.max(
          Number(pricingDraft.corporateMin) || 0,
          Number(pricingDraft.corporateMax) || 0
        ),
        eventMin: Math.max(0, Number(pricingDraft.eventMin) || 0),
        eventMax: Math.max(Number(pricingDraft.eventMin) || 0, Number(pricingDraft.eventMax) || 0),
        sedanBase: Math.max(0, Number(pricingDraft.sedanBase) || 0),
        suvBase: Math.max(0, Number(pricingDraft.suvBase) || 0),
        perMileRate: Math.max(0, Number(pricingDraft.perMileRate) || 0),
        waitHourlyRate: Math.max(0, Number(pricingDraft.waitHourlyRate) || 0),
        pricingDisclaimer: pricingDraft.pricingDisclaimer.trim().slice(0, 300),
      };
      await setDoc(doc(db, 'pricingConfig', 'default'), {
        ...clean,
        updatedAt: serverTimestamp(),
      });
      onPricingSaved(clean);
      setPricingSavedMsg('Pricing guidance saved and published live.');
    } catch (err) {
      setPricingSavedMsg('Failed to save pricing configuration.');
      try {
        handleFirestoreError(err, OperationType.WRITE, 'pricingConfig/default');
      } catch {
        // Logged
      }
    } finally {
      setSavingPricing(false);
    }
  };

  const handleAddBlockedDate = async () => {
    if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(newBlockDate)) return;
    setSavingDate(true);
    try {
      await setDoc(doc(db, 'blockedDates', newBlockDate), {
        date: newBlockDate,
        isBlocked: true,
        ...(newBlockReason.trim() ? { reasonLabel: newBlockReason.trim().slice(0, 80) } : {}),
        updatedAt: serverTimestamp(),
      });
      setNewBlockDate('');
      setNewBlockReason('');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.WRITE, `blockedDates/${newBlockDate}`);
      } catch {
        // Logged
      }
    } finally {
      setSavingDate(false);
    }
  };

  const handleRemoveBlockedDate = async (date: string) => {
    try {
      await deleteDoc(doc(db, 'blockedDates', date));
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.DELETE, `blockedDates/${date}`);
      } catch {
        // Logged
      }
    }
  };

  const filteredRequests =
    statusFilter === 'all' ? requests : requests.filter((r) => r.status === statusFilter);
  const pendingCount = requests.filter((r) => r.status === 'pending').length;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#F5F5F3] text-[#111111] overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Owner Booking & Pricing Portal"
    >
      <div className="max-w-7xl mx-auto px-6 py-6 md:py-8">
        <div className="flex items-center justify-between gap-4 pb-6 border-b border-[#111111]/10">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-medium tracking-[-0.025em] text-[#111111]">
              Owner Portal
            </h2>
            <p className="text-xs text-[#7C7C78] mt-0.5">
              South Bay Limousine · Reservations, pricing rules, and availability
            </p>
          </div>
          <div className="flex items-center gap-3">
            {currentUser && (
              <button
                type="button"
                onClick={() => void signOut(auth)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-[#111111]/15 bg-white text-xs text-[#111111] hover:bg-[#E8E8E5] transition-colors cursor-pointer whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign out</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close owner portal"
              className="w-10 h-10 rounded-full border border-[#111111]/15 bg-white text-[#111111] hover:bg-[#111111] hover:text-white transition-colors inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {!currentUser ? (
          <div className="max-w-md mx-auto py-20 text-center">
            <ShieldCheck className="w-10 h-10 text-[#111111] mx-auto mb-4 stroke-[1.4]" />
            <h3 className="font-display text-3xl font-medium tracking-[-0.025em] mb-2">
              Owner Sign-In
            </h3>
            <p className="text-sm text-[#7C7C78] leading-relaxed mb-8">
              Sign in with the authorized South Bay Limousine Google account to review quote requests, set final prices, and manage blocked dates.
            </p>
            {authError && <p className="text-xs text-red-700 mb-4">{authError}</p>}
            <button
              type="button"
              onClick={() => void handleSignIn()}
              className="px-7 py-3 rounded-full bg-[#111111] text-white text-sm font-medium hover:bg-[#2A2A27] transition-colors cursor-pointer"
            >
              Sign in with Google
            </button>
          </div>
        ) : checkingRole ? (
          <div className="py-20 text-center text-[#7C7C78] text-sm flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-[#111111]" />
            <span>Verifying account access...</span>
          </div>
        ) : !isAdminVerified ? (
          <div className="max-w-md mx-auto py-20 text-center">
            <h3 className="font-display text-3xl font-medium mb-2">Restricted Portal</h3>
            <p className="text-sm text-[#7C7C78] leading-relaxed mb-6">
              Signed in as <span className="text-[#111111] font-medium">{currentUser.email}</span>. This account is not listed as an owner administrator for South Bay Limousine.
            </p>
            <button
              type="button"
              onClick={() => void signOut(auth)}
              className="px-6 py-2.5 rounded-full border border-[#111111]/20 bg-white text-sm text-[#111111] hover:bg-[#E8E8E5] cursor-pointer"
            >
              Switch Account
            </button>
          </div>
        ) : (
          <div className="pt-6">
            <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
              <div className="flex items-center gap-1 p-1 bg-white rounded-full border border-[#111111]/10">
                <button
                  type="button"
                  onClick={() => setActiveTab('requests')}
                  className={`px-4 py-2 rounded-full text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    activeTab === 'requests'
                      ? 'bg-[#111111] text-white'
                      : 'text-[#5A5A56] hover:text-[#111111]'
                  }`}
                >
                  Requests ({pendingCount} pending)
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('pricing')}
                  className={`px-4 py-2 rounded-full text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    activeTab === 'pricing'
                      ? 'bg-[#111111] text-white'
                      : 'text-[#5A5A56] hover:text-[#111111]'
                  }`}
                >
                  Pricing Rules
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('availability')}
                  className={`px-4 py-2 rounded-full text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    activeTab === 'availability'
                      ? 'bg-[#111111] text-white'
                      : 'text-[#5A5A56] hover:text-[#111111]'
                  }`}
                >
                  Availability
                </button>
              </div>
              <span className="text-xs text-[#7C7C78]">{currentUser.email}</span>
            </div>

            {activeTab === 'requests' && (
              <div className="grid lg:grid-cols-12 gap-8">
                <div className="lg:col-span-7">
                  <div className="flex flex-wrap gap-1.5 mb-5">
                    {(['all', ...STATUS_OPTIONS] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setStatusFilter(st)}
                        className={`px-3.5 py-1.5 rounded-full text-xs transition-colors cursor-pointer whitespace-nowrap ${
                          statusFilter === st
                            ? 'bg-[#111111] text-white font-medium'
                            : 'bg-white border border-[#111111]/10 text-[#5A5A56] hover:text-[#111111]'
                        }`}
                      >
                        {st === 'all' ? 'All' : getStatusLabel(st)}
                      </button>
                    ))}
                  </div>

                  {filteredRequests.length === 0 ? (
                    <div className="bg-white border border-[#111111]/10 rounded-xl p-10 text-center text-sm text-[#7C7C78]">
                      No quote requests in this view yet.
                    </div>
                  ) : (
                    <div className="divide-y divide-[#111111]/8 border border-[#111111]/10 rounded-xl overflow-hidden bg-white">
                      {filteredRequests.map((req) => (
                        <button
                          key={req.id}
                          type="button"
                          onClick={() => setSelectedId(req.id)}
                          className={`w-full text-left p-4 md:p-5 transition-colors cursor-pointer ${
                            selectedId === req.id ? 'bg-[#EAEAE7]' : 'hover:bg-[#F5F5F3]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-4">
                            <div>
                              <p className="text-sm font-semibold text-[#111111]">
                                {req.customerName}
                              </p>
                              <p className="text-xs text-[#7C7C78] mt-0.5 tabular-nums">
                                {req.referenceCode} · {req.pickupDate} at {req.pickupTime} ·{' '}
                                {getStatusLabel(req.status)}
                              </p>
                            </div>
                            <span className="text-sm text-[#111111] font-semibold tabular-nums shrink-0">
                              {req.finalPrice !== undefined
                                ? formatCurrency(req.finalPrice)
                                : formatPriceRange(req.estimatedMinPrice, req.estimatedMaxPrice)}
                            </span>
                          </div>
                          <p className="text-xs text-[#7C7C78] mt-2 truncate">
                            {req.pickupAddress} → {req.destinationAddress}
                          </p>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="lg:col-span-5">
                  {selectedRequest ? (
                    <div className="bg-white border border-[#111111]/10 rounded-xl p-6 space-y-5">
                      <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#111111]/8">
                        <div>
                          <p className="text-xs text-[#7C7C78] tabular-nums">
                            {selectedRequest.referenceCode}
                          </p>
                          <h3 className="font-display text-2xl font-medium mt-0.5">
                            {selectedRequest.customerName}
                          </h3>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDeleteRequest(selectedRequest.id)}
                          aria-label="Delete request"
                          className="p-2 rounded-lg text-[#7C7C78] hover:text-red-700 hover:bg-[#F5F5F3] cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="space-y-2 text-xs text-[#5A5A56]">
                        <p>
                          <span className="text-[#111111] font-medium">Contact:</span>{' '}
                          <a href={`mailto:${selectedRequest.customerEmail}`} className="underline">
                            {selectedRequest.customerEmail}
                          </a>{' '}
                          ·{' '}
                          <a href={`tel:${selectedRequest.customerPhone}`} className="underline tabular-nums">
                            {selectedRequest.customerPhone}
                          </a>
                        </p>
                        <p>
                          <span className="text-[#111111] font-medium">Service:</span>{' '}
                          {SERVICES.find((s) => s.id === selectedRequest.serviceType)?.title} ·{' '}
                          {FLEET.find((f) => f.id === selectedRequest.vehicleClass)?.name}
                        </p>
                        <p className="tabular-nums">
                          <span className="text-[#111111] font-medium">Pickup:</span>{' '}
                          {selectedRequest.pickupDate} at {selectedRequest.pickupTime}
                        </p>
                        <p>
                          <span className="text-[#111111] font-medium">From:</span> {selectedRequest.pickupAddress}
                        </p>
                        <p>
                          <span className="text-[#111111] font-medium">To:</span> {selectedRequest.destinationAddress}
                        </p>
                        <p className="tabular-nums">
                          <span className="text-[#111111] font-medium">Party:</span> {selectedRequest.passengers} guests ·{' '}
                          {selectedRequest.luggageCount} bags
                          {selectedRequest.waitMinutes > 0
                            ? ` · ${selectedRequest.waitMinutes} min wait`
                            : ''}
                        </p>
                        {selectedRequest.flightNumber && (
                          <p>
                            <span className="text-[#111111] font-medium">Flight:</span>{' '}
                            {selectedRequest.flightNumber}
                          </p>
                        )}
                        {selectedRequest.notes && (
                          <p>
                            <span className="text-[#111111] font-medium">Guest notes:</span>{' '}
                            {selectedRequest.notes}
                          </p>
                        )}
                        <p className="tabular-nums">
                          <span className="text-[#111111] font-medium">Calculator range:</span>{' '}
                          {formatPriceRange(
                            selectedRequest.estimatedMinPrice,
                            selectedRequest.estimatedMaxPrice
                          )}
                        </p>
                      </div>

                      <div className="pt-4 border-t border-[#111111]/8 space-y-4">
                        <div>
                          <label className="block text-xs text-[#5A5A56] mb-1.5">Status</label>
                          <select
                            value={statusDraft}
                            onChange={(e) => setStatusDraft(e.target.value as BookingStatus)}
                            className="w-full min-h-[42px] px-3 rounded-lg bg-[#F9F9F8] border border-[#111111]/15 text-sm text-[#111111]"
                          >
                            {STATUS_OPTIONS.map((s) => (
                              <option key={s} value={s}>
                                {getStatusLabel(s)}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs text-[#5A5A56] mb-1.5">
                            Final confirmed price (USD)
                          </label>
                          <input
                            type="number"
                            min={0}
                            step={5}
                            value={finalPriceDraft}
                            onChange={(e) => setFinalPriceDraft(e.target.value)}
                            placeholder="e.g. 160"
                            className="w-full min-h-[42px] px-3 rounded-lg bg-[#F9F9F8] border border-[#111111]/15 text-sm text-[#111111] tabular-nums"
                          />
                        </div>

                        <div>
                          <label className="block text-xs text-[#5A5A56] mb-1.5">
                            Owner notes / chauffeur assignment
                          </label>
                          <textarea
                            rows={3}
                            maxLength={1000}
                            value={ownerNotesDraft}
                            onChange={(e) => setOwnerNotesDraft(e.target.value)}
                            placeholder="Internal note or confirmed pickup staging instruction"
                            className="w-full px-3 py-2 rounded-lg bg-[#F9F9F8] border border-[#111111]/15 text-sm text-[#111111] resize-none"
                          />
                        </div>

                        {requestFeedback && (
                          <p className="text-xs font-medium text-[#111111]">{requestFeedback}</p>
                        )}

                        <button
                          type="button"
                          onClick={() => void handleSaveRequest()}
                          disabled={savingRequest}
                          className="w-full py-3 rounded-full bg-[#111111] text-white text-sm font-medium hover:bg-[#2A2A27] transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
                        >
                          {savingRequest ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Check className="w-4 h-4" />
                          )}
                          <span>Save Reservation Update</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="bg-white border border-[#111111]/10 rounded-xl p-10 text-center text-sm text-[#7C7C78]">
                      Select any quote request on the left to review details, set a final price, and update booking status.
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'pricing' && (
              <div className="max-w-3xl bg-white border border-[#111111]/10 rounded-xl p-6 md:p-8 space-y-6">
                <div>
                  <h3 className="font-display text-2xl font-medium">Indicative Pricing Rules</h3>
                  <p className="text-xs text-[#7C7C78] mt-1">
                    Updates publish immediately to the public pricing guide and quote calculator.
                  </p>
                </div>

                <div className="grid sm:grid-cols-2 gap-4 text-sm">
                  {(
                    [
                      ['LAX Airport Min ($)', 'laxMin'],
                      ['LAX Airport Max ($)', 'laxMax'],
                      ['LGB Airport Min ($)', 'lgbMin'],
                      ['LGB Airport Max ($)', 'lgbMax'],
                      ['SNA Airport Min ($)', 'snaMin'],
                      ['SNA Airport Max ($)', 'snaMax'],
                      ['Hourly Rate Min ($/hr)', 'hourlyMin'],
                      ['Hourly Rate Max ($/hr)', 'hourlyMax'],
                      ['Corporate Min ($)', 'corporateMin'],
                      ['Corporate Max ($)', 'corporateMax'],
                      ['Special Event Min ($)', 'eventMin'],
                      ['Special Event Max ($)', 'eventMax'],
                      ['Sedan Base Fee ($)', 'sedanBase'],
                      ['SUV Base Fee ($)', 'suvBase'],
                      ['Per-Mile Rate ($/mi)', 'perMileRate'],
                      ['Wait Time Rate ($/hr)', 'waitHourlyRate'],
                    ] as const
                  ).map(([label, key]) => (
                    <div key={key}>
                      <label className="block text-xs text-[#5A5A56] mb-1.5">{label}</label>
                      <input
                        type="number"
                        step="any"
                        min={0}
                        value={pricingDraft[key]}
                        onChange={(e) =>
                          setPricingDraft((prev) => ({
                            ...prev,
                            [key]: Number(e.target.value),
                          }))
                        }
                        className="w-full min-h-[42px] px-3 rounded-lg bg-[#F9F9F8] border border-[#111111]/15 text-sm text-[#111111] tabular-nums"
                      />
                    </div>
                  ))}
                </div>

                <div>
                  <label className="block text-xs text-[#5A5A56] mb-1.5">Pricing Disclaimer</label>
                  <textarea
                    rows={2}
                    maxLength={300}
                    value={pricingDraft.pricingDisclaimer}
                    onChange={(e) =>
                      setPricingDraft((prev) => ({
                        ...prev,
                        pricingDisclaimer: e.target.value,
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg bg-[#F9F9F8] border border-[#111111]/15 text-sm text-[#111111]"
                  />
                </div>

                <div className="flex items-center gap-4">
                  <button
                    type="button"
                    onClick={() => void handleSavePricing()}
                    disabled={savingPricing}
                    className="px-6 py-3 rounded-full bg-[#111111] text-white text-sm font-medium hover:bg-[#2A2A27] cursor-pointer"
                  >
                    {savingPricing ? 'Saving...' : 'Publish Pricing Rules'}
                  </button>
                  {pricingSavedMsg && (
                    <span className="text-xs font-medium text-[#111111]">{pricingSavedMsg}</span>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'availability' && (
              <div className="max-w-2xl bg-white border border-[#111111]/10 rounded-xl p-6 md:p-8 space-y-6">
                <div>
                  <h3 className="font-display text-2xl font-medium">Blocked Dates</h3>
                  <p className="text-xs text-[#7C7C78] mt-1">
                    Mark dates unavailable to prevent new quote submissions for fully booked days.
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row gap-3">
                  <input
                    type="date"
                    value={newBlockDate}
                    onChange={(e) => setNewBlockDate(e.target.value)}
                    className="min-h-[42px] px-3 rounded-lg bg-[#F9F9F8] border border-[#111111]/15 text-sm text-[#111111] tabular-nums"
                  />
                  <input
                    type="text"
                    value={newBlockReason}
                    maxLength={80}
                    onChange={(e) => setNewBlockReason(e.target.value)}
                    placeholder="Optional label (e.g. Fully booked)"
                    className="flex-1 min-h-[42px] px-3 rounded-lg bg-[#F9F9F8] border border-[#111111]/15 text-sm text-[#111111]"
                  />
                  <button
                    type="button"
                    onClick={() => void handleAddBlockedDate()}
                    disabled={!newBlockDate || savingDate}
                    className="px-5 py-2.5 rounded-full bg-[#111111] text-white text-xs font-medium hover:bg-[#2A2A27] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    Block Date
                  </button>
                </div>

                <div className="divide-y divide-[#111111]/8 border-t border-[#111111]/8">
                  {blockedList.length === 0 ? (
                    <p className="py-6 text-sm text-[#7C7C78]">
                      All upcoming dates are currently open for quote requests.
                    </p>
                  ) : (
                    blockedList.map((entry) => (
                      <div
                        key={entry.date}
                        className="py-3.5 flex items-center justify-between gap-4 text-sm"
                      >
                        <div className="flex items-center gap-3">
                          <CalendarOff className="w-4 h-4 text-[#111111]" />
                          <span className="tabular-nums font-medium">{entry.date}</span>
                          {entry.reasonLabel && (
                            <span className="text-xs text-[#7C7C78]">· {entry.reasonLabel}</span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleRemoveBlockedDate(entry.date)}
                          className="text-xs text-[#7C7C78] hover:text-[#111111] underline cursor-pointer"
                        >
                          Reopen
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
