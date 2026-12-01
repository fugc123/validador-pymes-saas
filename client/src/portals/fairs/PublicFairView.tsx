import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  DoorClosed,
  DoorOpen,
  Layers,
  Lock,
  Minus,
  Phone,
  Plus,
  Sparkles,
  Store,
  Tag,
  Timer,
  X,
} from 'lucide-react';

interface PublicFairCell {
  id: string;
  row: number;
  col: number;
  type: 'stand' | 'aisle' | 'entrance' | 'exit' | 'entrance_exit';
  label: string;
  price?: number | null;
}

interface PublicFairCategory {
  id: string;
  name: string;
  description?: string | null;
  featuredVendors?: string | null;
}

interface PublicFairData {
  id: string;
  title: string;
  slug: string;
  description: string | null;
  dates: string[];
  openDates: string[];
  isAllDatesPast: boolean;
  bookingPricingMode: 'both_days_pack' | 'per_day';
  defaultStandPrice: number;
  gridRows: number;
  gridCols: number;
  cells: PublicFairCell[];
  categories: PublicFairCategory[];
  holdMinutes: number;
  status: 'open' | 'closed';
}

interface ActiveHoldPublic {
  id: string;
  cellId: string;
  reservedDates: string[];
  expiresAt: string;
}

interface ConfirmedReservationPublic {
  id: string;
  cellId: string;
  cellLabel: string;
  reservedDates: string[];
  brandName: string | null;
  categoryName: string | null;
  productsDescription: string | null;
}

interface MyHoldSession {
  reservationId: string;
  holdToken: string;
  cellIds: string[];
  cellLabels: string[];
  reservedDates: string[];
  expectedAmount: number;
  expiresAt: string;
}

interface PublicFairViewProps {
  slug: string;
  onBackHome?: () => void;
}

export const PublicFairView: React.FC<PublicFairViewProps> = ({ slug, onBackHome }) => {
  const [fair, setFair] = useState<PublicFairData | null>(null);
  const [holds, setHolds] = useState<ActiveHoldPublic[]>([]);
  const [confirmedReservations, setConfirmedReservations] = useState<ConfirmedReservationPublic[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedDates, setSelectedDates] = useState<string[]>([]);
  const [desiredStandCount, setDesiredStandCount] = useState<number>(1);
  const [selectedCells, setSelectedCells] = useState<PublicFairCell[]>([]);

  // Active temporary hold state
  const [myHold, setMyHold] = useState<MyHoldSession | null>(() => {
    try {
      const saved = localStorage.getItem(`fair_hold_${slug}`);
      if (!saved) return null;
      const parsed = JSON.parse(saved);
      if (new Date(parsed.expiresAt).getTime() <= Date.now()) {
        localStorage.removeItem(`fair_hold_${slug}`);
        return null;
      }
      const cellIds: string[] = Array.isArray(parsed.cellIds)
        ? parsed.cellIds
        : parsed.cellId
          ? [parsed.cellId]
          : [];
      const cellLabels: string[] = Array.isArray(parsed.cellLabels)
        ? parsed.cellLabels
        : parsed.cellLabel
          ? [parsed.cellLabel]
          : [];
      if (cellIds.length === 0) return null;
      return {
        ...parsed,
        cellIds,
        cellLabels,
      };
    } catch {
      return null;
    }
  });
  const [secondsLeft, setSecondsLeft] = useState<number>(0);

  // Payment & exhibitor form fields (mandatory for transfer confirmation)
  const [brandName, setBrandName] = useState('');
  const [categoryName, setCategoryName] = useState('');
  const [productsDescription, setProductsDescription] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [payerName, setPayerName] = useState('');

  const [holdingBusy, setHoldingBusy] = useState(false);
  const [confirmingBusy, setConfirmingBusy] = useState(false);
  const [actionMessage, setActionMessage] = useState<{
    type: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);
  const [confirmedSuccess, setConfirmedSuccess] = useState<{
    cellLabels: string[];
    brandName: string;
    reservedDates: string[];
  } | null>(null);

  const loadFair = useCallback(async () => {
    try {
      const res = await fetch(`/api/v1/public/fairs/${encodeURIComponent(slug)}`);
      if (!res.ok) {
        throw new Error('No se encontró la feria solicitada.');
      }
      const data = await res.json();
      setFair(data.fair);
      setHolds(data.holds || []);
      setConfirmedReservations(data.confirmedReservations || []);
      if (data.fair?.title) {
        document.title = `${data.fair.title} — Reserva de Mesas | CajaSegura`;
      }
      setSelectedDates((prev) => {
        if (prev.length > 0) return prev;
        if (data.fair?.bookingPricingMode === 'both_days_pack') {
          return data.fair.dates || [];
        }
        return data.fair?.openDates?.length > 0 ? [data.fair.openDates[0]] : [];
      });
    } catch (err: any) {
      setError(err.message || 'Error al cargar la feria.');
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    loadFair();
    const poll = setInterval(loadFair, 15000);
    return () => clearInterval(poll);
  }, [loadFair]);

  useEffect(() => {
    if (!myHold) {
      setSecondsLeft(0);
      return;
    }
    const tick = () => {
      const diff = Math.max(
        0,
        Math.floor((new Date(myHold.expiresAt).getTime() - Date.now()) / 1000),
      );
      setSecondsLeft(diff);
      if (diff <= 0) {
        localStorage.removeItem(`fair_hold_${slug}`);
        setMyHold(null);
        setActionMessage({
          type: 'error',
          text: 'El tiempo de reserva temporal venció. Volvé a elegir una mesa libre para intentar de nuevo.',
        });
        loadFair();
      }
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [myHold, slug, loadFair]);

  const activeDatesForDisplay = useMemo(() => {
    if (!fair) return [];
    return fair.bookingPricingMode === 'both_days_pack' ? fair.dates : selectedDates;
  }, [fair, selectedDates]);

  const freeStandCount = useMemo(() => {
    if (!fair) return 0;
    return fair.cells.filter((cell) => {
      if (cell.type !== 'stand') return false;
      const busyConfirmed = confirmedReservations.some(
        (r) =>
          r.cellId === cell.id &&
          r.reservedDates.some((d) => activeDatesForDisplay.includes(d)),
      );
      const busyHold = holds.some(
        (h) =>
          h.cellId === cell.id &&
          h.reservedDates.some((d) => activeDatesForDisplay.includes(d)),
      );
      return !busyConfirmed && !busyHold;
    }).length;
  }, [fair, confirmedReservations, holds, activeDatesForDisplay]);

  const maxSelectableStands = Math.max(1, Math.min(20, freeStandCount || 1));

  const handleChangeDesiredStandCount = (nextCount: number) => {
    const clamped = Math.max(1, Math.min(maxSelectableStands, Math.floor(nextCount || 1)));
    setDesiredStandCount(clamped);
    setActionMessage(null);
    setSelectedCells((prev) => (prev.length > clamped ? prev.slice(0, clamped) : prev));
  };

  const handleToggleCell = (cell: PublicFairCell) => {
    setActionMessage(null);
    setSelectedCells((prev) => {
      if (prev.some((c) => c.id === cell.id)) {
        return prev.filter((c) => c.id !== cell.id);
      }
      if (desiredStandCount === 1) {
        return [cell];
      }
      if (prev.length < desiredStandCount) {
        return [...prev, cell];
      }
      setActionMessage({
        type: 'warning',
        text: `Ya seleccionaste ${desiredStandCount} mesas. Desmarcá una o aumentá la cantidad arriba.`,
      });
      return prev;
    });
  };

  const computeCellPrice = (cell: PublicFairCell): number => {
    if (!fair) return 0;
    const unit = cell.price && cell.price > 0 ? cell.price : fair.defaultStandPrice;
    if (fair.bookingPricingMode === 'both_days_pack') return unit;
    return unit * Math.max(1, activeDatesForDisplay.length);
  };

  const handleStartHold = async () => {
    if (!fair || fair.status === 'closed' || fair.isAllDatesPast) return;
    setActionMessage(null);
    setConfirmedSuccess(null);

    if (fair.bookingPricingMode === 'per_day' && selectedDates.length === 0) {
      setActionMessage({
        type: 'warning',
        text: 'Seleccioná primero qué día(s) querés reservar antes de elegir tus mesas.',
      });
      return;
    }

    if (selectedCells.length !== desiredStandCount || selectedCells.length === 0) {
      setActionMessage({
        type: 'warning',
        text: `Elegí ${desiredStandCount} ${desiredStandCount === 1 ? 'mesa' : 'mesas'} en el plano antes de continuar.`,
      });
      return;
    }

    setHoldingBusy(true);
    try {
      const res = await fetch(`/api/v1/public/fairs/${encodeURIComponent(slug)}/holds`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cellIds: selectedCells.map((c) => c.id),
          selectedDates: activeDatesForDisplay,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.message || 'No se pudieron bloquear las mesas seleccionadas.');
      }

      const createdList: Array<{
        id: string;
        cellId: string;
        cellLabel: string;
        reservedDates: string[];
        expectedAmount: number;
        expiresAt: string;
      }> =
        Array.isArray(json.reservations) && json.reservations.length > 0
          ? json.reservations
          : [json.reservation];

      const holdSession: MyHoldSession = {
        reservationId: json.reservation.id,
        holdToken: json.holdToken,
        cellIds: createdList.map((r) => r.cellId),
        cellLabels: createdList.map((r) => r.cellLabel),
        reservedDates: json.reservation.reservedDates,
        expectedAmount:
          typeof json.totalExpectedAmount === 'number'
            ? json.totalExpectedAmount
            : createdList.reduce((sum, r) => sum + Number(r.expectedAmount || 0), 0),
        expiresAt: json.reservation.expiresAt,
      };
      localStorage.setItem(`fair_hold_${slug}`, JSON.stringify(holdSession));
      setMyHold(holdSession);
      setSelectedCells([]);
      await loadFair();
    } catch (err: any) {
      setActionMessage({ type: 'error', text: err.message || 'Error al bloquear las mesas.' });
      await loadFair();
    } finally {
      setHoldingBusy(false);
    }
  };

  const handleConfirmTransferPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!myHold) return;
    setActionMessage(null);

    setConfirmingBusy(true);
    try {
      const res = await fetch(
        `/api/v1/public/fairs/${encodeURIComponent(slug)}/holds/${encodeURIComponent(myHold.reservationId)}/confirm-payment`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            holdToken: myHold.holdToken,
            reportedAmount: myHold.expectedAmount,
            payerName: payerName.trim(),
            customerPhone: customerPhone.trim(),
            brandName: brandName.trim(),
            categoryName: categoryName.trim() || undefined,
            productsDescription: productsDescription.trim() || undefined,
          }),
        },
      );
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.message || 'No se pudo verificar el pago.');
      }

      if (json?.confirmed) {
        localStorage.removeItem(`fair_hold_${slug}`);
        setConfirmedSuccess({
          cellLabels: myHold.cellLabels,
          brandName: brandName.trim(),
          reservedDates: myHold.reservedDates,
        });
        setMyHold(null);
        await loadFair();
      } else {
        setActionMessage({
          type: 'warning',
          text:
            json?.message ||
            'Aún no encontramos la transferencia en el banco. Tus mesas siguen guardadas mientras corre el reloj.',
        });
      }
    } catch (err: any) {
      setActionMessage({ type: 'error', text: err.message || 'Error al verificar transferencia.' });
    } finally {
      setConfirmingBusy(false);
    }
  };

  const handleReleaseHold = async () => {
    if (!myHold) return;
    try {
      await fetch(
        `/api/v1/public/fairs/${encodeURIComponent(slug)}/holds/${encodeURIComponent(myHold.reservationId)}/release`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ holdToken: myHold.holdToken }),
        },
      );
    } finally {
      localStorage.removeItem(`fair_hold_${slug}`);
      setMyHold(null);
      await loadFair();
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#070A12] text-white flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <div className="w-10 h-10 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm text-gray-400 font-mono">Cargando mapa de feria...</p>
        </div>
      </div>
    );
  }

  if (error || !fair) {
    return (
      <div className="min-h-screen bg-[#070A12] text-white flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[#151D2F] border border-[#24324D] rounded-3xl p-8 text-center space-y-4">
          <AlertCircle className="w-12 h-12 text-red-400 mx-auto" />
          <h1 className="text-xl font-bold">{error || 'Feria no disponible'}</h1>
          {onBackHome && (
            <button
              type="button"
              onClick={onBackHome}
              className="inline-flex items-center space-x-2 px-5 py-2.5 bg-slate-800 hover:bg-slate-700 rounded-xl text-xs font-bold"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Ir al inicio de CajaSegura</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');
  const isClosed = fair.status === 'closed' || fair.isAllDatesPast;

  return (
    <div className="min-h-screen bg-[#070A12] text-gray-100 pb-16">
      <header className="bg-gradient-to-b from-purple-950/35 via-[#0B0F19] to-[#070A12] border-b border-[#1E293B] pt-8 pb-7 px-4 sm:px-6">
        <div className="max-w-5xl mx-auto space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-purple-500/15 text-purple-300 border border-purple-500/30">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Reserva Oficial de Mesas</span>
            </span>
            <span
              className={`px-3 py-1 rounded-full text-xs font-bold font-mono ${
                isClosed
                  ? 'bg-red-500/20 text-red-300 border border-red-500/30'
                  : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
              }`}
            >
              {isClosed ? 'Feria Cerrada' : `Inscripciones Abiertas • Bloqueo ${fair.holdMinutes} min`}
            </span>
          </div>

          <h1 className="text-3xl sm:text-4xl font-black text-white">{fair.title}</h1>
          {fair.description && (
            <p className="text-xs sm:text-sm text-gray-300 max-w-3xl">{fair.description}</p>
          )}
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 mt-6 space-y-6">
        {confirmedSuccess && (
          <div className="bg-emerald-950/80 border-2 border-emerald-500 rounded-2xl p-5 flex items-start gap-3">
            <CheckCircle2 className="w-7 h-7 text-emerald-400 shrink-0" />
            <div>
              <div className="text-sm font-extrabold text-emerald-300">
                ¡Transferencia Verificada!{' '}
                {confirmedSuccess.cellLabels.length > 1 ? 'Mesas' : 'Mesa'}{' '}
                {confirmedSuccess.cellLabels.join(', ')}{' '}
                {confirmedSuccess.cellLabels.length > 1 ? 'Confirmadas' : 'Confirmada'}
              </div>
              <p className="text-xs text-gray-200 mt-1">
                Tu tienda <strong>{confirmedSuccess.brandName}</strong> ya quedó registrada para{' '}
                <strong className="font-mono">{confirmedSuccess.reservedDates.join(', ')}</strong>.
              </p>
            </div>
          </div>
        )}

        {actionMessage && (
          <div
            className={`p-3.5 rounded-2xl border text-xs font-medium ${
              actionMessage.type === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : actionMessage.type === 'warning'
                  ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                  : 'bg-red-500/10 border-red-500/30 text-red-300'
            }`}
          >
            {actionMessage.text}
          </div>
        )}

        {/* Active Temporary Hold Payment Form */}
        {myHold && (
          <div className="bg-[#151D2F] border-2 border-amber-500/60 rounded-3xl p-5 sm:p-6 space-y-4 shadow-2xl">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#24324D] pb-4">
              <div>
                <div className="text-xs font-extrabold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                  <Timer className="w-4 h-4 animate-pulse" />
                  <span>
                    {myHold.cellLabels.length > 1
                      ? `Mesas ${myHold.cellLabels.join(', ')} (${myHold.cellLabels.length} mesas) Guardadas Temporalmente (Aún sin confirmar)`
                      : `Mesa ${myHold.cellLabels[0] || ''} Guardada Temporalmente (Aún sin confirmar)`}
                  </span>
                </div>
                <div className="text-lg font-black text-white mt-0.5">
                  Total a Transferir: Gs. {myHold.expectedAmount.toLocaleString('es-PY')}
                </div>
                <div className="text-[11px] font-mono text-gray-400">
                  Fechas incluidas: {myHold.reservedDates.join(', ')}
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="px-4 py-2 bg-amber-500/15 border border-amber-500/40 rounded-xl text-center">
                  <div className="text-[10px] uppercase font-bold text-amber-300">Tiempo restante</div>
                  <div className="text-xl font-mono font-black text-white">
                    {mm}:{ss}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleReleaseHold}
                  className="px-3 py-2 bg-[#0B0F19] hover:bg-red-500/20 text-gray-300 hover:text-red-300 border border-[#24324D] rounded-xl text-xs font-bold"
                >
                  {myHold.cellLabels.length > 1 ? 'Cambiar Mesas' : 'Cambiar Mesa'}
                </button>
              </div>
            </div>

            <form onSubmit={handleConfirmTransferPayment} className="space-y-3">
              <div className="text-xs text-gray-300">
                Realizá la transferencia bancaria por el monto exacto y completá{' '}
                <strong>todos los campos obligatorios</strong> para validar tu pago:
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-gray-300 mb-1">
                    Nombre del Feriante o Tienda *
                  </label>
                  <input
                    type="text"
                    required
                    value={brandName}
                    onChange={(e) => setBrandName(e.target.value)}
                    placeholder="Ej: Dulces Guaraní / María"
                    className="w-full bg-[#0B0F19] border border-[#24324D] rounded-xl px-3.5 py-2.5 text-xs text-white"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-gray-300 mb-1">
                    Teléfono / WhatsApp *
                  </label>
                  <input
                    type="tel"
                    required
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="Ej: 0981 123 456"
                    className="w-full bg-[#0B0F19] border border-[#24324D] rounded-xl px-3.5 py-2.5 text-xs font-mono text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-gray-300 mb-1">
                    Categoría / Rubro
                  </label>
                  {fair.categories.length > 0 ? (
                    <select
                      value={categoryName}
                      onChange={(e) => setCategoryName(e.target.value)}
                      className="w-full bg-[#0B0F19] border border-[#24324D] rounded-xl px-3.5 py-2.5 text-xs text-white"
                    >
                      <option value="">Seleccionar categoría...</option>
                      {fair.categories.map((cat) => (
                        <option key={cat.id} value={cat.name}>
                          {cat.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={categoryName}
                      onChange={(e) => setCategoryName(e.target.value)}
                      placeholder="Ej: Gastronomía, Ropa, Artesanía"
                      className="w-full bg-[#0B0F19] border border-[#24324D] rounded-xl px-3.5 py-2.5 text-xs text-white"
                    />
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-gray-300 mb-1">
                    ¿Qué vas a llevar / vender?
                  </label>
                  <input
                    type="text"
                    value={productsDescription}
                    onChange={(e) => setProductsDescription(e.target.value)}
                    placeholder="Ej: Brownies, cookies y café frío"
                    className="w-full bg-[#0B0F19] border border-[#24324D] rounded-xl px-3.5 py-2.5 text-xs text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#24324D]">
                <div>
                  <label className="block text-[11px] font-bold text-emerald-300 mb-1">
                    Nombre de quien envió la transferencia (Titular Cuenta) *
                  </label>
                  <input
                    type="text"
                    required
                    value={payerName}
                    onChange={(e) => setPayerName(e.target.value)}
                    placeholder="Exactamente como figura en el comprobante"
                    className="w-full bg-[#0B0F19] border border-emerald-500/40 rounded-xl px-3.5 py-2.5 text-xs text-white"
                  />
                </div>

                <div>
                  <label className="flex items-center justify-between text-[11px] font-bold text-emerald-300 mb-1">
                    <span className="inline-flex items-center gap-1">
                      <Lock className="w-3 h-3" />
                      <span>Monto Exacto Transferido (Gs.) *</span>
                    </span>
                    <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300">
                      Monto fijo
                    </span>
                  </label>
                  <div className="bg-[#0B0F19]/80 border border-emerald-500/40 rounded-xl overflow-hidden flex items-center cursor-not-allowed">
                    <span className="px-3 py-2.5 text-xs font-mono font-bold text-emerald-400 bg-[#151D2F]/80 border-r border-emerald-500/30 select-none">
                      Gs.
                    </span>
                    <input
                      type="text"
                      readOnly
                      aria-readonly="true"
                      tabIndex={-1}
                      value={myHold.expectedAmount.toLocaleString('es-PY')}
                      className="w-full bg-transparent px-3.5 py-2.5 text-xs font-mono font-bold text-emerald-300 select-all cursor-not-allowed focus:outline-none"
                    />
                  </div>
                  <p className="text-[10px] text-gray-400 mt-1">
                    Calculado automáticamente según tus mesas seleccionadas (no editable).
                  </p>
                </div>
              </div>

              <button
                type="submit"
                disabled={confirmingBusy}
                className="w-full py-3.5 bg-emerald-500 hover:bg-emerald-400 text-gray-950 font-extrabold text-sm rounded-2xl shadow-lg shadow-emerald-500/20 disabled:opacity-50"
              >
                {confirmingBusy
                  ? 'Verificando transferencia en SIPAP...'
                  : myHold.cellLabels.length > 1
                    ? 'Ya Transferí — Verificar Pago y Confirmar Mesas'
                    : 'Ya Transferí — Verificar Pago y Confirmar Mesa'}
              </button>
            </form>
          </div>
        )}

        {/* Day Selector (Single day vs Pack mode) */}
        <div className="bg-[#151D2F] border border-[#24324D] rounded-2xl p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-extrabold text-white flex items-center gap-2">
              <Calendar className="w-4 h-4 text-emerald-400" />
              <span>
                {fair.bookingPricingMode === 'both_days_pack'
                  ? 'Modalidad Pack Feria Completa (incluye todos los días):'
                  : 'Elegí el/los día(s) que querés feriar:'}
              </span>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {fair.dates.map((d) => {
              const isDateClosed = !fair.openDates.includes(d) || fair.status === 'closed';
              const isSelected = activeDatesForDisplay.includes(d);
              return (
                <button
                  key={d}
                  type="button"
                  disabled={fair.bookingPricingMode === 'both_days_pack' || isDateClosed}
                  onClick={() => {
                    if (fair.bookingPricingMode !== 'per_day' || isDateClosed) return;
                    setSelectedCells([]);
                    setSelectedDates((prev) =>
                      prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d].sort(),
                    );
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold border transition-all ${
                    isDateClosed
                      ? 'bg-[#0B0F19] border-[#1E293B] text-gray-600 line-through cursor-not-allowed'
                      : isSelected
                        ? 'bg-emerald-500 text-gray-950 border-transparent'
                        : 'bg-[#0B0F19] border-[#24324D] text-gray-300 hover:border-gray-500'
                  }`}
                >
                  {d} {isDateClosed ? '(Cerrado)' : ''}
                </button>
              );
            })}
          </div>
        </div>

        {/* Fair Floor Matrix */}
        <div className="bg-[#151D2F] border border-[#24324D] rounded-3xl p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-extrabold text-white">
              Mapa de Mesas ({fair.gridRows}×{fair.gridCols})
            </h2>
            <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold">
              <span className="text-emerald-300">🟢 Libre</span>
              <span className="text-amber-300">🟡 En pago ({fair.holdMinutes}m)</span>
              <span className="text-rose-300">🔴 Reservada</span>
              <span className="text-sky-300">🚪 Entrada</span>
              <span className="text-amber-200">🚪 Salida</span>
            </div>
          </div>

          {!myHold && !isClosed && (
            <div className="bg-[#0B0F19] border border-[#24324D] rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="text-xs font-extrabold text-white">
                  ¿Cuántas mesas querés reservar?
                </div>
                <div className="text-[11px] text-gray-400">
                  Primero elegí la cantidad y después tocá tus mesas libres en el mapa (
                  {freeStandCount} disponibles).
                </div>
              </div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <div className="bg-[#151D2F] border border-[#24324D] rounded-xl p-1 inline-flex items-center gap-1">
                  <button
                    type="button"
                    disabled={desiredStandCount <= 1}
                    onClick={() => handleChangeDesiredStandCount(desiredStandCount - 1)}
                    className="w-7 h-7 rounded-lg bg-[#0B0F19] hover:bg-emerald-500/20 border border-[#24324D] text-gray-200 flex items-center justify-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                    aria-label="Reducir cantidad de mesas"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="w-10 text-center text-xs font-mono font-extrabold text-white">
                    {desiredStandCount}
                  </span>
                  <button
                    type="button"
                    disabled={desiredStandCount >= maxSelectableStands || freeStandCount === 0}
                    onClick={() => handleChangeDesiredStandCount(desiredStandCount + 1)}
                    className="w-7 h-7 rounded-lg bg-[#0B0F19] hover:bg-emerald-500/20 border border-[#24324D] text-gray-200 flex items-center justify-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                    aria-label="Aumentar cantidad de mesas"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-xl text-[11px] font-mono font-bold border ${
                    selectedCells.length === desiredStandCount && selectedCells.length > 0
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                      : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                  }`}
                >
                  Elegidas: {selectedCells.length} / {desiredStandCount}{' '}
                  {desiredStandCount === 1 ? 'mesa' : 'mesas'}
                </span>
              </div>
            </div>
          )}

          <div className="overflow-x-auto pb-2">
            <div
              className="grid gap-2 min-w-[340px]"
              style={{ gridTemplateColumns: `repeat(${fair.gridCols}, minmax(74px, 1fr))` }}
            >
              {fair.cells.map((cell) => {
                if (cell.type !== 'stand') {
                  return (
                    <div
                      key={cell.id}
                      className={`p-2 rounded-xl border min-h-[66px] flex flex-col items-center justify-center text-center text-[10px] font-bold ${
                        cell.type === 'entrance'
                          ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                          : cell.type === 'exit'
                            ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                            : cell.type === 'entrance_exit'
                              ? 'bg-indigo-500/20 border-indigo-400/50 text-indigo-200'
                              : 'bg-[#0B0F19]/40 border-[#1E293B] text-gray-600'
                      }`}
                    >
                      {cell.type === 'entrance' && <DoorOpen className="w-4 h-4 mb-0.5" />}
                      {cell.type === 'exit' && <DoorClosed className="w-4 h-4 mb-0.5" />}
                      <span>{cell.label}</span>
                    </div>
                  );
                }

                const matchingConfirmed = confirmedReservations.find(
                  (r) =>
                    r.cellId === cell.id &&
                    r.reservedDates.some((d) => activeDatesForDisplay.includes(d)),
                );
                const matchingHold = holds.find(
                  (h) =>
                    h.cellId === cell.id &&
                    h.reservedDates.some((d) => activeDatesForDisplay.includes(d)),
                );
                const isMine = Boolean(myHold?.cellIds.includes(cell.id));
                const isPicked = selectedCells.some((c) => c.id === cell.id);
                const price = computeCellPrice(cell);

                const disabled =
                  Boolean(matchingConfirmed) || Boolean(matchingHold) || isClosed || Boolean(myHold);

                return (
                  <button
                    key={cell.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => handleToggleCell(cell)}
                    className={`p-2 rounded-xl border min-h-[66px] flex flex-col items-center justify-center text-center transition-all ${
                      matchingConfirmed
                        ? 'bg-rose-500/15 border-rose-500/40 text-rose-200 cursor-not-allowed'
                        : isMine || matchingHold
                          ? 'bg-amber-500/20 border-amber-400 text-amber-200 cursor-not-allowed'
                          : isPicked
                            ? 'bg-emerald-500 text-gray-950 border-white shadow-lg'
                            : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200 hover:bg-emerald-500/25'
                    }`}
                  >
                    <span className="text-xs font-extrabold">{cell.label}</span>
                    {matchingConfirmed ? (
                      <span className="text-[9px] font-semibold truncate max-w-full">
                        {matchingConfirmed.brandName || 'Ocupada'}
                      </span>
                    ) : isMine ? (
                      <span className="text-[9px] font-mono font-bold">Tu bloqueo</span>
                    ) : matchingHold ? (
                      <span className="text-[9px] font-mono">En pago...</span>
                    ) : (
                      <span className="text-[9px] font-mono opacity-90">
                        Gs. {price.toLocaleString('es-PY')}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {selectedCells.length > 0 && !myHold && !isClosed && (
            <div className="bg-[#0B0F19] border border-emerald-500/40 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              {(() => {
                const totalSelectedPrice = selectedCells.reduce(
                  (sum, c) => sum + computeCellPrice(c),
                  0,
                );
                const remainingToSelect = Math.max(0, desiredStandCount - selectedCells.length);
                return (
                  <>
                    <div>
                      <div className="text-sm font-extrabold text-white">
                        {selectedCells.length > 1 ? 'Mesas seleccionadas' : 'Mesa seleccionada'}:{' '}
                        {selectedCells.map((c) => c.label).join(', ')} ({selectedCells.length}/
                        {desiredStandCount})
                      </div>
                      <div className="text-xs text-emerald-400 font-mono font-bold">
                        Total: Gs. {totalSelectedPrice.toLocaleString('es-PY')} • Fechas:{' '}
                        {activeDatesForDisplay.join(', ')}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedCells([])}
                        className="px-3 py-2 bg-[#151D2F] text-gray-300 rounded-xl text-xs font-bold"
                      >
                        Limpiar
                      </button>
                      <button
                        type="button"
                        disabled={holdingBusy || remainingToSelect > 0}
                        onClick={handleStartHold}
                        className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-gray-950 font-extrabold text-xs rounded-xl shadow-lg disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {holdingBusy
                          ? 'Bloqueando...'
                          : remainingToSelect > 0
                            ? `Te falta elegir ${remainingToSelect} ${remainingToSelect === 1 ? 'mesa' : 'mesas'}`
                            : `Apartar ${selectedCells.length} ${selectedCells.length === 1 ? 'Mesa' : 'Mesas'} (${fair.holdMinutes} min) y Pagar`}
                      </button>
                    </div>
                  </>
                );
              })()}
            </div>
          )}
        </div>

        {/* Categories & Confirmed Exhibitors Directory */}
        {(fair.categories.length > 0 || confirmedReservations.length > 0) && (
          <div className="bg-[#151D2F] border border-[#24324D] rounded-3xl p-5 space-y-4">
            <h2 className="text-base font-extrabold text-white flex items-center gap-2">
              <Layers className="w-4 h-4 text-amber-400" />
              <span>Categorías y Feriantes Participantes</span>
            </h2>

            {fair.categories.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {fair.categories.map((cat) => (
                  <div
                    key={cat.id}
                    className="bg-[#0B0F19] border border-[#24324D] rounded-2xl p-3.5 space-y-1 text-xs"
                  >
                    <div className="font-bold text-amber-300 flex items-center gap-1.5">
                      <Tag className="w-3.5 h-3.5" />
                      <span>{cat.name}</span>
                    </div>
                    {cat.description && <p className="text-gray-300">{cat.description}</p>}
                    {cat.featuredVendors && (
                      <p className="text-gray-400 text-[11px]">
                        Destacados: <strong>{cat.featuredVendors}</strong>
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}

            {confirmedReservations.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-[#24324D]">
                <div className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                  Tiendas Confirmadas ({confirmedReservations.length})
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                  {confirmedReservations.map((r) => (
                    <div
                      key={r.id}
                      className="bg-[#0B0F19] border border-[#24324D] rounded-xl p-3 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-white flex items-center gap-1 truncate">
                          <Store className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          <span className="truncate">{r.brandName || 'Feriante'}</span>
                        </span>
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
                          {r.cellLabel}
                        </span>
                      </div>
                      {r.categoryName && (
                        <div className="text-[11px] text-amber-300 font-semibold">
                          {r.categoryName}
                        </div>
                      )}
                      {r.productsDescription && (
                        <div className="text-[11px] text-gray-400">{r.productsDescription}</div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
