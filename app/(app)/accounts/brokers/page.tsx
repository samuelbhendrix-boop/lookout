import AccountsPage from "../page";

export const dynamic = "force-dynamic";
export const metadata = { title: "Broker league table" };

/** The broker league table: the In play page with its broker view, at its own address so the sidebar can list it. */
export default function BrokersPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  return AccountsPage({ searchParams: searchParams.then((sp) => ({ ...sp, tab: "brokers" })) });
}
