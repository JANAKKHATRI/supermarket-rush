# Feature, testing, performance and publishing report

## Features
Done: everything in the list in CHANGELOG 0.1.0, all ten upgrades, four employee types, normal and challenge modes, three daily objectives, automatic saving with reset confirmation and corrupted-save handling, Low/Medium/High graphics, sound and music volume.

Simplified:
- Deliveries: a truck animation and boxes appearing in the stock room. There is no separate unloading step.
- Cashier, cleaner and manager use very simple AI. The cashier and manager stand at a fixed spot.
- Management screens pause the game.
- "Earn $500 in one day" became "Big Earner: $175 in 5 minutes".
- Ambient occlusion is faked with soft contact shadows (not on Low); real shadows are on High only.
- No compressed or lazy-loaded assets, since the game has no image, model or audio files.

## Testing (headless Chrome, software rendering)
- `tests/e2e.py`: all checks passed (run on Low quality, plus a quality-switching check). Covers movement, walls, pick up, stocking, checkout, change, ordering, delivery, prices, pause, save and continue, all upgrades, staff, path reachability, stock conservation, report arithmetic, bankruptcy, corrupted save, four challenges, touch joystick, look and USE, portrait layout, console errors.
- `tests/poki.py`: 3 of 3 passed with a stand-in SDK, not Poki's real one.
- Challenges: Rush Hour, Big Earner and Margin Master were completed by simulated staff. Stock Sprint was completed by scripted player actions with shortened walking.
- Not tested: a real phone, iOS Safari, Android Chrome, Firefox, real mouse capture, how audio sounds, and whether the game is fun.

## Performance (0.2.0)
- Single-file build: about 675 KB before compression.
- Busy, fully expanded store: about 350 draw calls and 130,000 triangles.
- Twelve simulated days: heap about 21 MB and stable, GPU resource counts unchanged.
- The new graphics cost more than 0.1.0. In software rendering at 1280x720, per frame: Low 18 -> 55 ms, Medium 44 -> 130 ms, High 72 -> 333 ms (measured partway through the work; compare as ratios only).
- Not measured on real hardware. If a phone stutters, choose Low in Settings.

## Poki checklist
Checked against https://sdk.poki.com/new-requirements and https://sdk.poki.com/html5.
- [x] SDK init, gameLoadingFinished, gameplayStart/Stop, commercialBreak (between days), audio muted during breaks
- [x] Playable if the SDK is blocked
- [x] No other external requests; initial download far below 8 MB
- [x] localStorage wrapped in try/catch; Esc pauses; test hook removed from the Poki build
- [ ] Test on real desktop, phone and tablet
- [ ] Check in Poki Inspector
- [ ] 16:9 check at 640x360, 836x470 and 1031x580
- [ ] Static and animated thumbnails
- [ ] Additional languages (English only today)
- [ ] Developer account and submission (yours to do)

The game has not been submitted to or approved by Poki.

## Known limitations
- Progress is saved per browser; it does not move between devices.
- A reload closes the store; shoppers in the store are dropped and their items return to stock.
- Shoppers can briefly overlap in tight spots; one that gets stuck is moved to its destination.
- Only the first 48 stock-room boxes are drawn.
