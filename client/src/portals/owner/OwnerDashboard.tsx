import { exportToCsv } from "../../utils/csv-export";
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useAuth } from '../../context/AuthContext';
import { requestWebhookSecret, sendTestWebhook } from '../../context/webhook-requests';
import { buildPersonalizedGasScript } from './personalized-gas-script';
import { OwnerCatalogAndSalesPanel } from './OwnerCatalogAndSalesPanel';
import { OwnerFairsPanel } from './OwnerFairsPanel';
import { Package, Receipt, Store, Plus, FileCode } from 'lucide-react';
import {
  TrendingUp,
  Users,
  Copy,
  Check,
  CreditCard,
  Building2,
  LogOut,
  Sparkles,
  ExternalLink,
  PlayCircle,
  Zap,
  RefreshCw,
  Clock,
  ShieldCheck,
  AlertCircle,
  AlertTriangle,
  Search,
  MessageCircle,
  ArrowRight,
  Radio,
  Loader2,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';

interface MetricTransfer {
  id: string;
  operationId: string;
  amount: number;
  payerName: string;
  payerBank?: string;
  status: string;
  claimedAt: string | null;
  operationDate: string;
}

interface CashierMember {
  id: string;
  userId: string;
  merchantId: string;
  role: 'MERCHANT_OWNER' | 'CASHIER';
  isActive: boolean;
  createdAt: string;
  user: {
    id: string;
    email: string;
    fullName: string;
    isSuperAdmin: boolean;
  };
}

interface MetricsData {
  totalCollectedToday: number;
  countValidatedToday: number;
  pendingUnclaimedCount: number;
  activeCashiersCount: number;
  recentTransfers: MetricTransfer[];
}

interface SubscriptionStatus {
  status: string;
  daysRemaining: number;
  isLifetime?: boolean;
  branchesCount?: number;
  freeBranchesLimit?: number;
  extraBranchesCount?: number;
  extraBranchesPyg?: number;
  monthlyAmountPyg?: number;
}

interface BranchPricingDto {
  basePyg: number;
  freeBranchesLimit: number;
  activeBranchesCount: number;
  extraBranchesCount: number;
  extraBranchesPyg: number;
  totalMonthlyPyg: number;
}

interface OwnerStoreSummary {
  tenantId: string;
  merchantName: string;
  slug: string;
  status: string;
  branchesCount: number;
  pricing: BranchPricingDto;
}

interface MerchantBranchDto {
  id: string;
  tenantId: string;
  name: string;
  branchCode: string;
  posCode: string;
  address: string | null;
}

export const OwnerDashboard: React.FC = () => {
  const { user, activeTenant, logout, token, switchTenant, availableMemberships, openTenantSelector } = useAuth();
  const [ownerSection, setOwnerSection] = useState<'overview' | 'inventory' | 'movements' | 'fairs'>('overview');
  const [isFairOrganizer, setIsFairOrganizer] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [showWebhookSecret, setShowWebhookSecret] = useState(false);
  const [scriptError, setScriptError] = useState<string | null>(null);
  // Cached secret is bound to the slug it was read for, so a tenant switch can
  // never surface the previous tenant's value.
  const [webhookSecret, setWebhookSecret] = useState<{ slug: string; secret: string } | null>(null);
  const [testStatus, setTestStatus] = useState<string | null>(null);
  const [metrics, setMetrics] = useState<MetricsData | null>(null);
  const [isLoadingMetrics, setIsLoadingMetrics] = useState(false);
  const [subscription, setSubscription] = useState<SubscriptionStatus | null>(null);

  const [payerName, setPayerName] = useState('');
  const [isSubmittingReport, setIsSubmittingReport] = useState(false);
  const [reportSuccess, setReportSuccess] = useState<string | null>(null);
  const [reportError, setReportError] = useState<string | null>(null);

  const [lastSyncTime, setLastSyncTime] = useState<Date>(new Date());
  
  // Cashier Team states
  const [cashiers, setCashiers] = useState<CashierMember[]>([]);
  const [isLoadingCashiers, setIsLoadingCashiers] = useState(false);
  const [showAddCashierModal, setShowAddCashierModal] = useState(false);
  const [cashierForm, setCashierForm] = useState({ fullName: '', email: '', password: '' });
  const [isSubmittingCashier, setIsSubmittingCashier] = useState(false);
  const [cashierModalError, setCashierModalError] = useState<string | null>(null);
  const [cashierModalSuccess, setCashierModalSuccess] = useState<string | null>(null);
  const [deletingCashierId, setDeletingCashierId] = useState<string | null>(null);
  
  // Validation environment states
  const [validationAmount, setValidationAmount] = useState('');
  const [validationPayerName, setValidationPayerName] = useState('');
  const [validationIsLoading, setValidationIsLoading] = useState(false);
  const [validationResult, setValidationResult] = useState<any>(null);
  const [validationCandidates, setValidationCandidates] = useState<any[]>([]);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [claimIsLoading, setClaimIsLoading] = useState(false);
  const [ownerRadarActive, setOwnerRadarActive] = useState(false);
  const [ownerRadarCountdown, setOwnerRadarCountdown] = useState(60);
  const ownerRadarTimerRef = useRef<NodeJS.Timeout | null>(null);
  const ownerCountdownTimerRef = useRef<NodeJS.Timeout | null>(null);
  const ownerSearchAbortRef = useRef(false);

  const stopOwnerRadar = () => {
    ownerSearchAbortRef.current = true;
    if (ownerRadarTimerRef.current) {
      clearInterval(ownerRadarTimerRef.current);
      ownerRadarTimerRef.current = null;
    }
    if (ownerCountdownTimerRef.current) {
      clearInterval(ownerCountdownTimerRef.current);
      ownerCountdownTimerRef.current = null;
    }
    setOwnerRadarActive(false);
    setValidationIsLoading(false);
  };

  useEffect(() => {
    return () => {
      stopOwnerRadar();
    };
  }, []);

  // Audit states
  const [auditSearch, setAuditSearch] = useState('');
  const [auditStatusFilter, setAuditStatusFilter] = useState<'ALL' | 'PENDING' | 'CLAIMED'>('ALL');

  // Multi-store & Branches states
  const [ownerStores, setOwnerStores] = useState<OwnerStoreSummary[]>([]);
  const [branches, setBranches] = useState<MerchantBranchDto[]>([]);
  const [branchPricing, setBranchPricing] = useState<BranchPricingDto | null>(null);
  const [showNewStoreModal, setShowNewStoreModal] = useState(false);
  const [newStoreName, setNewStoreName] = useState('');
  const [copyFactufyFromCurrent, setCopyFactufyFromCurrent] = useState(true);
  const [creatingStore, setCreatingStore] = useState(false);
  const [newStoreError, setNewStoreError] = useState<string | null>(null);
  const [newBranchName, setNewBranchName] = useState('');
  const [newBranchCode, setNewBranchCode] = useState('');
  const [newBranchPosCode, setNewBranchPosCode] = useState('001');
  const [creatingBranch, setCreatingBranch] = useState(false);
  const [branchError, setBranchError] = useState<string | null>(null);

  // SIFEN Electronic Invoicing onboarding request & status
  const [sifenStatus, setSifenStatus] = useState<{
    isEligible: boolean;
    request: {
      tenantId: string;
      ruc: string;
      dv: string;
      razonSocial: string;
      nombreFantasia?: string;
      tipoContribuyente: 1 | 2;
      timbrado: string;
      fechaInicioTimbrado?: string;
      establecimiento: string;
      puntoExpedicion: string;
      direccion?: string;
      telefono?: string;
      email?: string;
      actividadEconomicaCodigo?: string;
      actividadEconomicaDesc?: string;
      status: 'pending' | 'approved' | 'rejected';
      updatedAt?: string;
    } | null;
    config: {
      enabled: boolean;
      environment: 'test' | 'prod';
      ruc: string;
      dv: string;
      timbrado: string;
      razonSocial: string;
    } | null;
  } | null>(null);
  const [showSifenRequestModal, setShowSifenRequestModal] = useState(false);
  const [submittingSifenRequest, setSubmittingSifenRequest] = useState(false);
  const [sifenRequestError, setSifenRequestError] = useState<string | null>(null);
  const [sifenRequestSuccess, setSifenRequestSuccess] = useState<string | null>(null);
  const [sifenForm, setSifenForm] = useState({
    ruc: '',
    dv: '',
    razonSocial: '',
    nombreFantasia: '',
    tipoContribuyente: 2 as 1 | 2,
    timbrado: '',
    fechaInicioTimbrado: '2025-01-01',
    establecimiento: '001',
    puntoExpedicion: '001',
    direccion: '',
    telefono: '',
    email: '',
    actividadEconomicaCodigo: '47190',
    actividadEconomicaDesc: 'COMERCIO AL POR MENOR EN COMERCIOS NO ESPECIALIZADOS',
  });

  const tenantSlug = activeTenant?.tenantId || 'comercio';
  const activeWebhookSecret =
    webhookSecret && webhookSecret.slug === tenantSlug ? webhookSecret.secret : null;
  const hostUrl = window.location.origin;

  const whatsappSupportUrl = useMemo(() => {
    const merchantName = activeTenant?.merchantName || 'mi comercio';
    const text = `¡Hola Franco! Necesito una mano para configurar el script de Gmail en mi comercio (${merchantName}). ¿Me podrías guiar?`;
    return `https://wa.me/595981408944?text=${encodeURIComponent(text)}`;
  }, [activeTenant?.merchantName]);

  const fetchSub = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch('/api/v1/subscription/status', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setSubscription(data);
      }
    } catch(e) {}
  }, [token]);

  const fetchMetrics = useCallback(async () => {
    if (!token) return;
    setIsLoadingMetrics(true);
    try {
      const res = await fetch('/api/v1/merchant/metrics', {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      if (res.ok) {
        const data = await res.json();
        setMetrics(data);
      }
    } catch (err) {
      console.error('Failed to fetch real-time metrics', err);
    } finally {
      setIsLoadingMetrics(false);
      setLastSyncTime(new Date());
    }
  }, [token]);

  const fetchCashiers = useCallback(async () => {
    if (!token) return;
    setIsLoadingCashiers(true);
    try {
      const res = await fetch('/api/v1/merchant/cashiers', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setCashiers(data);
      }
    } catch (e) {
      console.error('Error fetching cashiers', e);
    } finally {
      setIsLoadingCashiers(false);
    }
  }, [token]);

  const handleAddCashier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    if (!cashierForm.fullName.trim() || !cashierForm.email.trim() || !cashierForm.password.trim()) {
      setCashierModalError('Completá todos los campos requeridos.');
      return;
    }
    if (cashierForm.password.trim().length < 6) {
      setCashierModalError('La contraseña debe tener al menos 6 caracteres.');
      return;
    }
    setIsSubmittingCashier(true);
    setCashierModalError(null);
    setCashierModalSuccess(null);
    try {
      const res = await fetch('/api/v1/merchant/cashiers', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          fullName: cashierForm.fullName.trim(),
          email: cashierForm.email.trim(),
          password: cashierForm.password.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || 'Error al crear cajero');
      }
      setCashierModalSuccess(`¡Cajero ${data.user?.fullName || cashierForm.fullName} creado y asignado con éxito!`);
      setCashierForm({ fullName: '', email: '', password: '' });
      fetchCashiers();
      setTimeout(() => {
        setShowAddCashierModal(false);
        setCashierModalSuccess(null);
      }, 1500);
    } catch (err: any) {
      setCashierModalError(err.message || 'Ocurrió un error al dar de alta el cajero.');
    } finally {
      setIsSubmittingCashier(false);
    }
  };

  const handleDeleteCashier = async (membershipId: string, name: string) => {
    if (!token) return;
    if (!window.confirm(`¿Estás seguro de que querés remover el acceso de cajero a ${name}?`)) {
      return;
    }
    setDeletingCashierId(membershipId);
    try {
      const res = await fetch(`/api/v1/merchant/cashiers/${membershipId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        fetchCashiers();
      }
    } catch (e) {
      console.error('Error deleting cashier', e);
    } finally {
      setDeletingCashierId(null);
    }
  };

  const fetchStores = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch('/api/v1/merchant/stores', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setOwnerStores(data.stores || []);
      }
    } catch {
      // ignore
    }
  }, [token]);

  const fetchBranches = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch('/api/v1/merchant/branches', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setBranches(data.branches || []);
        if (data.pricing) setBranchPricing(data.pricing);
      }
    } catch {
      // ignore
    }
  }, [token]);

  const fetchSifenRequest = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch('/api/v1/sifen/merchant/request', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const json = await res.json();
        const data = json?.data || null;
        setSifenStatus(data);
        if (data?.request) {
          setSifenForm({
            ruc: data.request.ruc || '',
            dv: data.request.dv || '',
            razonSocial: data.request.razonSocial || '',
            nombreFantasia: data.request.nombreFantasia || '',
            tipoContribuyente: data.request.tipoContribuyente === 1 ? 1 : 2,
            timbrado: data.request.timbrado || '',
            fechaInicioTimbrado: data.request.fechaInicioTimbrado || '2025-01-01',
            establecimiento: data.request.establecimiento || '001',
            puntoExpedicion: data.request.puntoExpedicion || '001',
            direccion: data.request.direccion || '',
            telefono: data.request.telefono || '',
            email: data.request.email || '',
            actividadEconomicaCodigo: data.request.actividadEconomicaCodigo || '47190',
            actividadEconomicaDesc:
              data.request.actividadEconomicaDesc ||
              'COMERCIO AL POR MENOR EN COMERCIOS NO ESPECIALIZADOS',
          });
        }
      }
    } catch {
      // ignore
    }
  }, [token]);

  const handleSubmitSifenRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setSubmittingSifenRequest(true);
    setSifenRequestError(null);
    setSifenRequestSuccess(null);
    try {
      const res = await fetch('/api/v1/sifen/merchant/request', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(sifenForm),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.message || 'No se pudo enviar la solicitud de facturación SIFEN.');
      }
      setSifenRequestSuccess(
        json?.message || 'Datos fiscales recibidos. El equipo revisará y activará Factufy para tu comercio.',
      );
      await fetchSifenRequest();
      setShowSifenRequestModal(false);
    } catch (err: any) {
      setSifenRequestError(err.message || 'Error al enviar la solicitud SIFEN.');
    } finally {
      setSubmittingSifenRequest(false);
    }
  };

  const fetchFairOrganizerStatus = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch('/api/v1/fairs/merchant/status', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setIsFairOrganizer(Boolean(data?.isFairOrganizer));
      } else {
        setIsFairOrganizer(false);
      }
    } catch {
      setIsFairOrganizer(false);
    }
  }, [token]);

  const fetchAllData = useCallback(() => {
    fetchMetrics();
    fetchSub();
    fetchCashiers();
    fetchStores();
    fetchBranches();
    fetchSifenRequest();
    fetchFairOrganizerStatus();
  }, [
    fetchMetrics,
    fetchSub,
    fetchCashiers,
    fetchStores,
    fetchBranches,
    fetchSifenRequest,
    fetchFairOrganizerStatus,
  ]);

  const handleCreateStore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !newStoreName.trim()) return;
    setCreatingStore(true);
    setNewStoreError(null);
    try {
      const res = await fetch('/api/v1/merchant/stores', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: newStoreName.trim(),
          copyFactufyFromCurrent,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || 'No se pudo crear el comercio.');
      }
      setShowNewStoreModal(false);
      setNewStoreName('');
      await fetchStores();
      if (data.tenantId) {
        await switchTenant(data.tenantId, 'MERCHANT_OWNER');
      }
    } catch (err: any) {
      setNewStoreError(err.message || 'Error al crear el comercio.');
    } finally {
      setCreatingStore(false);
    }
  };

  const handleCreateBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !newBranchName.trim()) return;
    setCreatingBranch(true);
    setBranchError(null);
    try {
      const res = await fetch('/api/v1/merchant/branches', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: newBranchName.trim(),
          branchCode: newBranchCode.trim() || undefined,
          posCode: newBranchPosCode.trim() || '001',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || 'No se pudo crear la sucursal.');
      }
      setNewBranchName('');
      setNewBranchCode('');
      setBranches(data.branches || []);
      if (data.pricing) setBranchPricing(data.pricing);
      await fetchSub();
      await fetchStores();
    } catch (err: any) {
      setBranchError(err.message || 'Error al agregar sucursal.');
    } finally {
      setCreatingBranch(false);
    }
  };

  const handleDeleteBranch = async (branchId: string) => {
    if (!token) return;
    const res = await fetch(`/api/v1/merchant/branches/${branchId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      const data = await res.json();
      setBranches(data.branches || []);
      if (data.pricing) setBranchPricing(data.pricing);
      await fetchSub();
      await fetchStores();
    }
  };

  useEffect(() => {
    fetchAllData();
    const interval = setInterval(fetchAllData, 30000);
    return () => clearInterval(interval);
  }, [fetchAllData]);

  // The real persisted webhook secret comes from the owner-authorized endpoint
  // for the active tenant. It is never derived from the tenant slug and never
  // written to localStorage.
  useEffect(() => {
    let cancelled = false;
    // Clear before every tenant/token refetch: no window where a stale value
    // could be read. The `cancelled` flag drops responses that arrive late.
    setWebhookSecret(null);
    setShowWebhookSecret(false);
    setScriptError(null);
    if (!token) {
      return;
    }
    requestWebhookSecret(token)
      .then((secret) => {
        if (!cancelled) setWebhookSecret({ slug: tenantSlug, secret });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : '';
        if (msg.includes('401') || msg.includes('403')) {
          setScriptError(
            'Tu sesión venció o fue reiniciada en el servidor. Cerrá sesión (arriba a la derecha) y volvé a ingresar para copiar el WEBHOOK_SECRET.',
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [token, tenantSlug]);

  // Personalized Google Apps Script with the merchant URL and slug already
  // injected. The generated source carries no secret: it reads WEBHOOK_SECRET
  // from the merchant's Script Properties at runtime, so the script copy and
  // the secret copy stay separate.
  const personalizedGasScript = buildPersonalizedGasScript(hostUrl, tenantSlug);

  const copyTextToClipboard = async (text: string): Promise<boolean> => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // Fall through to synchronous textarea + execCommand fallback
    }
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(textarea);
      return copied;
    } catch {
      return false;
    }
  };

  const handleCopyPersonalizedScript = () => {
    setScriptError(null);
    void copyTextToClipboard(personalizedGasScript);
    setCopiedScript(true);
    setTimeout(() => setCopiedScript(false), 3000);
  };

  // The persisted secret is a second, separate copy the owner pastes as the
  // `WEBHOOK_SECRET` Script Property. It is held in memory only for this copy
  // action: never in the generated script, never in localStorage, never logged.
  const handleCopyWebhookSecret = async () => {
    setScriptError(null);
    let secret = activeWebhookSecret;
    if (!secret) {
      try {
        secret = await requestWebhookSecret(token);
        setWebhookSecret({ slug: tenantSlug, secret });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : '';
        if (msg.includes('401') || msg.includes('403')) {
          setScriptError(
            'Tu sesión venció o fue reiniciada en el servidor. Cerrá sesión (arriba a la derecha) y volvé a ingresar para copiar el WEBHOOK_SECRET.',
          );
        } else {
          setScriptError(
            'No pudimos obtener el secreto web de tu comercio. Reintentá en unos segundos; si persiste, cerrá sesión y volvé a ingresar.',
          );
        }
        return;
      }
    }
    await copyTextToClipboard(secret);
    setShowWebhookSecret(true);
    setCopiedSecret(true);
    setTimeout(() => setCopiedSecret(false), 3000);
  };

  const handleReportPayment = async () => {
    if (!token || !payerName.trim()) return;
    setIsSubmittingReport(true);
    setReportSuccess(null);
    setReportError(null);
    try {
      const res = await fetch('/api/v1/subscription/report-payment', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ payerName })
      });
      if (res.ok) {
        setReportSuccess(`✅ Transferencia informada a nombre de '${payerName}'. Cuando Franco valide la recepción en su cuenta SIPAP, tu suscripción se renovará automáticamente por 30 días.`);
        setPayerName('');
      } else {
        const err = await res.json();
        setReportError(err.message || 'Error al informar el pago');
      }
    } catch (e) {
      setReportError('Error de red al informar el pago');
    } finally {
      setIsSubmittingReport(false);
    }
  };

  const handleSimulateTestPayment = async () => {
    setTestStatus('Enviando transferencia simulada de prueba...');

    if (!token) {
      setTestStatus('❌ Tu sesión no está activa. Volvé a iniciar sesión para enviar la prueba.');
      return;
    }

    const text = `A continuación el detalle de la operación:
Nro. de operación: TEST-${Date.now().toString().slice(-6)}
Fecha y hora de operación: Hoy ${new Date().toLocaleTimeString()}
Cliente Pagador: CLIENTE DE PRUEBA
Moneda y Monto: PYG 25,000
Nro. comprobante: COMP-TEST
Concepto de la Transferencia: /PRUEBA SISTEMA/
Estado: Transferencia acreditada en cuenta`;

    try {
      // The helper reads the persisted secret with this credential and posts
      // it verbatim. It rejects on a missing secret, a non-2xx webhook
      // response, or a network failure — so success is only reported when the
      // webhook actually accepted the transfer.
      await sendTestWebhook(token, tenantSlug, text);
      setTestStatus('✅ ¡Transferencia de Gs. 25.000 recibida con éxito! Ya podés verla en la pantalla de cobro del Cajero.');
      await fetchMetrics();
    } catch {
      setTestStatus('❌ No pudimos enviar la transferencia de prueba. Revisá tu conexión y reintentá en unos segundos.');
    }
  };

  const checkOwnerTransfer = async (cleanAmount: number, payerFilter?: string): Promise<{ status: 'match' | 'not_found'; matches: any[] }> => {
    try {
      const res = await fetch('/api/v1/cashier/transfers/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ amount: cleanAmount, payerFilter: payerFilter || undefined })
      });
      if (res.ok) {
        const data = await res.json();
        if (data.found && data.transfers && data.transfers.length > 0) {
          setValidationError(null);
          return { status: 'match', matches: data.transfers };
        }
      }
      return { status: 'not_found', matches: [] };
    } catch {
      return { status: 'not_found', matches: [] };
    }
  };

  // Single match shows the detail card directly; multiple matches render a
  // selectable list — the owner picks one, and only that id can be claimed.
  const applyOwnerMatches = (matches: any[]) => {
    if (matches.length === 1) {
      setValidationResult(matches[0]);
      setValidationCandidates([]);
    } else {
      setValidationResult(null);
      setValidationCandidates(matches);
    }
  };

  const handleVerifyTransfer = async () => {
    if (!token || !validationAmount) return;
    const cleanAmount = Number(validationAmount.toString().replace(/[^0-9]/g, ''));
    if (!cleanAmount || isNaN(cleanAmount)) return;

    const payerFilter = validationPayerName.trim() || undefined;

    stopOwnerRadar();

    setValidationIsLoading(true);
    setValidationResult(null);
    setValidationCandidates([]);
    setValidationError(null);

    // 1. Intento inicial
    const initial = await checkOwnerTransfer(cleanAmount, payerFilter);
    setValidationIsLoading(false);

    if (initial.status === 'match') {
      applyOwnerMatches(initial.matches);
      return;
    }

    // 2. Si no entró todavía, encendemos el Auto-Radar por 60 segundos
    setOwnerRadarActive(true);
    setOwnerRadarCountdown(60);
    ownerSearchAbortRef.current = false;

    let secondsLeft = 60;

    ownerCountdownTimerRef.current = setInterval(() => {
      secondsLeft -= 1;
      setOwnerRadarCountdown(secondsLeft);
      if (secondsLeft <= 0) {
        stopOwnerRadar();
        setValidationError('Tiempo de espera agotado (60s). No se detectó ninguna transferencia pendiente con ese monto.');
      }
    }, 1000);

    ownerRadarTimerRef.current = setInterval(async () => {
      if (ownerSearchAbortRef.current) return;
      const poll = await checkOwnerTransfer(cleanAmount, payerFilter);
      if (poll.status === 'match') {
        stopOwnerRadar();
        applyOwnerMatches(poll.matches);
      }
    }, 3000);
  };

  const handleClaimTransfer = async () => {
    if (!token || !validationResult) return;
    stopOwnerRadar();
    setValidationCandidates([]);
    setClaimIsLoading(true);
    try {
      const res = await fetch('/api/v1/cashier/transfers/claim', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ transferId: validationResult.id || validationResult.operationId })
      });
      if (res.ok) {
        setValidationResult({ ...validationResult, status: 'claimed' });
        fetchAllData();
      } else {
        alert('Error al registrar cobro');
      }
    } catch (e) {
      alert('Error de conexión');
    } finally {
      setClaimIsLoading(false);
    }
  };

  const filteredTransfers = useMemo(() => {
    if (!metrics?.recentTransfers) return [];
    return metrics.recentTransfers.filter(tr => {
      const matchesSearch = auditSearch === '' || 
        tr.operationId.toLowerCase().includes(auditSearch.toLowerCase()) || 
        tr.payerName.toLowerCase().includes(auditSearch.toLowerCase());
      const matchesStatus = auditStatusFilter === 'ALL' || 
        (auditStatusFilter === 'PENDING' && tr.status !== 'claimed') || 
        (auditStatusFilter === 'CLAIMED' && tr.status === 'claimed');
      return matchesSearch && matchesStatus;
    });
  }, [metrics?.recentTransfers, auditSearch, auditStatusFilter]);

  const claimedCount = metrics?.recentTransfers?.filter(t => t.status === 'claimed').length || 0;
  const pendingCount = metrics?.recentTransfers?.filter(t => t.status !== 'claimed').length || 0;
  const totalCount = metrics?.recentTransfers?.length || 0;

  return (
    <div className="min-h-screen bg-[#0B0F19] text-gray-100 flex flex-col">
      {/* Top Bar */}
      <header className="border-b border-[#24324D] bg-[#151D2F] px-3 sm:px-6 py-2.5 sm:py-3.5 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center space-x-2.5 sm:space-x-3 min-w-0">
          <div className="p-2 bg-emerald-500/10 text-emerald-400 rounded-xl shrink-0">
            <Building2 className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <div className="min-w-0">
            <div className="font-bold text-white flex items-center gap-1.5 min-w-0">
              <span className="text-sm sm:text-base font-extrabold truncate max-w-[130px] xs:max-w-[190px] sm:max-w-xs">
                {activeTenant?.merchantName || 'Mi Comercio'}
              </span>
              <span className="text-[10px] text-gray-400 font-normal hidden sm:inline">— Panel Dueño</span>
              <div className="flex items-center gap-1 px-1.5 sm:px-2 py-0.5 bg-[#0B0F19] rounded-full border border-[#24324D] shrink-0">
                <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></div>
                <span className="text-[9px] text-emerald-400 font-medium hidden xs:inline">En vivo</span>
              </div>
            </div>
            <div className="flex items-center gap-1.5 sm:gap-3 text-[11px] text-gray-400 mt-0.5 min-w-0">
              <span className="truncate max-w-[120px] xs:max-w-[180px] sm:max-w-none">Dueño: {user?.fullName}</span>
              <span className="text-gray-600 hidden sm:inline">•</span>
              <span className="text-[10px] text-gray-500 font-mono hidden md:inline">
                Sinc: {lastSyncTime.toLocaleTimeString()}
              </span>
              <button
                onClick={() => fetchAllData()}
                className="flex items-center gap-1 px-1.5 py-0.5 bg-[#24324D] hover:bg-[#2d3f63] text-gray-300 rounded text-[10px] transition-colors shrink-0"
                title="Sincronizar ahora"
                disabled={isLoadingMetrics}
              >
                <RefreshCw className={`w-3 h-3 ${isLoadingMetrics ? 'animate-spin text-emerald-400' : ''}`} />
                <span className="hidden sm:inline">Sincronizar</span>
              </button>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
          <button
            onClick={() => switchTenant(activeTenant?.tenantId || '', 'CASHIER')}
            className="flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-gray-950 rounded-xl text-xs font-bold transition-all shadow-md shadow-emerald-500/10 shrink-0"
            title="Abrir la terminal de cobro rápido para cajero"
          >
            <span>Ir a Caja</span>
            <ArrowRight className="w-3.5 h-3.5 hidden xs:inline" />
          </button>

          {availableMemberships.length > 1 && (
            <button
              onClick={openTenantSelector}
              className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 bg-[#24324D] hover:bg-[#2d3f63] text-gray-300 rounded-xl text-xs font-semibold transition-colors border border-gray-600/30 shrink-0"
              title="Cambiar de sucursal o rol"
            >
              <Building2 className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden md:inline">Sucursales</span>
            </button>
          )}

          <button
            onClick={logout}
            className="p-1.5 sm:p-2 text-gray-400 hover:text-red-400 rounded-lg hover:bg-[#0B0F19] transition-colors shrink-0"
            title="Cerrar sesión"
          >
            <LogOut className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
        </div>
      </header>

            {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
        {/* Multi-Store Owner Tabs Bar */}
        <div className="bg-[#151D2F] border border-[#24324D] rounded-2xl p-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {(ownerStores.length > 0
              ? ownerStores
              : [
                  {
                    tenantId: activeTenant?.tenantId || 'comercio',
                    merchantName: activeTenant?.merchantName || 'Mi Comercio',
                    slug: activeTenant?.tenantId || 'comercio',
                    status: 'active',
                    branchesCount: branches.length,
                    pricing: branchPricing || {
                      basePyg: 150000,
                      freeBranchesLimit: 5,
                      activeBranchesCount: branches.length,
                      extraBranchesCount: 0,
                      extraBranchesPyg: 0,
                      totalMonthlyPyg: 150000,
                    },
                  },
                ]
            ).map((st) => {
              const isSelected = st.tenantId === activeTenant?.tenantId;
              return (
                <button
                  key={st.tenantId}
                  type="button"
                  onClick={() => {
                    if (!isSelected) {
                      switchTenant(st.tenantId, 'MERCHANT_OWNER');
                    }
                  }}
                  className={`px-3.5 py-2 rounded-xl text-xs font-extrabold transition-all flex items-center gap-2 border ${
                    isSelected
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/50 shadow-sm'
                      : 'bg-[#0B0F19] text-gray-400 hover:text-white border-[#24324D]'
                  }`}
                >
                  <Store className="w-3.5 h-3.5" />
                  <span>{st.merchantName}</span>
                  <span className="text-[10px] font-mono opacity-75">
                    ({st.branchesCount} suc.)
                  </span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => {
              setNewStoreError(null);
              setShowNewStoreModal(true);
            }}
            className="px-3.5 py-2 rounded-xl text-xs font-extrabold bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-300 border border-indigo-500/40 flex items-center gap-1.5 transition-all"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>+ Nuevo Comercio (Gs. 150.000/mes)</span>
          </button>
        </div>

        {/* Owner Navigation Tabs */}
        <div className="flex flex-wrap items-center gap-2 bg-[#151D2F] border border-[#24324D] p-2 rounded-2xl">
          <button
            type="button"
            onClick={() => setOwnerSection('overview')}
            className={`flex-1 sm:flex-none px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold transition-all flex items-center justify-center gap-2 ${
              ownerSection === 'overview'
                ? 'bg-emerald-500 text-gray-950 shadow-lg shadow-emerald-500/20'
                : 'text-gray-300 hover:text-white bg-[#0B0F19]/60'
            }`}
          >
            <TrendingUp className="w-4 h-4" />
            <span>Resumen y Caja SIPAP</span>
          </button>
          <button
            type="button"
            onClick={() => setOwnerSection('inventory')}
            className={`flex-1 sm:flex-none px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold transition-all flex items-center justify-center gap-2 ${
              ownerSection === 'inventory'
                ? 'bg-emerald-500 text-gray-950 shadow-lg shadow-emerald-500/20'
                : 'text-gray-300 hover:text-white bg-[#0B0F19]/60'
            }`}
          >
            <Package className="w-4 h-4" />
            <span>Inventario, Servicios y Catálogo Web</span>
          </button>
          <button
            type="button"
            onClick={() => setOwnerSection('movements')}
            className={`flex-1 sm:flex-none px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold transition-all flex items-center justify-center gap-2 ${
              ownerSection === 'movements'
                ? 'bg-emerald-500 text-gray-950 shadow-lg shadow-emerald-500/20'
                : 'text-gray-300 hover:text-white bg-[#0B0F19]/60'
            }`}
          >
            <Receipt className="w-4 h-4" />
            <span>Movimientos y Ventas</span>
          </button>
          {isFairOrganizer && (
            <button
              type="button"
              onClick={() => setOwnerSection('fairs')}
              className={`flex-1 sm:flex-none px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold transition-all flex items-center justify-center gap-2 ${
                ownerSection === 'fairs'
                  ? 'bg-purple-600 text-white shadow-lg shadow-purple-500/20'
                  : 'text-purple-200 hover:text-white bg-purple-950/30 border border-purple-500/30'
              }`}
            >
              <Sparkles className="w-4 h-4" />
              <span>Mis Ferias</span>
            </button>
          )}
        </div>

        {ownerSection === 'fairs' && isFairOrganizer ? (
          <OwnerFairsPanel token={token} />
        ) : ownerSection !== 'overview' ? (
          <OwnerCatalogAndSalesPanel
            token={token}
            tenantSlug={activeTenant?.tenantId || 'mi-comercio'}
            activeSubTab={ownerSection === 'inventory' ? 'inventory' : 'movements'}
          />
        ) : (
        <>
        {/* Metric Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="bg-[#151D2F] border border-[#24324D] rounded-2xl p-6 shadow-xl">
            <div className="flex items-center justify-between text-gray-400 mb-3">
              <span className="text-xs uppercase font-extrabold tracking-wider">Total Cobrado Hoy</span>
              <TrendingUp className="w-5 h-5 text-emerald-400" />
            </div>
            <div className="text-3xl font-mono font-extrabold text-white">
              {metrics ? `Gs. ${metrics.totalCollectedToday.toLocaleString('es-PY')}` : 'Gs. 0'}
            </div>
            <div className="text-xs text-emerald-400 font-semibold mt-2">
              +{metrics?.countValidatedToday ?? 0} transferencias validadas hoy
            </div>
          </div>

          <div className="bg-[#151D2F] border border-[#24324D] rounded-2xl p-6 shadow-xl">
            <div className="flex items-center justify-between text-gray-400 mb-3">
              <span className="text-xs uppercase font-extrabold tracking-wider">Caja & Cajeros</span>
              <Users className="w-5 h-5 text-indigo-400" />
            </div>
            <div className="text-3xl font-mono font-extrabold text-white">
              {metrics?.activeCashiersCount ?? 1} {metrics?.activeCashiersCount === 1 ? 'Cajero' : 'Cajeros'}
            </div>
            <div className="text-xs text-indigo-400 mt-2 font-medium">
              {metrics?.pendingUnclaimedCount ? `${metrics.pendingUnclaimedCount} pago(s) en espera de cobro` : 'Sin cobros pendientes'}
            </div>
          </div>

          <div className={`bg-[#151D2F] border rounded-2xl p-6 shadow-xl ${subscription?.isLifetime ? 'border-purple-500/40 bg-purple-950/10' : subscription?.status === 'past_due' || subscription?.status === 'cancelled' ? 'border-red-500/50 bg-red-900/10' : 'border-[#24324D]'}`}>
            <div className="flex items-center justify-between text-gray-400 mb-3">
              <span className="text-xs uppercase font-extrabold tracking-wider">{subscription?.isLifetime ? 'Plan & Licencia' : 'Próxima Facturación'}</span>
              <CreditCard className={`w-5 h-5 ${subscription?.isLifetime ? 'text-purple-400' : 'text-amber-400'}`} />
            </div>
            <div className="text-3xl font-mono font-extrabold text-white">
              {subscription?.isLifetime
                ? 'Gs. 0'
                : `Gs. ${(subscription?.monthlyAmountPyg ?? branchPricing?.totalMonthlyPyg ?? 150000).toLocaleString('es-PY')}`}
            </div>
            {(subscription?.extraBranchesCount || branchPricing?.extraBranchesCount || 0) > 0 && !subscription?.isLifetime && (
              <div className="text-[11px] text-amber-300 font-mono mt-1">
                Base Gs. 150.000 + {subscription?.extraBranchesCount ?? branchPricing?.extraBranchesCount} sucursal(es) extra × Gs. 50.000
              </div>
            )}
            <div className="text-xs mt-2 space-y-1">
              {subscription ? (
                <>
                  <div>
                    {subscription.isLifetime && (
                      <span className="text-purple-300 font-bold bg-purple-500/10 border border-purple-500/30 px-2.5 py-0.5 rounded-md inline-block">
                        ✨ Plan Bonificado Permanente (Cortesía)
                      </span>
                    )}
                    {!subscription.isLifetime && subscription.status === 'trial' && <span className="text-blue-400 font-semibold">Trial (Faltan {subscription.daysRemaining} días)</span>}
                    {!subscription.isLifetime && subscription.status === 'active' && <span className="text-emerald-400 font-semibold">Activo (Vence en {subscription.daysRemaining} días)</span>}
                    {!subscription.isLifetime && (subscription.status === 'past_due' || subscription.status === 'cancelled') && <span className="text-red-400 font-bold">Vencido</span>}
                  </div>
                  {subscription.isLifetime ? (
                    <div className="text-gray-300 mt-3 text-[11px] leading-relaxed">
                      Este comercio cuenta con acceso completo y gratuito de por vida otorgado por la administración. No requiere realizar pagos ni transferencias.
                    </div>
                  ) : (
                    <div className={subscription.status === 'past_due' || subscription.status === 'cancelled' ? 'text-red-300 font-medium mt-3' : 'text-gray-400 mt-3'}>
                      <div className="font-semibold mb-1.5 text-white/80">Datos para Transferencia:</div>
                      <div className="grid grid-cols-1 gap-1 text-[11px]">
                        <div>Alias: <span className="text-white font-mono font-bold">5644334</span></div>
                        <div>Titular: <span className="text-white font-bold">Franco Girala</span></div>
                        <div>
                          Monto Mensual:{' '}
                          <span className="text-emerald-400 font-mono font-bold">
                            Gs. {(subscription?.monthlyAmountPyg ?? branchPricing?.totalMonthlyPyg ?? 150000).toLocaleString('es-PY')}
                          </span>
                        </div>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="text-gray-400">Cargando estado...</div>
              )}
            </div>
          </div>
        </div>

        {/* Informar Pago de Suscripción Card (Solo si no es plan bonificado) */}
        {!subscription?.isLifetime && (
          <div className="bg-[#151D2F] border border-[#24324D] rounded-2xl p-6 shadow-xl">
            <div className="flex items-center space-x-2 mb-4">
              <Check className="w-5 h-5 text-emerald-400" />
              <h2 className="text-lg font-bold text-white">Informar Pago de Suscripción</h2>
            </div>
            <div className="space-y-4 max-w-xl">
              <div>
                <label className="block text-xs font-bold text-gray-400 mb-1">
                  ¿Quién realizó la transferencia?
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={payerName}
                    onChange={(e) => setPayerName(e.target.value)}
                    placeholder="Ej: Franco Galeano o Distribuidora SRL"
                    className="w-full sm:flex-1 bg-[#0B0F19] border border-[#24324D] rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500 transition-colors"
                  />
                  <button
                    onClick={() => setPayerName(user?.fullName || 'Dueño')}
                    className="w-full sm:w-auto px-3 py-2 bg-[#24324D] hover:bg-[#2d3f63] text-gray-300 text-xs rounded-xl transition-colors whitespace-nowrap"
                  >
                    Fui yo ({user?.fullName || 'Dueño'})
                  </button>
                </div>
              </div>
              <button
                onClick={handleReportPayment}
                disabled={isSubmittingReport || !payerName.trim()}
                className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-gray-950 font-bold text-xs rounded-xl transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isSubmittingReport ? 'Notificando...' : 'Notificar Transferencia'}
              </button>

              {reportSuccess && (
                <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-xl text-emerald-400 text-xs">
                  {reportSuccess}
                </div>
              )}
              {reportError && (
                <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-red-400 text-xs">
                  {reportError}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Ambiente de Validación en Tiempo Real */}
        <div className="bg-[#151D2F] border border-[#24324D] rounded-2xl p-6 shadow-xl space-y-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <Search className="w-5 h-5 text-indigo-400" />
              <h2 className="text-lg font-bold text-white">Ambiente de Validación en Tiempo Real (Cotejo de Transferencias)</h2>
            </div>
          </div>
          <div className="bg-[#0B0F19] rounded-xl p-6 border border-[#24324D]">
            <div className="flex flex-col sm:flex-row gap-3 mb-4">
              <div className="flex-1">
                <label className="block text-xs font-bold text-gray-400 mb-1">Monto (Gs.)</label>
                <input
                  type="number"
                  value={validationAmount}
                  onChange={(e) => setValidationAmount(e.target.value)}
                  placeholder="Ej: 26000"
                  className="w-full bg-[#151D2F] border border-[#24324D] rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-500 transition-colors"
                />
              </div>
              <div className="flex-1">
                <label className="block text-xs font-bold text-gray-400 mb-1">Nombre del Pagador o Referencia SIPAP (Opcional)</label>
                <input
                  type="text"
                  value={validationPayerName}
                  onChange={(e) => setValidationPayerName(e.target.value)}
                  placeholder="Ej: Alejandra Chena o nro. de operación"
                  className="w-full bg-[#151D2F] border border-[#24324D] rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-500 transition-colors"
                />
              </div>
            </div>
            <button
              onClick={handleVerifyTransfer}
              disabled={validationIsLoading || ownerRadarActive || !validationAmount}
              className="w-full sm:w-auto px-4 py-2.5 bg-indigo-500 hover:bg-indigo-400 text-white font-bold text-xs rounded-xl transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center space-x-2 shadow-lg shadow-indigo-500/20"
            >
              {ownerRadarActive ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-white" />
                  <span>Radar Buscando ({ownerRadarCountdown}s)...</span>
                </>
              ) : (
                <>
                  <Search className="w-4 h-4" />
                  <span>{validationIsLoading ? 'Buscando...' : '🔍 Verificar Transferencia (60s)'}</span>
                </>
              )}
            </button>

            {/* Radar Card in Owner Dashboard */}
            {ownerRadarActive && (
              <div className="mt-4 p-4 bg-indigo-950/40 border border-indigo-500/40 rounded-xl space-y-3 animate-fade-in">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-3">
                    <div className="relative">
                      <div className="w-9 h-9 rounded-xl bg-indigo-500/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
                        <Radio className="w-5 h-5 animate-pulse text-indigo-400" />
                      </div>
                      <span className="absolute -top-1 -right-1 flex h-3 w-3">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-indigo-400 opacity-75"></span>
                        <span className="relative inline-flex rounded-full h-3 w-3 bg-indigo-500"></span>
                      </span>
                    </div>
                    <div>
                      <div className="text-xs font-bold text-indigo-300">
                        Radar Activo — Esperando Acreditación
                      </div>
                      <div className="text-xs text-gray-300">
                        Consultando la base de datos cada 3s para Gs. {Number(validationAmount || 0).toLocaleString('es-PY')}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center space-x-3">
                    <span className="text-xl font-mono font-bold text-indigo-400">{ownerRadarCountdown}s</span>
                    <button
                      type="button"
                      onClick={stopOwnerRadar}
                      className="px-2.5 py-1 text-xs text-gray-400 hover:text-white bg-[#151D2F] hover:bg-[#24324D] rounded-lg border border-[#24324D] transition-colors"
                    >
                      Cancelar
                    </button>
                  </div>
                </div>

                {/* Progress bar */}
                <div className="w-full bg-[#151D2F] rounded-full h-1.5 overflow-hidden border border-[#24324D]">
                  <div
                    className="bg-indigo-500 h-1.5 rounded-full transition-all duration-1000 ease-linear"
                    style={{ width: `${(ownerRadarCountdown / 60) * 100}%` }}
                  ></div>
                </div>
              </div>
            )}

            {validationError && (
              <div className="mt-4 p-4 bg-red-900/20 border border-red-500/30 rounded-xl flex items-start justify-between space-x-3">
                <div className="flex items-start space-x-3">
                  <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
                  <p className="text-red-400 text-sm">{validationError}</p>
                </div>
                <button
                  type="button"
                  onClick={handleVerifyTransfer}
                  className="px-3 py-1 bg-red-500/10 hover:bg-red-500/20 text-red-300 border border-red-500/30 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
                >
                  Reintentar (60s)
                </button>
              </div>
            )}

            {validationCandidates.length > 0 && (
              <div className="mt-4 p-4 bg-indigo-950/30 border border-indigo-500/40 rounded-xl space-y-3">
                <div className="text-xs font-bold text-indigo-300">
                  Múltiples transferencias con el mismo monto — seleccioná una:
                </div>
                <div className="space-y-2">
                  {validationCandidates.map((candidate: any) => (
                    <button
                      key={candidate.id}
                      type="button"
                      onClick={() => {
                        setValidationResult(candidate);
                        setValidationCandidates([]);
                      }}
                      className="w-full text-left bg-[#151D2F] border border-[#24324D] hover:border-indigo-400 rounded-xl p-3 transition-colors"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="font-semibold text-white text-sm truncate">{candidate.payerName}</span>
                        <span className="font-mono font-bold text-emerald-400 text-sm shrink-0">
                          Gs. {candidate.amount?.toLocaleString('es-PY')}
                        </span>
                      </div>
                      <div className="text-xs text-gray-400 mt-1 font-mono">
                        {candidate.payerBank || 'SIPAP'} · Op. {candidate.operationId}
                        {candidate.receiptNumber ? ` · Comp. ${candidate.receiptNumber}` : ''} · {candidate.operationDate}
                      </div>
                      {candidate.concept && (
                        <div className="text-xs text-gray-500 mt-1 truncate">{candidate.concept}</div>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {validationResult && (
              <div className="mt-4 p-4 bg-emerald-900/20 border border-emerald-500/30 rounded-xl space-y-4">
                <div className="flex items-start space-x-3">
                  <Check className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-emerald-400 font-bold text-sm mb-2">¡Transferencia Encontrada!</h3>
                    <div className="grid grid-cols-2 gap-4 text-xs">
                      <div>
                        <span className="text-gray-400 block mb-1">Operación ID</span>
                        <span className="text-white font-mono">{validationResult.operationId}</span>
                      </div>
                      <div>
                        <span className="text-gray-400 block mb-1">Comprobante</span>
                        <span className="text-white font-mono">{validationResult.receiptNumber || '—'}</span>
                      </div>
                      <div>
                        <span className="text-gray-400 block mb-1">Pagador</span>
                        <span className="text-white font-semibold">{validationResult.payerName}</span>
                      </div>
                      <div>
                        <span className="text-gray-400 block mb-1">Banco</span>
                        <span className="text-white">{validationResult.payerBank || 'SIPAP'}</span>
                      </div>
                      <div>
                        <span className="text-gray-400 block mb-1">Monto</span>
                        <span className="text-white font-mono font-bold text-emerald-400">
                          Gs. {validationResult.amount?.toLocaleString('es-PY')}
                        </span>
                      </div>
                      <div>
                        <span className="text-gray-400 block mb-1">Fecha de Operación</span>
                        <span className="text-white font-mono">{validationResult.operationDate}</span>
                      </div>
                      <div>
                        <span className="text-gray-400 block mb-1">Recibida</span>
                        <span className="text-white font-mono">
                          {validationResult.createdAt ? new Date(validationResult.createdAt).toLocaleTimeString() : '—'}
                        </span>
                      </div>
                      {validationResult.concept && (
                        <div className="col-span-2">
                          <span className="text-gray-400 block mb-1">Concepto</span>
                          <span className="text-white">{validationResult.concept}</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
                
                {validationResult.status !== 'claimed' ? (
                  <button
                    onClick={handleClaimTransfer}
                    disabled={claimIsLoading}
                    className="w-full py-2 bg-emerald-500 hover:bg-emerald-400 text-gray-950 font-bold text-xs rounded-xl transition-colors disabled:opacity-50"
                  >
                    {claimIsLoading ? 'Registrando...' : '✓ Registrar Cobro en Caja'}
                  </button>
                ) : (
                  <div className="w-full py-2 bg-[#24324D] text-gray-300 font-bold text-xs rounded-xl text-center">
                    Transferencia ya cobrada
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* 1-Click Interactive Google Connection Wizard */}
        <div className="bg-[#151D2F] border-2 border-emerald-500/40 rounded-3xl p-8 shadow-2xl space-y-6">
          <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
            <div className="flex items-center space-x-3">
              <div className="p-3 bg-emerald-500/20 text-emerald-400 rounded-2xl">
                <Zap className="w-7 h-7" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-white">
                  Conexión con tu Gmail en 3 Minutos (Sin Costo de Auditoría)
                </h2>
                <p className="text-xs text-gray-400 mt-0.5">
                  Son dos copias separadas: el script (sin secretos) y el secreto web, que se guarda como
                  Propiedad del Script. Copiás, pegás y activás.
                </p>
                <p className="text-[11px] text-amber-300 mt-1.5 leading-relaxed">
                  Nota operativa: el secreto web nunca viaja dentro del código. Si tu script dejó de recibir
                  transferencias, copiá de nuevo el secreto desde este panel y actualizalo en las Propiedades
                  del Script de Apps Script; el código solo hace falta reemplazarlo si cambió tu URL o tu slug.
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row w-full sm:w-auto gap-2">
              <button
                onClick={handleCopyPersonalizedScript}
                className="w-full sm:w-auto px-5 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-gray-950 font-bold text-xs rounded-xl shadow-lg shadow-emerald-500/20 flex items-center justify-center space-x-2 transition-all"
              >
                {copiedScript ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{copiedScript ? '¡Script Copiado al Portapapeles!' : '1. Copiar Mi Script Personalizado'}</span>
              </button>

              <button
                onClick={handleCopyWebhookSecret}
                title="Copiar el secreto WEBHOOK_SECRET para pegarlo como Propiedad del Script"
                className="w-full sm:w-auto px-5 py-2.5 bg-[#0B0F19] hover:bg-[#1A253C] border border-amber-500/40 hover:border-amber-400/60 text-amber-300 font-bold text-xs rounded-xl flex items-center justify-center space-x-2 transition-all"
              >
                {copiedSecret ? <Check className="w-4 h-4" /> : <ShieldCheck className="w-4 h-4" />}
                <span>{copiedSecret ? '¡Secreto Copiado al Portapapeles!' : '2. Copiar Secreto WEBHOOK_SECRET'}</span>
              </button>

              <a
                href="https://script.new"
                target="_blank"
                rel="noreferrer"
                className="w-full sm:w-auto px-5 py-2.5 bg-[#0B0F19] hover:bg-[#1A253C] border border-[#24324D] hover:border-emerald-500/40 text-white font-bold text-xs rounded-xl flex items-center justify-center space-x-2 transition-all"
              >
                <span>3. Abrir Google Apps Script</span>
                <ExternalLink className="w-4 h-4 text-emerald-400" />
              </a>

              <a
                href={whatsappSupportUrl}
                target="_blank"
                rel="noreferrer"
                className="w-full sm:w-auto px-4 py-2.5 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-bold text-xs rounded-xl flex items-center justify-center space-x-2 transition-all shadow-sm"
                title="Pedir asistencia directa por WhatsApp"
              >
                <MessageCircle className="w-4 h-4 text-emerald-400" />
                <span>Solicitar Ayuda</span>
              </a>
            </div>
          </div>

          {scriptError && (
            <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-red-400 text-xs">
              {scriptError}
            </div>
          )}

          {showWebhookSecret && activeWebhookSecret && (
            <div className="p-3 bg-[#0B0F19] border border-amber-500/30 rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs">
              <div className="space-y-1 min-w-0 flex-1">
                <div className="text-amber-300 font-bold">
                  Valor de <code className="font-mono">WEBHOOK_SECRET</code> (seleccionable con clic):
                </div>
                <code className="block p-2 bg-[#151D2F] rounded-lg text-emerald-300 font-mono text-[11px] break-all select-all">
                  {activeWebhookSecret}
                </code>
              </div>
              <button
                type="button"
                onClick={() => setShowWebhookSecret(false)}
                className="px-3 py-1.5 bg-gray-800 hover:bg-gray-700 text-gray-300 font-bold rounded-lg shrink-0"
              >
                Ocultar
              </button>
            </div>
          )}

          {/* Step by step cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2">
            <div className="bg-[#0B0F19]/80 border border-[#24324D] rounded-2xl p-4 flex flex-col justify-between">
              <div className="space-y-2">
                <div className="w-6 h-6 rounded-full bg-emerald-500/20 text-emerald-400 text-xs font-bold flex items-center justify-center">
                  1
                </div>
                <div className="font-bold text-sm text-white">Abrir y Pegar</div>
                <div className="text-xs text-gray-400 leading-relaxed">
                  Abrí <strong className="text-white">Google Apps Script</strong> con el botón de arriba, borrá todo el texto por defecto y pegá tu código con <kbd className="bg-gray-800 text-white px-1 rounded font-mono">Ctrl+V</kbd>.
                </div>
              </div>
            </div>

            <div className="bg-[#0B0F19]/80 border border-[#24324D] rounded-2xl p-4 flex flex-col justify-between">
              <div className="space-y-2">
                <div className="w-6 h-6 rounded-full bg-emerald-500/20 text-emerald-400 text-xs font-bold flex items-center justify-center">
                  2
                </div>
                <div className="font-bold text-sm text-white">Guardar Proyecto</div>
                <div className="text-xs text-gray-400 leading-relaxed">
                  Hacé clic en el ícono de <strong className="text-white">Guardar 💾</strong> en la barra superior o presioná <kbd className="bg-gray-800 text-white px-1 rounded font-mono">Ctrl+S</kbd>.
                </div>
              </div>
            </div>

            <div className="bg-[#0B0F19]/80 border border-amber-500/30 bg-amber-950/10 rounded-2xl p-4 flex flex-col justify-between overflow-hidden">
              <div className="space-y-2">
                <div className="w-6 h-6 rounded-full bg-amber-500/20 text-amber-400 text-xs font-bold flex items-center justify-center">
                  3
                </div>
                <div className="font-bold text-sm text-amber-300">Guardar el Secreto</div>
                <div className="text-xs text-gray-300 leading-relaxed break-words">
                  En <strong className="text-white">Configuración del proyecto</strong> ➔ <strong className="text-white">Propiedades del script</strong>, creá <code className="text-amber-300 font-mono text-[11px] bg-[#151D2F] px-1.5 py-0.5 rounded border border-amber-500/30 break-all inline-block my-1">WEBHOOK_SECRET</code> con el valor del botón 2. El secreto nunca se pega dentro del código.
                </div>
              </div>
            </div>

            <div className="bg-[#0B0F19]/80 border border-[#24324D] rounded-2xl p-4 flex flex-col justify-between overflow-hidden">
              <div className="space-y-2">
                <div className="w-6 h-6 rounded-full bg-emerald-500/20 text-emerald-400 text-xs font-bold flex items-center justify-center">
                  4
                </div>
                <div className="font-bold text-sm text-white">Ejecutar por 1ª vez</div>
                <div className="text-xs text-gray-400 leading-relaxed break-words">
                  Asegurate de que arriba esté seleccionada la función <code className="text-emerald-400 font-mono text-[11px] bg-[#151D2F] px-1.5 py-0.5 rounded border border-emerald-500/30 break-all inline-block my-1">procesarTransferenciasBancarias</code> y hacé clic en <strong className="text-white">Ejecutar ▶️</strong>.
                </div>
              </div>
            </div>

            <div className="bg-[#0B0F19]/80 border border-[#24324D] rounded-2xl p-4 flex flex-col justify-between">
              <div className="space-y-2">
                <div className="w-6 h-6 rounded-full bg-emerald-500/20 text-emerald-400 text-xs font-bold flex items-center justify-center">
                  5
                </div>
                <div className="font-bold text-sm text-white">Aceptar Modo Seguro</div>
                <div className="text-xs text-gray-400 leading-relaxed">
                  Google dirá <em>"No verificado"</em>. Tocá <strong className="text-white">Configuración avanzada</strong> ➔ <strong className="text-white underline">Ir a Proyecto (no seguro)</strong> ➔ <strong className="text-emerald-400 underline">Permitir</strong>.
                </div>
              </div>
            </div>

            <div className="bg-[#0B0F19]/80 border border-[#24324D] rounded-2xl p-4 flex flex-col justify-between">
              <div className="space-y-2">
                <div className="w-6 h-6 rounded-full bg-emerald-500/20 text-emerald-400 text-xs font-bold flex items-center justify-center">
                  6
                </div>
                <div className="font-bold text-sm text-white">Activar Reloj (Trigger)</div>
                <div className="text-xs text-gray-400 leading-relaxed">
                  Hacé clic en el reloj 🕒 de la izquierda ➔ <strong className="text-white">+ Añadir activador</strong> ➔ Según el tiempo ➔ Minutos ➔ <strong className="text-emerald-400">Cada minuto</strong> y Guardar.
                </div>
              </div>
            </div>
          </div>

          {/* Banner Explicativo de Google No Seguro */}
          <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-4 flex flex-col sm:flex-row items-start gap-3.5">
            <div className="p-2.5 bg-amber-500/20 text-amber-400 rounded-xl shrink-0 mt-0.5">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="space-y-1 text-xs">
              <div className="font-bold text-amber-300 text-sm flex items-center gap-2">
                <span>¿Por qué Google dice "Esta app no está verificada" o "No seguro"?</span>
                <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30">
                  Es Normal
                </span>
              </div>
              <div className="text-gray-300 leading-relaxed">
                Google muestra esta advertencia preventiva porque estás creando <strong>tu propio script privado</strong> dentro de tu cuenta personal y no es una aplicación pública de la tienda de Google. <strong>No hay ningún peligro</strong>: el script se ejecuta 100% en los servidores de Google bajo tu propio usuario y contraseña, únicamente para reenviar las alertas bancarias a tu terminal de cobro. Simplemente hacé clic en <span className="text-white font-bold underline">Configuración avanzada</span>, luego en <span className="text-white font-bold underline">Ir a Proyecto sin título (no seguro)</span> y finalmente en <span className="text-emerald-400 font-bold underline">Permitir</span>.
              </div>
            </div>
          </div>

          {/* Banner de Asistencia Directa por WhatsApp */}
          <div className="bg-emerald-950/20 border border-emerald-500/30 rounded-2xl p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center space-x-3.5">
              <div className="p-2.5 bg-emerald-500/20 text-emerald-400 rounded-xl shrink-0">
                <MessageCircle className="w-5 h-5" />
              </div>
              <div className="space-y-0.5">
                <div className="text-white font-bold text-sm">¿Se te complica la configuración o tenés dudas?</div>
                <div className="text-gray-400 text-xs">Te ayudamos por WhatsApp paso a paso para dejar tu caja funcionando en minutos.</div>
              </div>
            </div>
            <a
              href={whatsappSupportUrl}
              target="_blank"
              rel="noreferrer"
              className="w-full sm:w-auto px-5 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-gray-950 font-bold text-xs rounded-xl flex items-center justify-center space-x-2 transition-all shrink-0 shadow-lg shadow-emerald-500/20"
            >
              <MessageCircle className="w-4 h-4" />
              <span>Solicitar Asistencia por WhatsApp</span>
            </a>
          </div>

          {/* Test Payment Simulator Banner */}
          <div className="pt-4 border-t border-[#24324D] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-center space-x-2 text-xs text-gray-400">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>¿Querés verificar que tu caja reciba alertas ahora mismo? Podés emitir un pago simulado:</span>
            </div>

            <button
              onClick={handleSimulateTestPayment}
              className="px-4 py-2 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-400 border border-indigo-500/30 rounded-xl text-xs font-bold flex items-center space-x-1.5 transition-colors shrink-0"
            >
              <PlayCircle className="w-4 h-4" />
              <span>Enviar Pago de Prueba al POS</span>
            </button>
          </div>

          {testStatus && (
            <div className="p-3 bg-indigo-950/60 border border-indigo-500/40 rounded-xl text-xs text-indigo-300 font-mono">
              {testStatus}
            </div>
          )}
        </div>

        {/* Sucursales del Comercio (5 gratis, +Gs. 50.000 desde la 6ª) */}
        <div className="bg-[#151D2F] border border-[#24324D] rounded-2xl p-6 shadow-xl space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <Store className="w-5 h-5 text-emerald-400" />
                <h2 className="text-lg font-bold text-white">Sucursales de {activeTenant?.merchantName || 'este Comercio'}</h2>
              </div>
              <p className="text-xs text-gray-400 mt-0.5">
                Hasta <strong className="text-emerald-400">5 sucursales gratis</strong> incluidas en este comercio. Desde la 6ª sucursal: <strong className="text-amber-300">+Gs. 50.000/mes</strong> c/u.
              </p>
            </div>
            <div className="text-xs font-mono px-3 py-1.5 rounded-xl bg-[#0B0F19] border border-[#24324D] text-gray-200">
              Activas: <strong>{branches.length}</strong> / 5 gratis
              {branches.length > 5 && (
                <span className="text-amber-300 ml-2">
                  (+Gs. {((branches.length - 5) * 50000).toLocaleString('es-PY')}/mes)
                </span>
              )}
            </div>
          </div>

          <form onSubmit={handleCreateBranch} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
            <input
              type="text"
              required
              value={newBranchName}
              onChange={(e) => setNewBranchName(e.target.value)}
              placeholder="Nombre (Ej: Sucursal Centro)"
              className="sm:col-span-2 bg-[#0B0F19] border border-[#24324D] rounded-xl px-3 py-2 text-xs text-white"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                maxLength={3}
                value={newBranchCode}
                onChange={(e) => setNewBranchCode(e.target.value)}
                placeholder="Est. (001)"
                className="bg-[#0B0F19] border border-[#24324D] rounded-xl px-3 py-2 text-xs font-mono text-white"
              />
              <input
                type="text"
                maxLength={3}
                value={newBranchPosCode}
                onChange={(e) => setNewBranchPosCode(e.target.value)}
                placeholder="Pto (001)"
                className="bg-[#0B0F19] border border-[#24324D] rounded-xl px-3 py-2 text-xs font-mono text-white"
              />
            </div>
            <button
              type="submit"
              disabled={creatingBranch}
              className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-gray-950 font-extrabold text-xs rounded-xl disabled:opacity-50"
            >
              {creatingBranch ? 'Agregando...' : '+ Agregar Sucursal'}
            </button>
          </form>

          {branchError && (
            <div className="text-xs text-red-400 bg-red-500/10 border border-red-500/30 rounded-xl px-3 py-2">
              {branchError}
            </div>
          )}

          {branches.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {branches.map((br, idx) => (
                <div
                  key={br.id}
                  className="bg-[#0B0F19] border border-[#24324D] rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white truncate">{br.name}</div>
                    <div className="text-[11px] font-mono text-gray-400">
                      Est: {br.branchCode} • Pto: {br.posCode}{' '}
                      <span className={idx >= 5 ? 'text-amber-300' : 'text-emerald-400'}>
                        {idx >= 5 ? '(+Gs. 50.000/mes)' : '(Gratis)'}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteBranch(br.id)}
                    className="p-1.5 text-gray-500 hover:text-red-400 rounded-lg"
                    title="Eliminar sucursal"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Facturación Electrónica SIFEN (DNIT / Factufy) */}
        <div className="bg-[#151D2F] border border-purple-500/30 rounded-2xl p-6 shadow-xl space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-3">
              <div className="p-2.5 bg-purple-500/15 text-purple-300 rounded-xl border border-purple-500/30 shrink-0">
                <FileCode className="w-5 h-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-bold text-white">Facturación Electrónica SIFEN (DNIT / Factufy)</h2>
                  {sifenStatus?.config?.enabled ? (
                    <span className="px-2.5 py-0.5 rounded-full font-mono text-[10px] font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                      Habilitada ({sifenStatus.config.environment.toUpperCase()})
                    </span>
                  ) : sifenStatus?.request?.status === 'approved' ? (
                    <span className="px-2.5 py-0.5 rounded-full font-mono text-[10px] font-bold bg-purple-500/20 text-purple-300 border border-purple-500/30">
                      Solicitud Aprobada — Pendiente Activación Factufy
                    </span>
                  ) : sifenStatus?.request?.status === 'pending' ? (
                    <span className="px-2.5 py-0.5 rounded-full font-mono text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                      En Revisión por Cajasegura
                    </span>
                  ) : (
                    <span className="px-2.5 py-0.5 rounded-full font-mono text-[10px] font-bold bg-gray-500/20 text-gray-300 border border-[#24324D]">
                      No Solicitada
                    </span>
                  )}
                </div>
                <p className="text-xs text-gray-400 mt-1">
                  {sifenStatus?.config?.enabled
                    ? `RUC ${sifenStatus.config.ruc}-${sifenStatus.config.dv} • ${sifenStatus.config.razonSocial} • Timbrado ${sifenStatus.config.timbrado}. Listo para emitir facturas y KuDE desde Caja POS.`
                    : sifenStatus?.request
                      ? `Datos enviados: RUC ${sifenStatus.request.ruc}-${sifenStatus.request.dv} • ${sifenStatus.request.razonSocial} • Timbrado ${sifenStatus.request.timbrado} (${sifenStatus.request.establecimiento}-${sifenStatus.request.puntoExpedicion}).`
                      : 'Si tu empresa necesita emitir Facturas Electrónicas SIFEN desde Caja POS, enviá tus datos fiscales DNIT para que activemos tu conexión Factufy.'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setSifenRequestError(null);
                setShowSifenRequestModal(true);
              }}
              className="px-4 py-2.5 bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold rounded-xl shadow-lg shadow-purple-500/20 transition-all shrink-0 inline-flex items-center justify-center gap-1.5"
            >
              <FileCode className="w-4 h-4" />
              <span>
                {sifenStatus?.request ? 'Actualizar Datos Fiscales' : 'Solicitar Habilitación SIFEN'}
              </span>
            </button>
          </div>

          {sifenRequestSuccess && (
            <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-xs text-emerald-300 font-medium">
              {sifenRequestSuccess}
            </div>
          )}
        </div>

        {/* Live Transactions & Audit Table */}
        <div className="bg-[#151D2F] border border-[#24324D] rounded-2xl p-6 shadow-xl space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <Clock className="w-5 h-5 text-emerald-400" />
              <h2 className="text-lg font-bold text-white">Auditoría de Transferencias en Vivo</h2>
            </div>
          </div>
          
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-[#0B0F19] p-4 rounded-xl border border-[#24324D]">
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-gray-400" />
              <input
                type="text"
                placeholder="Buscar ID o Pagador..."
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                className="w-full bg-[#151D2F] border border-[#24324D] rounded-lg pl-9 pr-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500 transition-colors"
              />
            </div>
            
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => setAuditStatusFilter('ALL')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${auditStatusFilter === 'ALL' ? 'bg-[#24324D] text-white' : 'text-gray-400 hover:text-white'}`}
              >
                Todas ({totalCount})
              </button>
              <button
                onClick={() => setAuditStatusFilter('PENDING')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${auditStatusFilter === 'PENDING' ? 'bg-amber-500/20 text-amber-400' : 'text-gray-400 hover:text-white'}`}
              >
                ⏳ Pendientes ({pendingCount})
              </button>
              <button
                onClick={() => setAuditStatusFilter('CLAIMED')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${auditStatusFilter === 'CLAIMED' ? 'bg-emerald-500/20 text-emerald-400' : 'text-gray-400 hover:text-white'}`}
              >
                ✓ Cobradas ({claimedCount})
              </button>
            </div>
          </div>

          {filteredTransfers.length > 0 ? (
            <div className="overflow-x-auto -mx-4 sm:mx-0 px-4 sm:px-0">
              <table className="w-full text-left text-xs min-w-[600px]">
                <thead className="bg-[#0B0F19] text-gray-400 uppercase font-mono">
                  <tr>
                    <th className="p-3">Operación</th>
                    <th className="p-3">Cliente Pagador</th>
                    <th className="p-3">Banco / Origen</th>
                    <th className="p-3">Monto</th>
                    <th className="p-3">Fecha / Hora</th>
                    <th className="p-3 text-right">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#24324D]">
                  {filteredTransfers.map((tr) => (
                    <tr key={tr.id} className="hover:bg-[#1A253C]/40 transition-colors">
                      <td className="p-3 font-mono text-gray-300 font-semibold">{tr.operationId}</td>
                      <td className="p-3 font-semibold text-white">{tr.payerName}</td>
                      <td className="p-3 text-gray-400">{tr.payerBank || 'SIPAP'}</td>
                      <td className="p-3 font-mono font-bold text-emerald-400">
                        Gs. {tr.amount.toLocaleString('es-PY')}
                      </td>
                      <td className="p-3 text-gray-400 font-mono">{tr.operationDate}</td>
                      <td className="p-3 text-right">
                        {tr.status === 'claimed' ? (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 font-mono text-[10px] font-bold">
                            ✓ Cobrado en Caja
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-400 font-mono text-[10px] font-bold">
                            ⏳ Pendiente
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-8 text-center text-gray-500 text-xs bg-[#0B0F19]/40 rounded-xl">
              No hay transferencias registradas todavía. Emití un pago de prueba arriba para comenzar.
            </div>
          )}
        </div>

        {/* Cashier Team Table */}
        <div className="bg-[#151D2F] border border-[#24324D] rounded-2xl p-6 shadow-xl">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold text-white">Equipo de Cajeros</h2>
              {isLoadingCashiers && <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />}
            </div>
            <button
              onClick={() => {
                setCashierModalError(null);
                setCashierModalSuccess(null);
                setShowAddCashierModal(true);
              }}
              className="px-3.5 py-2 bg-emerald-500 hover:bg-emerald-400 text-gray-950 text-xs font-bold rounded-xl transition-all shadow-md shadow-emerald-500/20 flex items-center gap-1.5"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>+ Agregar Cajero</span>
            </button>
          </div>

          <div className="overflow-x-auto -mx-4 sm:mx-0 px-4 sm:px-0">
            <table className="w-full text-left text-xs min-w-[500px]">
              <thead className="bg-[#0B0F19] text-gray-400 uppercase font-mono">
                <tr>
                  <th className="p-3">Nombre</th>
                  <th className="p-3">Email</th>
                  <th className="p-3">Rol</th>
                  <th className="p-3">Estado</th>
                  <th className="p-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#24324D]">
                {cashiers.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-6 text-center text-gray-400 font-sans">
                      No hay cajeros asignados en este comercio aún. Hacé clic en <strong>+ Agregar Cajero</strong> para dar de alta accesos para tus empleados de caja.
                    </td>
                  </tr>
                ) : (
                  cashiers.map((c) => (
                    <tr key={c.id} className="hover:bg-[#0B0F19]/40 transition-colors">
                      <td className="p-3 font-semibold text-white">
                        <div className="flex items-center gap-2.5">
                          <div className="w-7 h-7 rounded-full bg-emerald-500/20 text-emerald-400 font-bold flex items-center justify-center text-xs shrink-0">
                            {c.user.fullName ? c.user.fullName[0].toUpperCase() : 'C'}
                          </div>
                          <span className="truncate">{c.user.fullName || 'Cajero'}</span>
                        </div>
                      </td>
                      <td className="p-3 text-gray-300 font-mono">{c.user.email}</td>
                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-mono uppercase font-bold border ${
                          c.role === 'MERCHANT_OWNER'
                            ? 'bg-purple-500/20 text-purple-400 border-purple-500/30'
                            : 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                        }`}>
                          {c.role === 'MERCHANT_OWNER' ? 'Dueño' : 'Cajero'}
                        </span>
                      </td>
                      <td className="p-3">
                        <span className={`inline-flex items-center gap-1.5 text-[11px] font-mono ${
                          c.isActive ? 'text-emerald-400' : 'text-gray-400'
                        }`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${c.isActive ? 'bg-emerald-400' : 'bg-gray-500'}`}></span>
                          {c.isActive ? 'Activo' : 'Inactivo'}
                        </span>
                      </td>
                      <td className="p-3 text-right">
                        {c.role !== 'MERCHANT_OWNER' && (
                          <button
                            onClick={() => handleDeleteCashier(c.id, c.user.fullName || c.user.email)}
                            disabled={deletingCashierId === c.id}
                            className="text-gray-400 hover:text-red-400 p-1.5 rounded-lg hover:bg-red-500/10 transition-colors"
                            title="Remover cajero"
                          >
                            {deletingCashierId === c.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-red-400" />
                            ) : (
                              <Trash2 className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
        </>
        )}
      </main>

      {/* Modal: Agregar Cajero */}
      {showAddCashierModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-[#151D2F] border border-[#24324D] rounded-2xl max-w-md w-full p-6 shadow-2xl relative animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-4 border-b border-[#24324D] mb-5">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-emerald-500/10 text-emerald-400 rounded-xl">
                  <UserPlus className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">Dar de Alta Nuevo Cajero</h3>
                  <p className="text-xs text-gray-400">Acceso exclusivo a la terminal de cobro</p>
                </div>
              </div>
              <button
                onClick={() => setShowAddCashierModal(false)}
                className="text-gray-400 hover:text-white p-1 rounded-lg hover:bg-[#0B0F19] transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {cashierModalError && (
              <div className="mb-4 p-3 bg-red-500/10 border border-red-500/30 text-red-300 rounded-xl text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
                <span>{cashierModalError}</span>
              </div>
            )}

            {cashierModalSuccess && (
              <div className="mb-4 p-3 bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 rounded-xl text-xs flex items-center gap-2">
                <Check className="w-4 h-4 shrink-0 text-emerald-400" />
                <span>{cashierModalSuccess}</span>
              </div>
            )}

            <form onSubmit={handleAddCashier} className="space-y-4">
              <div className="bg-emerald-500/5 border border-emerald-500/20 rounded-xl p-3 text-[11px] text-emerald-300/90 leading-relaxed">
                💡 El cajero solo podrá acceder a la pantalla de cobro rápido para validar acreditaciones. No podrá ver el saldo general de tus cuentas ni las configuraciones del comercio.
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-400 mb-1">Nombre Completo del Cajero *</label>
                <input
                  type="text"
                  required
                  placeholder="Ej: Lucas Benítez"
                  value={cashierForm.fullName}
                  onChange={(e) => setCashierForm({ ...cashierForm, fullName: e.target.value })}
                  className="w-full bg-[#0B0F19] border border-[#24324D] rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500 transition-colors"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-400 mb-1">Email de Acceso *</label>
                <input
                  type="email"
                  required
                  placeholder="cajero@tucomercio.com"
                  value={cashierForm.email}
                  onChange={(e) => setCashierForm({ ...cashierForm, email: e.target.value })}
                  className="w-full bg-[#0B0F19] border border-[#24324D] rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500 transition-colors"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-400 mb-1">Contraseña Inicial *</label>
                <input
                  type="text"
                  required
                  minLength={6}
                  placeholder="Mínimo 6 caracteres"
                  value={cashierForm.password}
                  onChange={(e) => setCashierForm({ ...cashierForm, password: e.target.value })}
                  className="w-full bg-[#0B0F19] border border-[#24324D] rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500 transition-colors"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#24324D]">
                <button
                  type="button"
                  onClick={() => setShowAddCashierModal(false)}
                  className="px-4 py-2 bg-[#0B0F19] hover:bg-[#1E293B] text-gray-400 text-xs font-bold rounded-xl transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingCashier}
                  className="px-5 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-gray-950 text-xs font-bold rounded-xl shadow-lg shadow-emerald-500/20 transition-all disabled:opacity-50 flex items-center gap-1.5"
                >
                  {isSubmittingCashier ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Creando...</span>
                    </>
                  ) : (
                    <span>Crear y Asignar Cajero</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Nuevo Comercio del Mismo Dueño */}
      {showNewStoreModal && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-[#151D2F] border border-[#24324D] rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-5">
            <div className="flex items-center justify-between border-b border-[#24324D] pb-3">
              <div className="flex items-center gap-2">
                <Store className="w-5 h-5 text-indigo-400" />
                <h3 className="text-base font-bold text-white">Agregar Nuevo Comercio</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowNewStoreModal(false)}
                className="text-gray-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateStore} className="space-y-4">
              <div className="text-xs text-gray-300 bg-[#0B0F19] border border-[#24324D] rounded-xl p-3 space-y-1">
                <div>• Tendrá su propio catálogo web, inventario, cajas y cajeros separados.</div>
                <div>• Comparte tu mismo <strong>Script de Google</strong> con protección anti-repetición cruzada.</div>
                <div>• Costo: <strong className="text-emerald-400">Gs. 150.000/mes</strong> (incluye hasta 5 sucursales gratis).</div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-400 mb-1">
                  Nombre del Comercio * (Ej: Mi Imprenta / Kiosco 2)
                </label>
                <input
                  type="text"
                  required
                  value={newStoreName}
                  onChange={(e) => setNewStoreName(e.target.value)}
                  placeholder="Ej: Imprenta Digital Centro"
                  className="w-full bg-[#0B0F19] border border-[#24324D] rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-gray-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={copyFactufyFromCurrent}
                  onChange={(e) => setCopyFactufyFromCurrent(e.target.checked)}
                  className="rounded border-[#24324D]"
                />
                <span>Usar la misma configuración de Facturación Electrónica (RUC / Factufy)</span>
              </label>

              {newStoreError && (
                <div className="text-xs text-red-400 bg-red-500/10 border border-red-500/30 rounded-xl p-2.5">
                  {newStoreError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-[#24324D]">
                <button
                  type="button"
                  onClick={() => setShowNewStoreModal(false)}
                  className="px-4 py-2 bg-[#0B0F19] text-gray-400 text-xs font-bold rounded-xl"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={creatingStore}
                  className="px-5 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-gray-950 text-xs font-extrabold rounded-xl disabled:opacity-50"
                >
                  {creatingStore ? 'Creando...' : 'Crear Comercio'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Solicitar Habilitación de Facturación Electrónica SIFEN */}
      {showSifenRequestModal && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-[#151D2F] border border-purple-500/30 rounded-2xl max-w-2xl w-full p-6 shadow-2xl space-y-5 my-8">
            <div className="flex items-center justify-between border-b border-[#24324D] pb-3">
              <div className="flex items-center gap-2.5">
                <FileCode className="w-5 h-5 text-purple-400" />
                <div>
                  <h3 className="text-base font-bold text-white">
                    Datos Fiscales para Facturación Electrónica SIFEN
                  </h3>
                  <p className="text-[11px] text-gray-400">
                    Enviá los datos de tu contribuyente (DNIT / SET) para habilitar Factufy en tu comercio.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowSifenRequestModal(false)}
                className="text-gray-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {sifenRequestError && (
              <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-xl text-xs text-red-400">
                {sifenRequestError}
              </div>
            )}

            <form onSubmit={handleSubmitSifenRequest} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-gray-300 mb-1">
                    RUC del Contribuyente *
                  </label>
                  <input
                    type="text"
                    required
                    value={sifenForm.ruc}
                    onChange={(e) => setSifenForm({ ...sifenForm, ruc: e.target.value.replace(/\D/g, '') })}
                    placeholder="Ej: 80012345"
                    className="w-full bg-[#0B0F19] border border-[#24324D] rounded-xl px-3.5 py-2.5 text-sm font-mono text-white focus:outline-none focus:border-purple-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-300 mb-1">
                    DV (Opcional)
                  </label>
                  <input
                    type="text"
                    maxLength={1}
                    value={sifenForm.dv}
                    onChange={(e) => setSifenForm({ ...sifenForm, dv: e.target.value.replace(/\D/g, '').slice(0, 1) })}
                    placeholder="Auto"
                    className="w-full bg-[#0B0F19] border border-[#24324D] rounded-xl px-3.5 py-2.5 text-sm font-mono text-white focus:outline-none focus:border-purple-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-300 mb-1">
                    Razón Social *
                  </label>
                  <input
                    type="text"
                    required
                    value={sifenForm.razonSocial}
                    onChange={(e) => setSifenForm({ ...sifenForm, razonSocial: e.target.value })}
                    placeholder="Ej: KIOSCO CENTRAL E.A.S."
                    className="w-full bg-[#0B0F19] border border-[#24324D] rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-purple-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-300 mb-1">
                    Nombre de Fantasía
                  </label>
                  <input
                    type="text"
                    value={sifenForm.nombreFantasia}
                    onChange={(e) => setSifenForm({ ...sifenForm, nombreFantasia: e.target.value })}
                    placeholder="Ej: Kiosco Central"
                    className="w-full bg-[#0B0F19] border border-[#24324D] rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-purple-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-300 mb-1">
                    Tipo de Contribuyente
                  </label>
                  <select
                    value={sifenForm.tipoContribuyente}
                    onChange={(e) =>
                      setSifenForm({ ...sifenForm, tipoContribuyente: Number(e.target.value) === 1 ? 1 : 2 })
                    }
                    className="w-full bg-[#0B0F19] border border-[#24324D] rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:border-purple-500"
                  >
                    <option value={2}>Persona Jurídica (S.A. / E.A.S. / S.R.L.)</option>
                    <option value={1}>Persona Física</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-300 mb-1">
                    Timbrado DNIT (8 dígitos) *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={8}
                    maxLength={8}
                    value={sifenForm.timbrado}
                    onChange={(e) =>
                      setSifenForm({ ...sifenForm, timbrado: e.target.value.replace(/\D/g, '').slice(0, 8) })
                    }
                    placeholder="Ej: 17560102"
                    className="w-full bg-[#0B0F19] border border-[#24324D] rounded-xl px-3.5 py-2.5 text-sm font-mono text-white focus:outline-none focus:border-purple-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-300 mb-1">
                    Inicio de Vigencia Timbrado
                  </label>
                  <input
                    type="date"
                    value={sifenForm.fechaInicioTimbrado}
                    onChange={(e) => setSifenForm({ ...sifenForm, fechaInicioTimbrado: e.target.value })}
                    className="w-full bg-[#0B0F19] border border-[#24324D] rounded-xl px-3.5 py-2.5 text-sm font-mono text-white focus:outline-none focus:border-purple-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-300 mb-1">
                    Establecimiento (3 dígitos)
                  </label>
                  <input
                    type="text"
                    maxLength={3}
                    value={sifenForm.establecimiento}
                    onChange={(e) =>
                      setSifenForm({ ...sifenForm, establecimiento: e.target.value.replace(/\D/g, '').slice(0, 3) })
                    }
                    placeholder="001"
                    className="w-full bg-[#0B0F19] border border-[#24324D] rounded-xl px-3.5 py-2.5 text-sm font-mono text-white focus:outline-none focus:border-purple-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-300 mb-1">
                    Punto de Expedición (3 dígitos)
                  </label>
                  <input
                    type="text"
                    maxLength={3}
                    value={sifenForm.puntoExpedicion}
                    onChange={(e) =>
                      setSifenForm({ ...sifenForm, puntoExpedicion: e.target.value.replace(/\D/g, '').slice(0, 3) })
                    }
                    placeholder="001"
                    className="w-full bg-[#0B0F19] border border-[#24324D] rounded-xl px-3.5 py-2.5 text-sm font-mono text-white focus:outline-none focus:border-purple-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-gray-300 mb-1">
                    Dirección Fiscal
                  </label>
                  <input
                    type="text"
                    value={sifenForm.direccion}
                    onChange={(e) => setSifenForm({ ...sifenForm, direccion: e.target.value })}
                    placeholder="Av. España 1234, Asunción"
                    className="w-full bg-[#0B0F19] border border-[#24324D] rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-purple-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-300 mb-1">
                    Teléfono
                  </label>
                  <input
                    type="text"
                    value={sifenForm.telefono}
                    onChange={(e) => setSifenForm({ ...sifenForm, telefono: e.target.value })}
                    placeholder="0981 123 456"
                    className="w-full bg-[#0B0F19] border border-[#24324D] rounded-xl px-3.5 py-2.5 text-sm font-mono text-white focus:outline-none focus:border-purple-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-300 mb-1">
                    Email Fiscal
                  </label>
                  <input
                    type="email"
                    value={sifenForm.email}
                    onChange={(e) => setSifenForm({ ...sifenForm, email: e.target.value })}
                    placeholder="facturacion@comercio.com.py"
                    className="w-full bg-[#0B0F19] border border-[#24324D] rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-purple-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-300 mb-1">
                    Código Actividad Económica
                  </label>
                  <input
                    type="text"
                    value={sifenForm.actividadEconomicaCodigo}
                    onChange={(e) => setSifenForm({ ...sifenForm, actividadEconomicaCodigo: e.target.value })}
                    placeholder="47190"
                    className="w-full bg-[#0B0F19] border border-[#24324D] rounded-xl px-3.5 py-2.5 text-sm font-mono text-white focus:outline-none focus:border-purple-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-300 mb-1">
                    Descripción Actividad Económica
                  </label>
                  <input
                    type="text"
                    value={sifenForm.actividadEconomicaDesc}
                    onChange={(e) => setSifenForm({ ...sifenForm, actividadEconomicaDesc: e.target.value })}
                    placeholder="Comercio al por menor"
                    className="w-full bg-[#0B0F19] border border-[#24324D] rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-purple-500"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[#24324D]">
                <button
                  type="button"
                  onClick={() => setShowSifenRequestModal(false)}
                  className="px-4 py-2 text-xs text-gray-400 hover:text-white rounded-xl bg-[#0B0F19]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submittingSifenRequest}
                  className="px-5 py-2 bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold rounded-xl disabled:opacity-50"
                >
                  {submittingSifenRequest ? 'Enviando...' : 'Enviar Datos Fiscales'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
