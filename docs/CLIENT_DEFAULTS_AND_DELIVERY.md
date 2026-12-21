# Client defaults and report delivery polish

New-client currency/timezone defaults use the existing edge-provided country header
through `visitor-geo`. No IP lookup service or stored IP address is added. A browser
timezone may refine multi-zone countries only when it belongs to the detected
country's supported choices. Defaults remain editable. Existing client settings are
never changed. Missing/unmapped locations fall back to USD/UTC; this does not add
unsupported currencies to the database. Additional valid IANA timezone defaults
remain visible in the form even when absent from the standard grouped list.

Zero recorded results are distinct from missing result data. Summary/insight copy
explains that unit cost cannot be calculated with zero results, while genuinely
missing values retain the unavailable-data wording. Website zero-result next steps
suggest reviewing landing-page visits and submissions without asserting a tracking
fault. Existing exported or archived copies are immutable; regenerate to use new
copy. Current PPTX N/A formatting is unchanged.

Report-ready controls use blue for primary actions and neutral surfaces for Drive
access and client navigation. Success indicators can remain green. Provider email
acceptance closes the composer without a permanent status paragraph; delivery
history, retry safeguards and backend delivery states remain unchanged.

Email HTML uses a light card, a single canonical report CTA, optional Google Slides
access and a truthful attachment note. Auto-generated standalone NextReport report
URLs are omitted from the rendered message to avoid duplicating the CTA; unrelated
client links and the sender's other wording remain. Plain text retains the canonical
report URL once. Agency/hidden branding rules are preserved.

Public archived reports omit internal preservation/expiry banners and duplicate
download controls. Archive expiry, ownership, frozen contents and download access
checks remain in force. Older payloads without a browser preview retain a fallback
PowerPoint download.

The earlier speed release overlaps independent Meta reads, overlaps template/branding
reads for nonstandard report types, and uses DEFLATE level 1 for PPTX packaging.
A local 33-slide packaging benchmark measured 630→459 ms (dark) and 511→384 ms
(light), approximately 3% larger files, with all 116 uncompressed package entries
identical. This measures packaging only, not full API sync or generation latency.
Real-world completion also depends on Meta/AI latency, account size and storage.
