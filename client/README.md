# Hotspots client

The React front end for Hotspots, built with Vite and React Router.

## Run it

Start the API first (see `../server`), then:

```
npm install
npm run dev
```

Vite serves the app at http://localhost:5173 and passes every request under `/api` to the API at http://localhost:3000, so `fetch("/api/spots")` reaches `GET /spots`.

## Scripts

- `npm run dev`: development server with hot reload
- `npm test`: run the tests once (Vitest + React Testing Library)
- `npm run lint`: check the code with oxlint
- `npm run build`: production build into `dist/`
