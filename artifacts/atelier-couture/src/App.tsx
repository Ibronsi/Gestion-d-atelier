import { createContext, type ReactNode, useContext, useEffect, useRef, useState } from 'react';
import {
  QueryClient,
  QueryClientProvider,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  CircleAlert,
  ClipboardList,
  Copy,
  ExternalLink,
  ImagePlus,
  Images,
  LayoutDashboard,
  Link2,
  LogOut,
  Mail,
  Menu,
  MessageCircle,
  PackageOpen,
  Pencil,
  Phone,
  Plus,
  Printer,
  RefreshCcw,
  Ruler,
  Scissors,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserRound,
  UserRoundCog,
  Users,
  WalletCards,
  X,
} from 'lucide-react';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import NotFound from '@/pages/not-found';
import { Link, Route, Router as WouterRouter, Switch, useLocation, useParams } from 'wouter';
import { auth, logOut, signInWithGoogle } from '@/lib/firebase';
import {
  api,
  checkHealth,
  compressImageFile,
  getPublicTracking,
  isSafeImageUrl,
  type AppUser,
  type Category,
  type CurrencyCode,
  type OrderStatus,
  type PaymentMethod,
  type UserRole,
  type WorkshopInfo,
  type WorkshopPlan,
} from '@/lib/api';
import './index.css';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 10_000,
    },
  },
});

const statuses: OrderStatus[] = [
  'mesure_prise',
  'tissu_achete',
  'en_couture',
  'essayage',
  'pret',
  'livre',
];
const categories: Category[] = ['femme', 'homme'];
const paymentMethods: PaymentMethod[] = [
  'especes',
  'mobile_money',
  'carte',
  'virement',
  'autre',
];

const statusLabels: Record<string, string> = {
  mesure_prise: 'Mesures prises',
  tissu_achete: 'Tissu acheté',
  en_couture: 'En couture',
  essayage: 'Essayage',
  pret: 'Prêt',
  livre: 'Livré',
};

const statusColors: Record<string, string> = {
  mesure_prise: 'bg-[#e9dfcc] text-[#6f6048]',
  tissu_achete: 'bg-[#d9e6e3] text-[#34615b]',
  en_couture: 'bg-[#dce4d1] text-[#4c6547]',
  essayage: 'bg-[#f4d8c9] text-[#945746]',
  pret: 'bg-[#e8cf87] text-[#685323]',
  livre: 'bg-[#d8dfd6] text-[#3f5d45]',
};

const paymentMethodLabels: Record<PaymentMethod, string> = {
  especes: 'Espèces',
  mobile_money: 'Mobile Money',
  carte: 'Carte bancaire',
  virement: 'Virement',
  autre: 'Autre',
};

function formatDate(value?: string | null) {
  if (!value) return 'À définir';
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00` : value;
  return new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(normalized));
}
const currencyOptions: { value: CurrencyCode; label: string }[] = [
  { value: 'FCFA', label: 'FCFA' },
  { value: 'XOF', label: 'XOF (Franc CFA BCEAO)' },
  { value: 'XAF', label: 'XAF (Franc CFA BEAC)' },
  { value: 'EUR', label: 'EUR (€)' },
  { value: 'USD', label: 'USD ($)' },
  { value: 'MAD', label: 'MAD (Dirham)' },
  { value: 'GNF', label: 'GNF (Franc guinéen)' },
];

const planLabels: Record<WorkshopPlan, string> = {
  essai: 'Essai gratuit',
  pro: 'Pro',
  studio: 'Studio',
};

let currentWorkshopCurrency = 'FCFA';

function formatMoney(value?: number | null, currency?: string) {
  const unit = currency || currentWorkshopCurrency || 'FCFA';
  return `${new Intl.NumberFormat('fr-FR').format(value ?? 0)} ${unit}`;
}
function categoryLabel(value?: string) {
  return value === 'homme' ? 'Homme' : 'Femme';
}
function roleLabel(role?: UserRole) {
  return role === 'admin' ? 'Responsable d’atelier' : 'Employé';
}
function initials(name = '') {
  return (
    name
      .split(' ')
      .filter(Boolean)
      .map((part) => part[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() || 'AC'
  );
}
function errorMessage(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  return 'Une erreur est survenue. Veuillez réessayer.';
}

function buildTrackingUrl(token?: string | null): string {
  if (!token) return '';
  const base = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');
  return `${window.location.origin}${base}/suivi/${encodeURIComponent(token)}`;
}

function buildWhatsAppUrl(phone: string | null | undefined, message: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  const encoded = encodeURIComponent(message);
  return digits.length >= 8
    ? `https://wa.me/${digits}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}

function buildClientStatusMessage(params: {
  workshopName: string;
  clientName: string;
  description: string;
  status: string;
  deliveryDate?: string | null;
  remaining: number;
  currency: string;
  trackingUrl?: string;
}): string {
  const lines = [
    `Bonjour ${params.clientName},`,
    `Voici les nouvelles de votre commande chez *${params.workshopName}* :`,
    `• Pièce : ${params.description}`,
    `• État actuel : *${statusLabels[params.status] ?? params.status}*`,
  ];
  if (params.deliveryDate) {
    lines.push(`• Livraison prévue : ${formatDate(params.deliveryDate)}`);
  }
  lines.push(
    params.remaining > 0
      ? `• Reste à payer : ${formatMoney(params.remaining, params.currency)}`
      : '• Paiement : Soldé ✓',
  );
  if (params.trackingUrl) {
    lines.push('', `Suivez l’avancement en direct ici :`, params.trackingUrl);
  }
  lines.push('', `Merci pour votre confiance — ${params.workshopName}`);
  return lines.join('\n');
}

interface PendingOnboarding {
  email: string;
  name: string;
}

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  appUser: AppUser | null;
  workshop: WorkshopInfo | null;
  onboarding: PendingOnboarding | null;
  isAdmin: boolean;
  loading: boolean;
  authError: string;
  applyActiveSession: (user: AppUser, workshop: WorkshopInfo) => void;
  updateWorkshopState: (workshop: WorkshopInfo) => void;
  signOutUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  firebaseUser: null,
  appUser: null,
  workshop: null,
  onboarding: null,
  isAdmin: false,
  loading: true,
  authError: '',
  applyActiveSession: () => {},
  updateWorkshopState: () => {},
  signOutUser: async () => {},
});

function useAppAuth() {
  return useContext(AuthContext);
}

function firebaseAuthErrorMessage(err: unknown): string {
  const code =
    err && typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'string'
      ? (err as { code: string }).code
      : '';
  switch (code) {
    case 'auth/popup-blocked':
      return 'La fenêtre de connexion Google a été bloquée par votre navigateur. Autorisez les pop-ups pour ce site ou ouvrez l’application dans un nouvel onglet, puis réessayez.';
    case 'auth/popup-closed-by-user':
      return 'La fenêtre de connexion Google a été fermée avant la fin.';
    case 'auth/cancelled-popup-request':
      return 'Une autre tentative de connexion est déjà en cours.';
    case 'auth/unauthorized-domain':
      return `Le domaine « ${window.location.hostname} » n’est pas encore autorisé dans Firebase Auth (Authentication → Settings → Authorized domains).`;
    case 'auth/operation-not-allowed':
      return 'La connexion Google n’est pas activée dans Firebase Authentication.';
    case 'auth/network-request-failed':
      return 'Erreur réseau lors de la connexion. Vérifiez votre connexion Internet puis réessayez.';
    default: {
      const msg = errorMessage(err);
      return code ? `${msg} (${code})` : msg;
    }
  }
}

function AuthProvider({ children }: { children: ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [appUser, setAppUser] = useState<AppUser | null>(null);
  const [workshop, setWorkshop] = useState<WorkshopInfo | null>(null);
  const [onboarding, setOnboarding] = useState<PendingOnboarding | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState('');

  const applyActiveSession = (user: AppUser, activeWorkshop: WorkshopInfo) => {
    currentWorkshopCurrency = activeWorkshop.currency || 'FCFA';
    setAppUser(user);
    setWorkshop(activeWorkshop);
    setOnboarding(null);
    setAuthError('');
  };

  const updateWorkshopState = (nextWorkshop: WorkshopInfo) => {
    currentWorkshopCurrency = nextWorkshop.currency || 'FCFA';
    setWorkshop(nextWorkshop);
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthError('');
      if (!user) {
        currentWorkshopCurrency = 'FCFA';
        setAppUser(null);
        setWorkshop(null);
        setOnboarding(null);
        queryClient.clear();
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const session = await api.me();
        if (session.status === 'active') {
          applyActiveSession(session.user, session.workshop);
        } else {
          currentWorkshopCurrency = 'FCFA';
          setAppUser(null);
          setWorkshop(null);
          setOnboarding({ email: session.email, name: session.name });
        }
      } catch (err) {
        setAuthError(errorMessage(err));
        setAppUser(null);
        setWorkshop(null);
        setOnboarding(null);
      } finally {
        setLoading(false);
      }
    });
    return () => unsubscribe();
  }, []);

  const signOutUser = async () => {
    await logOut();
    currentWorkshopCurrency = 'FCFA';
    setAppUser(null);
    setWorkshop(null);
    setOnboarding(null);
    queryClient.clear();
  };

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        appUser,
        workshop,
        onboarding,
        isAdmin: appUser?.role === 'admin',
        loading,
        authError,
        applyActiveSession,
        updateWorkshopState,
        signOutUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

function LoginScreen({ initialError }: { initialError?: string }) {
  const { firebaseUser, signOutUser } = useAppAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const displayedError = error || initialError || '';

  const handleLogin = async () => {
    setBusy(true);
    setError('');
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(firebaseAuthErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="paper-grid flex min-h-[100dvh] items-center justify-center bg-background px-5 py-10">
      <div className="w-full max-w-md rounded-[28px] border border-border bg-card p-8 shadow-xl sm:p-10">
        <div className="mb-8 flex items-center gap-3.5">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-sm">
            <Scissors size={22} strokeWidth={1.8} />
          </span>
          <div>
            <p className="font-display text-3xl leading-none text-foreground">Atelier</p>
            <p className="mt-1 text-[10px] font-bold uppercase tracking-[0.26em] text-accent">
              Couture · SaaS
            </p>
          </div>
        </div>
        <h1 className="font-display text-3xl leading-tight text-foreground">
          La gestion simple et élégante de votre atelier.
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          Créez votre espace privé pour piloter clients, mensurations, commandes, acomptes et
          reçus — ou rejoignez l’atelier qui vous a invité.
        </p>
        {displayedError && (
          <div
            data-testid="login-error"
            className="mt-5 flex items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-xs font-semibold text-destructive"
          >
            <CircleAlert size={16} className="mt-0.5 shrink-0" />
            <span>{displayedError}</span>
          </div>
        )}
        <button
          type="button"
          onClick={handleLogin}
          disabled={busy}
          data-testid="button-google-signin"
          className="mt-7 flex min-h-12 w-full items-center justify-center gap-3 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-sm transition hover:translate-y-[-1px] disabled:opacity-60"
        >
          <ShieldCheck size={18} />
          <span>{busy ? 'Connexion en cours…' : 'Continuer avec Google'}</span>
        </button>
        {firebaseUser && (
          <button
            type="button"
            onClick={() => signOutUser()}
            className="mt-3 flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-border bg-background px-4 text-xs font-semibold text-muted-foreground transition hover:bg-muted"
          >
            <LogOut size={14} /> Changer de compte Google ({firebaseUser.email})
          </button>
        )}
        <p className="mt-5 text-center text-[11px] leading-relaxed text-muted-foreground">
          Chaque atelier dispose d’un espace strictement isolé. Les nouveaux comptes sont guidés
          pour créer leur propre atelier.
        </p>
      </div>
    </div>
  );
}

function OnboardingScreen() {
  const { onboarding, firebaseUser, applyActiveSession, signOutUser } = useAppAuth();
  const [workshopName, setWorkshopName] = useState('');
  const [ownerName, setOwnerName] = useState(onboarding?.name || firebaseUser?.displayName || '');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>('FCFA');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const session = await api.completeOnboarding({
        workshopName: workshopName.trim(),
        ownerName: ownerName.trim() || undefined,
        phone: phone.trim() || undefined,
        address: address.trim() || undefined,
        currency,
      });
      queryClient.clear();
      applyActiveSession(session.user, session.workshop);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="paper-grid flex min-h-[100dvh] items-center justify-center bg-background px-5 py-10">
      <div className="w-full max-w-lg rounded-[28px] border border-border bg-card p-8 shadow-xl sm:p-10">
        <div className="mb-6 flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-sm">
            <Scissors size={20} strokeWidth={1.8} />
          </span>
          <div>
            <p className="font-display text-2xl leading-none text-foreground">Atelier Couture</p>
            <p className="mt-1 text-[10px] font-bold uppercase tracking-[0.22em] text-accent">
              Configuration initiale
            </p>
          </div>
        </div>
        <h1 className="font-display text-3xl leading-tight text-foreground">
          Créez l’espace de votre atelier
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Vos clients, mesures, commandes et paiements resteront privés et réservés à votre équipe.
        </p>
        {error && (
          <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-xs font-semibold text-destructive">
            <CircleAlert size={16} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <Field label="Nom de votre atelier">
            <Input
              required
              minLength={2}
              value={workshopName}
              onChange={(event) => setWorkshopName(event.target.value)}
              testId="input-onboarding-workshop-name"
              placeholder="Ex. Maison Élégance Dakar"
            />
          </Field>
          <Field label="Votre nom (responsable)">
            <Input
              required
              value={ownerName}
              onChange={(event) => setOwnerName(event.target.value)}
              testId="input-onboarding-owner-name"
              placeholder="Ex. Fatou Ndiaye"
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Téléphone (facultatif)">
              <Input
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                testId="input-onboarding-phone"
                placeholder="+221 77 000 00 00"
              />
            </Field>
            <Field label="Devise principale">
              <Select
                value={currency}
                onChange={(event) => setCurrency(event.target.value as CurrencyCode)}
                testId="select-onboarding-currency"
              >
                {currencyOptions.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="Adresse ou ville (facultatif)">
            <Input
              value={address}
              onChange={(event) => setAddress(event.target.value)}
              testId="input-onboarding-address"
              placeholder="Ex. Plateau, Dakar"
            />
          </Field>
          <Button type="submit" testId="button-submit-onboarding" disabled={busy}>
            {busy ? 'Création de l’atelier…' : 'Lancer mon atelier'}
          </Button>
        </form>
        <div className="mt-6 rounded-2xl bg-muted/60 px-4 py-3 text-[11px] leading-relaxed text-muted-foreground">
          Vous deviez rejoindre l’équipe d’un atelier existant ? Demandez au responsable d’ajouter
          l’adresse <strong className="text-foreground">{onboarding?.email}</strong> dans son
          onglet Équipe, puis reconnectez-vous.
        </div>
        <button
          type="button"
          onClick={() => signOutUser()}
          className="mt-4 flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-border bg-background px-4 text-xs font-semibold text-muted-foreground transition hover:bg-muted"
        >
          <LogOut size={14} /> Se déconnecter ({onboarding?.email})
        </button>
      </div>
    </div>
  );
}

function StatusPill({ status }: { status: string }) {
  return (
    <span
      data-testid={`status-pill-${status}`}
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold tracking-wide ${
        statusColors[status] ?? 'bg-muted text-muted-foreground'
      }`}
    >
      {statusLabels[status] ?? status}
    </span>
  );
}

function Shell({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const { appUser, workshop, isAdmin, signOutUser } = useAppAuth();
  const workshopName = workshop?.name || 'Atelier Couture';
  const links = [
    { href: '/', label: 'Vue d’ensemble', icon: LayoutDashboard },
    { href: '/clients', label: 'Clients', icon: Users },
    { href: '/orders', label: 'Commandes', icon: ClipboardList },
    { href: '/portfolio', label: 'Portfolio', icon: Images },
    { href: '/team', label: 'Équipe', icon: UserRoundCog },
  ];
  return (
    <div className="min-h-[100dvh] atelier-shell">
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-68 flex-col border-r border-sidebar-border bg-sidebar px-5 py-6 text-sidebar-foreground md:flex">
        <Link href="/" data-testid="link-brand" className="mb-10 flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[13px] bg-sidebar-primary text-sidebar-primary-foreground">
            <Scissors size={20} strokeWidth={1.8} />
          </span>
          <span className="min-w-0">
            <span className="block truncate font-display text-[21px] leading-none">
              {workshopName}
            </span>
            <span className="mt-1 block text-[10px] font-semibold uppercase tracking-[0.22em] text-sidebar-foreground/60">
              {workshop ? planLabels[workshop.plan] : 'Couture'}
            </span>
          </span>
        </Link>
        <p className="mb-3 px-3 text-[10px] font-bold uppercase tracking-[0.2em] text-sidebar-foreground/40">
          Espace de travail
        </p>
        <nav className="space-y-1.5" aria-label="Navigation principale">
          {links.map(({ href, label, icon: Icon }) => {
            const active = href === '/' ? location === '/' : location.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                data-testid={`link-nav-${label.toLowerCase().replaceAll(' ', '-')}`}
                className={`group flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium transition-all ${
                  active
                    ? 'bg-sidebar-primary text-sidebar-primary-foreground shadow-sm'
                    : 'text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
                }`}
              >
                <Icon size={18} strokeWidth={1.8} />
                <span>{label}</span>
              </Link>
            );
          })}
        </nav>
        <div className="mt-auto space-y-3">
          <div className="rounded-2xl border border-sidebar-border bg-sidebar-accent/60 p-4">
            <div className="mb-2.5 flex h-8 w-8 items-center justify-center rounded-full bg-sidebar-primary/20 text-sidebar-primary">
              <Sparkles size={15} />
            </div>
            <p className="text-xs font-semibold text-sidebar-foreground">Espace isolé.</p>
            <p className="mt-1 text-[11px] leading-relaxed text-sidebar-foreground/55">
              Les données de {workshopName} sont privées et réservées à votre équipe.
            </p>
          </div>
          {appUser && (
            <div className="rounded-2xl border border-sidebar-border bg-sidebar-accent/40 p-3.5">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sidebar-primary/20 font-display text-sm text-sidebar-primary">
                  {initials(appUser.name)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-sidebar-foreground">
                    {appUser.name}
                  </p>
                  <p className="truncate text-[10px] text-sidebar-foreground/60">
                    {isAdmin ? 'Responsable' : 'Employé'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={signOutUser}
                  title="Se déconnecter"
                  data-testid="button-signout"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-sidebar-foreground/70 transition hover:bg-sidebar-accent hover:text-sidebar-foreground"
                >
                  <LogOut size={15} />
                </button>
              </div>
            </div>
          )}
        </div>
      </aside>
      <header className="no-print sticky top-0 z-20 flex h-[68px] items-center justify-between border-b border-border/70 bg-background/90 px-5 backdrop-blur-md md:hidden">
        <Link href="/" data-testid="link-mobile-brand" className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <Scissors size={17} />
          </span>
          <span className="truncate font-display text-xl">{workshopName}</span>
        </Link>
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          data-testid="button-mobile-menu"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-card text-foreground"
        >
          <Menu size={19} />
        </button>
      </header>
      {menuOpen && (
        <Modal
          title="Votre compte"
          description={appUser?.email}
          onClose={() => setMenuOpen(false)}
        >
          <div className="space-y-4">
            <div className="flex items-center gap-3 rounded-2xl bg-muted/60 p-4">
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-secondary font-display text-lg text-secondary-foreground">
                {initials(appUser?.name)}
              </span>
              <div className="min-w-0">
                <p className="truncate font-semibold">{appUser?.name}</p>
                <p className="text-xs text-muted-foreground">
                  {roleLabel(appUser?.role)} · {workshopName}
                </p>
              </div>
            </div>
            <Button
              testId="button-mobile-signout"
              variant="danger"
              onClick={async () => {
                setMenuOpen(false);
                await signOutUser();
              }}
            >
              <LogOut size={16} /> Se déconnecter
            </Button>
          </div>
        </Modal>
      )}
      <main className="content-offset min-h-[100dvh] pb-24 md:pb-10">{children}</main>
      <nav
        className="no-print fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-border bg-card/95 px-2 py-2 backdrop-blur-lg md:hidden"
        aria-label="Navigation mobile"
      >
        {links.map(({ href, label, icon: Icon }) => {
          const active = href === '/' ? location === '/' : location.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              data-testid={`link-mobile-nav-${label.toLowerCase().replaceAll(' ', '-')}`}
              className={`flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-[10px] font-semibold ${
                active ? 'bg-secondary text-secondary-foreground' : 'text-muted-foreground'
              }`}
            >
              <Icon size={18} strokeWidth={active ? 2.4 : 1.8} />
              <span>{label === 'Vue d’ensemble' ? 'Accueil' : label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

function PageHeader({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow: string;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.22em] text-accent">
          {eyebrow}
        </p>
        <h1 className="font-display text-4xl leading-[1.05] tracking-[-0.02em] text-foreground md:text-[46px]">
          {title}
        </h1>
        {description && (
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">
            {description}
          </p>
        )}
      </div>
      {action}
    </div>
  );
}

function Button({
  children,
  onClick,
  type = 'button',
  variant = 'primary',
  testId,
  disabled,
}: {
  children: ReactNode;
  onClick?: () => void;
  type?: 'button' | 'submit';
  variant?: 'primary' | 'soft' | 'ghost' | 'danger';
  testId: string;
  disabled?: boolean;
}) {
  const styles = {
    primary: 'bg-primary text-primary-foreground shadow-sm hover:translate-y-[-1px]',
    soft: 'bg-secondary text-secondary-foreground hover:brightness-95',
    ghost: 'border border-border bg-card text-foreground hover:bg-muted',
    danger: 'border border-destructive/30 bg-destructive/10 text-destructive hover:bg-destructive/15',
  };
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      data-testid={testId}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-50 ${styles[variant]}`}
    >
      {children}
    </button>
  );
}

function Modal({
  title,
  description,
  children,
  onClose,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  onClose: () => void;
}) {
  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-end justify-center bg-primary/30 p-0 backdrop-blur-sm sm:items-center sm:p-5"
      role="dialog"
      aria-modal="true"
    >
      <div className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-[26px] border border-border bg-card p-5 shadow-2xl sm:rounded-[26px] sm:p-7">
        <div className="mb-6 flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl">{title}</h2>
            {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            data-testid="button-close-dialog"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"
          >
            <X size={17} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function ConfirmModal({
  title,
  message,
  confirmLabel = 'Supprimer',
  busy,
  onConfirm,
  onClose,
}: {
  title: string;
  message: string;
  confirmLabel?: string;
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Modal title={title} onClose={onClose}>
      <p className="mb-6 text-sm leading-relaxed text-muted-foreground">{message}</p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button testId="button-cancel-confirm" variant="ghost" onClick={onClose}>
          Annuler
        </Button>
        <Button
          testId="button-accept-confirm"
          variant="danger"
          disabled={busy}
          onClick={onConfirm}
        >
          <Trash2 size={15} /> {busy ? 'Suppression…' : confirmLabel}
        </Button>
      </div>
    </Modal>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-2 text-sm font-semibold text-foreground">
      <span>{label}</span>
      {children}
    </label>
  );
}
function Input({
  testId,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { testId: string }) {
  return (
    <input
      data-testid={testId}
      {...props}
      className={`h-11 w-full rounded-xl border border-input bg-background px-3.5 text-sm text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/10 ${
        props.className ?? ''
      }`}
    />
  );
}
function Textarea({
  testId,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { testId: string }) {
  return (
    <textarea
      data-testid={testId}
      {...props}
      className={`min-h-24 w-full resize-y rounded-xl border border-input bg-background px-3.5 py-3 text-sm text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/10 ${
        props.className ?? ''
      }`}
    />
  );
}
function Select({
  testId,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement> & { testId: string }) {
  return (
    <div className="relative">
      <select
        data-testid={testId}
        {...props}
        className={`h-11 w-full appearance-none rounded-xl border border-input bg-background px-3.5 pr-9 text-sm text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/10 ${
          props.className ?? ''
        }`}
      />
      <ChevronDown
        className="pointer-events-none absolute right-3 top-3.5 text-muted-foreground"
        size={16}
      />
    </div>
  );
}

function Notice({ message, onDismiss }: { message: string; onDismiss?: () => void }) {
  if (!message) return null;
  return (
    <div className="no-print mb-5 flex items-center gap-2 rounded-xl border border-[#b9cfb5] bg-[#eaf3e7] px-4 py-3 text-sm font-semibold text-[#41603e]">
      <CheckCircle2 size={17} />
      <span>{message}</span>
      {onDismiss && (
        <button type="button" className="ml-auto" onClick={onDismiss}>
          <X size={15} />
        </button>
      )}
    </div>
  );
}

function LoadingRows({ count = 3 }: { count?: number }) {
  return (
    <div className="space-y-3" data-testid="loading-state">
      {Array.from({ length: count }).map((_, index) => (
        <div
          key={index}
          className="flex items-center gap-3 rounded-2xl border border-border bg-card p-4"
        >
          <div className="skeleton h-11 w-11 rounded-full" />
          <div className="flex-1 space-y-2">
            <div className="skeleton h-3 w-1/3 rounded" />
            <div className="skeleton h-3 w-2/3 rounded" />
          </div>
        </div>
      ))}
    </div>
  );
}

function ErrorState({ onRetry, message }: { onRetry: () => void; message?: string }) {
  return (
    <div
      data-testid="error-state"
      className="rounded-2xl border border-accent/30 bg-accent/5 p-8 text-center"
    >
      <CircleAlert className="mx-auto mb-3 text-accent" size={24} />
      <p className="font-semibold">Impossible de charger cet espace</p>
      <p className="mt-1 text-sm text-muted-foreground">
        {message || 'Vérifiez la connexion puis réessayez.'}
      </p>
      <button
        type="button"
        onClick={onRetry}
        data-testid="button-retry"
        className="mt-4 inline-flex items-center gap-2 text-sm font-bold text-primary"
      >
        <RefreshCcw size={15} /> Réessayer
      </button>
    </div>
  );
}

function SaveError({ error }: { error?: string }) {
  if (!error) return null;
  return (
    <div
      data-testid="save-error"
      className="no-print mb-5 flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm font-semibold text-destructive"
    >
      <CircleAlert size={17} className="mt-0.5 shrink-0" />
      <span>{error}</span>
    </div>
  );
}

function EmptyState({
  icon: Icon,
  title,
  message,
  action,
}: {
  icon: typeof PackageOpen;
  title: string;
  message: string;
  action?: ReactNode;
}) {
  return (
    <div
      data-testid="empty-state"
      className="rounded-2xl border border-dashed border-border bg-card/60 px-6 py-12 text-center"
    >
      <Icon className="mx-auto mb-4 text-accent" size={28} strokeWidth={1.5} />
      <p className="font-display text-xl">{title}</p>
      <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-muted-foreground">
        {message}
      </p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

function DashboardPage() {
  const dashboard = useQuery({ queryKey: ['dashboard'], queryFn: api.dashboard });
  const health = useQuery({ queryKey: ['health'], queryFn: checkHealth });
  const data = dashboard.data;
  const countEntries = Object.entries(data?.counts ?? {});
  return (
    <div className="page-enter px-5 py-7 md:px-10 md:py-10">
      <PageHeader
        eyebrow="Bonjour, l’atelier"
        title="On avance, point par point."
        description="Votre fil de journée, pour garder les mains sur le métier et l’esprit tranquille."
        action={
          <div
            data-testid="status-workshop"
            className="flex items-center gap-2 self-start rounded-full border border-border bg-card px-3 py-2 text-xs font-semibold text-muted-foreground sm:self-auto"
          >
            <span
              className={`h-2 w-2 rounded-full ${
                health.data?.status === 'ok' ? 'bg-[#71966c]' : 'bg-secondary'
              }`}
            />
            Atelier {health.data?.status === 'ok' ? 'opérationnel' : 'en vérification'}
          </div>
        }
      />
      {dashboard.isLoading ? (
        <LoadingRows count={2} />
      ) : dashboard.isError ? (
        <ErrorState onRetry={() => dashboard.refetch()} message={errorMessage(dashboard.error)} />
      ) : (
        <div className="space-y-7">
          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl bg-primary p-5 text-primary-foreground shadow-lg">
              <p className="text-xs font-semibold uppercase tracking-wider text-primary-foreground/60">
                Encaissé
              </p>
              <p data-testid="text-total-revenue" className="mt-4 font-display text-3xl">
                {formatMoney(data?.totalRevenue)}
              </p>
              <p className="mt-1 text-xs text-primary-foreground/60">Total des paiements reçus</p>
            </div>
            <div className="rounded-2xl border border-border bg-card p-5">
              <div className="flex items-start justify-between">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  À encaisser
                </p>
                <WalletCards size={18} className="text-accent" />
              </div>
              <p data-testid="text-total-outstanding" className="mt-4 font-display text-3xl">
                {formatMoney(data?.totalOutstanding)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">Sur les commandes en cours</p>
            </div>
            {countEntries.slice(0, 2).map(([key, value], index) => (
              <div key={key} className="rounded-2xl border border-border bg-card p-5">
                <div className="flex items-start justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    {statusLabels[key] ?? key}
                  </p>
                  <span
                    className={`flex h-7 w-7 items-center justify-center rounded-full ${
                      index === 0 ? 'bg-secondary' : 'bg-muted'
                    }`}
                  >
                    <ClipboardList size={14} />
                  </span>
                </div>
                <p data-testid={`text-count-${key}`} className="mt-4 font-display text-3xl">
                  {value}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">Commandes à suivre</p>
              </div>
            ))}
          </section>
          <section className="grid gap-7 lg:grid-cols-[1.3fr_.7fr]">
            <div className="rounded-2xl border border-border bg-card p-5 sm:p-6">
              <div className="mb-5 flex items-end justify-between">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-accent">
                    Le prochain geste
                  </p>
                  <h2 className="mt-1 font-display text-2xl">À venir dans les 7 jours</h2>
                </div>
                <Link
                  href="/orders"
                  data-testid="link-dashboard-orders"
                  className="text-xs font-bold text-primary"
                >
                  Toutes les commandes <ArrowRight className="ml-1 inline" size={13} />
                </Link>
              </div>
              {data?.upcoming?.length ? (
                <div className="space-y-3">
                  {data.upcoming.slice(0, 5).map((order) => (
                    <Link
                      href={`/orders/${order.id}`}
                      key={order.id}
                      data-testid={`card-upcoming-${order.id}`}
                      className="group flex items-center gap-3 rounded-xl border border-border/70 p-3 transition hover:border-primary/30 hover:bg-muted/40"
                    >
                      <div className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl bg-secondary text-secondary-foreground">
                        <CalendarDays size={15} />
                        <span className="mt-0.5 text-[9px] font-bold">
                          {order.deliveryDate ? Number(order.deliveryDate.slice(8, 10)) : '—'}
                        </span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold">{order.clientName}</p>
                        <p className="mt-0.5 truncate text-xs text-muted-foreground">
                          {order.description} · {categoryLabel(order.category)}
                        </p>
                      </div>
                      <div className="hidden text-right sm:block">
                        <p className="text-xs font-semibold">
                          {order.deliveryDate ? formatDate(order.deliveryDate) : 'Date à définir'}
                        </p>
                        <StatusPill status={order.status} />
                      </div>
                      <ArrowRight
                        size={16}
                        className="text-muted-foreground transition group-hover:translate-x-1"
                      />
                    </Link>
                  ))}
                </div>
              ) : (
                <EmptyState
                  icon={CalendarDays}
                  title="Le calme avant la prochaine pièce"
                  message="Les prochaines échéances apparaîtront ici dès qu’une commande sera enregistrée."
                  action={
                    <Link
                      href="/orders"
                      data-testid="link-empty-orders"
                      className="text-sm font-bold text-primary"
                    >
                      Voir les commandes
                    </Link>
                  }
                />
              )}
            </div>
            <div className="paper-grid rounded-2xl border border-border p-6">
              <div className="mb-8 flex h-10 w-10 items-center justify-center rounded-xl bg-accent text-accent-foreground">
                <Ruler size={18} />
              </div>
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-accent">
                Rituel du jour
              </p>
              <h2 className="mt-2 font-display text-3xl leading-tight">
                Une mesure juste,
                <br />
                un vêtement juste.
              </h2>
              <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
                Chaque nouvelle prise de mensurations est conservée. Vous pouvez travailler sans
                effacer ce qui a été fait.
              </p>
              <Link
                href="/clients"
                data-testid="link-dashboard-clients"
                className="mt-6 inline-flex items-center gap-2 text-sm font-bold text-primary"
              >
                Ouvrir les fiches clients <ArrowRight size={15} />
              </Link>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

function ClientsPage() {
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const qc = useQueryClient();

  const clients = useQuery({
    queryKey: ['clients', search],
    queryFn: () => api.listClients(search),
  });
  const create = useMutation({
    mutationFn: api.createClient,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['clients'] });
      setOpen(false);
      setNotice('Client ajouté à votre carnet.');
    },
  });

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    create.mutate({
      name: String(form.get('name')),
      phone: String(form.get('phone')),
      notes: String(form.get('notes') || ''),
    });
  };

  return (
    <div className="page-enter px-5 py-7 md:px-10 md:py-10">
      <PageHeader
        eyebrow="Le carnet de l’atelier"
        title="Clients"
        description="Retrouvez chaque personne en un instant, avec l’histoire de ses pièces et de ses mesures."
        action={
          <Button testId="button-open-add-client" onClick={() => setOpen(true)}>
            <Plus size={17} /> Nouveau client
          </Button>
        }
      />
      <SaveError error={create.isError ? errorMessage(create.error) : ''} />
      <Notice message={notice} onDismiss={() => setNotice('')} />
      <div className="mb-5 flex items-center gap-3 rounded-2xl border border-border bg-card px-4">
        <Search size={18} className="text-muted-foreground" />
        <Input
          testId="input-search-clients"
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Rechercher par nom ou téléphone"
          className="border-0 bg-transparent px-0 focus:ring-0"
        />
      </div>
      {clients.isLoading ? (
        <LoadingRows />
      ) : clients.isError ? (
        <ErrorState onRetry={() => clients.refetch()} message={errorMessage(clients.error)} />
      ) : clients.data?.length ? (
        <div className="grid gap-3 lg:grid-cols-2">
          {clients.data.map((client) => (
            <Link
              href={`/clients/${client.id}`}
              key={client.id}
              data-testid={`card-client-${client.id}`}
              className="group flex items-center gap-4 rounded-2xl border border-border bg-card p-4 transition hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-md"
            >
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-secondary font-display text-lg text-secondary-foreground">
                {initials(client.name)}
              </span>
              <span className="min-w-0 flex-1">
                <span
                  data-testid={`text-client-name-${client.id}`}
                  className="block truncate font-semibold"
                >
                  {client.name}
                </span>
                <span className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Phone size={12} />
                  {client.phone}
                </span>
              </span>
              <span className="hidden text-right sm:block">
                <span className="block font-display text-lg">{client.orderCount}</span>
                <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  pièce{client.orderCount > 1 ? 's' : ''}
                </span>
              </span>
              <ArrowRight
                size={17}
                className="text-muted-foreground transition group-hover:translate-x-1"
              />
            </Link>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={Users}
          title={search ? 'Aucun nom trouvé' : 'Votre carnet est prêt'}
          message={
            search
              ? 'Essayez avec un autre nom ou numéro.'
              : 'Ajoutez votre premier client pour commencer à suivre ses pièces.'
          }
          action={
            !search && (
              <Button testId="button-empty-add-client" onClick={() => setOpen(true)}>
                <Plus size={16} /> Ajouter un client
              </Button>
            )
          }
        />
      )}
      {open && (
        <Modal
          title="Nouveau client"
          description="Une fiche simple, pour ne rien oublier."
          onClose={() => setOpen(false)}
        >
          <form onSubmit={submit} className="space-y-4">
            <Field label="Nom complet">
              <Input required name="name" testId="input-client-name" placeholder="Ex. Jeanne Martin" />
            </Field>
            <Field label="Téléphone">
              <Input
                required
                name="phone"
                type="tel"
                testId="input-client-phone"
                placeholder="+225 07 12 34 56 78"
              />
            </Field>
            <Field label="Notes (facultatif)">
              <Textarea
                name="notes"
                testId="input-client-notes"
                placeholder="Préférences, habitudes, détails utiles…"
              />
            </Field>
            <Button type="submit" testId="button-submit-client" disabled={create.isPending}>
              {create.isPending ? 'Enregistrement…' : 'Enregistrer le client'}
            </Button>
          </form>
        </Modal>
      )}
    </div>
  );
}

function ClientDetailPage() {
  const params = useParams<{ id: string }>();
  const [, setLocation] = useLocation();
  const { isAdmin } = useAppAuth();
  const clientId = Number(params.id);
  const qc = useQueryClient();

  const client = useQuery({
    queryKey: ['client', clientId],
    queryFn: () => api.getClient(clientId),
    enabled: Number.isFinite(clientId) && clientId > 0,
  });

  const [measureOpen, setMeasureOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [confirmDeleteClient, setConfirmDeleteClient] = useState(false);
  const [measurementToDelete, setMeasurementToDelete] = useState<number | null>(null);
  const [notice, setNotice] = useState('');

  const addMeasurement = useMutation({
    mutationFn: (values: Record<string, string>) => api.createMeasurement(clientId, values),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['client', clientId] });
      setMeasureOpen(false);
      setNotice('Nouvelle prise enregistrée, l’historique est préservé.');
    },
  });

  const deleteMeasurement = useMutation({
    mutationFn: (measurementId: number) => api.deleteMeasurement(clientId, measurementId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['client', clientId] });
      setMeasurementToDelete(null);
      setNotice('Prise de mesures supprimée.');
    },
  });

  const updateClient = useMutation({
    mutationFn: (data: { name: string; phone: string; notes: string | null }) =>
      api.updateClient(clientId, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['client', clientId] });
      qc.invalidateQueries({ queryKey: ['clients'] });
      qc.invalidateQueries({ queryKey: ['orders'] });
      setEditOpen(false);
      setNotice('Fiche client mise à jour.');
    },
  });

  const removeClient = useMutation({
    mutationFn: () => api.deleteClient(clientId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['clients'] });
      qc.invalidateQueries({ queryKey: ['orders'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      setLocation('/clients');
    },
  });

  const submitMeasurement = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget).entries());
    const clean = Object.fromEntries(
      Object.entries(values)
        .filter(([, value]) => String(value).trim())
        .map(([k, v]) => [k, String(v).trim()]),
    );
    addMeasurement.mutate(clean);
  };

  const submitEdit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const notes = String(form.get('notes') || '').trim();
    updateClient.mutate({
      name: String(form.get('name')).trim(),
      phone: String(form.get('phone')).trim(),
      notes: notes || null,
    });
  };

  const activeError =
    (addMeasurement.isError && errorMessage(addMeasurement.error)) ||
    (deleteMeasurement.isError && errorMessage(deleteMeasurement.error)) ||
    (updateClient.isError && errorMessage(updateClient.error)) ||
    (removeClient.isError && errorMessage(removeClient.error)) ||
    '';

  return (
    <div className="page-enter px-5 py-7 md:px-10 md:py-10">
      {client.isLoading ? (
        <LoadingRows count={4} />
      ) : client.isError || !client.data ? (
        <ErrorState onRetry={() => client.refetch()} message={errorMessage(client.error)} />
      ) : (
        <>
          <Link
            href="/clients"
            data-testid="link-back-clients"
            className="mb-6 inline-flex items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-primary"
          >
            ← Retour au carnet
          </Link>
          <div className="mb-7 flex flex-col gap-5 sm:flex-row sm:items-center">
            <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-secondary font-display text-2xl text-secondary-foreground">
              {initials(client.data.name)}
            </span>
            <div className="flex-1">
              <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-accent">
                Fiche client
              </p>
              <h1 data-testid="text-client-detail-name" className="mt-1 font-display text-4xl">
                {client.data.name}
              </h1>
              <p className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">
                <Phone size={14} />
                {client.data.phone}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button testId="button-edit-client" variant="ghost" onClick={() => setEditOpen(true)}>
                <Pencil size={16} /> Modifier
              </Button>
              <Button testId="button-open-add-measurement" onClick={() => setMeasureOpen(true)}>
                <Ruler size={17} /> Nouvelle mesure
              </Button>
              {isAdmin && (
                <Button
                  testId="button-delete-client"
                  variant="danger"
                  onClick={() => setConfirmDeleteClient(true)}
                >
                  <Trash2 size={16} /> Supprimer
                </Button>
              )}
            </div>
          </div>
          <SaveError error={activeError} />
          <Notice message={notice} onDismiss={() => setNotice('')} />
          <div className="grid gap-7 lg:grid-cols-[1.2fr_.8fr]">
            <section className="rounded-2xl border border-border bg-card p-5 sm:p-6">
              <div className="mb-5 flex items-center justify-between">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-accent">
                    Historique
                  </p>
                  <h2 className="mt-1 font-display text-2xl">Ses commandes</h2>
                </div>
                <span
                  data-testid="text-client-order-count"
                  className="rounded-full bg-muted px-3 py-1 text-xs font-bold"
                >
                  {client.data.orders.length}
                </span>
              </div>
              {client.data.orders.length ? (
                <div className="space-y-3">
                  {client.data.orders.map((order) => (
                    <Link
                      href={`/orders/${order.id}`}
                      key={order.id}
                      data-testid={`card-client-order-${order.id}`}
                      className="group block rounded-xl border border-border/70 p-4 transition hover:border-primary/30"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="font-semibold">{order.description}</p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {categoryLabel(order.category)}
                            {order.fabric ? ` · ${order.fabric}` : ''}
                          </p>
                        </div>
                        <StatusPill status={order.status} />
                      </div>
                      <div className="mt-4 flex items-center justify-between text-xs">
                        <span className="text-muted-foreground">
                          Livraison · {formatDate(order.deliveryDate)}
                        </span>
                        <span className="font-bold">
                          {formatMoney(order.totalPrice)}
                          {order.remaining > 0 && (
                            <span className="ml-2 text-accent">
                              (reste {formatMoney(order.remaining)})
                            </span>
                          )}
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              ) : (
                <EmptyState
                  icon={ClipboardList}
                  title="Aucune commande"
                  message="Les pièces de ce client apparaîtront ici."
                />
              )}
            </section>
            <section className="rounded-2xl border border-border bg-card p-5 sm:p-6">
              <div className="mb-5 flex items-center justify-between">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-accent">
                    Mémoire du corps
                  </p>
                  <h2 className="mt-1 font-display text-2xl">Mensurations</h2>
                </div>
                <Ruler size={19} className="text-accent" />
              </div>
              {client.data.measurements.length ? (
                <div className="space-y-4">
                  {client.data.measurements.map((measurement) => (
                    <div
                      key={measurement.id}
                      data-testid={`measurement-record-${measurement.id}`}
                      className="rounded-xl bg-muted/60 p-4"
                    >
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <span className="text-xs font-bold">{formatDate(measurement.takenAt)}</span>
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                            {Object.keys(measurement.values).length} mesures
                          </span>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => setMeasurementToDelete(measurement.id)}
                              title="Supprimer cette prise"
                              className="text-muted-foreground transition hover:text-destructive"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {Object.entries(measurement.values).map(([key, value]) => (
                          <div
                            key={key}
                            className="flex justify-between border-b border-border/60 pb-1 text-xs"
                          >
                            <span className="capitalize text-muted-foreground">
                              {key.replaceAll('_', ' ')}
                            </span>
                            <span className="font-semibold">{value}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState
                  icon={Ruler}
                  title="Pas encore de mesure"
                  message="Conservez chaque prise ici, sans jamais écraser la précédente."
                  action={
                    <Button
                      testId="button-empty-add-measurement"
                      onClick={() => setMeasureOpen(true)}
                      variant="soft"
                    >
                      <Plus size={15} /> Prendre les mesures
                    </Button>
                  }
                />
              )}
            </section>
          </div>
          {client.data.notes && (
            <div
              data-testid="text-client-notes"
              className="mt-7 rounded-2xl border border-secondary/60 bg-secondary/30 p-5"
            >
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-muted-foreground">
                Note atelier
              </p>
              <p className="mt-2 text-sm leading-relaxed">{client.data.notes}</p>
            </div>
          )}
          {editOpen && (
            <Modal
              title="Modifier la fiche client"
              description="Mettez à jour les coordonnées et notes de ce client."
              onClose={() => setEditOpen(false)}
            >
              <form onSubmit={submitEdit} className="space-y-4">
                <Field label="Nom complet">
                  <Input
                    required
                    name="name"
                    defaultValue={client.data.name}
                    testId="input-edit-client-name"
                  />
                </Field>
                <Field label="Téléphone">
                  <Input
                    required
                    name="phone"
                    type="tel"
                    defaultValue={client.data.phone}
                    testId="input-edit-client-phone"
                  />
                </Field>
                <Field label="Notes (facultatif)">
                  <Textarea
                    name="notes"
                    defaultValue={client.data.notes ?? ''}
                    testId="input-edit-client-notes"
                  />
                </Field>
                <Button
                  type="submit"
                  testId="button-submit-edit-client"
                  disabled={updateClient.isPending}
                >
                  {updateClient.isPending ? 'Mise à jour…' : 'Enregistrer les modifications'}
                </Button>
              </form>
            </Modal>
          )}
          {measureOpen && (
            <Modal
              title="Nouvelle prise de mesures"
              description="Cette prise sera ajoutée à l’historique, sans remplacer les précédentes."
              onClose={() => setMeasureOpen(false)}
            >
              <form onSubmit={submitMeasurement} className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Poitrine">
                    <Input name="poitrine" testId="input-measurement-poitrine" placeholder="Ex. 92 cm" />
                  </Field>
                  <Field label="Taille">
                    <Input name="taille" testId="input-measurement-taille" placeholder="Ex. 74 cm" />
                  </Field>
                  <Field label="Hanches">
                    <Input name="hanches" testId="input-measurement-hanches" placeholder="Ex. 98 cm" />
                  </Field>
                  <Field label="Longueur dos">
                    <Input name="longueur_dos" testId="input-measurement-dos" placeholder="Ex. 42 cm" />
                  </Field>
                  <Field label="Épaules">
                    <Input name="epaules" testId="input-measurement-epaules" placeholder="Ex. 38 cm" />
                  </Field>
                  <Field label="Longueur manche">
                    <Input name="longueur_manche" testId="input-measurement-manche" placeholder="Ex. 60 cm" />
                  </Field>
                </div>
                <Button
                  type="submit"
                  testId="button-submit-measurement"
                  disabled={addMeasurement.isPending}
                >
                  {addMeasurement.isPending ? 'Enregistrement…' : 'Enregistrer les mesures'}
                </Button>
              </form>
            </Modal>
          )}
          {confirmDeleteClient && (
            <ConfirmModal
              title="Supprimer ce client ?"
              message={`La suppression de ${client.data.name} effacera également ses commandes, paiements et prises de mensurations. Cette action est définitive.`}
              busy={removeClient.isPending}
              onConfirm={() => removeClient.mutate()}
              onClose={() => setConfirmDeleteClient(false)}
            />
          )}
          {measurementToDelete !== null && (
            <ConfirmModal
              title="Supprimer cette prise de mesures ?"
              message="Cette entrée sera définitivement retirée de l’historique."
              busy={deleteMeasurement.isPending}
              onConfirm={() => deleteMeasurement.mutate(measurementToDelete)}
              onClose={() => setMeasurementToDelete(null)}
            />
          )}
        </>
      )}
    </div>
  );
}

function OrdersPage() {
  const { workshop } = useAppAuth();
  const currency = workshop?.currency || 'FCFA';
  const [status, setStatus] = useState('');
  const [category, setCategory] = useState('');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const qc = useQueryClient();

  const orders = useQuery({
    queryKey: ['orders', status, category, search],
    queryFn: () => api.listOrders({ status, category, search }),
  });
  const clients = useQuery({ queryKey: ['clients', ''], queryFn: () => api.listClients() });

  const create = useMutation({
    mutationFn: api.createOrder,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['orders'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['clients'] });
      setOpen(false);
      setNotice('Commande créée et ajoutée au suivi.');
    },
  });

  const updateStatus = useMutation({
    mutationFn: ({ id, next }: { id: number; next: OrderStatus }) =>
      api.updateOrderStatus(id, next),
    onSuccess: (_res, vars) => {
      qc.invalidateQueries({ queryKey: ['orders'] });
      qc.invalidateQueries({ queryKey: ['order', vars.id] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    create.mutate({
      clientId: Number(form.get('clientId')),
      category: String(form.get('category')) as Category,
      description: String(form.get('description')).trim(),
      fabric: String(form.get('fabric') || '').trim(),
      totalPrice: Number(form.get('totalPrice')),
      deposit: Number(form.get('deposit') || 0),
      paymentMethod: String(form.get('paymentMethod') || 'especes') as PaymentMethod,
      deliveryDate: String(form.get('deliveryDate') || '') || null,
    });
  };

  return (
    <div className="page-enter px-5 py-7 md:px-10 md:py-10">
      <PageHeader
        eyebrow="Le fil des pièces"
        title="Commandes"
        description="Un état clair pour chaque vêtement, de la première mesure à la remise en main."
        action={
          <Button testId="button-open-add-order" onClick={() => setOpen(true)}>
            <Plus size={17} /> Nouvelle commande
          </Button>
        }
      />
      <SaveError
        error={
          (create.isError && errorMessage(create.error)) ||
          (updateStatus.isError && errorMessage(updateStatus.error)) ||
          ''
        }
      />
      <Notice message={notice} onDismiss={() => setNotice('')} />
      <div className="mb-6 flex flex-col gap-3 sm:flex-row">
        <div className="flex flex-1 items-center gap-3 rounded-xl border border-input bg-card px-3.5">
          <Search size={16} className="text-muted-foreground" />
          <Input
            testId="input-search-orders"
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Rechercher par client, pièce ou tissu"
            className="border-0 bg-transparent px-0 focus:ring-0"
          />
        </div>
        <Select
          testId="select-filter-status"
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          className="sm:max-w-[200px]"
        >
          <option value="">Tous les statuts</option>
          {statuses.map((value) => (
            <option key={value} value={value}>
              {statusLabels[value]}
            </option>
          ))}
        </Select>
        <Select
          testId="select-filter-category"
          value={category}
          onChange={(event) => setCategory(event.target.value)}
          className="sm:max-w-[160px]"
        >
          <option value="">Tous les genres</option>
          {categories.map((value) => (
            <option key={value} value={value}>
              {categoryLabel(value)}
            </option>
          ))}
        </Select>
      </div>
      {orders.isLoading ? (
        <LoadingRows count={4} />
      ) : orders.isError ? (
        <ErrorState onRetry={() => orders.refetch()} message={errorMessage(orders.error)} />
      ) : orders.data?.length ? (
        <div className="grid gap-3">
          {orders.data.map((order) => (
            <div
              key={order.id}
              data-testid={`row-order-${order.id}`}
              className="rounded-2xl border border-border bg-card p-4 transition hover:shadow-sm sm:p-5"
            >
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                <Link
                  href={`/orders/${order.id}`}
                  data-testid={`link-order-${order.id}`}
                  className="flex min-w-0 flex-1 items-center gap-3"
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-muted text-primary">
                    <PackageOpen size={19} />
                  </span>
                  <span className="min-w-0">
                    <span
                      data-testid={`text-order-client-${order.id}`}
                      className="block truncate font-semibold"
                    >
                      {order.clientName}
                    </span>
                    <span className="mt-1 block truncate text-xs text-muted-foreground">
                      {order.description} · {categoryLabel(order.category)}
                    </span>
                  </span>
                </Link>
                <div className="flex flex-wrap items-center gap-4 sm:justify-end">
                  <span className="hidden text-right sm:block">
                    <span className="block text-xs text-muted-foreground">Livraison</span>
                    <span className="text-sm font-semibold">{formatDate(order.deliveryDate)}</span>
                  </span>
                  <span className="text-right">
                    <span className="block text-xs text-muted-foreground">Reste</span>
                    <span
                      data-testid={`text-order-remaining-${order.id}`}
                      className="text-sm font-bold"
                    >
                      {formatMoney(order.remaining)}
                    </span>
                  </span>
                  <Select
                    testId={`select-order-status-${order.id}`}
                    value={order.status}
                    onChange={(event) =>
                      updateStatus.mutate({
                        id: order.id,
                        next: event.target.value as OrderStatus,
                      })
                    }
                    className="w-[155px]"
                  >
                    {statuses.map((value) => (
                      <option key={value} value={value}>
                        {statusLabels[value]}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={ClipboardList}
          title="Aucune commande dans cette vue"
          message="Modifiez vos filtres ou ajoutez la prochaine pièce à l’atelier."
          action={
            <Button testId="button-empty-add-order" onClick={() => setOpen(true)}>
              <Plus size={16} /> Ajouter une commande
            </Button>
          }
        />
      )}
      {open && (
        <Modal
          title="Nouvelle commande"
          description="Quelques détails pour donner un cap à la pièce."
          onClose={() => setOpen(false)}
        >
          <form onSubmit={submit} className="space-y-4">
            <Field label="Client">
              <Select required name="clientId" testId="select-order-client">
                <option value="">Choisir un client</option>
                {clients.data?.map((client) => (
                  <option key={client.id} value={client.id}>
                    {client.name}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Genre">
                <Select name="category" testId="select-order-category">
                  <option value="femme">Femme</option>
                  <option value="homme">Homme</option>
                </Select>
              </Field>
              <Field label="Livraison">
                <Input
                  name="deliveryDate"
                  type="date"
                  testId="input-order-delivery-date"
                />
              </Field>
            </div>
            <Field label="Pièce à réaliser">
              <Input
                required
                name="description"
                testId="input-order-description"
                placeholder="Ex. Veste croisée en lin"
              />
            </Field>
            <Field label="Tissu (facultatif)">
              <Input name="fabric" testId="input-order-fabric" placeholder="Ex. Lin ivoire" />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={`Prix total (${currency})`}>
                <Input
                  required
                  name="totalPrice"
                  type="number"
                  min="0"
                  step="1"
                  testId="input-order-total"
                  placeholder="0"
                />
              </Field>
              <Field label={`Acompte initial (${currency})`}>
                <Input
                  name="deposit"
                  type="number"
                  min="0"
                  step="1"
                  defaultValue="0"
                  testId="input-order-deposit"
                  placeholder="0"
                />
              </Field>
            </div>
            <Field label="Mode de paiement de l’acompte">
              <Select name="paymentMethod" testId="select-order-payment-method">
                {paymentMethods.map((m) => (
                  <option key={m} value={m}>
                    {paymentMethodLabels[m]}
                  </option>
                ))}
              </Select>
            </Field>
            <Button type="submit" testId="button-submit-order" disabled={create.isPending}>
              {create.isPending ? 'Création…' : 'Créer la commande'}
            </Button>
          </form>
        </Modal>
      )}
    </div>
  );
}

function OrderDetailPage() {
  const params = useParams<{ id: string }>();
  const [, setLocation] = useLocation();
  const { isAdmin, workshop } = useAppAuth();
  const currency = workshop?.currency || 'FCFA';
  const orderId = Number(params.id);
  const qc = useQueryClient();

  const order = useQuery({
    queryKey: ['order', orderId],
    queryFn: () => api.getOrder(orderId),
    enabled: Number.isFinite(orderId) && orderId > 0,
  });

  const [notice, setNotice] = useState('');
  const [editOpen, setEditOpen] = useState(false);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [confirmDeleteOrder, setConfirmDeleteOrder] = useState(false);
  const [paymentToDelete, setPaymentToDelete] = useState<number | null>(null);

  const invalidateAll = () => {
    qc.invalidateQueries({ queryKey: ['order', orderId] });
    qc.invalidateQueries({ queryKey: ['orders'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
    qc.invalidateQueries({ queryKey: ['client'] });
  };

  const updateStatus = useMutation({
    mutationFn: (next: OrderStatus) => api.updateOrderStatus(orderId, next),
    onSuccess: () => {
      invalidateAll();
      setNotice('Statut mis à jour.');
    },
  });

  const updateOrder = useMutation({
    mutationFn: (data: {
      category: Category;
      description: string;
      fabric: string | null;
      totalPrice: number;
      deliveryDate: string | null;
    }) => api.updateOrder(orderId, data),
    onSuccess: () => {
      invalidateAll();
      setEditOpen(false);
      setNotice('Commande mise à jour.');
    },
  });

  const removeOrder = useMutation({
    mutationFn: () => api.deleteOrder(orderId),
    onSuccess: () => {
      invalidateAll();
      setLocation('/orders');
    },
  });

  const addPayment = useMutation({
    mutationFn: (data: { amount: number; method: PaymentMethod; note?: string }) =>
      api.addPayment(orderId, data),
    onSuccess: () => {
      invalidateAll();
      setPaymentOpen(false);
      setPaymentAmount('');
      setNotice('Paiement enregistré et reste recalculé.');
    },
  });

  const removePayment = useMutation({
    mutationFn: (paymentId: number) => api.deletePayment(orderId, paymentId),
    onSuccess: () => {
      invalidateAll();
      setPaymentToDelete(null);
      setNotice('Paiement supprimé.');
    },
  });

  const regenerateTracking = useMutation({
    mutationFn: () => api.regenerateTrackingToken(orderId),
    onSuccess: () => {
      invalidateAll();
      setNotice('Nouveau lien de suivi généré. L’ancien lien est désactivé.');
    },
  });

  const trackingUrl = buildTrackingUrl(order.data?.trackingToken);
  const whatsappUrl = order.data
    ? buildWhatsAppUrl(
        order.data.clientPhone,
        buildClientStatusMessage({
          workshopName: workshop?.name || 'Atelier Couture',
          clientName: order.data.clientName,
          description: order.data.description,
          status: order.data.status,
          deliveryDate: order.data.deliveryDate,
          remaining: order.data.remaining,
          currency,
          trackingUrl,
        }),
      )
    : '';

  const copyTrackingLink = async () => {
    if (!trackingUrl) return;
    try {
      await navigator.clipboard.writeText(trackingUrl);
      setNotice('Lien de suivi copié dans le presse-papiers.');
    } catch {
      setNotice('Impossible de copier automatiquement. Ouvrez le lien pour le partager.');
    }
  };

  const submitEdit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    updateOrder.mutate({
      category: String(form.get('category')) as Category,
      description: String(form.get('description')).trim(),
      fabric: String(form.get('fabric') || '').trim() || null,
      totalPrice: Number(form.get('totalPrice')),
      deliveryDate: String(form.get('deliveryDate') || '') || null,
    });
  };

  const submitPayment = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    addPayment.mutate({
      amount: Number(paymentAmount),
      method: String(form.get('method')) as PaymentMethod,
      note: String(form.get('note') || '').trim() || undefined,
    });
  };

  const activeError =
    (updateStatus.isError && errorMessage(updateStatus.error)) ||
    (updateOrder.isError && errorMessage(updateOrder.error)) ||
    (removeOrder.isError && errorMessage(removeOrder.error)) ||
    (addPayment.isError && errorMessage(addPayment.error)) ||
    (removePayment.isError && errorMessage(removePayment.error)) ||
    (regenerateTracking.isError && errorMessage(regenerateTracking.error)) ||
    '';

  return (
    <div className="page-enter px-5 py-7 md:px-10 md:py-10">
      {order.isLoading ? (
        <LoadingRows count={4} />
      ) : order.isError || !order.data ? (
        <ErrorState onRetry={() => order.refetch()} message={errorMessage(order.error)} />
      ) : (
        <>
          <div className="mb-6 hidden border-b border-border pb-4 print:block">
            <p className="font-display text-2xl">
              {workshop?.name || 'Atelier Couture'} — Reçu de commande
            </p>
            {(workshop?.phone || workshop?.address) && (
              <p className="text-xs text-muted-foreground">
                {[workshop?.phone, workshop?.address].filter(Boolean).join(' · ')}
              </p>
            )}
            <p className="mt-1 text-xs text-muted-foreground">
              Commande #{order.data.id} · Édité le {formatDate(new Date().toISOString())}
            </p>
            {trackingUrl && (
              <p className="mt-1 text-[11px] text-muted-foreground">
                Suivi en ligne : {trackingUrl}
              </p>
            )}
          </div>
          <Link
            href="/orders"
            data-testid="link-back-orders"
            className="no-print mb-6 inline-flex items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-primary"
          >
            ← Retour aux commandes
          </Link>
          <div className="mb-7 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-accent">
                Commande #{order.data.id}
              </p>
              <h1
                data-testid="text-order-detail-title"
                className="mt-1 font-display text-4xl leading-tight"
              >
                {order.data.description}
              </h1>
              <p className="mt-2 text-sm text-muted-foreground">
                {order.data.clientName} · {categoryLabel(order.data.category)}
                {order.data.fabric ? ` · ${order.data.fabric}` : ''}
              </p>
            </div>
            <div className="no-print flex flex-wrap gap-2">
              <Button testId="button-edit-order" variant="ghost" onClick={() => setEditOpen(true)}>
                <Pencil size={15} /> Modifier
              </Button>
              <Button
                testId="button-print-receipt"
                variant="ghost"
                onClick={() => window.print()}
              >
                <Printer size={16} /> Reçu
              </Button>
              <Select
                testId="select-detail-status"
                value={order.data.status}
                onChange={(event) => updateStatus.mutate(event.target.value as OrderStatus)}
                className="w-[165px]"
              >
                {statuses.map((value) => (
                  <option key={value} value={value}>
                    {statusLabels[value]}
                  </option>
                ))}
              </Select>
              {isAdmin && (
                <Button
                  testId="button-delete-order"
                  variant="danger"
                  onClick={() => setConfirmDeleteOrder(true)}
                >
                  <Trash2 size={15} />
                </Button>
              )}
            </div>
          </div>
          <SaveError error={activeError} />
          <Notice message={notice} onDismiss={() => setNotice('')} />
          <div className="grid gap-7 lg:grid-cols-[1.2fr_.8fr]">
            <div className="space-y-7">
              <section className="print-card rounded-2xl border border-border bg-card p-5 sm:p-6">
                <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-accent">
                      Règlements
                    </p>
                    <h2 className="mt-1 font-display text-2xl">Historique des paiements</h2>
                  </div>
                  {order.data.remaining > 0 && (
                    <Button
                      testId="button-open-add-payment"
                      variant="soft"
                      onClick={() => {
                        setPaymentAmount(String(order.data.remaining));
                        setPaymentOpen(true);
                      }}
                    >
                      <Plus size={15} /> Enregistrer un paiement
                    </Button>
                  )}
                </div>
                {order.data.payments.length ? (
                  <div className="space-y-2.5">
                    {order.data.payments.map((payment) => (
                      <div
                        key={payment.id}
                        data-testid={`payment-row-${payment.id}`}
                        className="flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-background/60 px-4 py-3"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-bold">{formatMoney(payment.amount)}</p>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {paymentMethodLabels[payment.method] ?? payment.method} ·{' '}
                            {formatDate(payment.paidAt)}
                            {payment.note ? ` · ${payment.note}` : ''}
                          </p>
                        </div>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => setPaymentToDelete(payment.id)}
                            title="Supprimer ce paiement"
                            className="no-print text-muted-foreground transition hover:text-destructive"
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="rounded-xl bg-muted/60 p-4 text-sm text-muted-foreground">
                    Aucun paiement enregistré pour le moment.
                  </p>
                )}
              </section>
              <section className="print-card rounded-2xl border border-border bg-card p-5 sm:p-6">
                <div className="mb-6 flex items-start justify-between">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-accent">
                      Suivi de confection
                    </p>
                    <h2 className="mt-1 font-display text-2xl">Le chemin de la pièce</h2>
                  </div>
                  <StatusPill status={order.data.status} />
                </div>
                <div className="space-y-0">
                  {order.data.statusHistory.map((entry, index) => (
                    <div
                      key={entry.id}
                      data-testid={`status-history-${entry.id}`}
                      className="relative flex gap-4 pb-6 last:pb-0"
                    >
                      <div className="relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 border-card bg-secondary text-secondary-foreground">
                        {index === 0 ? (
                          <CheckCircle2 size={14} />
                        ) : (
                          <span className="h-2 w-2 rounded-full bg-primary/50" />
                        )}
                      </div>
                      {index < order.data.statusHistory.length - 1 && (
                        <span className="absolute left-[13px] top-7 h-full w-px bg-border" />
                      )}
                      <div>
                        <p className="text-sm font-semibold">{statusLabels[entry.status]}</p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {formatDate(entry.changedAt)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
              <section className="print-card rounded-2xl border border-border bg-card p-5 sm:p-6">
                <div className="mb-5 flex items-center justify-between">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-accent">
                      Référence de coupe
                    </p>
                    <h2 className="mt-1 font-display text-2xl">Mesures utilisées</h2>
                  </div>
                  <Ruler size={19} className="text-accent" />
                </div>
                {order.data.measurements.length ? (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {order.data.measurements.map((measurement) => (
                      <div
                        key={measurement.id}
                        data-testid={`order-measurement-${measurement.id}`}
                        className="rounded-xl bg-muted/60 p-4"
                      >
                        <p className="mb-3 text-xs font-bold">{formatDate(measurement.takenAt)}</p>
                        {Object.entries(measurement.values).map(([key, value]) => (
                          <div
                            key={key}
                            className="flex justify-between border-b border-border/60 py-1.5 text-xs last:border-0"
                          >
                            <span className="capitalize text-muted-foreground">
                              {key.replaceAll('_', ' ')}
                            </span>
                            <span className="font-semibold">{value}</span>
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="rounded-xl bg-muted/60 p-4 text-sm text-muted-foreground">
                    Aucune mesure liée à ce client.
                  </p>
                )}
              </section>
            </div>
            <aside className="space-y-7">
              <section className="rounded-2xl bg-primary p-6 text-primary-foreground">
                <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-primary-foreground/60">
                  Résumé paiement
                </p>
                <p data-testid="text-order-total-detail" className="mt-5 font-display text-4xl">
                  {formatMoney(order.data.totalPrice)}
                </p>
                <div className="mt-6 space-y-3 border-t border-primary-foreground/15 pt-4 text-sm">
                  <div className="flex justify-between">
                    <span className="text-primary-foreground/65">Total encaissé</span>
                    <span className="font-semibold">{formatMoney(order.data.deposit)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-primary-foreground/65">Reste à régler</span>
                    <span
                      data-testid="text-order-outstanding-detail"
                      className="font-semibold text-secondary"
                    >
                      {formatMoney(order.data.remaining)}
                    </span>
                  </div>
                </div>
              </section>
              <section className="rounded-2xl border border-border bg-card p-6">
                <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-accent">
                  Client
                </p>
                <h2 className="mt-2 font-display text-2xl">{order.data.clientName}</h2>
                <a
                  data-testid="link-order-client-phone"
                  href={`tel:${order.data.clientPhone}`}
                  className="mt-3 flex items-center gap-2 text-sm font-semibold text-primary"
                >
                  <Phone size={15} />
                  {order.data.clientPhone}
                </a>
                {order.data.clientNotes && (
                  <p className="mt-5 border-t border-border pt-4 text-sm leading-relaxed text-muted-foreground">
                    {order.data.clientNotes}
                  </p>
                )}
                <Link
                  href={`/clients/${order.data.clientId}`}
                  data-testid="link-order-client"
                  className="no-print mt-5 inline-flex items-center gap-2 text-sm font-bold text-primary"
                >
                  Voir la fiche client <ArrowRight size={14} />
                </Link>
              </section>
              <div className="rounded-2xl border border-secondary bg-secondary/30 p-5">
                <div className="flex items-center gap-2 text-sm font-bold">
                  <CalendarDays size={16} /> Livraison prévue
                </div>
                <p data-testid="text-order-delivery-detail" className="mt-2 font-display text-2xl">
                  {formatDate(order.data.deliveryDate)}
                </p>
              </div>
              <section className="no-print rounded-2xl border border-border bg-card p-5 sm:p-6">
                <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-accent">
                  Informer le client
                </p>
                <h2 className="mt-1 font-display text-2xl">WhatsApp & suivi public</h2>
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                  Envoyez l’état actuel de la commande et son lien de suivi privé sans que le
                  client ait besoin de créer de compte.
                </p>
                <div className="mt-4 flex flex-col gap-2.5">
                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="link-share-whatsapp"
                    className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#25D366] px-4 text-sm font-semibold text-[#0b3319] shadow-sm transition hover:opacity-95"
                  >
                    <MessageCircle size={17} /> Envoyer sur WhatsApp
                  </a>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={copyTrackingLink}
                      disabled={!trackingUrl}
                      data-testid="button-copy-tracking-link"
                      className="flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-border bg-background px-3 text-xs font-semibold text-foreground transition hover:bg-muted disabled:opacity-50"
                    >
                      <Copy size={14} /> Copier le lien
                    </button>
                    {trackingUrl && (
                      <a
                        href={trackingUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid="link-preview-tracking"
                        className="flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-border bg-background px-3 text-xs font-semibold text-foreground transition hover:bg-muted"
                      >
                        <ExternalLink size={14} /> Aperçu
                      </a>
                    )}
                  </div>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => regenerateTracking.mutate()}
                      disabled={regenerateTracking.isPending}
                      data-testid="button-regenerate-tracking"
                      className="mt-1 flex min-h-9 items-center justify-center gap-1.5 rounded-xl text-[11px] font-semibold text-muted-foreground transition hover:bg-muted hover:text-foreground disabled:opacity-50"
                    >
                      <RefreshCcw size={12} />
                      {regenerateTracking.isPending
                        ? 'Renouvellement…'
                        : 'Renouveler le lien (désactive l’ancien)'}
                    </button>
                  )}
                </div>
              </section>
            </aside>
          </div>
          {editOpen && (
            <Modal
              title="Modifier la commande"
              description="Le prix total ne peut pas être inférieur au montant déjà encaissé."
              onClose={() => setEditOpen(false)}
            >
              <form onSubmit={submitEdit} className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Genre">
                    <Select
                      name="category"
                      defaultValue={order.data.category}
                      testId="select-edit-order-category"
                    >
                      <option value="femme">Femme</option>
                      <option value="homme">Homme</option>
                    </Select>
                  </Field>
                  <Field label="Livraison">
                    <Input
                      name="deliveryDate"
                      type="date"
                      defaultValue={order.data.deliveryDate ?? ''}
                      testId="input-edit-order-date"
                    />
                  </Field>
                </div>
                <Field label="Pièce à réaliser">
                  <Input
                    required
                    name="description"
                    defaultValue={order.data.description}
                    testId="input-edit-order-description"
                  />
                </Field>
                <Field label="Tissu (facultatif)">
                  <Input
                    name="fabric"
                    defaultValue={order.data.fabric ?? ''}
                    testId="input-edit-order-fabric"
                  />
                </Field>
                <Field label={`Prix total (${currency})`}>
                  <Input
                    required
                    name="totalPrice"
                    type="number"
                    min={order.data.deposit}
                    step="1"
                    defaultValue={order.data.totalPrice}
                    testId="input-edit-order-total"
                  />
                </Field>
                <Button
                  type="submit"
                  testId="button-submit-edit-order"
                  disabled={updateOrder.isPending}
                >
                  {updateOrder.isPending ? 'Enregistrement…' : 'Enregistrer les modifications'}
                </Button>
              </form>
            </Modal>
          )}
          {paymentOpen && (
            <Modal
              title="Enregistrer un paiement"
              description={`Reste actuel : ${formatMoney(order.data.remaining)}`}
              onClose={() => setPaymentOpen(false)}
            >
              <form onSubmit={submitPayment} className="space-y-4">
                <Field label={`Montant (${currency})`}>
                  <Input
                    required
                    type="number"
                    min="1"
                    max={order.data.remaining}
                    step="1"
                    value={paymentAmount}
                    onChange={(event) => setPaymentAmount(event.target.value)}
                    testId="input-payment-amount"
                  />
                </Field>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setPaymentAmount(String(Math.max(1, Math.round(order.data!.remaining / 2))))
                    }
                    className="rounded-lg border border-border bg-muted/60 px-3 py-1.5 text-xs font-semibold hover:bg-muted"
                  >
                    Moitié
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentAmount(String(order.data!.remaining))}
                    className="rounded-lg border border-border bg-secondary/70 px-3 py-1.5 text-xs font-semibold hover:brightness-95"
                  >
                    Solder le reste
                  </button>
                </div>
                <Field label="Mode de paiement">
                  <Select name="method" testId="select-payment-method">
                    {paymentMethods.map((m) => (
                      <option key={m} value={m}>
                        {paymentMethodLabels[m]}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Note (facultatif)">
                  <Input
                    name="note"
                    testId="input-payment-note"
                    placeholder="Ex. Deuxième acompte, solde à la livraison…"
                  />
                </Field>
                <Button
                  type="submit"
                  testId="button-submit-payment"
                  disabled={addPayment.isPending}
                >
                  {addPayment.isPending ? 'Enregistrement…' : 'Valider le paiement'}
                </Button>
              </form>
            </Modal>
          )}
          {confirmDeleteOrder && (
            <ConfirmModal
              title="Supprimer cette commande ?"
              message={`La commande #${order.data.id} (${order.data.description}) et tout son historique de paiements seront supprimés définitivement.`}
              busy={removeOrder.isPending}
              onConfirm={() => removeOrder.mutate()}
              onClose={() => setConfirmDeleteOrder(false)}
            />
          )}
          {paymentToDelete !== null && (
            <ConfirmModal
              title="Supprimer ce paiement ?"
              message="Le reste à payer de la commande sera recalculé automatiquement."
              busy={removePayment.isPending}
              onConfirm={() => removePayment.mutate(paymentToDelete)}
              onClose={() => setPaymentToDelete(null)}
            />
          )}
        </>
      )}
    </div>
  );
}

function PortfolioPage() {
  const { isAdmin } = useAppAuth();
  const [category, setCategory] = useState('');
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'upload' | 'url'>('upload');
  const [previewDataUrl, setPreviewDataUrl] = useState('');
  const [fileError, setFileError] = useState('');
  const [compressing, setCompressing] = useState(false);
  const [notice, setNotice] = useState('');
  const [itemToDelete, setItemToDelete] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const qc = useQueryClient();

  const portfolio = useQuery({
    queryKey: ['portfolio', category],
    queryFn: () => api.listPortfolio(category),
  });

  const create = useMutation({
    mutationFn: api.createPortfolioItem,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['portfolio'] });
      setOpen(false);
      setPreviewDataUrl('');
      setFileError('');
      setNotice('Modèle ajouté au portfolio.');
    },
  });

  const remove = useMutation({
    mutationFn: api.deletePortfolioItem,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['portfolio'] });
      setItemToDelete(null);
      setNotice('Modèle retiré du portfolio.');
    },
  });

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setFileError('');
    setCompressing(true);
    try {
      const dataUrl = await compressImageFile(file);
      setPreviewDataUrl(dataUrl);
    } catch (err) {
      setFileError(errorMessage(err));
      setPreviewDataUrl('');
    } finally {
      setCompressing(false);
    }
  };

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const imageUrl =
      mode === 'upload' ? previewDataUrl : String(form.get('imageUrl') || '').trim();
    if (!imageUrl) {
      setFileError(mode === 'upload' ? 'Sélectionnez une photo à importer.' : 'Saisissez une URL d’image.');
      return;
    }
    create.mutate({
      title: String(form.get('title')).trim(),
      category: String(form.get('category')) as Category,
      imageUrl,
    });
  };

  return (
    <div className="page-enter px-5 py-7 md:px-10 md:py-10">
      <PageHeader
        eyebrow="Le savoir-faire en images"
        title="Portfolio"
        description="Gardez sous les yeux les silhouettes et les détails qui racontent votre atelier."
        action={
          <Button
            testId="button-open-add-portfolio"
            onClick={() => {
              setFileError('');
              setPreviewDataUrl('');
              setOpen(true);
            }}
          >
            <Plus size={17} /> Ajouter un modèle
          </Button>
        }
      />
      <SaveError
        error={
          (create.isError && errorMessage(create.error)) ||
          (remove.isError && errorMessage(remove.error)) ||
          ''
        }
      />
      <Notice message={notice} onDismiss={() => setNotice('')} />
      <div className="mb-6 flex gap-2">
        <button
          type="button"
          onClick={() => setCategory('')}
          data-testid="button-filter-portfolio-all"
          className={`rounded-full px-4 py-2 text-xs font-bold transition ${
            !category
              ? 'bg-primary text-primary-foreground'
              : 'border border-border bg-card text-muted-foreground'
          }`}
        >
          Tout
        </button>
        {categories.map((value) => (
          <button
            type="button"
            key={value}
            onClick={() => setCategory(value)}
            data-testid={`button-filter-portfolio-${value}`}
            className={`rounded-full px-4 py-2 text-xs font-bold transition ${
              category === value
                ? 'bg-primary text-primary-foreground'
                : 'border border-border bg-card text-muted-foreground'
            }`}
          >
            {categoryLabel(value)}
          </button>
        ))}
      </div>
      {portfolio.isLoading ? (
        <LoadingRows count={3} />
      ) : portfolio.isError ? (
        <ErrorState onRetry={() => portfolio.refetch()} message={errorMessage(portfolio.error)} />
      ) : portfolio.data?.length ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {portfolio.data.map((item) => (
            <article
              key={item.id}
              data-testid={`card-portfolio-${item.id}`}
              className="group overflow-hidden rounded-2xl border border-border bg-card"
            >
              <div className="relative aspect-[4/5] overflow-hidden bg-muted">
                {item.imageUrl && isSafeImageUrl(item.imageUrl) ? (
                  <img
                    src={item.imageUrl}
                    alt={item.title}
                    className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-accent">
                    <Scissors size={32} strokeWidth={1.2} />
                  </div>
                )}
                <span className="absolute left-3 top-3 rounded-full bg-card/90 px-2.5 py-1 text-[10px] font-bold">
                  {categoryLabel(item.category)}
                </span>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => setItemToDelete(item.id)}
                    title="Supprimer ce modèle"
                    className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full bg-card/90 text-destructive opacity-90 shadow-sm transition hover:bg-card"
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
              <div className="p-3.5">
                <h2
                  data-testid={`text-portfolio-title-${item.id}`}
                  className="truncate text-sm font-bold"
                >
                  {item.title}
                </h2>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {formatDate(item.createdAt)}
                </p>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={Images}
          title="La galerie commence ici"
          message="Ajoutez les pièces dont vous êtes fier pour créer une mémoire visuelle de l’atelier."
          action={
            <Button testId="button-empty-add-portfolio" onClick={() => setOpen(true)}>
              <Plus size={16} /> Ajouter un modèle
            </Button>
          }
        />
      )}
      {open && (
        <Modal
          title="Ajouter au portfolio"
          description="Importez une photo depuis votre appareil ou collez un lien d’image."
          onClose={() => setOpen(false)}
        >
          <form onSubmit={submit} className="space-y-4">
            <Field label="Nom du modèle">
              <Input
                required
                name="title"
                testId="input-portfolio-title"
                placeholder="Ex. Veste Alba"
              />
            </Field>
            <Field label="Catégorie">
              <Select name="category" testId="select-portfolio-category">
                <option value="femme">Femme</option>
                <option value="homme">Homme</option>
              </Select>
            </Field>
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-muted/60 p-1">
              <button
                type="button"
                onClick={() => {
                  setMode('upload');
                  setFileError('');
                }}
                className={`flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-bold transition ${
                  mode === 'upload'
                    ? 'bg-card text-foreground shadow-sm'
                    : 'text-muted-foreground'
                }`}
              >
                <ImagePlus size={14} /> Importer un fichier
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('url');
                  setFileError('');
                }}
                className={`flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-bold transition ${
                  mode === 'url' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground'
                }`}
              >
                <Link2 size={14} /> Lien d’image
              </button>
            </div>
            {mode === 'upload' ? (
              <div className="space-y-3">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  data-testid="button-pick-portfolio-file"
                  className="flex w-full flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-input bg-background px-4 py-6 text-center transition hover:border-primary/40"
                >
                  <ImagePlus size={24} className="text-accent" />
                  <span className="text-xs font-semibold">
                    {compressing
                      ? 'Compression en cours…'
                      : previewDataUrl
                        ? 'Changer de photo'
                        : 'Choisir une image (PNG, JPG, WebP)'}
                  </span>
                </button>
                {previewDataUrl && (
                  <div className="overflow-hidden rounded-xl border border-border">
                    <img
                      src={previewDataUrl}
                      alt="Aperçu"
                      className="max-h-52 w-full object-cover"
                    />
                  </div>
                )}
              </div>
            ) : (
              <Field label="Adresse de l’image">
                <Input
                  required={mode === 'url'}
                  name="imageUrl"
                  type="url"
                  testId="input-portfolio-image-url"
                  placeholder="https://…"
                />
              </Field>
            )}
            {fileError && <p className="text-xs font-semibold text-destructive">{fileError}</p>}
            <Button
              type="submit"
              testId="button-submit-portfolio"
              disabled={create.isPending || compressing}
            >
              {create.isPending ? 'Ajout…' : 'Ajouter au portfolio'}
            </Button>
          </form>
        </Modal>
      )}
      {itemToDelete !== null && (
        <ConfirmModal
          title="Retirer ce modèle ?"
          message="Ce modèle sera supprimé définitivement du portfolio."
          busy={remove.isPending}
          onConfirm={() => remove.mutate(itemToDelete)}
          onClose={() => setItemToDelete(null)}
        />
      )}
    </div>
  );
}

function TeamPage() {
  const { appUser, workshop, isAdmin, updateWorkshopState } = useAppAuth();
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const [userToDelete, setUserToDelete] = useState<AppUser | null>(null);
  const [wsName, setWsName] = useState(workshop?.name || '');
  const [wsPhone, setWsPhone] = useState(workshop?.phone || '');
  const [wsAddress, setWsAddress] = useState(workshop?.address || '');
  const [wsCurrency, setWsCurrency] = useState<CurrencyCode>(
    (workshop?.currency as CurrencyCode) || 'FCFA',
  );
  const qc = useQueryClient();

  const users = useQuery({ queryKey: ['users'], queryFn: api.listUsers });
  const workshopInfo = useQuery({ queryKey: ['workshop'], queryFn: api.getWorkshop });

  useEffect(() => {
    if (workshopInfo.data?.workshop) {
      const w = workshopInfo.data.workshop;
      setWsName(w.name);
      setWsPhone(w.phone || '');
      setWsAddress(w.address || '');
      setWsCurrency((w.currency as CurrencyCode) || 'FCFA');
    }
  }, [workshopInfo.data]);

  const saveWorkshop = useMutation({
    mutationFn: api.updateWorkshop,
    onSuccess: (updated) => {
      updateWorkshopState(updated);
      qc.invalidateQueries({ queryKey: ['workshop'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      setNotice('Informations de l’atelier mises à jour.');
    },
  });

  const invite = useMutation({
    mutationFn: api.inviteUser,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['users'] });
      qc.invalidateQueries({ queryKey: ['workshop'] });
      setOpen(false);
      setNotice('Membre invité. Il accèdera à cet atelier dès sa connexion Google.');
    },
  });

  const changeRole = useMutation({
    mutationFn: ({ id, role }: { id: number; role: UserRole }) => api.updateUser(id, { role }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['users'] });
      setNotice('Rôle mis à jour.');
    },
  });

  const remove = useMutation({
    mutationFn: api.deleteUser,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['users'] });
      qc.invalidateQueries({ queryKey: ['workshop'] });
      setUserToDelete(null);
      setNotice('Membre retiré de l’équipe.');
    },
  });

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    invite.mutate({
      name: String(form.get('name')).trim(),
      email: String(form.get('email')).trim(),
      role: String(form.get('role')) as UserRole,
    });
  };

  const submitWorkshop = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    saveWorkshop.mutate({
      name: wsName.trim(),
      phone: wsPhone.trim() || null,
      address: wsAddress.trim() || null,
      currency: wsCurrency,
    });
  };

  return (
    <div className="page-enter px-5 py-7 md:px-10 md:py-10">
      <PageHeader
        eyebrow="Paramètres & accès"
        title="Atelier & Équipe"
        description="Gérez l’identité de votre atelier, votre devise et les personnes invitées."
        action={
          isAdmin ? (
            <Button testId="button-open-add-user" onClick={() => setOpen(true)}>
              <Plus size={17} /> Inviter un membre
            </Button>
          ) : undefined
        }
      />
      <SaveError
        error={
          (saveWorkshop.isError && errorMessage(saveWorkshop.error)) ||
          (invite.isError && errorMessage(invite.error)) ||
          (changeRole.isError && errorMessage(changeRole.error)) ||
          (remove.isError && errorMessage(remove.error)) ||
          ''
        }
      />
      <Notice message={notice} onDismiss={() => setNotice('')} />

      <div className="mb-6 grid gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-border bg-card p-5 sm:p-7 lg:col-span-2">
          <div className="mb-5 flex items-center justify-between gap-3 border-b border-border pb-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-secondary">
                <Scissors size={18} />
              </div>
              <div>
                <p className="font-display text-2xl">Profil de l’atelier</p>
                <p className="text-xs text-muted-foreground">
                  Ces informations apparaissent sur vos reçus imprimés.
                </p>
              </div>
            </div>
            <span className="rounded-full bg-secondary px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-secondary-foreground">
              {planLabels[workshopInfo.data?.workshop.plan ?? workshop?.plan ?? 'essai']}
            </span>
          </div>
          {isAdmin ? (
            <form onSubmit={submitWorkshop} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Nom de l’atelier">
                  <Input
                    required
                    minLength={2}
                    value={wsName}
                    onChange={(event) => setWsName(event.target.value)}
                    testId="input-workshop-name"
                  />
                </Field>
                <Field label="Devise">
                  <Select
                    value={wsCurrency}
                    onChange={(event) => setWsCurrency(event.target.value as CurrencyCode)}
                    testId="select-workshop-currency"
                  >
                    {currencyOptions.map((item) => (
                      <option key={item.value} value={item.value}>
                        {item.label}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Téléphone">
                  <Input
                    value={wsPhone}
                    onChange={(event) => setWsPhone(event.target.value)}
                    testId="input-workshop-phone"
                    placeholder="+221 77 000 00 00"
                  />
                </Field>
                <Field label="Adresse">
                  <Input
                    value={wsAddress}
                    onChange={(event) => setWsAddress(event.target.value)}
                    testId="input-workshop-address"
                    placeholder="Ville, quartier"
                  />
                </Field>
              </div>
              <Button
                type="submit"
                testId="button-save-workshop"
                disabled={saveWorkshop.isPending}
              >
                {saveWorkshop.isPending ? 'Enregistrement…' : 'Enregistrer l’atelier'}
              </Button>
            </form>
          ) : (
            <dl className="grid gap-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs font-semibold text-muted-foreground">Nom</dt>
                <dd className="mt-1 font-semibold">{workshop?.name}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-muted-foreground">Devise</dt>
                <dd className="mt-1 font-semibold">{workshop?.currency}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-muted-foreground">Téléphone</dt>
                <dd className="mt-1">{workshop?.phone || 'Non renseigné'}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-muted-foreground">Adresse</dt>
                <dd className="mt-1">{workshop?.address || 'Non renseignée'}</dd>
              </div>
            </dl>
          )}
        </div>
        <div className="rounded-2xl border border-border bg-card p-5 sm:p-7">
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-accent">
            Utilisation de l’espace
          </p>
          <p className="mt-1 font-display text-2xl">
            {planLabels[workshopInfo.data?.workshop.plan ?? workshop?.plan ?? 'essai']}
          </p>
          <div className="mt-5 space-y-3">
            <div className="flex items-center justify-between rounded-xl bg-muted/60 px-4 py-3 text-sm">
              <span className="text-muted-foreground">Clients</span>
              <span className="font-bold">{workshopInfo.data?.stats.clientsCount ?? '—'}</span>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-muted/60 px-4 py-3 text-sm">
              <span className="text-muted-foreground">Commandes</span>
              <span className="font-bold">{workshopInfo.data?.stats.ordersCount ?? '—'}</span>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-muted/60 px-4 py-3 text-sm">
              <span className="text-muted-foreground">Membres</span>
              <span className="font-bold">{workshopInfo.data?.stats.teamCount ?? '—'}</span>
            </div>
          </div>
          <p className="mt-4 text-[11px] leading-relaxed text-muted-foreground">
            Accès strictement sur invitation : seuls les comptes ajoutés ici peuvent ouvrir cet
            atelier.
          </p>
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-card p-5 sm:p-7">
        <div className="mb-6 flex items-center gap-3 border-b border-border pb-5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-secondary">
            <Users size={19} />
          </div>
          <div>
            <p className="font-display text-2xl">L’équipe de l’atelier</p>
            <p className="text-xs text-muted-foreground">
              {isAdmin
                ? 'Seuls les responsables peuvent inviter, modifier les rôles ou supprimer des données.'
                : 'Les rôles visibles, les responsabilités claires.'}
            </p>
          </div>
        </div>
        {users.isLoading ? (
          <LoadingRows count={3} />
        ) : users.isError ? (
          <ErrorState onRetry={() => users.refetch()} message={errorMessage(users.error)} />
        ) : users.data?.length ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {users.data.map((member) => (
              <div
                key={member.id}
                data-testid={`card-user-${member.id}`}
                className="flex flex-col gap-4 rounded-2xl border border-border/70 p-4 sm:flex-row sm:items-center"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-muted font-display text-lg text-primary">
                    {initials(member.name)}
                  </span>
                  <div className="min-w-0">
                    <p
                      data-testid={`text-user-name-${member.id}`}
                      className="truncate font-semibold"
                    >
                      {member.name}
                      {member.id === appUser?.id && (
                        <span className="ml-2 text-[10px] font-bold uppercase tracking-wider text-accent">
                          Vous
                        </span>
                      )}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-muted-foreground">
                      <Mail size={12} /> {member.email}
                    </p>
                    {member.pending && (
                      <p className="mt-1 text-[11px] font-semibold text-accent">
                        En attente de première connexion
                      </p>
                    )}
                  </div>
                </div>
                {isAdmin && member.id !== appUser?.id ? (
                  <div className="flex items-center gap-2">
                    <Select
                      testId={`select-user-role-${member.id}`}
                      value={member.role}
                      onChange={(event) =>
                        changeRole.mutate({
                          id: member.id,
                          role: event.target.value as UserRole,
                        })
                      }
                      className="w-[140px]"
                    >
                      <option value="employe">Employé</option>
                      <option value="admin">Responsable</option>
                    </Select>
                    <button
                      type="button"
                      onClick={() => setUserToDelete(member)}
                      title="Retirer ce membre"
                      className="flex h-10 w-10 items-center justify-center rounded-xl border border-destructive/20 text-destructive transition hover:bg-destructive/10"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                    <UserRound size={15} className="text-accent" />
                    <span data-testid={`text-user-role-${member.id}`}>
                      {roleLabel(member.role)}
                    </span>
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={Users}
            title="Équipe à venir"
            message="Les membres de l’atelier apparaîtront ici."
          />
        )}
      </div>
      {open && (
        <Modal
          title="Ajouter un membre"
          description="Pré-assignez un rôle avant sa première connexion Google."
          onClose={() => setOpen(false)}
        >
          <form onSubmit={submit} className="space-y-4">
            <Field label="Nom complet">
              <Input
                required
                name="name"
                testId="input-user-name"
                placeholder="Ex. Aminata Diallo"
              />
            </Field>
            <Field label="Adresse e-mail Google">
              <Input
                required
                name="email"
                type="email"
                testId="input-user-email"
                placeholder="aminata@atelier.com"
              />
            </Field>
            <Field label="Rôle">
              <Select name="role" testId="select-user-role">
                <option value="employe">Employé</option>
                <option value="admin">Responsable d’atelier</option>
              </Select>
            </Field>
            <Button type="submit" testId="button-submit-user" disabled={invite.isPending}>
              {invite.isPending ? 'Ajout…' : 'Ajouter à l’équipe'}
            </Button>
          </form>
        </Modal>
      )}
      {userToDelete && (
        <ConfirmModal
          title="Retirer ce membre ?"
          message={`${userToDelete.name} (${userToDelete.email}) sera retiré de la liste des membres de l’atelier.`}
          confirmLabel="Retirer"
          busy={remove.isPending}
          onConfirm={() => remove.mutate(userToDelete.id)}
          onClose={() => setUserToDelete(null)}
        />
      )}
    </div>
  );
}

function AuthenticatedApp() {
  const [location] = useLocation();
  const { firebaseUser, appUser, workshop, onboarding, loading, authError } = useAppAuth();

  if (loading) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-background">
        <div className="flex items-center gap-3 text-sm font-semibold text-muted-foreground">
          <Scissors className="animate-pulse text-primary" size={22} />
          <span>Ouverture de l’espace…</span>
        </div>
      </div>
    );
  }

  if (!firebaseUser) {
    return <LoginScreen initialError={authError} />;
  }

  if (onboarding) {
    return <OnboardingScreen />;
  }

  if (!appUser || !workshop) {
    return <LoginScreen initialError={authError} />;
  }

  return (
    <Shell>
      <ErrorBoundary resetKey={location}>
        <Switch>
          <Route path="/" component={DashboardPage} />
          <Route path="/clients" component={ClientsPage} />
          <Route path="/clients/:id" component={ClientDetailPage} />
          <Route path="/orders" component={OrdersPage} />
          <Route path="/orders/:id" component={OrderDetailPage} />
          <Route path="/portfolio" component={PortfolioPage} />
          <Route path="/team" component={TeamPage} />
          <Route component={NotFound} />
        </Switch>
      </ErrorBoundary>
    </Shell>
  );
}

function PublicTrackingPage() {
  const params = useParams<{ token: string }>();
  const token = params.token || '';
  const tracking = useQuery({
    queryKey: ['public-tracking', token],
    queryFn: () => getPublicTracking(token),
    enabled: token.length >= 20,
    retry: false,
  });

  if (tracking.isLoading) {
    return (
      <div className="paper-grid flex min-h-[100dvh] items-center justify-center bg-background px-5">
        <div className="flex items-center gap-3 text-sm font-semibold text-muted-foreground">
          <Scissors className="animate-pulse text-primary" size={22} />
          <span>Chargement de votre commande…</span>
        </div>
      </div>
    );
  }

  if (tracking.isError || !tracking.data) {
    return (
      <div className="paper-grid flex min-h-[100dvh] items-center justify-center bg-background px-5 py-10">
        <div className="w-full max-w-md rounded-[28px] border border-border bg-card p-8 text-center shadow-lg">
          <span className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
            <CircleAlert size={22} />
          </span>
          <h1 className="font-display text-2xl text-foreground">Lien de suivi introuvable</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Ce lien est peut-être incorrect ou a été renouvelé par votre atelier. Demandez-leur un
            nouveau lien de suivi.
          </p>
        </div>
      </div>
    );
  }

  const { workshop, order, statusHistory } = tracking.data;
  const activeStep = statuses.indexOf(order.status);
  const workshopWaUrl = workshop.phone
    ? buildWhatsAppUrl(
        workshop.phone,
        `Bonjour ${workshop.name}, j’ai une question concernant ma commande #${order.id} (${order.description}).`,
      )
    : '';

  return (
    <div className="paper-grid min-h-[100dvh] bg-background px-4 py-8 sm:px-6 sm:py-12">
      <div className="mx-auto max-w-2xl space-y-5">
        <header className="rounded-[28px] border border-border bg-card p-6 shadow-sm sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-sm">
                <Scissors size={21} strokeWidth={1.8} />
              </span>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-accent">
                  Suivi de commande
                </p>
                <p className="font-display text-2xl leading-tight text-foreground sm:text-3xl">
                  {workshop.name}
                </p>
                {workshop.address && (
                  <p className="mt-0.5 text-xs text-muted-foreground">{workshop.address}</p>
                )}
              </div>
            </div>
            <StatusPill status={order.status} />
          </div>
          <div className="mt-6 border-t border-border pt-5">
            <p className="text-[11px] font-semibold text-muted-foreground">
              Commande #{order.id} · {order.clientName}
            </p>
            <h1
              data-testid="text-public-order-title"
              className="mt-1 font-display text-3xl leading-tight text-foreground"
            >
              {order.description}
            </h1>
            <p className="mt-1.5 text-sm text-muted-foreground">
              {categoryLabel(order.category)}
              {order.fabric ? ` · ${order.fabric}` : ''}
              {' · '}
              Livraison prévue : <strong className="text-foreground">{formatDate(order.deliveryDate)}</strong>
            </p>
          </div>
        </header>

        <section className="rounded-[28px] border border-border bg-card p-6 shadow-sm sm:p-8">
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-accent">
            Avancement de la confection
          </p>
          <ol className="mt-5 space-y-3">
            {statuses.map((step, index) => {
              const done = index <= activeStep;
              const current = index === activeStep;
              return (
                <li
                  key={step}
                  className={`flex items-center gap-3.5 rounded-2xl border px-4 py-3 ${
                    current
                      ? 'border-primary/40 bg-primary/5'
                      : done
                        ? 'border-border/70 bg-muted/40'
                        : 'border-border/40 opacity-55'
                  }`}
                >
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                      done
                        ? 'bg-primary text-primary-foreground'
                        : 'border border-border bg-background text-muted-foreground'
                    }`}
                  >
                    {done ? <CheckCircle2 size={15} /> : index + 1}
                  </span>
                  <span className={`text-sm ${current ? 'font-bold text-foreground' : 'font-medium'}`}>
                    {statusLabels[step]}
                  </span>
                  {current && (
                    <span className="ml-auto text-[10px] font-bold uppercase tracking-wider text-accent">
                      En cours
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        </section>

        <section className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-[24px] border border-border bg-card p-6 shadow-sm">
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-accent">
              Situation de paiement
            </p>
            <div className="mt-4 space-y-2.5 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Total</span>
                <span className="font-semibold">{formatMoney(order.totalPrice, workshop.currency)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Déjà payé</span>
                <span className="font-semibold">{formatMoney(order.deposit, workshop.currency)}</span>
              </div>
              <div className="flex justify-between border-t border-border pt-2.5 text-base font-bold">
                <span>Reste à payer</span>
                <span className={order.remaining === 0 ? 'text-[#3f5d45]' : 'text-foreground'}>
                  {order.remaining === 0
                    ? 'Soldé ✓'
                    : formatMoney(order.remaining, workshop.currency)}
                </span>
              </div>
            </div>
          </div>

          <div className="rounded-[24px] border border-border bg-card p-6 shadow-sm">
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-accent">
              Contacter l’atelier
            </p>
            <p className="mt-2 font-display text-xl text-foreground">{workshop.name}</p>
            {workshop.phone ? (
              <div className="mt-4 flex flex-col gap-2.5">
                <a
                  href={`tel:${workshop.phone}`}
                  className="flex min-h-10 items-center justify-center gap-2 rounded-xl border border-border bg-background px-4 text-xs font-semibold text-foreground transition hover:bg-muted"
                >
                  <Phone size={14} /> Appeler ({workshop.phone})
                </a>
                {workshopWaUrl && (
                  <a
                    href={workshopWaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-h-10 items-center justify-center gap-2 rounded-xl bg-[#25D366] px-4 text-xs font-semibold text-[#0b3319] transition hover:opacity-95"
                  >
                    <MessageCircle size={15} /> Écrire sur WhatsApp
                  </a>
                )}
              </div>
            ) : (
              <p className="mt-3 text-xs text-muted-foreground">
                Numéro de contact non renseigné par l’atelier.
              </p>
            )}
          </div>
        </section>

        {statusHistory.length > 0 && (
          <section className="rounded-[24px] border border-border bg-card p-6 shadow-sm">
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-accent">
              Historique des étapes
            </p>
            <ul className="mt-4 space-y-2.5 text-sm">
              {statusHistory.map((item, idx) => (
                <li
                  key={`${item.status}-${item.changedAt}-${idx}`}
                  className="flex items-center justify-between border-b border-border/50 pb-2 last:border-0 last:pb-0"
                >
                  <span className="font-medium">{statusLabels[item.status] ?? item.status}</span>
                  <span className="text-xs text-muted-foreground">{formatDate(item.changedAt)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}>
        <Switch>
          <Route path="/suivi/:token" component={PublicTrackingPage} />
          <Route>
            <AuthProvider>
              <AuthenticatedApp />
            </AuthProvider>
          </Route>
        </Switch>
      </WouterRouter>
      <Toaster />
    </QueryClientProvider>
  );
}

export default App;