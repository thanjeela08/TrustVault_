# Deploy TrustVault on Render

The root `render.yaml` configures one Render web service. It installs and builds the Vite frontend, then starts the Express backend, which serves both the app and `/api` from one origin. This keeps the existing secure session cookie same-site.

## Set up the service

1. Push the repository to GitHub.
2. In Render, choose **New + → Blueprint**, select the repository, and apply the `render.yaml` blueprint.
3. In the service's Environment settings, set `MONGODB_URI`, `SESSION_SECRET`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `SUPABASE_BUCKET`. Use production credentials and keep the Supabase service role key server-side. Render generates `SESSION_SECRET` for the Blueprint service.
4. In MongoDB Atlas, allow the Render service to connect, using a dedicated least-privilege database user.
5. In Supabase, apply [backend/db/migrations/immutable-audit-checkpoints.sql](backend/db/migrations/immutable-audit-checkpoints.sql) after replacing the bucket UUID placeholder with your production bucket ID.
6. Deploy. Render builds `frontend/` and starts the API from `backend/`; the health check uses `/api/health`.
7. Anchor and verify existing audit events once with `node backend/scripts/anchorAuditHistory.js`, using the production environment values. New events are checkpointed automatically.

If you create the service manually instead of using the Blueprint, set the root directory to the repository root, build command to `npm ci --prefix backend && npm ci --prefix frontend && npm run build --prefix frontend`, and start command to `npm start --prefix backend`. Set `NODE_ENV=production` and the environment variables listed above.
