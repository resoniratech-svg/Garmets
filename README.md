# Garments – Production App

Simple React app (web + mobile) for fabric inward, stock, productions and unit work.

## Run

```bash
npm install
npm run dev
```

Open the URL Vite prints (usually http://localhost:5173). Pick a user on the login screen.
"Reset demo data" on the login screen restores the demo data.

`npm run build` makes a production build in `dist/`.

## Where things are

- `src/data/` – all data: types, demo data, actions (`api.ts`), totals/status helpers (`derived.ts`),
  and the store (`store.tsx`, React Context + localStorage). Replace `api.ts` + `store.tsx` with
  real API calls to add a backend.
- `src/components/` – Button, Card, Input, Select, DataList (cards on phone / table on desktop),
  Modal (bottom sheet on phone), Toast, layout.
- `src/pages/owner/` – Home, Inward, Stock, Productions.
- `src/pages/unit/` – New / Working / Done and the 7-field form (same for all 8 units).
# Garmets
# Garmets
# Garmets
