import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { DatabaseService } from '../database/database.service';
import { FairReservationRow, FairRow } from '../database/schema';
import { IMerchantRepository } from '../../core/application/ports/auth.ports';
import {
  buildDefaultFairGrid,
  ConfirmFairHoldPaymentInput,
  CreateFairHoldGroupInput,
  CreateFairHoldInput,
  CreateFairInput,
  Fair,
  FairBookingPricingMode,
  FairCategoryInfo,
  FairCell,
  FairCellType,
  FairReservation,
  getParaguayTodayIso,
  IFairRepository,
  UpdateFairInput,
} from '../../core/application/ports/fairs.ports';

const VALID_CELL_TYPES: FairCellType[] = ['stand', 'aisle', 'entrance', 'exit', 'entrance_exit'];

@Injectable()
export class FairsRepository implements IFairRepository {
  private organizerTenants = new Set<string>();
  private fairs: Fair[] = [];
  private reservations: FairReservation[] = [];

  constructor(
    @Optional() private readonly dbService?: DatabaseService,
    @Optional()
    @Inject('IMerchantRepository')
    private readonly merchantRepo?: IMerchantRepository,
  ) {}

  private isDbActive(): boolean {
    return Boolean(this.dbService && !this.dbService.isMemoryMode);
  }

  private sanitizeSlug(raw: string): string {
    const clean = (raw || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80);
    return clean || `feria-${randomUUID().slice(0, 6)}`;
  }

  private parseIsoDate(dateStr: string): Date {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      throw new BadRequestException(`Fecha inválida '${dateStr}'. Se espera YYYY-MM-DD.`);
    }
    const parsed = new Date(`${dateStr}T12:00:00.000Z`);
    if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== dateStr) {
      throw new BadRequestException(`Fecha de calendario inválida '${dateStr}'.`);
    }
    return parsed;
  }

  private normalizeDates(rawDates: string[]): string[] {
    if (!Array.isArray(rawDates) || rawDates.length === 0) {
      throw new BadRequestException('Debés indicar al menos una fecha para la feria.');
    }
    const clean = Array.from(
      new Set(
        rawDates.map((d) => {
          const s = String(d || '').trim();
          this.parseIsoDate(s);
          return s;
        }),
      ),
    ).sort();
    if (clean.length > 30) {
      throw new BadRequestException('Una feria puede tener hasta 30 fechas configuradas.');
    }
    return clean;
  }

  private normalizeCells(
    rows: number,
    cols: number,
    defaultPrice: number,
    rawCells?: FairCell[],
  ): FairCell[] {
    if (!Number.isInteger(rows) || rows < 1 || rows > 15 || !Number.isInteger(cols) || cols < 1 || cols > 15) {
      throw new BadRequestException('El tamaño de la matriz debe estar entre 1x1 y 15x15.');
    }

    const cells =
      rawCells && rawCells.length > 0
        ? rawCells.map((cell) => {
            const type: FairCellType = VALID_CELL_TYPES.includes(cell.type) ? cell.type : 'aisle';
            const row = Number(cell.row);
            const col = Number(cell.col);
            if (
              !Number.isInteger(row) ||
              !Number.isInteger(col) ||
              row < 0 ||
              row >= rows ||
              col < 0 ||
              col >= cols
            ) {
              throw new BadRequestException(`Coordenada de celda fuera de rango (${row},${col}).`);
            }
            const parsedPrice =
              cell.price !== undefined && cell.price !== null && Number(cell.price) > 0
                ? Math.round(Number(cell.price))
                : type === 'stand'
                  ? defaultPrice
                  : null;
            return {
              id: (cell.id || `r${row}c${col}`).trim(),
              row,
              col,
              type,
              label: (cell.label || `r${row}c${col}`).trim().slice(0, 40),
              price: parsedPrice,
            };
          })
        : buildDefaultFairGrid(rows, cols, defaultPrice);

    const hasStand = cells.some((c) => c.type === 'stand');
    const hasEntrance = cells.some((c) => c.type === 'entrance' || c.type === 'entrance_exit');
    const hasExit = cells.some((c) => c.type === 'exit' || c.type === 'entrance_exit');

    if (!hasStand) {
      throw new BadRequestException('La matriz debe tener al menos una celda de tipo Mesa.');
    }
    if (!hasEntrance || !hasExit) {
      throw new BadRequestException(
        'La matriz debe marcar al menos una Entrada y una Salida (puede ser la misma puerta Entrada/Salida o varias).',
      );
    }

    return cells;
  }

  private normalizeCategories(raw?: FairCategoryInfo[]): FairCategoryInfo[] {
    if (!Array.isArray(raw)) return [];
    return raw
      .map((cat, idx) => ({
        id: (cat.id || `cat-${idx + 1}`).trim(),
        name: String(cat.name || '').trim().slice(0, 80),
        description: cat.description ? String(cat.description).trim().slice(0, 240) : null,
        featuredVendors: cat.featuredVendors ? String(cat.featuredVendors).trim().slice(0, 240) : null,
      }))
      .filter((c) => c.name.length > 0);
  }

  private hydrateFair(fair: Fair, now: Date = new Date()): Fair {
    const todayIso = getParaguayTodayIso(now);
    const openDates = fair.dates.filter((d) => d >= todayIso);
    const isAllDatesPast = openDates.length === 0;
    return {
      ...fair,
      openDates,
      isAllDatesPast,
      status: isAllDatesPast ? 'closed' : fair.status,
    };
  }

  private mapRowToFair(row: FairRow, now: Date = new Date()): Fair {
    let dates: string[] = [];
    let cells: FairCell[] = [];
    let categories: FairCategoryInfo[] = [];
    try {
      dates = JSON.parse(row.dates_json || '[]');
    } catch {
      dates = [];
    }
    try {
      cells = JSON.parse(row.cells_json || '[]');
    } catch {
      cells = [];
    }
    try {
      categories = JSON.parse(row.categories_json || '[]');
    } catch {
      categories = [];
    }

    const base: Fair = {
      id: row.id,
      tenantId: row.tenant_id,
      title: row.title,
      slug: row.slug,
      description: row.description,
      dates,
      bookingPricingMode: row.booking_pricing_mode === 'per_day' ? 'per_day' : 'both_days_pack',
      defaultStandPrice: Number(row.default_stand_price),
      gridRows: Number(row.grid_rows),
      gridCols: Number(row.grid_cols),
      cells,
      categories,
      holdMinutes: Number(row.hold_minutes || 15),
      status: row.status === 'closed' ? 'closed' : 'open',
      isAllDatesPast: false,
      openDates: dates,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
    };
    return this.hydrateFair(base, now);
  }

  private mapRowToReservation(row: FairReservationRow): FairReservation {
    let reservedDates: string[] = [];
    try {
      reservedDates = JSON.parse(row.reserved_dates_json || '[]');
    } catch {
      reservedDates = [];
    }
    return {
      id: row.id,
      fairId: row.fair_id,
      tenantId: row.tenant_id,
      cellId: row.cell_id,
      cellLabel: row.cell_label,
      reservedDates,
      expectedAmount: Number(row.expected_amount),
      reportedAmount:
        row.reported_amount !== null && row.reported_amount !== undefined
          ? Number(row.reported_amount)
          : null,
      payerName: row.payer_name,
      customerPhone: row.customer_phone,
      brandName: row.brand_name,
      categoryName: row.category_name,
      productsDescription: row.products_description,
      status: row.status,
      holdToken: row.hold_token,
      expiresAt: new Date(row.expires_at),
      transferId: row.transfer_id,
      confirmedAt: row.confirmed_at ? new Date(row.confirmed_at) : null,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
    };
  }

  async isFairOrganizerEnabled(tenantId: string): Promise<boolean> {
    if (this.isDbActive()) {
      const res = await this.dbService!.query<{ is_fair_organizer: boolean }>(
        `SELECT is_fair_organizer FROM merchants WHERE id::text = $1 OR slug = $1 LIMIT 1`,
        [tenantId],
      );
      return Boolean(res.rows?.[0]?.is_fair_organizer);
    }

    if (this.organizerTenants.has(tenantId)) return true;
    if (this.merchantRepo) {
      const m = await this.merchantRepo.findById(tenantId);
      if (m && (this.organizerTenants.has(m.slug) || (m.id && this.organizerTenants.has(m.id)))) {
        return true;
      }
    }
    return false;
  }

  async setFairOrganizerEnabled(tenantId: string, enabled: boolean): Promise<boolean> {
    if (this.isDbActive()) {
      const res = await this.dbService!.query<{ is_fair_organizer: boolean }>(
        `UPDATE merchants SET is_fair_organizer = $1, updated_at = NOW()
         WHERE id::text = $2 OR slug = $2
         RETURNING is_fair_organizer`,
        [Boolean(enabled), tenantId],
      );
      if (!res.rows || res.rows.length === 0) {
        throw new NotFoundException(`Comercio '${tenantId}' no encontrado.`);
      }
      return Boolean(res.rows[0].is_fair_organizer);
    }

    if (enabled) {
      this.organizerTenants.add(tenantId);
    } else {
      this.organizerTenants.delete(tenantId);
    }
    return Boolean(enabled);
  }

  async listOrganizerTenantIds(): Promise<string[]> {
    if (this.isDbActive()) {
      const res = await this.dbService!.query<{ id: string; slug: string }>(
        `SELECT id::text AS id, slug FROM merchants WHERE is_fair_organizer = TRUE`,
      );
      const identifiers = new Set<string>();
      for (const r of res.rows || []) {
        if (r.id) identifiers.add(r.id);
        if (r.slug) identifiers.add(r.slug);
      }
      return Array.from(identifiers);
    }
    return Array.from(this.organizerTenants);
  }

  async assertFairOrganizerEnabled(tenantId: string): Promise<void> {
    const enabled = await this.isFairOrganizerEnabled(tenantId);
    if (!enabled) {
      throw new ForbiddenException(
        'Este comercio no tiene habilitado el módulo de Organizador de Ferias. Solicitá la activación al SuperAdmin.',
      );
    }
  }

  async listFairsByTenant(tenantId: string, now: Date = new Date()): Promise<Fair[]> {
    if (this.isDbActive()) {
      const res = await this.dbService!.query<FairRow>(
        `SELECT * FROM fairs WHERE tenant_id = $1 ORDER BY created_at DESC`,
        [tenantId],
      );
      return (res.rows || []).map((r) => this.mapRowToFair(r, now));
    }

    return this.fairs
      .filter((f) => f.tenantId === tenantId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .map((f) => this.hydrateFair(f, now));
  }

  async findFairById(tenantId: string, fairId: string, now: Date = new Date()): Promise<Fair | null> {
    if (this.isDbActive()) {
      const res = await this.dbService!.query<FairRow>(
        `SELECT * FROM fairs WHERE tenant_id = $1 AND id = $2 LIMIT 1`,
        [tenantId, fairId],
      );
      return res.rows?.[0] ? this.mapRowToFair(res.rows[0], now) : null;
    }

    const found = this.fairs.find((f) => f.tenantId === tenantId && f.id === fairId);
    return found ? this.hydrateFair(found, now) : null;
  }

  async findFairBySlug(slug: string, now: Date = new Date()): Promise<Fair | null> {
    const clean = (slug || '').trim().toLowerCase();
    if (!clean) return null;
    if (this.isDbActive()) {
      const res = await this.dbService!.query<FairRow>(
        `SELECT * FROM fairs WHERE LOWER(slug) = LOWER($1) LIMIT 1`,
        [clean],
      );
      return res.rows?.[0] ? this.mapRowToFair(res.rows[0], now) : null;
    }

    const found = this.fairs.find((f) => f.slug.toLowerCase() === clean);
    return found ? this.hydrateFair(found, now) : null;
  }

  async createFair(input: CreateFairInput, now: Date = new Date()): Promise<Fair> {
    await this.assertFairOrganizerEnabled(input.tenantId);

    const title = (input.title || '').trim();
    if (!title) {
      throw new BadRequestException('El nombre de la feria es obligatorio.');
    }

    const dates = this.normalizeDates(input.dates);
    const defaultStandPrice = Math.max(0, Math.round(Number(input.defaultStandPrice || 0)));
    const gridRows = Math.floor(Number(input.gridRows || 5));
    const gridCols = Math.floor(Number(input.gridCols || 5));
    const cells = this.normalizeCells(gridRows, gridCols, defaultStandPrice, input.cells);
    const categories = this.normalizeCategories(input.categories);
    const bookingPricingMode: FairBookingPricingMode =
      input.bookingPricingMode === 'per_day' ? 'per_day' : 'both_days_pack';
    const holdMinutes = Math.max(5, Math.min(60, Math.floor(Number(input.holdMinutes || 15))));

    const baseSlug = this.sanitizeSlug(input.slug || title);
    const existingSlug = await this.findFairBySlug(baseSlug, now);
    const slug = existingSlug ? `${baseSlug}-${randomUUID().slice(0, 4)}` : baseSlug;

    const fair: Fair = this.hydrateFair(
      {
        id: `fair-${randomUUID().slice(0, 8)}-${Date.now().toString(36)}`,
        tenantId: input.tenantId,
        title,
        slug,
        description: input.description ? input.description.trim() : null,
        dates,
        bookingPricingMode,
        defaultStandPrice,
        gridRows,
        gridCols,
        cells,
        categories,
        holdMinutes,
        status: 'open',
        isAllDatesPast: false,
        openDates: dates,
        createdAt: now,
        updatedAt: now,
      },
      now,
    );

    if (this.isDbActive()) {
      await this.dbService!.query(
        `INSERT INTO fairs (
          id, tenant_id, title, slug, description, dates_json, booking_pricing_mode,
          default_stand_price, grid_rows, grid_cols, cells_json, categories_json,
          hold_minutes, status, created_at, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
        [
          fair.id,
          fair.tenantId,
          fair.title,
          fair.slug,
          fair.description,
          JSON.stringify(fair.dates),
          fair.bookingPricingMode,
          fair.defaultStandPrice,
          fair.gridRows,
          fair.gridCols,
          JSON.stringify(fair.cells),
          JSON.stringify(fair.categories),
          fair.holdMinutes,
          fair.status,
          fair.createdAt,
          fair.updatedAt,
        ],
      );
      return fair;
    }

    this.fairs.unshift(fair);
    return fair;
  }

  async updateFair(
    tenantId: string,
    fairId: string,
    input: UpdateFairInput,
    now: Date = new Date(),
  ): Promise<Fair> {
    await this.assertFairOrganizerEnabled(tenantId);
    const existing = await this.findFairById(tenantId, fairId, now);
    if (!existing) {
      throw new NotFoundException('Feria no encontrada.');
    }

    const title = input.title !== undefined ? input.title.trim() : existing.title;
    if (!title) {
      throw new BadRequestException('El nombre de la feria es obligatorio.');
    }
    const dates = input.dates !== undefined ? this.normalizeDates(input.dates) : existing.dates;
    const defaultStandPrice =
      input.defaultStandPrice !== undefined
        ? Math.max(0, Math.round(Number(input.defaultStandPrice)))
        : existing.defaultStandPrice;
    const gridRows =
      input.gridRows !== undefined ? Math.floor(Number(input.gridRows)) : existing.gridRows;
    const gridCols =
      input.gridCols !== undefined ? Math.floor(Number(input.gridCols)) : existing.gridCols;
    const cells =
      input.cells !== undefined
        ? this.normalizeCells(gridRows, gridCols, defaultStandPrice, input.cells)
        : this.normalizeCells(gridRows, gridCols, defaultStandPrice, existing.cells);
    const categories =
      input.categories !== undefined
        ? this.normalizeCategories(input.categories)
        : existing.categories;
    const bookingPricingMode: FairBookingPricingMode =
      input.bookingPricingMode !== undefined
        ? input.bookingPricingMode === 'per_day'
          ? 'per_day'
          : 'both_days_pack'
        : existing.bookingPricingMode;
    const holdMinutes =
      input.holdMinutes !== undefined
        ? Math.max(5, Math.min(60, Math.floor(Number(input.holdMinutes))))
        : existing.holdMinutes;
    const requestedStatus: 'open' | 'closed' =
      input.status === 'closed' ? 'closed' : input.status === 'open' ? 'open' : existing.status;

    const updated = this.hydrateFair(
      {
        ...existing,
        title,
        description:
          input.description !== undefined
            ? input.description
              ? input.description.trim()
              : null
            : existing.description,
        dates,
        bookingPricingMode,
        defaultStandPrice,
        gridRows,
        gridCols,
        cells,
        categories,
        holdMinutes,
        status: requestedStatus,
        updatedAt: now,
      },
      now,
    );

    if (this.isDbActive()) {
      await this.dbService!.query(
        `UPDATE fairs
         SET title = $1, description = $2, dates_json = $3, booking_pricing_mode = $4,
             default_stand_price = $5, grid_rows = $6, grid_cols = $7, cells_json = $8,
             categories_json = $9, hold_minutes = $10, status = $11, updated_at = $12
         WHERE tenant_id = $13 AND id = $14`,
        [
          updated.title,
          updated.description,
          JSON.stringify(updated.dates),
          updated.bookingPricingMode,
          updated.defaultStandPrice,
          updated.gridRows,
          updated.gridCols,
          JSON.stringify(updated.cells),
          JSON.stringify(updated.categories),
          updated.holdMinutes,
          updated.status,
          updated.updatedAt,
          tenantId,
          fairId,
        ],
      );
      return updated;
    }

    const idx = this.fairs.findIndex((f) => f.tenantId === tenantId && f.id === fairId);
    if (idx >= 0) this.fairs[idx] = updated;
    return updated;
  }

  private async expireStaleHolds(fairId: string, now: Date): Promise<void> {
    if (this.isDbActive()) {
      await this.dbService!.query(
        `UPDATE fair_reservations
         SET status = 'expired', updated_at = $1
         WHERE fair_id = $2 AND status = 'hold' AND expires_at <= $1`,
        [now, fairId],
      );
      return;
    }

    for (const r of this.reservations) {
      if (r.fairId === fairId && r.status === 'hold' && r.expiresAt.getTime() <= now.getTime()) {
        r.status = 'expired';
        r.updatedAt = now;
      }
    }
  }

  async listReservationsByFair(
    tenantId: string,
    fairId: string,
    now: Date = new Date(),
  ): Promise<FairReservation[]> {
    await this.expireStaleHolds(fairId, now);
    if (this.isDbActive()) {
      const res = await this.dbService!.query<FairReservationRow>(
        `SELECT * FROM fair_reservations WHERE tenant_id = $1 AND fair_id = $2 ORDER BY created_at DESC`,
        [tenantId, fairId],
      );
      return (res.rows || []).map((r) => this.mapRowToReservation(r));
    }

    return this.reservations
      .filter((r) => r.tenantId === tenantId && r.fairId === fairId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  async listPublicActiveReservations(fairId: string, now: Date = new Date()) {
    await this.expireStaleHolds(fairId, now);
    let rows: FairReservation[];
    if (this.isDbActive()) {
      const res = await this.dbService!.query<FairReservationRow>(
        `SELECT * FROM fair_reservations WHERE fair_id = $1 AND status IN ('hold', 'confirmed')`,
        [fairId],
      );
      rows = (res.rows || []).map((r) => this.mapRowToReservation(r));
    } else {
      rows = this.reservations.filter(
        (r) => r.fairId === fairId && (r.status === 'hold' || r.status === 'confirmed'),
      );
    }

    const holds = rows
      .filter((r) => r.status === 'hold' && r.expiresAt.getTime() > now.getTime())
      .map((r) => ({
        id: r.id,
        cellId: r.cellId,
        reservedDates: r.reservedDates,
        expiresAt: r.expiresAt,
      }));

    const confirmed = rows
      .filter((r) => r.status === 'confirmed')
      .map((r) => ({
        id: r.id,
        cellId: r.cellId,
        cellLabel: r.cellLabel,
        reservedDates: r.reservedDates,
        brandName: r.brandName,
        categoryName: r.categoryName,
        productsDescription: r.productsDescription,
      }));

    return { holds, confirmed };
  }

  async createHold(input: CreateFairHoldInput, now: Date = new Date()): Promise<FairReservation> {
    const created = await this.createHoldGroup(
      {
        slug: input.slug,
        cellIds: [input.cellId],
        selectedDates: input.selectedDates,
        brandName: input.brandName,
        customerPhone: input.customerPhone,
        categoryName: input.categoryName,
        productsDescription: input.productsDescription,
      },
      now,
    );
    return created[0];
  }

  async createHoldGroup(
    input: CreateFairHoldGroupInput,
    now: Date = new Date(),
  ): Promise<FairReservation[]> {
    const uniqueCellIds = Array.from(
      new Set((input.cellIds || []).map((c) => String(c || '').trim()).filter(Boolean)),
    );
    if (uniqueCellIds.length === 0) {
      throw new BadRequestException('Elegí al menos una mesa disponible para reservar.');
    }
    if (uniqueCellIds.length > 20) {
      throw new BadRequestException('Podés apartar hasta 20 mesas en una sola reserva.');
    }

    const fair = await this.findFairBySlug(input.slug, now);
    if (!fair) {
      throw new NotFoundException(`Feria '${input.slug}' no encontrada.`);
    }
    if (fair.status === 'closed' || fair.isAllDatesPast) {
      throw new BadRequestException('Esta feria ya se encuentra cerrada.');
    }

    const targetCells = uniqueCellIds.map((cellId) => {
      const cell = fair.cells.find((c) => c.id === cellId);
      if (!cell || cell.type !== 'stand') {
        throw new BadRequestException('Solo se pueden reservar ubicaciones de tipo Mesa.');
      }
      return cell;
    });

    const todayIso = getParaguayTodayIso(now);
    let reservedDates: string[];
    if (fair.bookingPricingMode === 'both_days_pack') {
      if (fair.dates.some((d) => d < todayIso)) {
        throw new BadRequestException(
          'Esta feria de pack completo tiene fechas que ya pasaron y quedó cerrada.',
        );
      }
      reservedDates = [...fair.dates];
    } else {
      const requested = Array.isArray(input.selectedDates)
        ? Array.from(new Set(input.selectedDates.map((d) => String(d).trim()).filter(Boolean))).sort()
        : [];
      if (requested.length === 0) {
        throw new BadRequestException('Elegí al menos un día disponible para reservar la mesa.');
      }
      for (const d of requested) {
        if (!fair.dates.includes(d)) {
          throw new BadRequestException(`La fecha '${d}' no pertenece a esta feria.`);
        }
        if (d < todayIso) {
          throw new BadRequestException(`El día ${d} ya pasó y se encuentra cerrado.`);
        }
      }
      reservedDates = requested;
    }

    await this.expireStaleHolds(fair.id, now);

    const active = await this.listPublicActiveReservations(fair.id, now);
    const activeEntries = [...active.holds, ...active.confirmed];
    for (const cell of targetCells) {
      const cellBusy = activeEntries.some(
        (r) =>
          r.cellId === cell.id && r.reservedDates.some((d) => reservedDates.includes(d)),
      );
      if (cellBusy) {
        throw new ConflictException(
          `La mesa ${cell.label} ya está reservada o bloqueada temporalmente por otra persona en esa fecha.`,
        );
      }
    }

    const holdMinutes = Math.max(5, fair.holdMinutes || 15);
    const expiresAt = new Date(now.getTime() + holdMinutes * 60_000);
    const sharedHoldToken = randomUUID();

    const reservations: FairReservation[] = targetCells.map((cell) => {
      const unitPrice = cell.price && cell.price > 0 ? cell.price : fair.defaultStandPrice;
      const expectedAmount =
        fair.bookingPricingMode === 'both_days_pack'
          ? unitPrice
          : unitPrice * reservedDates.length;

      return {
        id: `fres-${randomUUID().slice(0, 8)}-${Date.now().toString(36)}`,
        fairId: fair.id,
        tenantId: fair.tenantId,
        cellId: cell.id,
        cellLabel: cell.label,
        reservedDates,
        expectedAmount,
        reportedAmount: null,
        payerName: null,
        customerPhone: input.customerPhone ? input.customerPhone.trim() : null,
        brandName: input.brandName ? input.brandName.trim() : null,
        categoryName: input.categoryName ? input.categoryName.trim() : null,
        productsDescription: input.productsDescription ? input.productsDescription.trim() : null,
        status: 'hold',
        holdToken: sharedHoldToken,
        expiresAt,
        transferId: null,
        confirmedAt: null,
        createdAt: now,
        updatedAt: now,
      };
    });

    if (this.isDbActive()) {
      const placeholders: string[] = [];
      const params: any[] = [];
      reservations.forEach((reservation, idx) => {
        const offset = idx * 20;
        placeholders.push(
          `($${offset + 1},$${offset + 2},$${offset + 3},$${offset + 4},$${offset + 5},$${offset + 6},$${offset + 7},$${offset + 8},$${offset + 9},$${offset + 10},$${offset + 11},$${offset + 12},$${offset + 13},$${offset + 14},$${offset + 15},$${offset + 16},$${offset + 17},$${offset + 18},$${offset + 19},$${offset + 20})`,
        );
        params.push(
          reservation.id,
          reservation.fairId,
          reservation.tenantId,
          reservation.cellId,
          reservation.cellLabel,
          JSON.stringify(reservation.reservedDates),
          reservation.expectedAmount,
          reservation.reportedAmount,
          reservation.payerName,
          reservation.customerPhone,
          reservation.brandName,
          reservation.categoryName,
          reservation.productsDescription,
          reservation.status,
          reservation.holdToken,
          reservation.expiresAt,
          reservation.transferId,
          reservation.confirmedAt,
          reservation.createdAt,
          reservation.updatedAt,
        );
      });

      await this.dbService!.query(
        `INSERT INTO fair_reservations (
          id, fair_id, tenant_id, cell_id, cell_label, reserved_dates_json, expected_amount,
          reported_amount, payer_name, customer_phone, brand_name, category_name, products_description,
          status, hold_token, expires_at, transfer_id, confirmed_at, created_at, updated_at
        ) VALUES ${placeholders.join(', ')}`,
        params,
      );
      return reservations;
    }

    for (let i = reservations.length - 1; i >= 0; i--) {
      this.reservations.unshift(reservations[i]);
    }
    return reservations;
  }

  async findReservationById(fairId: string, reservationId: string): Promise<FairReservation | null> {
    if (this.isDbActive()) {
      const res = await this.dbService!.query<FairReservationRow>(
        `SELECT * FROM fair_reservations WHERE fair_id = $1 AND id = $2 LIMIT 1`,
        [fairId, reservationId],
      );
      return res.rows?.[0] ? this.mapRowToReservation(res.rows[0]) : null;
    }

    return this.reservations.find((r) => r.fairId === fairId && r.id === reservationId) || null;
  }

  async findReservationsByHoldToken(fairId: string, holdToken: string): Promise<FairReservation[]> {
    if (this.isDbActive()) {
      const res = await this.dbService!.query<FairReservationRow>(
        `SELECT * FROM fair_reservations WHERE fair_id = $1 AND hold_token = $2 ORDER BY created_at ASC`,
        [fairId, holdToken],
      );
      return (res.rows || []).map((r) => this.mapRowToReservation(r));
    }

    return this.reservations
      .filter((r) => r.fairId === fairId && r.holdToken === holdToken)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  }

  async confirmHoldWithPayment(
    input: ConfirmFairHoldPaymentInput,
    now: Date = new Date(),
  ): Promise<FairReservation> {
    const group = await this.confirmHoldGroupWithPayment(input, now);
    return group.find((r) => r.id === input.reservationId) || group[0];
  }

  async confirmHoldGroupWithPayment(
    input: ConfirmFairHoldPaymentInput,
    now: Date = new Date(),
  ): Promise<FairReservation[]> {
    const group = await this.findReservationsByHoldToken(input.fairId, input.holdToken);
    if (!group.some((r) => r.id === input.reservationId)) {
      const existing = await this.findReservationById(input.fairId, input.reservationId);
      if (!existing) {
        throw new NotFoundException('Reserva temporal no encontrada.');
      }
      throw new ForbiddenException('Token de bloqueo temporal inválido.');
    }

    if (group.some((r) => r.status === 'cancelled')) {
      throw new BadRequestException('Esta reserva ya fue cancelada.');
    }
    if (group.every((r) => r.status === 'confirmed')) {
      return group;
    }
    if (
      group.some(
        (r) => r.status === 'expired' || (r.status === 'hold' && r.expiresAt.getTime() <= now.getTime()),
      )
    ) {
      await this.expireStaleHolds(input.fairId, now);
      throw new BadRequestException(
        'El tiempo de reserva temporal venció. Volvé a seleccionar las mesas para iniciar un nuevo bloqueo.',
      );
    }

    const updatedGroup: FairReservation[] = group.map((item) => ({
      ...item,
      reportedAmount: Math.round(Number(item.expectedAmount)),
      payerName: input.payerName.trim(),
      customerPhone: input.customerPhone.trim(),
      brandName: input.brandName.trim(),
      categoryName: input.categoryName ? input.categoryName.trim() : null,
      productsDescription: input.productsDescription ? input.productsDescription.trim() : null,
      status: 'confirmed',
      transferId: input.transferId,
      confirmedAt: now,
      updatedAt: now,
    }));

    if (this.isDbActive()) {
      await this.dbService!.query(
        `UPDATE fair_reservations
         SET reported_amount = expected_amount,
             payer_name = $1,
             customer_phone = $2,
             brand_name = $3,
             category_name = $4,
             products_description = $5,
             status = 'confirmed',
             transfer_id = $6,
             confirmed_at = $7,
             updated_at = $7
         WHERE fair_id = $8 AND hold_token = $9 AND status = 'hold'`,
        [
          input.payerName.trim(),
          input.customerPhone.trim(),
          input.brandName.trim(),
          input.categoryName ? input.categoryName.trim() : null,
          input.productsDescription ? input.productsDescription.trim() : null,
          input.transferId,
          now,
          input.fairId,
          input.holdToken,
        ],
      );
      return updatedGroup;
    }

    const updatedMap = new Map(updatedGroup.map((u) => [u.id, u]));
    for (let i = 0; i < this.reservations.length; i++) {
      const replacement = updatedMap.get(this.reservations[i].id);
      if (replacement) {
        this.reservations[i] = replacement;
      }
    }
    return updatedGroup;
  }

  async releaseHold(
    fairId: string,
    reservationId: string,
    holdToken: string,
  ): Promise<FairReservation> {
    const existing = await this.findReservationById(fairId, reservationId);
    if (!existing) {
      throw new NotFoundException('Reserva temporal no encontrada.');
    }
    if (existing.holdToken !== holdToken) {
      throw new ForbiddenException('Token de bloqueo temporal inválido.');
    }
    if (existing.status === 'confirmed') {
      throw new BadRequestException('No podés liberar una mesa que ya fue confirmada y pagada.');
    }

    const now = new Date();
    const updated: FairReservation = { ...existing, status: 'cancelled', updatedAt: now };

    if (this.isDbActive()) {
      await this.dbService!.query(
        `UPDATE fair_reservations SET status = 'cancelled', updated_at = $1
         WHERE fair_id = $2 AND hold_token = $3 AND status = 'hold'`,
        [now, fairId, holdToken],
      );
      return updated;
    }

    for (let i = 0; i < this.reservations.length; i++) {
      const r = this.reservations[i];
      if (r.fairId === fairId && r.holdToken === holdToken && r.status === 'hold') {
        this.reservations[i] = { ...r, status: 'cancelled', updatedAt: now };
      }
    }
    return updated;
  }

  async updateReservationStatusByOwner(
    tenantId: string,
    fairId: string,
    reservationId: string,
    status: 'confirmed' | 'cancelled',
  ): Promise<FairReservation> {
    const existing = await this.findReservationById(fairId, reservationId);
    if (!existing || existing.tenantId !== tenantId) {
      throw new NotFoundException('Reserva de feria no encontrada.');
    }

    const now = new Date();
    const updated: FairReservation = {
      ...existing,
      status,
      confirmedAt: status === 'confirmed' ? existing.confirmedAt || now : existing.confirmedAt,
      updatedAt: now,
    };

    if (this.isDbActive()) {
      await this.dbService!.query(
        `UPDATE fair_reservations
         SET status = $1, confirmed_at = $2, updated_at = $3
         WHERE id = $4 AND tenant_id = $5`,
        [status, updated.confirmedAt, now, reservationId, tenantId],
      );
      return updated;
    }

    const idx = this.reservations.findIndex((r) => r.id === reservationId && r.tenantId === tenantId);
    if (idx >= 0) this.reservations[idx] = updated;
    return updated;
  }
}
