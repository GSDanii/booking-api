# booking-api

JSON API to book classes with limited capacity and a waitlist, built with Express 5, TypeScript, TypeORM and MySQL.

The interesting part is what happens when many people want the last place at the same time: a class is never overbooked, nobody books twice, and a place that becomes free goes to the first person waiting.

## Run it with Docker

```bash
cp .env.example .env
docker compose up --build --wait
```

The API listens on `http://127.0.0.1:3100`, with the database ready and migrated. Then:

```bash
# Example classes and bookings
docker compose exec api npm run seed

# An admin, to create classes. Choose your own password, 12 characters or more
docker compose exec -e ADMIN_EMAIL=admin@example.com -e ADMIN_NAME=Admin -e ADMIN_PASSWORD='...' api npm run create-admin

# 100 people booking 10 places at the same time
docker compose exec api npm run rush
```

`rush` sends real HTTP requests, prints what the database ended up with, and deletes its own data:

```text
┌──────────────────┬────────┐
│ (index)          │ Values │
├──────────────────┼────────┤
│ requests at once │ 100    │
│ answered 201     │ 100    │
│ places           │ 10     │
│ confirmed        │ 10     │
│ waiting          │ 90     │
│ milliseconds     │ 470    │
└──────────────────┴────────┘
```

[`requests.http`](requests.http) has every request ready to send from VS Code (REST Client) or a JetBrains IDE.

## How a place is booked

Two requests that count the free places at the same time would both see the last one and both take it. So every operation that moves places (book, cancel, change the capacity, cancel the class) first locks the row of the class:

```mermaid
sequenceDiagram
    participant A as Ana
    participant B as Ben
    participant DB as MySQL
    A->>DB: BEGIN, SELECT class FOR UPDATE
    B->>DB: BEGIN, SELECT class FOR UPDATE
    Note over B,DB: Ben waits for the lock
    A->>DB: Count confirmed: 9 of 10
    A->>DB: INSERT booking CONFIRMED
    A->>DB: COMMIT
    DB-->>B: Lock granted
    B->>DB: Count confirmed: 10 of 10
    B->>DB: INSERT booking WAITLISTED
    B->>DB: COMMIT
```

- **Only one row is locked.** Different classes do not share a lock.
- **`READ COMMITTED`**, so that whoever gets the lock counts what the previous transaction has just written, not an older snapshot.
- **No counter of free places.** They are counted from the bookings, so there is no second number that could disagree with them.
- **The time is checked after getting the lock**, because a class may start while the request waits.
- **The database has the last word on duplicates.** MySQL has no partial indexes, so a generated column is `1` while the booking is active and `NULL` once cancelled, and a unique index covers class, user and that column. Cancelled bookings stay as history.

The price is that bookings of one class go through one at a time, each holding its lock for a few milliseconds. For classes of up to 1000 places that is a good trade for something this easy to reason about.

It has a limit: each waiting request keeps one of the 10 connections of the pool. If a transaction got stuck, those waiting would give up with a `503` after 5 seconds for the lock, but meanwhile requests for other classes would queue for a connection. With that much demand, the next step would be a queue in front of the popular class.

[`test/concurrency.test.ts`](test/concurrency.test.ts) checks it with simultaneous requests against a real MySQL. Those tests fail if the lock is removed.

## Endpoints

All of them under `/api/v1`, except `/health`.

| Method and path              | Who    | What it does                                                  |
| ---------------------------- | ------ | ------------------------------------------------------------- |
| `POST /auth/register`        | Anyone | Creates a member                                              |
| `POST /auth/login`           | Anyone | Returns an access token, valid for one hour                   |
| `GET /lessons`               | Anyone | Upcoming classes with their free places. `from`, `to`         |
| `GET /lessons/:id`           | Anyone | One class                                                     |
| `POST /lessons`              | Admin  | Creates a class                                               |
| `PATCH /lessons/:id`         | Admin  | Changes title or capacity. New places go to the waitlist      |
| `POST /lessons/:id/cancel`   | Admin  | Cancels a class                                               |
| `GET /lessons/:id/bookings`  | Admin  | Who comes and who waits                                       |
| `POST /lessons/:id/bookings` | Member | Books, or joins the waitlist. `200` if there was a booking    |
| `GET /me/bookings`           | Member | My bookings, with my position if I am waiting                 |
| `DELETE /bookings/:id`       | Owner  | Cancels a booking. Its place goes to the first person waiting |
| `GET /health`                | Anyone | `200` if the API reaches the database                         |

Lists take `page` and `pageSize` (50 at most). Errors are `application/problem+json` with a stable `code`:

```json
{ "status": 409, "code": "lesson_closed", "title": "Lesson is cancelled or has already started" }
```

## Structure

```text
src/
  routes/        paths and who may call them
  controllers/   from HTTP to the model and back
  models/        rules, transactions and queries
    entities/    TypeORM tables
  views/         the JSON that goes out
  schemas/       the input that is accepted
  middlewares/   login, role, rate limit, errors
  commands/      create-admin, seed, rush
  db/            connection and migrations
```

It is plain MVC on purpose. The rules are few and all of them live next to the transaction that protects them, so more layers would only add files to go through. ESLint keeps the layers apart: models know nothing about Express, and controllers and views know nothing about the database.

## Security

- Passwords are hashed with Argon2id. An unknown email does the same work and gives the same answer as a wrong password.
- The user always comes from the token, and somebody else's booking answers `404`.
- The role travels in the token, so a change of role takes up to one hour to apply.
- Register and login are limited per IP, in memory: several instances would need a shared store. Behind a proxy, Express also needs `trust proxy`.
- Neither passwords nor tokens reach the logs.

## Development

Needs Node 24.14 or later and Docker.

```bash
cp .env.example .env
npm ci
docker compose up -d --wait db
npm run build && npm run migration:run
npm run dev
```

The tests go over HTTP against a real MySQL:

```bash
docker compose --profile test up -d --wait db-test
npm test
```

| Script                              | What it does                              |
| ----------------------------------- | ----------------------------------------- |
| `dev`                               | Starts the API and restarts it on changes |
| `build`, `start`                    | Compiles to `dist` and starts it          |
| `lint`, `format:check`, `typecheck` | ESLint, Prettier and TypeScript           |
| `test`                              | All the tests                             |
| `migration:run`, `migration:revert` | Apply or revert migrations (build first)  |
| `create-admin`, `seed`, `rush`      | The commands above (build first)          |
