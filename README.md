# Mini Noise Reporter

A Mini Noise Reporter Application to report disturbances within the area.

**Live demo:** [noise-reporter-application.vercel.app](https://noise-reporter-application.vercel.app)

> The live demo hosts the front end only. The Express API isn't deployed, so submitting a report only works when you run the app locally.

![Mini Noise Reporter screenshot](docs/ScreenshotOfApplication.png)

## Stack

**Front end**

- React 18 + TypeScript
- Vite (dev server + build tool)
- React Router (multi-page navigation)
- Zustand (global form state across pages)
- TanStack Query (submission + loading/error states)
- Zod (form validation)
- Tailwind CSS (styling)

**Back end**

- Express 5 (REST API)
- SQLite via Node's built-in `node:sqlite`
- Zod (request validation, with the schemas shared with the front end)

**Testing**

- Cypress (end-to-end tests)

## The user journey

1. **Start**: intro page, click "Start report"
2. **Noise type**: pick a type (music, construction, shouting, something else)
3. **Noise details**: how long it has been happening, plus a description
4. **Your details**: first name, last name and email, validated with Zod
5. **Summary**: check your answers before submitting
6. **Confirmation**: shows the case reference returned by the API (e.g. `NR-1A2B3C4D`)

## Project structure

```
src/            React front end (pages, components, store, hooks)
src/schemas/    Zod schemas shared by the front end and the API
server/         Express API (index.ts) and its SQLite database files
cypress/        End-to-end tests, fixtures and custom commands
```

## How it runs

In development there are two servers:

| Server | Port | Command |
| --- | --- | --- |
| Vite (React front end) | 5173 | `npm run dev:client` |
| Express API | 3001 | `npm run dev:server` |

Vite forwards any request to `/api/*` to the Express server (see `vite.config.ts`), so the browser only ever talks to port 5173.

The API stores reports in `server/reports.db`. The file is created automatically on first run and is ignored by git. You can change its location with the `REPORTS_DB_PATH` environment variable, and the API port with `PORT`.

## Getting started

Requires **Node.js 22.13 or later** (for `node:sqlite`).

```bash
npm install
npm run dev
```

`npm run dev` starts both servers together. Open http://localhost:5173.

## API

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Health check |
| `GET` | `/api/readReports` | List all reports |
| `GET` | `/api/readReport/:caseReference` | Get one report |
| `POST` | `/api/SubmitCase` | Submit a report and get back a `caseReference` |
| `PATCH` | `/api/updateReport/:caseReference` | Update one or more fields of a report |
| `DELETE` | `/api/deleteReport/:caseReference` | Delete a report |

Invalid input returns `400` with a message and an `errors` object keyed by field name.

## Testing

```bash
npm run test:e2e
```

This starts both servers, with the API using a separate database (`server/reports.e2e.db`). It waits until both are up, then runs the Cypress suite headlessly.

To open Cypress interactively, run `npm run dev:e2e` in one terminal and `npm run cy:open` in another.

The tests currently cover the Start, Noise type and Noise details pages.

## Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Start the front end and the API (API reloads on change) |
| `npm run dev:client` | Start only the Vite front end |
| `npm run dev:server` | Start only the API |
| `npm run build` | Type-check and build the front end for production |
| `npm run preview` | Serve the production build locally |
| `npm run dev:e2e` | Start both servers for testing, using the test database |
| `npm run test:e2e` | Run the Cypress suite against freshly started servers |
| `npm run cy:open` | Open the Cypress UI |
| `npm run cy:run` | Run Cypress headlessly against servers that are already running |
