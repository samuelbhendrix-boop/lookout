import Link from "next/link";

export const metadata = { title: "Glossary and methods" };

const TERMS: Array<[string, string]> = [
  ["Fully insured", "The employer or person pays a premium and the insurer carries the risk of the claims. Most of the public figures on this site describe fully insured business, because insurers must file it."],
  ["Self-funded (ASO)", "The employer pays its own claims and hires a carrier or administrator to run the plan (administrative services only). Much less is filed publicly, so self-funded figures here are thinner and partly estimated."],
  ["Individual, small group, large group", "The three insured market segments. Individual is coverage people buy for themselves. Small group is employers up to 50 employees in most states. Large group is everything bigger."],
  ["Members, covered lives, participants", "Counts of people. Members and covered lives count everyone covered, dependants included. Participants, used in employer filings, counts employees and former employees, not their dependants."],
  ["Share", "A carrier's members divided by all members in the same state and segment that the filings show."],
  ["Loss ratio", "Claims paid divided by premium collected. At 90%, the carrier paid out 90 cents of every premium dollar. High means thin margins and pressure to raise rates; low means room to cut price."],
  ["Premium PMPM", "Premium per member per month: total premium divided by member months. The basic measure of what coverage costs."],
  ["Rate filing", "A carrier's request to a state regulator to change premiums for the coming year, with its justification. Individual and small-group filings are public for every state; large-group filings only in some."],
  ["SERFF", "The system insurers use to file rates and policy forms with state insurance departments. A filing's tracking number identifies it."],
  ["Form 5500, Schedule A and Schedule C", "The annual report employer benefit plans file with the US Department of Labor. Schedule A lists insurance contracts: carrier, premium, people covered, brokers and their pay. Schedule C lists service providers paid by the plan, which names the administrator of some self-funded plans."],
  ["Broker of record", "The broker named on an employer's insurance contract. On this site it is the broker listed on Schedule A for the plan's main medical carrier."],
  ["Price transparency files", "Files carriers and hospitals must publish listing the prices they have negotiated. Carriers publish theirs monthly (often called machine-readable files); hospitals publish their own. They are very large and inconsistent, so the site reads a fixed basket of common services."],
  ["Negotiated rate", "The price a carrier has agreed to pay a hospital or doctor for a service, as opposed to the hospital's list price."],
  ["Multiple of Medicare", "A negotiated price divided by what Medicare pays for the same service. 1.5× means 50% more than Medicare. It lets prices for different services and hospitals be compared on one scale."],
  ["Network", "The hospitals and doctors a plan covers at its best rates. A hospital dropping out of a carrier's network is a selling point for its competitors in that area."],
  ["Exchange", "The state or federal marketplace where individuals (and, through SHOP, some small employers) buy coverage."],
  ["Renewal date", "The anniversary of an employer's policy, when it can change carrier. Projected here from the policy date in the employer's last filing."],
  ["In-play score", "A ranking of employer accounts by evidence that they may change carrier."],
  ["Signal", "A news item or detected change that the site has attached to a competitor or the market."],
  ["Tier", "How closely a competitor is tracked: tier 1 are direct rivals, tier 2 and 3 are watched less closely."],
];
const SOURCES: Array<[string, string, string, string]> = [
  ["Loss-ratio filings (CMS)", "Members, premium and claims by carrier, state and segment", "Yearly, about a year in arrears", "Fully insured only. One carrier can file under several legal names."],
  ["Rate filings (CMS and states)", "Requested and approved premium changes, plan by plan", "Yearly, ahead of the plan year", "Individual and small group everywhere; large group only where states publish it."],
  ["Form 5500 (Department of Labor)", "Each larger employer's carrier, premium, people covered and brokers", "Monthly refresh; each filing arrives 7 to 10 months after the plan year", "Plans under about 100 participants generally don't file. Names are free text."],
  ["Carrier price files", "What each carrier pays hospitals for common services", "Monthly", "Enormous and inconsistent. Not checked against any actual contract."],
  ["Hospital price files", "What each hospital says each carrier pays it", "As hospitals update them", "Carrier and plan names vary by hospital; some files are incomplete."],
  ["Carrier websites", "Products, plan designs and how they are marketed", "Checked regularly; changes are recorded", "Shows what a carrier says, not what it sells."],
  ["State filings (SERFF)", "New and changed products and their documents", "When uploaded by hand", "SERFF blocks automated access, so coverage depends on what has been uploaded."],
  ["Investor materials", "What each competitor tells investors about AI and its commercial business: earnings calls, investor presentations, Form 10-K", "About monthly for listed companies; quarterly for the rest", "The company's own claims about the whole enterprise, read by AI. Carriers that aren't listed publish far less."],
  ["News", "Stories from trade press, press rooms and regulators", "Through the day", "Screened and summarised by AI; follow the link before relying on a story."],
];
const th = "border-b border-stone-200 px-3 py-2 text-left text-xs font-medium text-stone-500", td = "px-3 py-2 align-top";

/** Plain definitions of the terms the site uses, and what each data source can and cannot show. */
export default function GlossaryPage() {
  return (
    <div className="max-w-4xl space-y-8">
      <div>
        <h1 className="h1">Glossary and methods</h1>
        <p className="max-w-3xl text-sm text-stone-500">What the terms on this site mean, where the numbers come from and what they can&apos;t tell you. Everything here is built from public information.</p>
      </div>
      <section className="space-y-2">
        <h2 className="text-lg font-semibold tracking-tight">Terms</h2>
        <dl className="card divide-y divide-stone-100">
          {TERMS.map(([t, d]) => <div key={t} className="grid gap-x-6 gap-y-1 px-4 py-3 text-sm md:grid-cols-[220px_1fr]"><dt className="font-semibold">{t}</dt><dd className="leading-relaxed text-stone-700">{d}{t === "In-play score" && <> <Link href="/accounts/score" className="underline">How it is worked out and tested</Link>.</>}</dd></div>)}
        </dl>
      </section>
      <section className="space-y-2">
        <h2 className="text-lg font-semibold tracking-tight">Where the numbers come from</h2>
        <div className="card overflow-x-auto">
          <table className="w-full text-sm" data-static>
            <thead><tr><th className={th}>Source</th><th className={th}>What it gives</th><th className={th}>How fresh</th><th className={th}>What it can&apos;t show</th></tr></thead>
            <tbody className="divide-y divide-stone-100">{SOURCES.map(([a, b, c, d]) => <tr key={a}><td className={`${td} font-medium`}>{a}</td><td className={td}>{b}</td><td className={`${td} text-stone-600`}>{c}</td><td className={`${td} text-stone-600`}>{d}</td></tr>)}</tbody>
          </table>
        </div>
        <p className="text-xs text-stone-500">Each page shows when its data was last refreshed. <Link href="/status" className="underline">System status</Link> lists every source and its last load.</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-lg font-semibold tracking-tight">Where AI is used</h2>
        <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed">
          <li><b>News:</b> AI decides which stories are relevant and writes the one-line summary. The headline links to the original.</li>
          <li><b>Strategy reads and battlecards:</b> AI summarises the public evidence about a competitor. They state their confidence and should be checked before use with a customer.</li>
          <li><b>AI briefing:</b> one model writes it, a second checks it, a third edits it, and a person reviews every section before it is published.</li>
          <li><b>Ask:</b> AI answers from the site&apos;s summary figures only and says when it doesn&apos;t have the answer.</li>
          <li><b>Numbers:</b> market share, prices, rate changes, account wins and losses and the in-play score are calculated from filings, not written by AI.</li>
        </ul>
      </section>
    </div>
  );
}
