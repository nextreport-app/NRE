# Client connection region visibility and layout

Base: main `379d9267` after PR969.

TikTok is hidden on client connection cards and Account settings when the existing server-side visitor-country check identifies India. Outside India it remains visible under existing availability rules. Saved connections are not deleted or changed. Unknown-country handling remains the existing geo policy.

Connections are ordered GA4, Search Console, Google Drive, Meta Ads, Google Ads, then TikTok where allowed. Drive spans the full row below Search Console; India therefore has only Meta and Google Ads in the ad-platform grid.

Validation: 11 connection/geo tests, eight synthetic browser layouts (India/outside × desktop/mobile × light/dark), TypeScript, changed-file lint, and whitespace checks passed. Browser assertions covered order, full-width Drive, side-by-side ad cards, geo visibility, Drive connect destination, no overflow, and no browser exceptions. No OAuth connections were changed.

Template investigation: Account settings holds the default for new clients plus template upload/conversion management. Client Report design saves a client-specific built-in/custom assignment for future reports. This PR does not change those preferences or introduce a per-report wizard override. Recommended follow-up: retain library/default management in Account, select an available design once in Review & generate, remove the standalone client editor, and preserve existing assignments as initial choices. Custom uploads remain pending conversion/approval before they can be selected.
