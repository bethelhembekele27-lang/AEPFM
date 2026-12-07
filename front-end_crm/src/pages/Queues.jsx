import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { money } from "../data";
import Stamp from "../components/Stamp";
import { apiCall } from "../api";

function todayISO() {
  return new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD in browser local time, not UTC
}

const queueDefs = [
  { key: "pending", label: "Pending processing fee payments", filter: (inv) => inv.status === "invoice_generated" || inv.status === "pending_payment" },
  { key: "verify", label: "Payment verification queue", filter: (inv) => inv.status === "payment_submitted" || inv.status === "under_verification" },
  { key: "overdue", label: "Overdue payments", filter: (inv) => inv.status === "overdue" },
  { key: "missing", label: "Receipt missing", filter: (inv) => inv.status === "invoice_generated" && inv.dueDate < todayISO() },
  { key: "recent", label: "Recently paid", filter: (inv) => inv.status === "paid" },
];

export default function Queues({ role, token, privileges }) {
  const [active, setActive] = useState("pending");
  const canView = (privileges || []).includes("view_invoices");

  const { data, isLoading, error: queryError } = useQuery({
    queryKey: ["invoices-all", token],
    enabled: canView,
    queryFn: async () => {
      const res = await apiCall("/api/invoices/", { headers: token ? { Authorization: `Token ${token}` } : {} });
      if (!res.ok) throw new Error("Failed to load invoices");
      const body = await res.json();
      return body.results || body;
    },
  });
  const invoices = data ?? [];

  if (!canView) {
    return (
      <div className="card">
        <h3 style={{ margin: "0 0 6px" }}>Operational queues</h3>
        <div className="locked-note">You don't have permission to view operational queues.</div>
      </div>
    );
  }

  if (canView && isLoading) return <div style={{ padding: 20 }}>Loading queues...</div>;
  if (queryError) return <div style={{ padding: 20, color: 'red' }}>{queryError.message}</div>;

  const activeDef = queueDefs.find((q) => q.key === active);
  const rows = invoices
    .filter(activeDef.filter)
    .sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate));

  return (
    <div>
      <div className="queue-tabs">
        {queueDefs.map((q) => {
          const count = invoices.filter(q.filter).length;
          return (
            <div key={q.key} className={"queue-tab" + (active === q.key ? " active" : "")} onClick={() => setActive(q.key)}>
              {q.label}<span className="count">{count}</span>
            </div>
          );
        })}
      </div>
      {active === "missing" && <div className="queue-note">Invoices still in "Invoice Generated" status past their due date — no receipt was ever submitted.</div>}
      <div className="tbl-wrap">
        <div style={{ overflowX: "auto" }}>
          <table>
            <thead>
              <tr>
                <th>Invoice #</th>
                <th>Bidder</th>
                <th>Company</th>
                <th>Fee amount</th>
                <th>Due date</th>
                <th>Status</th>
                <th>Call center note</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={7} style={{ color: "var(--text-3)", textAlign: "center", padding: 24 }}>Nothing in this queue right now</td></tr>}
              {rows.map((inv) => (
                <tr key={inv.id}>
                  <td className="mono">{inv.invoiceNumber}</td>
                  <td>{inv.bidderName}</td>
                  <td>{inv.companyName || <span style={{ color: "var(--text-3)" }}>—</span>}</td>
                  <td className="amount">{money(inv.totalAmount.toFixed(2))}</td>
                  <td className="mono">{new Date(inv.dueDate).toLocaleDateString()}</td>
                  <td><Stamp status={inv.status} /></td>
                  <td style={{ fontSize: 12.5, color: inv.callNotes ? "var(--text)" : "var(--text-3)", fontStyle: inv.callNotes ? "normal" : "italic", maxWidth: 220 }}>
                    {inv.callNotes || "No notes yet"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}