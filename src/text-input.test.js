import test from 'node:test';
import assert from 'node:assert/strict';
import { attachTextInput } from './text-input.js';

class FakeInput extends EventTarget {
  value = '';
}

function send(target, name, values = {}) {
  const event = new Event(name, { cancelable: true });
  for (const [key, value] of Object.entries(values)) Object.defineProperty(event, key, { value });
  target.dispatchEvent(event);
  return event;
}

test('uses input as the single source for ordinary key text', () => {
  const input = new FakeInput(), text = [], backspaces = [];
  attachTextInput(input, { onText: value => text.push(value), onBackspace: () => backspaces.push(true) });
  send(input, 'keydown', { key: 'a' });
  send(input, 'input', { inputType: 'insertText', data: 'a' });
  send(input, 'input', { inputType: 'insertText', data: 'か' });
  assert.deepEqual(text, ['a', 'か']);
  assert.deepEqual(backspaces, []);
  assert.equal(send(input, 'keydown', { key: 'Backspace' }).defaultPrevented, true);
  assert.deepEqual(backspaces, [true]);
});

test('ignores IME preedit and accepts its final text once with input or fallback commit', async () => {
  const input = new FakeInput(), text = [], states = [];
  attachTextInput(input, {
    onText: value => text.push(value),
    onBackspace: () => {},
    onCompositionChange: value => states.push(value)
  });
  send(input, 'compositionstart');
  send(input, 'compositionupdate', { data: 'や' });
  send(input, 'keydown', { key: 'Backspace', isComposing: true });
  send(input, 'input', { inputType: 'insertCompositionText', data: 'や', isComposing: true });
  assert.deepEqual(text, []);
  send(input, 'compositionend', { data: 'や' });
  send(input, 'input', { inputType: 'insertFromComposition', data: 'や' });
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.deepEqual(text, ['や']);
  assert.deepEqual(states, [true, false]);

  send(input, 'compositionstart');
  send(input, 'input', { inputType: 'insertCompositionText', data: 'さい', isComposing: true });
  send(input, 'compositionend', { data: 'さい' });
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.deepEqual(text, ['や', 'さい']);
  send(input, 'input', { inputType: 'insertFromComposition', data: 'さい' });
  send(input, 'compositionstart');
  send(input, 'compositionend', { data: 'っ' });
  send(input, 'input', { inputType: 'insertText', data: 'っ' });
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.deepEqual(text, ['や', 'さい', 'っ']);
  send(input, 'input', { inputType: 'insertText', data: 'さ' });
  assert.deepEqual(text, ['や', 'さい', 'っ', 'さ']);
});

test('uses physical Backspace code when key is masked by an IME', () => {
  const input = new FakeInput(), backspaces = [];
  attachTextInput(input, { onText: () => {}, onBackspace: () => backspaces.push(true) });
  const event = send(input, 'keydown', { key: 'Process', code: 'Backspace' });
  assert.equal(event.defaultPrevented, true);
  assert.deepEqual(backspaces, [true]);
});

test('keeps a session receiving text as input methods change', async () => {
  const input = new FakeInput(), text = [];
  attachTextInput(input, { onText: value => text.push(value), onBackspace: () => {} });
  send(input, 'input', { inputType: 'insertText', data: 'po' });
  send(input, 'compositionstart');
  send(input, 'compositionend', { data: 'て' });
  send(input, 'input', { inputType: 'insertFromComposition', data: 'て' });
  send(input, 'input', { inputType: 'insertText', data: 'to' });
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.deepEqual(text, ['po', 'て', 'to']);
});
