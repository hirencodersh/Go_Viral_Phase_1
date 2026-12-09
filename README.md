# Social Media Platform

An Instagram-inspired social portal with a React/TypeScript frontend and an
Express/TypeScript REST API. Phase 1 provides email-verified registration,
login, logout, session checks, and a protected dashboard shell.

## Architecture

```text
frontend/src/
  components/ui/        shared form controls
  features/auth/        auth pages, schemas, API, and hooks
    AuthContext.tsx     current-user state and auth actions
  features/dashboard/   protected starter dashboard
  layouts/              responsive authentication layout
  pages/                not-found route
  routes/               guest and authenticated route guards
  services/             Axios API client
  assets/               static frontend assets
backend/src/
  config/               environment validation and MongoDB startup
  controllers/          HTTP request/response handlers
  middleware/           cookie authentication, rate limits, and error handling
  models/               Mongoose schemas and unique indexes
  routes/               authentication and API routes
  services/              authentication/business logic
  types/                 API types and Express request augmentation
  utils/                 shared error and async-handler utilities
  validators/            Zod request validation
docs/postman/             importable auth API collection
```

The backend hashes passwords with bcrypt and stores JWTs in HttpOnly cookies.
Tokens are not returned in JSON or persisted in browser storage. Registration
normalizes email and username and relies on MongoDB unique indexes to prevent
duplicates.

## Requirements

- Node.js 20.19 or newer
- npm
- MongoDB Community Server or a reachable MongoDB deployment

## Local development

In a PowerShell terminal:

```powershell
cd backend
npm install
if (!(Test-Path .env.development)) { Copy-Item .env.example .env.development }
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Set the generated random value as `JWT_SECRET` in
`backend/.env.development`. Generate another independent random value for
`EMAIL_OTP_SECRET` in the same file, then start the backend:

```powershell
npm run dev
```

In another terminal:

```powershell
cd frontend
npm install
npm run dev
```

Open `http://127.0.0.1:5173`. Vite proxies `/api`
requests to `http://127.0.0.1:5000`. Configure MongoDB and backend secrets in
`backend/.env.development`; frontend overrides belong in `frontend/.env.local`.
Environment files are ignored by Git.

## Authentication endpoints

- `POST /api/auth/register`
- `POST /api/auth/verify-email`
- `POST /api/auth/resend-email-otp`
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/auth/me`

While the backend is running, open `http://127.0.0.1:5000/api-docs` for the
interactive Swagger UI. The OpenAPI document is available at
`http://127.0.0.1:5000/api-docs.json`.

Import [`docs/postman/Social-Media-Auth.postman_collection.json`](docs/postman/Social-Media-Auth.postman_collection.json)
into Postman to exercise the API. Postman retains the HttpOnly cookie between
requests.

## Checks

```powershell
cd backend
npm run typecheck
npm test -- --runInBand
npm run build

cd ../frontend
npm run lint
npm run build
```

## Deploy to Render

The root `render.yaml` deploys the frontend and API as one service so the
cookie-based login stays on one site. It uses Render's free web-service plan
and can connect to a free MongoDB Atlas cluster. Account and post metadata
persist in Atlas, and uploaded media is stored in Cloudinary. Configure the
Cloudinary variables when creating the Render service.

1. Rotate the MongoDB Atlas database user's password because the old URI was
   exposed. Create a least-privilege database user for this app.
2. In Atlas Network Access, allow connections from Render. Render's outbound
   IPs can change, so use a static outbound IP feature if available; otherwise
   allowing `0.0.0.0/0` is necessary and makes a strong, rotated database
   password especially important.
3. Push this repository, including `render.yaml`, to the GitHub branch you want
   to deploy.
4. In the Render Dashboard, create a Blueprint from this repository and select
   the root `render.yaml`. Enter the **new** Atlas URI as the `MONGO_URI`
   secret when prompted; never put it in a committed file. Render generates
   `JWT_SECRET` and `EMAIL_OTP_SECRET` automatically.
5. If Render assigns a different service hostname, update both `CLIENT_URL`
   and `PUBLIC_API_URL` to that exact `https://` URL, then redeploy.

After deployment, the app URL is
`https://go-viral-phase-1.onrender.com` if that service name is available.
Render may require a different unique service name; use the URL shown in its
Dashboard and set both URL variables to match. The API health check is at
`/api/health`, and Swagger UI is at `/api-docs`.

For production, provide `NODE_ENV=production`, `MONGO_URI`, generated
`JWT_SECRET` and `EMAIL_OTP_SECRET` values of at least 32 characters, and the
exact `CLIENT_URL`. Keep the frontend/API on the same site for the default
`SameSite=Lax` cookie policy.
Cross-site deployments need an explicit CSRF-token strategy.

The API trusts exactly one reverse-proxy hop in production when resolving
`req.ip`. This matches the Render deployment; keep the API behind that proxy
and do not read or store `X-Forwarded-For` directly. If the hosting topology
changes, update the trusted-proxy setting to match its verified proxy chain.

## Deploy the full stack to Vercel

The root `vercel.json` builds the frontend and serves the Express API from a
Vercel Function. Vercel installs each app from its own lockfile with
`npm ci --include=dev`, then builds from the root with `npm run build`. Keeping
the frontend lockfile's platform-specific optional packages intact is
necessary for Vite's native Rolldown binding on Vercel's Linux build image.
The project Node version is pinned to 22.x; set Vercel's Node.js version to
22.x as well. In Vercel, set the project root to the repository root and do not
override these commands. Configure these
Production environment variables: `NODE_ENV=production`,
`MONGO_URI`, `JWT_SECRET`, `EMAIL_OTP_SECRET` (a separate random secret of at
least 32 characters), `CLIENT_URL` (the production Vercel origin), and
`CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET`.
Keep secrets in Vercel's backend environment only; do not prefix them with
`VITE_`. The ignored `backend/.env.development` file is for local development
only; Vercel does not read it. Add these variables to the correct Vercel
project's Production scope instead. Set the Atlas network access rules to
allow Vercel connections.

Password reset email also requires mail settings in Vercel Production. For
Brevo, set `BREVO_API_KEY` and `SMTP_FROM` to a sender verified in Brevo; the
backend uses Brevo's HTTPS API, so SMTP variables are not needed. Alternatively,
set `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, and
`SMTP_FROM` to use a generic SMTP provider. For Gmail, use an App Password and
an authenticated sender address or configured send-as alias. A successful send
does not guarantee inbox delivery, so check provider delivery logs and spam
folders. Locally, `npm run email:verify` checks the configured provider; add
`-- --to you@example.com` to send an explicit test email and verify delivery.

The frontend uses same-origin `/api` requests; Vercel rewrites nested API URLs
such as `/api/auth/me` to the shared Express function. New photos/videos upload
directly to Cloudinary so media does not pass through Vercel's function request
limit or temporary filesystem. Existing files stored on another host must be
migrated to Cloudinary separately. Set the same required backend variables for
Preview deployments if they should be usable.
