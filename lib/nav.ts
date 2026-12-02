/** The navigation, as plain data: the sidebar and top bar are drawn from it, and search lists its pages. */
export type NavLink = { href: string; label: string; children?: Array<{ href: string; label: string }> };
export const GROUPS: Array<{ id: string; label: string; links: NavLink[] }> = [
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
      { href: "/hospitals", label: "Hospitals" },
    ],
  },
  { id: "reports", label: "Reports", links: [{ href: "/explore", label: "Data explorer" }, { href: "/reports/launches", label: "Product launches" }, { href: "/reports/filings", label: "State filings (SERFF)" }, { href: "/reports/pack", label: "Monthly pack" }, { href: "/reports/operating-model", label: "Operating model" }] },
  { id: "sales", label: "Sales", links: [{ href: "/accounts", label: "In play", children: [{ href: "/accounts", label: "Renewing accounts" }, { href: "/accounts/brokers", label: "Broker league table" }, { href: "/accounts/score", label: "How the score works" }] }, { href: "/accounts/flows", label: "Wins and losses" }, { href: "/employers", label: "Employers" }] },
  {
    id: "settings", label: "Settings", links: [
      { href: "/settings", label: "Workspace" },
      { href: "/settings/account", label: "Your account" },
      { href: "/sources", label: "Sources" },
      { href: "/alerts", label: "Alerts" },
      { href: "/settings/usage", label: "Usage" },
      { href: "/glossary", label: "Glossary and methods" },
    ],
  },
];

/** Every page in the navigation, for search. */
export const NAV_PAGES: Array<{ label: string; href: string; group: string }> = GROUPS.flatMap((g) => g.links.flatMap((l) => [{ label: l.label, href: l.href, group: g.label }, ...(l.children ?? []).filter((c) => c.href !== l.href).map((c) => ({ label: `${l.label}: ${c.label}`, href: c.href, group: g.label }))]));

