export type FairCellType = 'stand' | 'aisle' | 'entrance' | 'exit' | 'entrance_exit';

export type FairBookingPricingMode = 'both_days_pack' | 'per_day';

export type FairReservationStatus = 'hold' | 'confirmed' | 'cancelled' | 'expired';

export interface FairCell {
  id: string;
  row: number;
  col: number;
  type: FairCellType;
  label: string;
  price?: number | null;
}

export interface FairCategoryInfo {
  id: string;
  name: string;
  description?: string | null;
  featuredVendors?: string | null;
}

export interface Fair {
  id: string;
  tenantId: string;
  title: string;
  slug: string;
  description: string | null;
  dates: string[];
  bookingPricingMode: FairBookingPricingMode;
  defaultStandPrice: number;
  gridRows: number;
  gridCols: number;
  cells: FairCell[];
  categories: FairCategoryInfo[];
  holdMinutes: number;
  status: 'open' | 'closed';
  isAllDatesPast: boolean;
  openDates: string[];
  createdAt: Date;
  updatedAt: Date;
}

export interface FairReservation {
  id: string;
  fairId: string;
  tenantId: string;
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
  status: FairReservationStatus;
  holdToken: string;
  expiresAt: Date;
  transferId: string | null;
  confirmedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateFairInput {
  tenantId: string;
  title: string;
  slug?: string;
  description?: string | null;
  dates: string[];
  bookingPricingMode?: FairBookingPricingMode;
  defaultStandPrice: number;
  gridRows: number;
  gridCols: number;
  cells?: FairCell[];
  categories?: FairCategoryInfo[];
  holdMinutes?: number;
}

export interface UpdateFairInput {
  title?: string;
  description?: string | null;
  dates?: string[];
  bookingPricingMode?: FairBookingPricingMode;
  defaultStandPrice?: number;
  gridRows?: number;
  gridCols?: number;
  cells?: FairCell[];
  categories?: FairCategoryInfo[];
  holdMinutes?: number;
  status?: 'open' | 'closed';
}

export interface CreateFairHoldInput {
  slug: string;
  cellId: string;
  selectedDates?: string[];
  brandName?: string;
  customerPhone?: string;
  categoryName?: string;
  productsDescription?: string;
}

export interface CreateFairHoldGroupInput {
  slug: string;
  cellIds: string[];
  selectedDates?: string[];
  brandName?: string;
  customerPhone?: string;
  categoryName?: string;
  productsDescription?: string;
}

export interface ConfirmFairHoldPaymentInput {
  fairId: string;
  reservationId: string;
  holdToken: string;
  reportedAmount: number;
  payerName: string;
  customerPhone: string;
  brandName: string;
  categoryName?: string;
  productsDescription?: string;
  transferId: string;
}

export function getParaguayTodayIso(now: Date = new Date()): string {
  return new Date(now.getTime() - 3 * 3600 * 1000).toISOString().slice(0, 10);
}

export function buildDefaultFairGrid(rows: number, cols: number, defaultPrice: number): FairCell[] {
  const safeRows = Math.max(1, Math.min(15, Math.floor(rows)));
  const safeCols = Math.max(1, Math.min(15, Math.floor(cols)));
  const cells: FairCell[] = [];
  let standCounter = 1;

  for (let r = 0; r < safeRows; r++) {
    for (let c = 0; c < safeCols; c++) {
      const id = `r${r}c${c}`;
      if (r === safeRows - 1 && c === 0) {
        cells.push({
          id,
          row: r,
          col: c,
          type: safeRows * safeCols === 1 ? 'entrance_exit' : 'entrance',
          label: 'Entrada',
          price: null,
        });
      } else if (r === safeRows - 1 && c === safeCols - 1 && safeRows * safeCols > 1) {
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
          label: `M${standCounter++}`,
          price: defaultPrice,
        });
      }
    }
  }
  return cells;
}

export interface IFairRepository {
  isFairOrganizerEnabled(tenantId: string): Promise<boolean>;
  setFairOrganizerEnabled(tenantId: string, enabled: boolean): Promise<boolean>;
  listOrganizerTenantIds(): Promise<string[]>;
  assertFairOrganizerEnabled(tenantId: string): Promise<void>;
  listFairsByTenant(tenantId: string, now?: Date): Promise<Fair[]>;
  findFairById(tenantId: string, fairId: string, now?: Date): Promise<Fair | null>;
  findFairBySlug(slug: string, now?: Date): Promise<Fair | null>;
  createFair(input: CreateFairInput, now?: Date): Promise<Fair>;
  updateFair(tenantId: string, fairId: string, input: UpdateFairInput, now?: Date): Promise<Fair>;
  listReservationsByFair(tenantId: string, fairId: string, now?: Date): Promise<FairReservation[]>;
  listPublicActiveReservations(fairId: string, now?: Date): Promise<{
    holds: Array<Pick<FairReservation, 'id' | 'cellId' | 'reservedDates' | 'expiresAt'>>;
    confirmed: Array<
      Pick<
        FairReservation,
        'id' | 'cellId' | 'cellLabel' | 'reservedDates' | 'brandName' | 'categoryName' | 'productsDescription'
      >
    >;
  }>;
  createHold(input: CreateFairHoldInput, now?: Date): Promise<FairReservation>;
  createHoldGroup(input: CreateFairHoldGroupInput, now?: Date): Promise<FairReservation[]>;
  findReservationById(fairId: string, reservationId: string): Promise<FairReservation | null>;
  findReservationsByHoldToken(fairId: string, holdToken: string): Promise<FairReservation[]>;
  confirmHoldWithPayment(input: ConfirmFairHoldPaymentInput, now?: Date): Promise<FairReservation>;
  confirmHoldGroupWithPayment(
    input: ConfirmFairHoldPaymentInput,
    now?: Date,
  ): Promise<FairReservation[]>;
  releaseHold(fairId: string, reservationId: string, holdToken: string): Promise<FairReservation>;
  updateReservationStatusByOwner(
    tenantId: string,
    fairId: string,
    reservationId: string,
    status: 'confirmed' | 'cancelled',
  ): Promise<FairReservation>;
}
