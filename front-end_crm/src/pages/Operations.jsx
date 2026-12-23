import { useState, useEffect } from "react";
import { useQuery, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { LOCKED_STATUSES, searchFieldDefs, money } from "../data";
import { ActionBtn } from "../components/ActionButton";
import StatusCell from "../components/StatusCell";
import GeneratePdfModal from "../components/GeneratePdfModal";
import { apiCall, API_BASE } from "../api";
import DueDateCell from "../components/DueDateCell";
import SendSmsBulkModal from "../components/SendSmsBulkModal";
import NewWinnerModal from "../components/NewWinnerModal";

async function fetchInvoicePage(page, token, docFilter) {
  const response = await apiCall(`/api/invoices/?page=${page}${docFilter ? `&salesDocument=${docFilter}` : ""}`, {
    method: 'GET',
    headers: token ? { Authorization: `Token ${token}` } : {},
  });
  if (!response.ok) {
    // fell past the last page: signal the component to step back
    if (response.status === 404 && page > 1) return { pastEnd: true, invoices: [], hasNext: false };
    throw new Error(`Failed to load invoices: ${response.status}`);
  }
  const data = await response.json();
  return { pastEnd: false, invoices: data.results || data, hasNext: Boolean(data.next) };
}

function StatusChip({ color, icon, label }) {
  const icons = {
    sms: <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>,
    check: <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5" /></svg>,
    x: <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>,
  };
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: 5,
      fontSize: 11, fontWeight: 500, padding: "3px 8px", borderRadius: 12,
      color: `var(--${color})`, background: `var(--${color}-bg)`, width: "fit-content",
    }}>
      {icons[icon]}
      {label}
    </span>
  );
}

export default function Operations({ role, token, onOpenDetail, privileges }) {
  const [searchField, setSearchField] = useState("bidderName");
  const [searchValue, setSearchValue] = useState("");
  const [searchValueTo, setSearchValueTo] = useState("");
  const [selected, setSelected] = useState([]);
  const [error, setError] = useState("");
  const [showGenerateModal, setShowGenerateModal] = useState(false);
  const [showSmsBulkModal, setShowSmsBulkModal] = useState(false);
  const [showNewWinner, setShowNewWinner] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [docFilter, setDocFilter] = useState("");
  const [pageSize] = useState(20);

  const [filterFn, setFilterFn] = useState(null);
  const queryClient = useQueryClient();

  const invoicesQuery = useQuery({
    queryKey: ["invoices-ops", token, currentPage, docFilter],
    queryFn: () => fetchInvoicePage(currentPage, token, docFilter),
    staleTime: 0,                       // show cached rows instantly, always refresh in background
    placeholderData: keepPreviousData,  // paging doesn't flash a loading screen
  });
  const invoices = invoicesQuery.data?.invoices ?? [];
  const hasNext = invoicesQuery.data?.hasNext ?? false;
  const loading = invoicesQuery.isLoading;

  useEffect(() => {
    if (invoicesQuery.data?.pastEnd) setCurrentPage((p) => Math.max(1, p - 1));
  }, [invoicesQuery.data]);

  // warm the next page so "Next" is instant
  useEffect(() => {
    if (!hasNext) return;
    queryClient.prefetchQuery({
      queryKey: ["invoices-ops", token, currentPage + 1, docFilter],
      queryFn: () => fetchInvoicePage(currentPage + 1, token, docFilter),
    });
  }, [hasNext, currentPage, token, docFilter]);

  // Same name as before, so every existing `await fetchInvoices()` call keeps working.
  function fetchInvoices() {
    return Promise.all([
      queryClient.invalidateQueries({ queryKey: ["invoices-ops"] }),
      queryClient.invalidateQueries({ queryKey: ["invoices-all"] }),   // Queues page
    ]);
  }

  const rows = filterFn ? invoices.filter(filterFn) : invoices;
  const searchDef = searchFieldDefs[searchField];
  const canGeneratePdf = (privileges || []).includes("generate_invoice");

  function runSearch() {
    if (searchField === "daterange") {
      const from = searchValue, to = searchValueTo;
      setFilterFn(() => (inv) => (!from || inv.dueDate >= from) && (!to || inv.dueDate <= to));
      return;
    }
    const val = searchValue.toLowerCase().trim();
    if (!val) { setFilterFn(null); return; }
    setFilterFn(() => (inv) => {
      switch (searchField) {
        case "bidderName": return inv.bidderName.toLowerCase().includes(val);
        case "phoneNumber": return inv.winnerPhone.includes(val);
        case "companyName": return (inv.companyName || "").toLowerCase().includes(val);
        case "lotNo": return inv.lots.some((l) => l.lotNumber.toLowerCase().includes(val));
        case "batchId": return String(inv.importBatch) === val;
        case "status": return inv.status === val;
        default: return true;
      }
    });
  }

  function clearSearch() {
    setSearchField("bidderName");
    setSearchValue("");
    setSearchValueTo("");
    setFilterFn(null);
  }

  function toggleRow(invId) {
    setSelected((s) => s.includes(invId) ? s.filter((x) => x !== invId) : [...s, invId]);
  }

  function toggleAll() {
    setSelected(selected.length === rows.length ? [] : rows.map((r) => r.id));
  }

  async function changeStatus(invId, newStatus) {
    try {
      const response = await apiCall(`/api/invoices/${invId}/change-status/`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Token ${token}` } : {}),
        },
        body: JSON.stringify({ status: newStatus }),
      });

      if (response.ok) {
        await fetchInvoices();
      } else {
        setError('Failed to update status');
      }
    } catch (err) {
      setError('Network error updating status');
      console.error(err);
    }
  }

  const eligibleForPdf = invoices.filter((inv) => 
    selected.includes(inv.id) && !LOCKED_STATUSES.includes(inv.status)
  );

  function openGenerateModal() {
    if (selected.length === 0) {
      window.alert("Select at least one invoice first.");
      return;
    }
    if (eligibleForPdf.length === 0) {
      window.alert("None of the selected invoices are eligible — Paid, Cancelled, and Waived invoices can't have a new PDF generated.");
      return;
    }
    setShowGenerateModal(true);
  }

  async function confirmGeneratePdf({
    percentagesByInvId, auctionRefNumber, amhNames,
    amountWordsByInv = {}, feeWordsByInv = {}, officeAddress = '',
    totalAmountByInv = {}, feeAmountByInv = {}, bankAccountByInv = {},
    paragraph1ByInv = {}, paragraph2ByInv = {},
  }) {
    const failures = [];
    try {
      for (const [invId, pct] of Object.entries(percentagesByInvId)) {
        const amhName = amhNames[invId] || '';

        const response = await fetch(`${API_BASE}/api/invoices/${invId}/generate-pdf/`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Token ${token}`,
          },
          body: JSON.stringify({
            feePercentage: parseFloat(pct),
            auctionRefNumber: auctionRefNumber || '',
            bidderNameAmharic: amhName,
            amountInWords: amountWordsByInv[invId] || '',
            feeInWords: feeWordsByInv[invId] || '',
            officeAddress: officeAddress || '',
            totalAmount: totalAmountByInv[invId] || '',
            feeAmount: feeAmountByInv[invId] || '',
            bankAccount: bankAccountByInv[invId] || '',
            paragraph1: paragraph1ByInv[invId] || '',
            paragraph2: paragraph2ByInv[invId] || '',
          }),
        });
      // ...rest unchanged
      // ...rest unchanged

        if (!response.ok) {
          failures.push(invId);
          continue;
        }

        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;

        const invoiceRecord = invoices.find((i) => String(i.id) === String(invId));
        const safeName = (invoiceRecord?.bidderName || `Invoice_${invId}`)
          .trim()
          .replace(/[^a-zA-Z0-9]+/g, '_');
        a.download = `${safeName}_${invoiceRecord?.invoiceNumber || invId}.pdf`;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
      }

      if (failures.length > 0) {
        setError(`${failures.length} PDF(s) failed to generate (invoice IDs: ${failures.join(', ')}). The rest downloaded successfully.`);
      } else {
        alert('PDFs generated successfully!');
      }
      await fetchInvoices();
      setSelected([]);
      setShowGenerateModal(false);
    } catch (err) {
      setError('Failed to generate PDFs');
      console.error(err);
    }
  }
  
const canDelete = (privileges || []).includes("delete_records");
const [showBulkUpdate, setShowBulkUpdate] = useState(false);

async function deleteSelected() {
  if (selected.length === 0) return;
  if (!window.confirm(`Delete ${selected.length} invoice${selected.length > 1 ? "s" : ""} permanently? This cannot be undone.`)) return;
  const failures = [];
  for (const id of selected) {
    try {
      const res = await apiCall(`/api/invoices/${id}/`, {
        method: 'DELETE',
        headers: token ? { Authorization: `Token ${token}` } : {},
      });
      if (!res.ok) failures.push(id);
    } catch {
      failures.push(id);
    }
  }
  await fetchInvoices();
  setSelected([]);
  setError(failures.length > 0
    ? `${failures.length} of ${selected.length} invoice(s) could not be deleted (IDs: ${failures.join(', ')}). The rest were removed.`
    : "");
}

function openBulkUpdate() {
  if (selected.length === 0) {
    window.alert("Select at least one invoice first.");
    return;
  }
  setShowBulkUpdate(true);
}

async function confirmBulkUpdate(newStatus) {
  const failures = [];
  for (const id of selected) {
    try {
      const res = await apiCall(`/api/invoices/${id}/change-status/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Token ${token}` } : {}) },
        body: JSON.stringify({ status: newStatus }),
      });
      if (!res.ok) failures.push(id);
    } catch {
      failures.push(id);
    }
  }
  await fetchInvoices();
  setSelected([]);
  setShowBulkUpdate(false);
  setError(failures.length > 0
    ? `${failures.length} of ${selected.length} invoice(s) didn't update (likely a disallowed status transition for that invoice). IDs: ${failures.join(', ')}`
    : "");
}
async function changeDueDate(invId, newDate) {
  try {
    const response = await apiCall(`/api/invoices/${invId}/extend-due-date/`, {
      method: 'POST',
      body: JSON.stringify({ dueDate: newDate }),
    });
    if (response.ok) await fetchInvoices();
    else setError('Failed to update due date');
  } catch (err) {
    setError('Network error updating due date');
  }
}

function exportRecords() {
  const rowsToExport = selected.length > 0 ? invoices.filter((inv) => selected.includes(inv.id)) : rows;
  if (rowsToExport.length === 0) {
    window.alert("No records to export.");
    return;
  }
  const headers = ["Invoice #", "Bidder", "Company", "Lots", "Fee Amount", "Due Date", "Status"];
  const csvRows = rowsToExport.map((inv) => [
    inv.invoiceNumber,
    inv.bidderName,
    inv.companyName || "",
    inv.lots?.length || 0,
    inv.totalAmount,
    inv.dueDate,
    inv.status,
  ]);
  const csv = [headers, ...csvRows]
    .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","))
    .join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `invoices_export_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  window.URL.revokeObjectURL(url);
  document.body.removeChild(a);
}

  if (loading) return <div style={{ padding: 20 }}>Loading invoices...</div>;
  if (invoicesQuery.error && !invoicesQuery.data) {
    return <div style={{ padding: 20, color: 'red' }}>{invoicesQuery.error.message}</div>;
  }

  return (
    <div>
      {error && (
        <div role="alert" style={{ color: "var(--red)", marginBottom: 12, fontSize: 13, display: "flex", gap: 10, alignItems: "center" }}>
          <span>{error}</span>
          <button className="btn btn-sm btn-ghost" onClick={() => setError("")}>Dismiss</button>
        </div>
      )}
      <div className="filters">
        <select className="grow" value={searchField} onChange={(e) => { setSearchField(e.target.value); setSearchValue(""); setSearchValueTo(""); }}>
          <option value="bidderName">Bidder name</option>
          <option value="phoneNumber">Phone number</option>
          <option value="companyName">Company name</option>
          <option value="lotNo">Lot number</option>
          <option value="batchId">Import batch</option>
          <option value="status">Payment status</option>
          <option value="daterange">Date range</option>
        </select>
        {searchDef.type === "select" && (
          <select className="grow" value={searchValue} onChange={(e) => setSearchValue(e.target.value)}>
            <option value="">Any {searchDef.label}</option>
            {searchDef.options.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
          </select>
        )}
        {searchDef.type === "text" && (
          <input value={searchValue} onChange={(e) => setSearchValue(e.target.value)} placeholder={`Search by ${searchDef.label}`} />
        )}
        {searchDef.type === "daterange" && (
          <>
            <input type="date" value={searchValue} onChange={(e) => setSearchValue(e.target.value)} />
            <span style={{ color: "var(--text-3)", fontSize: 12 }}>to</span>
            <input type="date" value={searchValueTo} onChange={(e) => setSearchValueTo(e.target.value)} />
          </>
        )}
        <button className="btn btn-primary" onClick={runSearch}>Search</button>
        <button className="btn btn-ghost" onClick={clearSearch}>Clear</button>
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 10, alignItems: "center" }}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button className="btn btn-primary" onClick={() => setShowNewWinner(true)}>New winner</button>
          <button className="btn btn-ghost" onClick={exportRecords}>Export records</button>
          <select
            value={docFilter}
            onChange={(e) => { setDocFilter(e.target.value); setCurrentPage(1); setSelected([]); }}
            style={{ padding: "8px 10px", border: "1px solid var(--border)", borderRadius: 6, fontSize: 13, fontFamily: "'Inter'", background: "var(--panel)", color: "var(--text)", cursor: "pointer" }}
          >
            <option value="">Voucher / receipt: all</option>
            <option value="issued">Issued</option>
            <option value="missing">Not issued</option>
          </select>
        </div>
        {selected.length > 0 && (
          <span style={{ fontSize: 12.5, color: "var(--text-2)" }}>{selected.length} selected</span>
        )}
      </div>

      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginBottom: 12, alignItems: "center" }}>
        <ActionBtn
          label="Generate invoice PDF"
          privKey="generate_invoice"
          privileges={privileges}
          onClick={openGenerateModal}
        />

        {(privileges || []).includes("send_sms") && (
          <button
            className="btn btn-blue"
            onClick={() => { if (selected.length === 0) { window.alert("Select at least one invoice first."); return; } setShowSmsBulkModal(true); }}
          >
            Send SMS
          </button>
        )}

        {(privileges || []).includes("change_status_generic") && ( 
          <button
            className="btn btn-amber"
            onClick={openBulkUpdate}
            disabled={selected.length === 0}
          >
            Bulk update status
          </button>
        )}

        {canDelete && (
          <button
            className="btn btn-danger btn-delete"
            onClick={deleteSelected}
            disabled={selected.length === 0}
            title="Delete selected invoices"
            aria-label="Delete selected invoices"
          >
            <svg
              className="btn-icon"
              viewBox="0 0 24 24"
              fill="currentColor"
            >
              <path d="M16 9v10H8V9h8m-1.5-6h-5l-1 1H5v2h14V4h-3.5l-1-1zM9 16h2v-7H9v7zm4 0h2v-7h-2v7z" />
            </svg>
          </button>
        )}
      </div>

      <div className="tbl-wrap">
        <div style={{ overflowX: "auto" }}>
          <table>
            <thead>
              <tr>
                <th style={{ width: 32 }}>
                  {canGeneratePdf && <input type="checkbox" checked={rows.length > 0 && selected.length === rows.length} onChange={toggleAll} />}
                </th>
                <th>Invoice #</th><th>Bidder</th><th>Auctioning Company</th><th>Lots</th><th>Fee amount</th><th>Due date</th><th>Status</th><th>SMS</th><th>Voucher / receipt</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={10} style={{ textAlign: "center", color: "var(--text-3)", padding: 28 }}>No records match that search</td></tr>}
              {rows.map((inv) => (
                <tr key={inv.id}>
                  <td>
                    {canGeneratePdf && <input type="checkbox" checked={selected.includes(inv.id)} onChange={() => toggleRow(inv.id)} />}
                  </td>
                  <td className="mono">
                    <span style={{ cursor: "pointer" }} onClick={() => onOpenDetail(inv.id)}>{inv.invoiceNumber}</span>
                    {inv.callNotes && (
                      <span
                        title="Has call center notes"
                        style={{ marginLeft: 6, cursor: "pointer" }}
                        onClick={(e) => {
                          e.stopPropagation();
                          alert(`Call center notes for ${inv.invoiceNumber}:\n\n${inv.callNotes}`);
                        }}
                      >
                        📎
                      </span>
                    )}
                  </td>
                  <td>{inv.bidderName}</td>
                  <td>{inv.auctionCompany || <span style={{ color: "var(--text-3)" }}>—</span>}</td>
                  <td className="mono">{inv.lots?.length || 0}</td>
                  <td className="amount">{money(inv.totalAmount.toFixed(2))}</td>
                  <td><DueDateCell invoice={inv} role={role} privileges={privileges} onChangeDueDate={changeDueDate} /></td>
                  <td><StatusCell invoice={inv} role={role} privileges={privileges} onChangeStatus={changeStatus} /></td>
                  <td>
                    {(inv.smsSentAt || inv.latestReceiptStatus) && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                      {inv.smsSentAt && (
                        <StatusChip color="blue" icon="sms" label={`SMS sent · ${new Date(inv.smsSentAt).toLocaleDateString()}`} />
                      )}
                      {inv.latestReceiptStatus === "manager_approved" && (
                        <StatusChip color="green" icon="check" label={`Receipt approved · ${new Date(inv.latestReceiptReviewedAt).toLocaleDateString()}`} />
                      )}
                      {inv.latestReceiptStatus === "manager_rejected" && (
                        <StatusChip color="red" icon="x" label={`Receipt rejected · ${new Date(inv.latestReceiptReviewedAt).toLocaleDateString()}`} />
                      )}
                    </div>
                  )}
                  </td>
                  <td>
                    {inv.salesDocumentIssued ? (
                      <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                        <span className="mono">{inv.salesDocumentNumber}</span>
                        {inv.salesDocumentAmount != null && (
                          <span style={{ fontSize: 11, color: "var(--text-3)" }}>
                            {inv.salesDocumentCompany ? `${inv.salesDocumentCompany} · ` : ""}ETB {Number(inv.salesDocumentAmount).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                          </span>
                        )}
                        <span style={{ fontSize: 11, color: "var(--text-3)" }}>
                          {inv.salesDocumentType === "sales_voucher" ? "Sales voucher" : "Official receipt"}
                        </span>
                      </div>
                    ) : inv.status === "paid" ? (
                      <StatusChip color="amber" icon="x" label="Not issued" />
                    ) : (
                      <span style={{ color: "var(--text-3)" }}>—</span>
                    )}
                  </td>
                  </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="pagination">
          <span>Showing {invoices.length} records</span>
          <div className="btns">
            <button className="btn btn-sm" onClick={() => setCurrentPage(p => Math.max(1, p - 1))} disabled={currentPage === 1}>Previous</button>
            <button className="btn btn-sm" onClick={() => setCurrentPage(p => p + 1)} disabled={!hasNext}>Next</button>
          </div>
        </div>
      </div>

      <div className="locked-note" style={{ marginTop: 10 }}>
        Click an invoice number to open its full record. Click a status badge to change it directly — only available to roles allowed to make that change.
      </div>

      {showGenerateModal && (
        <GeneratePdfModal
          invoices={eligibleForPdf}
          onConfirm={confirmGeneratePdf}
          onClose={() => setShowGenerateModal(false)}
        />
      )}
      {showBulkUpdate && (
        <div className="overlay active" onClick={(e) => { if (e.target === e.currentTarget) setShowBulkUpdate(false); }}>
          <div className="modal" style={{ maxWidth: 420 }}>
            <div className="modal-head">
              <h2 style={{ margin: 0 }}>Bulk update status</h2>
              <button className="modal-close" onClick={() => setShowBulkUpdate(false)}>&times;</button>
            </div>
            <div className="modal-body">
              <div className="locked-note" style={{ marginBottom: 14 }}>
                Sets the new status on all {selected.length} selected invoices. Locked statuses (Paid,
                Cancelled, Waived) and disallowed transitions are skipped per invoice.
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {["pending_payment", "under_verification", "paid", "overdue", "cancelled", "waived"].map((s) => (
                  <button key={s} className={`status-btn ${s}`} onClick={() => confirmBulkUpdate(s)}>
                    {s.replace(/_/g, " ")}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
      {showSmsBulkModal && (
        <SendSmsBulkModal
          invoices={invoices.filter((i) => selected.includes(i.id))}
          token={token}
          onClose={() => setShowSmsBulkModal(false)}
          onDone={() => { fetchInvoices(); setSelected([]); }}
        />
      )}
      {showNewWinner && (
        <NewWinnerModal
          token={token}
          onClose={() => setShowNewWinner(false)}
          onCreated={fetchInvoices}
        />
      )}

    </div>
  );
}