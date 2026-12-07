# ILMAYA — FASHION Inventory (Local Test Build)

Brand palette restored to the approved **Deep Burgundy + Champagne Gold + Ivory** theme. The approved ILMAYA wordmark crop is used in the sidebar and a matching IM monogram SVG is used as the favicon.

## Run locally
1. Extract the complete ZIP folder.
2. Open `index.html` in Chrome for local testing. Data is saved in that browser's Local Storage.
3. For installable PWA/offline shell testing, serve the folder over localhost or deploy it to a static host (service workers do not run from `file://`).

## Included local modules
- Dashboard and key totals (stock valuation, net sales, gross profit, net profit, supplier due)
- Starts with an empty product and supplier list (no preloaded demo products); product name is required, design code and variants are optional
- Products can be deleted when no transaction history exists; products with history are deactivated to preserve records
- Multi-line purchase invoices; add a new supplier, product and variant directly inside the invoice; extra charges/discounts are allocated proportionally; live total landed cost, paid/due tracking and weighted-average cost per variant
- Purchase invoice number is clickable and opens the full invoice breakdown, including item unit cost, allocated landed cost and landed cost per unit
- Supplier directory, payment entry, outstanding balance and supplier ledger
- Instant sales with stock validation and sale-time COGS snapshot
- Sales returns (restock or damaged) and purchase returns (reverse stock and supplier balance); exchange workflow is return old sale then create new sale
- Operating expenses, profit & loss, stock valuation, CSV exports
- Local demo user/role screen, audit trail, JSON backup/restore, Bengali/English UI
- App-shell service worker and install manifest

## Important limitations — not production multi-user yet
This is a **single-browser local prototype**, not a cloud-connected production system. Firebase project configuration and deployment credentials were not supplied, so Firebase Authentication, secure Firestore rules/server-side transactions, shared multi-device stock, user invitation/approval, cloud image storage, conflict-safe offline sync and server-enforced permissions are **not implemented**. The user/permission screen is a visual/local demo only and is not a security boundary. Do not enter real customer or financial data until backend security and sync are connected and tested.

Money values are kept as JavaScript decimal numbers in this prototype; before production, migrate monetary calculations to integer minor units and implement atomic server-side stock transactions. Purchase invoices and sales are preserved in history; use return/adjustment records rather than deleting confirmed records.

## Latest local UI changes
- Removed the hard-coded sample products and supplier. Existing untouched demo records are cleared on first load of this build.
- Renamed the product field to **Product name**; design code is optional and variants are optional.
- Purchase entry now supports inline supplier and new product/variant entry, with a live invoice total at the bottom.
- Tap a `PUR-...` invoice number to open its full itemized details.

## Test checklist
- Add a design with multiple colors/sizes and check separate stock.
- Create a multi-item purchase invoice; verify stock and weighted average cost.
- Add supplier payment; verify due and supplier ledger.
- Sell a variant; verify stock decreases and COGS is snapshotted.
- Process a sale return and purchase return; verify quantities and supplier due.
- Add an operating expense; verify net profit changes.
- Switch Bengali/English; export CSV; download and restore a JSON backup.

## If an older screen or JavaScript error remains on Android
Close the preview, then in Chrome open Site settings for localhost and clear site data (including cached files/service worker), reload the page, and reopen the extracted folder. This build uses a new cache version so old app.js files are not reused.


## Purchase invoice correction
Purchase invoices can be opened by tapping their PUR reference, then edited or deleted. Stock quantity, weighted-average cost, purchase totals and supplier due are recalculated. To protect inventory integrity, editing/deleting is blocked when later stock movements exist for an affected variant; correct later movements first.

Brand assets use the supplied ILMAYA emblem and favicon. The app brand text is ILMAYA FASHION.


Product images: add multiple images when creating or editing a product. Images are stored locally with the product; browser local storage capacity applies. Each image should be 2.5 MB or smaller. Existing single product images are preserved and shown in the new gallery.
