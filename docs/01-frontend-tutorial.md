# Part 1: Building the Noise Reporter front end

This is the first of three tutorials that rebuild the Noise Reporter from an empty folder:

1. **Front end** (this document): the React pages the customer clicks through
2. [Back end](02-backend-tutorial.md): the Express API that validates and stores each report in SQLite
3. [Cypress tests](03-cypress-tutorial.md): the 25-test end-to-end suite and the CI workflow

By the end of this part you will have a six-step form that remembers the user's answers, validates their details, shows a summary and sends everything to `/api/SubmitCase`. That endpoint doesn't exist until Part 2, so for now submitting will land on the "404 - Page Not Found" page. That's expected.

> **Convention used in all three tutorials:** a heading like 📄 **`src/App.tsx`** followed by a code block means *create this file with exactly this content* (or replace it completely if it already exists). The code blocks are copies of the files in this repository. Short snippets without that heading are for explanation only.

---

## 0. What you're building

The customer moves through six steps. A seventh route, the 404 page, catches unknown URLs and failed submissions.

```
 /            /noise-type       /noise-details     /your-details      /summary         /confirmation
┌─────────┐  ┌─────────────┐  ┌───────────────┐  ┌──────────────┐  ┌─────────────┐  ┌──────────────┐
│ Report  │  │ What kind   │  │ How long? [▼] │  │ First name   │  │ Your answers│  │ Report       │
│ noise   │→ │ of noise?   │→ │ Describe it   │→ │ Last name    │→ │ listed      │→ │ submitted    │
│ [Start] │  │ ( ) Music…  │  │ [           ] │  │ Email        │  │ [Back][Sub.]│  │ NR-1A2B3C4D  │
└─────────┘  └─────────────┘  └───────────────┘  └──────────────┘  └──────┬──────┘  └──────────────┘
                                                                          │ POST /api/SubmitCase
                                                                          ▼
                                                                 Express + SQLite (Part 2)
```

| Route | Page | Rule |
|---|---|---|
| `/` | Start | Intro text and a **Start** button. Starting clears any earlier answers |
| `/noise-type` | Noise type | Four radio buttons. **Continue** is disabled until one is chosen. **Back** goes to `/` |
| `/noise-details` | Noise details | "How long" dropdown and a description. **Continue** needs both, and a description of only spaces doesn't count |
| `/your-details` | Your details | First name, last name and email. **Continue** is disabled until all three have something in them, then Zod validates them |
| `/summary` | Summary | Lists every answer. **Submit** sends the report to the API |
| `/confirmation` | Confirmation | Shows the case reference the API returned |
| `*` | Not found | "404 - Page Not Found" with a button back to the start |

Pages after the first guard themselves: opening `/noise-details`, `/your-details` or `/summary` without the earlier answers redirects you to `/`.

**The tools and why each one is here**

| Tool | Job in this app |
|---|---|
| **Vite** | Dev server and build tool. Starts instantly and reloads on save |
| **React 18 + TypeScript** | The UI, with types that catch mistakes before the browser does |
| **React Router** | Gives every page its own URL |
| **Zustand** | A small global store, so answers from page 2 are still available on page 5 |
| **Zustand `persist`** | Saves the store to `localStorage`, so a page refresh doesn't wipe the form |
| **Zod** | Describes what valid data looks like and produces the error messages. The same schemas are reused by the API in Part 2 |
| **TanStack Query** | Runs the submit request and tracks its loading state |
| **Tailwind CSS 4** | Styling with utility classes, so no separate CSS files are needed |

---

## 1. Prerequisites

- **Node.js 22.13 or newer** (`node --version`). The front end only needs Node 20.19+, but the API in Part 2 uses Node's built-in `node:sqlite`, which needs 22.13+. The CI workflow in Part 3 uses Node 24.
- A code editor. VS Code with the Tailwind CSS IntelliSense extension works well.
- Basic React knowledge: components, props, `useState`.

---

## 2. Create the project

Make an empty folder and add the project files.

```bash
mkdir noise-reporter
cd noise-reporter
```

📄 **`package.json`**

```json
{
  "name": "mini-noise-reporter",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "dev": "concurrently \"vite\" \"tsx watch server/index.ts\"",
    "dev:client": "vite",
    "dev:server": "tsx watch server/index.ts",
    "build": "tsc -b && vite build",
    "typecheck": "tsc -b && tsc -p cypress/tsconfig.json",
    "preview": "vite preview",
    "dev:e2e": "concurrently \"vite --port 5173 --strictPort\" \"REPORTS_DB_PATH=server/reports.e2e.db tsx server/index.ts\"",
    "cy:open": "cypress open",
    "cy:run": "cypress run",
    "test:e2e": "start-server-and-test dev:e2e \"http://localhost:5173|http://localhost:3001/api/health\" cy:run"
  },
  "dependencies": {
    "@tanstack/react-query": "^5.51.0",
    "express": "^5.2.1",
    "react": "^18.3.1",
    "react-dom": "^18.3.1",
    "react-router-dom": "^7.18.4",
    "zod": "^4.6.7",
    "zustand": "^4.5.4"
  },
  "devDependencies": {
    "@tailwindcss/postcss": "^4.3.3",
    "@types/express": "^5.0.6",
    "@types/react": "^18.3.3",
    "@types/react-dom": "^18.3.0",
    "@vitejs/plugin-react": "^6.1.1",
    "autoprefixer": "^10.4.19",
    "concurrently": "^10.0.5",
    "cypress": "^16.3.0",
    "postcss": "^8.4.38",
    "start-server-and-test": "^3.0.13",
    "tailwindcss": "^4.3.3",
    "tsx": "^4.23.15",
    "typescript": "^5.5.3",
    "vite": "^8.3.2"
  }
}
```

This is the **finished** `package.json`. It already lists the libraries and scripts that Parts 2 and 3 need, so every version in this series matches exactly. You don't need to understand all of it yet. Here is what the pieces are for:

| Group | Packages | Used in |
|---|---|---|
| App | `react`, `react-dom`, `react-router-dom`, `zustand`, `@tanstack/react-query`, `zod` | Part 1 |
| Styling | `tailwindcss`, `@tailwindcss/postcss`, `postcss`, `autoprefixer` | Part 1 |
| Build | `vite`, `@vitejs/plugin-react`, `typescript` | Part 1 |
| API | `express`, `@types/express`, `tsx`, `concurrently` | Part 2 |
| Tests | `cypress`, `start-server-and-test` | Part 3 |

The scripts you'll use in this part:

| Script | What it does |
|---|---|
| `npm run dev:client` | Starts Vite on http://localhost:5173 |
| `npm run build` | Type-checks the app with `tsc -b`, then bundles it with Vite |
| `npm run typecheck` | `npm run build`'s type-check, plus the Cypress tests' own type-check (Part 3) |

Install everything:

```bash
npm install
```

> The first install also downloads the Cypress binary (about 500 MB), so it can take a few minutes.

Now the TypeScript settings and git ignore rules.

📄 **`tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2020",
    "useDefineForClassFields": true,
    "lib": ["ES2020", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "skipLibCheck": true,

    "moduleResolution": "bundler",
    "allowImportingTsExtensions": true,
    "resolveJsonModule": true,
    "isolatedModules": true,
    "noEmit": true,
    "jsx": "react-jsx",

    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "noFallthroughCasesInSwitch": true
  },
  "include": ["src"]
}
```

`"strict": true` turns on TypeScript's full set of checks. `"include": ["src"]` means this config only covers the front end. The server and the tests get their own handling in Parts 2 and 3. `noUnusedLocals` and `noUnusedParameters` make unused variables a compile error, which is how mistakes like a forgotten prop get caught.

📄 **`.gitignore`**

```
node_modules
dist
.DS_Store
*.log
.claude
server/*.db
# Cypress
cypress/videos
cypress/screenshots
server/reports.e2e.db*
*.tsbuildinfo
```

The last four lines are for Part 3 (Cypress output and the test database). `server/*.db` stops real report data being committed.

Give the browser tab a title and a place for React to mount:

📄 **`index.html`**

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Mini Noise Reporter</title>
  </head>
  <body>
    <!-- React mounts the entire app onto this div. See src/main.tsx. -->
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

Finally, a first version of the Vite config:

📄 **`vite.config.ts`** (first version, replaced in Part 2)

```ts
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
})
```

---

## 3. Set up Tailwind CSS

Tailwind scans your files for class names like `text-lg` and generates only the CSS you use. This project uses Tailwind 4 through PostCSS, plus a small legacy config file that says where to look for class names.

📄 **`postcss.config.js`**

```js
export default {
  plugins: {
    '@tailwindcss/postcss': {},
  },
};
```

Vite finds this file automatically and runs Tailwind on your CSS.

📄 **`tailwind.config.js`**

```js
/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {},
  },
  plugins: [],
};
```

`content` tells Tailwind where to look for class names. If a class isn't styled, check that its file matches these patterns.

📄 **`src/index.css`**

```css
@import "tailwindcss";
@config "../tailwind.config.js";
```

The first line loads Tailwind. The second tells Tailwind 4 to also read `tailwind.config.js`.

---

## 4. A shared Button component

Every page has at least one button, and they all look the same: blue for the main action and grey for "Back". Build it once.

📄 **`src/components/Button.tsx`**

```tsx
import type { ButtonHTMLAttributes, ReactNode } from "react";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary';
  children: ReactNode;
};

export function Button({ variant = 'primary', className = '', disabled, children, ...rest }: ButtonProps) {
  const base =
    'px-4 py-2 rounded font-medium transition disabled:opacity-50 disabled:cursor-not-allowed';

  const styles =
    variant === 'primary'
      ? 'bg-blue-600 text-white hover:bg-blue-700'
      : 'bg-gray-200 text-gray-800 hover:bg-gray-300';

  return (
    <button className={`${base} ${styles} ${className}`} disabled={disabled} {...rest}>
      {children}
    </button>
  );
}
```

How it works:

- `ButtonHTMLAttributes<HTMLButtonElement>` means the component accepts every prop a normal `<button>` accepts (`onClick`, `type`, `disabled`…), plus our own `variant`.
- `...rest` collects the props we didn't name and passes them on to the real `<button>`.
- The `disabled:` prefix is a Tailwind *variant*: `disabled:opacity-50` only applies while the button is disabled.

> ⚠️ **A real bug from the original build:** `disabled` is pulled out of the props by name, so it is **not** in `...rest`. The first version forgot `disabled={disabled}` on the `<button>`, so every Continue and Submit button in the app could always be clicked. The Cypress tests in Part 3 catch it. Whenever you destructure a prop by name, make sure you use it. The full write-up is in [Bugs found by the tests](bugs-found.md).

---

## 5. The store: one place for every answer

Each page collects part of the report, but only the last page sends it. The answers need to live somewhere every page can reach. That's what a global store is for.

📄 **`src/store/useNoiseStore.ts`**

```ts
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type NoiseType = "music" | "construction" | "shouting" | "other" | "";

export type YourDetails = {
  firstName: string;
  lastName: string;
  email: string;
};

const emptyDetails: YourDetails = {
  firstName: "",
  lastName: "",
  email: "",
};

export type NoiseStore = {
  noiseType: NoiseType;
  howLong: string;
  description: string;
  yourDetails: YourDetails;
  caseReference: string;

  setNoiseType: (noiseType: NoiseType) => void;
  setHowLong: (howLong: string) => void;
  setDescription: (description: string) => void;
  setYourDetails: (yourDetails: YourDetails) => void;
  setCaseReference: (caseReference: string) => void;
  reset: () => void;
};

export const useNoiseStore = create<NoiseStore>()(
  persist(
    (set) => ({
      noiseType: '',
      howLong: '',
      description: '',
      yourDetails: emptyDetails,
      caseReference: '',

      setNoiseType: (noiseType) => set({ noiseType }),
      setHowLong: (howLong) => set({ howLong }),
      setDescription: (description) => set({ description }),
      setYourDetails: (yourDetails) => set({ yourDetails }),
      setCaseReference: (caseReference) => set({ caseReference }),
      reset: () =>
        set({
          noiseType: '',
          howLong: '',
          description: '',
          yourDetails: emptyDetails,
          caseReference: '',
        }),
    }),
    { name: 'mini-noise-reporter-storage' },
  ),
);
```

Key ideas:

- **State and actions sit together.** `noiseType` is the value and `setNoiseType` changes it. `set({ noiseType })` merges that one field into the store and leaves the rest alone.
- **Components pick only what they need:** `useNoiseStore((state) => state.noiseType)`. The component re-renders only when *that* value changes.
- **`persist` saves the store to `localStorage`** under the key `mini-noise-reporter-storage`. Refresh the page halfway through the form and the answers are still there. Part 3 relies on this key to put the app into a known state before each test.
- `NoiseType` is a *union type*: TypeScript won't let you store `"musc"` by mistake. `""` means "nothing chosen yet".
- `reset()` empties everything. It is called when a new report starts and after a successful submission.

---

## 6. Validation rules with Zod

The Your details page and, later, the API both need to agree on what a valid report is. Define the rules once in `src/schemas/`:

📄 **`src/schemas/yourDetails.ts`**

```ts
import { z } from 'zod';

export type FieldErrors = Partial<Record<'firstName' | 'lastName' | 'email', string>>;

export const yourDetailsSchema = z.object({
  firstName : z.string().trim().min(1, 'First Name Is Required').max(10, 'First Name Cannot Be Greater Than 10 Characters'),
  lastName: z.string().trim().min(1, 'Last name is required').max(10, "Last Name cannot be greater than 10 characters"),
  email: z.string().trim().email('Enter A Valid Email Address')
});

export const reportSchema = yourDetailsSchema.extend({
  noiseType: z.enum(['music', 'construction', 'shouting', 'other'], { message: 'Select a valid noise type' }),
  howLong: z.enum(['under-hour', 'hours', 'days', 'weeks'], { message: 'Select how long the noise has lasted' }),
  description: z.string().trim().min(1, 'Description is required'),
});

export const updateReportSchema = reportSchema
.partial()
.strict()
.refine((data) => Object.keys(data).length > 0, {
  message: "Provide at least One Field To Update"
})

export type Report = z.infer<typeof reportSchema> & {
    caseReference: string,
    submittedAt: string
}

export type ReportUpdate = z.infer<typeof updateReportSchema>;
```

- A schema describes valid data. `yourDetailsSchema.parse(data)` returns the cleaned data or throws a `ZodError` whose `issues` list every problem with its field (`path`) and `message`. The strings passed to `min(1, ...)` and `email(...)` are the messages the user sees.
- `.trim()` removes surrounding spaces *before* the length check, so `"   "` counts as empty.
- `reportSchema` extends the details with the three answers from earlier pages. `z.enum([...])` only accepts the listed values.
- `updateReportSchema` (used by the API's `PATCH` route in Part 2) makes every field optional, rejects unknown fields (`.strict()`) and requires at least one field.
- `Report` and `ReportUpdate` are TypeScript types *derived from* the schemas, so the types and the rules can't drift apart.
- This file lives in `src/` but is also imported by `server/index.ts`. One set of rules for both sides.

---

## 7. Layout, routing and providers

📄 **`src/components/Layout.tsx`**

```tsx
import { ReactNode, useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";

type LayoutProps = {
  children: ReactNode
};

const stepOrder = [
  { path: '/', label: 'Start' },
  { path: '/noise-type', label: 'Noise Type' },
  { path: '/noise-details', label: 'Noise Details' },
  { path: '/your-details', label: 'Your Details' },
  { path: '/summary', label: 'Summary'},
  { path: '/confirmation', label: 'Confirmation' },
];

export function Layout({children} : LayoutProps) {

  const { pathname } = useLocation();
  const stepIndex = stepOrder.findIndex((s) => s.path === pathname);
  const currentStep = stepIndex === -1 ? null : stepOrder[stepIndex];

  const contentRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    contentRef.current?.focus();
  }, [pathname]);

  return (
      <div className="min-h-screen bg-gray-50">
        <header className="bg-white border-b border-gray-200 px-6 py-4">
          <h1 className="text-xl font-semibold text-gray-900">Mini Noise Reporter</h1>
        </header>

        <main className="max-w-2xl mx-auto p-6">
          {currentStep ? <p className="text-sm text-gray-500 mb-4" aria-live="polite">
            Step {stepIndex + 1} of {stepOrder.length} -
            <span className="font-medium text-gray-700"> {currentStep.label}</span>
          </p> : null}

          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6" ref={contentRef} tabIndex={-1}>
            {children}
          </div>
        </main>
      </div>
  )
}
```

Every page is rendered inside this component. It provides the page header, a "Step 2 of 6" indicator (hidden on unknown URLs) and a white card for the content. Each time the route changes, `contentRef.current?.focus()` moves keyboard focus to the card, so screen-reader and keyboard users start at the top of the new page. `aria-live="polite"` makes the step indicator announce changes.

📄 **`src/App.tsx`**

```tsx
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { Start } from './pages/Start';
import { NoiseType } from './pages/NoiseType';
import { NoiseDetails } from './pages/NoiseDetails';
import { YourDetails } from './pages/YourDetails';
import { Confirmation } from './pages/Confirmation';
import { NotFound } from './pages/NotFound';
import { Layout } from './components/Layout';
import { Summary } from './pages/Summary';


export default function App() {
  return (
    <BrowserRouter>
        <Layout>
          <Routes>
            <Route path="/" element={<Start></Start>} />
            <Route path="/noise-type" element={<NoiseType></NoiseType>} />
            <Route path="/noise-details" element={<NoiseDetails></NoiseDetails>} />
            <Route path="/your-details" element={<YourDetails></YourDetails>} />
            <Route path="/summary" element={<Summary></Summary>}></Route>
            <Route path="/confirmation" element={<Confirmation></Confirmation>} />
            <Route path="*" element={<NotFound></NotFound>} />
        </Routes>
        </Layout>
    </BrowserRouter>
  );
}
```

- `BrowserRouter` keeps the URL in the address bar in sync with the page shown.
- Each `Route` maps a path to a page component. `path="*"` matches anything not listed, so it must be last.

📄 **`src/main.tsx`**

```tsx
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import App from './App';
import './index.css';

const queryClient = new QueryClient();

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App></App>
    </QueryClientProvider>
  </StrictMode>,
);
```

`QueryClientProvider` makes TanStack Query available to every component. We use it on the Summary page to send the report.

The app won't compile until the pages exist, so create them next.

---

## 8. Page 1: Start

📄 **`src/pages/Start.tsx`**

```tsx
import { useNavigate } from 'react-router-dom';
import { Button } from '../components/Button';
import { useNoiseStore } from '../store/useNoiseStore';

export function Start() {
    const navigate = useNavigate();
    const reset = useNoiseStore((state) => state.reset);

    const handleStart = () => {
      reset();
      navigate('/noise-type');
    }

    return (
      <div>
          <h2 className="text-lg font-semibold mb-4">Report noise in your area</h2>
          <p className="text-gray-700 mb-6">
            This short form helps us log a noise complaint. It takes about two minutes.
          </p>
          <Button onClick={handleStart}>Start</Button>
      </div>
    )
}
```

`useNavigate()` returns a function that changes the route in code. Use it when navigation happens as a result of an action (a click) rather than a plain link. Starting calls `reset()` first, so an abandoned earlier report never leaks into a new one.

---

## 9. Page 2: Noise type

📄 **`src/pages/NoiseType.tsx`**

```tsx
import { useNavigate } from 'react-router-dom';
import { Button } from '../components/Button';
import { useNoiseStore, NoiseType as NoiseTypeValue } from '../store/useNoiseStore';

export const OPTIONS : {value: NoiseTypeValue, label: string}[] = [
  {value: 'music', label: 'Loud Music'},
  {value: 'construction', label: 'Construction'},
  {value: 'shouting', label: 'Shouting / arguing'},
  {value: 'other', label: 'Something else'}
]

export function NoiseType() {
    const navigate = useNavigate();
    const noiseType = useNoiseStore((state) => state.noiseType);
    const setNoiseType = useNoiseStore((state) => state.setNoiseType);

    const canContinue = noiseType !== "";

    return (
      <div>
        <fieldset className="space-y-2 mb-6">
            <legend className="text-lg font-semibold mb-4">What kind of noise is it?</legend>
            {OPTIONS.map((option) => (
              <label key={option.value} className="flex items-center gap-3 p-3 border border-gray-200 rounded cursor-pointer hover:bg-gray-50">
                <input type="radio" name="noiseTypeOption" value={option.value} onChange={(event) => setNoiseType(event.target.value as NoiseTypeValue)} checked={noiseType===option.value}></input>
                <span>{option.label}</span>
              </label>
            ))}
        </fieldset>
        
        <div className="flex justify-between">
            <Button variant="secondary" onClick={() => navigate("/")}>Back</Button>
            <Button variant="primary" onClick={() => navigate("/noise-details")} disabled={!canContinue}>Continue</Button>
        </div>
      </div>
    )
}
```

Things to notice:

- **Controlled inputs.** Each radio's `checked` comes from the store and `onChange` writes back to it. The store is the single source of truth, so the choice survives Back/Continue and page reloads.
- **Radios share a `name`.** That's what makes the browser allow only one to be selected.
- **Derived state.** `canContinue` is calculated on every render, not stored. Never store a value you can calculate.
- Wrapping each input in its `<label>` makes the whole row clickable. A `<fieldset>` with a `<legend>` groups the radios for assistive technology.
- `OPTIONS` is exported because the Summary page reuses it to turn the stored code (`music`) back into a label (`Loud Music`).

> 🐛 **Another bug from the original build:** Back first navigated to `"/noise-type"`, the page you're already on, so clicking it did nothing. Check each Back button goes to the *previous* page. See [Bugs found by the tests](bugs-found.md).

---

## 10. Page 3: Noise details

📄 **`src/pages/NoiseDetails.tsx`**

```tsx
import { ChangeEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Button } from '../components/Button';
import { useNoiseStore } from '../store/useNoiseStore';

export const DURATIONS = [
    {value: 'under-hour', label: 'Less than an hour'},
    {value: 'hours', label: 'A few hours'},
    {value: 'days', label: 'Several days'},
    {value: 'weeks', label: 'Weeks or longer'}
]

export function NoiseDetails() {
    const navigate = useNavigate();
    const howLong = useNoiseStore((state) => state.howLong);
    const description = useNoiseStore((state) => state. description);
    const setHowLong = useNoiseStore((state) => state.setHowLong);
    const setDescription = useNoiseStore((state) => state.setDescription);
    const noiseType = useNoiseStore((state) => state.noiseType);

    if (!noiseType) return <Navigate to="/" replace />;

    const canContinue = howLong !== '' && description.trim().length > 0;

    const onHowLongChange = (e: ChangeEvent<HTMLSelectElement>) => {
      setHowLong(e.target.value);
    }

    const onDescriptionChange = (e: ChangeEvent<HTMLTextAreaElement>) => {
      setDescription(e.target.value);
    }

    return (
        <div>
            <h2 className="text-lg font-semibold mb-4">Tell us more about it</h2>

            <label className="block mb-4">
              <span className="block text-sm font-medium mb-1">How Long Has It Been Happening?</span>
              <select id="durationdropdown" className="w-full border border-gray-300 rounded p-2" onChange={onHowLongChange} value={howLong} data-cy="how-long">
                <option value="">Choose An Option</option>
                {DURATIONS.map((duration) => (
                  <option key={duration.value} value={duration.value}>
                    {duration.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block mb-6">                                                                     
              <span className="block text-sm font-medium mb-1">
                <textarea id="description" className="w-full border border-gray-300 rounded p-2 h-32" value={description} onChange={onDescriptionChange} placeholder="E.g. bass music from a flat above, every night after 11pm" data-cy="description">
                </textarea>
              </span>
            </label>

            <div className="flex justify-between">
              <Button variant="secondary" onClick={() => navigate('/noise-type')}>Back</Button>
              <Button variant="primary" onClick={() => navigate('/your-details')} disabled={!canContinue}>Continue</Button>
            </div>
        </div>
    )

}
```

Things to notice:

- The first `<option value="">` is a placeholder. Because its value is `""`, "nothing chosen" and "placeholder shown" are the same state.
- The dropdown shows a friendly label but stores a short code (`'under-hour'`). Store codes, not display text, so you can reword a label without breaking the data.
- `description.trim()` stops someone continuing with a description of only spaces.
- `if (!noiseType) return <Navigate to="/" replace />` is the route guard: without an earlier answer, the page redirects to the start.
- **`data-cy` attributes** have no effect on how the page looks or works. They give the Cypress tests in Part 3 a stable way to find these fields. We add them to every input as we build it, so we don't have to come back later.

---

## 11. Page 4: Your details

This page is built from a reusable input and the page itself. The validation rules came from section 6.

### 11a. A reusable labelled input

The page has three inputs with the same layout: label, input and optional error. Build that once.

📄 **`src/components/YourDetailsInputField.tsx`**

```tsx
import { useId, type ReactNode } from "react";
import type { YourDetails } from "../store/useNoiseStore";

type YourDetailsFieldProps = {
  field: keyof YourDetails;
  type?: string;
  value: string;
  error?: string;
  onChange: (field: keyof YourDetails, value: string) => void;
  children: ReactNode;
};

export function YourDetailsInputField({ field, type = "text", value, error, onChange, children }: YourDetailsFieldProps) {

  const errorId = useId();

  return (
    <label className="block mb-4">
      <span className="block text-sm font-medium mb-1">{children}</span>
      <input
        data-cy={field}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        type={type}
        className={`w-full border rounded p-2 ${error ? 'border-red-500' : 'border-gray-300'}`}
        value={value}
        onChange={(event) => onChange(field, event.target.value)}>
    </input>
      {error && <p id={errorId} role="alert" data-cy={`${field}-error`} className="text-sm text-red-600 mt-1">{error}</p>}
    </label>
  );
}
```

- `keyof YourDetails` means `field` can only be `"firstName" | "lastName" | "email"`. A typo becomes a compile error.
- The field name also produces the test IDs: `data-cy="email"` for the input and `data-cy="email-error"` for its message.
- Accessibility: `aria-invalid` marks the field as wrong, `aria-describedby` links it to its error text, and `role="alert"` makes screen readers announce the error when it appears. `useId()` generates a unique id for that link.
- The border turns red when there's an error.

### 11b. The page

📄 **`src/pages/YourDetails.tsx`**

```tsx
import { Button } from '../components/Button';
import { Navigate, useNavigate } from "react-router-dom";
import { useNoiseStore } from "../store/useNoiseStore";
import { useState } from "react";
import { yourDetailsSchema } from "../schemas/yourDetails";
import { ZodError } from "zod";
import { type YourDetails } from "../store/useNoiseStore";
import { YourDetailsInputField } from '../components/YourDetailsInputField';
import { FieldErrors } from "../schemas/yourDetails"

export function YourDetails() {

  let [errors, setErrors] = useState<FieldErrors>({});
  let navigate = useNavigate();
  
  let yourDetails = useNoiseStore((state) => state.yourDetails);
  let setYourDetails = useNoiseStore((state) => state.setYourDetails);
  let [localDetails, setLocalDetails] = useState({
    firstName: yourDetails.firstName,
    lastName: yourDetails.lastName,
    email: yourDetails.email,
  });

  let {howLong, description, noiseType} = useNoiseStore.getState();

  if(!howLong || !description || !noiseType) {
    return <Navigate to="/" replace></Navigate>
  }

  const canContinue = localDetails.firstName !== "" && localDetails.lastName !== "" && localDetails.email !== "";

  function handleSubmissionToSummaryPage() {
      try{
        const parsed =  yourDetailsSchema.parse(localDetails);
        setYourDetails(parsed);
        navigate('/summary')
      }
      catch (error) {
        if(error instanceof ZodError) {
          let fieldErrors : FieldErrors = {}
          for (let issue of error.issues) {
            let field = issue.path[0] as keyof FieldErrors;
            if(!fieldErrors[field]) {
            fieldErrors[field] = issue.message
            }
          }
          setErrors(fieldErrors)
        }
      }
  }

  function handleDetailsChange(field: keyof typeof localDetails, value: string) {
    setLocalDetails({...localDetails, [field] : value})
    setErrors({...errors, [field] : undefined});
  }

  return (

    <div>
        <h2 className="text-lg font-semibold mb-4">Your Details</h2>
        <p className="text-sm text-gray-600 mb-4">We need these so we can contact you about the case.</p>

        <YourDetailsInputField field="firstName" value={localDetails.firstName} error={errors.firstName} onChange={handleDetailsChange}>First Name</YourDetailsInputField>
        <YourDetailsInputField field="lastName" value={localDetails.lastName} error={errors.lastName} onChange={handleDetailsChange}>Last Name</YourDetailsInputField>
        <YourDetailsInputField field="email" value={localDetails.email} error={errors.email} onChange={handleDetailsChange}>Email</YourDetailsInputField>

        <div className="flex justify-between">
          <Button variant="secondary" onClick={() => navigate('/noise-details')}>Back</Button>
          <Button variant="primary" onClick={handleSubmissionToSummaryPage} disabled={!canContinue}>Continue</Button>
        </div>
    </div>
    
  )

}
```

Walk through what happens when the user clicks **Continue**:

1. **Guard.** If any earlier answer is missing, the page redirects to `/`.
2. **Enable.** `canContinue` is true only when all three fields are non-empty. Spaces count as non-empty here, which is why the next step still validates.
3. **Validate.** `yourDetailsSchema.parse` checks the values. If they're valid, they are saved to the store and the app moves to `/summary`. If not, Zod throws a `ZodError`, and the `catch` builds a `{ field: message }` object from `error.issues`. Only the *first* message per field is kept.
4. **Typing clears errors.** `handleDetailsChange` removes a field's error as soon as that field is edited. The user gets feedback on *Continue*, not on every keystroke.

Two smaller details:

- **Why local state for the form but the store for the result?** The text being typed only matters on this page, so it lives in `useState` (`localDetails`). Only validated details go into the store. Keep state as local as it can be.
- **`setYourDetails(parsed)`** stores the *trimmed* values that came back from Zod, not the raw input.

---

## 12. Page 5: Summary, and sending the report

The Summary page needs a way to send the report. TanStack Query's `useMutation` wraps the request and tracks its state.

📄 **`src/hooks/useSubmitReport.ts`**

```ts
import { useNavigate } from "react-router-dom";
import { useNoiseStore, YourDetails } from "../store/useNoiseStore";
import { useMutation } from "@tanstack/react-query";

type ReportResponse = { caseReference : string }

async function submitReport(yourDetails : YourDetails) : Promise<ReportResponse> {

  const { noiseType, description, howLong } = useNoiseStore.getState();

  const res = await fetch('/api/SubmitCase', {
        method: 'POST',
        headers: { 'Content-Type' : 'application/json'},
        body: JSON.stringify({ noiseType, howLong, description, ...yourDetails})
    });
    if (!res.ok) throw new Error(`Server error: ${res.status}`);
    return res.json();
}


export function useSubmitReport() {
    let navigate = useNavigate();
    let reset = useNoiseStore((state) => state.reset);
    let setcaseReference = useNoiseStore((state) => state.setCaseReference);

    return useMutation({
        mutationFn: submitReport,
        onSuccess: (response) => {
          reset();
          setcaseReference(response.caseReference);
          navigate('/confirmation');
        },
        onError: (error) => {
          console.error('Submit failed:', error);
          navigate('/*')
        }
    })
}
```

- `submitReport` reads the earlier answers from the store (`useNoiseStore.getState()`), adds the validated details, and POSTs everything as one JSON object.
- `fetch` only rejects on network errors, not on HTTP 500. That's why it checks `res.ok` and throws.
- **Success:** the store is reset, the case reference from the API is saved, and the app moves to `/confirmation`.
- **Failure:** the error is logged and the app navigates to `/*`, which renders the 404 page. That is the app's current behaviour. It works as a catch-all but isn't friendly: see exercise 1.

📄 **`src/pages/Summary.tsx`**

```tsx
import { Navigate, useNavigate } from "react-router-dom";
import { useNoiseStore } from "../store/useNoiseStore";
import { Button } from "../components/Button";
import { useSubmitReport } from "../hooks/useSubmitReport";
import { OPTIONS } from './NoiseType'
import { DURATIONS } from "./NoiseDetails";

export function Summary() {
    
    let navigate = useNavigate();
    let { howLong, description, noiseType, yourDetails, caseReference } = useNoiseStore.getState();

    let result =  useSubmitReport();
    let submit = result.mutate;
    let isPending = result.isPending;
        
    if(!howLong || !description || !noiseType || !yourDetails.firstName || !yourDetails.lastName || !yourDetails.email || caseReference) {
        return <Navigate to="/" replace></Navigate>
    }

    function handleDetailsSubmission() {
        submit({
            ...yourDetails
        })
    }
         
    return (
        <div>
            <h2 className="text-lg font-semibold mb-4">Summary</h2>
            <p className="text-sm text-gray-600 mb-4">Please Confirm That These Details Are Correct</p>

            <div>
                <label className="flex justify-between">
                    <span>First Name</span>
                    {yourDetails.firstName}
                </label>
                <label className="flex justify-between">
                    <span>Last Name</span>
                    {yourDetails.lastName}
                </label>
                <label className="flex justify-between">
                    <span>Email</span>
                    {yourDetails.email}
                </label>
                {OPTIONS.map((option) => (
                    option.value === noiseType && 
                        <label key={option.value} className="flex justify-between">
                            <span>Noise Type</span>
                            {option.label}
                        </label>
                 ))}
                {DURATIONS.map((duration) => (
                    duration.value === howLong && 
                        <label key={duration.value} className="flex justify-between">
                            <span>Duration</span>
                            {duration.label}
                        </label>
                ))}
                <label className="flex justify-between">
                    <span>Description</span>
                    {description}
                </label>
            </div>

            <div className="flex justify-between">
                <Button variant="secondary" onClick={() => navigate('/your-details')}>Back</Button>
                <Button variant="primary" onClick={handleDetailsSubmission} disabled={isPending}>{isPending ? 'Submitting...' : 'Submit'}</Button>
            </div>
        </div>
    )
}
```

- The summary maps the stored *codes* back to friendly labels using `OPTIONS` and `DURATIONS`.
- `isPending` is `true` while the request is in flight, so the button reads **Submitting...** and is disabled. That stops double submissions.
- The guard also redirects when a `caseReference` already exists, so a finished report can't be submitted twice by pressing Back.

---

## 13. Page 6: Confirmation, and the 404 page

📄 **`src/pages/Confirmation.tsx`**

```tsx
import { Navigate, useNavigate } from "react-router-dom";
import { useNoiseStore } from "../store/useNoiseStore";
import { Button } from "../components/Button";

export function Confirmation() {
    let navigate = useNavigate();
    let reset = useNoiseStore((state) => state.reset);
    let caseReference = useNoiseStore((state) => state.caseReference);
        
    if(!caseReference) {
      return <Navigate to="/" replace></Navigate>
    }

    function startNew() {
      reset();
      navigate("/")
    }

    return (
      <div>
          <h2 className="text-lg font-semibold mb-2">Report submitted</h2>
          <p className="text-gray-700 mb-4">Thanks — we've logged your complaint.</p>
          {
            caseReference ? <p className="bg-gray-100 border border-gray-200 rounded p-3 mb-6">Your Case Reference is {' '} <span data-cy="case-reference" className="font-mono font-semibold">{caseReference}</span></p> : ''
          }
          <Button variant="primary" onClick={startNew}>Start A New Report</Button>
      </div>
    )
}
```

If someone opens `/confirmation` directly, there is no case reference and the page redirects to `/`. `data-cy="case-reference"` gives the Cypress tests a stable way to read the reference. **Start A New Report** resets the store and returns to the start.

📄 **`src/pages/NotFound.tsx`**

```tsx
import { useNavigate } from "react-router-dom";
import { Button } from "../components/Button";

export function NotFound() {
 
   let navigate = useNavigate()

   function goBackHome() {
     navigate('/')
   }
 
    return (
    <div className="flex flex-col items-center justify-center h-screen">
      <h1 className="text-4xl font-bold mb-4">404 - Page Not Found</h1>
      <p className="text-lg mb-8">The page you are looking for does not exist.</p>
      <Button variant="primary" onClick={goBackHome}>
        Go Back Home
      </Button>
    </div>
  );
  
}
```

---

## 14. Try it out

Start the front end:

```bash
npm run dev:client
```

Open http://localhost:5173 and check each rule:

- [ ] **Start** goes to the noise type page and the header says "Step 2 of 6"
- [ ] **Continue** is greyed out until you pick a noise type
- [ ] Picking a noise type then pressing **F5** keeps your choice
- [ ] On the details page, **Continue** stays disabled with only a duration, or with a description of only spaces
- [ ] Every **Back** button goes to the previous page with your answers still filled in
- [ ] On the Your details page, type spaces into all three fields and press **Continue** to see three red messages
- [ ] Typing in a field clears *only* that field's message
- [ ] `not-an-email` in the email field shows "Enter A Valid Email Address"
- [ ] With valid details, **Continue** shows the summary. **Submit** lands on the 404 page, because the back end doesn't exist yet. It's added in Part 2
- [ ] Opening http://localhost:5173/summary in a fresh browser tab redirects to the start

**Look inside the store.** Open DevTools → **Application** → **Local Storage** → `http://localhost:5173` → `mini-noise-reporter-storage`. You'll see JSON like:

```json
{"state":{"noiseType":"music","howLong":"days","description":"Drilling","yourDetails":{"firstName":"","lastName":"","email":""},"caseReference":""},"version":0}
```

Delete that key and refresh to start over. You'll use this same shape in Part 3 to skip straight to a page in a test.

**Look at the request.** Open DevTools → **Network**, submit the report and click the `SubmitCase` request. The **Payload** tab shows all six fields combined into one object. That's the *contract* the back end in Part 2 has to accept.

---

## 15. Type-check and build

```bash
npm run build       # type-checks with tsc, then bundles to dist/
```

It should finish without errors. If `build` reports a type error, read the file and line number it gives. TypeScript is usually right.

---

## Common mistakes

| Symptom | Likely cause |
|---|---|
| No styles at all | `src/index.css` isn't imported in `main.tsx`, or `postcss.config.js` is missing |
| Some classes don't style | The file isn't matched by `content` in `tailwind.config.js` |
| Continue/Submit always clickable | `disabled` isn't passed through to `<button>` (see section 4) |
| Answers vanish on refresh | `persist(...)` missing from the store, or the storage key changed |
| `useNavigate() may be used only in the context of a <Router>` | A page is rendered outside `<BrowserRouter>` |
| `No QueryClient set` | `QueryClientProvider` missing from `main.tsx` |
| Every page redirects to `/` | The guard found an empty store. Go through the form from **Start**, or seed the store as in Part 3 |

---

## Exercises

1. **A friendlier failure.** A failed submit sends the user to the 404 page. Show an error message on the Summary page instead, and keep their answers so they can try again. (Then update the failing-server test in Part 3.)
2. **Trim before the length check, everywhere.** The details schema trims. Does the noise description (`reportSchema`) get trimmed before it is sent? Check the request payload in DevTools.
3. **Accessible error summary.** When validation fails on Your details, move focus to the first invalid field.
4. **Disable Continue until the email looks valid.** Compare that with showing the error after Continue is pressed. Which is the better experience, and why?
5. **Print-friendly confirmation.** Add a "Print this page" button to the confirmation page.

➡️ **Next:** [Part 2: Building the back end](02-backend-tutorial.md)
