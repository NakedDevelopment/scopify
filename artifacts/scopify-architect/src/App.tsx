import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ClerkProvider, SignUp, Show, UserProfile, useClerk, useAuth, useSignIn, useUser } from "@clerk/react";
import { publishableKeyFromHost } from "@clerk/react/internal";
import { Switch, Route, Redirect, Link, useLocation, useRoute, Router as WouterRouter } from "wouter";
import { QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { useGetAuthSession, getGetAuthSessionQueryKey } from "@workspace/api-client-react";
import { ArrowRight, ArrowLeft, LogOut, RefreshCw, ShieldCheck, UserCog } from "lucide-react";
import { queryClient } from "./lib/queryClient";
import { ScopifyOsApp } from "./os/ScopifyOsApp";
import { OsLogo } from "./os/Wordmark";
import { DemoToolbar, OsIcon } from "./os/osIcons";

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

// Legacy browser-stored "sessions" are never trusted; purge them once on load.
try {
  window.localStorage.removeItem("scopify-os-session");
  window.sessionStorage.removeItem("scopify-os-session");
} catch {
  /* storage unavailable */
}

const FOREST = "#233a2d";
const TEAL = "#548c6b";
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

function Ground({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`sc-ground relative min-h-[100dvh] ${className}`} style={{ fontFamily: FONT }}>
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
                <span className="text-2xl font-bold text-[#094427]">{p.title}</span>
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
    <div
      className="os-auth"
      style={{
        minHeight: "100vh",
        display: "grid",
        gridTemplateColumns: "1fr 1fr",
      }}
    >
      <div
        style={{
          background: `linear-gradient(180deg,rgba(31,51,39,.55),rgba(31,51,39,.92)),url(${basePath}/proto-img/home-07.jpg) center/cover`,
          color: "#fff",
          padding: 48,
          display: "flex",
          flexDirection: "column",
          minHeight: 420,
        }}
      >
        <Link href="/" className="logo" aria-label="Scopify home">
          <OsLogo height={32} light />
        </Link>
        <div style={{ marginTop: "auto" }}>
          <p className="eb" style={{ color: "var(--gold-soft)" }}>
            Scopify OS · for architects
          </p>
          <h1
            style={{
              fontSize: "clamp(40px,4.6vw,64px)",
              lineHeight: 1,
              fontWeight: 800,
              letterSpacing: "-.04em",
              margin: 0,
            }}
          >
            Budgets that knock, <span className="it" style={{ color: "var(--gold-soft)" }}>already priced.</span>
          </h1>
          <p style={{ fontSize: 18, color: "rgba(255,255,255,.75)", maxWidth: 460, lineHeight: 1.55, marginTop: 20, marginBottom: 18 }}>
            Homeowners arrive with a room-by-room construction cost and the goals they care about. You decide who to meet.
          </p>
        </div>
      </div>
      <div style={{ display: "grid", placeItems: "center", padding: "40px 24px" }}>
        <div style={{ width: "100%", maxWidth: 420 }}>{children}</div>
      </div>
    </div>
  );
}

function SignInPage() {
  const { signIn } = useSignIn();
  const [email, setEmail] = useState("dana@hollowarch.com");
  const [password, setPassword] = useState("prototype");
  const [error, setError] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    const result = await signIn.password({ identifier: email, password });
    if (result.error) {
      setError(result.error.longMessage || result.error.message || "Sign-in didn’t go through.");
      return;
    }
    if (signIn.status === "complete") {
      const done = await signIn.finalize();
      if (done.error) {
        setError(done.error.longMessage || done.error.message || "Could not start the session.");
        return;
      }
      window.location.assign(`${basePath}/user-portal`);
    }
  }

  return (
    <AuthFrame>
      <h2 className="h2">
        Sign in to <span className="it">Scopify OS.</span>
      </h2>
      <p className="lede" style={{ marginBottom: 28 }}>
        Use the email on your practice account.
      </p>
      <form onSubmit={(e) => void submit(e)}>
        <div className="blk" style={{ marginBottom: 18 }}>
          <div className="field-l">Email</div>
          <input className="inp" id="osem" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="blk" style={{ marginBottom: 22 }}>
          <div className="field-l">
            Password{" "}
            <small>
              <button type="button" className="link" style={{ fontWeight: 600 }}>
                Forgot?
              </button>
            </small>
          </div>
          <input className="inp" id="ospw" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        {error ? (
          <p className="help" style={{ color: "var(--error)" }}>
            {error}
          </p>
        ) : null}
        <button className="btn btn-d" style={{ width: "100%" }} type="submit">
          Sign in <OsIcon name="arrow" />
        </button>
      </form>
      <DemoToolbar />
      <p className="help" style={{ textAlign: "center", marginTop: 18 }}>
        New to Scopify? Your Scopify rep sets up your practice account.
      </p>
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

  const portalEmail = data?.user.email || user?.primaryEmailAddress?.emailAddress;
  const canLoadDashboard = Boolean(isSignedIn) && Boolean(portalEmail);

  return (
    <>
      {(session.isLoading || session.isError) && !canLoadDashboard ? (
        <Ground className="sc-os-ground">
          <TopBar right={<LogoutButton />} />
          <main className="mx-auto max-w-3xl px-5 pb-20 pt-4">
          {session.isLoading && (
            <div className="sc-glass space-y-5 rounded-[18px] p-8" data-testid="status-loading">
              <div className="sc-skel h-4 w-40" /><div className="sc-skel h-4 w-72" /><div className="sc-skel h-24 w-full" />
            </div>
          )}
          {session.isError && (
            <div className="sc-glass rounded-[18px] p-8" role="alert" data-testid="status-error">
              <p className="sc-label" style={{ color: "#F2A193" }}>{status ? `Error ${status}` : "Error"}</p>
              <h2 className="mt-2 text-xl font-bold text-[#23292e]">{err.title}</h2>
              <p className="mt-2 text-sm text-[#3b4751]">{err.text}</p>
              <button type="button" className="sc-btn mt-6" onClick={() => session.refetch()} disabled={session.isFetching} data-testid="button-retry">
                <RefreshCw className={`h-4 w-4 ${session.isFetching ? "animate-spin" : ""}`} /> Retry
              </button>
            </div>
          )}
          </main>
        </Ground>
      ) : (
        <OsPortalBody
          basePath={basePath}
          displayName={greeting || "Architect"}
          email={portalEmail}
          enabled={canLoadDashboard}
          accessPending={data?.access.status === "pending"}
        />
      )}
    </>
  );
}

function OsPortalBody({
  basePath,
  displayName,
  email,
  enabled,
  accessPending,
}: {
  basePath: string;
  displayName: string;
  email?: string;
  enabled: boolean;
  accessPending?: boolean;
}) {
  const [, setLocation] = useLocation();
  const [dealMatch, dealParams] = useRoute("/user-portal/deal/:dealId");
  const [roomMatch, roomParams] = useRoute("/user-portal/room/:dealId");
  const dealId = dealMatch && dealParams ? dealParams.dealId : undefined;
  const roomId = roomMatch && roomParams ? roomParams.dealId : undefined;
  const qs = typeof window !== "undefined" ? window.location.search : "";
  const practiceTab =
    typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("ptab") || undefined : undefined;

  return (
    <ScopifyOsApp
      basePath={basePath}
      displayName={displayName}
      email={email}
      enabled={enabled}
      dealId={dealId}
      roomId={roomId}
      practiceTab={practiceTab}
      onDealBack={() => setLocation(`/user-portal${qs}`)}
      footer={
        accessPending ? (
          <p className="mt-10 text-xs text-[#687f8f]" data-testid="status-access">
            Practice access is pending manual approval — inbox data appears once your account is linked.
          </p>
        ) : null
      }
    />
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

function UserPortalFixturePreview() {
  const [, setLocation] = useLocation();
  const [dealMatch, dealParams] = useRoute("/user-portal/deal/:dealId");
  const [roomMatch, roomParams] = useRoute("/user-portal/room/:dealId");
  const practiceTab = new URLSearchParams(window.location.search).get("ptab") || undefined;
  return (
    <ScopifyOsApp
      basePath={basePath}
      displayName="Dana Hollow"
      email="fixture@example.com"
      enabled
      dealId={dealMatch && dealParams ? dealParams.dealId : undefined}
      roomId={roomMatch && roomParams ? roomParams.dealId : undefined}
      practiceTab={practiceTab}
      onDealBack={() => setLocation("/user-portal?v3fixture=1")}
    />
  );
}

function UserPortal() {
  const v3Fixture =
    typeof window !== "undefined" && new URLSearchParams(window.location.search).get("v3fixture") === "1";
  if (v3Fixture) return <UserPortalFixturePreview />;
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
        <Route path="/user-portal/deal/:dealId" component={UserPortal} />
        <Route path="/user-portal/room/:dealId" component={UserPortal} />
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
