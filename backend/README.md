# Social Media Platform Backend

TypeScript REST API for user authentication and the initial Socially dashboard.

## Requirements

- Node.js 20.19 or newer
- MongoDB running locally or a reachable MongoDB URI

## Local setup

```powershell
npm install
if (!(Test-Path .env.development)) { Copy-Item .env.example .env.development }
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Set the generated value as `JWT_SECRET` in `.env.development`. Generate
another independent random value for `EMAIL_OTP_SECRET` in the same file, then
start the API:

```powershell
npm run dev
```

The local API listens on port 5000. The frontend Vite server proxies `/api` to
it. Never commit `.env.development` or production credentials.

## Authentication API

Successful responses use `{ "success": true, "message": string, "data": object | null }`.
Errors use `success: false` and a safe message; validation failures also return
field-level `errors`.

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/api/auth/register` | Create a pending account and send a six-digit email verification code |
| `POST` | `/api/auth/verify-email` | Verify the registration code and enable login |
| `POST` | `/api/auth/resend-email-otp` | Resend a code after the 60-second cooldown |
| `POST` | `/api/auth/login` | Verify credentials and start a session |
| `POST` | `/api/auth/forgot-password` | Email a single-use password reset link |
| `POST` | `/api/auth/reset-password` | Set a new password with a valid reset token |
| `POST` | `/api/auth/logout` | Clear the session cookie |
| `GET` | `/api/auth/me` | Return the authenticated user |
| `GET` | `/api/posts` | Return the latest 50 posts |
| `POST` | `/api/posts` | Start a private media upload and background processing job (HTTP 202) |
| `GET` | `/api/posts/:postId/processing` | Check the owner's upload/processing status |
| `POST` | `/api/posts/:postId/retry` | Retry a failed media processing job |
| `GET` | `/api/posts/:postId/processing` | Check the owner's upload/processing status |
| `POST` | `/api/posts/:postId/retry` | Retry a failed media processing job |
| `PATCH` | `/api/posts/:postId` | Edit the title and caption of your post |
| `DELETE` | `/api/posts/:postId` | Delete your post |
| `GET` | `/api/posts/explore` | Explore all users' posts with cursor pagination |

Post originals upload directly to authenticated Cloudinary storage (images up
to 10 MB; MP4/MOV videos up to 500 MB). The API creates a private pending post,
then a BullMQ worker validates and processes the actual file. In the standard
server setup, the worker runs in the API process when `REDIS_URL` is configured. Images
are auto-oriented, cropped according to the submitted pixel crop, converted to
metadata-free WebP derivatives, and accompanied by a centered 3:4 profile-grid
thumbnail. Videos are probed with FFprobe, checked for duration and display
aspect ratio, converted to H.264/AAC MP4, and given a poster. A post enters the
public feed only after processing succeeds. Older posts without derivative
fields continue to use their existing `mediaUrl`.

Media processing requires the existing Cloudinary credentials plus Redis and
system `ffmpeg`/`ffprobe` executables on the API process's PATH. Install the npm
packages with `npm ci`, run Redis locally or supply a managed Redis URL, and
install FFmpeg/FFprobe for your operating system (for example, use the FFmpeg
package from your OS package manager). Verify them with `ffmpeg -version` and
`ffprobe -version`. Run the API with `npm run dev`; with `REDIS_URL` set, it
starts the worker automatically. `npm run media:worker` remains available for
running a standalone worker when needed. `MEDIA_WORKER_CONCURRENCY` defaults to
1 to limit memory and CPU use.

If FFmpeg is installed outside `PATH`, set `FFMPEG_PATH` and `FFPROBE_PATH` to
the executable paths. A missing executable is reported as a video-tool setup
error instead of the generic media-processing message.

The post create request contains `mediaUrl`, `mediaPublicId`, `mediaType`, the
caption, and the existing rights/content confirmations. Images also submit
`crop: { x, y, width, height, aspectRatio }`, with coordinates in pixels from
the auto-oriented browser image and aspect ratio 1, 0.8, or 1.91. Video crop
instructions are rejected. The response is HTTP 202, for example:

```json
{
  "mediaUrl": "https://res.cloudinary.com/<cloud>/image/authenticated/.../photo.jpg",
  "mediaPublicId": "social-media-platform/<user-id>/posts/<upload-id>",
  "mediaType": "image",
  "crop": { "x": 120, "y": 40, "width": 960, "height": 1200, "aspectRatio": 0.8 },
  "caption": "A day outside #weekend",
  "copyrightConfirmed": true,
  "contentPolicyConfirmed": true
}
```

```json
{"success":true,"message":"Media uploaded; processing has started","data":{"id":"…","processingStatus":"VALIDATING","status":"processing"}}
```

The authenticated owner polls `GET /api/posts/:postId/processing`; it returns
`VALIDATING`, `PROCESSING`, `READY`, or `FAILED` plus a safe error message.
`POST /api/posts/:postId/retry` requeues a failed job. On `READY`, fetch the
post normally; its response includes derivative `mediaUrl`, `profileGridUrl`,
`posterUrl`, verified dimensions, aspect ratio, duration (for video), format,
and processing status. The original URL and private Cloudinary ID are never
returned in feed or profile responses.

Render's Blueprint includes a separate paid `starter` media worker because
Render does not offer a free compute plan for background workers. Configure
the same `REDIS_URL` for the web and worker services, and configure `MONGO_URI`
and the three Cloudinary variables on the worker. Vercel functions cannot host a
durable worker; run the built `node dist/mediaWorker.js` process in a separate
worker environment using the same Redis and MongoDB configuration. Without a
running worker, new posts stay pending and cannot appear in feeds.

Set `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and
`CLOUDINARY_API_SECRET` only in backend environments. New originals, including
profile-photo uploads, use Cloudinary's `authenticated` delivery type; processed
feed media and thumbnails use separate public assets. Keep Cloudinary's
authenticated asset delivery enabled for the account. Never expose the API
secret through a `VITE_` variable.

MongoDB keeps account credentials in `users`, public profile details in
`profiles` (one profile per user), and media post metadata in `posts`.
On startup, existing profile fields are copied from `users` into `profiles`
before the legacy fields are removed. Accounts that predate email verification
are marked verified so existing users can keep signing in.

New registrations remain pending until the six-digit code is verified. Codes
expire after 10 minutes, allow five attempts, and can be resent once per minute.
Set `EMAIL_OTP_SECRET` to a separate random secret of at least 32 characters;
keep it stable across deploys so issued codes remain verifiable. Configure the
existing AgentMail, Brevo, or SMTP sender as usual. Registration returns HTTP
202 without a session cookie. Resend responses are generic, including while a
cooldown is active. After verification, users sign in through the
existing login endpoint. Password reset remains independent and unchanged.

Password reset supports AgentMail, Brevo's email API, and generic SMTP
providers. To use AgentMail, set `AGENTMAIL_API_KEY` and
`AGENTMAIL_INBOX_ID` in `.env.development` (or your backend deployment
environment). The inbox ID is the sending inbox address/ID shown in AgentMail.
AgentMail sends through its HTTPS API, so Render SMTP port restrictions do not
apply. The AgentMail API key is not an SMTP password or a Brevo API key.

AgentMail takes precedence when its API key is set. Otherwise, to use Brevo,
set `BREVO_API_KEY` and `SMTP_FROM`; the sender address must be verified in
Brevo. Brevo sends through its HTTPS API and ignores SMTP settings. Without
either API key, the backend uses generic SMTP settings.

Without `AGENTMAIL_API_KEY` or `BREVO_API_KEY`, configure `SMTP_HOST`,
`SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, and optionally
`SMTP_FROM`. For Gmail, use a Google 16-character Google App Password, not
your normal account password (remove
spaces if you paste Google's grouped display). Port `587` uses STARTTLS and
port `465` uses secure TLS. `SMTP_PASSWORD` is still accepted as a legacy alias
for `SMTP_PASS`; when `SMTP_FROM` is blank, `SMTP_USER` is used as the sender.
Email settings are validated when email is used so missing mail configuration
does not prevent unrelated API features from starting.

Common settings use port `587` with `SMTP_SECURE=false` (STARTTLS). Gmail uses
`smtp.gmail.com` and requires a Google App Password. Outlook.com commonly uses
`smtp-mail.outlook.com`; Microsoft 365 commonly uses `smtp.office365.com` and
may require SMTP AUTH to be enabled for the mailbox. Use the credentials or
app-password method allowed by the provider. Keep credentials private and
never commit them.

Yopmail is a receiving/disposable inbox service, not an SMTP sending provider.
The configured SMTP provider sends the message, subject to the recipient
provider's delivery rules. The reset link uses the backend `CLIENT_URL`, expires
after 15 minutes, and can be used once. Missing email settings or failed
connection verification return a generic service-unavailable response before
account lookup. If an individual message is rejected, its token is cleared and
the failure is logged, while the API still returns the same generic accepted
response used for unknown email addresses. A successful SMTP submission means
the provider accepted the message; it does not guarantee inbox placement.
Check the sender provider's delivery/activity logs, verify the sender domain and
SPF/DKIM records, and check spam/promotions folders. For Gmail SMTP, make
`SMTP_FROM` match the authenticated Gmail address or a configured send-as alias.

Run `npm run email:verify` from the backend folder to check the configured
email provider. The verification command reports safe error codes and never
prints credentials.
The password-reset URL is generated on the backend from `CLIENT_URL`; it does
not require or expose an SMTP or application URL variable in the frontend.

Login returns a JWT in `data.token`. Send it on protected API requests with
`Authorization: Bearer <token>`. The same token is also issued in an HttpOnly
cookie for browser clients; registration does not issue a session before email
verification. Production cookies use `Secure`,
`SameSite=None`, and `Partitioned` for cross-site frontend/API deployments.
The frontend continues to use the cookie and does not store the JWT in
JavaScript. State-changing browser requests are checked against `CLIENT_URL`
to prevent cross-origin requests.

## Swagger UI

With the backend running, open [http://localhost:5000/api-docs](http://localhost:5000/api-docs)
for interactive Swagger UI. The machine-readable OpenAPI 3.0 document is
available at [http://localhost:5000/api-docs.json](http://localhost:5000/api-docs.json).
It documents the root welcome route, health check, and all authentication
endpoints. Register or log in to receive a token, then select **Authorize** in
Swagger UI and enter the token for the Bearer scheme before trying protected
endpoints. Browser clients can continue to use the session cookie.

## Structure

```text
src/
  app.ts
  server.ts
  docs/           OpenAPI specification
  config/          environment validation and MongoDB startup
  controllers/     HTTP request and response handling
  middleware/      authentication, rate limiting, and error responses
  models/          Mongoose schemas and unique indexes
  routes/          auth endpoints and API route registration
  services/        authentication and account business logic
  types/           API types and Express request augmentation
  utils/           shared errors and async-handler
  validators/      request schemas and validation middleware
tests/             API contract tests
```

`User.init()` and `Profile.init()` run before the HTTP server starts, ensuring
the unique email and username indexes exist before registration requests are
accepted.

## Production

For local development, set `CLIENT_URL=http://localhost:5173` in
`backend/.env.development`. The frontend's local `VITE_API_BASE_URL=/api`
uses the Vite proxy to reach `http://localhost:5000`.

For the recommended single-origin Render deployment, use the root
[`render.yaml`](../render.yaml) Blueprint. It builds the frontend and backend
and serves the frontend from the API service, preserving the cookie-based
login. The Blueprint uses Render's free plan; account and post metadata live in
MongoDB Atlas and uploaded media lives in Cloudinary. Rotate any exposed Atlas
password, set the new URI as the Render `MONGO_URI` secret, and keep the exact
public app URL in both `CLIENT_URL` and `PUBLIC_API_URL`. See the root README
for deployment and Atlas network-access steps.

For a standalone Render backend service with its **Root Directory** set to
`backend`, use `npm ci --include=dev && npm run build` as the build command and
`npm start` as the start command. Keep `SERVE_FRONTEND` unset or set it to
`false`; the standalone API does not include the frontend build. TypeScript and
the backend's `@types/*` packages are dev dependencies required during the
build. The backend `.npmrc` includes dev dependencies even when
`NODE_ENV=production`, and the explicit `--include=dev` in the build command
makes the requirement clear.

For production, configure environment variables in the backend hosting
provider (do not commit a production `.env` file):

| Backend variable | Production value |
| --- | --- |
| `NODE_ENV` | `production` |
| `SERVE_FRONTEND` | `true` only when the backend deployment also builds and serves `frontend/dist`; otherwise leave unset or use `false` |
| `MONGO_URI` | Production MongoDB connection string |
| `JWT_SECRET` | A unique random secret of at least 32 characters |
| `EMAIL_OTP_SECRET` | A separate random secret of at least 32 characters for hashing verification codes |
| `CLIENT_URL` | Exact deployed frontend origin, e.g. `https://your-app.vercel.app` |
| `AGENTMAIL_API_KEY`, `AGENTMAIL_INBOX_ID` | AgentMail API key and sending inbox; when set, email is sent through AgentMail's HTTPS API |
| `BREVO_API_KEY` | Optional Brevo API key; used when AgentMail is not configured |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE` | Values supplied by your SMTP provider; ignored when either email API key is set |
| `SMTP_USER`, `SMTP_PASS` | SMTP credentials; use a Gmail App Password for Gmail |
| `SMTP_FROM` | Optional sender address approved by the provider |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary cloud name used for signed media uploads |
| `CLOUDINARY_API_KEY` | Cloudinary API key; keep private to the backend |
| `CLOUDINARY_API_SECRET` | Cloudinary API secret; never expose to frontend variables |

For a full-stack Vercel deployment, set the Vercel project root to the
repository root. The root `vercel.json` builds the Vite app and deploys
`api/[...path].ts` as the Express API function. Keep `VITE_API_BASE_URL` unset
or set it to `/api`; this keeps session cookies same-origin. Set `NODE_ENV` to
`production`, plus `MONGO_URI`, `JWT_SECRET`, `EMAIL_OTP_SECRET`, `CLIENT_URL`, and the three
Cloudinary variables in Vercel's backend environment. `CLIENT_URL` must be the
production Vercel origin. Never expose backend secrets as `VITE_` variables.

The frontend uploads media directly to Cloudinary using short-lived signed
parameters from the authenticated API. Existing files in a prior host's local
`uploads/` directory are not copied automatically and must be migrated if they
need to remain available. Password-reset links use `CLIENT_URL`; preview
deployments need a matching value if password-reset flows are tested there.

The API looks up the normalized registered email, sends to the email address
stored on that account, and returns a generic response for unregistered
addresses. Gmail and other recipient domains do not need SMTP settings of their
own; delivery depends on the configured sender provider accepting the message
and the recipient provider allowing it. A successful SMTP submission does not
guarantee placement in the inbox rather than spam or a later bounce.

Then run the backend:

```powershell
npm run build
npm start
```

## Tests and Postman

Run API contract tests with:

```powershell
npm test -- --runInBand
```

Import [`../docs/postman/Social-Media-Auth.postman_collection.json`](../docs/postman/Social-Media-Auth.postman_collection.json)
into Postman to try register, login, `/me`, and logout. Postman retains the
authentication cookie between requests.
