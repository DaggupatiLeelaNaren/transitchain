# TransitChain production deployment (Railway + GitHub Pages)

This repository contains three separately deployed services. GitHub Pages serves only the React frontend; it cannot host the Node API, FastAPI service, or MongoDB.

## 1. Create a MongoDB Atlas database

Create a database and database user in MongoDB Atlas. Allow network access from your hosting provider (for a first deployment, Atlas may require a temporary broad IP rule; tighten it when the provider's outbound IPs are known). Copy the SRV connection string and replace the username, password, and database name. Never commit the real connection string.

## 2. Deploy the Node.js API to Railway

Create a Railway project from this GitHub repository and add a service from the repo.

- Branch: `fix/deployment-production-config` until the pull request is merged, then `main`.
- Root Directory: `/backend`.
- Railway config file: `backend/railway.json` (Railway's service root is `/backend`; if the dashboard asks for a config path, use `/backend/railway.json`).
- Build: Railway/Nixpacks detects Node and installs dependencies.
- Start: `npm start`.
- Health check: `/api/health`.

Set these variables in the Railway service:

- `NODE_ENV=production`
- `MONGO_URI` = Atlas connection string
- `JWT_SECRET` = unique random secret of at least 32 characters
- `JWT_REFRESH_SECRET` = a different unique random secret of at least 32 characters
- `OTP_SECRET` = another unique random secret of at least 32 characters
- `JWT_EXPIRES_IN=1d`
- `JWT_REFRESH_EXPIRES_IN=7d`
- `EMAIL_USER` and `EMAIL_APP_PASSWORD` = Gmail address and Google App Password, if using email OTP
- `SMTP_HOST=smtp.gmail.com`
- `SMTP_PORT=587`
- `SMTP_SECURE=false`
- `OPTIMIZATION_SERVICE_URL` = public FastAPI service URL (add after step 3)
- `CORS_ORIGIN` = `*` for initial testing; later restrict to the GitHub Pages origin.

Do not use the sample values in `.env.example` as real secrets. Generate independent values and store them only in Railway variables.

After deployment, open `https://YOUR-NODE-SERVICE/api/health`. It must return a successful healthy response.

## 3. Deploy FastAPI to Railway

Add a second service from the same repository.

- Root Directory: `/optimization-service`.
- Config file: `/optimization-service/railway.json`.
- Start command: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`.
- Set `MONGO_URI` to the same Atlas database URI so the optimizer can read GTFS collections.
- Set `NODE_BACKEND_URL` to the public Node API URL if an integration requires it.

After deployment, check `https://YOUR-OPTIMIZATION-SERVICE/health`. Then set the Node service's `OPTIMIZATION_SERVICE_URL` to the FastAPI base URL (no `/health` suffix) and redeploy the Node service.

## 4. Connect GitHub Pages to the Node API

In GitHub, open **Settings → Secrets and variables → Actions → Variables → New repository variable**.

- Name: `VITE_API_BASE_URL`
- Value: `https://YOUR-NODE-SERVICE/api`

The GitHub Pages workflow now passes this variable into the Vite build. If it is missing, the workflow stops with an explicit error rather than publishing a frontend that silently calls localhost.

Push/merge the deployment changes to `main), then check **Actions** for the Pages build and deployment. The frontend URL remains:

`https://daggupatileelanaren.github.io/transitchain/`

## 5. Final verification

1. Node health: `https://YOUR-NODE-SERVICE/api/health`
2. FastAPI health: `https://YOUR-OPTIMIZATION-SERVICE/health`
3. Open the GitHub Pages site and test registration, email OTP, login, journey search, bookings, and admin access.
4. If browser requests fail with CORS errors, set `CORS_ORIGIN` to `https://daggupatileelanaren.github.io` and update the CORS allow-list in the backend to support the exact origin.

## Important notes

- Railway root directories are service-specific. Deploy `backend` and `optimization-service` as two different services.
- Do not deploy the React frontend as a Railway backend service; GitHub Pages already hosts it.
- Do not use a local MongoDB URL such as `mongodb://127.0.0.1:27017` in production.
- Never commit `.env`, MongoDB credentials, Gmail App Passwords, or JWT/OTP secrets.
