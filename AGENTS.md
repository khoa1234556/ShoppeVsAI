# Repository guide

ShoppeVsAI is an npm-workspaces monorepo for a multi-vendor marketplace.

## Ngôn ngữ phản hồi

- Luôn trả lời người dùng bằng tiếng Việt.
- Khi dùng thuật ngữ chuyên ngành tiếng Anh, giải thích nghĩa tiếng Việt ngay sau thuật ngữ đó, ví dụ: `middleware` (phần mềm trung gian xử lý yêu cầu).

## Project structure

- `apps/web`: React + TypeScript storefront and role-based workspace UI. `src/App.tsx` owns routing and workspace navigation; feature screens and the typed API client are in `src/`.
- `apps/api`: NestJS modular monolith. REST routes use the `/api/v1` prefix; feature modules generally pair controllers/DTOs with services.
- `apps/api/prisma`: Prisma schema, migrations, and seed for MySQL 8.
- `apps/image-search`: optional FastAPI service used by visual search for local CLIP image matching.
- `docs/architecture.md`: domain model and order lifecycle. `README.md`: local setup and feature workflows.

## Commands

Run from the repository root:

| Purpose | Command |
|---|---|
| Start API in watch mode | `npm run dev:api` |
| Start web dev server | `npm run dev:web` |
| Build API and web | `npm run build` |
| Type-check API and web | `npm run lint` |
| Run all API Jest tests | `npm test` |
| Run one API spec | `npm test --workspace apps/api -- --runTestsByPath src/auth/auth.service.spec.ts` |
| Generate Prisma client | `npm run db:generate` |
| Apply committed migrations | `npm run db:migrate` |
| Seed local data | `npm run db:seed` |

API tests use Jest and `ts-jest`; spec files are `*.spec.ts` under `apps/api/src`. There is no web test script. CI runs `npm ci`, `npm run build`, and `npm test` with Node 22.

For environment setup, follow `README.md` and `apps/api/.env.example`. The API depends on MySQL started with Docker Compose; wait for its health check before applying migrations.

## Implementation conventions

- Put feature logic in the owning NestJS service. Controllers expose routes and delegate; validate request DTOs with `class-validator`. The global `ValidationPipe` transforms input and rejects unknown properties.
- Protect authenticated routes with `SessionGuard`; use platform-admin or shop-role guards where needed. Verify workspace membership and resource ownership in the API rather than trusting client-supplied IDs.
- Make web API calls through typed functions in `apps/web/src/api.ts`. Keep response types aligned with the API. The shared request helper sends HttpOnly-cookie credentials and surfaces non-success responses as errors.
- Use TanStack Query for server state and invalidate relevant feature query keys after mutations. Forms commonly use React Hook Form with Zod schemas/resolvers. Keep role access and navigation consistent with `apps/web/src/App.tsx`.
- Store money as integer VND values (`*Vnd`). Order creation, stock, voucher budgets, and ledger changes rely on transactions and conditional updates; preserve these invariants. Order creation requires an `Idempotency-Key`.
- For Prisma model changes, update `schema.prisma`, add an additive migration under `apps/api/prisma/migrations`, then regenerate the client. `npm run db:migrate` deploys committed migrations to the configured existing database; do not reset or replace it with a new/shadow database. Keep seed data repeatable.
- Uploaded product and avatar media use `UPLOAD_DIR` (default `uploads`). Preserve the MIME-type and size checks in `apps/api/src/shops/media-storage.ts`. Visual search runs in the separate optional service and uses `IMAGE_SEARCH_*` configuration.

