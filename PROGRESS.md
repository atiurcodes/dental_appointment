# Progress and audit (record what actually happened)

Deadline: 25 Dec 2026 5:00 PM Dhaka (UTC+6). Private submission URL must stay out of this file.

| Phase | Requirement and actual file changes | Commands/results | Status/gap | Commit |
|---|---|---|---|---|
| 1. Init | `api/` (NestJS v12 ESM + core deps), `web/` (Next.js + Tailwind) | `next build` passed | Done | |
| 2.1. Schema & API Core | `api/prisma/schema.prisma`, `api/prisma.config.ts`, `api/src/prisma/*`, `ValidationPipe`, CORS, `/health` | `prisma generate`, `nest build`, `test`, `test:e2e` | Done | |
| 2.2. Migrations & Seed | `20261225042710_init`, `20261225042758_no_overlap_and_checks`, `api/prisma/seed.ts` | `prisma migrate dev`, `prisma db seed` passed | Done | |
| 2.3. Auth & Guards | `api/src/auth/*`, `api/test/auth.e2e-spec.ts` | `npm run test:e2e` (5/5 passed) | Done | |
| 3.1. Patients & Clinic Setup | `api/src/common/time.util.ts`, `api/src/patients/*`, `api/src/dentists/*`, `api/src/treatments/*` | `nest build`, `test:e2e` | Done | |
| 3.2. Booking Engine & Concurrency | `api/src/appointments/*`, `api/test/booking.e2e-spec.ts`, `api/vitest.config.e2e.ts` | `npm run test:e2e` (**13/13 passed**, real parallel `201+409` verified) | Done (ready for commit) | |
| 4. Web UI (Variant C) | | | | |
| 5. QA & Docs | | | | |
| 6. Deploy | | | | |
