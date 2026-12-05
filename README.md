# Mini Noise Reporter

[![CI](https://github.com/ASamad150821/Noise-Reporter-Application/actions/workflows/ci.yml/badge.svg)](https://github.com/ASamad150821/Noise-Reporter-Application/actions/workflows/ci.yml)

A multi-step form for reporting noise disturbances in your area, with an Express + SQLite API behind it, tested end to end with **25 Cypress tests** (UI flows, network stubbing and direct API assertions) that run on every push.

**Live demo:** [noise-reporter-application.vercel.app](https://noise-reporter-application.vercel.app)

> The live demo hosts the front end only. The Express API isn't deployed, so submitting a report only works when you run the app locally.

![Mini Noise Reporter screenshot](docs/ScreenshotOfApplication.png)

## Stack

**Front end**

- React 18 + TypeScript
- Vite (dev server + build tool)
- React Router (multi-page navigation)
- Zustand (global form state across pages, persisted to `localStorage`)
- TanStack Query (submission + loading state)
- Zod (form validation)
- Tailwind CSS 4 (styling)

**Back end**

- Express 5 (REST API)
- SQLite via Node's built-in `node:sqlite`
- Zod (request validation, with the schemas shared with the front end)

**Testing and CI**

- Cypress with TypeScript (end-to-end and API tests)
- GitHub Actions (type-check, build, Cypress)

## The user journey

1. **Start**: intro page, click "Start"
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
docs/           Tutorials and the bug write-up (see below)
.github/        CI workflow
```

## Getting started

Requires **Node.js 22.13 or later** (for `node:sqlite`).

```bash
npm install
npm run dev
```

`npm run dev` starts both servers together. Open http://localhost:5173.

In development there are two servers:

| Server | Port | Command |
| --- | --- | --- |
| Vite (React front end) | 5173 | `npm run dev:client` |
| Express API | 3001 | `npm run dev:server` |

Vite forwards any request to `/api/*` to the Express server (see `vite.config.ts`), so the browser only ever talks to port 5173.

The API stores reports in `server/reports.db`. The file is created automatically on first run and is ignored by git. You can change its location with the `REPORTS_DB_PATH` environment variable, and the API port with `PORT`.

## API

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Health check |
| `GET` | `/api/readReports` | List all reports |
| `GET` | `/api/readReport/:caseReference` | Get one report |
| `POST` | `/api/SubmitCase` | Submit a report and get back a `caseReference` |
| `PATCH` | `/api/updateReport/:caseReference` | Update one or more fields of a report |
| `DELETE` | `/api/deleteReport/:caseReference` | Delete a report |

Invalid input returns `400` with a message and an `errors` object keyed by field name. The API has no authentication, so it is intended for local use.

## Testing

```bash
npm run test:e2e
```

This starts both servers, with the API using a separate database (`server/reports.e2e.db`), waits until both are up, then runs the Cypress suite headlessly and shuts everything down. Real data in `server/reports.db` is never touched.

To write or debug tests interactively, run `npm run dev:e2e` in one terminal and `npm run cy:open` in another.

**25 tests across 6 spec files:**

| Spec | Tests | What it covers |
| --- | --- | --- |
| `01-start.cy.ts` | 2 | Intro content, Start button navigation |
| `02-noise-type.cy.ts` | 6 | Options, Continue enabled/disabled, single selection, Back, state kept after reload |
| `03-noise-details.cy.ts` | 6 | Duration options, Continue rules (whitespace-only description rejected), Back, state kept after reload |
| `04-your-details.cy.ts` | 5 | Zod validation messages, errors clearing as you type, no API call when invalid, Back |
| `05-summary-and-submit.cy.ts` | 3 | Summary contents, exact request payload, loading state, server-failure handling (network stubbed with `cy.intercept`) |
| `06-full-journey.cy.ts` | 3 | Full click-through against the real server, plus direct API assertions with `cy.request` (status code, case reference format, unique references) |

Some techniques used: seeding the persisted store to skip earlier steps, custom commands and fixtures, `data-cy` selectors for stable locators, and spying on versus stubbing requests.

### Bugs the tests found

Writing the suite exposed two bugs, both fixed: the **Back button on the noise type page didn't navigate**, and the shared **`Button` component dropped its `disabled` prop**, so Continue and Submit could always be clicked. Both are guarded by regression tests (removing either fix again fails them). Details, root causes and fixes: [docs/bugs-found.md](docs/bugs-found.md).

## Continuous integration

One GitHub Actions workflow, [`.github/workflows/ci.yml`](.github/workflows/ci.yml), runs on every push and pull request to `main`:

1. **Type-check & build**: `npm run typecheck` (the app and the Cypress tests), then `npm run build`
2. **Cypress end-to-end tests**: `npm run test:e2e` (only if step 1 passes). Screenshots from failed tests are uploaded as an artifact.

## Tutorials: build it yourself

Three step-by-step guides rebuild this app from an empty folder. Every file is included in full, and following all three gives you exactly the code in this repo.

1. [Front end](docs/01-frontend-tutorial.md): Vite, React pages, routing, the persisted Zustand store, Zod validation, and submitting with TanStack Query
2. [Back end](docs/02-backend-tutorial.md): the Express API, SQLite storage, shared Zod validation, and the Vite proxy that connects the two
3. [Cypress tests](docs/03-cypress-tutorial.md): the 25-test suite, stubbing and spying on requests, API tests, and running it in GitHub Actions

See also: [Bugs found by the tests](docs/bugs-found.md).

## Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Start the front end and the API (API reloads on change) |
| `npm run dev:client` | Start only the Vite front end |
| `npm run dev:server` | Start only the API |
| `npm run build` | Type-check and build the front end for production |
| `npm run typecheck` | Type-check the app and the Cypress tests without building |
| `npm run preview` | Serve the production build locally |
| `npm run dev:e2e` | Start both servers for testing, using the test database |
| `npm run test:e2e` | Run the Cypress suite against freshly started servers |
| `npm run cy:open` | Open the Cypress UI |
| `npm run cy:run` | Run Cypress headlessly against servers that are already running |

## Licence

[MIT](LICENSE) © 2026 Mohammed Samad
