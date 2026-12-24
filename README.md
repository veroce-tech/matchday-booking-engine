# Matchday Booking Engine

Matchday Booking Engine is a demonstration platform for discovering soccer fixtures and reserving seats. Guests can review match details and current seat availability, then confirm a reservation through an account-based booking flow. Approved administrators can manage the fixture schedule. VELOCE PITCH is a fictional organization used throughout the application.

## Features

- Browse fixtures, venues, kickoff times, and ticket availability (matches remain listed for 12 hours after match end).
- View the complete chronological fixture audit ledger with an approved administrator account.
- See seat holds update in real time while choosing seats.
- Create user accounts and request administrator access.
- Manage the fixture schedule with an approved administrator account.
- Compare seat tiers (pitch-side $0.10, lower tier $0.08, and upper tier $0.05) and reserve up to six seats per match.
- View a paginated history of reservations, including saved fixture and seat details.
- Open reservation details and cancel a confirmed reservation before kickoff.
- Change a password after verifying the current password.
- Reset passwords through a time-limited email link.

Checkout uses the **Safepay Sandbox** test environment in `USD` (real sandbox tokens, checkout flow, and webhooks with zero real-money charges or real banks). Set `SAFEPAY_MODE=api` with Safepay Sandbox Dashboard keys in `backend/.env` to connect to `https://sandbox.api.getsafepay.com`, or keep `SAFEPAY_MODE=local_sandbox` for signed local sandbox testing.

## Requirements

- Node.js 22.0 or later.
- pnpm 11.0 or later.
- MongoDB configured as a replica set, either locally or through Docker Compose.

## Configure and run

Install workspace dependencies:

```sh
pnpm install
```

Create the backend environment file:

```sh
cp backend/.env.example backend/.env
```

Set a strong `JWT_SECRET` and configure the email sender credentials. Password-reset messages use `CLIENT_URL`; administrator-approval messages also require the correct `BACKEND_URL` and `EMAIL_TO`. For Gmail, use an app password for `EMAIL_SENDER_PASSWORD`; do not use or commit your normal account password.

Generate a signing secret locally with `openssl rand -base64 48`. The backend refuses to start if `JWT_SECRET` is missing, a placeholder, or shorter than 32 bytes.

The backend reads `PORT`, `NODE_ENV`, `TRUST_PROXY`, `CLIENT_URL`, `BACKEND_URL`, `MONGO_URI`, `JWT_SECRET`, `SAFEPAY_ENVIRONMENT`, `SAFEPAY_MODE`, `SAFEPAY_API_BASE_URL`, `SAFEPAY_CHECKOUT_BASE_URL`, `SAFEPAY_API_KEY`, `SAFEPAY_V1_SECRET`, `SAFEPAY_WEBHOOK_SECRET`, `EMAIL_TO`, `EMAIL_SENDER`, and `EMAIL_SENDER_PASSWORD` from `backend/.env`. The frontend only reads `VITE_API_PROXY_TARGET` for its development proxy; it defaults to `http://localhost:5000`, and Docker Compose points it to the backend service.

Reservations use MongoDB transactions, so the database must be a replica set (or a sharded cluster). The Docker Compose stack configures a single-node replica set automatically. When running the backend directly, configure `MONGO_URI` to point to a MongoDB replica set.

Run database migrations once before deploying a new backend version, with old application instances stopped so they cannot write during the index backfill:

```sh
pnpm migrate
```

Migrations are versioned in `_schema_migrations`, backfill existing confirmed reservations into unique fixture-seat allocation records, and create the indexes required for idempotent reservations and seat concurrency. Resolve any duplicate fixture schedules, dangling reservation references, or disagreement between confirmed bookings and occupied fixture seats reported by the migration before retrying it. MongoDB does not provide relational foreign keys; the API verifies references within transactions and prevents deletion of fixtures with reservation history.

To insert fixture seed data, prepare a JSON array matching [fixtures.example.json](./backend/seeds/fixtures.example.json), then run:

```sh
pnpm migrate
pnpm seed -- --apply seeds/fixtures.example.json
```

Seeding is additive and idempotent: existing matches are left unchanged. `--apply` is required to make the write explicit.

Live seat holds expire after five minutes and release when the guest disconnects. They are currently held in process memory, so run one backend instance unless you add a shared lock store and Socket.IO adapter. Persistent booking allocations and the transactional fixture update remain authoritative against duplicate bookings across concurrent requests. Reservations begin in `pending` status during Safepay Sandbox checkout, transition to `confirmed` upon verified webhook/tracker payment confirmation (or release seats if cancelled or failed), and may be cancelled by guests prior to kickoff. Ticket sales close 72 hours before kickoff.

The API applies security headers, `GET /healthz` readiness checks, credentialed CORS for the configured client origin, and an origin check for state-changing requests. Authentication uses an HTTP-only, SameSite=Lax cookie, and administrator actions (including fixture history) require an approved administrator role. Account routes are additionally limited to 12 requests per IP every 15 minutes; password-reset requests to 4 per hour; password-reset completions to 10 per 15 minutes; bookings and cancellations to 12 per minute; fixture changes to 30 per minute; and live seat actions to 80 per authenticated user per minute. A general API limit also applies. HTTP and Socket.IO limits are in-memory and reset on process restart; use shared stores before running multiple backend instances. When deploying behind a reverse proxy, set `TRUST_PROXY=1` (or your proxy hop count/subnet) so Express client IP rate limits remain accurate.

Reservation creation requires an `Idempotency-Key` UUID. The server binds each key to the authenticated user and request contents, so safe retries return the existing reservation and changed payloads cannot reuse a key.

To run the application directly, ensure MongoDB is available at the `MONGO_URI` configured in `backend/.env`, then start both services:

```sh
pnpm migrate
pnpm dev
```

The frontend is served at `http://localhost:5173`, and the backend API is served at `http://localhost:5000`.

Alternatively, run the development stack with Docker Compose:

```sh
docker compose run --rm backend pnpm migrate
docker compose up --build
```

Docker Compose starts MongoDB, the backend, and the frontend. The database is persisted in the `mongo_data` volume.

For a compiled production build with Docker Compose (running migrations before backend startup and serving built static assets via Nginx on port `8080`):

```sh
docker compose -f docker-compose.prod.yml up --build -d
```

## Deploying with Netlify

The repository includes [netlify.toml](./netlify.toml) and a Netlify Functions v2 Express adapter ([netlify/functions/api.mjs](./netlify/functions/api.mjs)) so both the frontend (`frontend/dist`) and backend API (`/api/*`, `/healthz`) run together on Netlify.

1. Connect your repository in Netlify — leave the base directory at the repository root (`.`). Netlify reads [netlify.toml](./netlify.toml) automatically (`pnpm install --frozen-lockfile && pnpm --filter backend build && VITE_LIVE_SOCKETS=false pnpm --filter frontend build`).
2. In **MongoDB Atlas → Network Access**, allow `0.0.0.0/0` (serverless functions use dynamic IPs), and run `pnpm migrate` once from your terminal against your Atlas URI.
3. Add these **Environment Variables** in Netlify Site Configuration (Production & Deploy Previews):
   - `NODE_ENV=production`
   - `MONGO_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/matchday?retryWrites=true&w=majority` (`MONGODB_URI` is also accepted as an alias)
   - `JWT_SECRET=<output of openssl rand -base64 48>`
   - `SAFEPAY_ENVIRONMENT=sandbox`
   - `SAFEPAY_MODE=api` (with `SAFEPAY_API_KEY`, `SAFEPAY_V1_SECRET`, `SAFEPAY_WEBHOOK_SECRET`) or `local_sandbox` (with `SAFEPAY_WEBHOOK_SECRET`)
   - `EMAIL_TO`, `EMAIL_SENDER`, `EMAIL_SENDER_PASSWORD`
4. Deploy and smoke-test:
   - Open `https://<your-site>.netlify.app/healthz` — should return HTTP `200` with `{"ok": true, "database": "connected"}`.
   - `VITE_LIVE_SOCKETS=false` is set automatically in [netlify.toml](./netlify.toml); `/socket.io/*` returns `404` JSON instead of HTML, and seat inventory is verified transactionally on checkout.
   - If using `SAFEPAY_MODE=api`, set your Safepay Sandbox webhook URL to `https://<your-site>.netlify.app/api/webhooks/safepay`.

## Deploying with Vercel

The repository supports both **Unified Vercel Deployment** (single project from repository root using [vercel.json](./vercel.json) and [api/index.js](./api/index.js)) and **Split Deployment** (frontend on Vercel via [frontend/vercel.json](./frontend/vercel.json) + backend running in Docker / a Node host).

### Unified Vercel Deployment (Repository Root)

1. Connect the repository root in Vercel (Framework Preset: **Other** or auto-detected via `vercel.json`).
2. Provision a **MongoDB Atlas** cluster (M0+ replica set) and apply schema migrations against it once from your terminal:
   ```sh
   MONGO_URI="<atlas-uri>" pnpm migrate
   ```
3. Configure these Environment Variables in your Vercel Project Settings:
   - `NODE_ENV=production`
   - `MONGO_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/matchday?retryWrites=true&w=majority` (`MONGODB_URI` is also accepted as an alias)
   - `JWT_SECRET=<output of openssl rand -base64 48>`
   - `SAFEPAY_ENVIRONMENT=sandbox`
   - `SAFEPAY_MODE=local_sandbox` (or `api` with `SAFEPAY_API_KEY` & `SAFEPAY_V1_SECRET`)
   - `SAFEPAY_WEBHOOK_SECRET=<your sandbox webhook secret>`
   - `EMAIL_TO`, `EMAIL_SENDER`, `EMAIL_SENDER_PASSWORD`
   - Optional: `VITE_LIVE_SOCKETS=false` (Vercel Serverless Functions do not support persistent WebSocket connections; [vercel.json](./vercel.json) excludes `/socket.io/` from the SPA rewrite and seat inventory is verified transactionally on checkout).
4. Deploy with `vercel --prod` or git push.

### Split Vercel Frontend + Container Backend (Full WebSocket Support)

If you want real-time Socket.IO seat holds in production:
1. Deploy the backend container ([backend/Dockerfile](./backend/Dockerfile)) alongside MongoDB (`MONGO_URI` pointing to a replica set), setting `CLIENT_URL=https://<your-frontend>.vercel.app`, `BACKEND_URL=https://<your-api-domain>`, `TRUST_PROXY=1`, and `COOKIE_SAME_SITE=none` (cross-site) or host behind one domain.
2. In Vercel, set Root Directory to `frontend` (using [frontend/vercel.json](./frontend/vercel.json)) and add `VITE_API_BASE_URL=https://<your-api-domain>`.

## Workspace commands

| Command                       | Purpose                                        |
| ----------------------------- | ---------------------------------------------- |
| `pnpm dev`                    | Start the frontend and backend.                |
| `pnpm build`                  | Build both workspace packages.                 |
| `pnpm lint`                   | Lint the frontend and backend.                 |
| `pnpm test`                   | Run backend and frontend test suites.          |
| `pnpm check`                  | Run lint, all tests, and production builds.    |
| `pnpm start`                  | Start the compiled backend production server.  |
| `pnpm dev:backend`            | Start the backend development server only.     |
| `pnpm dev:frontend`           | Start the frontend development server only.    |
| `pnpm migrate`                | Apply pending backend database migrations.     |
| `pnpm seed -- --apply <file>` | Add fixtures from a validated JSON file.       |

## Account security

Passwords are hashed with Argon2id. Password-reset links are single-use, expire after one hour, and invalidate existing sessions when a password changes. Reset emails use server-side configuration; no local machine paths or credentials are required.

## Frontend guide

For frontend-specific development notes, see [frontend/README.md](./frontend/README.md).
