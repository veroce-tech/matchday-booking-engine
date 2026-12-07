# Matchday Booking Engine

Matchday Booking Engine is a demonstration platform for discovering soccer fixtures and reserving seats. Guests can review match details and current seat availability, then confirm a reservation through an account-based booking flow. Approved administrators can manage the fixture schedule. VELOCE PITCH is a fictional organization used throughout the application.

## Features

- Browse fixtures, venues, kickoff times, and ticket availability.
- Create user accounts and request administrator access.
- Manage the fixture schedule with an approved administrator account.
- Compare seat tiers (pitch-side $0.10, lower tier $0.08, and upper tier $0.05) and reserve up to six seats per match.
- View a paginated history of reservations, including saved fixture and seat details.
- Change a password after verifying the current password.
- Reset passwords through a time-limited email link.

Reservations do not collect payment. Integrate a payment provider before offering tickets for sale.

## Requirements

- Node.js 22.0 or later.
- pnpm 11.0 or later.
- MongoDB, either running locally or through Docker Compose.

## Configure and run

Install workspace dependencies:

```sh
pnpm install
```

Create the backend environment file:

```sh
cp backend/.env.example backend/.env
```

Set a strong `JWT_SECRET` and configure the email sender credentials. Password-reset and administrator-approval emails also require the correct `CLIENT_URL`, `BACKEND_URL`, and `EMAIL_TO` values. Do not commit credentials or production secrets.

To run the application directly, ensure MongoDB is available at the `MONGO_URI` configured in `backend/.env`, then start both services:

```sh
pnpm dev
```

The frontend is served at `http://localhost:5173`, and the backend API is served at `http://localhost:5000`.

Alternatively, run the development stack with Docker Compose:

```sh
docker compose up --build
```

Docker Compose starts MongoDB, the backend, and the frontend. The database is persisted in the `mongo_data` volume.

## Workspace commands

| Command             | Purpose                                     |
| ------------------- | ------------------------------------------- |
| `pnpm dev`          | Start the frontend and backend.             |
| `pnpm build`        | Build both workspace packages.              |
| `pnpm lint`         | Lint the frontend and backend.              |
| `pnpm test`         | Run the backend test suite.                 |
| `pnpm dev:backend`  | Start the backend development server only.  |
| `pnpm dev:frontend` | Start the frontend development server only. |

## Account security

Passwords are hashed with Argon2id. Password-reset links are single-use, expire after one hour, and invalidate existing sessions when a password changes. Reset emails use server-side configuration; no local machine paths or credentials are required.

## Frontend guide

For frontend-specific development notes, see [frontend/README.md](./frontend/README.md).
