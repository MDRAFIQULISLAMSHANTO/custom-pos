# Moon Star's Traders POS

Depot and sub-dealer point of sale: Next.js + Supabase.

## Run it

You need **Node 24+** and **Docker Desktop** (or OrbStack) running.

```
npm install
npm run db:start      # first run downloads the Supabase images (a few minutes)
npm run db:reset      # creates the schema and the demo data
npm run db:env        # writes .env.local with the local keys
npm run dev           # http://localhost:3000
```

Logins and a walkthrough of every journey: [TESTING.md](TESTING.md).

## Documents

- [BUILD_PLAN.md](BUILD_PLAN.md): scope, data model, phases, client decisions
- [DESIGN.md](DESIGN.md): the visual design system
- [CLAUDE.md](CLAUDE.md): project rules and all commands
