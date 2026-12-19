import test from 'node:test';
import assert from 'node:assert/strict';
import { createTypingSession, typeRoman, typeKana, sessionComplete, sessionDisplay, sessionProgress, backspace } from './typing.js';

function enter(reading, input) {
  const session = createTypingSession(reading);
  for (const key of input) assert.equal(typeRoman(session, key), true, `${input} should accept ${key}`);
  return session;
}

test('accepts common alternate spellings', () => {
  for (const [reading, spelling] of [['shi','si'],['shi','shi'],['shi','ci'],['chi','ti'],['tsu','tu'],['fu','hu'],['ji','zi'],['sya','sha'],['sya','sya'],['sya','sixya'],['sya','shilya'],['kya','kilya'],['tya','cha'],['tya','cya'],['tya','tya'],['syu','shu'],['thi','thi'],['thi','texi'],['thi','teli']]) {
    assert.equal(sessionComplete(enter(reading, spelling)), true, `${reading} as ${spelling}`);
  }
});

test('allows romanization choices to change within a phrase and retains progress after a typo', () => {
  const session = createTypingSession('shiowofuru');
  for (const key of 'siowofur') assert.equal(typeRoman(session,key),true);
  assert.equal(typeRoman(session,'x'),false);
  assert.equal(session.typed,'siowofur');
  assert.equal(typeRoman(session,'u'),true);
  assert.equal(sessionComplete(session),true);
});

test('keeps the displayed romaji aligned with each accepted key across full prompts', () => {
  for (const reading of ['potetowoageru', 'shiowofuru', 'chiizuwonoseru', 'banzuwooku']) {
    const session = createTypingSession(reading);
    assert.equal(sessionDisplay(session), reading);
    for (let i = 0; i < reading.length; i++) {
      const typed = reading.slice(0, i + 1);
      assert.equal(typeRoman(session, reading[i]), true, `${reading} should accept ${reading[i]} at ${i}`);
      assert.equal(session.typed, typed);
      assert.equal(sessionProgress(session), typed.length);
      // The completed portion is exactly the keystrokes already accepted;
      // in particular, a partial `wo` must not be repeated in the suffix.
      assert.equal(sessionDisplay(session), reading, `${reading} after ${typed}`);
      assert.equal(sessionDisplay(session).slice(0, sessionProgress(session)), typed);
    }
    assert.equal(sessionComplete(session), true);
  }
});

test('shows potetowoageru once at every required input stage and ignores typos', () => {
  const reading = 'potetowoageru';
  const stages = ['', 'p', 'po', 'pot', 'pote', 'potet', 'poteto', 'potetow', 'potetowo', reading];
  const session = createTypingSession(reading);
  assert.equal(sessionDisplay(session), reading, 'before input');
  let entered = '';
  for (const stage of stages.slice(1)) {
    const next = stage.slice(entered.length);
    for (const key of next) assert.equal(typeRoman(session, key), true, `${stage} accepts ${key}`);
    entered = stage;
    assert.equal(sessionDisplay(session), reading, `after ${stage}`);
    assert.equal(sessionDisplay(session).slice(0, sessionProgress(session)), entered);
  }
  assert.equal(sessionComplete(session), true);

  const retry = createTypingSession(reading);
  for (const key of 'potet') assert.equal(typeRoman(retry, key), true);
  const shownBeforeMistake = sessionDisplay(retry);
  assert.equal(typeRoman(retry, 'x'), false);
  assert.equal(sessionDisplay(retry), shownBeforeMistake);
  assert.equal(retry.typed, 'potet');
});

test('keeps alternate roman spellings and direct kana progress consistent', () => {
  const roman = createTypingSession('shiowofuru');
  for (const key of 'siowofuru') {
    assert.equal(typeRoman(roman, key), true);
    assert.ok(sessionDisplay(roman).startsWith(roman.typed));
    assert.equal(sessionDisplay(roman).slice(0, sessionProgress(roman)), roman.typed);
  }
  assert.equal(sessionComplete(roman), true);
  assert.equal(sessionDisplay(roman), 'siowofuru');

  // Before a vowel, plain `n` is not a complete spelling of ん. The shown
  // continuation must therefore use an accepted variant such as `nn`.
  const nasal = createTypingSession("shin'ai");
  for (const key of 'shinnai') {
    assert.ok(sessionDisplay(nasal).startsWith(nasal.typed));
    assert.equal(typeRoman(nasal, key), true);
    assert.ok(sessionDisplay(nasal).startsWith(nasal.typed));
  }
  assert.equal(sessionComplete(nasal), true);

  for (const [reading, kana] of [
    ['potetowoageru', 'ぽてとをあげる'],
    ['shiowofuru', 'しおをふる'],
    ['chiizuwonoseru', 'ちいずをのせる'],
    ['banzuwooku', 'ばんずをおく']
  ]) {
    const session = createTypingSession(reading);
    for (let i = 0; i < kana.length; i++) {
      const typedKana = kana.slice(0, i + 1);
      assert.equal(typeKana(session, kana[i]), true, `${kana} should accept ${kana[i]} at ${i}`);
      assert.equal(session.typedKana, typedKana);
      assert.equal(sessionProgress(session), typedKana.length);
      assert.equal(sessionDisplay(session), kana);
      assert.equal(sessionDisplay(session).slice(0, sessionProgress(session)), typedKana);
    }
    assert.equal(sessionComplete(session), true);
  }
});

test('keeps candidate-specific displays aligned for shi, si, and ci', () => {
  for (const spelling of ['shi', 'si', 'ci']) {
    const session = createTypingSession('shi');
    assert.equal(sessionDisplay(session), 'shi');
    for (const key of spelling) {
      assert.equal(typeRoman(session, key), true, `${spelling} accepts ${key}`);
      const shown = sessionDisplay(session);
      assert.ok(shown.startsWith(session.typed), `${spelling} display starts with accepted input`);
      assert.equal(shown.slice(0, sessionProgress(session)), session.typed);
    }
    assert.equal(sessionDisplay(session), spelling);
    assert.equal(sessionComplete(session), true);
  }
});

test('switches between romaji and kana while preserving completed progress', () => {
  const session = createTypingSession('potetowoageru');
  for (const key of 'pote') assert.equal(typeRoman(session, key), true);
  assert.equal(typeKana(session, 'と'), true);
  assert.equal(session.typedKana, 'ぽてと');
  assert.equal(sessionDisplay(session).slice(0, sessionProgress(session)), 'ぽてと');
  assert.equal(typeRoman(session, 'w'), true);
  assert.equal(sessionDisplay(session).slice(0, sessionProgress(session)), 'potetow');
  assert.equal(sessionComplete(session), false);
});

test('creates sessions directly from hiragana readings and preserves kanji prompt separation', () => {
  const session = createTypingSession('やさいをきる');
  assert.equal(sessionDisplay(session), 'yasaiwokiru');
  for (const key of 'yasaiwo') assert.equal(typeRoman(session, key), true);
  assert.equal(sessionComplete(session), false);
  assert.equal(typeKana(session, 'き'), true);
  assert.equal(typeKana(session, 'る'), true);
  assert.equal(sessionComplete(session), true);
});

test('can switch input methods in the middle of a contracted kana', () => {
  const session = createTypingSession('きゃく');
  assert.equal(typeKana(session, 'き'), true);
  assert.equal(typeRoman(session, 'x'), true);
  assert.equal(sessionDisplay(session).slice(0, sessionProgress(session)), 'kix');
  for (const key of 'yaku') assert.equal(typeRoman(session, key), true);
  assert.equal(sessionComplete(session), true);
});

test('supports small tsu, n variants, backspace, and direct kana input', () => {
  assert.equal(sessionComplete(enter('gakkou','gakkou')),true);
  assert.equal(sessionComplete(enter('panwoyaku','pannwoyaku')),true);
  assert.equal(sessionComplete(enter('panwoyaku',"pan'woyaku")),true);
  assert.equal(sessionComplete(enter("shin'ai","shin'ai")),true);
  const nasal=createTypingSession("shin'ai");
  for(const key of 'shin') assert.equal(typeRoman(nasal,key),true);
  assert.equal(typeRoman(nasal,'a'),false);
  const retry=createTypingSession('shi');
  typeRoman(retry,'s'); backspace(retry);
  assert.equal(retry.typed,'');
  assert.equal(sessionComplete(enter('panwoyaku','panwoyaku')),true);
  const kana=createTypingSession('panwoyaku');
  for(const character of 'ぱんをやく') assert.equal(typeKana(kana,character),true);
  assert.equal(sessionComplete(kana),true);
});

test('accepts direct hiragana for long vowels, small tsu, and contracted sounds', () => {
  for (const [reading, kana] of [
    ['がっこう', 'がっこう'],
    ['ちいず', 'ちいず'],
    ['きゃく', 'きゃく'],
    ['しゅうまい', 'しゅうまい']
  ]) {
    const session = createTypingSession(reading);
    for (const character of kana) assert.equal(typeKana(session, character), true, `${reading} accepts ${character}`);
    assert.equal(sessionComplete(session), true, reading);
  }
});
