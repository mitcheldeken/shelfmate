import { createRootRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";
import { useConvexAuth } from "convex/react";
import { useAuthActions } from "@convex-dev/auth/react";
import { BookOpen, LayoutDashboard, LibraryBig, List, LogOut, Monitor, Moon, Scale, Search, Settings, Sun } from "lucide-react";
import clsx from "clsx";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { BookSheet } from "@/components/BookSheet";
import { PaletteProvider, useAddTarget } from "@/components/CommandPalette";
import { Login } from "@/components/Login";
import { forget, hasSnapshot } from "@/lib/cache";
import { useQuery } from "@/lib/live";
import { SAMPLE } from "@/lib/sample";
import { useTheme } from "@/lib/theme";

type RootSearch = { book?: string };

export const Route = createRootRoute({
  validateSearch: (s: Record<string, unknown>): RootSearch => ({ book: typeof s.book === "string" ? s.book : undefined }),
  component: Root,
});

function Root() {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const signedOut = !isLoading && !isAuthenticated;
  useEffect(() => {
    if (signedOut) void forget(); // the snapshot belongs to the session
  }, [signedOut]);
  // A device that has had the shelf open shows it straight away, from its snapshot, while the session is confirmed.
  if (isAuthenticated || (isLoading && hasSnapshot()))
    return (
      <PaletteProvider>
        <Shell />
      </PaletteProvider>
    );
  if (isLoading)
    return (
      <div className="grid min-h-dvh place-items-center text-muted">
        <span className="text-[15px]">Opening your shelf…</span>
      </div>
    );
  return <Login />;
}

function Shell() {
  const { book } = Route.useSearch();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const isBoard = /^\/boards\/[^/]+/.test(path);
  return (
    <div className={clsx("min-h-dvh", isBoard && "flex h-dvh flex-col overflow-hidden")}>
      <Warm />
      <TopBar hideOnPhone={isBoard} />
      <Outlet />
      {!isBoard && <Dock hidden={!!book} />}
      {book && <BookSheet key={book} bookId={book as Id<"books">} />}
    </div>
  );
}

/**
 * Keeps the whole shelf subscribed for as long as the app is open: every section and every board. Moving between
 * them never waits on a fetch, and the snapshot on this device covers screens that have not been visited yet.
 */
function Warm() {
  useQuery(api.books.list);
  useQuery(api.lists.all);
  useQuery(api.profile.get);
  useQuery(api.council.queue);
  useQuery(api.council.trigger);
  const boards = useQuery(api.boards.all);
  return boards?.map((b) => <WarmBoard key={b._id} boardId={b._id} />);
}

function WarmBoard({ boardId }: { boardId: Id<"boards"> }) {
  useQuery(api.boards.get, { boardId });
  return null;
}

function useTabs() {
  const queue = useQuery(api.council.queue);
  const path = useRouterState({ select: (s) => s.location.pathname });
  const waiting = (queue?.awaiting ?? 0) + (queue?.partial ?? 0);
  // `dock` is the phone label: a dock cell is ~55px on a 375px phone, too narrow for "Everything" inside its pill.
  return [
    { to: "/", label: "Everything", dock: "Shelf", icon: LibraryBig, on: path === "/", badge: 0 },
    { to: "/next", label: "Next", dock: "Next", icon: BookOpen, on: path.startsWith("/next") || path.startsWith("/compare"), badge: 0 },
    { to: "/lists", label: "Lists", dock: "Lists", icon: List, on: path.startsWith("/lists"), badge: 0 },
    { to: "/boards", label: "Boards", dock: "Boards", icon: LayoutDashboard, on: path.startsWith("/boards"), badge: 0 },
    { to: "/council", label: "Council", dock: "Council", icon: Scale, on: path.startsWith("/council"), badge: waiting },
  ] as const;
}

/** Desk screens: sticky bar with search and tabs. Phones: a slim bar that scrolls away; tabs and search live in the Dock. */
function TopBar({ hideOnPhone }: { hideOnPhone: boolean }) {
  const { open, target } = useAddTarget();
  const tabs = useTabs();
  const label = (t: (typeof tabs)[number]) => (t.badge ? `${t.label} · ${t.badge}` : t.label);
  return (
    <header className={clsx("z-20 pt-[env(safe-area-inset-top)] roomy:sticky roomy:top-0 roomy:bg-bg/85 roomy:backdrop-blur-md", hideOnPhone && "compact:hidden")}>
      <div className="mx-auto flex h-14 max-w-[1680px] items-center gap-3 px-4 md:gap-6 md:px-8 roomy:h-[68px]">
        <Link to="/" className="flex items-center gap-2 text-[19px] font-semibold tracking-[-0.03em]">
          <Mark /> <span>shelfmate</span>
        </Link>
        {SAMPLE && <span title="Invented reader and scores. Changes last until you reload." className="rounded-full px-2.5 py-0.5 text-[12px] whitespace-nowrap text-ink-2 ring-1 ring-line-strong">Sample<span className="max-[374px]:sr-only"> data</span></span>}
        <button
          onClick={open}
          className="mx-auto hidden h-10 max-w-[520px] min-w-0 flex-1 items-center gap-2.5 rounded-full bg-surface px-4 text-left text-[14px] text-muted shadow-card ring-1 ring-line transition-colors hover:text-ink-2 roomy:flex"
        >
          <Search size={16} />
          <span className="flex-1 truncate">{SAMPLE ? "Search the sample shelf…" : target ? `Add a book to ${target.label}…` : "Search your shelf or add a book…"}</span>
          <kbd className="hidden rounded-md bg-surface-2 px-1.5 py-0.5 font-sans text-[11.5px] text-muted md:inline">⌘K</kbd>
        </button>
        <nav className="hidden items-center gap-1 lg:flex" aria-label="Sections">
          {tabs.map((t) => (
            <Link
              key={t.to}
              to={t.to}
              className={clsx("rounded-full px-3.5 py-1.5 text-[13.5px] transition-colors", t.on ? "bg-ink text-bg" : "text-ink-2 hover:bg-surface")}
            >
              {label(t)}
            </Link>
          ))}
        </nav>
        <UserMenu />
      </div>
      {/* pt-1/-mt-1: the scrolling row clips vertically too; this is room for a tab's focus ring. */}
      <nav className="-mt-1 hidden gap-1 overflow-x-auto px-4 pt-1 pb-2 md:px-8 roomy:max-lg:flex" aria-label="Sections">
        {tabs.map((t) => (
          <Link key={t.to} to={t.to} className={clsx("rounded-full px-3 py-1 text-[13px] whitespace-nowrap", t.on ? "bg-ink text-bg" : "text-ink-2")}>
            {label(t)}
          </Link>
        ))}
      </nav>
    </header>
  );
}

/** Phone navigation: a floating tab bar in thumb reach, with search/add as its own button. Steps aside while a book sheet is open. */
function Dock({ hidden }: { hidden: boolean }) {
  const { open, target } = useAddTarget();
  const tabs = useTabs();
  return (
    <nav
      aria-label="Sections"
      inert={hidden}
      className={clsx(
        "pointer-events-none fixed inset-x-0 bottom-0 z-20 flex justify-center gap-2 pr-[max(12px,env(safe-area-inset-right))] pb-[max(12px,env(safe-area-inset-bottom))] pl-[max(12px,env(safe-area-inset-left))] transition-[opacity,translate] duration-300 ease-out roomy:hidden",
        hidden && "translate-y-4 opacity-0",
      )}
    >
      <div className="pointer-events-auto flex h-[60px] max-w-[440px] min-w-0 flex-1 gap-0.5 rounded-full bg-surface/85 p-1 shadow-pop ring-1 ring-line backdrop-blur-xl">
        {tabs.map((t) => (
          <Link
            key={t.to}
            to={t.to}
            aria-current={t.on ? "page" : undefined}
            aria-label={t.badge ? `${t.dock}, ${t.badge} waiting` : t.dock}
            className={clsx(
              "flex min-w-fit flex-1 flex-col items-center justify-center gap-1 rounded-full text-[10.5px] leading-none font-medium tracking-[-0.01em] transition-[background-color,color,scale] duration-150 active:scale-[0.96]",
              t.on ? "bg-ink text-bg" : "text-ink-2 active:bg-surface-2",
            )}
          >
            <span className="relative">
              <t.icon size={20} strokeWidth={t.on ? 2.1 : 1.8} aria-hidden />
              {t.badge > 0 && (
                <span
                  className={clsx(
                    "absolute -top-1.5 left-[calc(100%-7px)] grid h-4 min-w-4 place-items-center rounded-full bg-warn-bg px-1 text-[10px] font-semibold text-warn tabular ring-2",
                    t.on ? "ring-ink" : "ring-surface",
                  )}
                >
                  {t.badge}
                </span>
              )}
            </span>
            <span className="max-w-full truncate px-0.5">{t.dock}</span>
          </Link>
        ))}
      </div>
      <button
        onClick={open}
        aria-label={SAMPLE ? "Search the sample shelf" : target ? `Add a book to ${target.label}` : "Search your shelf or add a book"}
        className="pointer-events-auto grid size-[60px] shrink-0 place-items-center rounded-full bg-surface/85 text-ink shadow-pop ring-1 ring-line backdrop-blur-xl transition-[scale] duration-150 active:scale-95"
      >
        <Search size={22} strokeWidth={2} />
      </button>
    </nav>
  );
}

function UserMenu() {
  const [theme, setTheme] = useTheme();
  const { signOut } = useAuthActions();
  const next = theme === "system" ? "light" : theme === "light" ? "dark" : "system";
  const Icon = theme === "system" ? Monitor : theme === "light" ? Sun : Moon;
  return (
    <div className="ml-auto flex shrink-0 items-center gap-0.5 roomy:ml-0">
      <button onClick={() => setTheme(next)} className="grid size-10 place-items-center rounded-full text-ink-2 hover:bg-surface active:bg-surface roomy:size-auto roomy:p-2" title={`Theme: ${theme} (switch to ${next})`} aria-label="Switch theme">
        <Icon size={17} />
      </button>
      <Link to="/settings" className="grid size-10 place-items-center rounded-full text-ink-2 hover:bg-surface active:bg-surface roomy:size-auto roomy:p-2" title="Profile & settings" aria-label="Profile and settings">
        <Settings size={17} />
      </Link>
      {!SAMPLE && (
        <button onClick={() => void signOut()} className="hidden rounded-full p-2 text-ink-2 hover:bg-surface md:block" title="Sign out" aria-label="Sign out">
          <LogOut size={17} />
        </button>
      )}
    </div>
  );
}

export function Mark() {
  return (
    <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden>
      <rect width="32" height="32" rx="8" fill="var(--ink)" />
      <rect x="8" y="7" width="6" height="18" rx="1" fill="#e9b872" />
      <rect x="15" y="9" width="5" height="16" rx="1" fill="var(--bg)" />
      <rect x="21" y="8.5" width="4" height="16.5" rx="1" transform="rotate(8 23 17)" fill="#7fa7c4" />
    </svg>
  );
}
