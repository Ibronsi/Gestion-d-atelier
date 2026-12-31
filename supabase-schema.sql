-- Schéma PostgreSQL complet pour Atelier Couture (SaaS multi-ateliers)
-- À exécuter dans Supabase → SQL Editor → New query → Run

DO $$ BEGIN
  CREATE TYPE public.workshop_plan AS ENUM ('essai', 'pro', 'studio');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.category AS ENUM ('homme', 'femme');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.order_status AS ENUM (
    'mesure_prise',
    'tissu_achete',
    'en_couture',
    'essayage',
    'pret',
    'livre'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.user_role AS ENUM ('admin', 'employe');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.payment_method AS ENUM (
    'especes',
    'mobile_money',
    'carte',
    'virement',
    'autre'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.workshops (
  id serial PRIMARY KEY,
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  phone text,
  address text,
  currency text NOT NULL DEFAULT 'FCFA',
  plan public.workshop_plan NOT NULL DEFAULT 'essai',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.users (
  id serial PRIMARY KEY,
  workshop_id integer NOT NULL REFERENCES public.workshops(id) ON DELETE CASCADE,
  uid text NOT NULL UNIQUE,
  email text NOT NULL,
  name text NOT NULL,
  role public.user_role NOT NULL DEFAULT 'employe',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.clients (
  id serial PRIMARY KEY,
  workshop_id integer NOT NULL REFERENCES public.workshops(id) ON DELETE CASCADE,
  name text NOT NULL,
  phone text NOT NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.measurements (
  id serial PRIMARY KEY,
  workshop_id integer NOT NULL REFERENCES public.workshops(id) ON DELETE CASCADE,
  client_id integer NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  values jsonb NOT NULL,
  taken_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.orders (
  id serial PRIMARY KEY,
  workshop_id integer NOT NULL REFERENCES public.workshops(id) ON DELETE CASCADE,
  client_id integer NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  category public.category NOT NULL,
  description text NOT NULL,
  fabric text,
  total_price integer NOT NULL,
  deposit integer NOT NULL DEFAULT 0,
  delivery_date date,
  status public.order_status NOT NULL DEFAULT 'mesure_prise',
  tracking_token text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.payments (
  id serial PRIMARY KEY,
  workshop_id integer NOT NULL REFERENCES public.workshops(id) ON DELETE CASCADE,
  order_id integer NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  amount integer NOT NULL,
  method public.payment_method NOT NULL DEFAULT 'especes',
  note text,
  paid_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.order_status_history (
  id serial PRIMARY KEY,
  workshop_id integer NOT NULL REFERENCES public.workshops(id) ON DELETE CASCADE,
  order_id integer NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  status public.order_status NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.portfolio (
  id serial PRIMARY KEY,
  workshop_id integer NOT NULL REFERENCES public.workshops(id) ON DELETE CASCADE,
  title text NOT NULL,
  category public.category NOT NULL,
  image_url text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Index pour accélérer l'isolation par atelier
CREATE INDEX IF NOT EXISTS idx_users_workshop_id ON public.users(workshop_id);
CREATE INDEX IF NOT EXISTS idx_clients_workshop_id ON public.clients(workshop_id);
CREATE INDEX IF NOT EXISTS idx_measurements_workshop_client ON public.measurements(workshop_id, client_id);
CREATE INDEX IF NOT EXISTS idx_orders_workshop_id ON public.orders(workshop_id);
CREATE INDEX IF NOT EXISTS idx_payments_workshop_order ON public.payments(workshop_id, order_id);
CREATE INDEX IF NOT EXISTS idx_order_history_workshop_order ON public.order_status_history(workshop_id, order_id);
CREATE INDEX IF NOT EXISTS idx_portfolio_workshop_id ON public.portfolio(workshop_id);
