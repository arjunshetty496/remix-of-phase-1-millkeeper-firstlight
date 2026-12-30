import { TriangleAlert } from "lucide-react";
import { useLanguage } from "@/lib/language";

/** Says that what is entered on an earlier money screen is not counted in the new books. */
export function OldScreenNotice({ instead }: { instead?: string }) {
  const { t } = useLanguage();
  return (
    <div
      role="note"
      className="mb-4 flex items-start gap-3 rounded-md border border-warning bg-warning/10 p-3 text-sm"
    >
      <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <p className="min-w-0">
        <strong>{t("Old screen.")}</strong>{" "}
        {t(
          "Entries made here are not in the new books: they do not change party or account balances, the Daybook or the accounts reports.",
        )}
        {instead ? ` ${t(instead)}` : ""}
      </p>
    </div>
  );
}
