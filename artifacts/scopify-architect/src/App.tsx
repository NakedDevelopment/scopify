import { useEffect, useRef, type ReactNode } from "react";
import { ClerkProvider, SignIn, SignUp, Show, UserProfile, useClerk, useAuth, useUser } from "@clerk/react";
import { publishableKeyFromHost } from "@clerk/react/internal";
import { Switch, Route, Redirect, Link, useLocation, Router as WouterRouter } from "wouter";
import { QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { useGetAuthSession, getGetAuthSessionQueryKey } from "@workspace/api-client-react";
import { ArrowRight, ArrowLeft, Lock, LogOut, RefreshCw, ShieldCheck, UserCog } from "lucide-react";
import { queryClient } from "./lib/queryClient";
import { architectAuthOptionsReady } from "./architect-auth-options.mjs";

// REQUIRED — copy verbatim. Resolves the key from window.location.hostname so the
// same build serves multiple Clerk custom domains. Do not inline the env var, leave
// publishableKey undefined, or replace publishableKeyFromHost with anything else.
const clerkPubKey = publishableKeyFromHost(
  window.location.hostname,
  import.meta.env.VITE_CLERK_PUBLISHABLE_KEY,
);

// REQUIRED — copy verbatim. Empty in dev (Clerk hits dev FAPI directly), auto-set
// in prod. Do NOT gate on import.meta.env.PROD / NODE_ENV — the empty dev value
// is intentional, and any branching breaks the prod proxy.
const clerkProxyUrl = import.meta.env.VITE_CLERK_PROXY_URL;

const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

// Clerk passes full paths to routerPush/routerReplace, but wouter's
// setLocation prepends the base — strip it to avoid doubling.
function stripBase(path: string): string {
  return basePath && path.startsWith(basePath)
    ? path.slice(basePath.length) || "/"
    : path;
}

if (!clerkPubKey) {
  throw new Error("Missing VITE_CLERK_PUBLISHABLE_KEY in .env file");
}

// Both options stay on Clerk's card: Continue with Google and email.
// Do not detect whether an address is a Google account. The "Development mode"
// label is Clerk's dev-instance badge and goes away only with a production
// Clerk instance (blocked; not switched on here).
if (!architectAuthOptionsReady()) {
  throw new Error("Architect sign-in must keep Continue with Google and the email option");
}

// Legacy browser-stored "sessions" are never trusted; purge them once on load.
try {
  window.localStorage.removeItem("scopify-os-session");
  window.sessionStorage.removeItem("scopify-os-session");
} catch {
  /* storage unavailable */
}

const FOREST = "#1B3B2C";
const TEAL = "#129788";
const FONT =
  '-apple-system, "SF Pro Display", "SF Pro Text", Inter, system-ui, "Helvetica Neue", Arial, sans-serif';

const clerkAppearance = {
  cssLayerName: "clerk",
  options: {
    logoPlacement: "inside" as const,
    logoLinkUrl: basePath || "/",
    logoImageUrl: `${window.location.origin}${basePath}/logo.svg`,
  },
  variables: {
    colorPrimary: FOREST,
    colorForeground: "#23292e",
    colorMutedForeground: "#687f8f",
    colorDanger: "#802926",
    colorBackground: "#ffffff",
    colorInput: "#ffffff",
    colorInputForeground: "#23292e",
    colorNeutral: "#3b4751",
    fontFamily: FONT,
    borderRadius: "1.875rem",
  },
  elements: {
    rootBox: "w-full flex justify-center",
    cardBox: "sc-glass w-[420px] max-w-full overflow-hidden",
    card: "!shadow-none !border-0 !bg-transparent !rounded-none",
    footer: "!shadow-none !border-0 !bg-transparent !rounded-none",
    headerTitle: { color: FOREST, fontWeight: 700, fontFamily: '"EB Garamond", Georgia, serif' },
    headerSubtitle: { color: "#687f8f" },
    footerActionLink: { color: TEAL, fontWeight: 700 },
    formButtonPrimary: { background: FOREST, color: "#ffffff", fontWeight: 600, borderRadius: "57px" },
    formFieldInput: { background: "#ffffff", border: "1px solid #dbefeb", color: "#23292e", borderRadius: "30px" },
    formFieldLabel: { color: "#687f8f", fontSize: 11, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase" as const },
    socialButtonsBlockButton: { border: "1px solid #dbefeb", borderRadius: "57px", color: "#23292e" },
    dividerLine: { background: "#dbefeb" },
    dividerText: { color: "#687f8f" },
    footerActionText: { color: "#687f8f" },
    logoBox: "justify-center",
    logoImage: { height: 36, width: "auto" },
  },
};

/** Clerk surfaces beyond sign-in/up share the same v3 card. */
const clerkProfileAppearance = {
  elements: {
    cardBox: "sc-glass w-full max-w-[880px] overflow-hidden",
    rootBox: "w-full flex justify-center",
    navbar: { background: "#effafc", borderBottom: "1px solid #dbefeb" },
    navbarButton: { color: FOREST },
    headerTitle: { color: FOREST, fontFamily: '"EB Garamond", Georgia, serif' },
    profileSectionTitleText: { color: FOREST, fontFamily: '"EB Garamond", Georgia, serif' },
    formButtonPrimary: { background: FOREST, borderRadius: "57px" },
  },
};

/* ───────────────────────── Shell ───────────────────────── */

function Ground({ children }: { children: ReactNode }) {
  return (
    <div className="sc-ground relative min-h-[100dvh]" style={{ fontFamily: FONT }}>
      <div className="sc-orbs" aria-hidden="true">
        <div className="sc-orb sc-orb-1" /><div className="sc-orb sc-orb-2" />
        <div className="sc-orb sc-orb-3" /><div className="sc-orb sc-orb-4" />
      </div>
      <div className="relative z-10">{children}</div>
    </div>
  );
}

function Wordmark({ size = 22 }: { size?: number }) {
  return (
    <span className="font-bold leading-none whitespace-nowrap" style={{ fontSize: size }}>
      <span className="sc-wordmark">Scopify<span style={{ fontSize: size * 0.44, verticalAlign: "super" }}>®</span></span>
      <span className="sc-os" style={{ marginLeft: size * 0.3 }}>OS</span>
    </span>
  );
}

function TopBar({ right }: { right?: ReactNode }) {
  return (
    <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5 md:px-8">
      <Link href="/" className="flex items-center gap-3" data-testid="link-home">
        <img src={`${basePath}/logo.svg`} alt="" className="h-8 w-8" />
        <Wordmark />
      </Link>
      <div className="flex items-center gap-2">{right}</div>
    </header>
  );
}

const OS_NAV = [
  { id: "overview", label: "Overview", on: true },
  { id: "inbox", label: "QPO inbox" },
  { id: "consult", label: "Consultations" },
  { id: "clients", label: "Clients" },
  { id: "practice", label: "My Practice" },
];

/** Presentation-only OS chrome (scopify-os.html). Nav is disabled until CRM gate lifts. */
function OsShell({ children, title }: { children: ReactNode; title: string }) {
  return (
    <div className="sc-os-shell">
      <aside className="sc-os-side">
        <div className="flex items-center gap-2 px-2 pb-4">
          <Wordmark size={18} />
          <span className="rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#129788] bg-[#effafc]">OS</span>
        </div>
        <div className="mt-4 flex flex-col gap-1">
          {OS_NAV.map((item) => (
            <button key={item.id} type="button" disabled className={`sc-os-nav${item.on ? " on" : ""}`} title="Disabled during migration">
              {item.label}
            </button>
          ))}
        </div>
        <p className="mt-auto pt-6 text-xs text-[#687f8f]">Full dashboard wiring ships after migration.</p>
      </aside>
      <div className="sc-os-main">
        <p className="sc-label">Scopify OS</p>
        <h1 className="mt-2 text-3xl font-bold text-[#23292e]">
          <span className="sc-wordmark">{title}</span>
        </h1>
        {children}
      </div>
    </div>
  );
}

function LogoutButton({ className = "sc-btn-ghost" }: { className?: string }) {
  const { signOut } = useClerk();
  return (
    <button type="button" className={className} data-testid="button-logout" onClick={() => signOut({ redirectUrl: basePath || "/" })}>
      <LogOut className="h-4 w-4" /> Sign out
    </button>
  );
}

/* ───────────────────────── Landing ───────────────────────── */

const PREVIEWS = [
  { key: "homeowner", title: "Homeowner", href: "/", text: "The public side where homeowners describe a renovation and request a consultation." },
  { key: "architect", title: "Architect", href: `${basePath}/`, text: "This workspace. Secure sign-in and account management for practices.", current: true },
  { key: "backend", title: "Backend", href: "/backend/", text: "The API service that verifies identity. It does not read or write CRM records." },
];

function Home() {
  return (
    <Ground>
      <TopBar
        right={<>
          <Link href="/sign-in" className="sc-btn-ghost" data-testid="link-sign-in">Sign in</Link>
          <Link href="/sign-up" className="sc-btn hidden sm:inline-flex" data-testid="link-sign-up">Create account</Link>
        </>}
      />
      <main className="mx-auto max-w-6xl px-5 pb-24 md:px-8">
        <div className="sc-kpi-grid sc-rise max-w-4xl pt-8 md:pt-12">
          {[
            { k: "Sign-in", v: "Ready" },
            { k: "Workspace", v: "Soon" },
            { k: "QPO inbox", v: "—" },
          ].map((x) => (
            <div key={x.k} className="sc-kpi">
              <div className="k">{x.k}</div>
              <div className="v">{x.v}</div>
            </div>
          ))}
        </div>
        <section className="grid gap-12 pt-10 md:grid-cols-[1.25fr_1fr] md:pt-16">
          <div className="sc-rise">
            <p className="sc-label">Architect workspace</p>
            <h1 className="mt-5 text-4xl font-bold leading-[1.08] md:text-5xl text-[#23292e]">
              Your <span className="sc-wordmark">front door.</span>
            </h1>
            <p className="mt-3 text-sm text-[#687f8f]">Architect workspace · managed sign-in is live; full OS dashboard follows migration.</p>
            <p className="mt-6 max-w-lg text-[15px] leading-relaxed text-[#3b4751]">
              Scopify now uses managed sign-in for architects. Create an account, verify your email and manage your password securely.
              Workspace access is granted separately by Scopify and is not switched on yet.
            </p>
            <div className="mt-9 flex flex-wrap gap-3">
              <Link href="/sign-up" className="sc-btn" data-testid="button-hero-sign-up">Create account <ArrowRight className="h-4 w-4" /></Link>
              <Link href="/sign-in" className="sc-btn-ghost" data-testid="button-hero-sign-in">I already have one</Link>
            </div>
          </div>
          <div className="sc-glass sc-rise rounded-[18px] p-8 text-center" style={{ animationDelay: ".15s" }}>
            <img src={`${basePath}/scopify-mark.png`} alt="Scopify" className="mx-auto h-11 w-auto" style={{ filter: "drop-shadow(0 3px 6px rgba(0,0,0,0.12))" }} />
            <div className="sc-brass-rule my-7" />
            <p className="sc-label">What works today</p>
            <ul className="mt-5 space-y-3 text-left text-sm text-[#3b4751]">
              {["Managed sign-in and sign-up", "Email-verified identity", "Password and account settings", "Sign out on every device you choose"].map((t) => (
                <li key={t} className="flex items-start gap-3"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" style={{ color: TEAL }} />{t}</li>
              ))}
            </ul>
            <p className="mt-6 text-xs leading-relaxed text-[#687f8f]">Projects, contracts and CRM records stay closed during this migration.</p>
          </div>
        </section>

        <section className="mt-24">
          <p className="sc-label">Previews</p>
          <div className="sc-brass-rule mt-4" />
          <div className="divide-y divide-[#dbefeb]">
            {PREVIEWS.map((p, i) => (
              <a key={p.key} href={p.href} data-testid={`link-preview-${p.key}`}
                className="sc-rise group grid items-baseline gap-2 py-7 md:grid-cols-[220px_1fr_auto]" style={{ animationDelay: `${0.1 * i}s` }}>
                <span className="text-2xl font-bold text-[#1B3B2C]">{p.title}</span>
                <span className="text-sm text-[#3b4751]">{p.text}</span>
                <span className="text-xs font-semibold uppercase tracking-[0.14em] text-[#687f8f] transition-transform group-hover:translate-x-1">
                  {p.current ? "You are here" : "Open"} <ArrowRight className="inline h-3.5 w-3.5" />
                </span>
              </a>
            ))}
          </div>
        </section>
      </main>
      <footer className="pb-10 text-center text-xs text-[#687f8f]">Scopify Architect workspace</footer>
    </Ground>
  );
}

/* ───────────────────────── Auth pages ───────────────────────── */

function AuthFrame({ children }: { children: ReactNode }) {
  return (
    <Ground>
      <TopBar />
      <div className="flex justify-center px-4 pb-20 pt-4 md:pt-10">{children}</div>
    </Ground>
  );
}

function SignInPage() {
  return (
    <AuthFrame>
      {/* path must be the full browser path — Clerk reads window.location.pathname directly.
          Clerk shows Continue with Google and the email field. Both stay. */}
      <SignIn routing="path" path={`${basePath}/sign-in`} signUpUrl={`${basePath}/sign-up`} fallbackRedirectUrl={`${basePath}/user-portal`} />
    </AuthFrame>
  );
}

function SignUpPage() {
  return (
    <AuthFrame>
      <SignUp routing="path" path={`${basePath}/sign-up`} signInUrl={`${basePath}/sign-in`} fallbackRedirectUrl={`${basePath}/user-portal`} />
    </AuthFrame>
  );
}

/* ───────────────────────── Portal ───────────────────────── */

function errorStatus(err: unknown): number | undefined {
  if (err && typeof err === "object" && "status" in err) {
    const s = (err as { status: unknown }).status;
    return typeof s === "number" ? s : undefined;
  }
  return undefined;
}

function errorCopy(status?: number) {
  if (status === 401) return { title: "Session not recognised", text: "The server could not verify your sign-in. Sign out and sign in again." };
  if (status === 403) return { title: "Access refused", text: "Your identity was verified, but this account is not allowed here." };
  if (status === 503) return { title: "Service unavailable", text: "Identity verification is temporarily unavailable. Try again shortly." };
  return { title: "Could not load your identity", text: "Something went wrong reaching the server." };
}

function Row({ label, value, testId }: { label: string; value: ReactNode; testId: string }) {
  return (
    <div className="grid gap-1 py-4 sm:grid-cols-[180px_1fr]">
      <dt className="sc-label">{label}</dt>
      <dd className="text-sm text-[#23292e] break-all" data-testid={testId}>{value}</dd>
    </div>
  );
}

const ROLE_LABEL: Record<string, string> = { pending: "Not assigned", architect: "Architect", homeowner: "Homeowner", admin: "Admin" };

function UserPortalPage() {
  const { isSignedIn } = useAuth();
  const { user } = useUser();
  const session = useGetAuthSession({
    query: {
      queryKey: getGetAuthSessionQueryKey(),
      enabled: isSignedIn,
      retry: false,
      staleTime: 0,
      refetchOnWindowFocus: true,
    },
    request: { credentials: "same-origin", cache: "no-store" },
  });
  const data = session.data;
  const status = errorStatus(session.error);
  const err = errorCopy(status);
  const greeting = data?.user.name || user?.firstName || "";

  return (
    <Ground>
      <TopBar right={<>
        <Link href="/account" className="sc-btn-ghost" data-testid="link-account"><UserCog className="h-4 w-4" /> <span className="hidden sm:inline">Account</span></Link>
        <LogoutButton />
      </>} />
      <OsShell title={greeting ? `${greeting}'s workspace` : "Workspace"}>
        <p className="mt-2 text-sm text-[#3b4751]" data-testid="text-greeting">
          {greeting ? `Signed in as ${greeting}.` : "Signed in."}
        </p>

        {session.isLoading && (
          <div className="sc-glass mt-8 space-y-5 rounded-[18px] p-8" data-testid="status-loading">
            <div className="sc-skel h-4 w-40" /><div className="sc-skel h-4 w-72" /><div className="sc-skel h-4 w-56" /><div className="sc-skel h-24 w-full" />
          </div>
        )}

        {session.isError && (
          <div className="sc-glass mt-8 rounded-[18px] p-8" role="alert" data-testid="status-error">
            <p className="sc-label" style={{ color: "#F2A193" }}>{status ? `Error ${status}` : "Error"}</p>
            <h2 className="mt-2 text-xl font-bold text-[#23292e]">{err.title}</h2>
            <p className="mt-2 text-sm text-[#3b4751]">{err.text}</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <button type="button" className="sc-btn" onClick={() => session.refetch()} disabled={session.isFetching} data-testid="button-retry">
                <RefreshCw className={`h-4 w-4 ${session.isFetching ? "animate-spin" : ""}`} /> Retry
              </button>
              <LogoutButton />
            </div>
          </div>
        )}

        {data && (
          <>
            <section className="sc-glass sc-rise mt-8 rounded-[18px] p-6 md:p-8">
              <div className="flex items-center gap-2"><ShieldCheck className="h-4 w-4" style={{ color: TEAL }} /><p className="sc-label">Verified identity</p></div>
              <dl className="mt-2 divide-y divide-[#dbefeb]">
                <Row label="Name" value={data.user.name || "Not provided"} testId="text-user-name" />
                <Row label="Email" value={data.user.email} testId="text-user-email" />
                <Row label="Account ID" value={<span className="font-mono text-xs">{data.user.id}</span>} testId="text-user-id" />
              </dl>
            </section>

            <section className="sc-glass sc-rise mt-6 rounded-[18px] p-6 md:p-8" style={{ animationDelay: ".1s" }}>
              <p className="sc-label">Workspace access</p>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <span className="rounded-full px-3 py-1 text-xs font-bold uppercase tracking-[0.12em]"
                  style={data.access.status === "pending"
                    ? { border: "1px solid #dbefeb", color: "#094427" }
                    : { background: "rgba(191,227,200,0.16)", color: "#BFE3C8", border: "1.5px solid rgba(191,227,200,0.4)" }}
                  data-testid="status-access">
                  {data.access.status === "pending" ? "Pending" : "Linked"}
                </span>
                <span className="text-sm text-[#3b4751]" data-testid="text-access-role">Role: {ROLE_LABEL[data.access.role] ?? data.access.role}</span>
              </div>
              <p className="mt-4 text-sm leading-relaxed text-[#3b4751]">
                {data.access.status === "pending"
                  ? "Your account is not yet linked to a Scopify practice. Scopify assigns access manually; nothing is granted automatically on sign-up."
                  : "Your account is linked to a Scopify record. Workspace actions remain off until the migration is complete."}
              </p>
            </section>

            <section className="sc-glass sc-rise mt-6 rounded-[18px] p-6 md:p-8" style={{ animationDelay: ".2s" }}>
              <div className="flex items-center gap-2"><Lock className="h-4 w-4" style={{ color: TEAL }} /><p className="sc-label">Customer actions</p></div>
              <p className="mt-3 text-sm text-[#3b4751]" data-testid="status-customer-actions">
                {data.migration.customerActions === "disabled" ? "Disabled during the security migration." : data.migration.customerActions}
              </p>
              <p className="mt-2 text-sm text-[#687f8f]" data-testid="status-crm">
                CRM connection: live, and not accessed by this portal.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                {["Open projects", "Review consultations", "Issue contracts"].map((a) => (
                  <button key={a} type="button" className="sc-btn-ghost" disabled title="Disabled during migration" data-testid={`button-${a.toLowerCase().replace(/\s+/g, "-")}`}>
                    <Lock className="h-3.5 w-3.5" /> {a}
                  </button>
                ))}
              </div>
            </section>
          </>
        )}
      </OsShell>
    </Ground>
  );
}

/* ───────────────────────── Account ───────────────────────── */

function AccountPage() {
  const { isLoaded } = useUser();
  return (
    <Ground>
      <TopBar right={<>
        <Link href="/user-portal" className="sc-btn-ghost" data-testid="link-portal"><ArrowLeft className="h-4 w-4" /> Portal</Link>
        <LogoutButton />
      </>} />
      <main className="mx-auto max-w-5xl px-4 pb-20 pt-4">
        <p className="sc-label mb-5 px-1">Account</p>
        {!isLoaded ? (
          <div className="sc-glass space-y-4 rounded-[18px] p-8" data-testid="status-account-loading">
            <div className="sc-skel h-5 w-48" /><div className="sc-skel h-4 w-80" /><div className="sc-skel h-40 w-full" />
          </div>
        ) : (
          <div className="flex justify-center">
            <UserProfile routing="path" path={`${basePath}/account`} appearance={clerkProfileAppearance} />
          </div>
        )}
      </main>
    </Ground>
  );
}

/* ───────────────────────── Routing ───────────────────────── */

function HomeRedirect() {
  return (
    <>
      <Show when="signed-in"><Redirect to="/user-portal" /></Show>
      <Show when="signed-out"><Home /></Show>
    </>
  );
}

function UserPortal() {
  return (
    <>
      <Show when="signed-in"><UserPortalPage /></Show>
      <Show when="signed-out"><Redirect to="/" /></Show>
    </>
  );
}

function Account() {
  return (
    <>
      <Show when="signed-in"><AccountPage /></Show>
      <Show when="signed-out"><Redirect to="/" /></Show>
    </>
  );
}

function NotFound() {
  return (
    <Ground>
      <TopBar />
      <main className="mx-auto max-w-xl px-6 pt-20 text-center">
        <p className="sc-label">Missing</p>
        <h1 className="mt-3 text-3xl font-bold text-[#23292e]">That page isn&apos;t here.</h1>
        <Link href="/" className="sc-btn mt-8" data-testid="link-back-home">Back to start</Link>
      </main>
    </Ground>
  );
}

// Helps user's webview stay up-to-date when the signed-in user changes by invalidating the QueryClient cache.
function ClerkQueryClientCacheInvalidator() {
  const { addListener } = useClerk();
  const queryClient = useQueryClient();
  const prevUserIdRef = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    const unsubscribe = addListener(({ user }) => {
      const userId = user?.id ?? null;
      if (
        prevUserIdRef.current !== undefined &&
        prevUserIdRef.current !== userId
      ) {
        queryClient.clear();
      }
      prevUserIdRef.current = userId;
    });
    return unsubscribe;
  }, [addListener, queryClient]);

  return null;
}

function ClerkProviderWithRoutes() {
  const [, setLocation] = useLocation();

  return (
    <ClerkProvider
      publishableKey={clerkPubKey}
      proxyUrl={clerkProxyUrl}
      appearance={clerkAppearance}
      signInUrl={`${basePath}/sign-in`}
      signUpUrl={`${basePath}/sign-up`}
      localization={{
        signIn: { start: { title: "Architect sign-in", subtitle: "Welcome back to your Scopify workspace" } },
        signUp: { start: { title: "Create your account", subtitle: "Access is reviewed by Scopify after sign-up" } },
      }}
      routerPush={(to) => setLocation(stripBase(to))}
      routerReplace={(to) => setLocation(stripBase(to), { replace: true })}
    >
      <ClerkQueryClientCacheInvalidator />
      <Switch>
        <Route path="/" component={HomeRedirect} />
        <Route path="/sign-in/*?" component={SignInPage} />
        <Route path="/sign-up/*?" component={SignUpPage} />
        <Route path="/user-portal" component={UserPortal} />
        <Route path="/account/*?" component={Account} />
        <Route component={NotFound} />
      </Switch>
    </ClerkProvider>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <WouterRouter base={basePath}>
        <ClerkProviderWithRoutes />
      </WouterRouter>
    </QueryClientProvider>
  );
}

export default App;
