"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { Avatar } from "./Avatar";
import { Brand } from "./Brand";

type NavLink = { href: string; label: string; children?: Array<{ href: string; label: string }> };
const GROUPS: Array<{ id: string; label: string; links: NavLink[] }> = [
  {
    id: "review", label: "Market review", links: [
      { href: "/updates", label: "Updates" },
      { href: "/competitors", label: "Competitors", children: [{ href: "/competitors", label: "Overview" }, { href: "/competitors/strategy", label: "Strategy" }, { href: "/competitors/battlecards", label: "Battlecards" }, { href: "/competitors/products", label: "Products" }] },
      { href: "/market", label: "Market" },
      { href: "/ai-watch", label: "AI watch", children: [{ href: "/ai-watch", label: "Monthly briefing" }, { href: "/ai-watch/feed", label: "All signals" }] },
    ],
  },
  {
    id: "pricing", label: "Networks & pricing", links: [
      { href: "/leverage", label: "Leverage" },
      { href: "/rates", label: "Prices", children: [{ href: "/rates", label: "Compare hospitals" }, { href: "/rates/explore", label: "Explore a code" }, { href: "/rates/download", label: "Download tables" }] },
      { href: "/networks", label: "Networks" },
    ],
  },
  { id: "reports", label: "Reports", links: [{ href: "/explore", label: "Data explorer" }, { href: "/reports/launches", label: "Product launches" }, { href: "/reports/filings", label: "State filings (SERFF)" }, { href: "/reports/pack", label: "Monthly pack" }] },
  { id: "sales", label: "Sales", links: [{ href: "/accounts", label: "In play", children: [{ href: "/accounts", label: "Renewing accounts" }, { href: "/accounts/brokers", label: "Broker league table" }, { href: "/accounts/score", label: "How the score works" }] }, { href: "/accounts/flows", label: "Wins and losses" }, { href: "/employers", label: "Employers" }] },
  {
    id: "settings", label: "Settings", links: [
      { href: "/settings", label: "Workspace" },
      { href: "/settings/account", label: "Your account" },
      { href: "/sources", label: "Sources" },
      { href: "/alerts", label: "Alerts" },
    ],
  },
];
const HOME = { href: "/home", label: "Home" };
const ALL = [HOME, ...GROUPS.flatMap((g) => g.links)];

/** The most specific link matching the current path (so /settings/account doesn't also light up /settings). */
function activeHref(path: string) {
  if (path.startsWith("/signals")) return "/updates";
  return ALL.map((l) => l.href).filter((h) => path === h || path.startsWith(h + "/")).sort((a, b) => b.length - a.length)[0];
}

type Props = { workspaceId: string; workspace: string; workspaceIcon: string | null; workspaces: { id: string; name: string }[]; email: string; userName: string | null; userIcon: string | null; role: string; children: React.ReactNode };

/**
 * Two-level navigation: the dark top bar picks a section, the light sidebar lists that section's pages
 * (sub-pages nest under their parent). Home and pages outside any section have no sidebar.
 */
export function Nav({ workspaceId, workspace, workspaceIcon, workspaces, email, userName, userIcon, role, children }: Props) {
  const path = usePathname();
  const router = useRouter();
  const current = activeHref(path);
  // Sections of the page being read: any element in the page marked data-toc is listed under its page in the sidebar,
  // and the one in view is highlighted.
  const [toc, setToc] = useState<Array<{ id: string; label: string }>>([]);
  const [here, setHere] = useState<string | null>(null);
  useEffect(() => {
    const main = document.querySelector("main");
    if (!main) return;
    // Sections are the elements a page marks with data-toc; a page that marks none is read from its h2 headings.
    const sections = (): HTMLElement[] => {
      const marked = [...main.querySelectorAll<HTMLElement>("[data-toc][id]")];
      if (marked.length) return marked;
      const used = new Set<string>();
      return [...main.querySelectorAll<HTMLElement>("h2")].filter((h) => h.offsetParent !== null && !h.closest("form, dialog, details:not([open]), [data-no-toc]") && (h.textContent ?? "").trim().length > 1).slice(0, 14).map((h) => {
        if (!h.id) { const base = `s-${(h.textContent ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "section"}`; let id = base, n = 2; while (used.has(id) || (document.getElementById(id) && document.getElementById(id) !== h)) id = `${base}-${n++}`; h.id = id; }
        used.add(h.id);
        return h;
      });
    };
    const label = (e: HTMLElement) => { const t = (e.dataset.toc ?? (e.textContent ?? "").split(" · ")[0]).trim(); return t.length > 34 ? `${t.slice(0, 32).trimEnd()}…` : t; };
    const read = () => {
      const next = sections().map((e) => ({ id: e.id, label: label(e) }));
      setToc((cur) => (cur.length === next.length && cur.every((x, i) => x.id === next[i].id && x.label === next[i].label) ? cur : next));
    };
    const spy = () => {
      let cur: string | null = null;
      for (const e of sections()) if (e.getBoundingClientRect().top < 140) cur = e.id;
      setHere(cur);
    };
    read(); spy();
    const mo = new MutationObserver(read);
    mo.observe(main, { childList: true, subtree: true });
    window.addEventListener("scroll", spy, { passive: true });
    return () => { mo.disconnect(); window.removeEventListener("scroll", spy); };
  }, [path]);
  const tocLinks = toc.length > 1 && (
    <div className="hidden md:ml-6 md:mt-1 md:flex md:flex-col md:border-l md:border-stone-200">
      {toc.map((t) => <a key={t.id} href={`#${t.id}`} aria-current={here === t.id ? "location" : undefined} className={`-ml-px border-l py-1 pl-3 text-[13px] ${here === t.id ? "border-ink font-medium text-stone-900" : "border-transparent text-stone-500 hover:text-stone-900"}`}>{t.label}</a>)}
    </div>
  );
  const reader = role === "BRIEFING"; // sees the monthly AI briefing only: no sections, no sidebar, no settings
  const section = reader ? null : GROUPS.find((g) => g.links.some((l) => l.href === current)) ?? null;
  async function switchTo(id: string) {
    await api("POST", "/auth/switch", { workspaceId: id });
    router.replace("/home");
    router.refresh();
  }
  async function logout() {
    await api("POST", "/auth/logout");
    router.replace("/login");
    router.refresh();
  }
  const tab = (on: boolean) => `whitespace-nowrap py-3 text-sm md:py-4 ${on ? "font-semibold text-white shadow-[inset_0_-3px_0_#F2A33A]" : "text-stone-300 hover:text-white"}`;
  const side = (on: boolean, sub = false) => `whitespace-nowrap rounded-md px-3 text-sm ${sub ? "py-1.5 md:ml-3" : "py-2"} ${on ? "bg-white font-semibold text-stone-900 ring-1 ring-stone-200" : "text-stone-600 hover:text-stone-900"}`;
  return (
    <>
      <header className="bg-ink text-white print:hidden">
        <div className="flex flex-wrap items-center gap-x-7 px-4 md:px-6">
          <Link href={reader ? "/ai-watch" : "/home"} aria-label="Home" className="py-3"><Brand invert /></Link>
          <nav aria-label="Sections" className="order-last flex w-full gap-6 overflow-x-auto md:order-none md:w-auto md:flex-1">
            {reader ? <Link href="/ai-watch" className={tab(true)}>AI briefing</Link> : <Link href={HOME.href} className={tab(current === HOME.href)}>Home</Link>}
            {!reader && GROUPS.filter((g) => g.id !== "settings").map((g) => (
              <Link key={g.id} href={g.links[0].href} aria-current={section?.id === g.id ? "page" : undefined} className={tab(section?.id === g.id)}>{g.label}</Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-4 text-sm">
            {!reader && <Link href="/settings" className={section?.id === "settings" ? "font-semibold text-white" : "text-stone-300 hover:text-white"}>Settings</Link>}
            {workspaces.length > 1 ? (
              <select aria-label="Switch workspace" className="hidden max-w-40 truncate rounded bg-transparent text-stone-300 outline-none hover:text-white sm:block" value={workspaceId} onChange={(e) => switchTo(e.target.value)}>
                {workspaces.map((w) => <option key={w.id} value={w.id} className="text-stone-900">{w.name}</option>)}
              </select>
            ) : (
              <span className="hidden items-center gap-2 text-stone-300 sm:flex"><Avatar icon={workspaceIcon} name={workspace} size={20} square />{workspace}</span>
            )}
            {reader ? <span title={`${userName || email} · briefing reader`}><Avatar icon={userIcon} name={userName || email} size={24} /></span> : <Link href="/settings/account" title={`Your account · ${userName || email} · ${role.toLowerCase()}`} aria-label="Your account"><Avatar icon={userIcon} name={userName || email} size={24} /></Link>}
            <button onClick={logout} className="text-stone-300 hover:text-white">Sign out</button>
          </div>
        </div>
      </header>
      <div className="flex-1 md:flex">
        {section && (
          <aside className="border-b border-stone-200 bg-stone-50 print:hidden md:w-52 md:shrink-0 md:border-b-0 md:border-r">
            <div className="md:sticky md:top-0 md:pb-6">
              <div className="hidden px-6 pb-2 pt-6 text-xs font-semibold text-stone-500 md:block">{section.label}</div>
              <nav aria-label={section.label} className="flex gap-1 overflow-x-auto p-2 md:flex-col md:gap-0.5 md:px-3 md:py-0">
                {section.links.map((l) => {
                  const on = current === l.href;
                  // A page with sub-pages lists them underneath while you're on it; the sub-page you're on is the highlighted one.
                  const child = on && l.children ? l.children.filter((c) => path === c.href || path.startsWith(c.href + "/")).sort((x, y) => y.href.length - x.href.length)[0] ?? l.children[0] : null;
                  return on && l.children ? (
                    <div key={l.href} className="flex gap-1 md:flex-col md:gap-0.5">
                      <Link href={l.href} className="whitespace-nowrap px-3 py-2 text-sm font-semibold text-stone-900">{l.label}</Link>
                      {l.children.map((c) => <div key={c.href} className="contents md:block"><Link href={c.href} aria-current={child?.href === c.href ? "page" : undefined} className={`${side(child?.href === c.href, true)} md:block`}>{c.label}</Link>{child?.href === c.href && tocLinks}</div>)}
                    </div>
                  ) : (
                    <div key={l.href} className="contents md:block"><Link href={l.href} aria-current={on ? "page" : undefined} className={`${side(on)} md:block`}>{l.label}</Link>{on && tocLinks}</div>
                  );
                })}
              </nav>
            </div>
          </aside>
        )}
        {!section && reader && toc.length > 1 && (
          <aside className="hidden border-r border-stone-200 bg-stone-50 print:hidden md:block md:w-52 md:shrink-0">
            <div className="sticky top-0 pb-6"><div className="px-6 pb-2 pt-6 text-xs font-semibold text-stone-500">On this page</div><div className="px-3">{tocLinks}</div></div>
          </aside>
        )}
        {children}
      </div>
    </>
  );
}
