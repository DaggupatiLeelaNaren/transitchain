# TransitChain deployment on Vercel

## Projects

- Frontend: Vercel project `transitchain-web`, root directory `frontend`.
- Node API: Vercel project `transitchain-api`, root directory `backend`.
- Python optimization service: deployed separately; configure its public URL as `OPTIMIZATION_SERVICE_URL` in the API project.

## Node API environment

Configure these values in the Vercel API project for Preview and Production:

- `NODE_ENV=production`
- `MONGO_URI`: authenticated MongoDB Atlas SRV connection string for the `transitchain` database.
- `JWT_SECRET`, `JWT_REFRESH_SECRET`, and `OTP_SECRET`: distinct random secrets of at least 32 characters.
- SMTP settings for email OTP delivery.
- `OPTIMIZATION_SERVICE_URL`: public URL of the FastAPI service.

Never commit real credentials or connection strings to Git.

## MongoDB Atlas

The API uses a dedicated `transitchain_app` database user with `readWrite` role on the `transitchain` database. The temporary Vercel Hobby connectivity test uses a broad Atlas network access entry (`0.0.0.0/0`). Restrict or remove this entry when moving to a hosting setup with fixed outbound IP addresses.

## Vercel serverless constraints

The Node API is exposed through `backend/api/[...path].js`. MongoDB connects lazily and the connection is reused in a warm function instance. Persistent Socket.IO connections and the MAPE-K interval scheduler are not started in the serverless entrypoint; these require a separate long-running service or a redesign around a managed realtime service and scheduled jobs.

## Frontend API URL

Set `VITE_API_BASE_URL` in the frontend project to the public Node API origin ending in `/api`. Vite variables are public browser configuration and must never contain secrets.
