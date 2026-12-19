/** Data and quiz logic shared by the browser and the small Node test suite. */
export const DEFAULT_SOURCE = Object.freeze({
  spreadsheetId: '1wJvVk7NztrH_NkQ2eSzkgPwE23gZ6mb9tKOmR7UjkoQ',
  gid: '',
});

const text = (value) => String(value ?? '').trim();
const key = (value) => text(value).normalize('NFKC').toLowerCase().replace(/\s+/gu, ' ');
const headerKey = (value) => key(value).replace(/[\s_]/gu, '');

const SAMPLE_ROWS = [
  ['Words', 'Meaning', 'Meaning(detail)', 'Pronounce', 'Example', 'Translate'],
  ['discover', '発見する', '見つける、気づく', 'dɪˈskʌvər', 'We discovered a quiet café.', '私たちは静かなカフェを見つけた。'],
  ['bloom', '花が咲く', '開花する', 'bluːm', 'The flowers bloom in spring.', 'その花は春に咲く。'],
  ['curious', '好奇心の強い', '知りたがる、興味を持った', 'ˈkjʊriəs', 'Stay curious about the world.', '世界への好奇心を持ち続けよう。'],
  ['take a break', 'ひと休みする', '休憩を取る', 'teɪk ə breɪk', 'Let’s take a break.', 'ひと休みしよう。'],
  ['improve', '改善する', '向上させる、上達する', 'ɪmˈpruːv', 'Practice helps you improve.', '練習すれば上達できる。'],
  ['gentle', '穏やかな', '優しい、緩やかな', 'ˈdʒentəl', 'A gentle wind blew.', '穏やかな風が吹いた。'],
  ['look forward to', '楽しみにする', '〜を心待ちにする', 'lʊk ˈfɔːrwərd tuː', 'I look forward to seeing you.', 'お会いするのを楽しみにしています。'],
  ['journey', '旅', '旅行、長い道のり', 'ˈdʒɜːrni', 'Every journey begins with a step.', 'どんな旅も一歩から始まる。'],
  ['remember', '覚えている', '思い出す、忘れずに行う', 'rɪˈmembər', 'I remember that day.', '私はその日を覚えている。'],
  ['at first', '最初は', '初めのうちは', 'æt fɜːrst', 'At first, it seemed difficult.', '最初は難しく思えた。'],
  ['bright', '明るい', '輝いている、頭の良い', 'braɪt', 'The room is bright.', 'その部屋は明るい。'],
  ['achieve', '達成する', '成し遂げる', 'əˈtʃiːv', 'You can achieve your goal.', 'あなたは目標を達成できる。'],
];

/**
 * The English spelling is the stable progress key. Repeated English entries
 * share one card; distinct meanings/details are joined in source-row order.
 */
export function normalizeRows(rows) {
  if (!Array.isArray(rows) || !rows.length || !Array.isArray(rows[0])) {
    throw new Error('シートに見出しがありません。1行目に Words と Meaning を入力してください。');
  }
  const headers = rows[0].map(headerKey);
  const indexes = {
    word: headers.findIndex((h) => h === 'words' || h === 'word'),
    meaning: headers.indexOf('meaning'),
    detail: headers.indexOf('meaning(detail)'),
    pronunciation: headers.indexOf('pronounce'),
    example: headers.indexOf('example'),
    translation: headers.indexOf('translate'),
  };
  if (indexes.word < 0 || indexes.meaning < 0) {
    throw new Error('1行目に Words と Meaning の見出しが必要です。列名を確認してください。');
  }

  const byWord = new Map();
  const mergedValues = new Map();
  let skipped = 0;
  let duplicates = 0;
  for (const row of rows.slice(1)) {
    if (!Array.isArray(row) || row.every((cell) => !text(cell))) continue;
    const value = (field) => text(row[indexes[field]]);
    const word = value('word');
    const meaning = value('meaning');
    if (!word || !meaning) {
      skipped += 1;
      continue;
    }
    const id = key(word);
    const existing = byWord.get(id);
    if (existing) {
      duplicates += 1;
      for (const field of ['meaning', 'detail']) {
        const extra = value(field);
        const seen = mergedValues.get(id)[field];
        if (extra && !seen.has(key(extra))) {
          existing[field] = [existing[field], extra].filter(Boolean).join(' / ');
          seen.add(key(extra));
        }
      }
      // Prefer the first nonempty example/pronunciation when duplicates exist.
      for (const field of ['pronunciation', 'example', 'translation']) {
        existing[field] ||= value(field);
      }
      continue;
    }
    byWord.set(id, {
      id,
      word,
      meaning,
      detail: value('detail'),
      pronunciation: value('pronunciation'),
      example: value('example'),
      translation: value('translation'),
    });
    mergedValues.set(id, {
      meaning: new Set([key(meaning)]),
      detail: new Set([key(value('detail'))]),
    });
  }
  return { words: [...byWord.values()], skipped, duplicates };
}

export const SAMPLE_WORDS = Object.freeze(normalizeRows(SAMPLE_ROWS).words.map(Object.freeze));

export function parseGviz(payload) {
  if (!payload || payload.status === 'error') {
    throw new Error('シートを読み込めませんでした。リンクの共有設定とシートのURLを確認してください。');
  }
  const table = payload.table;
  if (!table || !Array.isArray(table.cols) || !Array.isArray(table.rows)) {
    throw new Error('シートの応答形式を確認できませんでした。もう一度リストを更新してください。');
  }
  const rows = table.rows.map((row) => {
    const cells = Array.isArray(row?.c) ? row.c : [];
    return table.cols.map((_, index) => {
      const cell = cells[index];
      return cell?.f ?? cell?.v ?? '';
    });
  });
  const labels = table.cols.map((column) => column?.label ?? '');
  // With headers=1 Google supplies labels. headers=0 leaves the header in rows.
  const hasLabels = labels.map(headerKey).some((label) => label === 'words' || label === 'word');
  return normalizeRows(hasLabels ? [labels, ...rows] : rows);
}

function validateSource(source) {
  const spreadsheetId = text(source?.spreadsheetId);
  const gid = text(source?.gid);
  if (!/^[a-zA-Z0-9_-]{20,200}$/u.test(spreadsheetId) || !/^\d*$/u.test(gid)) {
    throw new Error('GoogleスプレッドシートのURLまたはIDを確認してください。');
  }
  return { spreadsheetId, gid };
}

export function parseSheetSource(input) {
  const value = text(input);
  if (/^[a-zA-Z0-9_-]{20,200}$/u.test(value)) return validateSource({ spreadsheetId: value, gid: '' });
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error('Googleスプレッドシートの共有URLを入力してください。');
  }
  const match = url.pathname.match(/^\/spreadsheets\/d\/([a-zA-Z0-9_-]+)(?:\/(?:edit|view|preview|htmlview))?\/?$/u);
  if (url.protocol !== 'https:' || url.hostname !== 'docs.google.com' || url.port || url.username || url.password || !match) {
    throw new Error('https://docs.google.com/spreadsheets/d/ から始まるURLを入力してください。');
  }
  const fragment = new URLSearchParams(url.hash.slice(1));
  return validateSource({ spreadsheetId: match[1], gid: fragment.get('gid') ?? url.searchParams.get('gid') ?? '' });
}

let requestNumber = 0;

/** Google Visualization's documented cross-origin JSONP response handler. */
export function loadSheet(source, { timeoutMs = 15000 } = {}) {
  const safeSource = validateSource(source);
  return new Promise((resolve, reject) => {
    if (typeof document === 'undefined' || typeof window === 'undefined') {
      reject(new Error('シートの読み込みはブラウザで実行してください。'));
      return;
    }
    const callback = `__tangoSheet_${Date.now()}_${requestNumber++}`;
    const script = document.createElement('script');
    let settled = false;
    const finish = (error, result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      script.remove();
      delete window[callback];
      if (error) reject(error);
      else resolve(result);
    };
    const timer = setTimeout(() => finish(new Error('読み込みに時間がかかっています。通信状態と「リンクを知っている全員：閲覧者」の共有設定を確認してください。')), timeoutMs);
    window[callback] = (payload) => {
      try {
        const result = parseGviz(payload);
        if (!result.words.length) {
          throw new Error('学習できる単語がありません。Words と Meaning の両方に値がある行を追加してください。');
        }
        finish(null, result);
      } catch (error) {
        finish(error);
      }
    };
    script.onerror = () => finish(new Error('シートに接続できません。通信状態と共有設定を確認してください。'));
    const url = new URL(`https://docs.google.com/spreadsheets/d/${safeSource.spreadsheetId}/gviz/tq`);
    url.searchParams.set('headers', '1');
    url.searchParams.set('tqx', `out:json;responseHandler:${callback}`);
    if (safeSource.gid) url.searchParams.set('gid', safeSource.gid);
    url.searchParams.set('_', String(Date.now()));
    script.src = url.href;
    script.async = true;
    document.head.append(script);
  });
}

export function shuffle(items, rng = Math.random) {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const other = Math.floor(rng() * (index + 1));
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}

export function buildQuestion(word, allWords, direction = 'en-ja', rng = Math.random) {
  if (!['en-ja', 'ja-en'].includes(direction)) throw new Error('出題方向を確認してください。');
  const answerField = direction === 'en-ja' ? 'meaning' : 'word';
  const promptField = direction === 'en-ja' ? 'word' : 'meaning';
  const answer = text(word?.[answerField]);
  if (!answer || !text(word?.[promptField])) throw new Error('単語と意味の両方が必要です。');
  const answerKeys = new Set([key(answer)]);
  const distractors = [];
  let usesSample = false;
  const addCandidates = (candidates, sample) => {
    for (const candidate of shuffle(candidates, rng)) {
      if (distractors.length === 3) break;
      const label = text(candidate[answerField]);
      // Equal prompts could represent another valid answer, so exclude them.
      if (!label || key(candidate.word) === key(word.word) || key(candidate[promptField]) === key(word[promptField]) || answerKeys.has(key(label))) continue;
      answerKeys.add(key(label));
      distractors.push({ label, correct: false });
      if (sample) usesSample = true;
    }
  };
  addCandidates(allWords, false);
  if (distractors.length < 3) addCandidates(SAMPLE_WORDS, true);
  if (distractors.length < 3) throw new Error('異なる選択肢を4つ作成できませんでした。');
  return {
    word,
    prompt: word[promptField],
    choices: shuffle([{ label: answer, correct: true }, ...distractors], rng),
    usesSample,
  };
}

const answered = (entry) => Boolean(entry && (Number(entry.correct) > 0 || Number(entry.wrong) > 0 || entry.lastSeen));
const progressEntry = (progress, id) => progress != null && Object.prototype.hasOwnProperty.call(progress, id) ? progress[id] : undefined;

export function quizCandidates(words, progress = {}, mode = 'all') {
  if (mode === 'new') return words.filter((word) => !answered(progressEntry(progress, word.id)));
  if (mode === 'review') return words.filter((word) => Number(progressEntry(progress, word.id)?.wrong) > 0 && !progressEntry(progress, word.id)?.mastered);
  return [...words];
}

export function pickSession(words, progress = {}, mode = 'all', count = 10, rng = Math.random) {
  if (!Number.isFinite(count) || count < 0) throw new Error('出題数を確認してください。');
  return shuffle(quizCandidates(words, progress, mode), rng).slice(0, Math.floor(count));
}

export function calcStats(words, progress = {}) {
  return {
    total: words.length,
    learned: words.filter((word) => answered(progressEntry(progress, word.id))).length,
    mastered: words.filter((word) => progressEntry(progress, word.id)?.mastered).length,
    review: quizCandidates(words, progress, 'review').length,
  };
}
