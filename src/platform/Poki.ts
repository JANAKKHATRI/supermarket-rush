/** Thin adapter over the official Poki SDK. A no-op unless the SDK script is on the page (build:poki). */
interface SDK {
  init(): Promise<void>;
  gameLoadingFinished(): void;
  gameplayStart(): void;
  gameplayStop(): void;
  commercialBreak(onStart?: () => void): Promise<void>;
}
const sdk = (): SDK | undefined => (window as unknown as { PokiSDK?: SDK }).PokiSDK;
let ready = false;
let playing = false;

export const Poki = {
  async init() {
    const s = sdk();
    if (!s) return;
    try { await s.init(); ready = true; } catch (e) { console.warn('Poki SDK init failed; continuing without it', e); }
  },
  loadingFinished() { if (ready) sdk()!.gameLoadingFinished(); },
  start() { if (ready && !playing) { playing = true; sdk()!.gameplayStart(); } },
  stop() { if (ready && playing) { playing = false; sdk()!.gameplayStop(); } },
  async commercialBreak(mute: (m: boolean) => void) {
    if (!ready) return;
    try { await sdk()!.commercialBreak(() => mute(true)); } catch (e) { console.warn('commercialBreak failed', e); }
    mute(false);
  },
};
