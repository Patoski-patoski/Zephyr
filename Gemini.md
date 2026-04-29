# Project Instructions

- **Task:** The aim is to connect our React (frontend) with our IDL and backend API's. I have copied the IDL to the React code in @zephyr_web/src/idl directory, so we may not always need to traverse the @zephyr_program directory

- **Framework:** We use React with Vite.
- **Styling:** Use Tailwind CSS for all styling. Do not write custom CSS.
- **Testing:** All new components must include a Vitest unit test.
- **Tone:** Be concise. Don't explain basic React concepts.

Zephyr is a **decentralized copy trading platform on Solana** with a monorepo structure combining TypeScript backend services, Rust smart contracts, and database tooling.

## Quick Commands

### Workspace-level Commands

```bash
# Build all packages and services
npm run build

# Run all dev services concurrently (backend + indexer + analytics)
npm run dev:all

# Database operations (generates Prisma client, applies migrations)
npm run db:generate
npm run db:migrate:dev
npm run db:migrate:deploy

# Build Rust program
npm run program:build
```

### Individual Service Commands

Each service has its own `npm` scripts. Examples for zephyr-backend:

```bash
# Development mode (with hot-reload via nodemon)
npm run dev --workspace=zephyr-backend

# Build TypeScript to dist/
npm run build --workspace=zephyr-backend

# Run compiled server
npm start --workspace=zephyr-backend

# Tests
npm run test:unit --workspace=zephyr-backend          # Jest unit tests
npm run test:integration --workspace=zephyr-backend   # Mocha integration tests
npm run test:all --workspace=zephyr-backend           # Both

# Code quality
npm run lint --workspace=zephyr-backend               # ESLint
npm run format --workspace=zephyr-backend             # Prettier
```

**Use the same pattern for other services:** `zephyr-indexer`, `zephyr-analytics`, `packages/zephyr-db`, `packages/zephyr-core`, `packages/zephyr-program`

### Running Indexer or Analytics

```bash
npm run indexer:dev                                   # From root
npm run analytics:dev                                 # From root
```

## Architecture Overview

### Monorepo Structure

- **`packages/`** - Shared packages
  - `zephyr-db`: Prisma ORM with database schema & migrations
  - `zephyr-core`: Shared utilities (logger, error handling, serialization, oracle)
  - `zephyr-program`: TypeScript types & IDL for Rust program
- **`zephyr-backend`**: Express.js REST API server (auth, vaults, users, leaderboard, social)
- **`zephyr-indexer`**: Real-time blockchain event listener (Helius webhooks)
- **`zephyr-analytics`**: Event aggregation service for analytics & tier calculations
- **`zephyr_program/`**: Anchor Rust smart contract program
- **`zephyr-program-tests/`**: Rust program integration tests

### Data Flow

1. **Solana Program** (Rust) → emits events (deposits, withdrawals, trades, vault status changes)
2. **Zephyr-Indexer** → listens via Helius webhooks, parses events, writes to PostgreSQL
3. **Zephyr-Backend** → REST API that reads/writes vault data, manages authentication
4. **Zephyr-Analytics** → aggregates metrics, calculates tiers, maintains leaderboards
5. **Database (PostgreSQL)** → shared source of truth (managed via Prisma)

### Key Concepts

- **Master Vault**: User-created vault for copy trading (master traders)
- **Copier Vault**: User follows a master vault to mirror trades
- **Tiers**: Dynamic reputation system based on performance (M1, M2, M3)
- **PDA (Program Derived Address)**: Deterministic on-chain accounts for vaults
- **Risk Config**: On-chain constraints (max loss %, position sizing)
- **Observer Pattern**: Event-driven indexer uses observer pattern for event dispatch

## Key Conventions

### TypeScript

- **Language**: TypeScript 5.9+
- **Module System**: ES modules (not CommonJS)
- **Build Output**: `dist/` directory (do NOT commit)
- **Path Aliases**: Configured in `tsconfig.json` (e.g., `@/services`)

### Database

- **ORM**: Prisma 7.x
- **Schema**: `packages/zephyr-db/prisma/schema.prisma`
- **Migrations**: Auto-generated to `prisma/migrations/` with timestamps
- **Generation**: Run `npm run db:generate` after schema changes
- **Migration Workflow**: 
  - Dev: `npm run db:migrate:dev --workspace=packages/zephyr-db`
  - Deploy: `npm run db:migrate:deploy --workspace=packages/zephyr-db`

### Testing

- **Unit Tests**: Jest (`.test.ts` files)
- **Integration Tests**: Mocha with Chai (`.integration.test.ts` files)
- **Test Config**: 
  - Jest: `jest.config.ts`
  - Mocha: `.mocharc.integration.json`
- **Test Setup**: See `src/tests/setup.ts` for common fixtures
- **Integration Test Environment**: Uses `.env.test` file (not `.env`)

### API & Validation

- **Framework**: Express.js with middleware chain
- **Schema Validation**: Zod for request/response validation
- **Error Handling**: Custom `ApiError` class with HTTP status codes
- **Middleware Order**: auth → rate limiting → request logger → routes
- **OpenAPI**: Documented in `openapi.yaml`

### Logging

- **Logger**: Winston configured in `src/config/logger.ts`
- **Service Name**: Via `SERVICE_NAME` env var (used by all services)
- **Output**: JSON format to console + file (logs/ directory)

### Solana Integration

- **RPC**: Via `@solana/web3.js`
- **Program Client**: Anchor framework client (auto-generated from IDL)
- **Signature Verification**: TweetNaCl for wallet auth
- **Workspace**: Configured in `Anchor.toml` in program directory

### Rust Program (Anchor)

- **Framework**: Anchor 0.32.1
- **Edition**: 2021
- **CPI**: Enabled for cross-program invocations
- **IDL**: Auto-generated to `zephyr_program/packages/zephyr-program/src/idl/zephyr.json`
- **Build**: `npm run program:build` or `cd zephyr_program && anchor build`

## File Organization Patterns

### Backend Services (zephyr-backend, zephyr-indexer, zephyr-analytics)

```bash
src/
├── config/           # Configuration (logger, constants)
├── middleware/       # Express middleware
├── routes/           # API route handlers
├── services/         # Business logic (repositories, event handlers)
├── utils/            # Utilities & helpers
├── types/            # TypeScript interfaces (if not in generated)
├── tests/            # Test files (mirrors src/ structure)
└── index.ts          # Entry point
```

### Shared Packages

- `packages/zephyr-core/src/`: Utilities, logging, error handling
- `packages/zephyr-db/prisma/`: Database schema & migrations
- `packages/zephyr-program/src/`: TypeScript types & IDL

## Important Notes

- **Workspace Dependencies**: Services are linked via `*` in package.json (must rebuild when changed)
- **Environment Variables**: Each service has `.env.example` — copy to `.env` before running
- **No Database Seeding**: Migrations only; seed via API endpoints or manual SQL
- **Hot Reload**: Nodemon watches `src/**/*.ts` in dev mode
- **Strict Typying**: Strict Typing for TypeScript
- **Linting**: ESLint + Prettier; run before committing
- **Git Workflows**: Existing CI in `.github/workflows/` (backend-ci.yml, backend-deploy.yml)
