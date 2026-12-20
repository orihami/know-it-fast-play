// 正誤判定(企画書 5章)。正式名称と完全に一致しなくても、意味が同じなら正解にする:
//   ・カタカナ/ひらがな、全角/半角、長音「ー」、空白・記号の違いは無視する
//   ・別名・略称・読み(data.js)のどれかと合えばよい
//   ・「えーと、ゾウです」のように前後に言葉がついても、3文字以上の答えなら中に含まれていればよい
//   ・4文字以上の答えは、音声認識の1〜2文字の聞き違いを許す
//   ・1〜2文字の答え(胃・歯・バク など)は、言った言葉がそれだけのときに限る(「はい」が「歯」にならないよう)
//   ・数字は漢数字と算用数字を同じにする(「3国志」=「三国志」、「1石2鳥」=「一石二鳥」。2026-11-21 本人の報告)
//   ・音のゆれ(長い音「おお/おう/えい」・小さい「っ」・濁点)を許す。ほかの候補も同じ音になるときは許さない

// 前後につく言葉(norm したあとの形。長音は消えている)
const FILLERS = /^(ええと|えっと|えと|あの|うんと|うん|んと|んん)+|(です|でした|だよ|だっけ|かな|かも|じゃない|ですか)+$/g;

// 漢数字 → 算用数字(二十五 → 25、二〇二四 → 2024、一 → 1)。言葉の中の数字も同じ形にそろえる(両方に同じ変換をするので、千葉 → 1000葉 でもよい)
const KD = { 〇: 0, 零: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
const KU = { 十: 10, 百: 100, 千: 1000 };
const KB = { 万: 1e4, 億: 1e8 };
function kanjiNum(str) {
  if (!/[十百千万億]/.test(str)) return [...str].map((c) => KD[c]).join('');
  let total = 0, section = 0, digit = 0;
  for (const c of str) {
    if (c in KD) digit = KD[c];
    else if (c in KU) { section += (digit || 1) * KU[c]; digit = 0 }
    else if (c in KB) { total += (section + digit || 1) * KB[c]; section = 0; digit = 0 }
  }
  return String(total + section + digit);
}

export function norm(s) {
  return String(s || '')
    .normalize('NFKC')
    .replace(/[〇零一二三四五六七八九十百千万億]+/g, kanjiNum)
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60)) // カタカナ → ひらがな
    .replace(/ゔ/g, 'ぶ')
    .replace(/[\sー〜~・･.,、。!！?？「」『』()（）\-_/]/g, '');
}

export function forms(item) {
  return [...new Set([item.name, item.reading, ...(item.aliases || [])].map(norm).filter(Boolean))];
}

// 音の形: 濁点・半濁点をとり、小さい「っ」を消し、長い音(同じ母音の続き・おう・えい)を1つにする
// (「おおかみ」「おかみ」、「とうきょう」「ときょ」、「ばいおりん」「はいおりん」が同じ形になる)
const DAKU = 'がぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽ';
const SEI = 'かきくけこさしすせそたしすてとはひふへほはひふへほ';
const VROW = { a: 'あかさたなはまやらわぁゃ', i: 'いきしちにひみりぃ', u: 'うくすつぬふむゆるぅゅ', e: 'えけせてねへめれぇ', o: 'おこそとのほもよろをぉょ' };
const VOWEL = {};
for (const [v, cs] of Object.entries(VROW)) for (const c of cs) VOWEL[c] = v;
const LONG = { a: 'あ', i: 'い', u: 'う', e: 'え', o: 'お' };
export function soundKey(s) {
  let out = '', prev = '';
  for (let c of s) {
    const i = DAKU.indexOf(c);
    if (i >= 0) c = SEI[i];
    if (c === 'を') c = 'お';
    if (c === 'っ') continue;
    if (prev && (c === LONG[prev] || (prev === 'o' && c === 'う') || (prev === 'e' && c === 'い'))) continue;
    out += c;
    prev = VOWEL[c] || '';
  }
  return out;
}

function lev(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const t = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = t;
    }
  }
  return prev[b.length];
}

// 言ったこと(音声認識の文)が item の答えかどうか。
// pool = 同じジャンルのほかの候補。言った中に、もっと長い別の答えが入っていれば正解にしない
// (「ミーアキャット」と言ったのに「キャット(猫)」が正解になる、を防ぐ)
export function isCorrect(said, item, pool = []) {
  const raw = norm(said);
  if (!raw) return false;
  const bare = raw.replace(FILLERS, '') || raw;
  for (const f of forms(item)) {
    if (raw === f || bare === f) return true;
    // 小さい「っ」の違いだけなら同じ(「バック」→ バク)。言った全体が答えのときに限る
    if (f.length <= 3 && (raw.replace(/っ/g, '') === f.replace(/っ/g, '') || bare.replace(/っ/g, '') === f.replace(/っ/g, ''))) return true;
    if (f.length >= 3 && raw.includes(f) && !pool.some((o) => o !== item && forms(o).some((g) => g.length > f.length && g.includes(f) && raw.includes(g)))) return true;
    if (f.length >= 4) {
      // 聞き違いの許し。ほかの候補の方が同じくらい近いとき(カーリング/ハーリング)は許さない
      const allow = f.length >= 10 ? 2 : 1;
      const d = lev(bare, f);
      if (d <= allow && !pool.some((o) => o !== item && forms(o).some((g) => lev(bare, g) <= d))) return true;
    }
    // 音のゆれ: 音の形が同じ(3文字以上)か、4文字以上で1つちがうだけ。ほかの候補も同じくらい近いときは許さない
    if (f.length >= 3) {
      const kf = soundKey(f), kb = soundKey(bare);
      if (kf.length >= 2 && kb === kf && !pool.some((o) => o !== item && forms(o).some((g) => soundKey(g) === kb))) return true;
      if (kf.length >= 4) {
        const d = lev(kb, kf);
        if (d <= 1 && !pool.some((o) => o !== item && forms(o).some((g) => lev(kb, soundKey(g)) <= d))) return true;
      }
    }
  }
  return false;
}

// 同じ言いかたを何度もしているか(時間かせぎ・言い直しの判定用)
export const sameSaying = (a, b) => norm(a).replace(FILLERS, '') === norm(b).replace(FILLERS, '');
