# Meta alerts single card

The client settings Meta Ads budget card now contains both budget and campaign-performance email checkboxes. Campaign preferences retain their existing endpoint and enabled-monitor setting; budget preferences are unchanged. Saves are mutually disabled while pending. The separate performance-email card is removed.

Budget numeric validation is retained while native spinner arrows are hidden. Client settings gradients are stronger in both themes; icons remain flat.

Validation: all 488 tests passed; TypeScript and targeted lint passed. Mocked browser checks at desktop/mobile in light/dark verified both checkboxes inside one card, correct independent save endpoints, preserved budget, failed-save rollback, existing partial budget preferences, no spinner appearance, and no overflow or runtime exceptions. No live accounts, emails or campaign settings were changed.
