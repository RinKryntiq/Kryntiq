import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { BarChart3, Crosshair, Gauge, LayoutGrid, Library, ListOrdered, Settings, Target } from "lucide-react";

import { useHistory, useSettings } from "@/lib/store";
import { cm360 } from "@/lib/sens";
import { Button } from "@/components/ui-bits";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <div className="mt-6">
          <Link to="/" className="btn btn-primary">Go home</Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold text-foreground">This page didn't load</h1>
        <div className="mt-6 flex justify-center gap-2">
          <Button variant="primary" onClick={() => { router.invalidate(); reset(); }}>Try again</Button>
          <a href="/" className="btn btn-ghost">Go home</a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Crosshair Lab — FPS Aim Trainer" },
      { name: "description", content: "Browser aim trainer for Valorant and CS2 with real sensitivity matching." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "icon", href: "/favicon.ico", type: "image/x-icon" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600&family=JetBrains+Mono:wght@400;500&display=swap" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

const NAV = [
  { to: "/", label: "Dashboard", icon: LayoutGrid },
  { to: "/play", label: "Play", icon: Crosshair },
  { to: "/routines", label: "Routines", icon: ListOrdered },
  { to: "/library", label: "Training Library", icon: Library },
  { to: "/calibration", label: "Sensitivity", icon: Gauge },
  { to: "/stats", label: "Statistics", icon: BarChart3 },
  { to: "/plan", label: "Training Plan", icon: Target },
  { to: "/settings", label: "Settings", icon: Settings },
] as const;

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const [settings] = useSettings();
  const history = useHistory();
  const [storageFailure, setStorageFailure] = useState(false);
  useEffect(() => {
    const onFailure = () => setStorageFailure(true);
    window.addEventListener("kryntiq:storage-error", onFailure);
    return () => window.removeEventListener("kryntiq:storage-error", onFailure);
  }, []);
  return (
    <QueryClientProvider client={queryClient}>
      <div className="desktop-notice"><p>Crosshair Lab works on desktop with a mouse.</p></div>
      <div className="desktop-app">
        <aside className="app-sidebar">
          <Link to="/" className="flex items-center gap-3 px-5 py-8 text-lg font-semibold"><Crosshair size={23} /><span>Crosshair Lab</span></Link>
          <div className="label-caps px-5 pb-3">Training workspace</div>
          <nav className="flex flex-col gap-1 px-3">
            {NAV.map((n) => <Link key={n.to} to={n.to} className="nav-link" activeOptions={{ exact: n.to === "/" }}><n.icon size={17} />{n.label}</Link>)}
          </nav>
          <div className="mt-auto border-t border-border p-5">
            <div className="mb-2 flex items-center gap-2 text-sm"><Target size={15} />{settings.profile.game === "custom" ? "Custom profile" : settings.profile.game.toUpperCase()}</div>
            <div className="metric text-xs text-muted-foreground">{settings.profile.sens} sens · {settings.profile.dpi} DPI</div>
            <div className="mt-2 text-xs text-muted-foreground">{cm360(settings.profile).toFixed(2)} cm/360 · {history.length} sessions</div>
            <div className="mt-4 text-xs text-muted-foreground">Saved on this device</div>
          </div>
        </aside>
        <main className="app-main">
          {storageFailure && <div role="alert" className="border-b border-destructive/40 bg-background px-6 py-3 text-sm text-destructive">
            Browser storage is full or unavailable. Recent settings or sessions may not survive a refresh.
            <button className="ml-3 underline" onClick={() => setStorageFailure(false)}>Dismiss</button>
          </div>}
          <div className="page-content"><Outlet /></div>
        </main>
      </div>
    </QueryClientProvider>
  );
}
