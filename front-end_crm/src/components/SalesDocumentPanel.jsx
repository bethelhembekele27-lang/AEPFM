import { useState, useEffect } from "react";
import { apiCall } from "../api";

const TYPES = [
  { v: "official_receipt", l: "Official receipt" },
  { v: "sales_voucher", l: "Sales voucher" },
];

const fmt = (n) => (Number(n) || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const rate = (n) => String(parseFloat(n) || 0);

export default function SalesDocumentPanel({ invoice, token, privileges, onSaved }) {
  const canManage = (privileges || []).includes("manage_sales_documents");
  const [invoiceNumber, setInvoiceNumber] = useState(invoice.invoiceNumber || "");
  const [docType, setDocType] = useState(invoice.salesDocumentType || "official_receipt");
  const [docNumber, setDocNumber] = useState(invoice.salesDocumentNumber || "");
  const [docCompany, setDocCompany] = useState(invoice.salesDocumentCompany || "");
  const [docAmount, setDocAmount] = useState(invoice.salesDocumentAmount != null ? String(invoice.salesDocumentAmount) : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  useEffect(() => {
    setInvoiceNumber(invoice.invoiceNumber || "");
    setDocType(invoice.salesDocumentType || "official_receipt");
    setDocNumber(invoice.salesDocumentNumber || "");
    setDocCompany(invoice.salesDocumentCompany || "");
    setDocAmount(invoice.salesDocumentAmount != null ? String(invoice.salesDocumentAmount) : "");
  }, [invoice.id, invoice.invoiceNumber, invoice.salesDocumentType, invoice.salesDocumentNumber, invoice.salesDocumentCompany, invoice.salesDocumentAmount]);

  const issued = Boolean(invoice.salesDocumentIssued);
  const vat = parseFloat(invoice.vatRate) || 0;
  const wht = parseFloat(invoice.withholdingRate) || 0;
  const isCompany = Boolean(invoice.isCompany);

  async function save() {
    setError("");
    setDone("");
    if (invoiceNumber.trim() !== invoice.invoiceNumber &&
        !window.confirm(`Change the invoice number from ${invoice.invoiceNumber} to ${invoiceNumber.trim()}?`)) {
      return;
    }
    setBusy(true);
    try {
      const res = await apiCall(`/api/invoices/${invoice.id}/sales-document/`, {
        method: "POST",
        headers: token ? { Authorization: `Token ${token}` } : {},
        body: JSON.stringify({
          invoiceNumber: invoiceNumber.trim(),
          salesDocumentType: docNumber.trim() ? docType : "",
          salesDocumentNumber: docNumber.trim(),
          salesDocumentCompany: docNumber.trim() ? docCompany.trim() : "",
          salesDocumentAmount: docNumber.trim() ? docAmount : "",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(Object.values(data).flat().join(" ") || "Could not save. Please try again.");
        return;
      }
      setDone("Saved.");
      if (onSaved) onSaved();
    } catch (err) {
      console.error(err);
      setError("Network error. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ marginBottom: 18 }}>
      <div className="section-label">Amounts</div>
      {vat > 0 ? (
        <div className="locked-note" style={{ marginTop: 0, lineHeight: 1.8 }}>
          Processing fee: <b>ETB {fmt(invoice.totalAmount)}</b><br />
          VAT ({rate(vat)}%): <b>ETB {fmt(invoice.vatAmount)}</b><br />
          Total payable: <b>ETB {fmt(invoice.payableAmount)}</b>
          {isCompany && wht > 0 && (
            <>
              <br />Withholding ({rate(wht)}%, company): <b>ETB {fmt(invoice.withholdingAmount)}</b>
              {" "}· expected net: <b>ETB {fmt(invoice.payableAmount - invoice.withholdingAmount)}</b>
            </>
          )}
        </div>
      ) : (
        <div className="locked-note" style={{ marginTop: 0 }}>
          VAT is not applied to this invoice (it was created before VAT was switched on).
        </div>
      )}

      <div className="section-label" style={{ marginTop: 14 }}>Sales voucher / official receipt</div>
      <div style={{ marginBottom: 8 }}>
        {issued ? (
          <span className="stamp paid">Issued</span>
        ) : (
          <span className="stamp cancelled">Not issued</span>
        )}
        {issued && invoice.salesDocumentAmount != null && (<span style={{ marginLeft: 10, fontSize: 12 }}>{invoice.salesDocumentCompany} · ETB {fmt(invoice.salesDocumentAmount)}</span>)}
        {issued && invoice.salesDocumentIssuedBy && (
          <span style={{ marginLeft: 10, fontSize: 12, color: "var(--text-3)" }}>
            by {invoice.salesDocumentIssuedBy}
            {invoice.salesDocumentIssuedAt ? ` on ${new Date(invoice.salesDocumentIssuedAt).toLocaleDateString()}` : ""}
          </span>
        )}
      </div>

      {canManage ? (
        <>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
            <div className="field" style={{ margin: 0 }}>
              <div className="fl">Invoice number</div>
              <input value={invoiceNumber} maxLength={50} onChange={(e) => setInvoiceNumber(e.target.value)} style={{ width: 170 }} />
            </div>
            <div className="field" style={{ margin: 0 }}>
              <div className="fl">Document type</div>
              <select className="select-standalone" value={docType} onChange={(e) => setDocType(e.target.value)}>
                {TYPES.map((t) => <option key={t.v} value={t.v}>{t.l}</option>)}
              </select>
            </div>
            <div className="field" style={{ margin: 0 }}>
              <div className="fl">Voucher / receipt number</div>
              <input value={docNumber} maxLength={50} onChange={(e) => setDocNumber(e.target.value)} placeholder="Leave empty if not issued" style={{ width: 190 }} />
            </div>
            <div className="field" style={{ margin: 0 }}>
              <div className="fl">Company on document</div>
              <input value={docCompany} maxLength={150} onChange={(e) => setDocCompany(e.target.value)} style={{ width: 190 }} />
            </div>
            <div className="field" style={{ margin: 0 }}>
              <div className="fl">Amount (ETB)</div>
              <input type="number" step="0.01" min="0" value={docAmount} onChange={(e) => setDocAmount(e.target.value)} style={{ width: 130 }} />
            </div>
            <button className="btn btn-sm btn-brass" onClick={save} disabled={busy || !invoiceNumber.trim()}>
              {busy ? "Saving..." : "Save"}
            </button>
          </div>
          <div style={{ fontSize: 11.5, color: "var(--text-3)", marginTop: 6 }}>
            Changing the invoice number is recorded in the audit trail. Clear the voucher / receipt number to mark it as not issued.
          </div>
        </>
      ) : (
        issued && (
          <div style={{ fontSize: 13 }}>
            {invoice.salesDocumentType === "sales_voucher" ? "Sales voucher" : "Official receipt"}{" "}
            <span className="mono">{invoice.salesDocumentNumber}</span>
          </div>
        )
      )}
      {error && <div role="alert" style={{ marginTop: 8, fontSize: 12.5, color: "var(--red)" }}>{error}</div>}
      {done && <div role="status" style={{ marginTop: 8, fontSize: 12.5, color: "var(--green)" }}>{done}</div>}
    </div>
  );
}
