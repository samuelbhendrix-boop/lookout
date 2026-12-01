import { isReadingInvestor, listedParent, storedInvestor } from "@/lib/investor";
import { ReadInvestor } from "@/components/InvestorRead";

const TYPE: Record<string, { label: string; tone: string }> = {
  result: { label: "Result claimed", tone: "bg-emerald-50 text-emerald-800" },
  plan: { label: "Plan", tone: "bg-accent-soft text-ink" },
  spend: { label: "Spend", tone: "bg-stone-100 text-stone-700" },
  risk: { label: "Risk disclosed", tone: "bg-red-50 text-red-800" },
};
const host = (u: string) => { try { return new URL(u).host.replace(/^www\./, ""); } catch { return "source"; } };

/** What a competitor tells its investors about AI and its commercial business, with a link on every line. */
export async function InvestorPanel({ id, name, canWrite }: { id: string; name: string; canWrite: boolean }) {
  const r = (await storedInvestor([id])).get(id) ?? null;
  const L = listedParent(name);
  return (
    <section className="card space-y-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">What {L ? L.parent : name} tells investors</h2>
          <p className="max-w-3xl text-xs text-stone-500">
            {L ? `Listed as ${L.ticker}. An AI read of its latest earnings call, investor presentation and Form 10-K, redone about monthly so each quarter's call and each year's 10-K are picked up.` : "Not a listed company, so there are no earnings calls or 10-K. An AI read of its annual report and its own announcements, redone quarterly."}
            {r ? ` Read ${new Date(r.generatedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}.` : ""} These are the company's own statements about the whole enterprise, not checked by a person.
          </p>
        </div>
        {canWrite && <ReadInvestor id={id} has={!!r} reading={isReadingInvestor(id)} />}
      </div>
      {!r ? <p className="text-sm text-stone-500">Not read yet. Reads are done in the background, a few carriers at a time.</p> : <>
        <p className="max-w-4xl text-sm leading-relaxed">{r.summary}</p>
        {r.documents.length > 0 && <p className="text-xs text-stone-500">Read: {r.documents.join(" · ")}</p>}
        {r.ai.length > 0 ? (
          <div>
            <h3 className="mb-1.5 text-xs font-semibold text-stone-500">On AI</h3>
            <ul className="divide-y divide-stone-100 text-sm">
              {r.ai.map((x, i) => (
                <li key={i} className="grid gap-x-3 gap-y-0.5 py-2 md:grid-cols-[112px_1fr]">
                  <span><span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${TYPE[x.type]?.tone ?? TYPE.plan.tone}`}>{TYPE[x.type]?.label ?? "Plan"}</span></span>
                  <span>{x.text} <a href={x.sourceUrl} target="_blank" rel="noreferrer" className="whitespace-nowrap text-xs text-stone-500 underline">{x.where || host(x.sourceUrl)}</a></span>
                </li>
              ))}
            </ul>
          </div>
        ) : <p className="text-sm text-stone-500">Nothing about AI was found in these documents.</p>}
        {r.performance.length > 0 && (
          <div>
            <h3 className="mb-1.5 text-xs font-semibold text-stone-500">On the commercial business</h3>
            <ul className="list-disc space-y-1 pl-5 text-sm">{r.performance.map((x, i) => <li key={i}>{x.text} <a href={x.sourceUrl} target="_blank" rel="noreferrer" className="text-xs text-stone-500 underline">{host(x.sourceUrl)}</a></li>)}</ul>
          </div>
        )}
        {(r.notFound || r.dropped > 0) && <p className="border-t border-stone-100 pt-3 text-xs text-stone-500">{r.notFound}{r.dropped > 0 ? ` ${r.dropped} ${r.dropped === 1 ? "point was" : "points were"} left out because the link couldn't be matched to a page the search returned.` : ""}</p>}
      </>}
    </section>
  );
}
