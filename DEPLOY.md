# Deploying to production

Production runs on one small server (about 900 MB RAM). **Caddy** terminates HTTPS and

- serves the frontend as static files from `/var/www/lokayukta` (the output of `npm run build`), and
- forwards `/api/*` to the backend container on port 5000.

The Vite dev server is not used in production: it sends the browser several MB of unbundled
JavaScript and runs React in development mode, which made the site slow. Do not build on the
server either — it does not have the memory. Build on your own machine and upload the result.

## Frontend

A change to anything under `frontend/` reaches users only after a new build is uploaded.

```bash
cd frontend
npm run build                         # creates frontend/dist
cd dist && tar czf ../dist.tgz . && cd ..
scp -i <key.pem> dist.tgz ubuntu@<server>:/tmp/
ssh -i <key.pem> ubuntu@<server> 'cd /var/www/lokayukta \
  && tar xzf /tmp/dist.tgz --exclude=./index.html \
  && tar xzf /tmp/dist.tgz ./index.html \
  && rm /tmp/dist.tgz'
```

Extract over the existing folder (do not empty it first), with `index.html` last: file names
under `assets/` carry a content hash, so pages already open in someone's browser keep working,
and a new visit only gets the new `index.html` once the files it points to are in place.
Old files in `assets/` can be pruned now and then:

```bash
ssh -i <key.pem> ubuntu@<server> 'find /var/www/lokayukta/assets -type f -mtime +30 -delete'
```

No restart is needed for the frontend.

## Backend

```bash
# copy the changed files into ~/kla/backend on the server, then
ssh -i <key.pem> ubuntu@<server> 'docker restart 17a_backend'
```

On start the container runs `prisma db push` (applies additive schema changes and regenerates the
Prisma client), the seed, and then the server. Always restart after changing
`prisma/schema.prisma`; nodemon alone reloads the code but not the Prisma client.

The seed (`prisma/seed.js`) writes starter data only into an empty table or master category (a
fresh install). It must never re-create rows that are missing: it runs on every restart, and
districts or master entries an administrator removed in Masters would come back.

Take a database backup before a schema change:

```bash
ssh -i <key.pem> ubuntu@<server> \
  'docker exec 17a_postgres pg_dump -U root proposals_db | gzip > ~/backups/proposals_db-$(date +%Y%m%d-%H%M%S).sql.gz'
```

## Caddy

The live config is `/etc/caddy/Caddyfile`; `deploy/Caddyfile` in this repository is a copy of it.
After editing: `sudo caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile`, then
`sudo systemctl reload caddy`.

## Local development

Unchanged: `npm run dev` in `backend/` and in `frontend/`.
