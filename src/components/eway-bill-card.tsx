import { Download } from "lucide-react";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { BillData } from "@/components/invoice-paper";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  downloadText,
  ewayBillJson,
  ewayBillProblems,
  type EwayInput,
} from "@/lib/account-exports";

const FIELDS = [
  { key: "distanceKm", label: "Distance (km)", mode: "numeric" },
  { key: "sellerPin", label: "Your PIN code", mode: "numeric" },
  { key: "sellerPlace", label: "Dispatched from (place)", mode: "text" },
  { key: "buyerPin", label: "Delivery PIN code", mode: "numeric" },
  { key: "buyerPlace", label: "Delivered to (place)", mode: "text" },
  { key: "vehicleNo", label: "Vehicle number", mode: "text" },
  { key: "transporterName", label: "Transporter name", mode: "text" },
  { key: "transporterId", label: "Transporter GSTIN", mode: "text" },
  { key: "transportDocNo", label: "LR / RR number", mode: "text" },
] as const;
type FieldKey = (typeof FIELDS)[number]["key"];

/** Makes the file the e-Way Bill portal takes under "Generate Bulk", for this one bill. */
export function EwayBillCard({ bill }: { bill: BillData }) {
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<Record<FieldKey, string>>({
    distanceKm: "",
    sellerPin: "",
    sellerPlace: "",
    buyerPin: "",
    buyerPlace: bill.details.destination ?? "",
    vehicleNo: bill.details.vehicle_no ?? "",
    transporterName: bill.details.dispatched_through ?? "",
    transporterId: "",
    transportDocNo: bill.details.lr_rr_no ?? "",
  });
  // The mill's own PIN code and place come from Settings; what is typed here is kept.
  const mill = useQuery({
    queryKey: ["mill-settings", "eway"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("mill_settings")
        .select("business_pincode, business_place")
        .eq("id", 1)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  useEffect(() => {
    const saved = mill.data;
    if (!saved) return;
    setValues((current) => ({
      ...current,
      sellerPin: current.sellerPin || (saved.business_pincode ?? ""),
      sellerPlace: current.sellerPlace || (saved.business_place ?? ""),
    }));
  }, [mill.data]);
  // Goods are delivered to the consignee when the bill names one.
  const receiver = bill.consignee.name ? bill.consignee : bill.buyer;
  const input: EwayInput = {
    kind: bill.kind,
    number: bill.number,
    date: bill.date,
    seller: {
      name: bill.seller.name ?? "",
      gstin: bill.seller.gstin ?? "",
      address: bill.seller.address ?? "",
      place: values.sellerPlace.trim(),
      pinCode: values.sellerPin.trim(),
      stateCode: bill.seller.state_code ?? "",
    },
    buyer: {
      name: bill.buyer.name ?? "",
      gstin: bill.buyer.gstin ?? "",
      address: bill.buyer.address ?? "",
      place: "",
      pinCode: "",
      stateCode: bill.buyer.state_code ?? "",
    },
    deliverTo: {
      name: receiver.name ?? "",
      gstin: receiver.gstin ?? "",
      address: receiver.address ?? "",
      place: values.buyerPlace.trim(),
      pinCode: values.buyerPin.trim(),
      stateCode: receiver.state_code ?? "",
    },
    items: bill.items.map((item) => ({
      description: item.description,
      hsn: item.hsn ?? "",
      unit: item.unit ?? "Qtl",
      quantity: item.quantity,
      gstRate: item.gst_rate,
      amount: item.amount,
    })),
    taxable: bill.taxable,
    cgst: bill.cgst,
    sgst: bill.sgst,
    igst: bill.igst,
    roundOff: bill.roundOff,
    total: bill.total,
    distanceKm: Number(values.distanceKm) || 0,
    vehicleNo: values.vehicleNo,
    transporterName: values.transporterName.trim(),
    transporterId: values.transporterId.trim(),
    transportDocNo: values.transportDocNo.trim(),
  };
  const problems = ewayBillProblems(input);

  if (!open) {
    return (
      <Button variant="outline" onClick={() => setOpen(true)}>
        e-Way Bill file
      </Button>
    );
  }
  return (
    <Card className="space-y-3 p-4">
      <div>
        <h3 className="font-semibold">e-Way Bill file</h3>
        <p className="text-sm text-muted-foreground">
          Fill in the transport details, download the file and upload it on the e-Way Bill portal
          under Generate Bulk. Nothing is sent to the portal from here.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {FIELDS.map((field) => (
          <div key={field.key} className="space-y-1">
            <Label htmlFor={`eway-${field.key}`} className="text-xs">
              {field.label}
            </Label>
            <Input
              id={`eway-${field.key}`}
              inputMode={field.mode}
              value={values[field.key]}
              onChange={(event) => setValues({ ...values, [field.key]: event.target.value })}
            />
          </div>
        ))}
      </div>
      {problems.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-5 text-sm text-destructive">
          {problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={problems.length > 0}
          onClick={() =>
            downloadText(
              `eway-bill-${bill.number.replace(/[^0-9a-z]+/gi, "-")}.json`,
              JSON.stringify(ewayBillJson(input), null, 2),
              "application/json",
            )
          }
        >
          <Download className="h-4 w-4" /> Download e-Way Bill file
        </Button>
        <Button variant="outline" onClick={() => setOpen(false)}>
          Close
        </Button>
      </div>
    </Card>
  );
}
