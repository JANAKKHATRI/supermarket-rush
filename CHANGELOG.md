# Changelog

## 0.2.0 — graphics overhaul
- Ceiling with light panels, polished tiled floor, contact shadows, glass shop front and chilled cabinets with doors.
- A distinct model and printed label for each product; shelves stocked on both faces.
- Shoppers and staff with jointed arms and legs, faces, hair and shoes.
- More detailed counters, carts, boxes, cars, trees and wall signs.
- High uses reflective materials and shadows; Medium and Low use cheaper lighting. High steps down by itself on slow devices.

## 0.1.0
- Store scene, first-person movement, desktop and touch controls.
- 20 products, stocking, ordering and deliveries, checkout with scanning and change.
- Shopper AI with A* pathfinding, queues and patience.
- Economy, daily reports, bankruptcy, upgrades, expansion, four staff roles.
- Daily objectives, four timed challenges, saving, synthesised sound and music, Poki adapter.

### Fixed during testing
- Pointer lock granted late could freeze the cursor over a menu and block buttons.
- Leaving the page from a main-menu screen could overwrite the save with an empty store.
- Staff screen buttons stacked unevenly.
- Sale popup lingered over the day report.

### Balance
- Sale prices raised about 15% and wages lowered, because a fully staffed store only broke even.
- Big Earner target 150 → 175, Margin Master 60 → 80 to match.

## 0.2.1 — security and reliability audit
- Hardened save parsing against oversized, malformed, inconsistent, and impossible game states.
- Validate product prices against wholesale/default price limits and validate upgrade prerequisites and staff unlocks.
- Sanitize saved audio, music, sensitivity, and graphics settings before applying them.
- Replaced the non-transitive random sort used for cash-change options with Fisher–Yates shuffling.

- Second-pass audit: enforce save inventory/ledger reconciliation, validate pending delivery cost and warehouse capacity, and harden economy input validation.
- Second-pass follow-up: count stocker-held boxes against warehouse capacity for manual and manager orders.
