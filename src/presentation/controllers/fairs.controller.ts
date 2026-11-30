import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  NotFoundException,
  Optional,
  Param,
  Patch,
  Post,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  Allow,
  IsArray,
  IsBoolean,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { Roles } from '../decorators/roles.decorator';
import { RolesGuard } from '../guards/roles.guard';
import { TenantGuard } from '../guards/tenant.guard';
import { TenantContextInterceptor } from '../interceptors/tenant-context.interceptor';
import { TenantContext } from '../interceptors/tenant-context.service';
import { IMembershipRepository } from '../../core/application/ports/auth.ports';
import {
  FairBookingPricingMode,
  FairCategoryInfo,
  FairCell,
  IFairRepository,
} from '../../core/application/ports/fairs.ports';
import { VerifyTransferUseCase } from '../../core/application/use-cases/transfers/verify-transfer.use-case';
import { ClaimTransferUseCase } from '../../core/application/use-cases/transfers/claim-transfer.use-case';

export class ToggleFairOrganizerDto {
  @IsBoolean()
  enabled!: boolean;
}

export class CreateFairDto {
  @IsString()
  @MaxLength(200)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  slug?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string | null;

  @IsArray()
  dates!: string[];

  @IsOptional()
  @Allow()
  bookingPricingMode?: FairBookingPricingMode;

  @IsNumber()
  defaultStandPrice!: number;

  @IsNumber()
  gridRows!: number;

  @IsNumber()
  gridCols!: number;

  @IsOptional()
  @IsArray()
  cells?: FairCell[];

  @IsOptional()
  @IsArray()
  categories?: FairCategoryInfo[];

  @IsOptional()
  @IsNumber()
  holdMinutes?: number;
}

export class UpdateFairDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string | null;

  @IsOptional()
  @IsArray()
  dates?: string[];

  @IsOptional()
  @Allow()
  bookingPricingMode?: FairBookingPricingMode;

  @IsOptional()
  @IsNumber()
  defaultStandPrice?: number;

  @IsOptional()
  @IsNumber()
  gridRows?: number;

  @IsOptional()
  @IsNumber()
  gridCols?: number;

  @IsOptional()
  @IsArray()
  cells?: FairCell[];

  @IsOptional()
  @IsArray()
  categories?: FairCategoryInfo[];

  @IsOptional()
  @IsNumber()
  holdMinutes?: number;

  @IsOptional()
  @Allow()
  status?: 'open' | 'closed';
}

export class UpdateFairReservationStatusDto {
  @Allow()
  status!: 'confirmed' | 'cancelled';
}

export class CreateFairHoldDto {
  @IsString()
  @MaxLength(60)
  cellId!: string;

  @IsOptional()
  @IsArray()
  selectedDates?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(200)
  brandName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  customerPhone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  categoryName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  productsDescription?: string;
}

export class ConfirmFairPaymentDto {
  @IsString()
  @MaxLength(120)
  holdToken!: string;

  @IsNumber()
  reportedAmount!: number;

  @IsString()
  @MaxLength(200)
  payerName!: string;

  @IsString()
  @MaxLength(50)
  customerPhone!: string;

  @IsString()
  @MaxLength(200)
  brandName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  categoryName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  productsDescription?: string;
}

export class ReleaseFairHoldDto {
  @IsString()
  @MaxLength(120)
  holdToken!: string;
}

@Controller('fairs')
@UseGuards(RolesGuard, TenantGuard)
@UseInterceptors(TenantContextInterceptor)
export class FairsController {
  constructor(
    @Inject('IFairRepository')
    private readonly fairRepo: IFairRepository,
  ) {}

  private requireTenantId(): string {
    try {
      return TenantContext.getTenantId();
    } catch {
      throw new ForbiddenException('Se requiere un comercio activo para operar ferias.');
    }
  }

  @Get('superadmin/organizers')
  @Roles('SUPER_ADMIN')
  @HttpCode(HttpStatus.OK)
  async listOrganizers() {
    const tenantIds = await this.fairRepo.listOrganizerTenantIds();
    return { tenantIds };
  }

  @Patch('superadmin/organizers/:tenantId')
  @Roles('SUPER_ADMIN')
  @HttpCode(HttpStatus.OK)
  async toggleOrganizer(
    @Param('tenantId') tenantId: string,
    @Body() dto: ToggleFairOrganizerDto,
  ) {
    const enabled = await this.fairRepo.setFairOrganizerEnabled(tenantId, Boolean(dto.enabled));
    return { tenantId, enabled };
  }

  @Get('merchant/status')
  @Roles('MERCHANT_OWNER', 'SUPER_ADMIN')
  @HttpCode(HttpStatus.OK)
  async getMerchantFairsStatus() {
    const tenantId = this.requireTenantId();
    const isFairOrganizer = await this.fairRepo.isFairOrganizerEnabled(tenantId);
    const fairs = isFairOrganizer ? await this.fairRepo.listFairsByTenant(tenantId) : [];
    return { isFairOrganizer, fairs };
  }

  @Post('merchant')
  @Roles('MERCHANT_OWNER', 'SUPER_ADMIN')
  @HttpCode(HttpStatus.CREATED)
  async createFair(@Body() dto: CreateFairDto) {
    const tenantId = this.requireTenantId();
    return this.fairRepo.createFair({
      tenantId,
      title: dto.title,
      slug: dto.slug,
      description: dto.description,
      dates: dto.dates,
      bookingPricingMode: dto.bookingPricingMode,
      defaultStandPrice: Number(dto.defaultStandPrice),
      gridRows: Number(dto.gridRows),
      gridCols: Number(dto.gridCols),
      cells: dto.cells,
      categories: dto.categories,
      holdMinutes: dto.holdMinutes,
    });
  }

  @Patch('merchant/:fairId')
  @Roles('MERCHANT_OWNER', 'SUPER_ADMIN')
  @HttpCode(HttpStatus.OK)
  async updateFair(@Param('fairId') fairId: string, @Body() dto: UpdateFairDto) {
    const tenantId = this.requireTenantId();
    return this.fairRepo.updateFair(tenantId, fairId, dto);
  }

  @Get('merchant/:fairId/reservations')
  @Roles('MERCHANT_OWNER', 'SUPER_ADMIN')
  @HttpCode(HttpStatus.OK)
  async listFairReservations(@Param('fairId') fairId: string) {
    const tenantId = this.requireTenantId();
    await this.fairRepo.assertFairOrganizerEnabled(tenantId);
    const fair = await this.fairRepo.findFairById(tenantId, fairId);
    if (!fair) {
      throw new NotFoundException('Feria no encontrada.');
    }
    const reservations = await this.fairRepo.listReservationsByFair(tenantId, fairId);
    return { reservations };
  }

  @Patch('merchant/:fairId/reservations/:resId/status')
  @Roles('MERCHANT_OWNER', 'SUPER_ADMIN')
  @HttpCode(HttpStatus.OK)
  async updateReservationStatus(
    @Param('fairId') fairId: string,
    @Param('resId') resId: string,
    @Body() dto: UpdateFairReservationStatusDto,
  ) {
    const tenantId = this.requireTenantId();
    await this.fairRepo.assertFairOrganizerEnabled(tenantId);
    if (dto.status !== 'confirmed' && dto.status !== 'cancelled') {
      throw new BadRequestException('Estado inválido para reserva de feria.');
    }
    return this.fairRepo.updateReservationStatusByOwner(tenantId, fairId, resId, dto.status);
  }
}

@Controller('public/fairs')
export class PublicFairsController {
  constructor(
    @Inject('IFairRepository')
    private readonly fairRepo: IFairRepository,
    private readonly verifyTransferUseCase: VerifyTransferUseCase,
    private readonly claimTransferUseCase: ClaimTransferUseCase,
    @Optional()
    @Inject('IMembershipRepository')
    private readonly membershipRepo?: IMembershipRepository,
  ) {}

  @Get(':slug')
  @HttpCode(HttpStatus.OK)
  async getPublicFair(@Param('slug') slug: string) {
    const fair = await this.fairRepo.findFairBySlug(slug);
    if (!fair) {
      throw new NotFoundException(`No se encontró ninguna feria con el enlace '${slug}'.`);
    }
    const activity = await this.fairRepo.listPublicActiveReservations(fair.id);
    return {
      fair: {
        id: fair.id,
        title: fair.title,
        slug: fair.slug,
        description: fair.description,
        dates: fair.dates,
        openDates: fair.openDates,
        isAllDatesPast: fair.isAllDatesPast,
        bookingPricingMode: fair.bookingPricingMode,
        defaultStandPrice: fair.defaultStandPrice,
        gridRows: fair.gridRows,
        gridCols: fair.gridCols,
        cells: fair.cells,
        categories: fair.categories,
        holdMinutes: fair.holdMinutes,
        status: fair.status,
      },
      holds: activity.holds,
      confirmedReservations: activity.confirmed,
    };
  }

  @Post(':slug/holds')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @HttpCode(HttpStatus.CREATED)
  async createPublicHold(@Param('slug') slug: string, @Body() dto: CreateFairHoldDto) {
    const reservation = await this.fairRepo.createHold({
      slug,
      cellId: dto.cellId,
      selectedDates: dto.selectedDates,
      brandName: dto.brandName,
      customerPhone: dto.customerPhone,
      categoryName: dto.categoryName,
      productsDescription: dto.productsDescription,
    });

    return {
      reservation: {
        id: reservation.id,
        fairId: reservation.fairId,
        cellId: reservation.cellId,
        cellLabel: reservation.cellLabel,
        reservedDates: reservation.reservedDates,
        expectedAmount: reservation.expectedAmount,
        status: reservation.status,
        expiresAt: reservation.expiresAt,
      },
      holdToken: reservation.holdToken,
    };
  }

  @Post(':slug/holds/:reservationId/confirm-payment')
  @Throttle({ default: { limit: 12, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  async confirmHoldPayment(
    @Param('slug') slug: string,
    @Param('reservationId') reservationId: string,
    @Body() dto: ConfirmFairPaymentDto,
  ) {
    const fair = await this.fairRepo.findFairBySlug(slug);
    if (!fair) {
      throw new NotFoundException(`Feria '${slug}' no encontrada.`);
    }

    const existing = await this.fairRepo.findReservationById(fair.id, reservationId);
    if (!existing) {
      throw new NotFoundException('Reserva temporal no encontrada.');
    }

    const brandName = (dto.brandName || '').trim();
    const customerPhone = (dto.customerPhone || '').trim();
    const payerName = (dto.payerName || '').trim();
    const reportedAmount = Math.round(Number(dto.reportedAmount || 0));

    if (brandName.length < 2) {
      throw new BadRequestException('Ingresá el nombre del feriante o de tu tienda.');
    }
    if (customerPhone.replace(/\D/g, '').length < 6) {
      throw new BadRequestException('Ingresá un número de teléfono válido para que la organizadora pueda contactarte.');
    }
    if (payerName.length < 2) {
      throw new BadRequestException('Ingresá el nombre completo del titular de la cuenta que envió la transferencia.');
    }
    if (reportedAmount !== existing.expectedAmount) {
      throw new BadRequestException(
        `El monto transferido informado (Gs. ${reportedAmount.toLocaleString('es-PY')}) no coincide con el precio de la mesa (Gs. ${existing.expectedAmount.toLocaleString('es-PY')}).`,
      );
    }

    const verifyRes = await this.verifyTransferUseCase.execute({
      tenantId: fair.tenantId,
      amount: existing.expectedAmount,
      payerFilter: payerName,
      maxAgeMinutes: 180,
    });

    if (!verifyRes.found || verifyRes.transfers.length === 0) {
      return {
        confirmed: false,
        status: 'pending_transfer',
        message:
          verifyRes.replayDetected
            ? 'Esa transferencia ya fue utilizada anteriormente para otra operación. Realizá una transferencia nueva o revisá el titular.'
            : 'Todavía no detectamos esa transferencia en el banco. Tu mesa sigue bloqueada mientras corre el reloj; probá de nuevo en unos segundos.',
      };
    }

    let claimUserId = 'usr-admin-1';
    if (this.membershipRepo) {
      try {
        const members = await this.membershipRepo.findMembersByMerchant(fair.tenantId);
        const owner = members.find((m) => m.role === 'MERCHANT_OWNER' && m.isActive) || members[0];
        if (owner?.userId) {
          claimUserId = owner.userId;
        }
      } catch {
        // Fallback to system admin if membership lookup fails in test
      }
    }

    const selectedTransfer = verifyRes.transfers[0];
    await this.claimTransferUseCase.execute({
      tenantId: fair.tenantId,
      transferId: selectedTransfer.id,
      cashierUserId: claimUserId,
    });

    const confirmedRes = await this.fairRepo.confirmHoldWithPayment({
      fairId: fair.id,
      reservationId: existing.id,
      holdToken: dto.holdToken,
      reportedAmount,
      payerName,
      customerPhone,
      brandName,
      categoryName: dto.categoryName,
      productsDescription: dto.productsDescription,
      transferId: selectedTransfer.id,
    });

    return {
      confirmed: true,
      status: 'confirmed',
      message: `¡Pago verificado! La mesa ${confirmedRes.cellLabel} ya quedó confirmada para ${confirmedRes.brandName}.`,
      reservation: confirmedRes,
    };
  }

  @Post(':slug/holds/:reservationId/release')
  @HttpCode(HttpStatus.OK)
  async releaseHold(
    @Param('slug') slug: string,
    @Param('reservationId') reservationId: string,
    @Body() dto: ReleaseFairHoldDto,
  ) {
    const fair = await this.fairRepo.findFairBySlug(slug);
    if (!fair) {
      throw new NotFoundException(`Feria '${slug}' no encontrada.`);
    }
    const released = await this.fairRepo.releaseHold(fair.id, reservationId, dto.holdToken);
    return { status: 'released', reservation: released };
  }
}
