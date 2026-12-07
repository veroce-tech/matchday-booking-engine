# Matchday Booking Engine

Matchday Booking Engine offers an elevated way to discover soccer matches, explore stadiums, and reserve seats. Guests can review seat availability and complete reservations through a clear, account-based experience. Administrators can manage the match schedule after their access has been approved.

## Features

- Browse the match schedule and stadium details.
- Create user accounts and request administrator access.
- Manage the match schedule with an approved administrator account.
- Review seat availability and reserve up to six seats per match.
- Reset account passwords through a time-limited email link.

Reservations do not collect payment at this time. Integrate a payment provider before offering tickets for sale.

## Requirements

- Node.js 26.14 or later.
- pnpm 12.25.1.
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

| Command             | Purpose                                             |
| ------------------- | --------------------------------------------------- |
| `pnpm dev`          | Start the frontend and backend development servers. |
| `pnpm build`        | Build both workspace packages.                      |
| `pnpm lint`         | Lint the frontend and backend.                      |
| `pnpm test`         | Run the backend password-hashing tests.             |
| `pnpm dev:backend`  | Start only the backend development server.          |
| `pnpm dev:frontend` | Start only the frontend development server.         |

## Account security

Passwords are hashed with Argon2id. Password-reset links are single-use, expire after one hour, and invalidate existing sessions when a password is changed. Reset emails use the server-side email configuration; no laptop-specific paths or credentials are required.

## Frontend guide

For frontend-specific development notes, see [frontend/README.md](./frontend/README.md).
