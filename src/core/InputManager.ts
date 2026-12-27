/** Keyboard + mouse on desktop, joystick + drag on touch. Exposes one device-neutral state. */
export class InputManager {
  keys = new Set<string>();
  lookX = 0; lookY = 0;
  stickX = 0; stickY = 0;
  touch = matchMedia('(pointer: coarse)').matches;
  interactHeld = false;
  sprintToggle = false;
  onPress: (key: string) => void = () => {};
  onPointerLockLost: () => void = () => {};
  onTouchDetected: () => void = () => {};
  private drag: { id: number; x: number; y: number } | null = null;
  private stick: { id: number; x: number; y: number } | null = null;
  private wasLocked = false;
  private wantLock = false;

  constructor(private canvas: HTMLCanvasElement) {
    addEventListener('keydown', (e) => {
      if (['Tab', 'Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
      this.keys.add(e.code);
      if (e.code === 'KeyE') this.interactHeld = true;
      if (!e.repeat) this.onPress(e.code);
    });
    addEventListener('keyup', (e) => { this.keys.delete(e.code); if (e.code === 'KeyE') this.interactHeld = false; });
    addEventListener('blur', () => this.reset());
    document.addEventListener('pointerlockchange', () => {
      const locked = document.pointerLockElement === canvas;
      // the browser grants the lock late: if a menu opened in the meantime, give it straight back
      if (locked && !this.wantLock) { document.exitPointerLock(); return; }
      if (this.wasLocked && !locked) { this.reset(); this.onPointerLockLost(); }
      this.wasLocked = locked;
    });
    addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch' && !this.touch) { this.touch = true; this.onTouchDetected(); }
    }, true);
    addEventListener('wheel', (e) => { if (!(e.target as HTMLElement).closest('.panel, .menu')) e.preventDefault(); }, { passive: false });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') {
        if (e.clientX < innerWidth * 0.45 && !this.stick) this.stick = { id: e.pointerId, x: e.clientX, y: e.clientY };
        else if (!this.drag) this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      } else if (document.pointerLockElement === canvas) {
        if (e.button === 0) { this.interactHeld = true; this.onPress('Click'); }
      } else {
        this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY };   // works even if pointer lock is refused
        this.lock();
      }
    });
    addEventListener('pointermove', (e) => {
      if (document.pointerLockElement === canvas) { this.lookX += e.movementX; this.lookY += e.movementY; return; }
      if (this.stick?.id === e.pointerId) {
        const dx = (e.clientX - this.stick.x) / 55, dy = (e.clientY - this.stick.y) / 55;
        const m = Math.max(1, Math.hypot(dx, dy));
        this.stickX = dx / m; this.stickY = dy / m;
      } else if (this.drag?.id === e.pointerId) {
        const k = e.pointerType === 'touch' ? 2 : 1.3;
        this.lookX += (e.clientX - this.drag.x) * k; this.lookY += (e.clientY - this.drag.y) * k;
        this.drag.x = e.clientX; this.drag.y = e.clientY;
      }
    });
    const end = (e: PointerEvent) => {
      if (this.stick?.id === e.pointerId) { this.stick = null; this.stickX = this.stickY = 0; }
      if (this.drag?.id === e.pointerId) this.drag = null;
      if (e.pointerType === 'mouse' && !this.keys.has('KeyE')) this.interactHeld = false;
    };
    addEventListener('pointerup', end);
    addEventListener('pointercancel', end);
  }
  lock() {
    if (this.touch) return;
    this.wantLock = true;
    try {
      const r = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      r?.catch(() => {});
    } catch { /* embedded frames may forbid pointer lock; drag-to-look still works */ }
  }
  unlock() {
    this.wasLocked = false;
    this.wantLock = false;
    if (document.pointerLockElement) document.exitPointerLock();
  }
  reset() { this.keys.clear(); this.drag = this.stick = null; this.stickX = this.stickY = this.lookX = this.lookY = 0; this.interactHeld = false; }
}
