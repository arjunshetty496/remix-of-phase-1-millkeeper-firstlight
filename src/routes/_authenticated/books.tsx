import { createFileRoute, Link } from "@tanstack/react-router";
import { BookEntries } from "@/components/books/book-entries";
import { DaybookView } from "@/components/books/daybook-view";
import { LedgerStatement } from "@/components/books/ledger-statement";
import { LedgerPage } from "@/components/ledger-page";
import { PageHeader } from "@/components/page-header";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { canConfirmEntries } from "@/lib/accounts";
import { useRoles, useSession } from "@/lib/auth";
import { financialYearStart, isDay, todayInIndia } from "@/lib/books";
import { LEDGER_KINDS, type LedgerKind } from "@/lib/books-data";

type BooksSearch = {
  tab?: string;
  kind?: string;
  id?: string;
  from?: string;
  to?: string;
  day?: string;
};

const TABS = ["statement", "daybook", "entries", "old"] as const;
type BooksTab = (typeof TABS)[number];

export const Route = createFileRoute("/_authenticated/books")({
  head: () => ({ meta: [{ title: "Books — Rice Mill Ops" }] }),
  validateSearch: (search: Record<string, unknown>): BooksSearch => {
    const out: BooksSearch = {};
    for (const key of ["tab", "kind", "id", "from", "to", "day"] as const) {
      const value = search[key];
      if (typeof value === "string" && value !== "") out[key] = value;
    }
    return out;
  },
  component: BooksPage,
});

function BooksPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { user } = useSession();
  const roles = useRoles(user).data;

  const today = todayInIndia();
  const tab: BooksTab = TABS.find((option) => option === search.tab) ?? "statement";
  const kind: LedgerKind = LEDGER_KINDS.find((option) => option === search.kind) ?? "party";
  const to = isDay(search.to) ? search.to : today;
  const from = isDay(search.from) ? search.from : financialYearStart(to);
  const day = isDay(search.day) ? search.day : today;
  const set = (next: BooksSearch) =>
    void navigate({ to: ".", search: (prev) => ({ ...prev, ...next }), replace: true });

  return (
    <div className="mx-auto max-w-6xl">
      <div className="print-hide">
        <PageHeader
          title="Books"
          description="Statements of parties and accounts, the Daybook, and entries such as transfers between accounts, party-to-party settlements and notes."
        />
        <Link
          to="/reports/accounts"
          className="mb-4 inline-block text-sm text-primary hover:underline"
        >
          Trial Balance, Profit &amp; Loss, Outstanding, GST and Tally export →
        </Link>
      </div>
      <Tabs value={tab} onValueChange={(value) => set({ tab: value })}>
        <TabsList className="print-hide mb-4 h-auto flex-wrap justify-start">
          <TabsTrigger value="statement">Ledgers and statements</TabsTrigger>
          <TabsTrigger value="daybook">Daybook</TabsTrigger>
          <TabsTrigger value="entries">Other entries</TabsTrigger>
          <TabsTrigger value="old">Old records</TabsTrigger>
        </TabsList>
        <TabsContent value="statement">
          <LedgerStatement
            kind={kind}
            id={search.id ?? ""}
            from={from}
            to={to}
            onChange={(next) => set(next)}
          />
        </TabsContent>
        <TabsContent value="daybook">
          <DaybookView day={day} onDay={(value) => set({ day: value })} />
        </TabsContent>
        <TabsContent value="entries">
          <BookEntries canEnter={canConfirmEntries(roles)} />
        </TabsContent>
        <TabsContent value="old">
          <LedgerPage
            title="Old records"
            description="Collections, supplier payments, expenses and loans recorded on the earlier screens. They are kept here to look at and do not count in the new books."
            modes={["cash", "bank", "upi", "cheque", "credit"]}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
