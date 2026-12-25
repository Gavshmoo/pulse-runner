export function createInputController(element, doc = document, getScale = () => 1) {
  const activePointers = new Map();
  const pressedKeys = new Set();

  let pendingDx = 0;
  let pendingDy = 0;
  let pausePressed = false;

  const win = (doc && doc.defaultView) || globalThis;

  function resolveScale() {
    const raw = typeof getScale === 'function' ? getScale() : 1;
    return Number.isFinite(raw) && raw > 0 ? raw : 1;
  }

  function onPointerDown(e) {
    if (!Number.isFinite(e.clientX) || !Number.isFinite(e.clientY)) return;
    if (activePointers.size > 0 && !activePointers.has(e.pointerId)) return;
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (element && typeof element.setPointerCapture === 'function') {
      try {
        element.setPointerCapture(e.pointerId);
      } catch {
        // Synthetic events or non-active pointers may throw on setPointerCapture
      }
    }
  }

  function onPointerMove(e) {
    if (!Number.isFinite(e.clientX) || !Number.isFinite(e.clientY)) return;
    const prev = activePointers.get(e.pointerId);
    if (!prev) return;
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    prev.x = e.clientX;
    prev.y = e.clientY;

    const scale = resolveScale();
    pendingDx += dx / scale;
    pendingDy += dy / scale;
  }

  function releasePointer(e) {
    activePointers.delete(e.pointerId);
  }

  function onTouchMove(e) {
    e.preventDefault();
  }

  function onGesture(e) {
    e.preventDefault();
  }

  function isGameMovementKey(code) {
    return (
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'KeyA' ||
      code === 'KeyD' ||
      code === 'KeyW' ||
      code === 'KeyS'
    );
  }

  function onKeyDown(e) {
    const code = e.code;
    if (isGameMovementKey(code)) {
      e.preventDefault();
      pressedKeys.add(code);
      return;
    }
    if (code === 'KeyP' || code === 'Escape') {
      e.preventDefault();
      if (!e.repeat) {
        pausePressed = true;
      }
    }
  }

  function onKeyUp(e) {
    pressedKeys.delete(e.code);
  }

  function onBlur() {
    pressedKeys.clear();
    activePointers.clear();
  }

  if (element) {
    element.addEventListener('pointerdown', onPointerDown);
    element.addEventListener('pointermove', onPointerMove);
    element.addEventListener('pointerup', releasePointer);
    element.addEventListener('pointercancel', releasePointer);
    element.addEventListener('lostpointercapture', releasePointer);
    element.addEventListener('touchmove', onTouchMove, { passive: false });
  }

  if (doc) {
    doc.addEventListener('gesturestart', onGesture, { passive: false });
    doc.addEventListener('gesturechange', onGesture, { passive: false });
    doc.addEventListener('gestureend', onGesture, { passive: false });
    doc.addEventListener('keydown', onKeyDown);
    doc.addEventListener('keyup', onKeyUp);
  }

  if (win && typeof win.addEventListener === 'function') {
    win.addEventListener('blur', onBlur);
  }

  function consumeFrameInput() {
    let axisX = 0;
    let axisY = 0;

    if (pressedKeys.has('ArrowLeft') || pressedKeys.has('KeyA')) axisX -= 1;
    if (pressedKeys.has('ArrowRight') || pressedKeys.has('KeyD')) axisX += 1;
    if (pressedKeys.has('ArrowUp') || pressedKeys.has('KeyW')) axisY -= 1;
    if (pressedKeys.has('ArrowDown') || pressedKeys.has('KeyS')) axisY += 1;

    const frameInput = {
      moveDx: pendingDx,
      moveDy: pendingDy,
      axisX,
      axisY,
      pausePressed,
    };

    pendingDx = 0;
    pendingDy = 0;
    pausePressed = false;

    return frameInput;
  }

  function destroy() {
    if (element) {
      element.removeEventListener('pointerdown', onPointerDown);
      element.removeEventListener('pointermove', onPointerMove);
      element.removeEventListener('pointerup', releasePointer);
      element.removeEventListener('pointercancel', releasePointer);
      element.removeEventListener('lostpointercapture', releasePointer);
      element.removeEventListener('touchmove', onTouchMove);
    }
    if (doc) {
      doc.removeEventListener('gesturestart', onGesture);
      doc.removeEventListener('gesturechange', onGesture);
      doc.removeEventListener('gestureend', onGesture);
      doc.removeEventListener('keydown', onKeyDown);
      doc.removeEventListener('keyup', onKeyUp);
    }
    if (win && typeof win.removeEventListener === 'function') {
      win.removeEventListener('blur', onBlur);
    }
    activePointers.clear();
    pressedKeys.clear();
  }

  return {
    consumeFrameInput,
    destroy,
  };
}
