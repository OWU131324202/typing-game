import './style.css';
import { createTypingSession, typeRoman, typeKana, backspace, sessionComplete, sessionDisplay, sessionProgress, romajiFromReading } from './typing.js';
import { attachTextInput } from './text-input.js';

const $ = (selector) => document.querySelector(selector);
const ui = {
  title: $('#title-screen'), match: $('#match-screen'), result: $('#result-screen'), input: $('#cook-input'),
  length: $('#prompt-length'), genre: $('#prompt-genre'), questions: $('#question-count'), request: $('#custom-request'), generate: $('#generate-button'), play: $('#custom-start-button'), status: $('#custom-status'), preview: $('#generated-preview'), previewText: $('#preview-text'), previewCount: $('#preview-count'),
  timer: $('#timer'), timebar: $('#timebar'), timebarFill: $('#timebar-fill'), typingEffects: $('#typing-effects'), mode: $('#mode-label'), lengthLabel: $('#length-label'), score: $('#score'), accuracy: $('#accuracy'), correct: $('#correct-count'), misses: $('#miss-count'), question: $('#question-number'), progress: $('#question-progress'), text: $('#task-text'), prompt: $('#romaji-prompt'), next: $('#next-text'), countdown: $('#countdown-overlay'), countdownLabel: $('#countdown-label'),
  best: $('#best-score'), bestUnit: $('#best-unit'), resultBest: $('#result-best'), speed: $('#result-speed'), resultAccuracy: $('#result-accuracy'), resultCorrect: $('#result-correct'), resultTotal: $('#result-total'), resultClearRate: $('#result-clear-rate'), resultDuration: $('#result-duration'), resultMisses: $('#result-misses'), analysis: $('#result-analysis'), analysisStatus: $('#analysis-status'), weak: $('#weak-pattern'), advice: $('#improvement-advice'), challenge: $('#challenge-button')
};
const ambientLayer = $('#ambient-layer');
const ambientControls = [...document.querySelectorAll('.ambient-control')];
const COUNTDOWN = ['3', '2', '1', 'GO!'];
const ROUND_SECONDS = 40;
const LENGTH_NAMES = { word: '単語', short: '短文', long: '長文', random: 'ランダム' };
const GENRE_NAMES = { daily: '日常会話', polite: '敬語', service: '接客用語', business: 'ビジネス', food: '料理・食べ物', travel: '旅行', animals: '動物', any: 'おまかせ' };
const AMBIENT_WORDS = {
  daily: ['日常', '会話', 'ことば', '笑顔', '朝', '友達', '暮らし', 'ひと休み'],
  polite: ['感謝', '丁寧', '言葉', '恐縮です', '承知', '心配り', 'お礼', '敬語'],
  service: ['接客', '笑顔', 'ご案内', '感謝', 'おもてなし', '歓迎', '丁寧', '予約'],
  business: ['企画', '改善', '提案', '会議', '目標', '協力', '計画', '成果'],
  food: ['寿司', 'まぐろ', '料理', 'おいしい', '野菜', '味噌汁', '食卓', 'ごはん'],
  travel: ['旅', '空', '世界', '景色', '出発', '港', '列車', '地図'],
  animals: ['猫', '犬', '小鳥', '自然', '森', 'しっぽ', 'いきもの', '散歩'],
  any: ['ことば', '文字', 'かな', 'ひらがな', '漢字', 'typing', 'hello', 'practice']
};
const STORAGE_KEY = 'kotoba-typing-v1';
const saved = readSaved();
let generatedProblems = null;
let generatedConfig = null;
let run = null;
let timerId = 0;
let frameId = 0;
let composing = false;
let inputEvents = null;
let ambientRequestTimer = 0;

function applyAmbient(genre = ui.genre.value, request = ui.request.value) {
  $('#game').dataset.genre = genre in AMBIENT_WORDS ? genre : 'any';
  const customWords = request.split(/[、。・,，\s／\/]+/).map((word) => word.trim()).filter((word) => [...word].length >= 2 && [...word].length <= 8 && /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(word));
  const words = [...new Set([...(AMBIENT_WORDS[$('#game').dataset.genre] || AMBIENT_WORDS.any), ...customWords])];
  const glyphs = [...words, ...new Set([...words.join('').replace(/\s/g, '')])];
  ambientLayer.replaceChildren(...Array.from({ length: 24 }, (_, index) => {
    const item = document.createElement('span');
    item.className = 'ambient-word';
    item.textContent = glyphs[Math.floor(Math.random() * glyphs.length)];
    item.style.setProperty('--x', `${Math.random() * 96 + 2}%`);
    item.style.setProperty('--size', `${16 + Math.random() * 26}px`);
    item.style.setProperty('--duration', `${27 + Math.random() * 25}s`);
    item.style.setProperty('--delay', `${-Math.random() * 50}s`);
    item.style.setProperty('--drift', `${Math.round(Math.random() * 80 - 40)}px`);
    item.style.setProperty('--opacity', `${(0.1 + Math.random() * 0.1).toFixed(2)}`);
    return item;
  }));
}
function setAmbientEnabled(enabled) {
  $('#game').classList.toggle('ambient-disabled', !enabled);
  if (!enabled) ui.typingEffects.replaceChildren();
  ambientControls.forEach((control) => { control.checked = enabled; });
  try { localStorage.setItem('kotoba-typing-ambient', enabled ? 'on' : 'off'); } catch { /* Animation preference is optional. */ }
}

function readSaved() {
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    return { bestByCondition: data.bestByCondition && typeof data.bestByCondition === 'object' ? data.bestByCondition : {} };
  } catch { return { bestByCondition: {} }; }
}
function persist() { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(saved)); } catch { /* The current session remains playable without storage. */ } }
function normalizeProblem(problem) { return { text: problem.text.trim().slice(0, 60), reading: problem.reading.normalize('NFKC') }; }
function setupConfig() {
  return {
    length: ui.length.value, genre: ui.genre.value, request: ui.request.value.trim(),
    questionCount: Number(ui.questions.value)
  };
}
function conditionKey(config) {
  return JSON.stringify([config.length, config.genre, config.request, config.questionCount, ROUND_SECONDS]);
}
function formatDuration(seconds) {
  const whole = Math.max(seconds > 0 ? 1 : 0, Math.round(seconds));
  if (whole < 60) return `${whole}秒`;
  return `${Math.floor(whole / 60)}分${String(whole % 60).padStart(2, '0')}秒`;
}
function renderBestSummary(config = setupConfig()) {
  const best = saved.bestByCondition[conditionKey(config)];
  ui.best.textContent = best ? String(best.speed) : '—';
  ui.bestUnit.textContent = best ? `文字/分 · ${best.accuracy}%` : '文字/分 · —%';
}
function betterResult(candidate, previous) {
  const candidateQuality = candidate.speed * candidate.accuracy;
  const previousQuality = previous ? previous.speed * previous.accuracy : -1;
  return !previous || candidateQuality > previousQuality
    || (candidateQuality === previousQuality && candidate.speed > previous.speed)
    || (candidateQuality === previousQuality && candidate.speed === previous.speed && candidate.clearRate > previous.clearRate);
}
function duplicateProblemCount(problems) {
  if (!Array.isArray(problems)) return 0;
  const seenTexts = new Set(), seenReadings = new Set();
  let duplicates = 0;
  for (const problem of problems) {
    if (typeof problem?.text !== 'string' || typeof problem?.reading !== 'string') continue;
    const text = problem.text.normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('ja');
    const reading = problem.reading.normalize('NFKC').trim();
    if (seenTexts.has(text) || seenReadings.has(reading)) duplicates += 1;
    seenTexts.add(text);
    seenReadings.add(reading);
  }
  return duplicates;
}
function validProblems(problems, length, count) {
  if (!Array.isArray(problems) || problems.length !== count || duplicateProblemCount(problems)) return false;
  return problems.every((problem) => {
    if (!problem || typeof problem.text !== 'string' || !problem.text.trim() || problem.text.length > 60 || typeof problem.reading !== 'string' || !/^[ぁ-ゖー]{2,40}$/.test(problem.reading)) return false;
    const spelling = romajiFromReading(problem.reading);
    if (!/^[a-z'^-]{2,60}$/i.test(spelling)) return false;
    if (length === 'word') return [...problem.reading].length <= 12;
    if (length === 'short') return [...problem.reading].length >= 6 && [...problem.reading].length <= 24;
    if (length === 'long') return [...problem.reading].length >= 18;
    return true;
  });
}
async function postAI(path, payload) {
  const response = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || `AI endpoint returned ${response.status}`);
  return result;
}
function invalidateGeneration() {
  generatedProblems = null; generatedConfig = null; ui.play.disabled = true; ui.preview.hidden = true;
  ui.status.textContent = '設定が変わりました。もう一度問題を生成してください。';
  renderBestSummary();
}
async function generateProblems() {
  const requestedCount = ui.questions.valueAsNumber;
  if (!Number.isInteger(requestedCount) || requestedCount < 1 || requestedCount > 100) {
    ui.status.textContent = '問題数は1〜100の整数で指定してください。';
    ui.questions.focus();
    return;
  }
  ui.generate.disabled = true; ui.play.disabled = true; ui.preview.hidden = true;
  ui.status.textContent = 'AIが問題を作成しています…';
  const config = setupConfig();
  try {
    const result = await postAI('/api/ai/generate', { questionCount: config.questionCount, length: config.length, genre: config.genre, request: config.request });
    const currentConfig = setupConfig();
    if (JSON.stringify(config) !== JSON.stringify(currentConfig)) throw new Error('生成中に設定が変更されました。もう一度お試しください。');
    if (result.source !== 'openai') throw new Error('OpenAIから問題を受け取れませんでした。もう一度生成してください。');
    if (!Array.isArray(result.problems)) throw new Error(`問題数が不足しています（${config.questionCount}問中0問）。もう一度「問題をつくる」を押してください。`);
    const generatedCount = result.problems.length;
    if (generatedCount < config.questionCount) throw new Error(`問題数が不足しています（${config.questionCount}問中${generatedCount}問）。もう一度「問題をつくる」を押してください。`);
    if (generatedCount !== config.questionCount) throw new Error(`指定は${config.questionCount}問ですが、${generatedCount}問生成されました。もう一度「問題をつくる」を押してください。`);
    const duplicates = duplicateProblemCount(result.problems);
    if (duplicates) throw new Error(`同じ問題が${duplicates}件含まれています。もう一度「問題をつくる」を押してください。`);
    if (!validProblems(result.problems, config.length, config.questionCount)) throw new Error('生成された問題の形式または長さが選択内容と一致しません。もう一度生成してください。');
    generatedProblems = result.problems.map(normalizeProblem);
    generatedConfig = config;
    ui.previewText.textContent = generatedProblems.slice(0, 2).map((problem) => problem.text).join('　/　');
    ui.previewCount.textContent = `${generatedCount}問を生成しました`;
    ui.preview.hidden = false;
    ui.status.textContent = `${GENRE_NAMES[config.genre]} · ${LENGTH_NAMES[config.length]}`;
    ui.play.disabled = false;
    renderBestSummary(config);
  } catch (error) {
    generatedProblems = null; generatedConfig = null;
    ui.status.textContent = error.message?.includes('もう一度') ? error.message : `問題を生成できませんでした。${error.message || 'APIの設定と接続を確認してください。'}`;
    ui.preview.hidden = true;
    ui.play.disabled = true;
    renderBestSummary();
  } finally { ui.generate.disabled = false; }
}
function shuffledIndices(length) {
  const indices = Array.from({ length }, (_, index) => index);
  for (let index = indices.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [indices[index], indices[other]] = [indices[other], indices[index]];
  }
  return indices;
}
function makeRun(problems, config, challenge = false) {
  const prepared = problems.slice(0, config.questionCount).map(normalizeProblem);
  const state = {
    problems: prepared, config, challenge, order: shuffledIndices(prepared.length), cursor: 0, current: null, session: null,
    startedAt: 0, endsAt: 0, finished: false, timeLimit: ROUND_SECONDS, left: ROUND_SECONDS, correct: 0, misses: 0, completed: 0, questionStartedAt: 0,
    questionStats: {}, errors: {}, modeStats: { roman: { correct: 0, misses: 0 }, kana: { correct: 0, misses: 0 } }
  };
  nextProblem(state, performance.now());
  return state;
}
function nextProblem(state, now) {
  if (state.cursor >= state.order.length) { state.order = shuffledIndices(state.problems.length); state.cursor = 0; }
  state.current = state.problems[state.order[state.cursor++]];
  state.session = createTypingSession(state.current.reading);
  state.questionStartedAt = now;
}
function startMatch(problems = generatedProblems, config = generatedConfig, challenge = false) {
  if (!Array.isArray(problems) || !problems.length || !config) return;
  clearInterval(timerId); cancelAnimationFrame(frameId); inputEvents?.reset(); composing = false; ui.typingEffects.replaceChildren();
  const roundConfig = { ...config, questionCount: challenge ? problems.length : Math.min(config.questionCount, problems.length) };
  run = makeRun(problems, roundConfig, challenge);
  applyAmbient(config.genre, config.request || '');
  ui.title.hidden = true; ui.result.hidden = true; ui.match.hidden = false;
  ui.input.disabled = true; ui.input.value = '';
  ui.mode.textContent = GENRE_NAMES[config.genre] || '苦手克服';
  ui.lengthLabel.textContent = LENGTH_NAMES[config.length] || 'チャレンジ';
  ui.countdownLabel.textContent = COUNTDOWN[0]; ui.countdown.hidden = false;
  renderMatch();
  let count = 0;
  timerId = window.setInterval(() => {
    count += 1;
    if (count >= 3) {
      clearInterval(timerId); ui.countdown.hidden = true; ui.input.disabled = false;
      run.startedAt = performance.now(); run.endsAt = run.startedAt + ROUND_SECONDS * 1000; run.questionStartedAt = run.startedAt;
      ui.input.focus({ preventScroll: true }); frameId = requestAnimationFrame(tick);
    } else ui.countdownLabel.textContent = COUNTDOWN[count];
  }, 650);
}
function accuracy() { const attempts = run.correct + run.misses; return attempts ? Math.round(run.correct * 100 / attempts) : 100; }
function renderPrompt() {
  const expected = sessionDisplay(run.session), progress = sessionProgress(run.session);
  ui.prompt.replaceChildren();
  [...expected].forEach((character, index) => {
    const letter = document.createElement('span');
    letter.className = index < progress ? 'typed-correct' : index === progress ? 'typed-next' : '';
    letter.textContent = character; ui.prompt.append(letter);
  });
}
function renderMatch() {
  if (!run) return;
  renderTimer();
  ui.score.textContent = String(run.correct); ui.accuracy.textContent = `${accuracy()}%`; ui.correct.textContent = String(run.correct); ui.misses.textContent = String(run.misses);
  ui.question.textContent = `${run.completed + 1} / ${run.problems.length}問`; ui.progress.textContent = `${run.completed} 問クリア`;
  ui.text.textContent = run.current.text; renderPrompt();
  const nextIndex = run.order[run.cursor] ?? run.order[0];
  ui.next.textContent = run.problems[nextIndex]?.text || '—';
  if (!composing) ui.input.value = '';
}
function expectedCharacter() { return [...sessionDisplay(run.session)][sessionProgress(run.session)] || ''; }
function renderTimer() {
  if (!run) return;
  const left = Math.max(0, Math.min(ROUND_SECONDS, run.left ?? ROUND_SECONDS));
  ui.timer.textContent = String(Math.ceil(left));
  ui.timebar.setAttribute('aria-valuemax', String(ROUND_SECONDS));
  ui.timebarFill.style.transform = `scaleX(${left / ROUND_SECONDS})`;
  ui.timebar.classList.toggle('warning', left <= 10 && left > 5);
  ui.timebar.classList.toggle('critical', left <= 5);
  ui.timebar.setAttribute('aria-valuenow', left.toFixed(1));
  ui.timebar.setAttribute('aria-valuetext', `${Math.ceil(left)}秒`);
}
function spawnTypingFlight(character, sourceRect) {
  if ($('#game').classList.contains('ambient-disabled') || !sourceRect) return;
  const flight = document.createElement('span');
  const angle = Math.random() * Math.PI * 2;
  const distance = 110 + Math.random() * 150;
  flight.className = 'typing-flight';
  flight.textContent = character;
  flight.style.left = `${sourceRect.left + sourceRect.width / 2}px`;
  flight.style.top = `${sourceRect.top + sourceRect.height / 2}px`;
  flight.style.setProperty('--flight-x', `${Math.cos(angle) * distance}px`);
  flight.style.setProperty('--flight-y', `${Math.sin(angle) * distance}px`);
  flight.style.setProperty('--flight-angle', `${Math.round(Math.random() * 50 - 25)}deg`);
  flight.addEventListener('animationend', () => flight.remove(), { once: true });
  ui.typingEffects.append(flight);
}
function noteInput(mode, accepted, actual) {
  const key = expectedCharacter();
  if (accepted) { run.correct += mode === 'roman' ? 1 : [...actual].length; run.modeStats[mode].correct += mode === 'roman' ? 1 : [...actual].length; }
  else {
    const count = mode === 'roman' ? 1 : [...actual].length;
    run.misses += count; run.modeStats[mode].misses += count;
    const pattern = `${actual} → ${key || '？'}`;
    run.errors[pattern] = (run.errors[pattern] || 0) + count;
    const record = run.questionStats[run.current.reading] || (run.questionStats[run.current.reading] = { text: run.current.text, reading: run.current.reading, correct: 0, misses: 0, seconds: 0, count: 0 });
    record.misses += count;
  }
}
function completeProblem() {
  const now = performance.now();
  const record = run.questionStats[run.current.reading] || (run.questionStats[run.current.reading] = { text: run.current.text, reading: run.current.reading, correct: 0, misses: 0, seconds: 0, count: 0 });
  record.correct += [...run.current.reading].length; record.seconds += Math.max(.1, (now - run.questionStartedAt) / 1000); record.count += 1;
  run.completed += 1;
  if (run.completed >= run.problems.length) finishMatch('complete');
  else nextProblem(run, now);
}
function acceptCharacter(character, mode) {
  if (!run?.startedAt || run.finished || (run.timeLimit !== null && performance.now() >= run.endsAt)) return;
  const progress = sessionProgress(run.session);
  const promptCharacter = ui.prompt.children[progress];
  const sourceRect = promptCharacter?.getBoundingClientRect();
  const accepted = mode === 'roman' ? typeRoman(run.session, character) : typeKana(run.session, character);
  noteInput(mode, accepted, character);
  if (accepted) spawnTypingFlight(character, sourceRect);
  if (accepted && sessionComplete(run.session)) completeProblem();
  renderMatch();
}
function processCommittedText(text) {
  for (const character of text.normalize('NFKC')) {
    if (/[ぁ-ゖァ-ヶー]/.test(character)) acceptCharacter(character, 'kana');
    else if (/^[a-z'^-]$/i.test(character)) acceptCharacter(character, 'roman');
    else if (character === '\b') backspace(run.session);
  }
}
function tick(now) {
  if (!run || !run.startedAt || run.finished) return;
  run.left = Math.max(0, (run.endsAt - now) / 1000);
  renderTimer();
  if (run.left <= 0) { finishMatch('timeout'); return; }
  frameId = requestAnimationFrame(tick);
}
function weakSummary() {
  const weakest = Object.entries(run.errors).sort((a, b) => b[1] - a[1])[0];
  return weakest ? { pattern: weakest[0], advice: `「${weakest[0]}」の入力をゆっくり確認し、正しい指の動きを意識して練習しましょう。` } : { pattern: '目立った苦手パターンなし', advice: '安定した入力です。少し長い文章にも挑戦してみましょう。' };
}
function finishMatch(reason = 'complete') {
  if (!run || !run.startedAt || run.finished) return;
  run.finished = true;
  const elapsed = Math.max(.1, (performance.now() - run.startedAt) / 1000);
  run.left = Math.max(0, ROUND_SECONDS - elapsed);
  run.endsAt = 0; renderTimer(); clearInterval(timerId); cancelAnimationFrame(frameId); ui.input.disabled = true; ui.countdown.hidden = true; ui.typingEffects.replaceChildren();
  const totalSeconds = elapsed;
  const rate = accuracy(), speed = Math.round(run.correct / totalSeconds * 60);
  const clearRate = Math.round(run.completed * 100 / run.problems.length);
  const result = { speed, accuracy: rate, clearRate };
  const key = conditionKey(run.config);
  if (!run.challenge && betterResult(result, saved.bestByCondition[key])) {
    saved.bestByCondition[key] = result; persist();
  }
  const best = saved.bestByCondition[key];
  renderBestSummary(run.config);
  ui.resultBest.textContent = best ? `${best.speed}文字/分 · ${best.accuracy}%` : '記録なし';
  ui.speed.textContent = String(speed);
  ui.resultTotal.textContent = `${run.problems.length}問`;
  ui.resultCorrect.textContent = `${run.completed}問`;
  ui.resultClearRate.textContent = `${clearRate}%`;
  ui.resultDuration.textContent = formatDuration(totalSeconds);
  ui.resultAccuracy.textContent = `${rate}%`; ui.resultMisses.textContent = String(run.misses);
  $('#result-title').textContent = reason === 'timeout' ? '時間です。おつかれさまでした。' : clearRate === 100 ? '全問クリア！' : 'おつかれさまでした。';
  const local = weakSummary(); ui.analysis.textContent = 'AIが入力内容を分析しています…'; ui.analysisStatus.textContent = '分析中';
  ui.weak.textContent = local.pattern; ui.advice.textContent = local.advice;
  ui.challenge.disabled = false;
  ui.match.hidden = true; ui.result.hidden = false;
  requestAnalysis(run, { speed, accuracy: rate, clearRate, elapsed: totalSeconds, weak: local });
}
async function requestAnalysis(round, metrics) {
  try {
    const result = await postAI('/api/ai/analyze', {
      score: round.correct, speed: metrics.speed, accuracy: metrics.accuracy, clearRate: metrics.clearRate, elapsed: metrics.elapsed,
      correct: round.correct, misses: round.misses, completed: round.completed, configuredQuestions: round.problems.length, timeLimit: ROUND_SECONDS,
      genre: GENRE_NAMES[round.config.genre] || '苦手克服', length: LENGTH_NAMES[round.config.length] || 'チャレンジ',
      modeStats: round.modeStats, errors: Object.entries(round.errors).map(([pattern, count]) => ({ pattern, count })), questions: Object.values(round.questionStats)
    });
    if (run !== round) return;
    if (typeof result.summary === 'string') ui.analysis.textContent = result.summary;
    if (typeof result.weakPattern === 'string') ui.weak.textContent = result.weakPattern;
    if (typeof result.advice === 'string') ui.advice.textContent = result.advice;
    if (Array.isArray(result.challenge) && result.challenge.length && result.challenge.every((problem) => typeof problem.text === 'string' && typeof problem.reading === 'string' && /^[ぁ-ゖー]{2,40}$/.test(problem.reading))) {
      round.challengeProblems = result.challenge.map(normalizeProblem);
    }
    ui.analysisStatus.textContent = 'AI分析';
  } catch {
    if (run !== round) return;
    ui.analysis.textContent = 'AI分析を利用できませんでした。今回の入力データから苦手な文字と改善ポイントを表示しています。';
    ui.analysisStatus.textContent = 'ローカル分析';
  }
}
function returnToSetup() {
  clearInterval(timerId); cancelAnimationFrame(frameId); inputEvents?.reset(); composing = false;
  ui.typingEffects.replaceChildren(); run = null; ui.match.hidden = true; ui.result.hidden = true; ui.title.hidden = false;
  renderBestSummary();
}

function updateQuestionPresetButtons() {
  const current = Number(ui.questions.value);
  document.querySelectorAll('.question-preset').forEach((button) => {
    button.setAttribute('aria-pressed', String(Number(button.dataset.questionCount) === current));
  });
}
ui.generate.addEventListener('click', generateProblems);
ui.play.addEventListener('click', () => { if (generatedProblems && generatedConfig) startMatch(); });
ui.genre.addEventListener('change', () => applyAmbient());
ui.request.addEventListener('input', () => {
  clearTimeout(ambientRequestTimer);
  ambientRequestTimer = window.setTimeout(() => applyAmbient(), 250);
});
ambientControls.forEach((control) => control.addEventListener('change', () => setAmbientEnabled(control.checked)));
for (const control of [ui.length, ui.genre, ui.request]) control.addEventListener('input', invalidateGeneration);
for (const control of [ui.length, ui.genre]) control.addEventListener('change', invalidateGeneration);
ui.questions.addEventListener('input', () => { updateQuestionPresetButtons(); invalidateGeneration(); });
ui.questions.addEventListener('change', () => { updateQuestionPresetButtons(); invalidateGeneration(); });
document.querySelectorAll('.question-preset').forEach((button) => button.addEventListener('click', () => {
  const previous = ui.questions.value;
  ui.questions.value = button.dataset.questionCount;
  updateQuestionPresetButtons();
  if (ui.questions.value !== previous) invalidateGeneration();
}));
$('#again-button').addEventListener('click', returnToSetup);
$('#result-home').addEventListener('click', (event) => { event.preventDefault(); returnToSetup(); });
$('#exit-game').addEventListener('click', (event) => { event.preventDefault(); returnToSetup(); });
ui.challenge.addEventListener('click', () => {
  if (!run) return;
  const fallback = Object.entries(run.questionStats).sort((a, b) => b[1].misses - a[1].misses)[0]?.[1];
  const challengeProblems = run.challengeProblems || (fallback ? [{ text: fallback.text, reading: fallback.reading }] : [run.problems[0]]);
  if (challengeProblems.length) startMatch(challengeProblems, { ...run.config, length: run.config.length, genre: run.config.genre }, true);
});
inputEvents = attachTextInput(ui.input, {
  onText: processCommittedText,
  onCompositionChange: (value) => { composing = value; },
  onBackspace: () => { if (run?.session && sessionProgress(run.session)) { backspace(run.session); renderMatch(); } }
});
$('#match-screen').addEventListener('pointerdown', (event) => { if (!event.target.closest('a,button') && run && !ui.input.disabled) ui.input.focus({ preventScroll: true }); });
updateQuestionPresetButtons();
renderBestSummary();
applyAmbient();
try { setAmbientEnabled(localStorage.getItem('kotoba-typing-ambient') !== 'off'); }
catch { setAmbientEnabled(true); }
