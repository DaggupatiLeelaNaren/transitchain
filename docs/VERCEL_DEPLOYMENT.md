# TransitChain deployment on Vercel

## Projects

| Service | Vercel project | Root |
|---|---|---|
| React + Vite frontend | `transitchain-web` | `frontend` |
| Node.js + Express API | `transitchain-api` | `backend` |
| Python optimization API | Deploy separately after the Node API | `optimization-service` |

The GitHub branch `fix/deployment-production-config` is used for preview validation. The `main` branch is the intended production branch.

## Frontend environment

Set this project variable in **Preview** and **Production**:

- `VITE_API_BASE_URL=https://transitchain-api.vercel.app/api`

Vite variables are public browser configuration. Never put passwords, database URIs, JWT keys, or SMTP secrets in a `VITE_*` variable.

## Node API environment

Configure the following in the Vercel `transitchain-api` project for Preview and Production:

- `NODE_ENV=production`
- `MONGO_URI`: authenticated MongoDB Atlas SRV URI for database `transitchain`.
- `JWT_SECRET`, `JWT_REFRESH_SECRET`, and `OTP_SECRET`: separate random secrets of at least 32 characters.
- `JWT_EXPIRES_IN` and `JWT_REFRESH_EXPIRES_IN`.
- `EMAIL_USER`, `EMAIL_APP_PASSWORD`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, and `SMTP_FROM` for email OTP.
- `CORS_ORIGIN`: restrict to the frontend's actual production origin after verifying the domain.
- `OPTIMIZATION_SERVICE_URL`: set only after the FastAPI service is publicly deployed.

Never commit real credentials or connection strings to Git.

## MongoDB Atlas

The API uses a dedicated database user named `transitchain_app` with `readWrite` on the `transitchain` database.

For the current Vercel Hobby test, Atlas has a broad network access entry (`0.0.0.0/0`). This allows connection attempts from any IP and is a temporary trade-off, not a recommended permanent production posture. Remove it when the backend is moved to a host with a fixed outbound IP or a supported private/static egress option.

## Serverless behavior and limitations

The Express API is served from `backend/api/[...path].js`. Database connections are established lazily and reused within warm function instances.

Vercel Functions are request-driven. Do not rely on these processes staying alive between requests:

- Socket.IO server connections and persistent realtime tracking;
- the MAPE-K `setInterval` background scheduler;
- long-running GTFS ingestion jobs.

These components require a separate persistent service or a redesign around managed realtime, queue, and scheduled-job services. The current Vercel API deployment provides ordinary HTTP endpoints only.

## Safe reference-data seed

Run `npm run seed` from the `backend` directory only when the intended Atlas database is selected. The script is idempotent and creates the Hyderabad prototype directory records (city, providers, locations, stops, and route definitions). It does not create users, passwords, demo bookings, tickets, or fake live vehicle positions, and does not drop indexes or delete existing data.

The seeded route definitions are explicitly prototype data. They are not verified operator schedules, and booking/live tracking support remains disabled until genuine provider integrations exist. GTFS timetable ingestion is a separate step.

## Verification

1. Open `/api/health` on the API domain.
2. Test `/api/providers`, `/api/locations`, `/api/stops`, and `/api/routes`.
3. Verify registration and OTP delivery after SMTP has been configured.
4. Deploy the FastAPI service and set `OPTIMIZATION_SERVICE_URL`.
5. Test journey search and confirm the optimizer's data source before describing results as live.
6. Test realtime tracking only after a persistent realtime service has been configured.
