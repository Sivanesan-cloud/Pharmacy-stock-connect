# PharmaStock Connect

Phase 1–2 foundation for a multi-store pharmacy system: React/Vite frontend and Express/MongoDB API with JWT authentication and role authorization.

## Setup

1. Copy `server/.env.example` to `server/.env` and provide values (including a strong `JWT_SECRET`).
2. Copy `client/.env.example` to `client/.env` if the API URL differs.
3. In separate terminals run `npm install` then `npm run dev` in `server/` and `client/`.
4. Run `npm run seed:admin` in `server/`, then sign in at the client URL.

## Scripts

- Server: `npm run dev`, `npm start`, `npm test`, `npm run seed:admin`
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

Phase 1: project foundation and database connection. Phase 2: users and authentication (implemented). Later phases will add shops, inventory, sales, purchasing, verification, distributor workflows and notifications.
