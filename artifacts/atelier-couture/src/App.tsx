import { type ReactNode, useState } from 'react';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  CircleAlert,
  ClipboardList,
  Images,
  LayoutDashboard,
  Menu,
  PackageOpen,
  Phone,
  Plus,
  Printer,
  RefreshCcw,
  Ruler,
  Scissors,
  Search,
  Sparkles,
  UserRound,
  UserRoundCog,
  Users,
  WalletCards,
  X,
} from 'lucide-react';
import {
  getGetClientQueryKey,
  getGetDashboardQueryKey,
  getGetOrderQueryKey,
  getHealthCheckQueryKey,
  getListClientsQueryKey,
  getListOrdersQueryKey,
  getListPortfolioQueryKey,
  getListUsersQueryKey,
  useCreateClient,
  useCreateMeasurement,
  useCreateOrder,
  useCreatePortfolioItem,
  useGetClient,
  useGetDashboard,
  useGetOrder,
  useHealthCheck,
  useListClients,
  useListOrders,
  useListPortfolio,
  useListUsers,
  useUpdateOrderStatus,
} from '@workspace/api-client-react';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import NotFound from '@/pages/not-found';
import { Link, Route, Router as WouterRouter, Switch, useLocation, useParams } from 'wouter';
import './index.css';

const queryClient = new QueryClient();
const statuses = ['mesure_prise', 'tissu_achete', 'en_couture', 'essayage', 'pret', 'livre'] as const;
const categories = ['femme', 'homme'] as const;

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

function formatDate(value?: string | null) {
  if (!value) return 'À définir';
  return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(value));
}
function formatMoney(value?: number | null) {
  return `${new Intl.NumberFormat('fr-FR').format(value ?? 0)} FCFA`;
}
function categoryLabel(value?: string) {
  return value === 'homme' ? 'Homme' : 'Femme';
}
function initials(name = '') {
  return name.split(' ').map((part) => part[0]).join('').slice(0, 2).toUpperCase() || 'AC';
}

function StatusPill({ status }: { status: string }) {
  return <span data-testid={`status-pill-${status}`} className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold tracking-wide ${statusColors[status] ?? 'bg-muted text-muted-foreground'}`}>{statusLabels[status] ?? status}</span>;
}

function Shell({ children }: { children: ReactNode }) {
  const [location] = useLocation();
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
          <span className="flex h-10 w-10 items-center justify-center rounded-[13px] bg-sidebar-primary text-sidebar-primary-foreground"><Scissors size={20} strokeWidth={1.8} /></span>
          <span><span className="block font-display text-[22px] leading-none">Atelier</span><span className="mt-1 block text-[10px] font-semibold uppercase tracking-[0.24em] text-sidebar-foreground/60">Couture</span></span>
        </Link>
        <p className="mb-3 px-3 text-[10px] font-bold uppercase tracking-[0.2em] text-sidebar-foreground/40">Espace de travail</p>
        <nav className="space-y-1.5" aria-label="Navigation principale">
          {links.map(({ href, label, icon: Icon }) => {
            const active = href === '/' ? location === '/' : location.startsWith(href);
            return <Link key={href} href={href} data-testid={`link-nav-${label.toLowerCase().replaceAll(' ', '-')}`} className={`group flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium transition-all ${active ? 'bg-sidebar-primary text-sidebar-primary-foreground shadow-sm' : 'text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'}`}><Icon size={18} strokeWidth={1.8} /><span>{label}</span></Link>;
          })}
        </nav>
        <div className="mt-auto rounded-2xl border border-sidebar-border bg-sidebar-accent/60 p-4">
          <div className="mb-3 flex h-8 w-8 items-center justify-center rounded-full bg-sidebar-primary/20 text-sidebar-primary"><Sparkles size={15} /></div>
          <p className="text-xs font-semibold text-sidebar-foreground">Une journée bien tenue.</p>
          <p className="mt-1 text-[11px] leading-relaxed text-sidebar-foreground/55">Les détails d’aujourd’hui rendent les livraisons sereines.</p>
        </div>
      </aside>
      <header className="no-print sticky top-0 z-20 flex h-[68px] items-center justify-between border-b border-border/70 bg-background/90 px-5 backdrop-blur-md md:hidden">
        <Link href="/" data-testid="link-mobile-brand" className="flex items-center gap-2.5"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-primary-foreground"><Scissors size={17} /></span><span className="font-display text-xl">Atelier Couture</span></Link>
        <button type="button" data-testid="button-mobile-menu" className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-card text-foreground"><Menu size={19} /></button>
      </header>
      <main className="content-offset min-h-[100dvh] pb-24 md:pb-10">{children}</main>
      <nav className="no-print fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-border bg-card/95 px-2 py-2 backdrop-blur-lg md:hidden" aria-label="Navigation mobile">
        {links.map(({ href, label, icon: Icon }) => {
          const active = href === '/' ? location === '/' : location.startsWith(href);
          return <Link key={href} href={href} data-testid={`link-mobile-nav-${label.toLowerCase().replaceAll(' ', '-')}`} className={`flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-[10px] font-semibold ${active ? 'bg-secondary text-secondary-foreground' : 'text-muted-foreground'}`}><Icon size={18} strokeWidth={active ? 2.4 : 1.8} /><span>{label === 'Vue d’ensemble' ? 'Accueil' : label}</span></Link>;
        })}
      </nav>
    </div>
  );
}

function PageHeader({ eyebrow, title, description, action }: { eyebrow: string; title: string; description?: string; action?: ReactNode }) {
  return <div className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div><p className="mb-2 text-[10px] font-bold uppercase tracking-[0.22em] text-accent">{eyebrow}</p><h1 className="font-display text-4xl leading-[1.05] tracking-[-0.02em] text-foreground md:text-[46px]">{title}</h1>{description && <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">{description}</p>}</div>{action}</div>;
}

function Button({ children, onClick, type = 'button', variant = 'primary', testId, disabled }: { children: ReactNode; onClick?: () => void; type?: 'button' | 'submit'; variant?: 'primary' | 'soft' | 'ghost'; testId: string; disabled?: boolean }) {
  const styles = { primary: 'bg-primary text-primary-foreground shadow-sm hover:translate-y-[-1px]', soft: 'bg-secondary text-secondary-foreground hover:brightness-95', ghost: 'border border-border bg-card text-foreground hover:bg-muted' };
  return <button type={type} onClick={onClick} disabled={disabled} data-testid={testId} className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-50 ${styles[variant]}`}>{children}</button>;
}

function Modal({ title, description, children, onClose }: { title: string; description?: string; children: ReactNode; onClose: () => void }) {
  return <div className="fixed inset-0 z-50 flex items-end justify-center bg-primary/30 p-0 backdrop-blur-sm sm:items-center sm:p-5" role="dialog" aria-modal="true"><div className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-[26px] border border-border bg-card p-5 shadow-2xl sm:rounded-[26px] sm:p-7"><div className="mb-6 flex items-start justify-between gap-4"><div><h2 className="font-display text-2xl">{title}</h2>{description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}</div><button type="button" onClick={onClose} data-testid="button-close-dialog" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"><X size={17} /></button></div>{children}</div></div>;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block space-y-2 text-sm font-semibold text-foreground"><span>{label}</span>{children}</label>;
}
function Input({ testId, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { testId: string }) {
  return <input data-testid={testId} {...props} className={`h-11 w-full rounded-xl border border-input bg-background px-3.5 text-sm text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/10 ${props.className ?? ''}`} />;
}
function Textarea({ testId, ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { testId: string }) {
  return <textarea data-testid={testId} {...props} className={`min-h-24 w-full resize-y rounded-xl border border-input bg-background px-3.5 py-3 text-sm text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/10 ${props.className ?? ''}`} />;
}
function Select({ testId, ...props }: React.SelectHTMLAttributes<HTMLSelectElement> & { testId: string }) {
  return <div className="relative"><select data-testid={testId} {...props} className={`h-11 w-full appearance-none rounded-xl border border-input bg-background px-3.5 pr-9 text-sm text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/10 ${props.className ?? ''}`} /><ChevronDown className="pointer-events-none absolute right-3 top-3.5 text-muted-foreground" size={16} /></div>;
}

function LoadingRows({ count = 3 }: { count?: number }) {
  return <div className="space-y-3" data-testid="loading-state">{Array.from({ length: count }).map((_, index) => <div key={index} className="flex items-center gap-3 rounded-2xl border border-border bg-card p-4"><div className="skeleton h-11 w-11 rounded-full" /><div className="flex-1 space-y-2"><div className="skeleton h-3 w-1/3 rounded" /><div className="skeleton h-3 w-2/3 rounded" /></div></div>)}</div>;
}
function ErrorState({ onRetry }: { onRetry: () => void }) {
  return <div data-testid="error-state" className="rounded-2xl border border-accent/30 bg-accent/5 p-8 text-center"><CircleAlert className="mx-auto mb-3 text-accent" size={24} /><p className="font-semibold">Impossible de charger cet espace</p><p className="mt-1 text-sm text-muted-foreground">Vérifiez la connexion puis réessayez.</p><button type="button" onClick={onRetry} data-testid="button-retry" className="mt-4 inline-flex items-center gap-2 text-sm font-bold text-primary"><RefreshCcw size={15} /> Réessayer</button></div>;
}
function SaveError({ visible }: { visible: boolean }) {
  if (!visible) return null;
  return <div data-testid="save-error" className="mb-5 flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm font-semibold text-destructive"><CircleAlert size={17} className="mt-0.5 shrink-0" /><span>Connexion perdue, vos modifications n’ont pas été enregistrées. Vérifiez la connexion puis réessayez.</span></div>;
}
function EmptyState({ icon: Icon, title, message, action }: { icon: typeof PackageOpen; title: string; message: string; action?: ReactNode }) {
  return <div data-testid="empty-state" className="rounded-2xl border border-dashed border-border bg-card/60 px-6 py-12 text-center"><Icon className="mx-auto mb-4 text-accent" size={28} strokeWidth={1.5} /><p className="font-display text-xl">{title}</p><p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-muted-foreground">{message}</p>{action && <div className="mt-5">{action}</div>}</div>;
}

function DashboardPage() {
  const dashboard = useGetDashboard({ query: { queryKey: getGetDashboardQueryKey() } });
  const health = useHealthCheck({ query: { queryKey: getHealthCheckQueryKey() } });
  const data = dashboard.data;
  const countEntries = Object.entries(data?.counts ?? {});
  return <div className="page-enter px-5 py-7 md:px-10 md:py-10">
    <PageHeader eyebrow="Bonjour, l’atelier" title="On avance, point par point." description="Votre fil de journée, pour garder les mains sur le métier et l’esprit tranquille." action={<div data-testid="status-workshop" className="flex items-center gap-2 self-start rounded-full border border-border bg-card px-3 py-2 text-xs font-semibold text-muted-foreground sm:self-auto"><span className={`h-2 w-2 rounded-full ${health.data?.status === 'ok' ? 'bg-[#71966c]' : 'bg-secondary'}`} /> Atelier {health.data?.status === 'ok' ? 'opérationnel' : 'en vérification'}</div>} />
    {dashboard.isLoading ? <LoadingRows count={2} /> : dashboard.isError ? <ErrorState onRetry={() => dashboard.refetch()} /> : <div className="space-y-7">
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl bg-primary p-5 text-primary-foreground shadow-lg"><p className="text-xs font-semibold uppercase tracking-wider text-primary-foreground/60">Chiffre d’affaires</p><p data-testid="text-total-revenue" className="mt-4 font-display text-3xl">{formatMoney(data?.totalRevenue)}</p><p className="mt-1 text-xs text-primary-foreground/60">Depuis le début de l’atelier</p></div>
        <div className="rounded-2xl border border-border bg-card p-5"><div className="flex items-start justify-between"><p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">À encaisser</p><WalletCards size={18} className="text-accent" /></div><p data-testid="text-total-outstanding" className="mt-4 font-display text-3xl">{formatMoney(data?.totalOutstanding)}</p><p className="mt-1 text-xs text-muted-foreground">Sur les commandes en cours</p></div>
        {countEntries.slice(0, 2).map(([key, value], index) => <div key={key} className="rounded-2xl border border-border bg-card p-5"><div className="flex items-start justify-between"><p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{statusLabels[key] ?? key}</p><span className={`flex h-7 w-7 items-center justify-center rounded-full ${index === 0 ? 'bg-secondary' : 'bg-muted'}`}><ClipboardList size={14} /></span></div><p data-testid={`text-count-${key}`} className="mt-4 font-display text-3xl">{value}</p><p className="mt-1 text-xs text-muted-foreground">Commandes à suivre</p></div>)}
      </section>
      <section className="grid gap-7 lg:grid-cols-[1.3fr_.7fr]">
        <div className="rounded-2xl border border-border bg-card p-5 sm:p-6"><div className="mb-5 flex items-end justify-between"><div><p className="text-[10px] font-bold uppercase tracking-[0.2em] text-accent">Le prochain geste</p><h2 className="mt-1 font-display text-2xl">À venir à l’atelier</h2></div><Link href="/orders" data-testid="link-dashboard-orders" className="text-xs font-bold text-primary">Toutes les commandes <ArrowRight className="ml-1 inline" size={13} /></Link></div>
          {data?.upcoming?.length ? <div className="space-y-3">{data.upcoming.slice(0, 5).map((order) => <Link href={`/orders/${order.id}`} key={order.id} data-testid={`card-upcoming-${order.id}`} className="group flex items-center gap-3 rounded-xl border border-border/70 p-3 transition hover:border-primary/30 hover:bg-muted/40"><div className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl bg-secondary text-secondary-foreground"><CalendarDays size={15} /><span className="mt-0.5 text-[9px] font-bold">{order.deliveryDate ? new Date(order.deliveryDate).getDate() : '—'}</span></div><div className="min-w-0 flex-1"><p className="truncate text-sm font-bold">{order.clientName}</p><p className="mt-0.5 truncate text-xs text-muted-foreground">{order.description} · {categoryLabel(order.category)}</p></div><div className="hidden text-right sm:block"><p className="text-xs font-semibold">{order.deliveryDate ? formatDate(order.deliveryDate) : 'Date à définir'}</p><StatusPill status={order.status} /></div><ArrowRight size={16} className="text-muted-foreground transition group-hover:translate-x-1" /></Link>)}</div> : <EmptyState icon={CalendarDays} title="Le calme avant la prochaine pièce" message="Les prochaines échéances apparaîtront ici dès qu’une commande sera enregistrée." action={<Link href="/orders" data-testid="link-empty-orders" className="text-sm font-bold text-primary">Voir les commandes</Link>} />}
        </div>
        <div className="paper-grid rounded-2xl border border-border p-6"><div className="mb-8 flex h-10 w-10 items-center justify-center rounded-xl bg-accent text-accent-foreground"><Ruler size={18} /></div><p className="text-[10px] font-bold uppercase tracking-[0.2em] text-accent">Rituel du jour</p><h2 className="mt-2 font-display text-3xl leading-tight">Une mesure juste,<br />un vêtement juste.</h2><p className="mt-4 text-sm leading-relaxed text-muted-foreground">Chaque nouvelle prise de mensurations est conservée. Vous pouvez travailler sans effacer ce qui a été fait.</p><Link href="/clients" data-testid="link-dashboard-clients" className="mt-6 inline-flex items-center gap-2 text-sm font-bold text-primary">Ouvrir les fiches clients <ArrowRight size={15} /></Link></div>
      </section>
    </div>}
  </div>;
}

function ClientsPage() {
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const queryClient = useQueryClient();
  const clients = useListClients({ search: search || undefined });
  const create = useCreateClient();
  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    create.mutate({ data: { name: String(form.get('name')), phone: String(form.get('phone')), notes: String(form.get('notes') || '') } }, { onSuccess: () => { queryClient.invalidateQueries({ queryKey: getListClientsQueryKey() }); setOpen(false); setNotice('Client ajouté à votre carnet.'); } });
  };
  return <div className="page-enter px-5 py-7 md:px-10 md:py-10"><PageHeader eyebrow="Le carnet de l’atelier" title="Clients" description="Retrouvez chaque personne en un instant, avec l’histoire de ses pièces et de ses mesures." action={<Button testId="button-open-add-client" onClick={() => setOpen(true)}><Plus size={17} /> Nouveau client</Button>} />
    <SaveError visible={create.isError} />
    {notice && <div data-testid="success-client" className="mb-5 flex items-center gap-2 rounded-xl border border-[#b9cfb5] bg-[#eaf3e7] px-4 py-3 text-sm font-semibold text-[#41603e]"><CheckCircle2 size={17} />{notice}<button type="button" className="ml-auto" onClick={() => setNotice('')} data-testid="button-dismiss-notice"><X size={15} /></button></div>}
    <div className="mb-5 flex items-center gap-3 rounded-2xl border border-border bg-card px-4"><Search size={18} className="text-muted-foreground" /><Input testId="input-search-clients" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Rechercher par nom ou téléphone" className="border-0 bg-transparent px-0 focus:ring-0" /></div>
    {clients.isLoading ? <LoadingRows /> : clients.isError ? <ErrorState onRetry={() => clients.refetch()} /> : clients.data?.length ? <div className="grid gap-3 lg:grid-cols-2">{clients.data.map((client) => <Link href={`/clients/${client.id}`} key={client.id} data-testid={`card-client-${client.id}`} className="group flex items-center gap-4 rounded-2xl border border-border bg-card p-4 transition hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-md"><span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-secondary font-display text-lg text-secondary-foreground">{initials(client.name)}</span><span className="min-w-0 flex-1"><span data-testid={`text-client-name-${client.id}`} className="block truncate font-semibold">{client.name}</span><span className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground"><Phone size={12} />{client.phone}</span></span><span className="hidden text-right sm:block"><span className="block font-display text-lg">{client.orderCount}</span><span className="text-[10px] uppercase tracking-wider text-muted-foreground">pièce{client.orderCount > 1 ? 's' : ''}</span></span><ArrowRight size={17} className="text-muted-foreground transition group-hover:translate-x-1" /></Link>)}</div> : <EmptyState icon={Users} title={search ? 'Aucun nom trouvé' : 'Votre carnet est prêt'} message={search ? 'Essayez avec un autre nom ou numéro.' : 'Ajoutez votre premier client pour commencer à suivre ses pièces.'} action={!search && <Button testId="button-empty-add-client" onClick={() => setOpen(true)}><Plus size={16} /> Ajouter un client</Button>} />}
    {open && <Modal title="Nouveau client" description="Une fiche simple, pour ne rien oublier." onClose={() => setOpen(false)}><form onSubmit={submit} className="space-y-4"><Field label="Nom complet"><Input required name="name" testId="input-client-name" placeholder="Ex. Jeanne Martin" /></Field><Field label="Téléphone"><Input required name="phone" type="tel" testId="input-client-phone" placeholder="06 12 34 56 78" /></Field><Field label="Notes (facultatif)"><Textarea name="notes" testId="input-client-notes" placeholder="Préférences, habitudes, détails utiles…" /></Field><Button type="submit" testId="button-submit-client" disabled={create.isPending}>{create.isPending ? 'Enregistrement…' : 'Enregistrer le client'}</Button></form></Modal>}
  </div>;
}

function ClientDetailPage() {
  const params = useParams<{ id: string }>();
  const clientId = Number(params.id);
  const client = useGetClient(clientId, { query: { queryKey: getGetClientQueryKey(clientId) } });
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const queryClient = useQueryClient();
  const create = useCreateMeasurement();
  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget).entries());
    const clean = Object.fromEntries(Object.entries(values).filter(([key, value]) => key !== 'takenAt' && String(value).trim()));
    create.mutate({ clientId, data: { values: clean as Record<string, string> } }, { onSuccess: () => { queryClient.invalidateQueries({ queryKey: getGetClientQueryKey(clientId) }); setOpen(false); setNotice('Nouvelle prise enregistrée, l’historique est préservé.'); } });
  };
  return <div className="page-enter px-5 py-7 md:px-10 md:py-10">{client.isLoading ? <LoadingRows count={4} /> : client.isError || !client.data ? <ErrorState onRetry={() => client.refetch()} /> : <><Link href="/clients" data-testid="link-back-clients" className="mb-6 inline-flex items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-primary">← Retour au carnet</Link><div className="mb-7 flex flex-col gap-5 sm:flex-row sm:items-center"><span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-secondary font-display text-2xl text-secondary-foreground">{initials(client.data.name)}</span><div className="flex-1"><p className="text-[10px] font-bold uppercase tracking-[0.22em] text-accent">Fiche client</p><h1 data-testid="text-client-detail-name" className="mt-1 font-display text-4xl">{client.data.name}</h1><p className="mt-1 flex items-center gap-2 text-sm text-muted-foreground"><Phone size={14} />{client.data.phone}</p></div><Button testId="button-open-add-measurement" onClick={() => setOpen(true)}><Ruler size={17} /> Nouvelle mesure</Button></div>
       <SaveError visible={create.isError} />
      {notice && <div data-testid="success-measurement" className="mb-5 flex items-center gap-2 rounded-xl border border-[#b9cfb5] bg-[#eaf3e7] px-4 py-3 text-sm font-semibold text-[#41603e]"><CheckCircle2 size={17} />{notice}</div>}
      <div className="grid gap-7 lg:grid-cols-[1.2fr_.8fr]"><section className="rounded-2xl border border-border bg-card p-5 sm:p-6"><div className="mb-5 flex items-center justify-between"><div><p className="text-[10px] font-bold uppercase tracking-[0.2em] text-accent">Historique</p><h2 className="mt-1 font-display text-2xl">Ses commandes</h2></div><span data-testid="text-client-order-count" className="rounded-full bg-muted px-3 py-1 text-xs font-bold">{client.data.orders.length}</span></div>{client.data.orders.length ? <div className="space-y-3">{client.data.orders.map((order) => <Link href={`/orders/${order.id}`} key={order.id} data-testid={`card-client-order-${order.id}`} className="group block rounded-xl border border-border/70 p-4 transition hover:border-primary/30"><div className="flex items-start justify-between gap-3"><div><p className="font-semibold">{order.description}</p><p className="mt-1 text-xs text-muted-foreground">{categoryLabel(order.category)}{order.fabric ? ` · ${order.fabric}` : ''}</p></div><StatusPill status={order.status} /></div><div className="mt-4 flex items-center justify-between text-xs"><span className="text-muted-foreground">Livraison · {formatDate(order.deliveryDate)}</span><span className="font-bold">{formatMoney(order.totalPrice)}</span></div></Link>)}</div> : <EmptyState icon={ClipboardList} title="Aucune commande" message="Les pièces de ce client apparaîtront ici." />}</section>
        <section className="rounded-2xl border border-border bg-card p-5 sm:p-6"><div className="mb-5 flex items-center justify-between"><div><p className="text-[10px] font-bold uppercase tracking-[0.2em] text-accent">Mémoire du corps</p><h2 className="mt-1 font-display text-2xl">Mensurations</h2></div><Ruler size={19} className="text-accent" /></div>{client.data.measurements.length ? <div className="space-y-4">{client.data.measurements.map((measurement) => <div key={measurement.id} data-testid={`measurement-record-${measurement.id}`} className="rounded-xl bg-muted/60 p-4"><div className="mb-3 flex items-center justify-between"><span className="text-xs font-bold">{formatDate(measurement.takenAt)}</span><span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{Object.keys(measurement.values).length} mesures</span></div><div className="grid grid-cols-2 gap-2">{Object.entries(measurement.values).map(([key, value]) => <div key={key} className="flex justify-between border-b border-border/60 pb-1 text-xs"><span className="capitalize text-muted-foreground">{key}</span><span className="font-semibold">{value}</span></div>)}</div></div>)}</div> : <EmptyState icon={Ruler} title="Pas encore de mesure" message="Conservez chaque prise ici, sans jamais écraser la précédente." action={<Button testId="button-empty-add-measurement" onClick={() => setOpen(true)} variant="soft"><Plus size={15} /> Prendre les mesures</Button>} />}</section></div>
      {client.data.notes && <div data-testid="text-client-notes" className="mt-7 rounded-2xl border border-secondary/60 bg-secondary/30 p-5"><p className="text-[10px] font-bold uppercase tracking-[0.2em] text-muted-foreground">Note atelier</p><p className="mt-2 text-sm leading-relaxed">{client.data.notes}</p></div>}
      {open && <Modal title="Nouvelle prise de mesures" description="Cette prise sera ajoutée à l’historique, sans remplacer les précédentes." onClose={() => setOpen(false)}><form onSubmit={submit} className="space-y-4"><div className="grid grid-cols-2 gap-3"><Field label="Poitrine"><Input name="poitrine" testId="input-measurement-poitrine" placeholder="Ex. 92 cm" /></Field><Field label="Taille"><Input name="taille" testId="input-measurement-taille" placeholder="Ex. 74 cm" /></Field><Field label="Hanches"><Input name="hanches" testId="input-measurement-hanches" placeholder="Ex. 98 cm" /></Field><Field label="Longueur dos"><Input name="longueur_dos" testId="input-measurement-dos" placeholder="Ex. 42 cm" /></Field><Field label="Épaules"><Input name="epaules" testId="input-measurement-epaules" placeholder="Ex. 38 cm" /></Field><Field label="Longueur manche"><Input name="longueur_manche" testId="input-measurement-manche" placeholder="Ex. 60 cm" /></Field></div><Button type="submit" testId="button-submit-measurement" disabled={create.isPending}>{create.isPending ? 'Enregistrement…' : 'Enregistrer les mesures'}</Button></form></Modal>}</>}</div>;
}

function OrdersPage() {
  const [status, setStatus] = useState('');
  const [category, setCategory] = useState('');
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const queryClient = useQueryClient();
  const orders = useListOrders({ status: (status || undefined) as never, category: (category || undefined) as never });
  const clients = useListClients();
  const create = useCreateOrder();
  const update = useUpdateOrderStatus();
  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    create.mutate({ data: { clientId: Number(form.get('clientId')), category: String(form.get('category')) as never, description: String(form.get('description')), fabric: String(form.get('fabric') || ''), totalPrice: Number(form.get('totalPrice')), deposit: Number(form.get('deposit')), deliveryDate: String(form.get('deliveryDate') || '') } }, { onSuccess: () => { queryClient.invalidateQueries({ queryKey: getListOrdersQueryKey() }); queryClient.invalidateQueries({ queryKey: getGetDashboardQueryKey() }); setOpen(false); setNotice('Commande créée et ajoutée au suivi.'); } });
  };
  const changeStatus = (id: number, next: string) => update.mutate({ orderId: id, data: { status: next as never } }, { onSuccess: () => { queryClient.invalidateQueries({ queryKey: getListOrdersQueryKey() }); queryClient.invalidateQueries({ queryKey: getGetOrderQueryKey(id) }); queryClient.invalidateQueries({ queryKey: getGetDashboardQueryKey() }); } });
  return <div className="page-enter px-5 py-7 md:px-10 md:py-10"><PageHeader eyebrow="Le fil des pièces" title="Commandes" description="Un état clair pour chaque vêtement, de la première mesure à la remise en main." action={<Button testId="button-open-add-order" onClick={() => setOpen(true)}><Plus size={17} /> Nouvelle commande</Button>} />
    <SaveError visible={create.isError || update.isError} />
    {notice && <div data-testid="success-order" className="mb-5 flex items-center gap-2 rounded-xl border border-[#b9cfb5] bg-[#eaf3e7] px-4 py-3 text-sm font-semibold text-[#41603e]"><CheckCircle2 size={17} />{notice}<button type="button" className="ml-auto" onClick={() => setNotice('')} data-testid="button-dismiss-order-notice"><X size={15} /></button></div>}
    <div className="mb-6 flex flex-col gap-3 sm:flex-row"><Select testId="select-filter-status" value={status} onChange={(event) => setStatus(event.target.value)} className="sm:max-w-[220px]"><option value="">Tous les statuts</option>{statuses.map((value) => <option key={value} value={value}>{statusLabels[value]}</option>)}</Select><Select testId="select-filter-category" value={category} onChange={(event) => setCategory(event.target.value)} className="sm:max-w-[180px]"><option value="">Tous les genres</option>{categories.map((value) => <option key={value} value={value}>{categoryLabel(value)}</option>)}</Select></div>
    {orders.isLoading ? <LoadingRows count={4} /> : orders.isError ? <ErrorState onRetry={() => orders.refetch()} /> : orders.data?.length ? <div className="grid gap-3">{orders.data.map((order) => <div key={order.id} data-testid={`row-order-${order.id}`} className="rounded-2xl border border-border bg-card p-4 transition hover:shadow-sm sm:p-5"><div className="flex flex-col gap-4 sm:flex-row sm:items-center"><Link href={`/orders/${order.id}`} data-testid={`link-order-${order.id}`} className="flex min-w-0 flex-1 items-center gap-3"><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-muted text-primary"><PackageOpen size={19} /></span><span className="min-w-0"><span data-testid={`text-order-client-${order.id}`} className="block truncate font-semibold">{order.clientName}</span><span className="mt-1 block truncate text-xs text-muted-foreground">{order.description} · {categoryLabel(order.category)}</span></span></Link><div className="flex items-center gap-4 sm:justify-end"><span className="hidden text-right sm:block"><span className="block text-xs text-muted-foreground">Livraison</span><span className="text-sm font-semibold">{formatDate(order.deliveryDate)}</span></span><span className="text-right"><span className="block text-xs text-muted-foreground">Reste</span><span data-testid={`text-order-remaining-${order.id}`} className="text-sm font-bold">{formatMoney(order.remaining)}</span></span><Select testId={`select-order-status-${order.id}`} value={order.status} onChange={(event) => changeStatus(order.id, event.target.value)} className="w-[150px]">{statuses.map((value) => <option key={value} value={value}>{statusLabels[value]}</option>)}</Select></div></div></div>)}</div> : <EmptyState icon={ClipboardList} title="Aucune commande dans cette vue" message="Modifiez vos filtres ou ajoutez la prochaine pièce à l’atelier." action={<Button testId="button-empty-add-order" onClick={() => setOpen(true)}><Plus size={16} /> Ajouter une commande</Button>} />}
    {open && <Modal title="Nouvelle commande" description="Quelques détails pour donner un cap à la pièce." onClose={() => setOpen(false)}><form onSubmit={submit} className="space-y-4"><Field label="Client"><Select required name="clientId" testId="select-order-client"><option value="">Choisir un client</option>{clients.data?.map((client) => <option key={client.id} value={client.id}>{client.name}</option>)}</Select></Field><div className="grid grid-cols-2 gap-3"><Field label="Genre"><Select name="category" testId="select-order-category"><option value="femme">Femme</option><option value="homme">Homme</option></Select></Field><Field label="Livraison"><Input required name="deliveryDate" type="date" testId="input-order-delivery-date" /></Field></div><Field label="Pièce à réaliser"><Input required name="description" testId="input-order-description" placeholder="Ex. Veste croisée en lin" /></Field><Field label="Tissu (facultatif)"><Input name="fabric" testId="input-order-fabric" placeholder="Ex. Lin ivoire" /></Field><div className="grid grid-cols-2 gap-3"><Field label="Prix total"><Input required name="totalPrice" type="number" min="0" step="1" testId="input-order-total" placeholder="0 FCFA" /></Field><Field label="Acompte"><Input required name="deposit" type="number" min="0" step="1" testId="input-order-deposit" placeholder="0 FCFA" /></Field></div><Button type="submit" testId="button-submit-order" disabled={create.isPending}>{create.isPending ? 'Création…' : 'Créer la commande'}</Button></form></Modal>}</div>;
}

function OrderDetailPage() {
  const params = useParams<{ id: string }>();
  const orderId = Number(params.id);
  const order = useGetOrder(orderId, { query: { queryKey: getGetOrderQueryKey(orderId) } });
  const queryClient = useQueryClient();
  const update = useUpdateOrderStatus();
  const [notice, setNotice] = useState('');
  const changeStatus = (next: string) => update.mutate({ orderId, data: { status: next as never } }, { onSuccess: () => { queryClient.invalidateQueries({ queryKey: getGetOrderQueryKey(orderId) }); queryClient.invalidateQueries({ queryKey: getListOrdersQueryKey() }); setNotice('Statut mis à jour.'); } });
  return <div className="page-enter px-5 py-7 md:px-10 md:py-10">{order.isLoading ? <LoadingRows count={4} /> : order.isError || !order.data ? <ErrorState onRetry={() => order.refetch()} /> : <><Link href="/orders" data-testid="link-back-orders" className="mb-6 inline-flex items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-primary">← Retour aux commandes</Link><div className="mb-7 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between"><div><p className="text-[10px] font-bold uppercase tracking-[0.22em] text-accent">Commande #{order.data.id}</p><h1 data-testid="text-order-detail-title" className="mt-1 font-display text-4xl leading-tight">{order.data.description}</h1><p className="mt-2 text-sm text-muted-foreground">{order.data.clientName} · {categoryLabel(order.data.category)}{order.data.fabric ? ` · ${order.data.fabric}` : ''}</p></div><div className="flex flex-wrap gap-2"><Button testId="button-print-receipt" variant="ghost" onClick={() => window.print()}><Printer size={16} /> Imprimer le reçu</Button><Select testId="select-detail-status" value={order.data.status} onChange={(event) => changeStatus(event.target.value)} className="w-[170px]">{statuses.map((value) => <option key={value} value={value}>{statusLabels[value]}</option>)}</Select></div></div><SaveError visible={update.isError} />{notice && <div data-testid="success-order-status" className="mb-5 flex items-center gap-2 rounded-xl border border-[#b9cfb5] bg-[#eaf3e7] px-4 py-3 text-sm font-semibold text-[#41603e]"><CheckCircle2 size={17} />{notice}</div>}
      <div className="grid gap-7 lg:grid-cols-[1.2fr_.8fr]"><div className="space-y-7"><section className="print-card rounded-2xl border border-border bg-card p-5 sm:p-6"><div className="mb-6 flex items-start justify-between"><div><p className="text-[10px] font-bold uppercase tracking-[0.2em] text-accent">Suivi de confection</p><h2 className="mt-1 font-display text-2xl">Le chemin de la pièce</h2></div><StatusPill status={order.data.status} /></div><div className="space-y-0">{order.data.statusHistory.map((entry, index) => <div key={entry.id} data-testid={`status-history-${entry.id}`} className="relative flex gap-4 pb-6 last:pb-0"><div className="relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 border-card bg-secondary text-secondary-foreground">{index === order.data.statusHistory.length - 1 ? <CheckCircle2 size={14} /> : <span className="h-2 w-2 rounded-full bg-primary/50" />}</div>{index < order.data.statusHistory.length - 1 && <span className="absolute left-[13px] top-7 h-full w-px bg-border" />}<div><p className="text-sm font-semibold">{statusLabels[entry.status]}</p><p className="mt-1 text-xs text-muted-foreground">{formatDate(entry.changedAt)}</p></div></div>)}</div></section><section className="print-card rounded-2xl border border-border bg-card p-5 sm:p-6"><div className="mb-5 flex items-center justify-between"><div><p className="text-[10px] font-bold uppercase tracking-[0.2em] text-accent">Référence de coupe</p><h2 className="mt-1 font-display text-2xl">Mesures utilisées</h2></div><Ruler size={19} className="text-accent" /></div>{order.data.measurements.length ? <div className="grid gap-3 sm:grid-cols-2">{order.data.measurements.map((measurement) => <div key={measurement.id} data-testid={`order-measurement-${measurement.id}`} className="rounded-xl bg-muted/60 p-4"><p className="mb-3 text-xs font-bold">{formatDate(measurement.takenAt)}</p>{Object.entries(measurement.values).map(([key, value]) => <div key={key} className="flex justify-between border-b border-border/60 py-1.5 text-xs last:border-0"><span className="capitalize text-muted-foreground">{key}</span><span className="font-semibold">{value}</span></div>)}</div>)}</div> : <p className="rounded-xl bg-muted/60 p-4 text-sm text-muted-foreground">Aucune mesure liée à cette commande.</p>}</section></div>
        <aside className="space-y-7"><section className="rounded-2xl bg-primary p-6 text-primary-foreground"><p className="text-[10px] font-bold uppercase tracking-[0.2em] text-primary-foreground/60">Résumé paiement</p><p data-testid="text-order-total-detail" className="mt-5 font-display text-4xl">{formatMoney(order.data.totalPrice)}</p><div className="mt-6 space-y-3 border-t border-primary-foreground/15 pt-4 text-sm"><div className="flex justify-between"><span className="text-primary-foreground/65">Acompte versé</span><span className="font-semibold">{formatMoney(order.data.deposit)}</span></div><div className="flex justify-between"><span className="text-primary-foreground/65">Reste à régler</span><span data-testid="text-order-outstanding-detail" className="font-semibold text-secondary">{formatMoney(order.data.remaining)}</span></div></div></section><section className="rounded-2xl border border-border bg-card p-6"><p className="text-[10px] font-bold uppercase tracking-[0.2em] text-accent">Client</p><h2 className="mt-2 font-display text-2xl">{order.data.clientName}</h2><a data-testid="link-order-client-phone" href={`tel:${order.data.clientPhone}`} className="mt-3 flex items-center gap-2 text-sm font-semibold text-primary"><Phone size={15} />{order.data.clientPhone}</a>{order.data.clientNotes && <p className="mt-5 border-t border-border pt-4 text-sm leading-relaxed text-muted-foreground">{order.data.clientNotes}</p>}<Link href={`/clients/${order.data.clientId}`} data-testid="link-order-client" className="mt-5 inline-flex items-center gap-2 text-sm font-bold text-primary">Voir la fiche client <ArrowRight size={14} /></Link></section><div className="rounded-2xl border border-secondary bg-secondary/30 p-5"><div className="flex items-center gap-2 text-sm font-bold"><CalendarDays size={16} /> Livraison prévue</div><p data-testid="text-order-delivery-detail" className="mt-2 font-display text-2xl">{formatDate(order.data.deliveryDate)}</p></div></aside></div></>}</div>;
}

function PortfolioPage() {
  const [category, setCategory] = useState('');
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const queryClient = useQueryClient();
  const portfolio = useListPortfolio({ category: (category || undefined) as never });
  const create = useCreatePortfolioItem();
  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    create.mutate({ data: { title: String(form.get('title')), category: String(form.get('category')) as never, imageUrl: String(form.get('imageUrl')) } }, { onSuccess: () => { queryClient.invalidateQueries({ queryKey: getListPortfolioQueryKey() }); setOpen(false); setNotice('Modèle ajouté au portfolio.'); } });
  };
  return <div className="page-enter px-5 py-7 md:px-10 md:py-10"><PageHeader eyebrow="Le savoir-faire en images" title="Portfolio" description="Gardez sous les yeux les silhouettes et les détails qui racontent votre atelier." action={<Button testId="button-open-add-portfolio" onClick={() => setOpen(true)}><Plus size={17} /> Ajouter un modèle</Button>} />
    <SaveError visible={create.isError} />
    {notice && <div data-testid="success-portfolio" className="mb-5 flex items-center gap-2 rounded-xl border border-[#b9cfb5] bg-[#eaf3e7] px-4 py-3 text-sm font-semibold text-[#41603e]"><CheckCircle2 size={17} />{notice}</div>}
    <div className="mb-6 flex gap-2"><button type="button" onClick={() => setCategory('')} data-testid="button-filter-portfolio-all" className={`rounded-full px-4 py-2 text-xs font-bold transition ${!category ? 'bg-primary text-primary-foreground' : 'border border-border bg-card text-muted-foreground'}`}>Tout</button>{categories.map((value) => <button type="button" key={value} onClick={() => setCategory(value)} data-testid={`button-filter-portfolio-${value}`} className={`rounded-full px-4 py-2 text-xs font-bold transition ${category === value ? 'bg-primary text-primary-foreground' : 'border border-border bg-card text-muted-foreground'}`}>{categoryLabel(value)}</button>)}</div>
    {portfolio.isLoading ? <LoadingRows count={3} /> : portfolio.isError ? <ErrorState onRetry={() => portfolio.refetch()} /> : portfolio.data?.length ? <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{portfolio.data.map((item) => <article key={item.id} data-testid={`card-portfolio-${item.id}`} className="group overflow-hidden rounded-2xl border border-border bg-card"><div className="relative aspect-[4/5] overflow-hidden bg-muted">{item.imageUrl ? <img src={item.imageUrl} alt={item.title} className="h-full w-full object-cover transition duration-500 group-hover:scale-105" /> : <div className="flex h-full items-center justify-center text-accent"><Scissors size={32} strokeWidth={1.2} /></div>}<span className="absolute left-3 top-3 rounded-full bg-card/90 px-2.5 py-1 text-[10px] font-bold">{categoryLabel(item.category)}</span></div><div className="p-3.5"><h2 data-testid={`text-portfolio-title-${item.id}`} className="truncate text-sm font-bold">{item.title}</h2><p className="mt-1 text-[11px] text-muted-foreground">{formatDate(item.createdAt)}</p></div></article>)}</div> : <EmptyState icon={Images} title="La galerie commence ici" message="Ajoutez les pièces dont vous êtes fier pour créer une mémoire visuelle de l’atelier." action={<Button testId="button-empty-add-portfolio" onClick={() => setOpen(true)}><Plus size={16} /> Ajouter un modèle</Button>} />}
    {open && <Modal title="Ajouter au portfolio" description="Une image, un nom : votre geste mérite d’être gardé." onClose={() => setOpen(false)}><form onSubmit={submit} className="space-y-4"><Field label="Nom du modèle"><Input required name="title" testId="input-portfolio-title" placeholder="Ex. Veste Alba" /></Field><Field label="Catégorie"><Select name="category" testId="select-portfolio-category"><option value="femme">Femme</option><option value="homme">Homme</option></Select></Field><Field label="Adresse de l’image"><Input required name="imageUrl" type="url" testId="input-portfolio-image-url" placeholder="https://…" /></Field><Button type="submit" testId="button-submit-portfolio" disabled={create.isPending}>{create.isPending ? 'Ajout…' : 'Ajouter au portfolio'}</Button></form></Modal>}</div>;
}

function TeamPage() {
  const users = useListUsers({ query: { queryKey: getListUsersQueryKey() } });
  return <div className="page-enter px-5 py-7 md:px-10 md:py-10"><PageHeader eyebrow="Les mains derrière les pièces" title="Équipe" description="Une vue simple des personnes qui font vivre l’atelier au quotidien." /><div className="rounded-2xl border border-border bg-card p-5 sm:p-7"><div className="mb-6 flex items-center gap-3 border-b border-border pb-5"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-secondary"><Users size={19} /></div><div><p className="font-display text-2xl">L’équipe de l’atelier</p><p className="text-xs text-muted-foreground">Les rôles visibles, les responsabilités claires.</p></div></div>{users.isLoading ? <LoadingRows count={3} /> : users.isError ? <ErrorState onRetry={() => users.refetch()} /> : users.data?.length ? <div className="grid gap-3 sm:grid-cols-2">{users.data.map((user) => <div key={user.id} data-testid={`card-user-${user.id}`} className="flex items-center gap-4 rounded-2xl border border-border/70 p-4"><span className="flex h-12 w-12 items-center justify-center rounded-full bg-muted font-display text-lg text-primary">{initials(user.name)}</span><div className="min-w-0 flex-1"><p data-testid={`text-user-name-${user.id}`} className="font-semibold">{user.name}</p><p data-testid={`text-user-role-${user.id}`} className="mt-1 text-xs text-muted-foreground">{user.role === 'admin' ? 'Responsable d’atelier' : 'Membre de l’équipe'}</p></div><UserRound size={17} className="text-accent" /></div>)}</div> : <EmptyState icon={Users} title="Équipe à venir" message="Les membres de l’atelier apparaîtront ici." />}</div></div>;
}

function Router() {
  const [location] = useLocation();
  return <Shell><ErrorBoundary resetKey={location}><Switch><Route path="/" component={DashboardPage} /><Route path="/clients" component={ClientsPage} /><Route path="/clients/:id" component={ClientDetailPage} /><Route path="/orders" component={OrdersPage} /><Route path="/orders/:id" component={OrderDetailPage} /><Route path="/portfolio" component={PortfolioPage} /><Route path="/team" component={TeamPage} /><Route component={NotFound} /></Switch></ErrorBoundary></Shell>;
}

function App() {
  return <QueryClientProvider client={queryClient}><WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}><Router /></WouterRouter><Toaster /></QueryClientProvider>;
}

export default App;