# Atelier Couture

Application mobile-first de gestion d'un atelier de couture : clients, mensurations historiques, commandes, avancement, reçus, portfolio et équipe.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 5000)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env: `DATABASE_URL` — Postgres connection string

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- `artifacts/atelier-couture` — application React + Vite, routes et interface mobile-first
- `artifacts/api-server/src/routes/atelier.ts` — routes métier clients, mensurations, commandes, dashboard, portfolio et équipe
- `lib/api-spec/openapi.yaml` — contrat API source de vérité
- `lib/db/src/schema/index.ts` — tables PostgreSQL/Drizzle

## Architecture decisions

- Les dates de livraison sont stockées comme des dates calendaires PostgreSQL pour éviter les décalages de fuseau horaire.
- Les mensurations sont append-only : chaque prise est historisée avec sa propre date.
- Le reste à payer n'est pas stocké : il est calculé comme prix total moins acompte dans les réponses API.
- L'interface utilise les hooks générés depuis OpenAPI afin de garder les formulaires et le serveur alignés.

## Product

- Tableau de bord des commandes par statut, encaissements et échéances à 7 jours
- Recherche de clients, fiche client, commandes et historique des mensurations
- Liste de commandes filtrable avec changement de statut rapide
- Fiche commande avec historique, montant restant et reçu imprimable
- Portfolio filtrable homme/femme et équipe avec rôles admin/employé

## User preferences

- Interface en français, optimisée pour petit écran, avec montants en FCFA.

## Gotchas

- Après une modification d'OpenAPI, lancer `pnpm --filter @workspace/api-spec run codegen` avant le typecheck.
- Les workflows gérés sont `artifacts/api-server: API Server` et `artifacts/atelier-couture: web`.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
