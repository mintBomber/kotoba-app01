import { DEFAULT_SOURCE, SAMPLE_WORDS, loadSheet, parseSheetSource, buildQuestion, pickSession, quizCandidates, calcStats } from './core.js';
import { recordAnswer, recordActivity, localDateKey, recentDays, streakDays } from './progress.js';

const $ = (id) => document.getElementById(id);
const STORE = 'kotoba.v1';
let storageWarning = false;
function readStore() {
  try { const value = JSON.parse(localStorage.getItem(STORE) || '{}'); return value && typeof value === 'object' && !Array.isArray(value) ? value : {}; }
  catch { storageWarning = true; return {}; }
}
const saved = readStore();
function saveStore() {
  try { localStorage.setItem(STORE, JSON.stringify(saved)); }
  catch { if (!storageWarning) { storageWarning = true; toast('端末への保存ができません。ブラウザの保存設定を確認してください。', 8000); } }
}
function safeSource(source) {
  try { const parsed = parseSheetSource(source?.spreadsheetId || DEFAULT_SOURCE.spreadsheetId); if (!/^\d*$/.test(String(source?.gid ?? ''))) throw new Error(); return { ...parsed, gid: String(source?.gid ?? '') }; }
  catch { return { ...DEFAULT_SOURCE }; }
}
const sourceKey = (source) => `${source.spreadsheetId}:${source.gid}`;
const state = { source: safeSource(saved.source), words: [], updatedAt: null, loading: false, sample: false, view: 'learn', session: null, listLimit: 40 };
const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
function validMap(value) { return value && typeof value === 'object' && !Array.isArray(value) ? value : {}; }
saved.history = validMap(saved.history);
function historyKey() { return state.sample ? 'sample' : sourceKey(state.source); }
function history(key = historyKey()) {
  if (!hasOwn(saved.history, key)) saved.history[key] = { records: {}, activity: {} };
  const value = saved.history[key];
  value.records = validMap(value.records); value.activity = validMap(value.activity);
  return value;
}
function restoreCache() {
  const cache = saved.cache;
  if (!cache || cache.key !== sourceKey(state.source) || !Array.isArray(cache.words)) return;
  state.words = cache.words.filter((word) => word && ['id', 'word', 'meaning'].every((key) => typeof word[key] === 'string' && word[key].trim())).map((word) => Object.fromEntries(['id', 'word', 'meaning', 'detail', 'pronunciation', 'example', 'translation'].map((key) => [key, String(word[key] ?? '')])));
  state.updatedAt = cache.updatedAt;
}
restoreCache();

let toastTimer;
function toast(message, duration = 4200) {
  clearTimeout(toastTimer); $('toast').textContent = message; $('toast').hidden = false;
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, duration);
}
function element(tag, className, text) { const node = document.createElement(tag); if (className) node.className = className; if (text !== undefined) node.textContent = text; return node; }
function icon(name) { const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('class', 'icon'); svg.setAttribute('aria-hidden', 'true'); const use = document.createElementNS('http://www.w3.org/2000/svg', 'use'); use.setAttribute('href', `#i-${name}`); svg.append(use); return svg; }
function formatTime(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'まだ更新していません' : `${date.toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })} 更新`;
}
function setConnection(label, status = '') {
  $('connection-label').textContent = label; $('connection-dot').className = `status-dot ${status}`;
  $('sync-time').textContent = state.sample ? 'サンプル語を表示しています' : formatTime(state.updatedAt);
}
function updateSheetLink() {
  const url = new URL(`https://docs.google.com/spreadsheets/d/${state.source.spreadsheetId}/edit`);
  if (state.source.gid) url.hash = `gid=${state.source.gid}`;
  $('sheet-link').href = url.href;
  $('connection-sheet-link').href = url.href;
}

async function syncSheet(candidate = state.source, { fromSettings = false, quiet = false } = {}) {
  if (state.loading) return false;
  if (state.session) { toast('学習を終了してから、単語リストを更新してください。'); return false; }
  state.loading = true;
  $('sync-button').disabled = true; $('sync-button').classList.add('loading'); $('sync-button').querySelector('span').textContent = '更新中';
  $('save-settings').disabled = true; $('settings-error').textContent = '';
  setConnection('単語帳を読み込み中');
  const previousWords = new Set(!state.sample && sourceKey(candidate) === sourceKey(state.source) ? state.words.map((word) => word.id) : []);
  try {
    const result = await loadSheet(candidate);
    const additions = result.words.filter((word) => !previousWords.has(word.id)).length;
    state.source = { ...candidate }; state.words = result.words; state.sample = false; state.updatedAt = new Date().toISOString();
    saved.source = state.source; saved.cache = { key: sourceKey(state.source), words: state.words, updatedAt: state.updatedAt };
    saveStore(); updateSheetLink(); $('load-error').hidden = true;
    setConnection('スプレッドシートに接続済み', 'connected');
    if (fromSettings) $('settings-dialog').close();
    missedWords = [];
    if (!$('result-panel').hidden) goHome();
    renderAll();
    const notices = [];
    if (result.skipped) notices.push(`未入力の${result.skipped}行をスキップ`);
    if (result.duplicates) notices.push(`重複する${result.duplicates}行を統合`);
    const suffix = notices.length ? `（${notices.join('・')}）` : '';
    if (!quiet || notices.length) toast(`${result.words.length}語を読み込みました${previousWords.size ? `。新規${additions}語` : ''}${suffix}`, notices.length ? 7000 : 4200);
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : '通信状態と共有設定を確認してください。';
    setConnection(state.words.length ? '保存済みのリストを表示中' : '接続を確認してください', 'error');
    if (fromSettings) { $('settings-error').textContent = message; }
    else {
      $('load-error-text').textContent = `${message}${state.words.length ? ' 保存済みの単語で学習を続けられます。' : ''}`;
      $('sample-button').hidden = state.words.length > 0; $('load-error').hidden = false;
      if (!quiet) toast('更新できませんでした。画面の接続案内を確認してください。', 6500);
    }
    return false;
  } finally {
    state.loading = false; $('sync-button').disabled = false; $('sync-button').classList.remove('loading'); $('sync-button').querySelector('span').textContent = 'リスト更新';
    $('save-settings').disabled = false; renderSessionControls();
  }
}

function renderAll() {
  const { records, activity } = history();
  const stats = calcStats(state.words, records);
  $('sync-button').disabled = state.loading || Boolean(state.session);
  $('nav-word-count').textContent = stats.total.toLocaleString();
  $('stat-total').textContent = stats.total.toLocaleString(); $('stat-mastered').textContent = stats.mastered.toLocaleString(); $('stat-review').textContent = stats.review.toLocaleString();
  $('streak-label').textContent = `${streakDays(activity)}日連続`;
  const now = new Date();
  $('today-label').textContent = `${now.toLocaleDateString('en-US', { month: 'long', day: 'numeric', weekday: 'short' }).toUpperCase()} · A LITTLE, EVERY DAY`;
  const today = activity[localDateKey()] || { answers: 0, correct: 0 };
  $('daily-count').textContent = today.answers.toLocaleString();
  $('daily-progress').setAttribute('aria-valuenow', String(Math.min(10, today.answers)));
  $('daily-progress').firstElementChild.style.width = `${Math.min(100, today.answers * 10)}%`;
  $('daily-message').textContent = today.answers >= 10 ? 'きょうの目標、達成です！' : `あと${10 - today.answers}回答で、きょうの目標達成。`;
  const days = recentDays(activity);
  $('week-chart').replaceChildren(...days.map((day) => {
    const node = element('div', `week-day${day.answers ? ' done' : ''}${day.key === localDateKey() ? ' today' : ''}`);
    node.title = `${day.date.toLocaleDateString('ja-JP')}：${day.answers}回答`;
    node.append(element('span', 'week-bar', day.answers ? '✓' : ''), element('span', '', day.date.toLocaleDateString('ja-JP', { weekday: 'narrow' }))); return node;
  }));
  $('progress-mastered').textContent = stats.mastered.toLocaleString(); $('record-review').textContent = stats.review.toLocaleString();
  const percent = stats.total ? Math.round(stats.mastered / stats.total * 100) : 0;
  $('mastery-percent').textContent = percent; $('mastery-ring').style.setProperty('--percent', `${percent}%`);
  $('review-start-button').disabled = !stats.review;
  $('activity-list').replaceChildren(...[...days].reverse().map((day) => {
    const node = element('div', 'activity-row');
    node.append(element('span', '', day.key === localDateKey() ? 'きょう' : day.date.toLocaleDateString('ja-JP', { month: 'numeric', day: 'numeric', weekday: 'short' })), element('strong', '', day.answers ? `${day.answers}回答 · ${day.correct}正解` : 'おやすみ')); return node;
  }));
  renderSessionControls(); renderWords();
}
function renderSessionControls() {
  const mode = $('mode-select').value;
  const available = quizCandidates(state.words, history().records, mode).length;
  const requested = $('count-select').value;
  const count = requested === 'all' ? available : Math.min(Number(requested), available);
  $('session-count').textContent = `${count} QUESTION${count === 1 ? '' : 'S'}`;
  $('start-button').disabled = !count;
  const wordLabel = state.sample ? 'サンプル語' : '登録語';
  $('lesson-footnote').textContent = !state.words.length ? (state.loading ? '単語リストを読み込んでいます。' : '「リスト更新」から単語を読み込んでください。') : !available ? (mode === 'review' ? '苦手な単語はありません。いい調子です！' : '未学習の単語はありません。ほかのモードで復習しよう。') : `${wordLabel}${state.words.length}語から${count}問を出題。${state.words.length < 4 ? '誤答候補のみサンプルで補います。' : '自分のペースで進めよう。'}`;
}
function switchView(view, { focus = false } = {}) {
  state.view = view;
  for (const name of ['learn', 'words', 'progress']) $(`view-${name}`).hidden = name !== view;
  for (const button of document.querySelectorAll('[data-view]')) {
    const active = button.dataset.view === view; button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'page'); else button.removeAttribute('aria-current');
  }
  if (view === 'words') renderWords();
  if (focus) { $('main').focus({ preventScroll: true }); window.scrollTo({ top: 0, behavior: 'instant' }); }
}

function startSession(explicitWords = null) {
  const { records } = history();
  const count = $('count-select').value === 'all' ? state.words.length : Number($('count-select').value);
  const words = explicitWords || pickSession(state.words, records, $('mode-select').value, count);
  if (!words.length) { toast('この条件で出題できる単語がありません。'); return; }
  state.session = { words: [...words], pool: [...state.words], historyKey: historyKey(), direction: document.querySelector('input[name="direction"]:checked').value, index: 0, answers: [], answered: false, question: null };
  $('sync-button').disabled = true;
  $('dashboard').hidden = true; $('result-panel').hidden = true; $('quiz-panel').hidden = false;
  switchView('learn'); window.scrollTo({ top: 0, behavior: 'instant' }); renderQuestion();
}
function renderQuestion() {
  const session = state.session;
  const word = session.words[session.index];
  session.question = buildQuestion(word, session.pool, session.direction); session.answered = false;
  const question = session.question;
  $('quiz-position').textContent = `${session.index + 1} / ${session.words.length}`;
  $('quiz-progress-fill').style.width = `${session.index / session.words.length * 100}%`;
  $('quiz-direction').textContent = session.direction === 'en-ja' ? 'ぴったりの意味を選んでください' : 'ぴったりの英語を選んでください';
  $('quiz-prompt').textContent = question.prompt; $('quiz-prompt').classList.toggle('japanese', session.direction === 'ja-en');
  $('quiz-pronunciation').textContent = session.direction === 'en-ja' ? word.pronunciation : '';
  $('quiz-speak').hidden = session.direction === 'ja-en';
  $('choices').replaceChildren(...question.choices.map((choice, index) => {
    const button = element('button', 'choice'); button.type = 'button'; button.dataset.index = index;
    button.append(element('span', 'choice-number', index + 1), element('span', '', choice.label));
    button.addEventListener('click', () => answerQuestion(index)); return button;
  }));
  $('feedback-card').hidden = true; $('unknown-button').hidden = false;
  $('sample-choice-note').hidden = !question.usesSample;
  $('quiz-prompt').focus({ preventScroll: true });
}
function answerQuestion(index) {
  const session = state.session;
  if (!session || session.answered) return;
  session.answered = true;
  const question = session.question;
  const correct = index !== null && question.choices[index]?.correct === true;
  session.answers.push({ word: question.word, correct });
  const data = history(session.historyKey); data.records = recordAnswer(data.records, question.word.id, correct); data.activity = recordActivity(data.activity, correct); saveStore();
  [...$('choices').children].forEach((button, choiceIndex) => {
    button.disabled = true;
    if (question.choices[choiceIndex].correct) { button.classList.add('correct'); button.firstElementChild.textContent = '✓'; }
    else if (choiceIndex === index) { button.classList.add('wrong'); button.firstElementChild.textContent = '×'; }
  });
  $('unknown-button').hidden = true;
  $('feedback-label').textContent = correct ? '正解！ その調子。' : index === null ? 'ここで覚えれば、大丈夫。' : 'おしい！ ここでおさらいしよう。';
  $('feedback-label').classList.toggle('wrong', !correct);
  $('feedback-word').textContent = question.word.word; $('feedback-meaning').textContent = question.word.meaning;
  $('feedback-detail').textContent = question.word.detail; $('feedback-detail').hidden = !question.word.detail || question.word.detail === question.word.meaning;
  $('feedback-example').textContent = question.word.example; $('feedback-translation').textContent = question.word.translation;
  $('example-box').hidden = !question.word.example && !question.word.translation; $('example-speak').hidden = !question.word.example;
  $('quiz-speak').hidden = false;
  $('next-button').textContent = session.index + 1 === session.words.length ? '学習の結果を見る' : '次の単語へ';
  $('feedback-card').hidden = false; $('quiz-progress-fill').style.width = `${(session.index + 1) / session.words.length * 100}%`;
  renderAll(); $('next-button').focus({ preventScroll: true });
  if (window.matchMedia('(max-width: 700px)').matches) $('feedback-card').scrollIntoView({ behavior: 'auto', block: 'nearest' });
}
function nextQuestion() {
  if (!state.session?.answered) return;
  state.session.index += 1;
  if (state.session.index >= state.session.words.length) finishSession();
  else { renderQuestion(); $('quiz-panel').scrollIntoView({ behavior: 'auto', block: 'start' }); }
}
let missedWords = [];
function finishSession() {
  const answers = state.session?.answers || [];
  if (!answers.length) { goHome(); return; }
  const correct = answers.filter((answer) => answer.correct).length;
  missedWords = answers.filter((answer) => !answer.correct).map((answer) => answer.word);
  $('quiz-panel').hidden = true; $('dashboard').hidden = true; $('result-panel').hidden = false;
  $('result-correct').textContent = correct; $('result-total').textContent = answers.length;
  $('result-message').textContent = correct === answers.length ? '全問正解！ 次の学習でも、覚えているか試してみよう。' : `${missedWords.length}語をもう一度復習すると、もっと身につく。`;
  $('result-words').replaceChildren(...answers.map((answer) => {
    const row = element('div', `result-word${answer.correct ? '' : ' missed'}`);
    row.append(element('span', '', answer.correct ? '✓' : '↻'), element('strong', '', answer.word.word), element('span', '', answer.word.meaning)); return row;
  }));
  $('retry-button').hidden = !missedWords.length; state.session = null; renderAll();
  window.scrollTo({ top: 0, behavior: 'instant' }); $('home-button').focus({ preventScroll: true });
}
function goHome() { state.session = null; $('quiz-panel').hidden = true; $('result-panel').hidden = true; $('dashboard').hidden = false; renderAll(); switchView('learn', { focus: true }); }

function wordStatus(word) {
  const records = history().records; const record = hasOwn(records, word.id) ? records[word.id] : null;
  if (record?.mastered) return ['mastered', '身についた'];
  if (record?.wrong > 0) return ['review', 'おさらい'];
  return record?.lastSeen ? ['', '学習中'] : ['', '未学習'];
}
function renderWords() {
  const query = $('word-search').value.trim().normalize('NFKC').toLowerCase(); const filter = $('word-filter').value;
  const records = history().records;
  const words = state.words.filter((word) => {
    const record = hasOwn(records, word.id) ? records[word.id] : null;
    if (filter === 'new' && (record?.correct > 0 || record?.wrong > 0 || record?.lastSeen)) return false;
    if (filter === 'review' && !(record?.wrong > 0 && !record?.mastered)) return false;
    if (filter === 'mastered' && !record?.mastered) return false;
    return !query || [word.word, word.meaning, word.detail, word.example, word.translation].some((value) => value.normalize('NFKC').toLowerCase().includes(query));
  });
  $('list-count').textContent = `${words.length.toLocaleString()}語${state.sample ? ' · サンプル' : ''} / 全${state.words.length.toLocaleString()}語`;
  $('list-empty').hidden = words.length > 0; $('load-more-button').hidden = words.length <= state.listLimit;
  $('word-list').replaceChildren(...words.slice(0, state.listLimit).map((word) => {
    const article = element('article', 'word-item'); const summary = element('div', 'word-summary'); const title = element('div', 'word-title');
    const heading = element('h2', '', word.word); heading.lang = 'en';
    title.append(heading, element('span', 'pronunciation', word.pronunciation), element('p', 'meaning', word.meaning));
    const [statusClass, statusLabel] = wordStatus(word); const status = element('span', `word-state ${statusClass}`, statusLabel);
    const sound = element('button', 'sound-button'); sound.type = 'button'; sound.setAttribute('aria-label', `${word.word}の発音を聞く`); sound.append(icon('sound')); sound.addEventListener('click', () => speak(word.word));
    summary.append(title, status, sound); article.append(summary);
    if (word.detail || word.example || word.translation) {
      const details = element('details'); details.append(element('summary', '', '意味の詳細・例文を見る'));
      if (word.detail) details.append(element('p', 'muted', word.detail));
      if (word.example || word.translation) {
        const box = element('div', 'example-box'); const example = element('p', '', word.example); example.lang = 'en'; box.append(example, element('p', '', word.translation));
        if (word.example) { const audio = element('button', 'text-button', '例文を聞く'); audio.prepend(icon('sound')); audio.type = 'button'; audio.addEventListener('click', () => speak(word.example)); box.append(audio); }
        details.append(box);
      }
      article.append(details);
    }
    return article;
  }));
}

function speak(text) {
  if (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') { toast('このブラウザは音声読み上げに対応していません。'); return; }
  const utterance = new SpeechSynthesisUtterance(text); utterance.lang = 'en-US'; utterance.rate = .85;
  const voice = speechSynthesis.getVoices().find((candidate) => candidate.lang === 'en-US') || speechSynthesis.getVoices().find((candidate) => candidate.lang.startsWith('en'));
  if (voice) utterance.voice = voice;
  utterance.onerror = (event) => { if (!['canceled', 'interrupted'].includes(event.error)) toast('音声を再生できませんでした。端末の音声設定を確認してください。'); };
  speechSynthesis.cancel(); speechSynthesis.speak(utterance);
}
function openSettings() {
  if (state.session) { toast('学習を終了してから、接続設定を変更してください。'); return; }
  $('sheet-url').value = `https://docs.google.com/spreadsheets/d/${state.source.spreadsheetId}/edit${state.source.gid ? `#gid=${state.source.gid}` : ''}`;
  $('sheet-gid').value = state.source.gid; $('settings-error').textContent = ''; $('settings-dialog').showModal();
}

document.querySelectorAll('[data-view]').forEach((button) => button.addEventListener('click', () => switchView(button.dataset.view, { focus: true })));
$('sync-button').addEventListener('click', () => syncSheet());
$('mode-select').addEventListener('change', renderSessionControls); $('count-select').addEventListener('change', renderSessionControls);
$('start-button').addEventListener('click', () => startSession()); $('unknown-button').addEventListener('click', () => answerQuestion(null));
$('next-button').addEventListener('click', nextQuestion); $('quit-button').addEventListener('click', finishSession);
$('home-button').addEventListener('click', goHome); $('retry-button').addEventListener('click', () => startSession(missedWords));
$('review-start-button').addEventListener('click', () => { $('mode-select').value = 'review'; startSession(); });
$('quiz-speak').addEventListener('click', () => speak(state.session?.question.word.word || ''));
$('example-speak').addEventListener('click', () => speak(state.session?.question.word.example || ''));
for (const id of ['word-search', 'word-filter']) $(id).addEventListener(id === 'word-search' ? 'input' : 'change', () => { state.listLimit = 40; renderWords(); });
$('load-more-button').addEventListener('click', () => { state.listLimit += 40; renderWords(); });
$('settings-button').addEventListener('click', openSettings); $('mobile-settings').addEventListener('click', openSettings);
$('close-settings').addEventListener('click', () => $('settings-dialog').close());
$('sheet-url').addEventListener('input', () => { try { $('sheet-gid').value = parseSheetSource($('sheet-url').value).gid; } catch { /* Wait until a complete URL is entered. */ } });
$('settings-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  try { const source = parseSheetSource($('sheet-url').value); source.gid = $('sheet-gid').value.trim(); if (!/^\d*$/.test(source.gid)) throw new Error('gidは半角の数字で入力してください。'); await syncSheet(source, { fromSettings: true }); }
  catch (error) { $('settings-error').textContent = error.message; }
});
$('reset-source').addEventListener('click', () => { $('sheet-url').value = `https://docs.google.com/spreadsheets/d/${DEFAULT_SOURCE.spreadsheetId}/edit`; $('sheet-gid').value = ''; });
$('sample-button').addEventListener('click', () => {
  if (state.loading) { toast('読み込みが終わってから、サンプルをお試しください。'); return; }
  state.words = [...SAMPLE_WORDS]; state.sample = true; state.updatedAt = null; $('load-error').hidden = true;
  setConnection('サンプルで学習中'); renderAll(); toast('サンプル12語で体験できます。「リスト更新」でシートに戻ります。', 6500);
});
document.addEventListener('keydown', (event) => {
  if (!state.session || state.view !== 'learn' || $('settings-dialog').open || event.ctrlKey || event.metaKey || event.altKey || /INPUT|TEXTAREA|SELECT/.test(event.target.tagName)) return;
  if (!state.session.answered && /^[1-4]$/.test(event.key)) { event.preventDefault(); answerQuestion(Number(event.key) - 1); }
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) renderAll(); });

updateSheetLink(); renderAll();
if (state.words.length) setConnection('保存済みのリストを表示中');
syncSheet(state.source, { quiet: true });
if (storageWarning) toast('端末の保存データを読み込めませんでした。保存設定を確認してください。', 8000);
if ('serviceWorker' in navigator && ['http:', 'https:'].includes(location.protocol)) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => { /* Online learning still works without offline caching. */ }); });
}
