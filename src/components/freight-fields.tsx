import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { FREIGHT_BORNE_BY_LABEL, freightChoices, type FreightSource } from "@/lib/freight";

const LATER = "later";

/** Who bears a truck's freight, and the amount when the mill does. Both can be left for later. */
export function FreightFields({
  source,
  borneBy,
  amount,
  onChange,
  className = "grid sm:grid-cols-2 gap-2",
}: {
  source: FreightSource;
  borneBy: string;
  amount: string;
  onChange: (patch: { freight_borne_by?: string; freight_amount?: string }) => void;
  className?: string;
}) {
  return (
    <div className={className}>
      <div className="space-y-1">
        <Label>Freight borne by</Label>
        <Select
          value={borneBy || LATER}
          onValueChange={(value) =>
            onChange({
              freight_borne_by: value === LATER ? "" : value,
              ...(value === "us" ? {} : { freight_amount: "" }),
            })
          }
        >
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={LATER}>Decide later</SelectItem>
            {freightChoices(source).map((choice) => (
              <SelectItem key={choice} value={choice}>
                {FREIGHT_BORNE_BY_LABEL[choice]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {borneBy === "us" && (
        <div className="space-y-1">
          <Label>Freight amount (₹)</Label>
          <Input
            type="number"
            min="0"
            step="0.01"
            inputMode="decimal"
            value={amount}
            onChange={(e) => onChange({ freight_amount: e.target.value })}
            placeholder="Leave empty to enter later"
          />
        </div>
      )}
    </div>
  );
}
