import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  DoorClosed,
  DoorOpen,
  ExternalLink,
  Grid,
  Layers,
  Minus,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Tag,
  Trash2,
  Users,
  X,
} from 'lucide-react';

export type FairCellType = 'stand' | 'aisle' | 'entrance' | 'exit' | 'entrance_exit';

export interface FairCellDto {
  id: string;
  row: number;
  col: number;
  type: FairCellType;
  label: string;
  price?: number | null;
}

export interface FairCategoryDto {
  id: string;
  name: string;
  description?: string | null;
  featuredVendors?: string | null;
}

export interface FairDto {
  id: string;
  tenantId: string;
  title: string;
  slug: string;
  description: string | null;
  dates: string[];
  bookingPricingMode: 'both_days_pack' | 'per_day';
  defaultStandPrice: number;
  gridRows: number;
  gridCols: number;
  cells: FairCellDto[];
  categories: FairCategoryDto[];
  holdMinutes: number;
  status: 'open' | 'closed';
  isAllDatesPast: boolean;
  openDates: string[];
}

interface FairReservationDto {
  id: string;
  fairId: string;
  cellId: string;
  cellLabel: string;
  reservedDates: string[];
  expectedAmount: number;
  reportedAmount: number | null;
  payerName: string | null;
  customerPhone: string | null;
  brandName: string | null;
  categoryName: string | null;
  productsDescription: string | null;
  status: 'hold' | 'confirmed' | 'cancelled' | 'expired';
  expiresAt: string;
  confirmedAt: string | null;
}

interface OwnerFairsPanelProps {
  token: string | null;
}

function createInitialGrid(rows: number, cols: number, defaultPrice: number): FairCellDto[] {
  const cells: FairCellDto[] = [];
  let standNum = 1;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const id = `r${r}c${c}`;
      if (r === rows - 1 && c === 0) {
        cells.push({
          id,
          row: r,
          col: c,
          type: rows * cols === 1 ? 'entrance_exit' : 'entrance',
          label: 'Entrada',
          price: null,
        });
      } else if (r === rows - 1 && c === cols - 1 && rows * cols > 1) {
        cells.push({
          id,
          row: r,
          col: c,
          type: 'exit',
          label: 'Salida',
          price: null,
        });
      } else {
        cells.push({
          id,
          row: r,
          col: c,
          type: 'stand',
          label: `M${standNum++}`,
          price: defaultPrice,
        });
      }
    }
  }
  return cells;
}

function getTodayParaguayIso(): string {
  return new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);
}

export const OwnerFairsPanel: React.FC<OwnerFairsPanelProps> = ({ token }) => {
  const [fairs, setFairs] = useState<FairDto[]>([]);
  const [selectedFairId, setSelectedFairId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );
  const [copiedSlug, setCopiedSlug] = useState(false);

  // Editor state (create or edit)
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [description, setDescription] = useState('');
  const [dates, setDates] = useState<string[]>(() => [getTodayParaguayIso()]);
  const [newDateInput, setNewDateInput] = useState('');
  const [bookingPricingMode, setBookingPricingMode] = useState<'both_days_pack' | 'per_day'>(
    'both_days_pack',
  );
  const [defaultStandPrice, setDefaultStandPrice] = useState<number>(150000);
  const [holdMinutes, setHoldMinutes] = useState<number>(15);
  const [fairStatus, setFairStatus] = useState<'open' | 'closed'>('open');
  const [gridRows, setGridRows] = useState<number>(5);
  const [gridCols, setGridCols] = useState<number>(5);
  const [cells, setCells] = useState<FairCellDto[]>(() => createInitialGrid(5, 5, 150000));
  const [brush, setBrush] = useState<FairCellType>('stand');
  const [selectedCellId, setSelectedCellId] = useState<string | null>(null);

  // Categories
  const [categories, setCategories] = useState<FairCategoryDto[]>([]);
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [catVendors, setCatVendors] = useState('');

  // Reservations
  const [reservations, setReservations] = useState<FairReservationDto[]>([]);
  const [loadingReservations, setLoadingReservations] = useState(false);

  const loadFormFromFair = useCallback((f: FairDto) => {
    setSelectedFairId(f.id);
    setTitle(f.title);
    setSlug(f.slug);
    setDescription(f.description || '');
    setDates(f.dates || []);
    setBookingPricingMode(f.bookingPricingMode || 'both_days_pack');
    setDefaultStandPrice(f.defaultStandPrice || 150000);
    setHoldMinutes(f.holdMinutes || 15);
    setFairStatus(f.status);
    setGridRows(f.gridRows);
    setGridCols(f.gridCols);
    setCells(f.cells || createInitialGrid(f.gridRows, f.gridCols, f.defaultStandPrice));
    setCategories(f.categories || []);
    setSelectedCellId(null);
  }, []);

  const resetForNewFair = () => {
    setSelectedFairId(null);
    setTitle('');
    setSlug('');
    setDescription('');
    setDates([getTodayParaguayIso()]);
    setBookingPricingMode('both_days_pack');
    setDefaultStandPrice(150000);
    setHoldMinutes(15);
    setFairStatus('open');
    setGridRows(5);
    setGridCols(5);
    setCells(createInitialGrid(5, 5, 150000));
    setCategories([]);
    setReservations([]);
    setSelectedCellId(null);
    setFeedback(null);
  };

  const fetchFairs = useCallback(
    async (preferFairId?: string) => {
      if (!token) return;
      setLoading(true);
      try {
        const res = await fetch('/api/v1/fairs/merchant/status', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const data = await res.json();
          const list: FairDto[] = data?.fairs || [];
          setFairs(list);
          const targetId = preferFairId || selectedFairId;
          const match = targetId ? list.find((f) => f.id === targetId) : list[0];
          if (match) {
            loadFormFromFair(match);
          }
        }
      } finally {
        setLoading(false);
      }
    },
    [token, selectedFairId, loadFormFromFair],
  );

  const fetchReservations = useCallback(async () => {
    if (!token || !selectedFairId) {
      setReservations([]);
      return;
    }
    setLoadingReservations(true);
    try {
      const res = await fetch(
        `/api/v1/fairs/merchant/${encodeURIComponent(selectedFairId)}/reservations`,
        {
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      if (res.ok) {
        const data = await res.json();
        setReservations(data?.reservations || []);
      }
    } finally {
      setLoadingReservations(false);
    }
  }, [token, selectedFairId]);

  useEffect(() => {
    fetchFairs();
  }, [token]);

  useEffect(() => {
    fetchReservations();
  }, [fetchReservations]);

  const handleResizeGrid = (nextRows: number, nextCols: number) => {
    const rCount = Math.max(1, Math.min(15, nextRows));
    const cCount = Math.max(1, Math.min(15, nextCols));
    setGridRows(rCount);
    setGridCols(cCount);

    setCells((prev) => {
      const map = new Map(prev.map((cell) => [`${cell.row}:${cell.col}`, cell]));
      const rebuilt: FairCellDto[] = [];
      let standIndex = 1;
      for (let r = 0; r < rCount; r++) {
        for (let c = 0; c < cCount; c++) {
          const existing = map.get(`${r}:${c}`);
          if (existing) {
            rebuilt.push(existing);
            if (existing.type === 'stand') standIndex++;
          } else {
            rebuilt.push({
              id: `r${r}c${c}`,
              row: r,
              col: c,
              type: 'stand',
              label: `M${standIndex++}`,
              price: defaultStandPrice,
            });
          }
        }
      }
      return rebuilt;
    });
  };

  const handleCellClick = (cell: FairCellDto) => {
    setSelectedCellId(cell.id);
    setCells((prev) => {
      const nextStandNum = prev.filter((c) => c.type === 'stand').length + 1;
      return prev.map((c) => {
        if (c.id !== cell.id) return c;
        if (c.type === brush) return c;
        const defaultLabel =
          brush === 'stand'
            ? c.type === 'stand'
              ? c.label
              : `M${nextStandNum}`
            : brush === 'entrance'
              ? 'Entrada'
              : brush === 'exit'
                ? 'Salida'
                : brush === 'entrance_exit'
                  ? 'Entrada/Salida'
                  : 'Pasillo';
        return {
          ...c,
          type: brush,
          label: defaultLabel,
          price: brush === 'stand' ? c.price || defaultStandPrice : null,
        };
      });
    });
  };

  const selectedCell = useMemo(
    () => cells.find((c) => c.id === selectedCellId) || null,
    [cells, selectedCellId],
  );

  const handleAddDate = () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(newDateInput)) return;
    if (dates.includes(newDateInput)) return;
    setDates((prev) => [...prev, newDateInput].sort());
    setNewDateInput('');
  };

  const handleAddCategory = () => {
    const cleanName = catName.trim();
    if (!cleanName) return;
    setCategories((prev) => [
      ...prev,
      {
        id: `cat-${Date.now().toString(36)}`,
        name: cleanName,
        description: catDesc.trim() || null,
        featuredVendors: catVendors.trim() || null,
      },
    ]);
    setCatName('');
    setCatDesc('');
    setCatVendors('');
  };

  const handleSaveFair = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setSaving(true);
    setFeedback(null);

    try {
      const payload = {
        title: title.trim(),
        ...(selectedFairId ? {} : slug.trim() ? { slug: slug.trim() } : {}),
        description: description.trim() || null,
        dates,
        bookingPricingMode,
        defaultStandPrice: Math.max(0, Number(defaultStandPrice || 0)),
        gridRows,
        gridCols,
        cells,
        categories,
        holdMinutes,
        ...(selectedFairId ? { status: fairStatus } : {}),
      };

      const url = selectedFairId
        ? `/api/v1/fairs/merchant/${encodeURIComponent(selectedFairId)}`
        : '/api/v1/fairs/merchant';
      const method = selectedFairId ? 'PATCH' : 'POST';

      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.message || 'No se pudo guardar la feria.');
      }

      setFeedback({
        type: 'success',
        text: selectedFairId
          ? '✓ Feria, matriz de mesas y categorías actualizadas correctamente.'
          : '✓ ¡Feria creada! Ya podés compartir el enlace público con los feriantes.',
      });
      await fetchFairs(json?.id);
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Error guardando la feria.' });
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateReservationStatus = async (
    resId: string,
    status: 'confirmed' | 'cancelled',
  ) => {
    if (!token || !selectedFairId) return;
    const res = await fetch(
      `/api/v1/fairs/merchant/${encodeURIComponent(selectedFairId)}/reservations/${encodeURIComponent(resId)}/status`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status }),
      },
    );
    if (res.ok) {
      await fetchReservations();
    }
  };

  const todayIso = getTodayParaguayIso();
  const publicUrl = slug ? `${window.location.origin}/feria/${slug}` : '';

  return (
    <div className="space-y-6">
      {/* Fair Selector Header */}
      <div className="bg-[#151D2F] border border-purple-500/30 rounded-2xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-purple-400" />
              <h2 className="text-lg font-extrabold text-white">Organizador de Ferias y Mesas</h2>
            </div>
            <p className="text-xs text-gray-400 mt-0.5">
              Diseñá tu plano en matriz (`5x5` o la forma del local), marcá puertas de Entrada/Salida, elegí fechas, modalidad de 2 días y publicá para recibir pagos vía SIPAP.
            </p>
          </div>
          <button
            type="button"
            onClick={resetForNewFair}
            className="px-4 py-2 bg-purple-600 hover:bg-purple-500 text-white text-xs font-extrabold rounded-xl inline-flex items-center gap-1.5 shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Nueva Feria</span>
          </button>
        </div>

        {loading ? (
          <div className="text-xs text-gray-400">Cargando ferias...</div>
        ) : fairs.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {fairs.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => loadFormFromFair(f)}
                className={`px-3 py-2 rounded-xl text-xs font-bold border flex items-center gap-2 transition-all ${
                  selectedFairId === f.id
                    ? 'bg-purple-600/25 border-purple-400 text-white'
                    : 'bg-[#0B0F19] border-[#24324D] text-gray-300 hover:text-white'
                }`}
              >
                <span>{f.title}</span>
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded font-mono ${
                    f.status === 'closed' || f.isAllDatesPast
                      ? 'bg-red-500/20 text-red-300'
                      : 'bg-emerald-500/20 text-emerald-300'
                  }`}
                >
                  {f.status === 'closed' || f.isAllDatesPast ? 'Cerrada' : 'Abierta'}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <div className="text-xs text-gray-400 bg-[#0B0F19] border border-[#24324D] rounded-xl px-4 py-3">
            Todavía no creaste ninguna feria. Completá el formulario de abajo para lanzar la primera.
          </div>
        )}

        {selectedFairId && publicUrl && (
          <div className="bg-[#0B0F19] border border-emerald-500/30 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="truncate font-mono text-emerald-300">
              Link público de reservas: <strong>{publicUrl}</strong>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(publicUrl);
                  setCopiedSlug(true);
                  setTimeout(() => setCopiedSlug(false), 2000);
                }}
                className="px-3 py-1 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 rounded-lg font-bold inline-flex items-center gap-1"
              >
                {copiedSlug ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedSlug ? 'Copiado' : 'Copiar Link'}</span>
              </button>
              <a
                href={`/feria/${slug}`}
                target="_blank"
                rel="noreferrer"
                className="px-3 py-1 bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-300 border border-indigo-500/30 rounded-lg font-bold inline-flex items-center gap-1"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Ver Web</span>
              </a>
            </div>
          </div>
        )}
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-medium ${
            feedback.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : 'bg-red-500/10 border-red-500/30 text-red-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Main Fair Form */}
      <form onSubmit={handleSaveFair} className="space-y-6">
        <div className="bg-[#151D2F] border border-[#24324D] rounded-2xl p-5 space-y-4">
          <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
            <Calendar className="w-4 h-4 text-emerald-400" />
            <span>1. Datos Generales, Fechas y Modalidad</span>
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-gray-400 mb-1">
                Nombre de la Feria *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ej: Feria Primavera Shopping"
                className="w-full bg-[#0B0F19] border border-[#24324D] rounded-xl px-3.5 py-2 text-xs text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-gray-400 mb-1">
                Slug URL (opcional)
              </label>
              <input
                type="text"
                disabled={Boolean(selectedFairId)}
                value={slug}
                onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'))}
                placeholder="feria-primavera"
                className="w-full bg-[#0B0F19] border border-[#24324D] rounded-xl px-3.5 py-2 text-xs font-mono text-white disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-gray-400 mb-1">
                Precio Base por Mesa (Gs.) *
              </label>
              <div className="flex items-center bg-[#0B0F19] border border-[#24324D] focus-within:border-emerald-500/60 rounded-xl overflow-hidden transition-colors">
                <span className="px-3 py-2 text-xs font-mono font-bold text-emerald-400 bg-[#151D2F]/80 border-r border-[#24324D] select-none">
                  Gs.
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  value={defaultStandPrice > 0 ? defaultStandPrice.toLocaleString('es-PY') : ''}
                  onChange={(e) =>
                    setDefaultStandPrice(Number(e.target.value.replace(/\D/g, '') || 0))
                  }
                  placeholder="150.000"
                  className="w-full bg-transparent px-3 py-2 text-xs font-mono text-white focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-gray-400 mb-1">
                Modalidad en Ferias de 2+ Días
              </label>
              <select
                value={bookingPricingMode}
                onChange={(e) =>
                  setBookingPricingMode(
                    e.target.value === 'per_day' ? 'per_day' : 'both_days_pack',
                  )
                }
                className="w-full bg-[#0B0F19] border border-[#24324D] rounded-xl px-3 py-2 text-xs text-white"
              >
                <option value="both_days_pack">
                  Pack Completo (Ambos/todos los días juntos)
                </option>
                <option value="per_day">
                  Por Día Unitario (el feriante elige qué día ir)
                </option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-gray-400 mb-1">
                Tiempo de Bloqueo Temporal (min)
              </label>
              <div className="bg-[#0B0F19] border border-[#24324D] focus-within:border-purple-500/60 rounded-xl p-1 flex items-center justify-between gap-1 transition-colors">
                <button
                  type="button"
                  disabled={holdMinutes <= 5}
                  onClick={() => setHoldMinutes((prev) => Math.max(5, prev - 5))}
                  className="w-7 h-7 rounded-lg bg-[#151D2F] hover:bg-purple-600/30 border border-[#24324D] text-gray-200 flex items-center justify-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                  aria-label="Reducir minutos de bloqueo"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <div className="flex items-center justify-center gap-1 flex-1">
                  <input
                    type="text"
                    inputMode="numeric"
                    value={holdMinutes || ''}
                    onChange={(e) => {
                      const raw = e.target.value.replace(/\D/g, '');
                      setHoldMinutes(raw ? Math.min(60, Number(raw)) : 0);
                    }}
                    onBlur={() =>
                      setHoldMinutes((prev) => Math.max(5, Math.min(60, prev || 15)))
                    }
                    className="w-10 bg-transparent text-center text-xs font-mono font-bold text-white focus:outline-none"
                  />
                  <span className="text-[11px] font-mono text-gray-500 select-none">min</span>
                </div>
                <button
                  type="button"
                  disabled={holdMinutes >= 60}
                  onClick={() => setHoldMinutes((prev) => Math.min(60, prev + 5))}
                  className="w-7 h-7 rounded-lg bg-[#151D2F] hover:bg-purple-600/30 border border-[#24324D] text-gray-200 flex items-center justify-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                  aria-label="Aumentar minutos de bloqueo"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {selectedFairId && (
              <div>
                <label className="block text-[11px] font-bold text-gray-400 mb-1">Estado</label>
                <select
                  value={fairStatus}
                  onChange={(e) =>
                    setFairStatus(e.target.value === 'closed' ? 'closed' : 'open')
                  }
                  className="w-full bg-[#0B0F19] border border-[#24324D] rounded-xl px-3 py-2 text-xs text-white"
                >
                  <option value="open">Abierta (acepta reservas)</option>
                  <option value="closed">Cerrada manualmente</option>
                </select>
              </div>
            )}
          </div>

          <div>
            <label className="block text-[11px] font-bold text-gray-400 mb-1">
              Descripción / Reglas del local / Datos cuenta bancaria
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ej: Incluye mesa 1.5m + 2 sillas + electricidad. Alias SIPAP: 4567890 (Banco Itaú)."
              className="w-full bg-[#0B0F19] border border-[#24324D] rounded-xl px-3.5 py-2 text-xs text-white"
            />
          </div>

          {/* Dates manager */}
          <div className="bg-[#0B0F19] border border-[#24324D] rounded-xl p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-gray-300">
                Días de la Feria ({dates.length}) — los días ya pasados se cierran automáticamente
              </span>
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  value={newDateInput}
                  onChange={(e) => setNewDateInput(e.target.value)}
                  className="bg-[#151D2F] border border-[#24324D] rounded-lg px-2.5 py-1.5 text-xs font-mono text-white"
                />
                <button
                  type="button"
                  onClick={handleAddDate}
                  className="px-3 py-1.5 bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/30 rounded-lg text-xs font-bold"
                >
                  + Agregar Día
                </button>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {dates.map((d) => {
                const isPast = d < todayIso;
                return (
                  <span
                    key={d}
                    className={`px-2.5 py-1 rounded-lg text-xs font-mono border inline-flex items-center gap-2 ${
                      isPast
                        ? 'bg-red-500/10 border-red-500/30 text-red-300'
                        : 'bg-[#151D2F] border-[#24324D] text-emerald-300'
                    }`}
                  >
                    <span>
                      {d} {isPast ? '(Cerrado / Ya pasó)' : ''}
                    </span>
                    {dates.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setDates((prev) => prev.filter((x) => x !== d))}
                        className="text-gray-400 hover:text-red-400"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </span>
                );
              })}
            </div>
          </div>
        </div>

        {/* 2. Matrix Builder */}
        <div className="bg-[#151D2F] border border-[#24324D] rounded-2xl p-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
                <Grid className="w-4 h-4 text-purple-400" />
                <span>2. Diseñador del Plano del Local ({gridRows}x{gridCols})</span>
              </h3>
              <p className="text-xs text-gray-400">
                Elegí el tamaño y tocá cada casillero para definir mesas, pasillos, entradas y salidas (podés poner 1 puerta Entrada/Salida o varias separadas).
              </p>
            </div>
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 text-xs shrink-0">
              <div className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span className="text-gray-400 font-bold">Filas</span>
                <div className="bg-[#0B0F19] border border-[#24324D] focus-within:border-purple-500/60 rounded-xl p-1 inline-flex items-center gap-1 transition-colors">
                  <button
                    type="button"
                    disabled={gridRows <= 1}
                    onClick={() => handleResizeGrid(gridRows - 1, gridCols)}
                    className="w-7 h-7 rounded-lg bg-[#151D2F] hover:bg-purple-600/30 border border-[#24324D] text-gray-200 flex items-center justify-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                    aria-label="Reducir filas"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={gridRows}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, '');
                      if (!digits) return;
                      handleResizeGrid(Number(digits), gridCols);
                    }}
                    className="w-8 bg-transparent text-center font-mono font-bold text-white focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={gridRows >= 15}
                    onClick={() => handleResizeGrid(gridRows + 1, gridCols)}
                    className="w-7 h-7 rounded-lg bg-[#151D2F] hover:bg-purple-600/30 border border-[#24324D] text-gray-200 flex items-center justify-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                    aria-label="Aumentar filas"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <span className="text-gray-500 font-bold px-0.5">×</span>
              <div className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span className="text-gray-400 font-bold">Cols</span>
                <div className="bg-[#0B0F19] border border-[#24324D] focus-within:border-purple-500/60 rounded-xl p-1 inline-flex items-center gap-1 transition-colors">
                  <button
                    type="button"
                    disabled={gridCols <= 1}
                    onClick={() => handleResizeGrid(gridRows, gridCols - 1)}
                    className="w-7 h-7 rounded-lg bg-[#151D2F] hover:bg-purple-600/30 border border-[#24324D] text-gray-200 flex items-center justify-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                    aria-label="Reducir columnas"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={gridCols}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, '');
                      if (!digits) return;
                      handleResizeGrid(gridRows, Number(digits));
                    }}
                    className="w-8 bg-transparent text-center font-mono font-bold text-white focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={gridCols >= 15}
                    onClick={() => handleResizeGrid(gridRows, gridCols + 1)}
                    className="w-7 h-7 rounded-lg bg-[#151D2F] hover:bg-purple-600/30 border border-[#24324D] text-gray-200 flex items-center justify-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                    aria-label="Aumentar columnas"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Paint Brush Bar */}
          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: 'stand', label: '🪑 Mesa Feriante', cls: 'border-emerald-500/40 text-emerald-300' },
                { id: 'entrance', label: '🚪 Entrada', cls: 'border-sky-500/40 text-sky-300' },
                { id: 'exit', label: '🚪 Salida', cls: 'border-amber-500/40 text-amber-300' },
                { id: 'entrance_exit', label: '🔄 Entrada y Salida', cls: 'border-indigo-500/40 text-indigo-300' },
                { id: 'aisle', label: '⬜ Pasillo / Vacío', cls: 'border-gray-600 text-gray-300' },
              ] as const
            ).map((tool) => (
              <button
                key={tool.id}
                type="button"
                onClick={() => setBrush(tool.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                  brush === tool.id
                    ? 'bg-purple-600 text-white border-purple-400 shadow'
                    : `bg-[#0B0F19] ${tool.cls} hover:bg-[#1A253C]`
                }`}
              >
                {tool.label}
              </button>
            ))}
          </div>

          {/* Grid Canvas */}
          <div className="overflow-x-auto pb-2">
            <div
              className="grid gap-1.5 min-w-[320px]"
              style={{ gridTemplateColumns: `repeat(${gridCols}, minmax(64px, 1fr))` }}
            >
              {cells.map((cell) => {
                const isSelected = cell.id === selectedCellId;
                const styleMap: Record<FairCellType, string> = {
                  stand: 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200 hover:bg-emerald-500/25',
                  entrance: 'bg-sky-500/15 border-sky-500/40 text-sky-300',
                  exit: 'bg-amber-500/15 border-amber-500/40 text-amber-300',
                  entrance_exit: 'bg-indigo-500/20 border-indigo-400/50 text-indigo-200',
                  aisle: 'bg-[#0B0F19]/40 border-[#1E293B] text-gray-600',
                };
                return (
                  <button
                    key={cell.id}
                    type="button"
                    onClick={() => handleCellClick(cell)}
                    className={`p-2 rounded-xl border text-center transition-all min-h-[58px] flex flex-col items-center justify-center ${
                      styleMap[cell.type]
                    } ${isSelected ? 'ring-2 ring-purple-400' : ''}`}
                  >
                    <span className="text-[11px] font-extrabold truncate max-w-full">
                      {cell.type === 'entrance' && <DoorOpen className="w-3.5 h-3.5 inline mr-0.5" />}
                      {cell.type === 'exit' && <DoorClosed className="w-3.5 h-3.5 inline mr-0.5" />}
                      {cell.label}
                    </span>
                    {cell.type === 'stand' && (
                      <span className="text-[9px] font-mono opacity-80">
                        Gs. {(cell.price || defaultStandPrice).toLocaleString('es-PY')}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {selectedCell && (
            <div className="bg-[#0B0F19] border border-purple-500/30 rounded-xl p-3 flex flex-wrap items-end gap-3 text-xs">
              <div>
                <label className="block text-[10px] text-gray-400 mb-1">
                  Nombre / Etiqueta ({selectedCell.id})
                </label>
                <input
                  type="text"
                  value={selectedCell.label}
                  onChange={(e) =>
                    setCells((prev) =>
                      prev.map((c) =>
                        c.id === selectedCell.id ? { ...c, label: e.target.value } : c,
                      ),
                    )
                  }
                  className="bg-[#151D2F] border border-[#24324D] rounded-lg px-2.5 py-1.5 text-white"
                />
              </div>
              {selectedCell.type === 'stand' && (
                <div>
                  <label className="block text-[10px] font-bold text-gray-400 mb-1">
                    Precio específico (Gs.)
                  </label>
                  <div className="bg-[#151D2F] border border-[#24324D] focus-within:border-purple-500/60 rounded-xl overflow-hidden flex items-center w-44 transition-colors">
                    <span className="bg-[#0B0F19] text-purple-300 border-r border-[#24324D] px-2.5 py-1.5 text-xs font-mono font-bold select-none">
                      Gs.
                    </span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={
                        (selectedCell.price ?? defaultStandPrice) > 0
                          ? Number(selectedCell.price ?? defaultStandPrice).toLocaleString('es-PY')
                          : ''
                      }
                      onChange={(e) => {
                        const raw = e.target.value.replace(/\D/g, '');
                        const nextPrice = raw ? Number(raw) : 0;
                        setCells((prev) =>
                          prev.map((c) =>
                            c.id === selectedCell.id
                              ? { ...c, price: nextPrice }
                              : c,
                          ),
                        );
                      }}
                      placeholder={defaultStandPrice.toLocaleString('es-PY')}
                      className="w-full bg-transparent px-2.5 py-1.5 text-xs font-mono text-white focus:outline-none"
                    />
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* 3. Categories & Highlighted Fair Vendors */}
        <div className="bg-[#151D2F] border border-[#24324D] rounded-2xl p-5 space-y-4">
          <div>
            <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
              <Layers className="w-4 h-4 text-amber-400" />
              <span>3. Categorías, Rubros y Quiénes van a Feriar</span>
            </h3>
            <p className="text-xs text-gray-400">
              Contale al público qué rubros habrá y quiénes participan (además los feriantes confirmados aparecen automáticamente).
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 bg-[#0B0F19] p-3 rounded-xl border border-[#24324D]">
            <input
              type="text"
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
              placeholder="Categoría (Ej: Gastronomía)"
              className="bg-[#151D2F] border border-[#24324D] rounded-lg px-3 py-2 text-xs text-white"
            />
            <input
              type="text"
              value={catDesc}
              onChange={(e) => setCatDesc(e.target.value)}
              placeholder="Qué tendrá ahí (Ej: Burgers, Café)"
              className="bg-[#151D2F] border border-[#24324D] rounded-lg px-3 py-2 text-xs text-white"
            />
            <input
              type="text"
              value={catVendors}
              onChange={(e) => setCatVendors(e.target.value)}
              placeholder="Quiénes ferian (opcional)"
              className="bg-[#151D2F] border border-[#24324D] rounded-lg px-3 py-2 text-xs text-white"
            />
            <button
              type="button"
              onClick={handleAddCategory}
              className="px-3 py-2 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 rounded-lg text-xs font-bold"
            >
              + Sumar Categoría
            </button>
          </div>

          {categories.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {categories.map((cat) => (
                <div
                  key={cat.id}
                  className="bg-[#0B0F19] border border-[#24324D] rounded-xl p-3 flex items-start justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="font-bold text-amber-300 flex items-center gap-1">
                      <Tag className="w-3.5 h-3.5" />
                      <span>{cat.name}</span>
                    </div>
                    {cat.description && <div className="text-gray-300 mt-0.5">{cat.description}</div>}
                    {cat.featuredVendors && (
                      <div className="text-gray-400 text-[11px] mt-0.5">
                        Feriantes: {cat.featuredVendors}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setCategories((prev) => prev.filter((c) => c.id !== cat.id))}
                    className="p-1 text-gray-500 hover:text-red-400"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="px-6 py-3 bg-emerald-500 hover:bg-emerald-400 text-gray-950 font-extrabold text-sm rounded-2xl inline-flex items-center gap-2 shadow-lg shadow-emerald-500/20 disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>
              {saving ? 'Guardando...' : selectedFairId ? 'Guardar Cambios de Feria' : 'Publicar Feria'}
            </span>
          </button>
        </div>
      </form>

      {/* 4. Reservations Management Table */}
      {selectedFairId && (
        <div className="bg-[#151D2F] border border-[#24324D] rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-emerald-400" />
              <h3 className="text-sm font-extrabold text-white">
                Reservas y Mesas ({reservations.length})
              </h3>
            </div>
            <button
              type="button"
              onClick={fetchReservations}
              disabled={loadingReservations}
              className="text-xs text-emerald-400 hover:underline flex items-center gap-1"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingReservations ? 'animate-spin' : ''}`} />
              <span>Actualizar</span>
            </button>
          </div>

          {reservations.length === 0 ? (
            <div className="text-xs text-gray-400 bg-[#0B0F19] border border-[#24324D] rounded-xl p-6 text-center">
              Aún no hay mesas bloqueadas ni confirmadas para esta feria.
            </div>
          ) : (
            <div className="space-y-2.5">
              {reservations.map((r) => (
                <div
                  key={r.id}
                  className="bg-[#0B0F19] border border-[#24324D] rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300 font-mono font-bold">
                        Mesa {r.cellLabel}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                          r.status === 'confirmed'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : r.status === 'hold'
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-gray-500/20 text-gray-400'
                        }`}
                      >
                        {r.status === 'confirmed'
                          ? 'Pagada SIPAP'
                          : r.status === 'hold'
                            ? 'En Espera (Hold)'
                            : r.status === 'expired'
                              ? 'Expirada'
                              : 'Cancelada'}
                      </span>
                      <span className="font-mono text-gray-400">
                        Días: {r.reservedDates.join(', ')}
                      </span>
                      <span className="font-mono text-emerald-400 font-bold">
                        Gs. {(r.reportedAmount || r.expectedAmount).toLocaleString('es-PY')}
                      </span>
                    </div>
                    <div className="text-gray-300">
                      Tienda/Feriante: <strong className="text-white">{r.brandName || '-'}</strong> • Tel:{' '}
                      <strong className="font-mono">{r.customerPhone || '-'}</strong> • Titular transf:{' '}
                      <strong className="text-amber-300">{r.payerName || '-'}</strong>
                    </div>
                    {(r.categoryName || r.productsDescription) && (
                      <div className="text-[11px] text-gray-400">
                        {r.categoryName ? `[${r.categoryName}] ` : ''}
                        {r.productsDescription || ''}
                      </div>
                    )}
                  </div>

                  {r.status !== 'cancelled' && r.status !== 'expired' && (
                    <div className="flex items-center gap-2 shrink-0">
                      {r.status === 'hold' && (
                        <button
                          type="button"
                          onClick={() => handleUpdateReservationStatus(r.id, 'confirmed')}
                          className="px-2.5 py-1.5 bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/30 rounded-lg font-bold inline-flex items-center gap-1"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Confirmar Manual</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleUpdateReservationStatus(r.id, 'cancelled')}
                        className="px-2.5 py-1.5 bg-red-500/15 hover:bg-red-500/25 text-red-300 border border-red-500/30 rounded-lg font-bold"
                      >
                        Liberar Mesa
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
