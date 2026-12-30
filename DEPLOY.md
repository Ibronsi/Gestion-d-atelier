# Déploiement — Atelier Couture

L'application utilise **PostgreSQL** (Cloud SQL dans AI Studio, compatible avec **Supabase** en externe) et **Firebase Authentication** (connexion Google).

## Variables d'environnement

| Variable | Description |
| --- | --- |
| `SQL_HOST` | Hôte PostgreSQL (ex. `aws-0-eu-central-1.pooler.supabase.com` sur Supabase) |
| `SQL_PORT` | Port PostgreSQL (`5432` pour Session Pooler / direct, `6543` pour Transaction Pooler) |
| `SQL_DB_NAME` | Nom de la base (`postgres` par défaut sur Supabase) |
| `SQL_USER` | Utilisateur applicatif PostgreSQL |
| `SQL_PASSWORD` | Mot de passe PostgreSQL |
| `SQL_SSL` | Mettre à `true` pour Supabase ou tout PostgreSQL distant avec TLS |
| `SQL_ADMIN_USER` / `SQL_ADMIN_PASSWORD` | Utilisés uniquement par Drizzle Kit (`src/db/drizzle.config.ts`) pour pousser le schéma |
| `FIREBASE_PROJECT_ID` | ID de votre projet Firebase Auth |
| `ALLOWED_ORIGINS` | Origines CORS autorisées séparées par des virgules (ex. `https://mon-atelier.vercel.app`) |
| `VITE_API_BASE_URL` | (Vercel uniquement) URL publique du backend Render si le frontend et l'API sont hébergés séparément |

## 1. Base de données Supabase (externe)

1. Créez un projet sur **Supabase**.
2. Ouvrez **SQL Editor → New query**, collez le contenu du fichier `supabase-schema.sql`, puis cliquez sur **Run** pour créer toutes les tables multi-ateliers et les index.
3. Récupérez les identifiants **Session Pooler** dans *Project Settings → Database* (compatible IPv4 avec Render) :
   - `SQL_HOST` (ex. `aws-0-eu-central-1.pooler.supabase.com`)
   - `SQL_PORT` (`5432`)
   - `SQL_DB_NAME` (`postgres`)
   - `SQL_USER` (ex. `postgres.<project-ref>`)
   - `SQL_PASSWORD` (votre mot de passe de base de données)
   - `SQL_SSL` (`true`)

## 2. Déploiement tout-en-un sur Render (recommandé)

1. Envoyez le projet sur votre dépôt GitHub (vérifiez que `firebase-applet-config.json` est bien inclus).
2. Connectez le dépôt sur **Render** (*New → Blueprint*, le fichier `render.yaml` est détecté automatiquement et installe aussi les outils de build Vite via `--include=dev`).
3. Renseignez les variables `SQL_*`, `FIREBASE_PROJECT_ID` et `ALLOWED_ORIGINS` (avec votre URL `https://...onrender.com`).
4. Ajoutez votre domaine Render dans **Firebase Console → Authentication → Settings → Authorized domains**.

## 3. Déploiement frontend sur Vercel + API sur Render

1. Déployez le backend sur **Render** avec `render.yaml`.
2. Sur **Vercel**, importez le dépôt (le fichier `vercel.json` est détecté automatiquement).
3. Ajoutez la variable `VITE_API_BASE_URL=https://votre-api.onrender.com` sur Vercel.
4. Sur Render, ajoutez votre domaine Vercel dans `ALLOWED_ORIGINS`.
5. Ajoutez votre domaine Vercel dans **Firebase Console → Authorized domains**.
