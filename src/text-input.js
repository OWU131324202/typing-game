// Route committed text and IME output through one path. Printable keydown
// events are deliberately ignored; browsers also emit input for those keys.
export function attachTextInput(input, { onText, onBackspace, onCompositionChange = () => {} }) {
  let composing = false;
  let pendingComposition = null;
  let compositionEcho = null;
  let recentInput = null;

  input.addEventListener('keydown', (event) => {
    if (event.isComposing || composing) return;
    // `key` can be "Process" in some IMEs; `code` still identifies the
    // physical Backspace key. Printable keys stay on the input event path so
    // they cannot be delivered twice.
    if (event.key === 'Backspace' || event.code === 'Backspace') {
      event.preventDefault();
      onBackspace();
    }
  });
  input.addEventListener('compositionstart', () => {
    composing = true;
    pendingComposition = null;
    compositionEcho = null;
    recentInput = null;
    onCompositionChange(true);
  });
  input.addEventListener('compositionupdate', () => {
    // Preedit text remains untouched and is never sent to the validator.
  });
  input.addEventListener('compositionend', (event) => {
    composing = false;
    onCompositionChange(false);
    const text = event.data || '';
    if (!text) { input.value = ''; return; }
    if (recentInput && recentInput.text === text && Date.now() - recentInput.at < 100) {
      recentInput = null;
      input.value = '';
      return;
    }
    const pending = { text };
    pendingComposition = pending;
    // The final input event may follow compositionend with different
    // inputTypes across browsers. Wait one task for it, and treat it as the
    // composition commit instead of sending both events to the game.
    globalThis.setTimeout(() => {
      if (pendingComposition !== pending) return;
      pendingComposition = null;
      onText(text);
      compositionEcho = { text, expires: Date.now() + 100 };
      input.value = '';
    }, 0);
  });
  input.addEventListener('input', (event) => {
    if (composing || event.isComposing) return;
    const value = event.data || input.value;
    if (!value) return;
    if (pendingComposition && (value === pendingComposition.text || input.value === pendingComposition.text)) {
      const pending = pendingComposition;
      pendingComposition = null;
      compositionEcho = { text: pending.text, expires: Date.now() + 100 };
      recentInput = { text: pending.text, at: Date.now() };
      onText(pending.text);
      input.value = '';
      return;
    }
    if (compositionEcho && compositionEcho.expires >= Date.now() && value === compositionEcho.text) {
      compositionEcho = null;
      input.value = '';
      return;
    }
    compositionEcho = null;
    recentInput = /Composition/i.test(event.inputType || '') ? { text: value, at: Date.now() } : null;
    onText(value);
    input.value = '';
  });

  return {
    get isComposing() { return composing; },
    reset() {
      composing = false;
      pendingComposition = null;
      compositionEcho = null;
      recentInput = null;
      input.value = '';
      onCompositionChange(false);
    }
  };
}
