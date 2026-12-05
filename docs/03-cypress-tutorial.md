# Part 3: Testing the Noise Reporter with Cypress

This is the last of three tutorials that rebuild the Noise Reporter from scratch:

1. [Front end](01-frontend-tutorial.md): the React pages the customer clicks through
2. [Back end](02-backend-tutorial.md): the Express API that validates and stores each report in SQLite
3. **Cypress tests** (this document): the 25-test end-to-end suite and the CI workflow

You have a working app. Now you'll prove it works, and keep proving it every time the code changes, with **25 Cypress end-to-end tests**. They cover every page: navigation, button enable/disable rules, answers that survive a reload, validation, the exact data sent to the API, loading and error states, and a full journey plus API tests against the real server.

**What you'll learn**

1. Configuring Cypress in a Vite + Express project
2. Running the app for tests without touching real data
3. Choosing selectors that don't break when the styling changes
4. Writing specs page by page
5. Skipping slow setup by seeding app state
6. Stubbing, spying on and asserting against network requests (`cy.intercept`)
7. Custom commands and fixtures to cut repetition
8. A true end-to-end test and API tests (`cy.request`)
9. Reading a failing test, and making sure your tests *can* fail
10. Running type-check, build and the suite in GitHub Actions

> **Convention:** a heading like 📄 **`cypress.config.ts`** followed by a code block means *create this file with exactly this content*. The code blocks are copies of the files in this repository. Short snippets without that heading are for explanation only.

---

## 0. Decide what to test before writing any tests

Tests describe **behaviour**, what a user can see and do, not implementation. Before writing any code, list the behaviours from Parts 1 and 2:

| Page | Behaviours worth a test |
|---|---|
| Start | Shows the intro. **Start** goes to `/noise-type` |
| Noise type | Four options. Continue disabled until one is picked. Only one can be picked. Back → `/`. Choice survives a reload |
| Noise details | Placeholder plus four durations. Continue needs *both* fields. Spaces-only description doesn't count. Back keeps earlier answers. Survives a reload |
| Your details | Blank fields → three errors. Bad email → email error only. Errors clear as you type. An invalid form never calls the API. Back keeps earlier answers |
| Summary | Shows the answers. Submit sends **all six** answers. Submit is disabled while sending. A server error is handled |
| Confirmation | Shows the case reference from the API |
| API | Returns 201 and an `NR-XXXXXXXX` reference. References are unique |

Each page becomes a spec file (the last two share the full-journey file), and each behaviour becomes an `it(...)`.

Two things from the earlier parts matter a lot for testing:

- **State is persisted to `localStorage`** under `mini-noise-reporter-storage` (Part 1, section 5). So tests can *pre-fill* answers and start on any page.
- **The server's database file comes from `REPORTS_DB_PATH`** (Part 2, section 3). So test runs can write to their own file.

---

## 1. Cypress is already installed

`cypress` and `start-server-and-test` were installed by the `package.json` in Part 1.

- `cypress` is the test runner. The first install also downloads a ~500 MB app binary to `~/Library/Caches/Cypress` (macOS) or `~/.cache/Cypress` (Linux).
- `start-server-and-test` starts the app, waits until it responds, runs the tests and shuts the app down. It's used for one-command local runs.

Check it installed:

```bash
npx cypress --version
```

---

## 2. Configure Cypress

📄 **`cypress.config.ts`**

```ts
import { defineConfig } from 'cypress';

export default defineConfig({
  e2e: {
    baseUrl: 'http://localhost:5173',
    viewportWidth: 1280,
    viewportHeight: 800,
    video: false,
  },
});
```

`baseUrl` lets you write `cy.visit('/noise-type')` instead of the full URL, and `cy.request('/api/...')` goes through the same origin, so it passes through the Vite proxy from Part 2. `video: false` keeps runs fast. Cypress still saves a screenshot when a test fails.

Create the folder layout Cypress expects:

```bash
mkdir -p cypress/e2e cypress/fixtures cypress/support
```

```
cypress/
  e2e/            ← spec files (*.cy.ts), run in filename order
  fixtures/       ← test data as JSON
  support/
    e2e.ts        ← loaded before every spec
    commands.ts   ← custom commands (section 6)
  tsconfig.json   ← TypeScript settings for the tests only
```

Tests get their own tsconfig, so Cypress globals (`cy`, `describe`, `expect`) are available in tests but can't leak into app code:

📄 **`cypress/tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "es2023",
    "lib": ["ES2023", "DOM"],
    "module": "esnext",
    "moduleResolution": "bundler",
    "types": ["cypress", "node"],
    "strict": true,
    "noEmit": true,
    "skipLibCheck": true
  },
  "include": ["**/*.ts", "../cypress.config.ts"]
}
```

📄 **`cypress/support/e2e.ts`**

```ts
import './commands';
```

For now, create `cypress/support/commands.ts` as an empty file containing only `export {};`. You'll fill it in section 6.

The Cypress output and the test database are already ignored by the `.gitignore` from Part 1 (`cypress/videos`, `cypress/screenshots` and `server/reports.e2e.db*`).

---

## 3. Run the app for tests without touching real data

The full-journey test really submits reports. If it wrote to `server/reports.db`, every test run would add fake customers to your real data. Part 2 already made the file path configurable, so a test script just points it somewhere else.

These scripts are already in `package.json`:

```json
"dev:e2e": "concurrently \"vite --port 5173 --strictPort\" \"REPORTS_DB_PATH=server/reports.e2e.db tsx server/index.ts\"",
"cy:open": "cypress open",
"cy:run": "cypress run",
"test:e2e": "start-server-and-test dev:e2e \"http://localhost:5173|http://localhost:3001/api/health\" cy:run"
```

| Script | What it does |
|---|---|
| `dev:e2e` | Both servers, with the API writing to `server/reports.e2e.db`. `--strictPort` makes Vite fail loudly rather than silently moving to 5174, which would make every test hit the wrong URL. The server uses `tsx` rather than `tsx watch`, so it doesn't restart halfway through a run |
| `cy:open` | The interactive runner. Use it while **writing** tests |
| `cy:run` | Runs every spec headlessly in the terminal, against servers that are already running |
| `test:e2e` | Starts `dev:e2e`, waits for **both** URLs (the `/api/health` endpoint from Part 2 exists for exactly this), runs `cy:run`, then stops everything. One command, same as CI |

> **Windows:** `VAR=value command` is Unix shell syntax. On Windows, install `cross-env` and write `cross-env REPORTS_DB_PATH=server/reports.e2e.db tsx server/index.ts`.

The day-to-day workflow while writing tests:

```bash
npm run dev:e2e    # terminal 1: leave running
npm run cy:open    # terminal 2: choose E2E Testing → Chrome → click a spec
```

The runner re-runs a spec every time you save it.

---

## 4. Choosing selectors

This is the most important habit in UI testing: **a selector should survive a restyle or a refactor.**

| ❌ Brittle | ✅ Robust | Why |
|---|---|---|
| `.bg-blue-600` | `cy.contains('button', 'Continue')` | Tailwind classes change whenever the design changes |
| `div > div:nth-child(2) input` | `[data-cy="email"]` | DOM structure changes all the time |
| `cy.get('select')` | `[data-cy="how-long"]` | Breaks as soon as a second dropdown is added |

This suite uses two strategies:

1. **What the user sees**, like `cy.contains('button', 'Submit')` or `cy.contains('label', 'Loud Music')`. If the text changes, the test *should* fail, because the user experience changed.
2. **`data-cy` attributes** for things without stable visible text: inputs, error messages and the case reference. They exist only for tests, so nobody changes them by accident.

You already added every `data-cy` attribute while building the pages in Part 1:

| Attribute | Where |
|---|---|
| `data-cy="how-long"`, `data-cy="description"` | `src/pages/NoiseDetails.tsx` |
| `data-cy="firstName"` / `"lastName"` / `"email"` | `src/components/YourDetailsInputField.tsx`, taken from the `field` prop |
| `data-cy="firstName-error"` etc. | The same component, on the error `<p>` |
| `data-cy="case-reference"` | `src/pages/Confirmation.tsx` |

> **Tip:** In `cy:open`, click the crosshair (**Selector Playground**) and then click any element. Cypress suggests a selector and prefers `data-cy` when there is one.

---

## 5. Your first spec: Start page

📄 **`cypress/e2e/01-start.cy.ts`**

```ts
describe('Start Page', () => {
    beforeEach(() => {
        cy.visit('/');
    });

    it('shows the heading and introduction', () => {
        cy.contains('h2', 'Report noise in your area').should('be.visible');
        cy.contains('It takes about two minutes').should('be.visible');
    });

    it('takes the user to the noise type page when they start a report', () => {
        cy.contains('button', 'Start').click();
        cy.location('pathname').should('eq', '/noise-type');
        cy.contains('legend', 'What kind of noise is it?').should('be.visible')
    })
})
```

Concepts:

- `describe` groups tests, `it` is one test and `beforeEach` runs before every `it`.
- **Each test is isolated.** Cypress clears `localStorage`, cookies and the page between tests. Never rely on an earlier test having run.
- **Arrange → act → assert.** Visit the page, click, check the result.
- **Cypress retries automatically.** `.should(...)` keeps retrying for up to 4 seconds until it passes, so there's no `cy.wait(1000)` anywhere in this suite. Never add fixed waits. Assert on the thing you're waiting for.
- `cy.location('pathname')` is how you assert on routing.

Run it in `cy:open` and watch it pass. Click each step in the left panel and Cypress shows you the page as it was at that moment ("time travel").

---

## 6. Custom commands (write them before you need them twice)

The next specs repeatedly pick a noise type, fill the details and fill the Your details form. Wrap each of those in a **custom command**, and add one command that starts a test on any page with the store pre-filled (section 7 explains how that works).

📄 **`cypress/support/commands.ts`**

```ts
type NoiseState = {
  noiseType?: string;
  howLong?: string;
  description?: string;
  yourDetails?: { firstName: string; lastName: string; email: string };
  caseReference?: string;
};

declare global {
  namespace Cypress {
    interface Chainable {
      //Custom command that will pick a noise type by its visible label - e.g. "Loud Music"
      chooseNoiseType(label: string) : Chainable<JQuery<HTMLElement>>;
      //Custom command that will fill in the "Tell Us More About It" Page
      fillNoiseDetails(howLongLabel: string, description: string) : Chainable<JQuery<HTMLElement>>;
       //Custom command that will fill in the "Your Details" page
      fillYourDetails(details: {firstName: string, lastName: string, email: string}) : Chainable<JQuery<HTMLElement>>;
      //Visit a page with the Zustand Store pre-filled, skipping earlier steps of the form
      visitWithState(path: string, state: NoiseState) : Chainable<AUTWindow>;
    }
  }
}

Cypress.Commands.add('chooseNoiseType', (label) => {
  return cy.contains('label', label).find('input[type="radio"]').check();
});

Cypress.Commands.add('fillNoiseDetails', (howLongLabel, description) => {
  cy.get('[data-cy="how-long"]').select(howLongLabel);
  return cy.get('[data-cy="description"]').clear().type(description);
});

Cypress.Commands.add('fillYourDetails', ({firstName, lastName, email}) => {
  cy.get('[data-cy="firstName"]').clear().type(firstName);
  cy.get('[data-cy="lastName"]').clear().type(lastName);
  return cy.get('[data-cy="email"]').clear().type(email);
});

// The app persists its store to localStorage under this key (see src/store/useNoiseStore.ts).
const STORE_KEY = 'mini-noise-reporter-storage';

const emptyState: Required<NoiseState> = {
  noiseType: '',
  howLong: '',
  description: '',
  yourDetails: { firstName: '', lastName: '', email: '' },
  caseReference: '',
};

Cypress.Commands.add('visitWithState', (path, state) => {
  return cy.visit(path, {
    onBeforeLoad: function(window) {
      window.localStorage.setItem(STORE_KEY, 
        JSON.stringify({state: {...emptyState, ...state}, version: 0})
      );
    },
  });
});


export {}
```

- `Cypress.Commands.add(name, fn)` registers `cy.name(...)`.
- The `declare global { namespace Cypress { interface Chainable { ... } } }` block tells TypeScript the new commands exist. Without it, `cy.chooseNoiseType` is a type error. `export {}` turns the file into a module, which `declare global` requires.
- Commands *return* the last chain, so callers can keep chaining: `cy.fillYourDetails(x).should(...)`.
- Interaction methods: `.check()` for radios and checkboxes, `.select('Visible label')` for `<select>`, `.type()` for text (with `.clear()` first if the field might already have a value).

**Fixtures** hold test data. Use obviously fake details and `example.com` emails, never a real person's:

📄 **`cypress/fixtures/reporter.json`**

```json
{
  "firstName": "Jane",
  "lastName": "Doe",
  "email": "jane.doe@example.com"
}
```

Load it with `cy.fixture('reporter').then((reporter) => ...)`. The names are short on purpose: the schema allows at most 10 characters for first and last names.

---

## 7. Noise type page, and why seeding state matters

📄 **`cypress/e2e/02-noise-type.cy.ts`**

```ts
describe('Noise type page', () => {
    beforeEach(() => {
        cy.visit('noise-type');
    });

    it('lists every noise type action', () => {
        const labels = ['Loud Music', 'Construction', 'Shouting / arguing', 'Something else'];

        cy.get('input[name="noiseTypeOption"]').should('have.length', labels.length);
        labels.forEach((label) => {
            cy.contains('label', label).should('be.visible');
        });
    });

    it('disables the Continue button until a noise type is chosen', () => {
        cy.contains('button', 'Continue').should('be.disabled');

        cy.chooseNoiseType('Construction');

        cy.contains('button', 'Continue').should('be.enabled');
    });

    it('only allows one noise type to be selected at a time', () => {
        cy.chooseNoiseType('Loud Music');
        cy.chooseNoiseType('Something else');

        cy.get('input[value="music"]').should('not.be.checked');
        cy.get('input[value="construction"]').should('not.be.checked');
        cy.get('input[value="shouting"]').should('not.be.checked');
        cy.get('input[value="other"]').should('be.checked');
    });

    it('continues to the noise details page', () => {
        cy.chooseNoiseType('Loud Music');
        cy.contains('button', 'Continue').click();

        cy.location('pathname').should('eq', '/noise-details');
    });

    it('goes back to the start page', () => {
        cy.contains('button', 'Back').click();
        cy.location('pathname').should('eq', '/');
    });

    it('remembers the chosen noise type after a page reload', () => {
    cy.chooseNoiseType('Shouting / arguing');
    cy.reload();

    cy.get('input[value="shouting"]').should('be.checked');
    });

})
```

- **Test the negative case too.** "Disabled *before*, enabled *after*." A test that only checked "enabled" would pass even if the button were never disabled.
- The reload test protects the `persist` middleware. If someone removes it, this test fails.
- *goes back to the start page* guards the Back-button bug described in [Bugs found by the tests](bugs-found.md).

### Seeding state: skip the clicking

To test the noise details page you *could* click through the Start and Noise type pages first. That's slow, and if the noise type page breaks, every later spec fails too, which hides where the real problem is.

Instead, **put the app straight into the state you need.** The store is persisted to `localStorage`, so `visitWithState` writes it in `onBeforeLoad`, *before* the app boots and reads it:

```ts
cy.visit('/noise-details', {
  onBeforeLoad(window) {
    window.localStorage.setItem(
      'mini-noise-reporter-storage',
      JSON.stringify({ state: { noiseType: 'music', /* ...other fields empty... */ }, version: 0 }),
    );
  },
});
```

`{ state, version }` is the shape Zustand's `persist` saves. You saw it in DevTools in Part 1, section 14. The command merges your partial state over `emptyState`, so specs only mention what matters:

```ts
cy.visitWithState('/noise-details', { noiseType: 'music' });
```

**Rule of thumb:** test each page *through its UI*, but *set up* each page by the fastest route. Keep one full click-through journey (section 10) to prove the pages connect.

---

## 8. Noise details page

📄 **`cypress/e2e/03-noise-details.cy.ts`**

```ts
describe('Noise Details Page', () => {
    beforeEach(() => {
        cy.visitWithState('/noise-details', {noiseType: 'music'})
    });

    it('offers a placeholder plus four durations', () => {
        cy.get('[data-cy="how-long"] option').then(($options) => {
            const labels = [...$options].map((option) => option.textContent);
            expect(labels).to.deep.equal([
            'Choose An Option',
            'Less than an hour',
            'A few hours',
            'Several days',
            'Weeks or longer',
        ]);
        });
    });

    it('disables Continue until both fields are filled in', () => {
        cy.contains('button', 'Continue').should('be.disabled');

        cy.get('[data-cy="how-long"]').select('A few hours');
        cy.contains('button', 'Continue').should('be.disabled');

        cy.get('[data-cy="description"]').type('Drilling next door');
        cy.contains('button', 'Continue').should('be.enabled');
    });

    it('treats a whitespace-only description as empty', () => {
        cy.fillNoiseDetails('Several days', '     ');

        cy.contains('button', 'Continue').should('be.disabled');
    });

    it('continues to the your details page', () => {
        cy.fillNoiseDetails('Weeks or longer', 'Bass music every night after 11pm');
        cy.contains('button', 'Continue').click();

        cy.location('pathname').should('eq', '/your-details');
    });

    it('goes back to the noise type page and keeps the earlier answer', () => {
        cy.contains('button', 'Back').click();

        cy.location('pathname').should('eq', '/noise-type');
        cy.get('input[value="music"]').should('be.checked');
    });

    it('keeps what the user typed after a page reload', () => {
        cy.fillNoiseDetails('Less than an hour', 'Car alarm');
        cy.reload();

        cy.get('[data-cy="how-long"]').should('have.value', 'under-hour');
        cy.get('[data-cy="description"]').should('have.value', 'Car alarm');
    });

})
```

- `.then(($options) => ...)` hands you the matched jQuery elements, so you can run ordinary JavaScript and a Chai `expect` on them. Checking the *whole list* in order catches a missing, extra or reordered option in one assertion.
- `should('have.value', 'under-hour')` checks the stored **code**, not the label. That's what gets sent to the API.
- The "goes back" test proves the seeded `noiseType` really flowed into the previous page. That's a cross-page check without clicking through from the start.

---

## 9. Your details, Summary and network requests

This is the most instructive part. `cy.intercept` lets you **stub** (fake), **spy on** (watch) or **delay** HTTP requests the page makes.

### Your details: validation

📄 **`cypress/e2e/04-your-details.cy.ts`**

```ts
describe('Your details page', () => {
    // Answers from the earlier pages, seeded into the store so we can start on this page.
    const earlierAnswers = {
        noiseType: 'construction',
        howLong: 'days',
        description: 'Drilling from 7am',
    };

    beforeEach(() => {
        cy.visitWithState('/your-details', earlierAnswers);
    });

    describe('validation', () => {
        it('shows an error for every blank field', () => {
            // Continue stays disabled while any field is empty...
            cy.contains('button', 'Continue').should('be.disabled');

            // ...but spaces count as "filled in" for the button, so Zod has to catch them.
            cy.fillYourDetails({ firstName: '   ', lastName: '   ', email: '   ' });
            cy.contains('button', 'Continue').should('be.enabled').click();

            cy.get('[data-cy="firstName-error"]').should('have.text', 'First Name Is Required');
            cy.get('[data-cy="lastName-error"]').should('have.text', 'Last name is required');
            cy.get('[data-cy="email-error"]').should('have.text', 'Enter A Valid Email Address');
            cy.location('pathname').should('eq', '/your-details');
        });

        it('rejects an invalid email address', () => {
            cy.fillYourDetails({ firstName: 'Jane', lastName: 'Doe', email: 'not-an-email' });
            cy.contains('button', 'Continue').click();

            cy.get('[data-cy="email-error"]').should('have.text', 'Enter A Valid Email Address');
            cy.get('[data-cy="firstName-error"]').should('not.exist');
            cy.get('[data-cy="lastName-error"]').should('not.exist');
        });

        it('clears a field error as soon as the user edits that field', () => {
            cy.fillYourDetails({ firstName: '   ', lastName: '   ', email: '   ' });
            cy.contains('button', 'Continue').click();
            cy.get('[data-cy="firstName-error"]').should('be.visible');

            cy.get('[data-cy="firstName"]').type('J');

            cy.get('[data-cy="firstName-error"]').should('not.exist');
            cy.get('[data-cy="lastName-error"]').should('be.visible');
        });

        it('does not call the API when the form is invalid', () => {
            // A spy handler: it records calls but never replies.
            cy.intercept('POST', '/api/SubmitCase', cy.spy().as('submitCase'));

            cy.fillYourDetails({ firstName: 'Jane', lastName: 'Doe', email: 'not-an-email' });
            cy.contains('button', 'Continue').click();

            cy.location('pathname').should('eq', '/your-details');
            cy.get('@submitCase').should('not.have.been.called');
        });
    });

    it('goes back to the noise details page and keeps the earlier answers', () => {
        cy.contains('button', 'Back').click();

        cy.location('pathname').should('eq', '/noise-details');
        cy.get('[data-cy="description"]').should('have.value', earlierAnswers.description);
    });
});
```

- On this page **Continue** is disabled while a field is empty, so the first test types spaces: that enables the button, and Zod's `trim()` then reports each field as blank. Both the button rule and the schema rule are tested in one flow.
- The error text assertions (`'First Name Is Required'`) are exact. If someone rewords a message, the test tells them.
- *does not call the API* uses `cy.spy()` as the intercept handler. The API is only called from the Summary page, so an invalid form must never reach it. A spy proves something *didn't* happen.
- Nested `describe` blocks (`validation`) share the outer `beforeEach` and make the test report easier to read.

### Summary: submitting

The Summary page is where the report is sent, so these tests start there, with every earlier answer seeded:

📄 **`cypress/e2e/05-summary-and-submit.cy.ts`**

```ts
describe('Summary page: submitting the report', () => {
    const earlierAnswers = {
        noiseType: 'construction',
        howLong: 'days',
        description: 'Drilling from 7am',
    };

    let reporter: { firstName: string; lastName: string; email: string };

    beforeEach(() => {
        // Start on the Summary page as if every earlier step was completed.
        cy.fixture('reporter').then((details) => {
            reporter = details;
            cy.visitWithState('/summary', { ...earlierAnswers, yourDetails: reporter });
        });
    });

    it('sends every answer to the API and shows the case reference', () => {
        // Stub the API so the case reference is predictable.
        cy.intercept('POST', '/api/SubmitCase', {
            statusCode: 201,
            body: { caseReference: 'NR-TEST1234' },
        }).as('submitCase');

        // The summary lists the answers before anything is sent.
        cy.contains('label', 'Noise Type').should('contain.text', 'Construction');
        cy.contains('label', 'Duration').should('contain.text', 'Several days');
        cy.contains('label', 'First Name').should('contain.text', reporter.firstName);

        cy.contains('button', 'Submit').click();

        // One payload combining the answers from all three earlier pages.
        cy.wait('@submitCase').its('request.body').should('deep.equal', {
            ...reporter,
            ...earlierAnswers,
        });

        cy.location('pathname').should('eq', '/confirmation');
        cy.contains('h2', 'Report submitted').should('be.visible');
        cy.get('[data-cy="case-reference"]').should('have.text', 'NR-TEST1234');
    });

    it('disables the button while the request is in flight', () => {
        cy.intercept('POST', '/api/SubmitCase', {
            statusCode: 201,
            body: { caseReference: 'NR-SLOW0001' },
            delay: 1000, // hold the response back so the loading state is visible
        }).as('submitCase');

        cy.contains('button', 'Submit').click();

        cy.contains('button', 'Submitting...').should('be.disabled');
        cy.wait('@submitCase');
        cy.location('pathname').should('eq', '/confirmation');
    });

    it('shows the not found page if the server fails', () => {
        // Current behaviour: a failed submit sends the user to the 404 page (see useSubmitReport.ts).
        cy.intercept('POST', '/api/SubmitCase', { statusCode: 500 }).as('submitCase');

        cy.contains('button', 'Submit').click();
        cy.wait('@submitCase');

        cy.contains('h1', '404 - Page Not Found').should('be.visible');
    });
});
```

What each network technique is for:

| Test | Technique | Why |
|---|---|---|
| *sends every answer…* | **Stub** with a fixed body, then `cy.wait('@alias').its('request.body')` | A fake response gives a predictable case reference to assert on exactly. The request-body check proves the page combines answers from **all three earlier pages** into one payload, which is the most important thing it does |
| *disables the button…* | Stub with **`delay: 1000`** | Holds the request open long enough to see the **Submitting...** state |
| *shows the not found page…* | Stub **`statusCode: 500`** | Error handling you can't easily trigger against a real, healthy server |

- `.as('submitCase')` names an intercept, and `cy.wait('@submitCase')` pauses until it fires, then yields the request and response.
- The failing-server test documents what the app does **today**: a failed submit lands on the 404 page. If you do Part 1, exercise 1, this is the test to update.
- Use the route exactly as the app calls it: `/api/SubmitCase` (capital S and C), the same path the server registers.
- Use `should('not.exist')` for elements removed from the DOM, and `should('not.be.visible')` for elements that are hidden but still there.

---

## 10. The real thing: full journey and API tests

Stubs are fast and predictable, but they can't prove the front end and the *real* back end agree. The last spec uses no stubbed responses and talks to the Express server from Part 2, which is writing to `server/reports.e2e.db` thanks to `dev:e2e`.

📄 **`cypress/e2e/06-full-journey.cy.ts`**

```ts
// These tests talk to the real Express server (no stubbed responses).
// When run via `npm run test:e2e` the server writes to server/reports.e2e.db,
// so your real server/reports.db is left untouched.

const CASE_REFERENCE_PATTERN = /^NR-[0-9A-F]{8}$/;

describe('Full journey (real backend)', () => {
    it('lets a user report a noise from start to finish', () => {
        // Spy only: the request still goes to the real server.
        cy.intercept('POST', '/api/SubmitCase').as('submitCase');

        cy.visit('/');
        cy.contains('button', 'Start').click();

        cy.chooseNoiseType('Loud Music');
        cy.contains('button', 'Continue').click();

        cy.fillNoiseDetails('Weeks or longer', 'Bass music from the flat above, every night after 11pm');
        cy.contains('button', 'Continue').click();

        cy.fixture('reporter').then((reporter) => cy.fillYourDetails(reporter));
        cy.contains('button', 'Continue').click();

        cy.location('pathname').should('eq', '/summary');
        cy.contains('button', 'Submit').click();

        cy.wait('@submitCase').its('response.statusCode').should('eq', 201);
        cy.location('pathname').should('eq', '/confirmation');
        cy.get('[data-cy="case-reference"]').invoke('text').should('match', CASE_REFERENCE_PATTERN);
    });
});

describe('API: POST /api/SubmitCase', () => {
    it('returns 201 and a case reference', () => {
        cy.request('POST', '/api/SubmitCase', {
            firstName: 'Api',
            lastName: 'Test',
            email: 'api.test@example.com',
            noiseType: 'other',
            howLong: 'hours',
            description: 'Created by cy.request',
        }).then((response) => {
            expect(response.status).to.eq(201);
            expect(response.body.caseReference).to.match(CASE_REFERENCE_PATTERN);
        });
    });

    it('gives every report a unique case reference', () => {
        const body = { firstName: 'A', lastName: 'B', email: 'a@b.com', noiseType: 'music', howLong: 'days', description: 'x' };

        cy.request('POST', '/api/SubmitCase', body).then((first) => {
            cy.request('POST', '/api/SubmitCase', body).then((second) => {
                expect(first.body.caseReference).not.to.eq(second.body.caseReference);
            });
        });
    });
});
```

- `cy.intercept(method, url)` **with no response** is a pure spy. The request still reaches the server, but you can `cy.wait` on it and inspect the real response.
- The case reference is random, so assert on its **format** with a regex, not an exact value.
- **`cy.request`** calls the API directly, with no browser page involved. It's ideal for checking the back end's contract from Part 2, section 0, and it's much faster than going through the UI.

After a run, the reports the tests created are in `server/reports.e2e.db`. `server/reports.db` is untouched.

---

## 11. Run the whole suite

```bash
npm run test:e2e
```

Expected result:

```
  ✔  01-start.cy.ts                2 passing
  ✔  02-noise-type.cy.ts           6 passing
  ✔  03-noise-details.cy.ts        6 passing
  ✔  04-your-details.cy.ts         5 passing
  ✔  05-summary-and-submit.cy.ts   3 passing
  ✔  06-full-journey.cy.ts         3 passing
  ✔  All specs passed!            25 passing
```

---

## 12. Make sure your tests can fail

A test that has never failed might not be testing anything. Break the app on purpose and check the right tests catch it. (Put each change back before the next experiment.)

**Experiment 1.** In `src/components/Button.tsx`, delete `disabled={disabled}` from the `<button>` and run the suite again. You should see **5 failures** across four specs, starting with:

```
1) Noise type page
     disables the Continue button until a noise type is chosen:
   AssertionError: Timed out retrying after 4000ms:
   expected '<button.px-4.py-2...>' to be 'disabled'
```

This exact bug happened in the original build of this app (see Part 1, section 4). Every Continue and Submit button was always clickable, and these tests are how it was found.

**Experiment 2.** In `src/pages/NoiseType.tsx`, change the Back button to `navigate("/noise-type")`. The *goes back to the start page* test fails (1 failure). This was the other real bug these tests found.

**Experiment 3.** In `src/store/useNoiseStore.ts`, change the storage key `'mini-noise-reporter-storage'` to something else. The app still persists, so the reload tests pass, but `visitWithState` now seeds a key the app never reads. Every test that starts on a seeded page fails (14 tests across the noise details, your details and summary specs). That's a reminder that seeding state depends on the storage key.

When a test fails, the question is always **"is the test wrong, or the app?"** Don't change the assertion until you've answered it. Debugging checklist:

1. Read the assertion message and the line number it points to.
2. In `cy:open`, click the failing command in the left panel. Cypress time-travels the page to that moment. Open DevTools there.
3. Headless failures save a screenshot to `cypress/screenshots/`.
4. Decide whether the test's expectation is right. If it is, fix the app.

---

## 13. Continuous integration with GitHub Actions

Run type-check, build and the suite on every push and pull request, so a broken change can't reach `main` unnoticed.

📄 **`.github/workflows/ci.yml`**

```yaml
# Continuous Integration for the Noise Reporter app.
# Runs on every push to main and on every pull request targeting main.
name: CI

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]
  workflow_dispatch: # lets you trigger it manually from the Actions tab

# Cancel an in-progress run if a newer commit is pushed to the same branch/PR.
concurrency:
  group: ci-${{ github.ref }}
  cancel-in-progress: true

jobs:
  # Job 1: type-check and build the frontend.
  build:
    name: Type-check and build
    runs-on: ubuntu-latest
    steps:
      - name: Check out code
        uses: actions/checkout@v7

      - name: Set up Node.js
        uses: actions/setup-node@v7
        with:
          node-version: 24 # node:sqlite (used by the server) needs Node 22.5+
          cache: npm

      - name: Install dependencies
        # npm install (not npm ci): the lockfile is generated on macOS and lacks
        # some Linux-only optional deps, which makes npm ci fail on the runner.
        run: npm install --no-audit --no-fund

      - name: Type-check (app and Cypress tests)
        run: npm run typecheck

      - name: Build (tsc + vite)
        run: npm run build

      - name: Upload build output
        uses: actions/upload-artifact@v7
        with:
          name: dist
          path: dist
          retention-days: 7

  # Job 2: start the app (Vite + Express/SQLite) and run the Cypress tests.
  e2e:
    name: Cypress end-to-end tests
    runs-on: ubuntu-latest
    needs: build # only run if the build passes
    steps:
      - name: Check out code
        uses: actions/checkout@v7

      - name: Set up Node.js
        uses: actions/setup-node@v7
        with:
          node-version: 24
          cache: npm

      - name: Install dependencies
        # npm install (not npm ci): the lockfile is generated on macOS and lacks
        # some Linux-only optional deps, which makes npm ci fail on the runner.
        run: npm install --no-audit --no-fund

      - name: Run Cypress tests
        run: npm run test:e2e

      - name: Upload Cypress screenshots on failure
        if: failure()
        uses: actions/upload-artifact@v7
        with:
          name: cypress-screenshots
          path: cypress/screenshots
          if-no-files-found: ignore
```

How it's organised:

- **Job 1, "Type-check and build".** `npm run typecheck` checks the app (`tsc -b`) *and* the Cypress tests (`cypress/tsconfig.json`). Then `npm run build` makes the production bundle, which is uploaded as an artifact.
- **Job 2, "Cypress end-to-end tests".** `needs: build` means it only starts if job 1 passes. It runs `npm run test:e2e`, exactly what you run locally. If anything fails, the screenshots are uploaded as a downloadable artifact on the run's page.
- `concurrency` cancels an older run when a newer commit arrives on the same branch.
- The workflow uses `npm install` instead of `npm ci` because the lockfile was generated on macOS and lacks some Linux-only optional packages, which makes `npm ci` fail on the runner. With a lockfile generated on Linux you can switch to `npm ci`.

Once it's green, add a status badge to the top of `README.md` (replace `<user>/<repo>` with yours):

```md
[![CI](https://github.com/<user>/<repo>/actions/workflows/ci.yml/badge.svg)](https://github.com/<user>/<repo>/actions/workflows/ci.yml)
```

---

## Exercises

Try each one before looking anything up. They're roughly in order of difficulty.

1. **Confirmation page.** Write `07-confirmation.cy.ts`: `visitWithState('/confirmation', { caseReference: 'NR-ABC12345' })` shows the reference. A second test shows that with no `caseReference`, the app redirects to `/`.
2. **Every duration.** Loop over the four duration labels with `.forEach` and check each one enables Continue (with a description present).
3. **Browser back button.** Use `cy.go('back')` after moving from noise type to noise details. Does the app behave well?
4. **API tests for the rest of the API.** Part 2 built `GET`, `PATCH` and `DELETE` endpoints that this suite doesn't test yet. Write `cy.request` tests with `failOnStatusCode: false` for: `400` on an empty body, `GET` of a report you just created, `PATCH` of one field, `DELETE` followed by a `404` on a second `GET`.
5. **Unhappy path UX.** After Part 1, exercise 1 (an inline error instead of the 404 page), update the failing-server test to match.
6. **Mobile.** Copy the full journey, add `cy.viewport('iphone-x')` and check everything still works.
7. **Reset after submit.** Write a test proving a second report starts with an empty form after one has been submitted.

---

## Quick reference

```ts
// Navigation
cy.visit('/path');                       cy.reload();                cy.go('back');
cy.location('pathname').should('eq', '/x');

// Finding
cy.get('[data-cy="email"]');             cy.contains('button', 'Submit');
cy.contains('label', 'Loud Music').find('input');

// Acting
.click()  .type('text')  .clear()  .check()  .select('Label')

// Asserting (all retry automatically)
.should('be.visible' | 'not.exist' | 'be.disabled' | 'be.enabled' | 'be.checked')
.should('have.text', 'x')  .should('have.value', 'x')  .should('have.length', 4)
.invoke('text').should('match', /regex/)

// Network
cy.intercept('POST', '/api/SubmitCase', { statusCode: 201, body: {...}, delay: 500 }).as('x');
cy.wait('@x').its('request.body').should('deep.equal', {...});
cy.request('POST', '/api/SubmitCase', body).then((res) => expect(res.status).to.eq(201));

// Data
cy.fixture('reporter').then((data) => ...);
```

Further reading: the official [Cypress best practices](https://docs.cypress.io/app/core-concepts/best-practices) page is worth reading once you've done the exercises.

🎉 **That's the whole app:** a React front end, an Express + SQLite back end and an end-to-end test suite running in CI.
