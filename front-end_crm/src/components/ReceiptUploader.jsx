import { useState, useRef, useEffect } from "react";
import { apiCall } from "../api";

const MAX_FILES = 3;
const MAX_BYTES = 10 * 1024 * 1024;

const ERROR_TEXT = {
  image_not_clear: "That image is not clear enough. Use a sharper photo (at least 300 × 300 px).",
  file_not_valid: "That file is not a valid image or PDF.",
  file_too_large: "A file is larger than 10 MB.",
  too_many_files: `You can attach at most ${MAX_FILES} files.`,
  invoice_closed: "This invoice is already closed and cannot accept a new receipt.",
  file_required: "Attach at least one receipt file.",
};

function prettySize(bytes) {
  return bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export default function ReceiptUploader({ invoiceId, token, onUploaded }) {
  const [files, setFiles] = useState([]); // [{ file, url }]
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const inputRef = useRef(null);
  const filesRef = useRef([]);
  filesRef.current = files;

  useEffect(() => () => filesRef.current.forEach((f) => f.url && URL.revokeObjectURL(f.url)), []);

  function addFiles(list) {
    setError("");
    setDone("");
    const next = [...files];
    let problem = "";
    for (const f of Array.from(list || [])) {
      const isPdf = f.type === "application/pdf" || /\.pdf$/i.test(f.name);
      const isImg = f.type.startsWith("image/");
      if (!isPdf && !isImg) { problem = `${f.name}: only photos or PDF files are accepted.`; continue; }
      if (f.size > MAX_BYTES) { problem = `${f.name} is larger than 10 MB.`; continue; }
      if (next.length >= MAX_FILES) { problem = `You can attach at most ${MAX_FILES} files.`; break; }
      next.push({ file: f, url: isImg ? URL.createObjectURL(f) : null });
    }
    setFiles(next);
    if (problem) setError(problem);
  }

  function removeAt(i) {
    setFiles((prev) => {
      if (prev[i]?.url) URL.revokeObjectURL(prev[i].url);
      return prev.filter((_, idx) => idx !== i);
    });
    setError("");
  }

  function clearAll() {
    files.forEach((f) => f.url && URL.revokeObjectURL(f.url));
    setFiles([]);
    setError("");
  }

  async function submit() {
    if (!files.length || busy) return;
    setBusy(true);
    setError("");
    setDone("");
    const fd = new FormData();
    files.forEach(({ file }) => fd.append("receiptFiles", file));
    try {
      const res = await apiCall(`/api/invoices/${invoiceId}/receipt/`, {
        method: "POST",
        headers: token ? { Authorization: `Token ${token}` } : {},
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(ERROR_TEXT[data.code] || data.error || "Upload failed. Please try again.");
        return;
      }
      files.forEach((f) => f.url && URL.revokeObjectURL(f.url));
      setFiles([]);
      setDone("Receipt uploaded. It is now waiting in Receipt verification.");
      if (onUploaded) onUploaded();
    } catch (err) {
      console.error(err);
      setError("Network error. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const full = files.length >= MAX_FILES;
  const accent = "var(--brass, #b8923a)";

  return (
    <div style={{ marginBottom: 18 }}>
      <div
        role="button"
        tabIndex={0}
        onClick={() => !full && inputRef.current?.click()}
        onKeyDown={(e) => { if ((e.key === "Enter" || e.key === " ") && !full) { e.preventDefault(); inputRef.current?.click(); } }}
        onDragOver={(e) => { e.preventDefault(); if (!full) setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); if (!full) addFiles(e.dataTransfer.files); }}
        style={{
          border: `2px dashed ${dragging ? accent : "var(--border)"}`,
          background: dragging ? "var(--amber-bg, rgba(184,146,58,0.08))" : "transparent",
          borderRadius: 10, padding: "20px 16px", textAlign: "center",
          cursor: full ? "not-allowed" : "pointer", opacity: full ? 0.6 : 1,
          transition: "border-color .15s, background .15s",
        }}
      >
        <div style={{ fontSize: 14, fontWeight: 600 }}>
          {full ? "Maximum files attached" : "Drop receipt photos or a PDF here"}
        </div>
        <div style={{ fontSize: 12, color: "var(--text-3)", marginTop: 4 }}>
          {full ? "Remove one to add another" : "or click to browse · up to 3 files · 10 MB each"}
        </div>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept="image/*,application/pdf"
          style={{ display: "none" }}
          onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }}
        />
      </div>

      {files.length > 0 && (
        <>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 12 }}>
            {files.map(({ file, url }, i) => (
              <div key={i} style={{ position: "relative", width: 112, border: "1px solid var(--border)", borderRadius: 8, padding: 6, background: "var(--panel)" }}>
                {url ? (
                  <img src={url} alt={file.name} style={{ width: "100%", height: 76, objectFit: "cover", borderRadius: 5, display: "block" }} />
                ) : (
                  <div style={{ height: 76, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: 13, color: "var(--text-2)", background: "var(--gray-bg, rgba(128,128,128,0.12))", borderRadius: 5 }}>PDF</div>
                )}
                <div title={file.name} style={{ fontSize: 11.5, marginTop: 5, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{file.name}</div>
                <div style={{ fontSize: 11, color: "var(--text-3)" }}>{prettySize(file.size)}</div>
                <button
                  type="button"
                  aria-label={`Remove ${file.name}`}
                  onClick={() => removeAt(i)}
                  disabled={busy}
                  style={{ position: "absolute", top: -7, right: -7, width: 22, height: 22, borderRadius: "50%", border: "1px solid var(--border)", background: "var(--panel)", color: "var(--text)", cursor: "pointer", lineHeight: 1, fontSize: 14 }}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 12, flexWrap: "wrap" }}>
            <button className="btn btn-sm btn-brass" onClick={submit} disabled={busy}>
              {busy ? "Uploading..." : "Upload receipt for review"}
            </button>
            <button className="btn btn-sm btn-ghost" onClick={clearAll} disabled={busy}>Clear</button>
            <span style={{ fontSize: 12, color: "var(--text-3)" }}>{files.length} of {MAX_FILES} files</span>
          </div>
        </>
      )}

      {error && <div role="alert" style={{ marginTop: 10, fontSize: 12.5, color: "var(--red)" }}>{error}</div>}
      {done && <div role="status" style={{ marginTop: 10, fontSize: 12.5, color: "var(--green)" }}>{done}</div>}
    </div>
  );
}
