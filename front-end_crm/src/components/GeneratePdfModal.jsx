import { useState, useEffect } from "react";
import { apiCall } from "../api";

const DEFAULT_BANK_ACCOUNT = "1000547266289";
const DEFAULT_ADDRESS = "ቦሌ አትላስ ከአውሮፓ ዩኒየን ዝቅ ብሎ ከለላ ህንጻ 3ኛ ፎቅ ቢሮ ቁጥር 301";

function joinAmharicList(items) {
  items = items.map(String);
  if (items.length === 0) return "";
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} እና ${items[1]}`;
  return items.slice(0, -1).join(", ") + ` እና ${items[items.length - 1]}`;
}

function fmt(n) {
  const num = parseFloat(n);
  return (isNaN(num) ? 0 : num).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function pctText(n) {
  const v = parseFloat(n);
  return isNaN(v) ? "0" : String(parseFloat(v.toFixed(4)));
}

function buildParagraph1(p) {
  const head = `${p.company ? `የ${p.company} `: ""}${p.batchName ?`በ${p.batchName} ` : ""}`;
  const refPart = p.auctionRefNumber ? ` (የጨረታ ቁጥር ${p.auctionRefNumber})` : "";
  const productPart = p.productNames ? ` ${p.productNames}` : "";
  const amountWordsPart = p.amountWords ? ` (${p.amountWords})` : "";
  const feeWordsPart = p.feeWords ? ` (${p.feeWords})` : "";
  const feeClause = p.vatRate > 0
    ? `${pctText(p.pct)}% (processing fee) እና ${pctText(p.vatRate)}% ቫትን ጨምሮ ብር ${fmt(p.payable)}`
    : `${pctText(p.pct)}% (processing fee) ብር ${fmt(p.feeAmount)}`;
  let text = `${head}የተለያዩ ዕቃዎችን በጨረታ አወዳድሮ ለመሸጥ ባወጣው ጨረታ${refPart} ተሳትፈው በሎት ቁጥር ${p.lotNumbers}${productPart} የተጠቀሱትን ለመግዛት ባቀረቡት ጠቅላላ ዋጋ ብር ${fmt(p.totalAmount)}${amountWordsPart} ሲሆን የንብረቶቹን ርክክብ መመሪያ ተመልክተው ከተረከቡ በኋላ ከአሸነፉበት ዋጋ ላይ የሚታሰብ ${feeClause}${feeWordsPart} ለአክሽን ኢትዮጵያ የሚከፍሉ ይሆናል፡፡`;
  if (p.isCompany && p.whtRate > 0) {
    text += ` የቫት ተመዝጋቢ ከሆናቹ ${pctText(p.whtRate)}% ከተከፋይ ላይ ተቀናሽ አድርጋቹ እንድታስገቡ እና ከተከፋይ ላይ ተቀናሽ ይደረጋቹበትን ደረሰኝ ቆርጣቹ እንድትልኩ እናሳስባለን።`;
  }
  return text;
}

function buildParagraph2({ bankAccount, officeAddress }) {
  return `ስለሆነም በኢትዮጵያ ንግድ ባንክ የሂሳብ ቁጥር ${bankAccount || DEFAULT_BANK_ACCOUNT} ገቢ በማድረግ ${officeAddress || DEFAULT_ADDRESS} በአካል በመገኘት ደረሰኝ እንዲያስገቡ እንጠይቃለን፡፡`;
}

function SingleInvoiceForm({ invoice, onConfirm, onClose }) {
  const [pct, setPct] = useState(String(invoice.lots?.[0]?.feePercentage ?? "0.95"));
  const [amhName, setAmhName] = useState(invoice.bidderNameAmharic || "");
  const [amountWords, setAmountWords] = useState("");
  const [feeWords, setFeeWords] = useState("");
  const [auctionRefNumber, setAuctionRefNumber] = useState("");
  const [company, setCompany] = useState(invoice.auctionCompany || "");
  const [batchName, setBatchName] = useState(invoice.batchName || "");
  const [productNames, setProductNames] = useState(invoice.productNames || "");
  const [officeAddress, setOfficeAddress] = useState("");
  const [savingAddress, setSavingAddress] = useState(false);
  const [showPreview, setShowPreview] = useState(false);

  const computedTotal = (invoice.lots || []).reduce((s, l) => s + parseFloat(l.winningAmount), 0);
  const [totalAmount, setTotalAmount] = useState(computedTotal.toFixed(2));
  const [feeAmount, setFeeAmount] = useState((computedTotal * (parseFloat(pct) || 0) / 100).toFixed(2));
  const [bankAccount, setBankAccount] = useState(DEFAULT_BANK_ACCOUNT);

  const [feeTouched, setFeeTouched] = useState(false);
  useEffect(() => {
    if (!feeTouched) {
      setFeeAmount((parseFloat(totalAmount || 0) * (parseFloat(pct) || 0) / 100).toFixed(2));
    }
  }, [totalAmount, pct, feeTouched]);

  const vatRate = parseFloat(invoice.vatRate) || 0;
  const whtRate = parseFloat(invoice.withholdingRate) || 0;
  const isCompany = Boolean((invoice.companyName || "").trim());
  const feeNum = parseFloat(feeAmount) || 0;
  const vatAmount = Math.round((feeNum * vatRate / 100 + Number.EPSILON) * 100) / 100;
  const payable = Math.round((feeNum + vatAmount + Number.EPSILON) * 100) / 100;

  const lotNumbers = joinAmharicList((invoice.lots || []).map((l) => l.lotNumber));

  const [paragraph1, setParagraph1] = useState("");
  const [paragraph2, setParagraph2] = useState("");
  const [p1Touched, setP1Touched] = useState(false);
  const [p2Touched, setP2Touched] = useState(false);

  useEffect(() => {
    if (!p1Touched) {
      setParagraph1(buildParagraph1({
        company, batchName,
        auctionRefNumber, lotNumbers, productNames,
        totalAmount, amountWords, pct, feeAmount, feeWords,
        vatRate, whtRate, isCompany, payable,
      }));
    }
  }, [company, batchName, productNames, auctionRefNumber, lotNumbers,
      totalAmount, amountWords, pct, feeAmount, feeWords, vatRate, whtRate, isCompany, payable, p1Touched]);

  useEffect(() => {
    if (!p2Touched) {
      setParagraph2(buildParagraph2({ bankAccount, officeAddress }));
    }
  }, [bankAccount, officeAddress, p2Touched]);

  useEffect(() => {
    apiCall('/api/office-settings/')
      .then((r) => r.json())
      .then((d) => setOfficeAddress(d.address || ""))
      .catch(() => {});
  }, []);

  async function saveAddress() {
    setSavingAddress(true);
    try {
      const res = await apiCall('/api/office-settings/', { method: 'PUT', body: JSON.stringify({ address: officeAddress }) });
      if (!res.ok) window.alert("Failed to save address.");
    } catch {
      window.alert("Network error saving address.");
    } finally {
      setSavingAddress(false);
    }
  }

  function handleConfirm() {
    onConfirm({
      percentagesByInvId: { [invoice.id]: pct || "0.95" },
      auctionRefNumber,
      amhNames: { [invoice.id]: amhName },
      amountWordsByInv: { [invoice.id]: amountWords },
      feeWordsByInv: { [invoice.id]: feeWords },
      officeAddress,
      totalAmountByInv: { [invoice.id]: totalAmount },
      feeAmountByInv: { [invoice.id]: feeAmount },
      bankAccountByInv: { [invoice.id]: bankAccount },
      paragraph1ByInv: { [invoice.id]: paragraph1 },
      paragraph2ByInv: { [invoice.id]: paragraph2 },
    });
    onClose();
  }

  return (
    <>
      <div className="tbl-wrap" style={{ marginBottom: 16 }}>
        <table>
          <thead><tr><th>Lot #</th><th>Auction</th><th>Amount</th></tr></thead>
          <tbody>
            {(invoice.lots || []).length === 0 ? (
              <tr><td colSpan={3} style={{ textAlign: "center", color: "var(--text-3)" }}>No lots on this invoice</td></tr>
            ) : invoice.lots.map((l) => (
              <tr key={l.id}>
                <td className="mono">{l.lotNumber}</td>
                <td>{l.auctionName}</td>
                <td className="amount">ETB {fmt(l.winningAmount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="field-grid">
        <div className="field">
          <div className="fl">Bidder name (English)</div>
          <div className="fv">{invoice.bidderName}</div>
        </div>
        <div className="field">
          <div className="fl">Bidder name (Amharic) — optional</div>
          <input type="text" value={amhName} onChange={(e) => setAmhName(e.target.value)} placeholder="የተጫራች ስም" />
        </div>

        <div className="field">
          <div className="fl">Fee %</div>
          <input type="number" step="0.01" min="0" max="100" value={pct} onChange={(e) => setPct(e.target.value)} />
        </div>
        <div className="field">
          <div className="fl">Total amount (editable)</div>
          <input type="number" step="0.01" value={totalAmount} onChange={(e) => setTotalAmount(e.target.value)} />
        </div>

        <div className="field">
          <div className="fl">Amount in words (Amharic) — optional</div>
          <input type="text" value={amountWords} onChange={(e) => setAmountWords(e.target.value)} maxLength={500} />
        </div>
        <div className="field">
          <div className="fl">Fee amount (editable)</div>
          <input type="number" step="0.01" value={feeAmount} onChange={(e) => { setFeeAmount(e.target.value); setFeeTouched(true); }} />
        </div>

        <div className="field">
          <div className="fl">Total payable in words (Amharic) — optional</div>
          <input type="text" value={feeWords} onChange={(e) => setFeeWords(e.target.value)} maxLength={500} />
        </div>
        <div className="field">
          <div className="fl">Auction Reference Number (ጨረታ ቁጥር)</div>
          <input type="text" value={auctionRefNumber} onChange={(e) => setAuctionRefNumber(e.target.value)} placeholder="e.g. EEP/DS/05/2018" />
        </div>

        <div className="field">
          <div className="fl">Auctioning company (የ…)</div>
          <input type="text" value={company} onChange={(e) => setCompany(e.target.value)} />
        </div>
        <div className="field">
          <div className="fl">Batch name (በ…)</div>
          <input type="text" value={batchName} onChange={(e) => setBatchName(e.target.value)} />
        </div>
        <div className="field">
          <div className="fl">Product name</div>
          <input type="text" value={productNames} onChange={(e) => setProductNames(e.target.value)} />
        </div>
      </div>

      <div className="section-label">Office address (Amharic) — printed on invoice</div>
      <textarea
        value={officeAddress}
        onChange={(e) => setOfficeAddress(e.target.value)}
        maxLength={500}
        rows={3}
        style={{ width: "100%", fontFamily: "'Inter'", fontSize: 14, padding: 10, border: "1px solid var(--border)", borderRadius: 6 }}
      />
      <button className="btn btn-sm" style={{ marginTop: 8 }} onClick={saveAddress} disabled={savingAddress}>
        {savingAddress ? "Saving..." : "Save address"}
      </button>

      <div className="field" style={{ marginTop: 16 }}>
        <div className="fl">Bank account (editable)</div>
        <input type="text" value={bankAccount} onChange={(e) => setBankAccount(e.target.value)} style={{ maxWidth: 240 }} />
      </div>

      <div className="locked-note" style={{ marginTop: 12 }}>
        {vatRate > 0
          ? <>Fee {fmt(feeAmount)} + VAT {pctText(vatRate)}% {fmt(vatAmount)} = <b>total payable {fmt(payable)}</b>
              {isCompany && whtRate > 0 ? ` · company: the letter asks for ${pctText(whtRate)}% withholding` : ""}</>
          : "VAT is not applied to this invoice (created before VAT was switched on)."}
      </div>

      {showPreview && (
        <div className="card" style={{ marginTop: 16, background: "var(--paper)" }}>
          <div className="section-label" style={{ marginTop: 0 }}>Preview — edit directly if needed</div>

          <div style={{ marginBottom: 4, fontSize: 13.5 }}>ለ {amhName || "—"}</div>

          <textarea
            value={paragraph1}
            onChange={(e) => { setParagraph1(e.target.value); setP1Touched(true); }}
            rows={6}
            style={{ width: "100%", fontFamily: "'Noto Sans Ethiopic', 'Inter'", fontSize: 14, lineHeight: 1.8, padding: 10, border: "1px solid var(--border)", borderRadius: 6, marginBottom: 6 }}
          />
          {p1Touched && (
            <button className="btn btn-sm btn-ghost" style={{ marginBottom: 10 }} onClick={() => setP1Touched(false)}>
              Reset to auto-generated text
            </button>
          )}

          <textarea
            value={paragraph2}
            onChange={(e) => { setParagraph2(e.target.value); setP2Touched(true); }}
            rows={4}
            style={{ width: "100%", fontFamily: "'Noto Sans Ethiopic', 'Inter'", fontSize: 14, lineHeight: 1.8, padding: 10, border: "1px solid var(--border)", borderRadius: 6, marginBottom: 6 }}
          />
          {p2Touched && (
            <button className="btn btn-sm btn-ghost" onClick={() => setP2Touched(false)}>
              Reset to auto-generated text
            </button>
          )}
        </div>
      )}

      <div className="locked-note" style={{ marginTop: 14 }}>
        This recalculates the invoice's fee amount and total based on the percentage set here.
        Invoices still in "Invoice Generated" status also move to "Pending Payment"; invoices
        further along keep their current status. The generated PDF uses the Amharic bidder name —
        not the English name.
      </div>

      <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
        <button className="btn btn-brass" onClick={handleConfirm}>Generate 1 PDF</button>
        <button className="btn" onClick={() => setShowPreview((s) => !s)}>{showPreview ? "Hide preview" : "Preview"}</button>
        <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
      </div>
    </>
  );
}

function BulkForm({ invoices, onConfirm, onClose }) {
  const [pcts, setPcts] = useState(() => {
    const init = {};
    invoices.forEach((inv) => { init[inv.id] = String(inv.lots?.[0]?.feePercentage ?? "0.95"); });
    return init;
  });
  const [auctionRefNumber, setAuctionRefNumber] = useState('');
  const [amhNames, setAmhNames] = useState(() => {
    const init = {};
    invoices.forEach((inv) => { init[inv.id] = inv.bidderNameAmharic || ""; });
    return init;
  });

  function setPct(invId, value) { setPcts((p) => ({ ...p, [invId]: value })); }
  function setAmhName(invId, value) { setAmhNames((p) => ({ ...p, [invId]: value })); }

  function handleConfirm() {
    const percentagesByInvId = {};
    invoices.forEach((inv) => { percentagesByInvId[inv.id] = pcts[inv.id] || '0.95'; });
    onConfirm({ percentagesByInvId, auctionRefNumber, amhNames, amountWordsByInv: {}, feeWordsByInv: {}, officeAddress: '' });
    onClose();
  }

  return (
    <>
      <div className="tbl-wrap" style={{ marginBottom: 16 }}>
        <table>
          <thead><tr><th>Invoice #</th><th>Bidder</th><th>Bidder (Amharic)</th><th>Fee %</th></tr></thead>
          <tbody>
            {invoices.map((inv) => (
              <tr key={inv.id}>
                <td className="mono">{inv.invoiceNumber}</td>
                <td>{inv.bidderName}</td>
                <td>
                  <input type="text" placeholder="የተጫራች ስም" value={amhNames[inv.id] || ''} onChange={(e) => setAmhName(inv.id, e.target.value)} style={{ width: 140, fontSize: 13, padding: "5px 8px", border: "1px solid var(--border)", borderRadius: 5 }} />
                </td>
                <td>
                  <input type="number" step="0.01" min="0" max="100" value={pcts[inv.id] || '0.95'} onChange={(e) => setPct(inv.id, e.target.value)} style={{ width: 80, fontFamily: "'IBM Plex Mono',monospace", fontSize: 13, padding: "5px 8px", border: "1px solid var(--border)", borderRadius: 5 }} /> %
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="locked-note" style={{ marginBottom: 14 }}>
        This recalculates each invoice's fee amount and total based on the percentage set here.
        Invoices still in "Invoice Generated" status also move to "Pending Payment"; invoices
        further along keep their current status.
      </div>
      <div style={{ marginBottom: 16 }}>
        <label style={{ fontWeight: 'bold', fontSize: 12, color: '#666' }}>Auction Reference Number (ጨረታ ቁጥር)</label>
        <input type="text" value={auctionRefNumber} onChange={(e) => setAuctionRefNumber(e.target.value)} placeholder="e.g. EEP/DS/05/2018" style={{ width: '100%', padding: '8px', marginTop: '4px', border: '1px solid var(--border)', borderRadius: 4, fontFamily: "'IBM Plex Mono',monospace", fontSize: 13 }} />
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <button className="btn btn-brass" onClick={handleConfirm}>Generate {invoices.length} PDFs</button>
        <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
      </div>
    </>
  );
}

export default function GeneratePdfModal({ invoices, onConfirm, onClose }) {
  const single = invoices.length === 1;
  return (
    <div className="overlay active" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal" style={{ maxWidth: 640 }}>
        <div className="modal-head">
          <div>
            <h2 style={{ margin: 0 }}>Generate invoice PDF{single ? "" : "s"}</h2>
            <div style={{ color: "var(--text-2)", fontSize: 13, marginTop: 2 }}>
              Set the processing fee percentage {single ? "and optionally the Amharic name for this invoice" : "for each invoice"} before generating.
            </div>
          </div>
          <button className="modal-close" onClick={onClose}>&times;</button>
        </div>
        <div className="modal-body">
          {single
            ? <SingleInvoiceForm invoice={invoices[0]} onConfirm={onConfirm} onClose={onClose} />
            : <BulkForm invoices={invoices} onConfirm={onConfirm} onClose={onClose} />
          }
        </div>
      </div>
    </div>
  );
}