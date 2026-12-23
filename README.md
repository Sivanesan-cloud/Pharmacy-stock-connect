# PharmaStock Connect

Phase 1–2 foundation for a multi-store pharmacy system: React/Vite frontend and Express/MongoDB API with JWT authentication and role authorization.

## Setup

1. Copy `server/.env.example` to `server/.env` and provide values (including a strong `JWT_SECRET`).
2. Copy `client/.env.example` to `client/.env` if the API URL differs.
3. In separate terminals run `npm install` then `npm run dev` in `server/` and `client/`.
4. Run `npm run seed:admin` in `server/`, then sign in at the client URL.

## Scripts

- Server: `npm run dev`, `npm start`, `npm test`, `npm run seed:admin`, `npm run seed:demo`
- Client: `npm run dev`, `npm run build`

## Environment

Server requires `PORT`, `NODE_ENV`, `MONGODB_URI`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `CLIENT_URL`, `SEED_ADMIN_EMAIL`, and `SEED_ADMIN_PASSWORD`. Client uses `VITE_API_BASE_URL`.

## Folders

`client/src` contains UI, auth context, routes and API service. `server/src` separates configuration, models, thin controllers, services, middleware, validators and utilities. Future domain folders exist as placeholders only.

## Conventions

- API responses use `{ success, data?, message?, errors? }`.
- Future money fields are integer paise; no money fields exist yet.
- The external supplier entity is always named **distributor**; there is no separate supplier concept.
- Frontend guards improve UX only; backend authorization is authoritative.

## Roadmap

Phase 1: project foundation and database connection. Phase 2: users and authentication (implemented). Phase 3: shop and workforce management (implemented). Later phases will add inventory, sales, purchasing, verification, distributor workflows and notifications.

## Phase 3: shops and assignments

All endpoints below are protected and begin with `/api/v1`.

| Endpoint | Access |
| --- | --- |
| `POST /shops`, `PATCH /shops/:id/status` | Super admin |
| `GET /shops`, `GET /shops/:id` | Scoped by role |
| `PATCH /shops/:id` | Super admin; owning owner (limited fields) |
| `POST/GET/PATCH /shops/:id/employees` | Super admin or owning owner |
| `POST/GET/DELETE /shops/:id/agents` | Super admin or owning owner |
| `GET /users?role=owner\|agent` | Super admin |

Access is centralized for future shop-scoped features. A super admin sees all shops; owners see shops where `Shop.ownerId` matches; employees see only `User.shopIds`; agents see only shops containing their id in `Shop.assignedAgents`; distributors cannot access shops. Inactive shops are readable only by their owner and super admins.

Single sources of truth: `Shop.ownerId` defines ownership, `User.shopIds` defines employee assignment (one shop currently, represented as an array), and `Shop.assignedAgents` defines agent assignment. Shops and users are soft-deactivated with `isActive`, never deleted. Run `SEED_DEMO_PASSWORD=... npm run seed:demo` in development to add idempotent demo users and a shop; it refuses production.

## Phase 5: POS billing and invoices

Sales live under `/api/v1/sales`. Employees may sell only from their assigned active shop; owners and super admins may sell and review shop-wide sales. Each `POST /sales` requires an `Idempotency-Key`, is committed together with stock deductions, `SALE` ledger rows, and the financial-year invoice counter, and is immutable after creation.

The API accepts only medicine IDs, quantities, optional batch IDs, and customer/prescription data. It determines eligible FEFO batches, prices, GST, and totals itself. Batch selling prices are GST-inclusive: each line derives taxable value as `round(total × 100 / (100 + GST%))`; GST is the remaining paise, split into CGST using floor division and SGST as the remainder. Thus every line and invoice total adds up exactly in integer paise.

| Endpoint | Access |
| --- | --- |
| `POST /sales` | Assigned employee, owner, super admin |
| `GET /sales/:shopId/sellable` | Assigned employee, owner, super admin |
| `GET /sales/:shopId`, `GET /sales/invoice/:id` | Employee own sales; owner/super admin all shop sales |
| `GET /sales/:shopId/daily`, `GET /sales/:shopId/monthly` | Owner, super admin |

## Phase 6: physical stock verification

`/api/v1/verifications` supports auditable physical counts. Employees create a blind draft (system quantities are hidden), save counts, and submit it; submission calculates `variance = countedQuantity - systemQuantityAtSubmit` and changes neither stock nor the ledger. Every non-zero variance needs a reason.

| Endpoint | Access |
| --- | --- |
| `POST /verifications`, `PUT /verifications/:id/counts`, `POST /verifications/:id/submit`, `POST /verifications/:id/cancel` | Starter employee; owner/super admin where applicable |
| `GET /verifications/shop/:shopId`, `GET /verifications/:id`, `GET /verifications/shop/:shopId/status` | Scoped employee/owner/super admin |
| `POST /verifications/:id/approve`, `POST /verifications/:id/reject` | Owner or super admin |

Approval applies the stored variance as a conditional delta to the *current* batch quantity; it never resets a batch to the counted number. This keeps sales made between counting and approval from being recorded as shortages. Each changed batch gets one `ADJUSTMENT` ledger row with the verification as `referenceId`; approval is transactional and refuses the whole decision if any negative adjustment would make stock negative. The owner review shows variance value impact using purchase price in integer paise.

The due time is computed from the shop verification interval and is displayed only. Automatic three-hour reminders, notifications, cron jobs, purchasing, returns, and reports remain deferred to Phase 7+.

## Phase 4: catalogue and stock

`/api/v1/medicines` provides the global medicine catalogue (owners and super admins write; employees and agents can read). Shop-scoped inventory is under `/api/v1/inventory`: batches, low-stock, expiring, ledger and settings all require shop access. Money is always integer paise at the API boundary. Stock is held only in batches; minimum/target thresholds are per shop and medicine, aggregating non-expired batches. Every quantity change appends a signed ledger row (`+` adds stock, `-` removes it); the ledger is read-only. Employees may read inventory only—stock corrections are owner adjustments now and Phase 6 verification later.
