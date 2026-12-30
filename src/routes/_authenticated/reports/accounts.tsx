import { createFileRoute, Link } from "@tanstack/react-router";
import { PageHeader } from "@/components/page-header";
import {
  AgeingReport,
  ProfitLossReport,
  TrialBalanceReport,
} from "@/components/reports/account-reports";
import { GstReport, TallyExport } from "@/components/reports/gst-tally";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { financialYearStart, isDay, todayInIndia } from "@/lib/books";

type ReportsSearch = { tab?: string; asOf?: string; from?: string; to?: string; month?: string };

const TABS = ["trial", "pl", "outstanding", "gst", "tally"] as const;

export const Route = createFileRoute("/_authenticated/reports/accounts")({
  head: () => ({ meta: [{ title: "Accounts reports — Rice Mill Ops" }] }),
  validateSearch: (search: Record<string, unknown>): ReportsSearch => {
    const out: ReportsSearch = {};
    for (const key of ["tab", "asOf", "from", "to", "month"] as const) {
      const value = search[key];
      if (typeof value === "string" && value !== "") out[key] = value;
    }
    return out;
  },
  component: AccountsReportsPage,
});

function AccountsReportsPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const today = todayInIndia();
  const tab = TABS.find((option) => option === search.tab) ?? "trial";
  const asOf = isDay(search.asOf) ? search.asOf : today;
  const to = isDay(search.to) ? search.to : today;
  const from = isDay(search.from) ? search.from : financialYearStart(to);
  const month =
    typeof search.month === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(search.month)
      ? search.month
      : today.slice(0, 7);
  const set = (next: ReportsSearch) =>
    void navigate({ to: ".", search: (prev) => ({ ...prev, ...next }), replace: true });

  return (
    <div className="mx-auto max-w-6xl">
      <div className="print-hide">
        <Link to="/books" className="text-sm text-primary hover:underline">
          ← Books
        </Link>
        <PageHeader
          title="Accounts reports"
          description="Trial Balance, Profit & Loss, what is outstanding, the GST working and files for Tally."
        />
      </div>
      <Tabs value={tab} onValueChange={(value) => set({ tab: value })}>
        <TabsList className="print-hide mb-4 h-auto flex-wrap justify-start">
          <TabsTrigger value="trial">Trial Balance</TabsTrigger>
          <TabsTrigger value="pl">Profit &amp; Loss</TabsTrigger>
          <TabsTrigger value="outstanding">Outstanding</TabsTrigger>
          <TabsTrigger value="gst">GSTR-1 / HSN</TabsTrigger>
          <TabsTrigger value="tally">Tally export</TabsTrigger>
        </TabsList>
        <TabsContent value="trial">
          <TrialBalanceReport asOf={asOf} onAsOf={(value) => set({ asOf: value })} />
        </TabsContent>
        <TabsContent value="pl">
          <ProfitLossReport from={from} to={to} onChange={set} />
        </TabsContent>
        <TabsContent value="outstanding">
          <AgeingReport asOf={asOf} onAsOf={(value) => set({ asOf: value })} />
        </TabsContent>
        <TabsContent value="gst">
          <GstReport month={month} onMonth={(value) => set({ month: value })} />
        </TabsContent>
        <TabsContent value="tally">
          <TallyExport from={from} to={to} onChange={set} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
