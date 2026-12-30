import { fmtDate } from "@/lib/format";
import {
  INVOICE_KIND_LABEL,
  amountInWords,
  hsnSummary,
  quantityByUnit,
  splitHsnTax,
  type InvoiceDetailKey,
  type InvoiceKind,
} from "@/lib/invoice";

export type BillParty = {
  name?: string | null;
  address?: string | null;
  gstin?: string | null;
  pan?: string | null;
  state_name?: string | null;
  state_code?: string | null;
  phone?: string | null;
  email?: string | null;
  fssai_number?: string | null;
  fssai_valid_till?: string | null;
  bank_account_holder?: string | null;
  bank_name?: string | null;
  bank_account_number?: string | null;
  bank_branch_ifsc?: string | null;
  bank_swift?: string | null;
  declaration?: string | null;
};

export type BillItem = {
  description: string;
  hsn?: string | null;
  bags?: number | null;
  quantity: number;
  unit?: string | null;
  rate: number;
  gst_rate: number;
  amount: number;
};

export type BillData = {
  kind: InvoiceKind;
  number: string;
  date: string;
  seller: BillParty;
  buyer: BillParty;
  consignee: BillParty;
  details: Partial<Record<InvoiceDetailKey, string>>;
  items: BillItem[];
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  roundOff: number;
  total: number;
  remarks?: string | null;
  cancelled?: boolean;
};

const money = (value: number) =>
  value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const quantity = (value: number) =>
  value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 3 });

function PartyBlock({ title, party }: { title: string; party: BillParty }) {
  return (
    <div style={{ padding: "3px 4px" }}>
      <div className="lbl">{title}</div>
      <div className="strong" style={{ fontSize: 12 }}>
        {party.name || "—"}
      </div>
      {party.address && <div style={{ whiteSpace: "pre-line" }}>{party.address}</div>}
      {party.fssai_number && <div>FSSAI No : {party.fssai_number}</div>}
      {party.gstin && <div>GSTIN/UIN : {party.gstin}</div>}
      {party.pan && title !== "" && !party.gstin && <div>PAN : {party.pan}</div>}
      {party.state_name && (
        <div>
          State Name : {party.state_name}
          {party.state_code ? `, Code : ${party.state_code}` : ""}
        </div>
      )}
      {party.phone && <div>Contact : {party.phone}</div>}
      {party.email && <div>E-Mail : {party.email}</div>}
    </div>
  );
}

function Box({ label, value }: { label: string; value?: string | null }) {
  return (
    <td style={{ width: "50%", height: 30 }}>
      <div className="lbl">{label}</div>
      <div className="strong">{value || "\u00a0"}</div>
    </td>
  );
}

/** The A4 bill, laid out like the mill's paper Bill of Supply / Tax Invoice. */
export function InvoicePaper({ bill }: { bill: BillData }) {
  const taxed = bill.kind === "tax_invoice";
  const tax = bill.cgst + bill.sgst + bill.igst;
  const split = bill.igst === 0;
  const totalBags = bill.items.reduce((sum, item) => sum + (item.bags ?? 0), 0);
  const quantities = quantityByUnit(bill.items);
  const summary = hsnSummary(bill.items.map((item) => ({ ...item, hsn: item.hsn ?? "" })));
  const halves = splitHsnTax(summary);
  const d = bill.details;

  return (
    <div className="invoice-paper">
      <div style={{ textAlign: "center", fontSize: 14, fontWeight: 700, padding: "4px 0" }}>
        {INVOICE_KIND_LABEL[bill.kind]}
        {bill.cancelled ? " — CANCELLED" : ""}
      </div>

      <table>
        <tbody>
          <tr>
            <td style={{ width: "50%", padding: 0 }}>
              <PartyBlock title="" party={bill.seller} />
              <div style={{ borderTop: "1px solid #000" }}>
                <PartyBlock title="Consignee (Ship to)" party={bill.consignee} />
              </div>
              <div style={{ borderTop: "1px solid #000" }}>
                <PartyBlock title="Buyer (Bill to)" party={bill.buyer} />
              </div>
            </td>
            <td style={{ width: "50%", padding: 0 }}>
              <table style={{ border: 0 }}>
                <tbody>
                  <tr>
                    <Box label="Invoice No." value={bill.number} />
                    <Box label="Dated" value={fmtDate(bill.date)} />
                  </tr>
                  <tr>
                    <Box label="e-Way Bill No." value={d.eway_bill_no} />
                    <Box label="Mode/Terms of Payment" value={d.payment_terms} />
                  </tr>
                  <tr>
                    <Box label="Delivery Note" value={d.delivery_note} />
                    <Box label="Delivery Note Date" value={d.delivery_note_date} />
                  </tr>
                  <tr>
                    <Box label="Reference No. & Date." value={d.reference_no} />
                    <Box label="Other References" value={d.other_references} />
                  </tr>
                  <tr>
                    <Box label="Buyer's Order No." value={d.buyers_order_no} />
                    <Box label="Dated" value={d.buyers_order_date} />
                  </tr>
                  <tr>
                    <Box label="Dispatch Doc No." value={d.dispatch_doc_no} />
                    <Box label="Destination" value={d.destination} />
                  </tr>
                  <tr>
                    <Box label="Dispatched through" value={d.dispatched_through} />
                    <Box label="Motor Vehicle No." value={d.vehicle_no} />
                  </tr>
                  <tr>
                    <Box label="Bill of Lading/LR-RR No." value={d.lr_rr_no} />
                    <td />
                  </tr>
                  <tr>
                    <td colSpan={2} style={{ height: 44 }}>
                      <div className="lbl">Terms of Delivery</div>
                      <div>{d.terms_of_delivery || "\u00a0"}</div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </td>
          </tr>
        </tbody>
      </table>

      <table style={{ marginTop: -1 }}>
        <thead>
          <tr>
            <th style={{ width: 26, textAlign: "center" }}>Sl No.</th>
            <th style={{ textAlign: "center" }}>Description of Goods</th>
            <th style={{ width: 70, textAlign: "center" }}>HSN/SAC</th>
            {taxed && <th style={{ width: 42, textAlign: "center" }}>GST Rate</th>}
            <th style={{ width: 62, textAlign: "center" }}>Bags</th>
            <th style={{ width: 88, textAlign: "center" }}>Quantity</th>
            <th style={{ width: 70, textAlign: "center" }}>Rate</th>
            <th style={{ width: 34, textAlign: "center" }}>per</th>
            <th style={{ width: 100, textAlign: "center" }}>Amount</th>
          </tr>
        </thead>
        <tbody>
          {bill.items.map((item, index) => (
            <tr key={index}>
              <td className="no-bottom no-top" style={{ textAlign: "center" }}>
                {index + 1}
              </td>
              <td className="no-bottom no-top strong">{item.description}</td>
              <td className="no-bottom no-top">{item.hsn}</td>
              {taxed && <td className="no-bottom no-top num">{item.gst_rate} %</td>}
              <td className="no-bottom no-top num">{item.bags ? `${item.bags} Bags` : ""}</td>
              <td className="no-bottom no-top num strong">
                {quantity(item.quantity)} {item.unit || "Qtl"}
              </td>
              <td className="no-bottom no-top num">{money(item.rate)}</td>
              <td className="no-bottom no-top">{item.unit || "Qtl"}</td>
              <td className="no-bottom no-top num strong">{money(item.amount)}</td>
            </tr>
          ))}
          {[
            ["CGST", bill.cgst],
            ["SGST", bill.sgst],
            ["IGST", bill.igst],
            ["Round Off", bill.roundOff],
          ]
            .filter(([, value]) => value !== 0)
            .map(([label, value]) => (
              <tr key={String(label)}>
                <td className="no-bottom no-top" />
                <td className="no-bottom no-top num strong" style={{ fontStyle: "italic" }}>
                  {label}
                </td>
                <td className="no-bottom no-top" colSpan={taxed ? 6 : 5} />
                <td className="no-bottom no-top num strong">{money(Number(value))}</td>
              </tr>
            ))}
          <tr>
            <td className="no-top" style={{ height: Math.max(40, 230 - bill.items.length * 18) }} />
            <td className="no-top" />
            <td className="no-top" />
            {taxed && <td className="no-top" />}
            <td className="no-top" />
            <td className="no-top" />
            <td className="no-top" />
            <td className="no-top" />
            <td className="no-top" />
          </tr>
          <tr>
            <td />
            <td className="num">Total</td>
            <td />
            {taxed && <td />}
            <td className="num strong">{totalBags ? `${totalBags} Bags` : ""}</td>
            <td className="num strong">
              {quantities.map((total) => (
                <div key={total.unit}>
                  {quantity(total.quantity)} {total.unit}
                </div>
              ))}
            </td>
            <td />
            <td />
            <td className="num strong" style={{ fontSize: 12 }}>
              ₹ {money(bill.total)}
            </td>
          </tr>
        </tbody>
      </table>

      <div className="bill-box" style={{ marginTop: -1, padding: "3px 4px" }}>
        <div style={{ display: "flex", justifyContent: "space-between" }}>
          <span className="lbl">Amount Chargeable (in words)</span>
          <span style={{ fontStyle: "italic" }}>E. &amp; O.E</span>
        </div>
        <div className="strong" style={{ fontSize: 12 }}>
          {amountInWords(bill.total)}
        </div>
      </div>

      <table style={{ marginTop: -1 }}>
        <thead>
          <tr>
            <th style={{ textAlign: "center" }}>HSN/SAC</th>
            <th style={{ textAlign: "center", width: 110 }}>Taxable Value</th>
            {taxed && split && (
              <>
                <th style={{ textAlign: "center", width: 50 }}>CGST Rate</th>
                <th style={{ textAlign: "center", width: 80 }}>CGST Amount</th>
                <th style={{ textAlign: "center", width: 50 }}>SGST Rate</th>
                <th style={{ textAlign: "center", width: 80 }}>SGST Amount</th>
              </>
            )}
            {taxed && !split && (
              <>
                <th style={{ textAlign: "center", width: 60 }}>IGST Rate</th>
                <th style={{ textAlign: "center", width: 100 }}>IGST Amount</th>
              </>
            )}
            <th style={{ textAlign: "center", width: 110 }}>
              {taxed ? "Total Tax Amount" : "Total"}
            </th>
          </tr>
        </thead>
        <tbody>
          {summary.map((row, index) => (
            <tr key={`${row.hsn}-${row.gstRate}`}>
              <td>{row.hsn}</td>
              <td className="num">{money(row.taxable)}</td>
              {taxed && split && (
                <>
                  <td className="num">{row.gstRate / 2}%</td>
                  <td className="num">{money(halves[index]?.central ?? 0)}</td>
                  <td className="num">{row.gstRate / 2}%</td>
                  <td className="num">{money(halves[index]?.state ?? 0)}</td>
                </>
              )}
              {taxed && !split && (
                <>
                  <td className="num">{row.gstRate}%</td>
                  <td className="num">{money(row.tax)}</td>
                </>
              )}
              <td className="num">{money(taxed ? row.tax : row.taxable)}</td>
            </tr>
          ))}
          <tr>
            <td className="num strong">Total</td>
            <td className="num strong">{money(bill.taxable)}</td>
            {taxed && split && (
              <>
                <td />
                <td className="num strong">{money(bill.cgst)}</td>
                <td />
                <td className="num strong">{money(bill.sgst)}</td>
              </>
            )}
            {taxed && !split && (
              <>
                <td />
                <td className="num strong">{money(bill.igst)}</td>
              </>
            )}
            <td className="num strong">{money(taxed ? tax : bill.taxable)}</td>
          </tr>
        </tbody>
      </table>

      <div className="bill-box" style={{ marginTop: -1 }}>
        <div style={{ padding: "3px 4px" }}>
          <span className="lbl">Tax Amount (in words) : </span>
          <span className="strong">{tax > 0 ? amountInWords(tax) : "NIL"}</span>
        </div>
        <div style={{ display: "flex" }}>
          <div style={{ width: "50%", padding: "3px 4px" }}>
            {bill.remarks && (
              <div style={{ marginBottom: 4 }}>
                <div className="lbl">Remarks:</div>
                <div style={{ whiteSpace: "pre-line" }}>{bill.remarks}</div>
              </div>
            )}
            {bill.seller.pan && (
              <div style={{ marginBottom: 4 }}>
                Company's PAN : <span className="strong">{bill.seller.pan}</span>
              </div>
            )}
            <div className="lbl" style={{ textDecoration: "underline" }}>
              Declaration
            </div>
            <div style={{ whiteSpace: "pre-line" }}>
              {bill.seller.declaration ||
                "We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct."}
            </div>
          </div>
          <div style={{ width: "50%", padding: "3px 4px" }}>
            <div className="lbl">Company's Bank Details</div>
            <div>
              A/c Holder's Name : <span className="strong">{bill.seller.bank_account_holder}</span>
            </div>
            <div>
              Bank Name : <span className="strong">{bill.seller.bank_name}</span>
            </div>
            <div>
              A/c No. : <span className="strong">{bill.seller.bank_account_number}</span>
            </div>
            <div>
              Branch &amp; IFS Code : <span className="strong">{bill.seller.bank_branch_ifsc}</span>
            </div>
            {bill.seller.bank_swift && (
              <div>
                SWIFT Code : <span className="strong">{bill.seller.bank_swift}</span>
              </div>
            )}
          </div>
        </div>
        <div style={{ display: "flex", borderTop: "1px solid #000" }}>
          <div style={{ width: "50%", padding: "3px 4px", height: 70 }}>
            <div className="lbl">Customer's Seal and Signature</div>
          </div>
          <div
            style={{
              width: "50%",
              padding: "3px 4px",
              height: 70,
              borderLeft: "1px solid #000",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              textAlign: "right",
            }}
          >
            <div className="strong">for {bill.seller.name}</div>
            <div>Authorised Signatory</div>
          </div>
        </div>
      </div>
      <div style={{ textAlign: "center", padding: "4px 0" }}>
        This is a Computer Generated Invoice
      </div>
    </div>
  );
}
