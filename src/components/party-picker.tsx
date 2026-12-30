import { useState } from "react";
import { Check, ChevronsUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { useLanguage } from "@/lib/language";
import { isPartyOn } from "@/lib/party-types";

export type PartyOption = {
  id: string;
  name: string;
  phone?: string | null;
  is_active?: boolean | null;
};

/** Pick one party by typing part of its name or phone number. */
export function PartyPicker({
  parties,
  value,
  onChange,
  label,
  showSwitchedOff = false,
}: {
  parties: PartyOption[];
  value: string;
  onChange: (partyId: string) => void;
  label: string;
  /** Statements still need parties that are switched off; new entries do not. */
  showSwitchedOff?: boolean;
}) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const shown = parties.filter(
    (party) => showSwitchedOff || isPartyOn(party) || party.id === value,
  );
  const selected = parties.find((party) => party.id === value);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-label={label}
          className="h-11 w-full justify-between font-normal"
        >
          <span className={`truncate ${selected ? "" : "text-muted-foreground"}`}>
            {selected ? selected.name : t("Select party")}
          </span>
          <ChevronsUpDown className="h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-(--radix-popover-trigger-width) p-0" align="start">
        <Command>
          <CommandInput placeholder={t("Search parties...")} />
          <CommandList>
            <CommandEmpty>{t("No party found. Add it in Parties first.")}</CommandEmpty>
            <CommandGroup>
              {shown.map((party) => (
                <CommandItem
                  key={party.id}
                  value={`${party.name} ${party.phone ?? ""} ${party.id}`}
                  onSelect={() => {
                    onChange(party.id);
                    setOpen(false);
                  }}
                >
                  <Check
                    className={`h-4 w-4 shrink-0 ${party.id === value ? "opacity-100" : "opacity-0"}`}
                  />
                  <span className="truncate">{party.name}</span>
                  {party.phone && (
                    <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                      {party.phone}
                    </span>
                  )}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
