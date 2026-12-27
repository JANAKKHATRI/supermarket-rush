# Supermarket Rush — bug bounty audit (2026-12-27)

## Findings fixed

### High: untrusted save data could inject impossible game state
`parseSave()` checked only a small subset of fields. A hand-edited or corrupted localStorage save could supply impossible prices, unknown upgrade levels, invalid staff counts, inconsistent product data, or huge collections. Some of these states could break gameplay assumptions or bypass progression.

**Fix:** validate the save size, core state, shelves, boxes, orders, product prices, upgrade levels/prerequisites, staff unlocks/limits, stats, and objectives before accepting it. Invalid saves are rejected and the existing recovery flow starts a new game.

### Medium: malformed settings were applied without validation
The previous settings loader spread arbitrary JSON over defaults. Invalid volume, sensitivity, or quality values could reach audio, movement, and renderer setup.

**Fix:** clamp volumes and sensitivity, allow only the three supported quality values, and fall back to defaults for malformed settings.

### Low: biased cash-change answer shuffle
The previous `sort(() => Math.random() - 0.5)` comparator is not a valid consistent ordering function and can produce biased permutations.

**Fix:** use Fisher–Yates shuffling.

## Verification performed

- All TypeScript source files passed TypeScript transpilation/syntax diagnostics.
- Runtime tests of `parseSave()` passed: valid new-game and valid staff saves were accepted; malformed stock, unknown product, below-cost price, invalid upgrade level, staff without hiring unlock, unmet upgrade prerequisite, invalid mode, and oversized payload were rejected.

## Verification limitations

A full dependency install did not complete in this environment (`npm ci` timed out), so the production TypeScript type-check and Vite rebuild could not be run. The included browser E2E suite could not connect to its local test server in this environment (`ERR_BLOCKED_BY_ADMINISTRATOR`). No claim is made that the rebuilt browser game has passed the full E2E suite or that Poki has approved it.

Before publishing, run:

```bash
npm ci
npm run build
npm run build:poki
npm run build:single
python3 tests/e2e.py
python3 tests/poki.py
python3 tests/memory.py
python3 tests/balance.py
```


## Second-pass findings fixed

### Medium: save ledger was not reconciled with physical inventory
A crafted save could claim a different `ledger.received - ledger.sold` total from the sum of shelf, warehouse, and carried stock. The ledger's stated integrity purpose was therefore not enforced during load.

**Fix:** reject saves whose physical stock does not exactly reconcile with the ledger. Pending delivery orders are excluded because stock is only added to the ledger when a delivery arrives.

### Medium: crafted pending orders could exceed capacity or contain free stock
The loader previously accepted oversized pending-order collections and did not verify that case quantities and order costs matched the product catalogue. This could load over-capacity warehouses or deliveries with inconsistent costs.

**Fix:** validate case quantities, recompute each order cost, and enforce the saved warehouse capacity across stored, carried, and pending boxes.

### Low: negative or invalid spending inputs could create money
The shared `spend()` helper previously accepted a negative amount, which would increase the balance if ever reached with invalid input.

**Fix:** reject non-finite and negative spending amounts. `recordSale()` also rejects empty or malformed sale baskets and invalid product prices before mutating financial statistics.


### Medium: staff-held boxes were omitted from warehouse capacity checks
The stocker removes a box from `state.boxes` while carrying it. The manager's auto-order calculation considered held stock when checking product levels, but did not reserve its warehouse slot. Manual orders also ignored staff-held boxes. A delivery could therefore push the saved warehouse above its capacity, causing the new save validation to reject a legitimate save.

**Fix:** include staff-held boxes in manual and automatic order capacity calculations and in the displayed storage count.


## Re-test status

- Source-level review completed for the second pass.
- Starting inventory reconciles: 32 shelf units + 8 × 12 warehouse units = 128 units, matching the initial ledger.
- Pending delivery case quantities and costs now follow the order-generation rules.
- Warehouse capacity now includes boxes held by the stocker when placing manual or automatic orders.
- `npm ci` could not complete because the required Vite package was not available from the offline cache; the online install timed out.
- Browser tests remain blocked by the environment's local HTTP navigation restriction (`ERR_BLOCKED_BY_ADMINISTRATOR`).
- Production and Poki builds are therefore still unverified.


## Re-test status

- Source-level review completed for the second pass.
- Starting inventory reconciles: 32 shelf units + 8 × 12 warehouse units = 128 units, matching the initial ledger.
- Pending delivery case quantities and costs now follow the order-generation rules.
- Warehouse capacity now includes boxes held by the stocker when placing manual or automatic orders.
- `npm ci` could not complete because the required Vite package was not available from the offline cache; the online install timed out.
- Browser tests remain blocked by the environment's local HTTP navigation restriction (`ERR_BLOCKED_BY_ADMINISTRATOR`).
- Production and Poki builds are therefore still unverified.
