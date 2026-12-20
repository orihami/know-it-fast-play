// 試合の進行(企画書 2・4章)。画面や通信に依存しない(サーバー・ローカル対戦・テストで同じものを使う)。
// 時刻 now(ms)は呼ぶ側が渡す。サーバーでは Date.now()、ローカルでは performance.now()。
//   ・2人が交互に答える。自分の番の間だけ自分の持ち時間が減る。先に0になった人の負け
//   ・正解 → 相手の番で次の問題 / 不正解 → そのまま続ける / パス → 時間を引いて次の問題(同じ人)
//   ・1問に QUESTION_TIMEOUT 答えなければ次の問題へ(同じ人。減った時間は戻らない)
//   ・出した問題の数で難易度が上がる(両者共通。勝ち負けで変えない)
import { isCorrect, sameSaying } from './judge.js';
import { MAX_LEVEL } from './data.js';

const ECHO_MS = 2500;
// 難易度: 何問目から上がるか(Lv.1・Lv.2 は12問ずつ、そのあと8問ずつ。Lv.5 は41問目から)。
// 1ジャンルは Lv.1・2 が16問、Lv.3〜5 が8問なので、易しい段の残りは次の段にまざる。
// Lv.2 以上でも、1段下が残っていればときどきまぜる(🎲 ランダムでよく効く)
// (2026-11-11 本人「上がり方がやばすぎてすぐ答えられなくなる」。前は4問ごとで、17問目に Lv.5 だった)
export const DEFAULTS = { timeMs: 60000, passPenaltyMs: 5000, questionTimeoutMs: 15000, levelAt: [1, 16, 30, 40, 50], easierMix: 0.3, countdownMs: 3000, coop: false, leverMissMs: 0, leverHitMs: 1500, royale: false, teams: false };

// picture(item) → 画像のアドレス を渡すと画像モード(お題は画像だけ。説明文は出さない)
// 「画像＋説明文」のジャンル(GENRES の both。キャラの能力など)の問題は、どちらのモードでも説明文と画像を両方出す。
//   説明文モードでは sidePicture(item) → 画像のアドレス(無ければ undefined) で画像を添える
export function createMatch({ genre, items, names, rng = Math.random, first = 0, picture = null, sidePicture = null, ...opts }) {
  const o = { ...DEFAULTS, ...opts };
  return {
    genre, items, o, rng, picture, sidePicture, mode: picture ? 'image' : 'text',
    players: names.map((name) => ({ name, clock: o.timeMs, correct: 0, passes: 0, out: false, gone: false })),
    team: o.coop ? { clock: o.timeMs, correct: 0 } : null,
    teamClocks: o.teams ? [o.timeMs, o.timeMs] : null, teamCorrect: [0, 0], winnerTeam: -1,
    turn: first, phase: 'ready', startAt: 0, turnStart: 0, qStart: 0,
    question: null, level: 1, asked: 0, used: new Set(), wrong: [],
    log: [], winner: -1, reason: '', seq: 0, last: null,
  };
}

export function remaining(m, i, now) {
  const used = Math.max(0, effNow(m, now) - m.turnStart);
  if (m.o.teams) { const t = i % 2; return Math.max(0, m.teamClocks[t] - (m.phase === 'play' && m.turn === t ? used : 0)); }
  if (m.o.coop) return Math.max(0, m.team.clock - (m.phase === 'play' ? used : 0));
  const p = m.players[i];
  return m.phase === 'play' && m.turn === i ? Math.max(0, p.clock - used) : Math.max(0, p.clock);
}

// 2026-12-02 本人「(レバーは)シンプルに間に合わないことが多い」→ レバーで最初の字が合ったら、残りを入れている時間は時計から引かない。
// 時計の時刻を lever.at(最後に合った字の時刻)で止める。字と字の間が LEVER_FREE_MS を超えた分だけは進む(放っておけば減る)
const LEVER_FREE_MS = 8000;
function effNow(m, now) {
  const at = m.phase === 'play' && m.lever?.at;
  return at ? at + Math.max(0, now - at - LEVER_FREE_MS) : now;
}

export function start(m, now) {
  m.phase = 'countdown';
  m.startAt = now + m.o.countdownMs;
  return event(m, { kind: 'countdown' });
}

function event(m, e) {
  m.seq++;
  m.last = { ...e, seq: m.seq };
  return m.last;
}

export function levelFor(asked, levelAt = DEFAULTS.levelAt) {
  return Math.min(MAX_LEVEL, levelAt.filter((n) => asked >= n).length || 1);
}

function nextQuestion(m, now) {
  m.asked++;
  m.level = levelFor(m.asked, m.o.levelAt);
  // 出す難易度: ふだんはいまの段。ときどき1段下(急に難しくならないように)
  const fresh = (lv) => m.items.filter((it) => !m.used.has(it.id) && it.level === lv);
  let pool = m.level > 1 && m.rng() < m.o.easierMix ? fresh(m.level - 1) : [];
  // その難易度で、この試合にまだ出ていないもの。尽きたら近い難易度(易しい方を先に)から
  for (let d = 0; d <= MAX_LEVEL && !pool.length; d++) {
    pool = m.level - d >= 1 ? fresh(m.level - d) : [];
    if (!pool.length) pool = fresh(m.level + d);
  }
  if (!pool.length) { m.used.clear(); pool = m.items.filter((it) => it.level === m.level) }
  const q = pool[Math.floor(m.rng() * pool.length)];
  m.prev = m.question;
  m.used.add(q.id);
  m.question = q;
  m.qStart = now;
  m.wrong = [];
  m.lever = { pos: leverSkip(q.reading, 0), set: null };
  m.lever.set = leverSetFor(m, q.reading[m.lever.pos]);
}

// レバー入力(声なしモード): 8方向に出す文字。正解の次の1文字 + ダミー7文字。
// ダミーは「同じ行」「同じ段(母音)」の文字を中心に選ぶ(迷わせる並びにする)。毎回ランダム。
const LEVER_ROWS = ['あいうえおぁぃぅぇぉ', 'かきくけこがぎぐげご', 'さしすせそざじずぜぞ', 'たちつてとだぢづでどっ', 'なにぬねの', 'はひふへほばびぶべぼぱぴぷぺぽ', 'まみむめも', 'やゆよゃゅょ', 'らりるれろ', 'わをんゎ'];
const LEVER_VOWELS = ['あかさたなはまやらわぁゃ', 'いきしちにひみりゐぃ', 'うくすつぬふむゆるぅゅ', 'えけせてねへめれゑぇ', 'おこそとのほもよろをぉょ'];
const LEVER_ALL = 'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん';
// 2026-12-02 本人「レバー入力をやりやすく。いま格段にむずすぎる」
// (1) 予想しにくい字(のばす棒・小さい字・点)は選ばせず自動で入れる (2) 同じジャンルのほかの答えと区別できたら(2文字以上)そこで正解
// (3) まぎらわしい字(同じ行・同じ段)のダミーは1つだけ
const LEVER_AUTO = 'ーっゃゅょぁぃぅぇぉゎ・ ';
const LEVER_MIN = 2;
function leverSkip(reading, pos) {
  while (pos < reading.length && LEVER_AUTO.includes(reading[pos])) pos++;
  return pos;
}
function leverSetFor(m, ch) {
  const pool = [];
  for (const row of LEVER_ROWS) if (row.includes(ch)) pool.push(...[...row].filter((c) => c !== ch));
  for (const v of LEVER_VOWELS) if (v.includes(ch)) pool.push(...[...v].filter((c) => c !== ch && !pool.includes(c)));
  const cand = [...new Set(pool)];
  for (let i = cand.length - 1; i > 0; i--) { const j = Math.floor(m.rng() * (i + 1)); [cand[i], cand[j]] = [cand[j], cand[i]] }
  const decoys = cand.slice(0, 1);
  while (decoys.length < 7) { const c = LEVER_ALL[Math.floor(m.rng() * LEVER_ALL.length)]; if (c !== ch && !decoys.includes(c)) decoys.push(c) }
  const set = [ch, ...decoys];
  for (let i = set.length - 1; i > 0; i--) { const j = Math.floor(m.rng() * (i + 1)); [set[i], set[j]] = [set[j], set[i]] }
  return set;
}

// 取り違えを調べる相手は、その問題と同じジャンルの候補(🎲 ランダムでもジャンルごと)
function poolOf(m, item) {
  m.pools ||= new Map();
  if (!m.pools.has(item.genre)) m.pools.set(item.genre, m.items.filter((it) => it.genre === item.genre));
  return m.pools.get(item.genre);
}

// 自分の番を終える(使った時間を持ち時間から引く)
function spend(m, now) {
  const eff = effNow(m, now);
  const used = Math.max(0, eff - m.turnStart);
  // レバーの入力中で止まっていた分は、1問の制限時間からも引かない
  if (m.phase === 'play' && m.lever?.at) { m.qStart += now - eff; m.lever.at = now }
  m.turnStart = now;
  if (m.o.teams) { m.teamClocks[m.turn] = Math.max(0, m.teamClocks[m.turn] - used); return }
  if (m.o.coop) { m.team.clock = Math.max(0, m.team.clock - used); return }
  const p = m.players[m.turn];
  p.clock = Math.max(0, p.clock - used);
}

const teamOf = (i) => i % 2;

// その人がいま答えられるか(対戦=自分の番 / 協力=どちらでも / ロイヤル=自分の番 / チーム戦=自分のチームの番)
function canAnswer(m, who) {
  if (m.o.coop) return who === 0 || who === 1;
  if (m.o.teams) return teamOf(who) === m.turn;
  return who === m.turn && !m.players[who].out;
}

function nextAlive(m, from) {
  let i = from;
  do { i = (i + 1) % m.players.length } while (m.players[i].out);
  return i;
}

function finishRoyale(m, winner, reason) {
  m.phase = 'over';
  m.winner = winner;
  m.reason = reason;
  return event(m, { kind: 'over', by: winner, reason, royale: true });
}

function finishTeam(m, winTeam, reason) {
  m.phase = 'over';
  m.winnerTeam = winTeam;
  m.reason = reason;
  return event(m, { kind: 'over', by: -1, reason, winnerTeam: winTeam });
}

// ロイヤル: 1人を脱落させる。残り1人なら勝ち。脱落した人が番だったら次の生存者へ
function eliminate(m, by, now, reason = 'time') {
  m.players[by].out = true;
  m.players[by].clock = 0;
  const alive = m.players.map((p, i) => i).filter((i) => !m.players[i].out);
  if (alive.length <= 1) return finishRoyale(m, alive.length ? alive[0] : -1, reason);
  if (m.turn === by) {
    m.turn = nextAlive(m, by);
    if (m.phase === 'play') nextQuestion(m, now);
  }
  return event(m, { kind: 'out', by });
}

// 協力モードの終わり(勝ち負けなし。合計何問解けたかが結果)
function finishCoop(m, reason) {
  m.phase = 'over';
  m.winner = -1;
  m.reason = reason;
  return event(m, { kind: 'over', coop: true, by: -1, reason });
}

function finish(m, loser, reason) {
  m.phase = 'over';
  m.winner = 1 - loser;
  m.reason = reason;
  return event(m, { kind: 'over', by: loser, reason });
}

// 時間で起きること(カウントダウン終了・持ち時間切れ・1問の時間切れ)。起きたことを返す
export function tick(m, now) {
  if (m.phase === 'countdown' && now >= m.startAt) {
    m.phase = 'play';
    m.turnStart = now;
    nextQuestion(m, now);
    return event(m, { kind: 'begin', by: m.turn });
  }
  if (m.phase !== 'play') return null;
  if (m.o.coop && remaining(m, 0, now) <= 0) {
    spend(m, now);
    m.log.push({ item: m.question, by: m.turn, result: 'timeup' });
    return finishCoop(m, 'time');
  }
  if (m.o.royale && remaining(m, m.turn, now) <= 0) {
    spend(m, now);
    m.log.push({ item: m.question, by: m.turn, result: 'out' });
    return eliminate(m, m.turn, now);
  }
  if (m.o.teams && remaining(m, m.turn, now) <= 0) {
    spend(m, now);
    m.log.push({ item: m.question, by: m.turn, result: 'lost' });
    return finishTeam(m, 1 - m.turn, 'time');
  }
  if (remaining(m, m.turn, now) <= 0) {
    spend(m, now);
    m.log.push({ item: m.question, by: m.turn, result: 'lost' });
    return finish(m, m.turn, 'time');
  }
  if (effNow(m, now) - m.qStart >= m.o.questionTimeoutMs) {
    const by = m.turn
    m.log.push({ item: m.question, by, result: 'timeout' });
    nextQuestion(m, now);
    return event(m, { kind: 'timeout', by, item: m.log.at(-1).item });
  }
  return null;
}

// 答え。final = 言い終わった(音声認識の確定・文字入力)。途中の聞き取りでも、合っていればすぐ正解にする
function doCorrect(m, by, said, now) {
  spend(m, now);
  const item = m.question;
  m.players[by].correct++;
  if (m.o.coop) m.team.correct++;
  if (m.o.teams) m.teamCorrect[teamOf(by)]++;
  m.log.push({ item, by, result: 'correct', said, ms: now - m.qStart });
  if (m.o.royale) m.turn = nextAlive(m, by);
  else if (m.o.teams) m.turn = 1 - m.turn;
  else m.turn = 1 - by;
  nextQuestion(m, now);
  return event(m, { kind: 'correct', by, said, item });
}

export function answer(m, who, said, final, now) {
  if (m.phase !== 'play' || !canAnswer(m, who) || !String(said || '').trim()) return null;
  const by = who;
  if (isCorrect(said, m.question, poolOf(m, m.question))) return doCorrect(m, by, said, now);
  if (!final) return null;
  // 問題が変わってすぐに、前の問題の答えと同じ言葉が届いたら聞き流す
  // (同じ部屋の2台目のマイクが、さっき正解した人の声の残りを拾ったとき)
  if (m.prev && now - m.qStart < ECHO_MS && isCorrect(said, m.prev, poolOf(m, m.prev))) return null;
  const repeat = m.wrong.some((w) => sameSaying(w, said));
  if (!repeat) m.wrong.push(said);
  return event(m, { kind: repeat ? 'repeat' : 'wrong', by, said });
}

// レバーで1文字選ぶ。合っていれば次の文字の候補へ、外せば leverMissMs を引く(候補の並びは変えない)
// 2026-11-30 本人「レバーは1文字ずつ時間がかかって間に合わない。正しい入力ごとに時間が回復してもいい。マイナスももういらない」
// → 外しても引かない(leverMissMs 0)、正しい文字ごとに leverHitMs(初期値1.5秒・体感待ち)を持ち時間に戻し、1問の制限時間もその分のばす
export function leverPick(m, who, ch, now) {
  if (m.phase !== 'play' || !canAnswer(m, who) || !ch) return null;
  const by = who;
  const reading = m.question.reading;
  if (ch === reading[m.lever.pos]) {
    m.lever.pos = leverSkip(reading, m.lever.pos + 1);
    // 同じジャンルのほかの答えと区別できたら、残りは自動で入れて正解
    const got = reading.slice(0, m.lever.pos);
    // 自分で選んだ字(自動で入った字は数えない)が2つ以上のときだけ。答えが1字しか選ばない長さなら最後まで
    const picked = (t) => [...t].filter((c) => !LEVER_AUTO.includes(c)).length;
    if (picked(got) >= Math.min(LEVER_MIN, picked(reading)) && !poolOf(m, m.question).some((o) => o !== m.question && o.reading.startsWith(got))) m.lever.pos = reading.length;
    // 最初の字: leverHitMs を戻す。2字目から: 前の字からの時間は止まっていた(effNow)ので、ここで区切るだけ
    const first = !m.lever.at;
    spend(m, now);
    m.lever.at = now;
    if (first && m.o.leverHitMs) {
      if (m.o.coop) m.team.clock += m.o.leverHitMs;
      else if (m.o.teams) m.teamClocks[m.turn] += m.o.leverHitMs;
      else m.players[m.turn].clock += m.o.leverHitMs;
      m.qStart = Math.min(now, m.qStart + m.o.leverHitMs);
    }
    if (m.lever.pos >= reading.length) return doCorrect(m, by, reading, now);
    m.lever.set = leverSetFor(m, reading[m.lever.pos]);
    return event(m, { kind: 'lever', by, pos: m.lever.pos });
  }
  if (!m.o.leverMissMs) return event(m, { kind: 'lever-miss', by, ch });
  spend(m, now);
  if (m.o.coop) m.team.clock = Math.max(0, m.team.clock - m.o.leverMissMs);
  else if (m.o.teams) m.teamClocks[m.turn] = Math.max(0, m.teamClocks[m.turn] - m.o.leverMissMs);
  else m.players[m.turn].clock = Math.max(0, m.players[m.turn].clock - m.o.leverMissMs);
  const left = m.o.coop ? m.team.clock : m.o.teams ? m.teamClocks[m.turn] : m.players[m.turn].clock;
  if (left <= 0) {
    if (m.o.royale) {
      m.log.push({ item: m.question, by, result: 'out' });
      return eliminate(m, by, now);
    }
    m.log.push({ item: m.question, by, result: m.o.coop ? 'timeup' : 'lost' });
    if (m.o.coop) return finishCoop(m, 'time');
    if (m.o.teams) return finishTeam(m, 1 - m.turn, 'time');
    return finish(m, by, 'time');
  }
  return event(m, { kind: 'lever-miss', by, ch });
}

export function pass(m, who, now) {
  if (m.phase !== 'play' || !canAnswer(m, who)) return null;
  const by = who;
  spend(m, now);
  const p = m.players[by];
  if (m.o.teams) m.teamClocks[m.turn] = Math.max(0, m.teamClocks[m.turn] - m.o.passPenaltyMs);
  else if (!m.o.coop) p.clock = Math.max(0, p.clock - m.o.passPenaltyMs);
  p.passes++;
  m.log.push({ item: m.question, by, result: 'pass' });
  const item = m.question;
  if (m.o.coop && m.team.clock <= 0) return finishCoop(m, 'time');
  if (m.o.teams && m.teamClocks[m.turn] <= 0) return finishTeam(m, 1 - m.turn, 'time');
  if (m.o.royale) {
    if (p.clock <= 0) return eliminate(m, by, now);
    m.turn = nextAlive(m, by);
    nextQuestion(m, now);
    return event(m, { kind: 'pass', by, item });
  }
  if (p.clock <= 0 && !m.o.coop) return finish(m, by, 'time');
  nextQuestion(m, now);
  return event(m, { kind: 'pass', by, item });
}

// 片方がいなくなった(オンラインで切れた)
export function forfeit(m, who, now) {
  if (m.phase === 'over') return null;
  if (m.o.royale) {
    if (m.players[who].out) return null;
    if (m.phase === 'play') spend(m, now);
    m.players[who].gone = true;
    return eliminate(m, who, now, 'left');
  }
  if (m.o.teams) {
    m.players[who].gone = true;
    const t = teamOf(who);
    if (m.players.every((p, i) => teamOf(i) !== t || p.gone)) {
      if (m.phase === 'play') spend(m, now);
      return finishTeam(m, 1 - t, 'left');
    }
    return null;
  }
  if (m.phase === 'play') spend(m, now);
  if (m.o.coop) return finishCoop(m, 'left');
  return finish(m, who, 'left');
}

const pub = (it) => it && { id: it.id, genre: it.genre, name: it.name, reading: it.reading, level: it.level, clue: it.clue, credit: it.credit, both: it.both || undefined };

// 画面に出す分(オンラインで配る。いまの問題の答えは入れない)
export function view(m, now) {
  return {
    genre: m.genre, mode: m.mode, phase: m.phase, turn: m.turn, level: m.level, asked: m.asked,
    startIn: m.phase === 'countdown' ? Math.max(0, m.startAt - now) : 0,
    qLeft: m.phase === 'play' ? Math.max(0, m.o.questionTimeoutMs - (effNow(m, now) - m.qStart)) : 0,
    frozen: !!(m.phase === 'play' && m.lever?.at), // レバーの入力中で時計が止まっている(画面は時計を減らさない)
    players: m.players.map((p, i) => ({ name: p.name, clock: remaining(m, i, now), correct: p.correct, passes: p.passes, out: !!p.out, team: m.o.teams ? teamOf(i) : undefined })),
    question: m.phase === 'play' && m.question ? { clue: m.picture && !m.question.both ? '' : m.question.clue, image: m.picture ? m.picture(m.question) : m.question.both && m.sidePicture ? m.sidePicture(m.question) : undefined, genre: m.question.genre, level: m.question.level, n: m.asked, lever: { set: m.lever.set, pos: m.lever.pos, len: m.question.reading.length, got: m.question.reading.slice(0, m.lever.pos) } } : null,
    wrong: m.wrong.slice(-3),
    last: m.last && { ...m.last, item: pub(m.last.item) },
    log: m.phase === 'over' ? m.log.map((l) => ({ ...l, item: pub(l.item) })) : m.log.slice(-6).map((l) => ({ ...l, item: pub(l.item) })),
    winner: m.winner, reason: m.reason, coop: !!m.o.coop, royale: !!m.o.royale, teamMode: !!m.o.teams, winnerTeam: m.winnerTeam,
    teamClocks: m.o.teams ? [remaining(m, 0, now), remaining(m, 1, now)] : undefined, teamCorrect: m.o.teams ? [...m.teamCorrect] : undefined,
    team: m.o.coop ? { clock: remaining(m, 0, now), correct: m.team.correct } : undefined,
    o: { timeMs: m.o.timeMs, passPenaltyMs: m.o.coop ? 0 : m.o.passPenaltyMs, questionTimeoutMs: m.o.questionTimeoutMs, leverMissMs: m.o.leverMissMs, leverHitMs: m.o.leverHitMs },
  };
}
