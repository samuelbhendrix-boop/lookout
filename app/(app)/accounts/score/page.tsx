import Link from "next/link";

export const metadata = { title: "How the score works" };

const POINTS: Array<[string, string, string, string]> = [
  ["Switched carrier last year", "+2", "15.7% changed again, against 8.3% for accounts four or more years in", "Tested, holds every year"],
  ["Two or three years with the carrier", "+1", "13.2%, against 8.3%", "Tested, holds"],
  ["No claims experience reported on Schedule A", "+1", "12.7%, against 6.1% where claims are reported", "Tested, holds every year"],
  ["Carrier loses 15% or more of its accounts a year", "+1", "Carriers range from about 5% a year to about 20%", "Tested, holds"],
  ["Carrier loses 6% or fewer a year", "−1", "About half the 11% norm", "Tested, holds"],
  ["Premium per person up 15% or more", "+1", "6.1%, against 4.2% for rises under 10%", "Weak (p = 0.15)"],
  ["Carrier's large-group rate increase of 8% or more in that state", "+1", "", "Not yet tested"],
  ["Carrier lost a hospital from its network", "+1", "", "Not yet tested"],
  ["Carrier's negotiated rates rose at three or more providers", "+1", "", "Not yet tested"],
  ["Self-funded: admin fee 25% or more above the administrator's median", "+2", "", "Not yet tested"],
  ["Self-funded: admin fee 25% or more below the median", "−1", "", "Not yet tested"],
  ["Claims at 92% or more of premium", "0", "6.9%, against 5.3% (p = 0.07)", "Tested, weak and inconsistent by year"],
  ["Claims at 70% or less of premium", "0", "6.2%, against 5.3%", "Tested, no difference"],
  ["New broker of record", "0", "13.2%, against 10.6% (p = 0.08)", "Tested, not reliable"],
  ["Premium per person up 10% to 15%", "0", "4.3%, against 4.2%", "Tested, no difference"],
  ["Four or more years with the carrier", "0", "8.3%, the lowest rate", "Shown for context"],
];
const BY_SCORE: Array<[string, string, string]> = [["0", "1,403", "4.1%"], ["1", "2,334", "8.6%"], ["2", "1,500", "16.5%"], ["3", "622", "18.5%"], ["4", "169", "19.5%"]];
const th = "border-b border-stone-200 px-3 py-2 text-left text-xs font-medium text-stone-500", td = "px-3 py-2 align-top";

/** The method page for Accounts in play: what earns points, how the score was tested and where it is still unproven. */
export default function ScorePage() {
  return (
    <div className="max-w-4xl space-y-8">
      <div>
        <h1 className="h1">How the score works</h1>
        <p className="max-w-3xl text-sm text-stone-500">The score on <Link href="/accounts" className="underline">Renewing accounts</Link> ranks employer groups by evidence that they may change carrier. It is a ranked lead list, not a forecast, and it says nothing about who would win the account.</p>
      </div>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold tracking-tight">In one paragraph</h2>
        <p className="text-sm leading-relaxed">Each account gets reasons, and each reason carries points. The score is the total. Three things carry most of the weight because they predicted a carrier change in past filings: how recently the account last moved, whether its contract reports claims experience, and how often its carrier loses accounts. On years the score had not seen, the top tenth of accounts changed carrier <b>19.5%</b> of the time, against <b>10.8%</b> for all accounts. &ldquo;Strong signals&rdquo; on the page means a score of 3 or more.</p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold tracking-tight">What earns points</h2>
        <p className="text-xs text-stone-500">On the page, green reasons add 2, amber add 1, grey add nothing and red take 1 away. The middle column is the share of such accounts that had a different carrier the next year.</p>
        <div className="card overflow-x-auto">
          <table className="w-full text-sm" data-static>
            <thead><tr><th className={th}>Reason</th><th className={th}>Points</th><th className={th}>What the filings showed</th><th className={th}>Standing</th></tr></thead>
            <tbody className="divide-y divide-stone-100">{POINTS.map(([a, b, c, d]) => <tr key={a}><td className={td}>{a}</td><td className={`${td} whitespace-nowrap font-semibold tabular-nums`}>{b}</td><td className={`${td} text-stone-600`}>{c || "—"}</td><td className={`${td} text-stone-600`}>{d}</td></tr>)}</tbody>
          </table>
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold tracking-tight">How it was tested</h2>
        <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed">
          <li><b>Data:</b> Form 5500 Schedule A filings for New England employer health plans, plan years 2019 to 2025. That gave 12,781 insured plan-years across six year-to-year transitions.</li>
          <li><b>Outcome:</b> the plan&apos;s main medical carrier in the next year&apos;s filing differs from this year&apos;s. About 11% of accounts change carrier in a year.</li>
          <li><b>Method:</b> each signal was worked out only from what was on file that year, then compared with what happened the next year. Weights were set on 2019 to 2021 and checked on 2022 to 2024.</li>
          <li><b>Date:</b> December 2026. The test should be rerun when a new filing year is loaded.</li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold tracking-tight">Results on years it had not seen</h2>
        <div className="card max-w-xl overflow-x-auto">
          <table className="w-full text-sm" data-static>
            <thead><tr><th className={th}>Score</th><th className={th}>Accounts (2022 to 2024)</th><th className={th}>Changed carrier next year</th></tr></thead>
            <tbody className="divide-y divide-stone-100">{BY_SCORE.map(([a, b, c]) => <tr key={a}><td className={`${td} font-semibold`}>{a}</td><td className={`${td} tabular-nums`}>{b}</td><td className={`${td} tabular-nums`}>{c}</td></tr>)}</tbody>
          </table>
        </div>
        <p className="text-sm leading-relaxed">The top tenth by score changed carrier 19.5% of the time and the top fifth 18.2%; the top fifth held a third of all the accounts that moved. Within Massachusetts the top tenth moved 14.9% of the time against 8.3% overall, and in Connecticut 24.2% against 18.0%.</p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold tracking-tight">What sounded right and was wrong</h2>
        <p className="text-sm leading-relaxed">The first version of this score rewarded a high claims ratio, a low claims ratio and a new broker, and marked down accounts that had just switched. Tested the same way, its top tenth changed carrier 6.6% of the time, which is worse than picking at random. A high claims ratio looked significant on two years of data and faded to a weak, inconsistent effect on six. Accounts that have just switched are the most likely to switch again, not the least. Those reasons are still shown on each account because they are useful context for a conversation, but they no longer move the ranking.</p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold tracking-tight">Limits</h2>
        <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed">
          <li>The signals drawn from what a carrier just did (rate filings, lost hospitals, rising negotiated rates) have not been tested, because past events are not yet lined up by year. They carry one point each until they are.</li>
          <li>Filings arrive 7 to 10 months after a plan year ends, so the newest facts about an account are often more than a year old.</li>
          <li>Plans under about 100 participants generally do not file, and self-funded plans file no insured premium.</li>
          <li>&ldquo;No claims experience reported&rdquo; is read as a contract not rated on the group&apos;s own claims. That reading has not been confirmed against the form instructions.</li>
          <li>The carrier loss rates were measured on the same filings the score is checked on, so that part is a little flattered.</li>
          <li>Carrier names in filings are free text. A few apparent changes are the same carrier spelled differently.</li>
        </ul>
      </section>
    </div>
  );
}
