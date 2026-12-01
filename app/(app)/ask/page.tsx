import { AskBox } from "@/components/AskBox";

export const metadata = { title: "Ask" };

/** Ask a question in plain English. */
export default function AskPage() {
  return (
    <div className="max-w-3xl space-y-4">
      <div>
        <h1 className="h1">Ask</h1>
        <p className="text-sm text-stone-500">Ask a question in plain English. The answer is written by AI from the site&apos;s own summary figures: members and share, filed rate changes, hospital prices, account wins and losses, accounts in play, strategy reads and the AI briefing. It cannot look up individual plans, employers or hospitals, and it will say when it doesn&apos;t have the answer. Questions are not saved.</p>
      </div>
      <AskBox />
    </div>
  );
}
