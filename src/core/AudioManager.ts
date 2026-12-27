/** All sounds are synthesised with Web Audio, so there are no audio files to load. */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private sfxGain!: GainNode;
  private musicGain!: GainNode;
  private nextNote = 0;
  private step = 0;
  sfxVolume = 0.7;
  musicVolume = 0.35;
  private muted = false;

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as any).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC() as AudioContext;
      this.sfxGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.sfxGain.connect(this.ctx.destination);
      this.musicGain.connect(this.ctx.destination);
      this.apply();
    }
    if (this.ctx.state === 'suspended' && !this.muted) void this.ctx.resume();
  }
  apply() {
    if (!this.ctx) return;
    this.sfxGain.gain.value = this.sfxVolume;
    this.musicGain.gain.value = this.musicVolume * 0.35;
  }
  setMuted(m: boolean) {
    this.muted = m;
    if (this.ctx) void (m ? this.ctx.suspend() : this.ctx.resume());
  }
  private tone(freq: number, at: number, dur: number, type: OscillatorType, vol: number, out: GainNode) {
    const c = this.ctx!;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, c.currentTime + at);
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + at + dur);
    o.connect(g); g.connect(out);
    o.onended = () => { o.disconnect(); g.disconnect(); };
    o.start(c.currentTime + at); o.stop(c.currentTime + at + dur);
  }
  play(name: 'pickup' | 'place' | 'beep' | 'cash' | 'upgrade' | 'error' | 'click' | 'happy' | 'angry' | 'truck' | 'clean') {
    if (!this.ctx || this.muted) return;
    const table: Record<string, [number, number, number, OscillatorType][]> = {
      pickup: [[330, 0, 0.08, 'triangle'], [495, 0.06, 0.1, 'triangle']],
      place: [[220, 0, 0.09, 'sine'], [180, 0.04, 0.08, 'sine']],
      beep: [[1320, 0, 0.09, 'square']],
      cash: [[988, 0, 0.1, 'square'], [1319, 0.09, 0.3, 'square'], [1760, 0.15, 0.3, 'triangle']],
      upgrade: [[523, 0, 0.15, 'triangle'], [659, 0.12, 0.15, 'triangle'], [784, 0.24, 0.15, 'triangle'], [1047, 0.36, 0.4, 'triangle']],
      error: [[160, 0, 0.18, 'sawtooth']],
      click: [[700, 0, 0.04, 'sine']],
      happy: [[660, 0, 0.1, 'sine'], [880, 0.1, 0.16, 'sine']],
      angry: [[300, 0, 0.15, 'sawtooth'], [200, 0.14, 0.25, 'sawtooth']],
      truck: [[294, 0, 0.18, 'square'], [294, 0.24, 0.3, 'square']],
      clean: [[900, 0, 0.06, 'sine'], [1100, 0.06, 0.06, 'sine'], [1400, 0.12, 0.1, 'sine']],
    };
    for (const [f, at, d, t] of table[name]) this.tone(f, at, d, t, t === 'sine' || t === 'triangle' ? 0.3 : 0.12, this.sfxGain);
  }
  /** Call every frame: schedules a gentle looping tune a little ahead of time. */
  tick() {
    const c = this.ctx;
    if (!c || this.muted || this.musicVolume <= 0 || c.state !== 'running') return;
    const melody = [0, 4, 7, 11, 9, 7, 4, 7, 5, 9, 12, 9, 7, 4, 2, -1];
    const bass = [-24, -19, -22, -17];
    if (this.nextNote < c.currentTime) this.nextNote = c.currentTime + 0.05;
    while (this.nextNote < c.currentTime + 0.3) {
      const at = this.nextNote - c.currentTime;
      const i = this.step % 32;
      if (i % 2 === 0) this.tone(523.25 * 2 ** (melody[(i / 2) % 16] / 12), at, 0.3, 'sine', 0.22, this.musicGain);
      if (i % 8 === 0) this.tone(523.25 * 2 ** (bass[i / 8] / 12), at, 1.1, 'triangle', 0.35, this.musicGain);
      this.step++;
      this.nextNote += 0.19;
    }
  }
}
