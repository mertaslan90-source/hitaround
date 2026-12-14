import { WORLD_H, WORLD_W } from "./config.js";

export class InputController {
  constructor(canvas, onInput, onHotkey = null) {
    this.canvas = canvas;
    this.onInput = onInput;
    this.onHotkey = onHotkey;
    this.enabled = false;
    this.team = 0;
    this.baseAimY = WORLD_H * 0.5;
    this.keys = new Set();

    this.pointer = {
      active: false,
      id: null,
      startX: 0,
      startY: 0,
      curX: 0,
      curY: 0,
      action: "cover",
      lastStepAt: 0,
      lastTapAt: 0,
    };

    this._onPointerDown = this._onPointerDown.bind(this);
    this._onPointerMove = this._onPointerMove.bind(this);
    this._onPointerUp = this._onPointerUp.bind(this);
    this._onKeyDown = this._onKeyDown.bind(this);
    this._onKeyUp = this._onKeyUp.bind(this);

    canvas.addEventListener("pointerdown", this._onPointerDown);
    window.addEventListener("pointermove", this._onPointerMove);
    window.addEventListener("pointerup", this._onPointerUp);
    window.addEventListener("pointercancel", this._onPointerUp);
    window.addEventListener("keydown", this._onKeyDown);
    window.addEventListener("keyup", this._onKeyUp);
  }

  setEnabled(flag, team = 0, currentY = WORLD_H * 0.5) {
    this.enabled = Boolean(flag);
    this.team = team;
    this.baseAimY = currentY;
    if (!flag) {
      this.pointer.active = false;
      this.keys.clear();
    }
  }

  setBaseAimY(y) {
    this.baseAimY = y;
  }

  _toWorld(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / Math.max(1, rect.width)) * WORLD_W,
      y: ((clientY - rect.top) / Math.max(1, rect.height)) * WORLD_H,
    };
  }

  _onPointerDown(e) {
    if (!this.enabled) return;
    if (this.pointer.active) return;

    const pt = this._toWorld(e.clientX, e.clientY);
    const now = performance.now();
    const isDoubleTap = now - this.pointer.lastTapAt < 260;
    this.pointer.lastTapAt = now;

    this.pointer.active = true;
    this.pointer.id = e.pointerId;
    this.pointer.startX = pt.x;
    this.pointer.startY = pt.y;
    this.pointer.curX = pt.x;
    this.pointer.curY = pt.y;
    this.pointer.action = "cover";

    if (isDoubleTap) {
      this.onInput({ action: "cover", aimY: this.baseAimY, gadget: true });
    }
  }

  _onPointerMove(e) {
    if (!this.enabled || !this.pointer.active || e.pointerId !== this.pointer.id) return;
    const pt = this._toWorld(e.clientX, e.clientY);
    this.pointer.curX = pt.x;
    this.pointer.curY = pt.y;

    const dx = pt.x - this.pointer.startX;
    const dy = pt.y - this.pointer.startY;
    const dir = this.team === 0 ? 1 : -1;
    const forward = dx * dir;

    let action = "cover";
    let aimY = this.baseAimY + dy * 1.45;

    // Vertical drag with dominant vertical intent => helical climb/descend!
    if (Math.abs(dy) > 28 && Math.abs(dy) > Math.abs(dx) * 1.1) {
      action = dy < 0 ? "up" : "down";
      // Reset vertical anchor smoothly after triggering so holding up climbs repeatedly
      const now = performance.now();
      if (now - this.pointer.lastStepAt > 480) {
        this.pointer.lastStepAt = now;
        this.pointer.startY = pt.y;
      }
    } else if (forward > 18) {
      // Dragging thumb toward enemy tower => sweet peek & shoot!
      action = "peek";
    } else {
      action = "cover";
    }

    this.pointer.action = action;
    this.onInput({
      action,
      aimY: Math.max(55, Math.min(WORLD_H - 55, aimY)),
      gadget: false,
    });
  }

  _onPointerUp(e) {
    if (!this.pointer.active || e.pointerId !== this.pointer.id) return;
    this.pointer.active = false;
    this.pointer.action = "cover";
    if (this.enabled) {
      this.onInput({ action: "cover", aimY: this.baseAimY, gadget: false });
    }
  }

  _onKeyDown(e) {
    if (!this.enabled) return;
    if (e.target && ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName)) return;
    this.keys.add(e.code);

    if (e.code === "KeyF" || e.code === "KeyE") {
      this.onInput({ action: this._keyboardAction(), aimY: this.baseAimY, gadget: true });
      return;
    }
    if (this.onHotkey) {
      if (e.code === "Digit1") return this.onHotkey("frag");
      if (e.code === "Digit2") return this.onHotkey("smoke");
      if (e.code === "Digit3") return this.onHotkey("teargas");
      if (e.code === "Digit4") return this.onHotkey("airstrike");
      if (e.code === "KeyR") return this.onHotkey("plate");
      if (e.code === "KeyQ") return this.onHotkey("cycle_weapon");
    }
    this._emitKeyboard();
  }

  _onKeyUp(e) {
    if (!this.enabled) return;
    this.keys.delete(e.code);
    this._emitKeyboard();
  }

  _keyboardAction() {
    if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) return "up";
    if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) return "down";
    const peekKeys =
      this.team === 0
        ? this.keys.has("KeyD") || this.keys.has("ArrowRight") || this.keys.has("Space")
        : this.keys.has("KeyA") || this.keys.has("ArrowLeft") || this.keys.has("Space");
    return peekKeys ? "peek" : "cover";
  }

  _emitKeyboard() {
    this.onInput({
      action: this._keyboardAction(),
      aimY: this.baseAimY,
      gadget: false,
    });
  }

  getGestureVisual() {
    if (!this.pointer.active) return null;
    return {
      active: true,
      startX: this.pointer.startX,
      startY: this.pointer.startY,
      curX: this.pointer.curX,
      curY: this.pointer.curY,
      action: this.pointer.action,
    };
  }
}
