# ISP_Billing_System

## Run the production app with Docker

The Docker image builds the Vite frontend and serves it with Nginx. The Convex
backend remains a separate service; deploy it to Convex and point the frontend
at its production URL.

Add these frontend build variables to your ignored `.env` file:

```dotenv
VITE_CONVEX_URL=https://your-deployment.convex.cloud
VITE_HERCULES_OIDC_AUTHORITY=https://your-identity-provider
VITE_HERCULES_OIDC_CLIENT_ID=your-client-id
```

The OIDC authority and client ID are public frontend configuration; do not put
secrets in `VITE_` variables. Keep backend-only credentials in Convex.
The backend also requires `PPPOE_CREDENTIAL_KEY` in Convex environment settings;
see [PPPoE credential protection](#pppoe-credential-protection).

Build and start the container:

```sh
docker compose up --build -d
```

Open `http://localhost:8088`. To use another host port, set `WEB_PORT` in
`.env`. After changing any frontend variables, rebuild the image:

```sh
docker compose up --build -d
```

Register `https://<your-domain>/auth/callback` as an allowed redirect URI with
your OIDC provider. The app defaults to that path on the current domain.

To stop the app:

```sh
docker compose down
```

## REST API and remote servers

Convex HTTP actions are served from the deployment's `.convex.site` URL. The
versioned health endpoint is:

```text
GET https://<deployment>.convex.site/api/v1/health
```

It returns a small JSON liveness response. Existing server, router, RADIUS, and
payment callback routes are also available under `/api`; use their bearer-token
authentication requirements as documented with each integration.

Backend functions can call `internal.servers.requestRemoteApi` to make a
server-to-server REST request. It targets the HTTPS hostname configured for a
registered network server, authenticates with that server's registration token,
and only permits `/api/v1/...` paths. Redirects are not followed; requests time
out after 10 seconds and are limited to 64 KiB, with responses limited to 1 MiB.
The remote host must serve its API over HTTPS on port 443 (for example, through
a TLS reverse proxy). This is an internal function, not a public proxy: any
future public endpoint that uses it must authenticate and authorize its caller.

## Backend roles and initial administrator

Convex checks roles on the server for protected data queries and mutations.
the roles are `admin`, `operator`, `finance`, and `support`. Administrators can
manage every domain; operators manage network infrastructure and packages;
finance users manage financial records and subscriber billing fields; support
users manage tickets and subscriber support workflows, but cannot change
subscriber billing fields or set opening balances. New subscribers start with
zero balance. Legacy `staff` or unassigned accounts have no domain-management
permissions until an administrator assigns a role.

### PPPoE credential protection

The RADIUS authorize endpoint must provide FreeRADIUS a `Cleartext-Password`,
and the authenticate endpoint compares the submitted PAP password. The current
RADIUS design therefore needs plaintext briefly inside the network
authentication path; it must not be returned to dashboard queries or included
in logs. Passwords are stored encrypted with AES-GCM using a random nonce and a
server-only key. This protects database exports, but not a compromised Convex
function runtime.

Before using real subscriber credentials:

1. Generate a high-entropy key (at least 32 characters) and set it as the
   Convex deployment environment variable `PPPOE_CREDENTIAL_KEY` using the
   Convex dashboard or `npx convex env set PPPOE_CREDENTIAL_KEY`. Do not put it
   in a `VITE_` variable or commit it. Keep a    secure backup: encrypted values cannot be decrypted if the key is lost.
   Changing the key requires a separately planned decrypt/re-encrypt migration;
   do not rotate it directly.
2. Encrypt existing plaintext subscriber credentials by calling
   `api.subscribers.encryptLegacyPppoeCredentials` as an administrator with
   `{ paginationOpts: { numItems: 100, cursor: null } }`. Continue with each
   returned `continueCursor` until `isDone` is true.
3. Redact credentials from historical RADIUS logs using
   `api.radius.redactLegacyCredentialLogs` with the same pagination procedure.

Operators set or rotate credentials with
`api.subscribers.setPppoeCredentials`; plaintext is never returned by that
mutation. RADIUS lookup is internal-only, matches the configured PPPoE
username (not phone or email), and requires the request's NAS to belong to the
server identified by its token. For a design that never
retrieves plaintext, replace the current RADIUS flow with a verified
hash-based credential scheme supported by the chosen FreeRADIUS PAP/CHAP
configuration; do not switch to one-way hashes without protocol-level tests.

To bootstrap the first administrator:

1. Sign in once so the app creates your Convex user record.
2. In the Convex dashboard, copy that user's `tokenIdentifier` from the
   `users` table.
3. Set the backend-only Convex environment variable
   `INITIAL_ADMIN_TOKEN_IDENTIFIER` to that exact value.
4. Sign out and sign in again. The sign-in sync promotes only that configured
   identity, and only while no administrator exists.
5. Remove `INITIAL_ADMIN_TOKEN_IDENTIFIER` from the Convex environment after
   the promotion. Administrators can assign roles in Settings > User Access.

Do not set this value as a `VITE_` frontend variable.

## Subscriber client portal

Subscribers sign in to `/portal` with the existing OIDC provider. The provider
must allow the intended customer accounts to sign in (and self-register if
customers will create their own accounts). Signing in alone does not reveal a
subscriber record: an administrator must explicitly link the sign-in account
to the subscriber under **Settings > User Access**. Search by subscriber name
or exact saved phone number. A subscriber can only be linked to one sign-in
account, and the portal never matches records automatically by email or phone.

The portal shows the linked account's plan, status, invoices, payment history,
support tickets, contact details, and latest connection sessions. It does not
return PPPoE usernames or passwords. Customer-created tickets are associated
with the linked subscriber on the server; clients cannot select another
subscriber ID.

### M-Pesa Daraja STK Push

Online payment is optional. Until configured, the portal continues to work and
explains that M-Pesa payments are unavailable. Configure these backend-only
Convex environment variables in the Convex dashboard or with
`npx convex env set NAME value`:

| Variable | Purpose |
| --- | --- |
| `MPESA_CONSUMER_KEY` | Daraja app consumer key |
| `MPESA_CONSUMER_SECRET` | Daraja app consumer secret |
| `MPESA_SHORTCODE` | Paybill shortcode or Buy Goods till |
| `MPESA_PASSKEY` | Daraja STK passkey |
| `MPESA_ENV` | `sandbox` (default) or `production` |
| `MPESA_TRANSACTION_TYPE` | `CustomerPayBillOnline` (default) or `CustomerBuyGoodsOnline` |

Never put Daraja credentials in frontend `VITE_` variables or source control.
The callback URL is generated from Convex's `CONVEX_SITE_URL` system variable
as `https://<deployment>.convex.site/api/payments/mpesa/callback`; it must be
reachable over HTTPS by Safaricom. Use sandbox credentials and test accounts
first, then set production credentials and `MPESA_ENV=production` when ready.

The STK prompt is sent to the phone number saved on the subscriber record. The
customer cannot choose a payment amount. Only pending or overdue whole-KSh
invoices can be paid. The callback is not trusted to mark an invoice paid:
the backend checks the checkout status directly with Daraja and records a
completed transaction idempotently. Pending payments can be checked again from
the portal. If the STK request outcome is uncertain and no checkout tracking ID
was saved, the portal advises contacting billing support before retrying to
avoid duplicate charges.
