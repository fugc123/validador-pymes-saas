# Feature: Fair Organizer Module ("Modo Dueño de Feria")

- **Branch**: `feat/fair-organizer-module`
- **TDD mode**: off (Jest unit suites + `tsc --noEmit` + `npm run build` + `npm --prefix client run build`)

## Checklist
- [x] **T1**: Add `fairs` / `fair_reservations` + `merchants.is_fair_organizer` to `schema.ts`, create `src/core/application/ports/fairs.ports.ts` and `src/infrastructure/repositories/fairs.repository.ts`.
- [x] **T2**: Create `src/presentation/controllers/fairs.controller.ts` (`FairsController` + `PublicFairsController`) and register in `src/app.module.ts`.
- [x] **T3**: Add SuperAdmin toggle in `SuperAdminPanel.tsx`, create `OwnerFairsPanel.tsx` & integrate in `OwnerDashboard.tsx`, create `PublicFairView.tsx` & wire `/feria/:slug` in `App.tsx`.
- [x] **T4**: Create `test/unit/fairs-organizer.spec.ts`, verify `npx tsc --noEmit`, `npm run build`, `npm --prefix client run build`, `npm test` (34 suites, 380 tests passed), and prepare merge to `main`.
