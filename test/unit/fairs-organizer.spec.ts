import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { DDL_SCHEMA_SQL } from '../../src/infrastructure/database/schema';
import { FairsRepository } from '../../src/infrastructure/repositories/fairs.repository';
import {
  FairsController,
  PublicFairsController,
} from '../../src/presentation/controllers/fairs.controller';
import {
  buildDefaultFairGrid,
  FairCell,
} from '../../src/core/application/ports/fairs.ports';
import {
  InMemoryMembershipRepository,
  InMemoryMerchantRepository,
  InMemoryTransferRepository,
} from '../../src/infrastructure/repositories/in-memory.repositories';
import { VerifyTransferUseCase } from '../../src/core/application/use-cases/transfers/verify-transfer.use-case';
import { ClaimTransferUseCase } from '../../src/core/application/use-cases/transfers/claim-transfer.use-case';
import { TenantContext } from '../../src/presentation/interceptors/tenant-context.service';
import { Transfer } from '../../src/core/domain/entities/transfer.entity';

describe('Fair Organizer Module (Matrix, Doors, Cinemark Hold & SIPAP Payment)', () => {
  let fairRepo: FairsRepository;
  let transferRepo: InMemoryTransferRepository;
  let merchantRepo: InMemoryMerchantRepository;
  let membershipRepo: InMemoryMembershipRepository;
  let verifyUseCase: VerifyTransferUseCase;
  let claimUseCase: ClaimTransferUseCase;
  let fairsController: FairsController;
  let publicController: PublicFairsController;

  const futureDate = (daysAhead: number): string => {
    const pyMs = Date.now() - 3 * 3600 * 1000 + daysAhead * 86400_000;
    return new Date(pyMs).toISOString().slice(0, 10);
  };

  beforeEach(() => {
    merchantRepo = new InMemoryMerchantRepository();
    membershipRepo = new InMemoryMembershipRepository();
    transferRepo = new InMemoryTransferRepository();
    fairRepo = new FairsRepository(undefined, merchantRepo);
    verifyUseCase = new VerifyTransferUseCase(transferRepo);
    claimUseCase = new ClaimTransferUseCase(transferRepo, membershipRepo);
    fairsController = new FairsController(fairRepo);
    publicController = new PublicFairsController(
      fairRepo,
      verifyUseCase,
      claimUseCase,
      membershipRepo,
    );
  });

  it('defines DDL tables for is_fair_organizer, fairs and fair_reservations', () => {
    expect(DDL_SCHEMA_SQL).toContain('is_fair_organizer');
    expect(DDL_SCHEMA_SQL).toContain('CREATE TABLE IF NOT EXISTS fairs');
    expect(DDL_SCHEMA_SQL).toContain('CREATE TABLE IF NOT EXISTS fair_reservations');
  });

  it('enforces SuperAdmin fair-organizer gate before allowing fair creation', async () => {
    const d1 = futureDate(3);

    await expect(
      fairRepo.createFair({
        tenantId: 'comercio-no-habilitado',
        title: 'Feria Bloqueada',
        dates: [d1],
        defaultStandPrice: 150000,
        gridRows: 5,
        gridCols: 5,
      }),
    ).rejects.toThrow(ForbiddenException);

    await fairsController.toggleOrganizer('comercio-feria', { enabled: true });
    const listRes = await fairsController.listOrganizers();
    expect(listRes.tenantIds).toContain('comercio-feria');

    await TenantContext.run(
      { tenantId: 'comercio-feria', userId: 'usr-owner-feria', role: 'MERCHANT_OWNER' },
      async () => {
        const status = await fairsController.getMerchantFairsStatus();
        expect(status.isFairOrganizer).toBe(true);
      },
    );
  });

  it('validates entrances/exits in custom matrices and auto-closes fairs whose dates passed', async () => {
    await fairRepo.setFairOrganizerEnabled('org-feria', true);
    const futureDay = futureDate(4);

    // Reject grid with no doors
    const noDoorCells: FairCell[] = [
      { id: 'r0c0', row: 0, col: 0, type: 'stand', label: 'M1', price: 100000 },
      { id: 'r0c1', row: 0, col: 1, type: 'aisle', label: 'Pasillo' },
    ];
    await expect(
      fairRepo.createFair({
        tenantId: 'org-feria',
        title: 'Sin Puertas',
        dates: [futureDay],
        defaultStandPrice: 100000,
        gridRows: 1,
        gridCols: 2,
        cells: noDoorCells,
      }),
    ).rejects.toThrow(BadRequestException);

    // Single combined entrance_exit satisfies both entrance and exit
    const sharedDoorCells: FairCell[] = [
      { id: 'r0c0', row: 0, col: 0, type: 'entrance_exit', label: 'Puerta Única' },
      { id: 'r0c1', row: 0, col: 1, type: 'stand', label: 'M1', price: 100000 },
    ];
    const sharedDoorFair = await fairRepo.createFair({
      tenantId: 'org-feria',
      title: 'Feria Puerta Unica',
      slug: 'puerta-unica',
      dates: [futureDay],
      defaultStandPrice: 100000,
      gridRows: 1,
      gridCols: 2,
      cells: sharedDoorCells,
    });
    expect(sharedDoorFair.status).toBe('open');

    // Fair whose only date is yesterday is marked closed automatically and refuses holds
    const pastDay = futureDate(-2);
    const closedFair = await fairRepo.createFair({
      tenantId: 'org-feria',
      title: 'Feria Pasada',
      slug: 'feria-pasada',
      dates: [pastDay],
      defaultStandPrice: 120000,
      gridRows: 5,
      gridCols: 5,
    });
    expect(closedFair.isAllDatesPast).toBe(true);
    expect(closedFair.status).toBe('closed');

    await expect(
      fairRepo.createHold({
        slug: 'feria-pasada',
        cellId: 'r0c0',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('supports 2-day fairs as both-days pack or per-day unit reservations', async () => {
    await fairRepo.setFairOrganizerEnabled('org-multi', true);
    const day1 = futureDate(5);
    const day2 = futureDate(6);

    const perDayFair = await fairRepo.createFair({
      tenantId: 'org-multi',
      title: 'Feria Dos Dias',
      slug: 'feria-dos-dias',
      dates: [day1, day2],
      bookingPricingMode: 'per_day',
      defaultStandPrice: 80000,
      gridRows: 5,
      gridCols: 5,
      cells: buildDefaultFairGrid(5, 5, 80000),
    });
    expect(perDayFair.bookingPricingMode).toBe('per_day');

    // Exhibitor A holds r0c0 for day1 only (80.000)
    const holdDay1 = await fairRepo.createHold({
      slug: 'feria-dos-dias',
      cellId: 'r0c0',
      selectedDates: [day1],
    });
    expect(holdDay1.expectedAmount).toBe(80000);
    expect(holdDay1.reservedDates).toEqual([day1]);

    // Exhibitor B CAN hold the same stand r0c0 on day2 because mode is per_day
    const holdDay2 = await fairRepo.createHold({
      slug: 'feria-dos-dias',
      cellId: 'r0c0',
      selectedDates: [day2],
    });
    expect(holdDay2.reservedDates).toEqual([day2]);

    // Pack mode reserves both dates together in one block
    await fairRepo.createFair({
      tenantId: 'org-multi',
      title: 'Feria Pack Completo',
      slug: 'feria-pack',
      dates: [day1, day2],
      bookingPricingMode: 'both_days_pack',
      defaultStandPrice: 150000,
      gridRows: 5,
      gridCols: 5,
    });
    const packHold = await fairRepo.createHold({
      slug: 'feria-pack',
      cellId: 'r0c0',
    });
    expect(packHold.expectedAmount).toBe(150000);
    expect(packHold.reservedDates).toEqual([day1, day2]);
  });

  it('enforces Cinemark hold locks, releases expired holds, and confirms via SIPAP transfer anti-replay', async () => {
    const tenantSlug = 'comercio-franco';
    await fairRepo.setFairOrganizerEnabled(tenantSlug, true);

    const d1 = futureDate(2);
    const fair = await fairRepo.createFair({
      tenantId: tenantSlug,
      title: 'Feria Artesanal',
      slug: 'feria-artesanal',
      dates: [d1],
      bookingPricingMode: 'both_days_pack',
      defaultStandPrice: 150000,
      gridRows: 5,
      gridCols: 5,
      holdMinutes: 15,
      categories: [
        { id: 'c1', name: 'Gastronomía', description: 'Comida y pastelería' },
      ],
    });

    const t0 = new Date('2026-12-01T14:00:00.000Z');
    const hold1 = await fairRepo.createHold(
      {
        slug: 'feria-artesanal',
        cellId: 'r0c0',
      },
      t0,
    );

    // Concurrent user trying same stand during the 15-min hold is rejected
    await expect(
      fairRepo.createHold(
        {
          slug: 'feria-artesanal',
          cellId: 'r0c0',
        },
        new Date(t0.getTime() + 5 * 60_000),
      ),
    ).rejects.toThrow(ConflictException);

    // After 16 minutes, hold1 expires automatically and r0c0 is bookable again
    const tExpired = new Date(t0.getTime() + 16 * 60_000);
    const hold2 = await fairRepo.createHold(
      {
        slug: 'feria-artesanal',
        cellId: 'r0c0',
      },
      tExpired,
    );
    expect(hold2.id).not.toBe(hold1.id);

    // Real flow through PublicFairsController with SIPAP transfer verification
    const publicHold = await publicController.createPublicHold('feria-artesanal', {
      cellId: 'r0c1',
    });

    // Reject mismatched amount
    await expect(
      publicController.confirmHoldPayment('feria-artesanal', publicHold.reservation.id, {
        holdToken: publicHold.holdToken,
        reportedAmount: 100000,
        payerName: 'MARIA GOMEZ',
        customerPhone: '0981555444',
        brandName: 'Dulces Guarani',
        categoryName: 'Gastronomía',
        productsDescription: 'Chipa y alfajores',
      }),
    ).rejects.toThrow(BadRequestException);

    // Before transfer arrives -> stays pending_transfer
    const pendingRes = await publicController.confirmHoldPayment(
      'feria-artesanal',
      publicHold.reservation.id,
      {
        holdToken: publicHold.holdToken,
        reportedAmount: 150000,
        payerName: 'MARIA GOMEZ',
        customerPhone: '0981555444',
        brandName: 'Dulces Guarani',
        categoryName: 'Gastronomía',
        productsDescription: 'Chipa y alfajores',
      },
    );
    expect(pendingRes.confirmed).toBe(false);
    expect(pendingRes.status).toBe('pending_transfer');

    // Transfer arrives in SIPAP for comercio-franco
    await transferRepo.save(
      new Transfer({
        tenantId: tenantSlug,
        operationId: 'SIPAP-FERIA-991',
        operationDate: '2026-11-30',
        payerName: 'MARIA GOMEZ',
        payerBank: 'Banco Itaú',
        amount: 150000,
        status: 'pending',
        createdAt: new Date(),
      }),
    );

    const confirmedRes = await publicController.confirmHoldPayment(
      'feria-artesanal',
      publicHold.reservation.id,
      {
        holdToken: publicHold.holdToken,
        reportedAmount: 150000,
        payerName: 'MARIA GOMEZ',
        customerPhone: '0981555444',
        brandName: 'Dulces Guarani',
        categoryName: 'Gastronomía',
        productsDescription: 'Chipa y alfajores',
      },
    );
    expect(confirmedRes.confirmed).toBe(true);
    expect(confirmedRes.reservation?.status).toBe('confirmed');
    expect(confirmedRes.reservation?.brandName).toBe('Dulces Guarani');

    // Public catalog lists confirmed exhibitor on fair map
    const publicView = await publicController.getPublicFair('feria-artesanal');
    expect(publicView.fair.id).toBe(fair.id);
    expect(publicView.confirmedReservations).toHaveLength(1);
    expect(publicView.confirmedReservations[0].brandName).toBe('Dulces Guarani');

    // Same transfer cannot be reused (anti-replay) on a second stand
    const secondHold = await publicController.createPublicHold('feria-artesanal', {
      cellId: 'r0c2',
    });
    const replayAttempt = await publicController.confirmHoldPayment(
      'feria-artesanal',
      secondHold.reservation.id,
      {
        holdToken: secondHold.holdToken,
        reportedAmount: 150000,
        payerName: 'MARIA GOMEZ',
        customerPhone: '0981999888',
        brandName: 'Otro Stand',
      },
    );
    expect(replayAttempt.confirmed).toBe(false);
  });

  it('returns both merchant UUID id and slug from listOrganizerTenantIds in DB mode so SuperAdmin subscription rows match', async () => {
    const query = jest.fn().mockResolvedValue({
      rows: [{ id: 'uuid-merchant-1', slug: 'feria-asuncion' }],
    });
    const dbRepo = new FairsRepository({ isMemoryMode: false, query } as any);

    const ids = await dbRepo.listOrganizerTenantIds();

    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('SELECT id::text AS id, slug FROM merchants WHERE is_fair_organizer = TRUE'),
    );
    expect(ids).toEqual(['uuid-merchant-1', 'feria-asuncion']);
  });

  it('holds multiple stands under one shared holdToken, rejects tampered amounts, confirms all with one SIPAP transfer, and releases all together', async () => {
    const tenantSlug = 'org-multimesa';
    await fairRepo.setFairOrganizerEnabled(tenantSlug, true);
    const day = futureDate(6);
    const cells: FairCell[] = [
      { id: 'r0c0', row: 0, col: 0, type: 'stand', label: 'M1', price: 150000 },
      { id: 'r0c1', row: 0, col: 1, type: 'stand', label: 'M2', price: 200000 },
      { id: 'r0c2', row: 0, col: 2, type: 'stand', label: 'M3', price: 150000 },
      { id: 'r1c0', row: 1, col: 0, type: 'entrance_exit', label: 'Puerta' },
      { id: 'r1c1', row: 1, col: 1, type: 'stand', label: 'M4', price: 150000 },
    ];

    await fairRepo.createFair({
      tenantId: tenantSlug,
      title: 'Feria Multi Mesa',
      slug: 'feria-multimesa',
      dates: [day],
      defaultStandPrice: 150000,
      gridRows: 2,
      gridCols: 3,
      cells,
    });

    // 1. Reserve 2 stands together
    const multiHold = await publicController.createPublicHold('feria-multimesa', {
      cellIds: ['r0c0', 'r0c1'],
      selectedDates: [day],
    });
    expect(multiHold.reservations).toHaveLength(2);
    expect(multiHold.totalExpectedAmount).toBe(350000);

    // Another user cannot hold r0c1 while r0c0+r0c1 are locked
    await expect(
      publicController.createPublicHold('feria-multimesa', {
        cellIds: ['r0c1'],
        selectedDates: [day],
      }),
    ).rejects.toThrow(ConflictException);

    // 2. Tampered reportedAmount is rejected
    await expect(
      publicController.confirmHoldPayment('feria-multimesa', multiHold.reservation.id, {
        holdToken: multiHold.holdToken,
        reportedAmount: 150000,
        payerName: 'CARLOS BENITEZ',
        customerPhone: '0981222333',
        brandName: 'Tienda Michis',
      }),
    ).rejects.toThrow(BadRequestException);

    // 3. Combined SIPAP transfer confirms both stands atomically
    await transferRepo.save(
      new Transfer({
        tenantId: tenantSlug,
        operationId: 'SIPAP-MULTI-001',
        operationDate: day,
        payerName: 'CARLOS BENITEZ',
        payerBank: 'Ueno Bank',
        amount: 350000,
        status: 'pending',
        createdAt: new Date(),
      }),
    );

    const confirmRes = await publicController.confirmHoldPayment(
      'feria-multimesa',
      multiHold.reservation.id,
      {
        holdToken: multiHold.holdToken,
        reportedAmount: 350000,
        payerName: 'CARLOS BENITEZ',
        customerPhone: '0981222333',
        brandName: 'Tienda Michis',
      },
    );
    expect(confirmRes.confirmed).toBe(true);
    expect(confirmRes.reservations).toHaveLength(2);
    expect(confirmRes.totalExpectedAmount).toBe(350000);

    const publicAfterConfirm = await publicController.getPublicFair('feria-multimesa');
    expect(publicAfterConfirm.confirmedReservations).toHaveLength(2);

    // 4. Multi-stand hold release cancels all linked holds together
    const releaseHoldGroup = await publicController.createPublicHold('feria-multimesa', {
      cellIds: ['r0c2', 'r1c1'],
      selectedDates: [day],
    });
    expect(releaseHoldGroup.reservations).toHaveLength(2);
    await publicController.releaseHold('feria-multimesa', releaseHoldGroup.reservation.id, {
      holdToken: releaseHoldGroup.holdToken,
    });
    const afterRelease = await publicController.getPublicFair('feria-multimesa');
    expect(afterRelease.holds).toHaveLength(0);
  });
});
