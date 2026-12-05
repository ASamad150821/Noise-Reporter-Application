# Part 2: Building the Noise Reporter back end

This is the second of three tutorials that rebuild the Noise Reporter from scratch:

1. [Front end](01-frontend-tutorial.md): the React pages the customer clicks through
2. **Back end** (this document): the Express API that validates and stores each report in SQLite
3. [Cypress tests](03-cypress-tutorial.md): the 25-test end-to-end suite and the CI workflow

At the end of Part 1, the Summary page POSTs the customer's report to `/api/SubmitCase` and lands on the 404 page, because nothing is listening. In this part you'll build the small server that receives the report, validates it, gives it a case reference, saves it to a SQLite database and replies. Then you'll connect the two, so one command runs the whole app.

> **Convention:** a heading like 📄 **`server/index.ts`** followed by a code block means *create this file with exactly this content*. The code blocks are copies of the files in this repository. Short snippets without that heading are for explanation only.

---

## 0. What the back end must do

Start with the **contract**: the agreement between the front end and the back end about what gets sent and what comes back. Part 1 already defines the front end's side, so the server has to match it.

**Request** sent by the Summary page:

```http
POST /api/SubmitCase
Content-Type: application/json

{
  "noiseType": "music",
  "howLong": "weeks",
  "description": "Bass music from the flat above, every night after 11pm",
  "firstName": "Jane",
  "lastName": "Doe",
  "email": "jane.doe@example.com"
}
```

**Response** the page expects when it works:

```http
HTTP/1.1 201 Created
Content-Type: application/json

{ "caseReference": "NR-1A2B3C4D" }
```

Any non-2xx status is treated as a failure.

**Response** when the data is invalid (for example, a malformed email):

```http
HTTP/1.1 400 Bad Request
Content-Type: application/json

{
  "message": "Invalid Input. Please Try Again",
  "errors": { "email": "Enter A Valid Email Address" }
}
```

The API has six endpoints. The front end only uses the first two. The rest make the API a complete create/read/update/delete (CRUD) service, which also gives the tests more to check.

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/health` | Returns `{ "status": "ok" }`. Lets scripts (and the Cypress runner in Part 3) check that the server is up |
| `POST` | `/api/SubmitCase` | Validates and stores a report, and returns its case reference (`201`) |
| `GET` | `/api/readReports` | Lists every report |
| `GET` | `/api/readReport/:caseReference` | Returns one report, or `404` |
| `PATCH` | `/api/updateReport/:caseReference` | Changes one or more fields of a report, or `404` |
| `DELETE` | `/api/deleteReport/:caseReference` | Deletes a report, or `404` |

**Where reports are stored:** a SQLite database file, `server/reports.db`. SQLite is a real SQL database that lives in a single file, so there is nothing to install or run. Node 22.13+ includes it as the built-in `node:sqlite` module.

---

## 1. The server packages

The libraries were already installed by the `package.json` in Part 1. Here is what each does:

| Package | Why |
|---|---|
| `express` | The web framework: routing, JSON parsing, responses (this project uses Express 5) |
| `@types/express` | TypeScript types for Express |
| `tsx` | Runs a `.ts` file directly with Node, with no build step. `tsx watch` restarts on save |
| `concurrently` | Runs the front end and back end from one command (section 6) |
| `zod` | Already used in Part 1. The server reuses the same schemas to validate requests |

The server lives in the same repo as the front end, in its own `server/` folder:

```bash
mkdir server
```

---

## 2. The smallest possible server

Build the server in small steps and check each one works. First, a server that answers the health check. Save this as `server/index.ts`:

```ts
import express from 'express';

const app = express();

app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
});

app.listen(3001, () => console.log('Server running on http://localhost:3001'));
```

Run it:

```bash
npm run dev:server
```

In a second terminal:

```bash
curl http://localhost:3001/api/health
```

You should get `{"status":"ok"}`.

- `app.get(path, handler)` registers a handler for `GET` requests to that path.
- The handler receives the request (`req`) and the response (`res`). The leading `_` in `_req` tells TypeScript "I know this is unused".
- `res.json(...)` sets `Content-Type: application/json`, turns the object into a JSON string and sends it. The status defaults to 200.
- Port **3001** keeps the server clear of Vite's 5173.

---

## 3. The finished server

Now replace `server/index.ts` with the full version, then read through it piece by piece.

📄 **`server/index.ts`**

```ts
import express from 'express';
import { randomUUID } from 'crypto';
import { resolve } from 'path';
import { reportSchema, updateReportSchema } from "../src/schemas/yourDetails";
import { ZodError } from 'zod';
import { Report } from "../src/schemas/yourDetails"
import { ReportUpdate } from '../src/schemas/yourDetails';
import { DatabaseSync } from 'node:sqlite';

const app = express();
app.use(express.json());

const DB_PATH = resolve(process.env.REPORTS_DB_PATH ?? 'server/reports.db');
const db = new DatabaseSync(DB_PATH);

db.exec(`
  CREATE TABLE IF NOT EXISTS reports (
    caseReference TEXT PRIMARY KEY,
    firstName     TEXT NOT NULL,
    lastName      TEXT NOT NULL,
    email         TEXT NOT NULL,
    noiseType     TEXT NOT NULL,
    howLong       TEXT NOT NULL,
    description   TEXT NOT NULL,
    submittedAt   TEXT NOT NULL
  )
`);

function loadReports(): Report[] {
    return db.prepare('SELECT * FROM reports ORDER BY submittedAt').all() as Report[];
}

function insertReport(report: Report) {
    db.prepare(`
        INSERT INTO reports (caseReference, firstName, lastName, email, noiseType, howLong, description, submittedAt)
        VALUES (:caseReference, :firstName, :lastName, :email, :noiseType, :howLong, :description, :submittedAt)
    `).run(report);
}

function loadReport(reportID: string): Report | undefined {
    return db.prepare('SELECT * FROM reports WHERE caseReference = ?').get(reportID) as Report | undefined;
}

function removeReport(reportID: string): boolean {
    const result = db.prepare('DELETE FROM reports WHERE caseReference = ?').run(reportID);
    return result.changes > 0;
}

function updateReport(caseReference: string, changes: ReportUpdate) : Report | undefined {
    const record = loadReport(caseReference);
    if (!record) {
        return undefined;
    }

    const updated = { ...record, ...changes };
    const { submittedAt, ...params } = updated;   // leave out any keys the SQL doesn't use
    const result = db.prepare(`
        UPDATE reports
        SET firstName = :firstName, lastName = :lastName, email = :email,
            noiseType = :noiseType, howLong = :howLong, description = :description
        WHERE caseReference = :caseReference
    `).run(params);
    if(result.changes === 0) {
        return undefined;
    }
    return updated;
}


app.get('/api/health', (_req, res) => 
    {
        res.json({status: "ok"})
    }
);

app.get('/api/readReports', (_req, res) => {
    
    try {
        const reports = loadReports();
        res.status(200).json({
            reports: reports
        })
    } catch( error : any ) {
        res.status(500).json({
            message: "Something unexpected happened. Please Try Again"
        })
    }
})

app.post('/api/SubmitCase', (req, res) => {
    
    try{
        const parsed =  reportSchema.parse(req.body); // express middleware will attach the body of the request onto req.body

        const caseReference = `NR-${randomUUID().slice(0, 8).toUpperCase()}`;
        const report = { ...parsed, caseReference, submittedAt : new Date().toISOString() };
        
        insertReport(report);
        
        console.log("New Report Received", report);
        res.status(201).json({ caseReference })
        
    }
      catch (error) {
        if(error instanceof ZodError) {
          const fieldErrors : Record<string, string> = {}
          for (const issue of error.issues) {
            const field = String(issue.path[0] ?? "body");
            if(!fieldErrors[field]) {
            fieldErrors[field] = issue.message
            }
          }
       return res.status(400).json({
            message : "Invalid Input. Please Try Again", 
            errors : fieldErrors
        })
        }
        res.status(500).json({
            message : "Something Unexpected Happen. Please Try Again"
        })
      }

});

app.get('/api/readReport/:caseReference', (req, res) =>

    {
        try {
           const recordfound = loadReport(req.params.caseReference);
           if(!recordfound) {
            return res.status(404).json({message: "Record has not been found"})
           }
           res.status(200).json({message: "Record has been found", record: recordfound})
        } catch {
            res.status(500).json({message: "Something unexpected happened. Please Try Again"})
        }

    }
)

app.delete('/api/deleteReport/:caseReference', (req, res) => {
    try {
       const result =  removeReport(req.params.caseReference);
       if(!result) {
            return res.status(404).json({message: "Record has not been deleted"})
        } 
       res.status(200).json({
            message : "Record has been deleted"
        })
    } catch {
        res.status(500).json({message: "Something unexpected happened. Please Try Again"})
    }
})

app.patch('/api/updateReport/:caseReference', (req, res) => {
    try {
        const changes = updateReportSchema.parse(req.body);
        const record = updateReport(req.params.caseReference, changes);
        if(!record) {
            return res.status(404).json({message: "Record has not been updated as it was not initially found"})
        }    
        res.status(200).json({
            message: "Record has been updated",
            recordupdated: record
        })
    } catch (error: any) {
        if(error instanceof ZodError) {
            const fieldErrors : Record<string, string> = {};
            for(const issue of error.issues) {
                const field = String(issue.path[0] ?? "body")
                if(!fieldErrors[field]) {
                    fieldErrors[field] = issue.message
                }
            }
            return res.status(400).json({
                message: "Invalid Input. Please Try Again",
                errors: fieldErrors
            })
        }

        res.status(500).json({
            message: "Something unexpected happened. Please Try Again"
        })
    }
})

const PORT = Number(process.env.PORT ?? 3001);

app.use((req, res) => {
    res.status(404).json({message : `Route ${req.method} ${req.originalUrl} has not been found`})
})

app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
})
```

### The database

```ts
const DB_PATH = resolve(process.env.REPORTS_DB_PATH ?? 'server/reports.db');
const db = new DatabaseSync(DB_PATH);
db.exec(`CREATE TABLE IF NOT EXISTS reports (...)`);
```

- `DatabaseSync` opens (or creates) the file. `CREATE TABLE IF NOT EXISTS` makes the first run set itself up and later runs reuse the table.
- **`DB_PATH` comes from an environment variable** if one is set, otherwise `server/reports.db`. Part 3 uses this to send test reports to a separate file (`server/reports.e2e.db`) so tests never touch real data.
- The small helper functions (`loadReports`, `insertReport`, `loadReport`, `removeReport`, `updateReport`) each run one SQL statement. Values are passed as *parameters* (`?` or `:name`), never glued into the SQL string, which is what prevents SQL injection.

### Creating a report: `POST /api/SubmitCase`

- **`app.use(express.json())`** is *middleware*: it runs before every route. For requests with `Content-Type: application/json` it parses the body into `req.body`. Without it, `req.body` is `undefined`. It's the most common Express mistake.
- **Validate first.** `reportSchema.parse(req.body)` is the same Zod schema the front end uses (`src/schemas/yourDetails.ts`). Only the fields in the schema survive, so extra fields from a buggy or malicious client aren't stored.
- **Case reference.** `randomUUID()` gives something like `1a2b3c4d-5e6f-...`. We take the first 8 hex characters and upper-case them, giving `NR-1A2B3C4D`. That's short enough to read over the phone, and collisions are extremely unlikely at this scale (8 hex characters is about 4.3 billion values).
- **`submittedAt`** is added by the *server*. Never trust the client's clock for timestamps.
- **`201 Created`** is the correct status for "a new thing was created".
- **Errors.** A `ZodError` becomes `400` with a `{ field: message }` object, keeping the first message for each field. Anything unexpected becomes `500`.

### Reading, updating and deleting

- `GET /api/readReports` returns `{ reports: [...] }` ordered by submission time.
- `GET /api/readReport/:caseReference` reads the value from `req.params`. A missing report gives `404`.
- `PATCH /api/updateReport/:caseReference` validates the body with `updateReportSchema` (every field optional, no unknown fields, at least one field), merges the changes over the stored report and writes it back. The case reference and `submittedAt` can't be changed.
- `DELETE /api/deleteReport/:caseReference` checks `result.changes` to tell "deleted" from "nothing matched" (`404`).
- The last `app.use(...)` is a catch-all. Express checks routes in order, so anything that didn't match above gets a JSON `404`.
- `PORT` comes from the environment too, defaulting to 3001.

Try the main endpoints (with `npm run dev:server` running):

```bash
# Create a report: expect 201 and a case reference
curl -i -X POST http://localhost:3001/api/SubmitCase \
  -H "Content-Type: application/json" \
  -d '{"firstName":"Jane","lastName":"Doe","email":"jane@example.com","noiseType":"music","howLong":"days","description":"Loud bass"}'

# Invalid email: expect 400 and an errors object
curl -i -X POST http://localhost:3001/api/SubmitCase \
  -H "Content-Type: application/json" \
  -d '{"firstName":"Jane","lastName":"Doe","email":"nope","noiseType":"music","howLong":"days","description":"Loud bass"}'

# Read it back (use your own case reference)
curl http://localhost:3001/api/readReport/NR-1A2B3C4D

# Change one field
curl -X PATCH http://localhost:3001/api/updateReport/NR-1A2B3C4D \
  -H "Content-Type: application/json" -d '{"description":"Still loud"}'

# Delete it
curl -X DELETE http://localhost:3001/api/deleteReport/NR-1A2B3C4D
```

Stop the server (Ctrl+C), start it again and read the report back (before deleting it). It's still there. That's the point of storing reports in a database file.

> 🔒 **Personal data:** the database holds customers' names and emails. `server/*.db` is in `.gitignore` so real reports are never committed. Keep it that way.

---

## 4. Connect the front end: the Vite proxy

The front end is served from `http://localhost:5173` and the API from `http://localhost:3001`. Those are different **origins** (the port counts), so a browser `fetch('http://localhost:3001/...')` from the page would be blocked by **CORS** unless the server opted in.

Instead of fetching a different origin, the front end calls a *relative* URL (`/api/SubmitCase`) on its own origin, and the Vite dev server forwards it:

```
Browser ──POST /api/SubmitCase──▶ Vite :5173 ──proxy──▶ Express :3001
        ◀───── 201 {caseReference} ────────────────────┘
```

📄 **`vite.config.ts`**

```ts
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const API_PORT = process.env.PORT ?? 3001;

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': `http://localhost:${API_PORT}`,
    },
  },
})
```

Any request whose path starts with `/api` is forwarded to Express, and everything else is served by Vite as usual. The browser only ever talks to one origin, so there's no CORS to deal with, and the front-end code doesn't hard-code a server address. The target port follows the `PORT` environment variable, so changing the API's port needs no code change.

Restart the dev server after changing `vite.config.ts`.

---

## 5. One command for both servers

The `package.json` from Part 1 already has these scripts:

```json
"dev": "concurrently \"vite\" \"tsx watch server/index.ts\"",
"dev:client": "vite",
"dev:server": "tsx watch server/index.ts",
```

| Script | Runs |
|---|---|
| `npm run dev` | Both servers together, with output prefixed `[0]` (Vite) and `[1]` (Express) |
| `npm run dev:client` | Only the front end |
| `npm run dev:server` | Only the API, restarting on save |

Stop any servers you started by hand, then:

```bash
npm run dev
```

---

## 6. Test the whole app by hand

1. Open http://localhost:5173 and go through all six steps.
2. The confirmation page should now show a case reference like `NR-1A2B3C4D`.
3. The `[1]` lines in the terminal show `New Report Received { ... }` with all the fields.
4. Open http://localhost:5173/api/readReports. The report is in the list with the same case reference.
5. **Test the failure path:** stop the API, run only `npm run dev:client` and submit again. The proxy can't reach Express, so it returns an error status and the app shows the 404 page. Start the API again and submit once more, and it goes through.

Finally, run the same check as Part 1:

```bash
npm run build
```

---

## 7. Limitations, and what a production version would change

This server is intentionally small. Know its limits before you build on it:

| Limitation | Why it matters | Production fix |
|---|---|---|
| **No authentication** | Anyone who can reach the API can list, change or delete every report, including names and emails | Require a login (for example a JWT) on everything except `POST /api/SubmitCase`. This is also why the live demo hosts only the front end |
| **Synchronous database calls** (`node:sqlite`'s `DatabaseSync`) | Blocks the server while a query runs, so other requests wait | Fine for a single-user app. For real traffic, use an async client for PostgreSQL or similar |
| **One database file on one machine** | Doesn't scale across servers, and backups are manual | A hosted database |
| **Unpaginated list** | `GET /api/readReports` returns every row | Add `limit`/`offset` parameters |
| **Proxy only exists in dev** | `vite build` outputs static files, and nothing forwards `/api` in production | Serve `dist/` from Express with `express.static`, or put both behind one reverse proxy. The live demo has no API at all |
| **Hard-coded error messages and inconsistent casing in paths** (`/api/SubmitCase` vs `/api/readReports`) | Harder for other developers to guess | Pick one convention before the API has other users |

---

## Common mistakes

| Symptom | Likely cause |
|---|---|
| `req.body` is `undefined` (or every field fails validation) | `app.use(express.json())` is missing, or the request has no `Content-Type: application/json` header |
| `EADDRINUSE: address already in use :::3001` | The server is already running in another terminal. Stop it, or find it with `lsof -i :3001` |
| Front end gets 404 for `/api/SubmitCase` | The proxy is missing from `vite.config.ts`, or Vite wasn't restarted after adding it |
| Front end gets 502 Bad Gateway or lands on the 404 page | Express isn't running, so the proxy has nothing to forward to. Check the `[1]` output of `npm run dev` |
| `Cannot find module 'node:sqlite'` or `ERR_UNKNOWN_BUILTIN_MODULE` | Node is older than 22.13. Check `node --version` |
| `reports.db` created in an unexpected folder | The server was started from a different directory. Always run the npm scripts from the project root |

---

## Exercises

1. **Add authentication.** Protect `readReports`, `readReport`, `updateReport` and `deleteReport` with a token check, and leave `SubmitCase` open. Write the failing Cypress tests first (see Part 3, exercise 4).
2. **Pagination.** Add `?limit=` and `?offset=` to `GET /api/readReports`.
3. **Consistent paths.** Redesign the endpoints as `/api/reports` and `/api/reports/:caseReference` with the HTTP method doing the work. What has to change in the front end, the proxy and the tests?
4. **Unique constraint on content.** Should the same person be able to submit the identical report twice? Decide, then enforce it (or document why not).
5. **Move to PostgreSQL.** Replace the helper functions with a PostgreSQL client. The API contract should stay exactly the same, so the front end needs no changes.

➡️ **Next:** [Part 3: Testing it all with Cypress](03-cypress-tutorial.md)
