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
VITE_HERCULES_WEBSITE_ID=your-website-id
```

`VITE_HERCULES_WEBSITE_ID` is optional and only affects social-preview images.
The OIDC authority and client ID are public frontend configuration; do not put
secrets in `VITE_` variables. Keep backend-only credentials in Convex.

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
