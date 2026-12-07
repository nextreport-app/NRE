# First-run reporting fixes

Fresh Meta clients with an available/configured API, a connected profile and a
linked ad account now default to API import. Otherwise they start with CSV.
Existing explicit/recent completed import preferences retain their precedence.

The global connection event is cancelable. An active report wizard consumes it
and refreshes Drive/provider/account status with a no-store request instead of
refreshing its route. Other screens continue their normal router refresh. The
post-generation Drive link starts the owner/client-bound OAuth flow in a new tab;
it does not navigate the original wizard. Successful connection signals update
the original tab in place. A restricted folder is valid if the connected account
can create files there; folder visibility and report sharing are separate.

CSV cutoff wording now retains the CSV's real date bounds and asks users to
review report dates without the extra yesterday/preset explanation. The cutoff
calculation and report-date selection do not change. Empty API data still does
not produce fabricated zero campaigns, conversions or efficiency metrics.

## Google Slides conversion

The reported damaged file is confirmed by the user to be Google-Slides-only;
the downloaded PPTX displays correctly. A production-template fixture reproduced
the single-day campaign input with all internal media relationship targets present.
This narrows the defect to import/conversion, not report arithmetic or the dark
selection. It does not identify a single proven Google importer failure.

The Drive conversion copy is now normalized before upload: PNGs are decoded and
re-encoded without ancillary metadata (no resize or flatten); empty identity alpha
effects are removed; and solid layout/master background colors are resolved
through the actual relationships and made explicit on slides lacking their own
background. Nontrivial/custom slide backgrounds and editable shapes/text remain.
The original stored/downloadable PPTX is not modified by this pass.

Automated dark/light fixtures verify original-buffer preservation and matching
image pixels/alpha after normalization. No customer Google account was accessed
and a real Slides import is still needed to confirm whether this mitigation fixes
the reported rendering failure. Existing converted Slides files are not rewritten;
regenerate/save a fresh copy after rollout to validate it.
