# booking-api

> Work in progress. So far it has the project base: database schema, error handling and a health check.

JSON API to book classes with limited capacity, built with Express 5, TypeScript, TypeORM and MySQL.

## Run it with Docker

```bash
cp .env.example .env
docker compose up --build --wait
curl http://127.0.0.1:3100/health
```

## Run it for development

Needs Node 24.14 or later and Docker.

```bash
cp .env.example .env
npm ci
docker compose up -d --wait db
npm run build && npm run migration:run
npm run dev
```

## Tests

They run against a real MySQL:

```bash
docker compose --profile test up -d --wait db-test
npm test
```

## Scripts

| Script                              | What it does                                          |
| ----------------------------------- | ----------------------------------------------------- |
| `dev`                               | Starts the API and restarts it on changes             |
| `build`                             | Compiles to `dist`                                    |
| `start`                             | Starts the compiled API                               |
| `lint`, `lint:fix`                  | ESLint                                                |
| `format`, `format:check`            | Prettier                                              |
| `typecheck`                         | TypeScript without emitting                           |
| `test`                              | Tests over HTTP and database                          |
| `migration:run`, `migration:revert` | Apply or revert migrations, from `dist` (build first) |
