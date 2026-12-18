# Copilot instructions

## Repository overview

ShoppeVsAI is an npm-workspaces monorepo:

- `apps/web` is a React + TypeScript storefront and role-based workspace UI. `App.tsx` owns routing and the top-level workspace selection; feature screens and the typed API client live in neighboring source files.
- `apps/api` is a NestJS modular monolith. `main.ts` mounts REST routes under `/api/v1`, applies global DTO validation, configures Swagger, and serves uploaded media. Feature modules generally pair controllers/DTOs with services.
- `apps/api/prisma/schema.prisma` and its migrations define the MySQL 8 data model. The API's global `PrismaModule` provides the shared `PrismaClient`.
- `apps/image-search` is a separate FastAPI service used by the API's visual-search feature for local CLIP image matching. It is optional and requires the `IMAGE_SEARCH_*` settings described in `apps/api/.env.example`.
- `docs/architecture.md` documents the domain model and order lifecycle; `README.md` documents local setup, demo data, and feature workflows.

## Build, test, and lint

Run commands from the repository root:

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

API tests use Jest with `*.spec.ts` files and `ts-jest`; tests are currently under `apps/api/src`. There is no web test script. CI (`.github/workflows/ci.yml`) runs `npm ci`, `npm run build`, and `npm test` with Node 22.

For local setup and required environment variables, follow the PowerShell steps in `README.md` and copy `apps/api/.env.example` to `apps/api/.env`. Start MySQL with Docker Compose and wait for its health check before applying migrations.

## Architecture and implementation conventions

- Keep feature logic in the owning NestJS service; controllers expose routes and pass validated DTO/query data to services. DTOs use `class-validator`; the global `ValidationPipe` transforms input, strips no unknown fields silently, and rejects non-whitelisted fields.
- Protect authenticated routes with `SessionGuard`; apply the relevant platform-admin or shop-role guard for privileged operations. A client-supplied workspace/shop ID is not authorization—verify membership and resource ownership in the API.
- The web client makes API calls through the typed functions in `apps/web/src/api.ts`. That shared request helper includes credentials for the HttpOnly session cookie and converts non-2xx responses into errors. Keep server response types and API client types aligned.
- Use TanStack Query for server state, with feature-specific query keys and invalidation after mutations. Forms commonly use React Hook Form with Zod schemas/resolvers. Keep role/workspace route access consistent with the guards and navigation in `apps/web/src/App.tsx`.
- Keep money as integer VND values (`*Vnd`) across API and persistence. Checkout, inventory, voucher budget, and ledger changes depend on database transactions and conditional updates; preserve those invariants when changing order or finance flows. Order creation uses an `Idempotency-Key`.
- When changing the Prisma model, update `schema.prisma`, add an additive migration under `apps/api/prisma/migrations`, then regenerate the client. `npm run db:migrate` deploys committed migrations to the configured existing database; do not replace this workflow with a schema reset or a new/shadow database. The seed is intended to be repeatable.
- Uploaded product/avatar media uses `UPLOAD_DIR` (default `uploads`); retain the existing MIME type and size limits in `apps/api/src/shops/media-storage.ts`. Visual search is a separate optional service, not part of the NestJS process.

