// KNOW IT FAST. の画面。ホーム → ジャンル選び → (オンラインなら部屋) → 対戦 → 結果
// ローカル: 1台を2人で使う(試合の進行はこの端末で src/game.js)
// オンライン: 2台。試合の進行・時計・判定はサーバー(server/server.js)。この端末はお題を出し、聞き取った文を送るだけ
import { GENRES, ITEMS, IMAGE_GENRES, RANDOM, genresOf, isMix, playable, textable } from './src/data.js';
import { createMatch, start, tick, answer, pass, view, leverPick } from './src/game.js';

const $app = document.getElementById('app');
const LEVEL_NAME = ['', '誰でも知っている', 'よく見聞きする', '少し珍しい', 'かなりマニアック', '専門知識に近い'];
const TIMES = [15000, 30000, 45000, 60000, 90000, 120000, 180000, 300000];
const COOP_TIMES = [120000, 180000, 300000, 600000];
// 協力モードの結果の称号(合計正解数)
const coopTier = (n) => n >= 40 ? '伝説のコンビ' : n >= 30 ? '達人コンビ' : n >= 22 ? '名コンビ' : n >= 15 ? 'いいコンビ' : n >= 8 ? 'かけだしコンビ' : 'これからコンビ';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const store = { get: (k, d) => { try { return localStorage.getItem(k) ?? d } catch { return d } }, set: (k, v) => { try { localStorage.setItem(k, v) } catch { /* 覚えなくてもよい */ } } };
const pid = store.get('kif.pid', '') || (() => { const p = Math.random().toString(36).slice(2) + Date.now().toString(36); store.set('kif.pid', p); return p })();
const genreOf = (id) => GENRES.find((g) => g.id === id) || GENRES[0];
// ---- 見た目の版(2026-11-21 本人「いまの見た目にもファンがいそうだから、別版として新しい UI も」)----
// classic = いつもの / clock = 対局時計。端末ごとに覚える。?ui=clock / ?ui=classic でも切りかえられる
// 2026-11-21 本人「これをメインにしていい」→ 既定は対局時計(いつものを選んだことのある端末は、そのまま)
const urlUi = new URLSearchParams(location.search).get('ui');
if (urlUi === 'clock' || urlUi === 'classic') store.set('kif.ui', urlUi);
let UI = store.get('kif.ui', 'clock') === 'classic' ? 'classic' : 'clock';
// 対局時計の版は絵文字を使わない(描いた HTML からまとめて抜く。問題文・ジャンル名には絵文字がないことを確かめてある)
const EMOJI = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{FE0F}\u{200D}\u{20E3}]/gu;
const deEmoji = (h) => h.replace(EMOJI, '');
// ジャンル選びの絵は残す(本人「問題選択のところの絵はあると分かりやすい」)。文字参照にしておけば deEmoji に消されない
const keepEmoji = (s) => esc(s).replace(EMOJI, (ch) => `&#x${ch.codePointAt(0).toString(16)};`);
const svg = (d, w = 20) => `<svg class="ico" width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON = {
  mic: svg('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>'),
  keys: svg('<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>'),
  skip: svg('<path d="M5 5l9 7-9 7z"/><path d="M18 5v14"/>'),
  close: svg('<path d="M6 6l12 12M18 6L6 18"/>', 18),
};
// 画像モード: 画像のある問題(と作者・ライセンス)はサーバーに聞く
let IMAGED = new Set();
fetch('api/images-none').then((r) => r.json()).then((map) => {
  IMAGED = new Set(Object.keys(map));
  for (const it of Object.values(ITEMS).flat()) if (map[it.id]) it.credit = map[it.id];
  if (S.screen !== 'play') render();
}).catch(() => {});
let publicUrl = '';
fetch('api/public-none').then((r) => r.json()).then((d) => { publicUrl = d.url || ''; if (S.screen === 'lobby') render() }).catch(() => {});
const imageItemsOf = (key) => genresOf(key).filter((g) => IMAGE_GENRES.includes(g)).flatMap((g) => playable(ITEMS[g]).filter((it) => IMAGED.has(it.id)));
const imageCount = (key) => imageItemsOf(key).length;
const textItemsOf = (key) => genresOf(key).flatMap((g) => textable(ITEMS[g]));
// お題の中身: 画像モードは画像だけ、説明文モードは説明文だけ。「画像＋説明文」のジャンル(both)は両方
const qBody = (q) => `${q.image ? `<div class="qimg${q.clue ? ' with-clue' : ''}"><img src="${esc(q.image)}" alt="${q.clue ? '' : 'この名前は?'}"></div>` : ''}${q.clue ? clueHtml(q.clue) : ''}${q.clue && genreOf(q.genre).how ? `<div class="how">${esc(genreOf(q.genre).how)}</div>` : ''}`;
// 選んだジャンルの見出し(🎲 ランダム / 🦒 動物 / 🎯 動物・鳥・楽器)
function genreLabel(key) {
  if (key === RANDOM) return '🎲 ランダム';
  const ids = genresOf(key);
  if (ids.length === 1) return `${genreOf(ids[0]).icon} ${genreOf(ids[0]).name}`;
  return `🎯 ${ids.map((g) => genreOf(g).name).join('・')}`;
}
// ジャンルの札を押したとき: ランダムは全部、ほかはいくつでも選べる(最後の1つは外さない)
function toggleGenre(key, id, mode) {
  if (id === RANDOM) return RANDOM;
  const now = key === RANDOM ? [] : genresOf(key);
  const next = now.includes(id) ? now.filter((g) => g !== id) : [...now, id];
  const ok = mode === 'image' ? next.filter((g) => imageCount(g) >= 10) : next;
  return (ok.length ? ok : [id]).join(',');
}
const MODES = [['text', '📝 説明文', 'お題の説明を読んで答える'], ['image', '🖼 画像', '写真や国旗を見て名前を答える']];
const fmt = (ms) => { const s = Math.max(0, Math.ceil(ms / 100) / 10); return s >= 10 ? String(Math.ceil(ms / 1000)) : s.toFixed(1) };

function toast(text) {
  const t = document.getElementById('toast');
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (t.hidden = true), 3000);
}

fetch('healthz-none').then((r) => r.text()).then((t) => (document.getElementById('ver').textContent = (t.split(' ')[1] || 'dev').replace(':', ''))).catch(() => {});

// ---- 効果音(WebAudio で作る) ----
let ac = null;
function beep(kind) {
  try {
    ac ||= new (window.AudioContext || window.webkitAudioContext)();
    const tones = { ok: [[880, 0, 0.08], [1320, 0.08, 0.16]], ng: [[160, 0, 0.28]], clack: [[1800, 0, 0.025], [240, 0.012, 0.07]], tick: [[1000, 0, 0.03]], turn: [[620, 0, 0.06]], pass: [[420, 0, 0.12], [300, 0.12, 0.24]], go: [[660, 0, 0.1], [990, 0.1, 0.3]], end: [[523, 0, 0.18], [392, 0.18, 0.36], [262, 0.36, 0.7]] }[kind];
    for (const [f, a, b] of tones || []) {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = kind === 'ng' ? 'square' : 'triangle';
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, ac.currentTime + a);
      g.gain.exponentialRampToValueAtTime(kind === 'ng' ? 0.12 : 0.25, ac.currentTime + a + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + b);
      o.connect(g).connect(ac.destination);
      o.start(ac.currentTime + a);
      o.stop(ac.currentTime + b + 0.02);
    }
  } catch { /* 音が出せなくても遊べる */ }
}

// ---- 声で答える(ブラウザの音声認識。使えない端末は文字で答える) ----
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const mic = {
  get ok() { return !!SR || hq.usable() }, // 高精度が使えれば、ブラウザの聞き取りがなくても声で答えられる
  on: false, rec: null, text: '', state: 'off', onText: null,
  // qn: いま聞いている言葉が「何問目」への答えか
  // 問題が変わっても聞き取りは止めない(止めてつけ直すと、つけ直しの間に言い始めた音が切れる。2026-11-30 本人「遊ぶとストレス」)。
  // かわりに区切りを付ける: 区切りより前の結果は捨て、言いかけだった結果は区切りまでの文を取りのぞいて使う
  qn: 0, cut: 0, carryIdx: -1, carry: '', last: '', size: 0, pendingText: '',
  // 失敗の記録用: この問題のあいだに聞き取りが切れた回数と、聞けていなかった時間(ミリ秒)
  drops: 0, gapMs: 0, endAt: 0,
  // engine: 'web'(ブラウザの聞き取り) か 'hq'(高精度。ko-pi 経由で Azure)
  engine: 'web',
  start() {
    if (this.on) return;
    if (hq.usable()) { this.on = true; this.engine = 'hq'; this.state = 'listen'; hq.begin(); render(); return }
    if (!SR) return;
    this.engine = 'web';
    this.on = true;
    this.boot();
  },
  // 高精度が使えなくなった(使用中・上限など): ブラウザの聞き取りに切りかえる
  fallback() {
    if (this.engine !== 'hq') return;
    hq.end();
    this.on = false;
    this.engine = 'web';
    if (SR) { this.on = true; this.boot() }
    render();
  },
  boot() {
    if (!this.on) return;
    const rec = new SR();
    rec.lang = 'ja-JP';
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 5;
    this.cut = 0; this.carryIdx = -1; this.carry = ''; this.last = ''; this.size = 0; this.pendingText = '';
    rec.onresult = (e) => {
      if (rec !== this.rec) return;
      this.size = e.results.length;
      const tail = e.results[e.results.length - 1];
      this.pendingText = tail && !tail.isFinal ? tail[0].transcript : '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        let alts = [...r].map((a) => a.transcript.trim()).filter(Boolean);
        if (r[0]) this.last = r[0].transcript;
        if (i < this.cut && i !== this.carryIdx) continue;
        // 区切りのときに言いかけだった文・前の問題までに聞こえた文(Android は前の文をくり返して返すことがある)は取りのぞく
        const strip = i === this.carryIdx ? this.carry : this.prevText;
        if (strip) alts = alts.map((a) => cutHead(a, strip)).filter(Boolean);
        if (alts.length) { this.text = alts[0]; this.onText?.(alts, r.isFinal, this.qn) }
      }
    };
    rec.onstart = () => { if (this.endAt) { this.gapMs += Date.now() - this.endAt; this.endAt = 0 } this.state = 'listen'; render() };
    rec.onerror = (e) => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { this.on = false; this.state = 'denied'; render() } };
    // 黙っていると止まるので、聞くあいだは何度でもつけ直す
    rec.onend = () => { if (rec !== this.rec) return; this.rec = null; if (this.on) { this.drops++; this.endAt = Date.now() } if (this.on) setTimeout(() => this.boot(), 120); else { this.state = 'off'; render() } };
    this.prevText = '';
    this.rec = rec;
    try { rec.start() } catch { this.state = 'off' }
  },
  // 次の問題になった: 聞き取りは続けたまま、ここから先を新しい問題への答えにする
  reset(qn) {
    this.qn = qn;
    this.text = '';
    if (this.engine === 'hq') hq.reset();
    this.cut = this.size;
    this.carryIdx = this.pendingText ? this.size - 1 : -1;
    this.carry = this.pendingText;
    this.prevText = this.last;
    this.drops = 0; this.gapMs = 0;
  },
  stop() {
    this.on = false;
    this.text = '';
    if (this.engine === 'hq') hq.end();
    const rec = this.rec;
    this.rec = null;
    this.state = 'off';
    try { rec?.abort() } catch { /* もう止まっている */ }
  },
};
// ---- 高精度の聞き取り(2026-11-30 本人「根本的に聞き取り精度がきびしい」) ----
// ブラウザの聞き取りは答えの候補を知らないので、名前を漢字や別の言葉にしてしまう(ゲンガー→元雅、ヤドン→矢曇)。
// マイクの音を ko-pi へ送り、ko-pi が Azure に「いまのジャンルの答えの一覧」を渡して聞き取る(server/speech.js)。
// 無料プランは同時に1つなので、オンラインの対戦では自分の番のあいだだけつなぐ。つながるまでの声はためておいて、つながったら送る
const hasPunct = (a) => a.replace(/[\s、。,.!?！？]/g, '');
const hq = {
  // 準備の欄の「高精度」。2026-11-30 本人が遊んで「全然精度良くない・遅い・使わない方がうまくいく」→ 最初は OFF(覚える場所も新しくして全員 OFF に戻す)
  want: store.get('kif.hq2', '0') === '1',
  ok: false, // サーバーで使えるか(/api/speech)
  failed: false, // この試合では使えなかった(上限・つながらない)
  stream: null, ctx: null, node: null, ws: null, state: 'off', active: false, pend: [], tries: 0,
  pendAt: -1, pendText: '', carryAt: -1, carry: '',
  usable() { return this.want && this.ok && !this.failed && !!navigator.mediaDevices?.getUserMedia && typeof AudioWorkletNode !== 'undefined' },
  async begin() {
    if (!this.stream) {
      try {
        // マイクの音は加工しない(雑音消し・音量の自動調整を切る)。試験で少し聞き取りが良かった(2026-12-01、ゲンガー・トゲピー)
        this.stream = await navigator.mediaDevices.getUserMedia({ audio: window.__kifAudio || { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); // __kifAudio: 試験用
        this.ctx = new AudioContext({ sampleRate: 16000 });
        await this.ctx.audioWorklet.addModule('/pcm-worklet.js');
        if (!this.stream) return; // 待っている間に止められた
        this.node = new AudioWorkletNode(this.ctx, 'pcm16');
        this.node.port.onmessage = (e) => this.chunk(e.data);
        this.ctx.createMediaStreamSource(this.stream).connect(this.node);
        await this.ctx.resume();
      } catch { this.failed = true; return mic.fallback() }
    }
    this.sync();
  },
  // いま答えてよいときだけ Azure につなぐ(ローカル・協力はずっと)
  sync() {
    const c = current();
    const may = !!c && c.v.phase === 'play' && (c.me < 0 || c.v.coop || (c.v.teamMode ? c.me % 2 === c.v.turn : c.v.turn === c.me));
    if (may === this.active) return;
    this.active = may;
    this.pend = [];
    if (may) this.connect(); else this.disconnect();
  },
  chunk(buf) {
    if (!this.active) return;
    if (this.state === 'on' && this.ws?.readyState === 1) this.ws.send(buf);
    else { this.pend.push(buf); if (this.pend.length > 75) this.pend.shift() } // 3秒まで
  },
  connect() {
    if (this.ws) return;
    this.state = 'connecting';
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/speech`);
    this.ws = ws;
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => ws.send(JSON.stringify({ t: 'open', genres: current()?.v.genre || '' }));
    ws.onmessage = (m) => {
      let d; try { d = JSON.parse(m.data) } catch { return }
      if (ws !== this.ws || d.t !== 'speech') return;
      if (d.state === 'on') { this.state = 'on'; this.tries = 0; this.pendAt = this.carryAt = -1; for (const b of this.pend) ws.send(b); this.pend = []; return }
      if (d.state === 'busy') { this.drop(); if (++this.tries <= 6 && this.active) setTimeout(() => this.active && this.connect(), 250); else { this.failed = true; mic.fallback() } return }
      if (d.state === 'off') { this.drop(); this.failed = true; mic.fallback(); return }
      if (d.state === 'heard') this.heard(d);
    };
    ws.onclose = () => { if (ws !== this.ws) return; this.drop(); if (this.active && !this.failed && ++this.tries <= 6) setTimeout(() => this.active && this.connect(), 300) };
  },
  drop() { const ws = this.ws; this.ws = null; this.state = 'off'; try { ws?.close() } catch { /* */ } },
  disconnect() { try { this.ws?.readyState === 1 && this.ws.send(JSON.stringify({ t: 'close' })) } catch { /* */ } this.drop() },
  heard(d) {
    if (!d.final) { this.pendAt = d.at; this.pendText = d.alts[0] } else if (d.at === this.pendAt) { this.pendAt = -1; this.pendText = '' }
    let alts = d.alts;
    // 問題が変わったときに言いかけだった言葉は、その時までの文を取りのぞく
    if (d.at === this.carryAt) alts = alts.map((a) => cutHead(a, this.carry));
    alts = alts.filter(hasPunct);
    if (alts.length) { mic.text = alts[0]; mic.onText?.(alts, d.final, mic.qn) }
  },
  reset() { this.carryAt = this.pendAt; this.carry = this.pendText },
  end() {
    this.active = false;
    this.disconnect();
    this.pend = [];
    try { this.stream?.getTracks().forEach((t) => t.stop()) } catch { /* */ }
    try { this.ctx?.close() } catch { /* */ }
    this.stream = this.ctx = this.node = null;
  },
};
fetch('api/speech-none').then((r) => r.json()).then((j) => { hq.ok = !!j.ok; render() }).catch(() => {});

// 文の頭が head と同じなら、その分を取りのぞく(空白のちがいは気にしない)。頭がちがうときはそのまま
function cutHead(text, head) {
  const h = head.replace(/[\s、。,.!?！？]/g, '');
  if (!h) return text;
  let i = 0, j = 0;
  while (i < text.length && j < h.length) { if (/[\s、。,.!?！？]/.test(text[i])) { i++; continue } if (text[i] !== h[j]) return text; i++; j++ }
  return j === h.length ? text.slice(i).trim() : '';
}

// ---- 始める前のマイクの準備 ----
// 自分の番になってから許可を求めると、パソコンでは確認に気づかず声が使えないままになる(2026-11-11 本人の指摘)。
// 始める前に許可をもらい、聞き取りを1回ためす。使えないときは理由と直し方を出し、「文字で答える」も選べる
const DENIED_HELP = 'マイクがブロックされています。アドレスバーの左のアイコン(鍵や設定のマーク)→「マイク」を「許可」にして、もう一度押してください。パソコンでは、OS の設定(プライバシー → マイク)でブラウザに許可しているかも確かめてください';
const prep = { state: 'none', msg: '', heard: '', err: '' }; // none / checking / ok / text / error
// 再読み込みしても準備は残す(このタブの間だけ)
try { const saved = sessionStorage.getItem('kif.prep'); if (saved === 'ok' || saved === 'text' || saved === 'lever') { prep.state = saved; prep.msg = saved === 'ok' ? 'マイクの準備ができています' : saved === 'text' ? '文字で答えます' : 'レバーで答えます' } } catch { /* 覚えなくてもよい */ }
function setPrep(state, msg = '') {
  prep.state = state;
  prep.msg = msg;
  if (state === 'ok') { S.inMode = 'voice'; S.typing = false; }
  else if (state === 'text' || state === 'lever') { S.inMode = state; S.typing = state === 'text'; }
  try { sessionStorage.setItem('kif.prep', state) } catch { /* 覚えなくてもよい */ }
  if (S.room) net.send({ t: 'ready', mic: state === 'ok' ? 'voice' : state === 'text' ? 'text' : state === 'lever' ? 'lever' : '' });
  render();
}
// Brave は聞き取りの機能があるように見えるが、聞き取りのサービス(Google)につながらず必ず network になる(2026-11-12 本人のパソコンで確認)
const isBrave = !!navigator.brave || !!navigator.userAgentData?.brands?.some((b) => /brave/i.test(b.brand));
const BRAVE_HELP = 'Brave では声の聞き取りが使えません(聞き取りのサービスにつながらないしくみです)。Edge か Chrome でこのページを開いてください(Windows には Edge が最初から入っています)。このまま「文字で答える」でも遊べます';
async function micCheck() {
  // 高精度の聞き取り(ko-pi 経由)はブラウザの聞き取りを使わないので、Brave・聞き取りのないブラウザでも声で遊べる
  const viaHq = hq.ok && hq.want && typeof AudioWorkletNode !== 'undefined';
  if (isBrave && !viaHq) { prep.err = 'brave'; setTimeout(report, 0); return setPrep('error', BRAVE_HELP) }
  if (!SR && !viaHq) return setPrep('error', 'このブラウザは声の聞き取りに対応していません。Chrome か Edge で開くか、「文字で答える」を選んでください');
  if (!navigator.mediaDevices?.getUserMedia) return setPrep('error', 'この開き方ではマイクが使えません(https のアドレスで開いてください)。「文字で答える」も選べます');
  prep.heard = '';
  setPrep('checking', 'ブラウザに「マイクを使いますか」と出たら「許可」を押してください…');
  try {
    const st = await navigator.mediaDevices.getUserMedia({ audio: true });
    st.getTracks().forEach((t) => t.stop());
  } catch (e) {
    prep.err = e.name;
    setTimeout(report, 0);
    return setPrep('error', e.name === 'NotAllowedError' || e.name === 'SecurityError' ? DENIED_HELP : e.name === 'NotFoundError' ? 'マイクが見つかりません。マイクをつなぐか、パソコンの設定で入力の機器を選んでから、もう一度押してください' : `マイクを使えませんでした(${e.name})`);
  }
  if (viaHq || !SR) return setPrep('ok', 'マイクの準備ができました(高精度の聞き取りで聞きます)');
  setPrep('checking', '「テスト」と話してみてください…');
  const rec = new SR();
  rec.lang = 'ja-JP';
  rec.interimResults = true;
  let started = false, done = false;
  const finish = (state, msg) => { if (done) return; done = true; clearTimeout(timer); try { rec.abort() } catch { /* */ } setPrep(state, msg); report() };
  rec.onstart = () => { started = true };
  rec.onresult = (e) => { prep.heard = e.results[e.results.length - 1][0].transcript; finish('ok', '声が聞こえました。準備OK') };
  rec.onerror = (e) => {
    prep.err = e.error;
    if (e.error === 'no-speech') return finish('ok', 'マイクは使えます(声は聞こえませんでした。マイクの音量を確かめてください)');
    finish('error', { 'not-allowed': DENIED_HELP, 'service-not-allowed': DENIED_HELP, 'audio-capture': 'マイクから音が取れません。ほかのアプリがマイクを使っていないか、つながっているかを確かめてください', network: isBrave ? BRAVE_HELP : '声の聞き取りのサービスにつながりません。ネットの接続を確かめてください。Chrome・Edge 以外のブラウザ(Brave・Opera・Vivaldi など)では使えないことがあります' }[e.error] || `声の聞き取りを始められませんでした(${e.error})`);
  };
  rec.onend = () => { if (started) finish('ok', 'マイクは使えます') };
  const timer = setTimeout(() => finish(started ? 'ok' : 'error', started ? 'マイクは使えます(声は聞こえませんでした)' : '声の聞き取りを始められませんでした。もう一度押すか、「文字で答える」を選んでください'), 8000);
  try { rec.start() } catch (e) { finish('error', `声の聞き取りを始められませんでした(${e.message})`) }
}
// 前にこのサイトでマイクを許可していれば、そのまま準備OK
navigator.permissions?.query({ name: 'microphone' }).then((p) => { if (p.state === 'granted' && SR && prep.state === 'none') setPrep('ok', 'マイクは許可されています') }).catch(() => {});
// うまくいかないときの手がかり(画面に出し、サーバーの記録にも残す。名前や中身は送らない)
async function diag() {
  let perm = '?';
  try { perm = (await navigator.permissions.query({ name: 'microphone' })).state } catch { /* 聞けないブラウザもある */ }
  const ua = navigator.userAgentData?.brands?.map((b) => `${b.brand} ${b.version}`).join(', ') || navigator.userAgent;
  return { state: prep.state, err: prep.err, secure: window.isSecureContext, speech: !!SR, media: !!navigator.mediaDevices?.getUserMedia, perm, ua: ua.slice(0, 160), os: navigator.userAgentData?.platform || '' };
}
async function report() {
  const d = await diag();
  prep.diag = d;
  render();
  fetch('/api/diag', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(d) }).catch(() => {});
}
const prepReady = () => prep.state === 'ok' || prep.state === 'text' || prep.state === 'lever';

// 答え方(声/文字/レバー)。試合中でも切り替えられる(2026-11-30 本人の希望)
function inMode() { return S.inMode || (prep.state === 'lever' ? 'lever' : prep.state === 'text' ? 'text' : 'voice'); }
function setInMode(mode) {
  S.inMode = mode;
  S.typing = mode === 'text';
  if (mode !== 'voice') mic.stop();
  if (S.room) net.send({ t: 'ready', mic: mode });
  if (mode === 'voice' && prep.state !== 'ok' && prep.state !== 'checking') micCheck();
  render();
}
const MODE_BADGE = { voice: '🎤 声', text: '⌨ 文字', lever: '🕹 レバー' };
function seatMode(i) {
  if (S.mode === 'local') return inMode();
  if (i === S.room?.you) return inMode();
  return S.room?.seats?.[i]?.ready || '';
}
function modeBadge(i) { const m = seatMode(i); return m ? `<span class="kmode">${MODE_BADGE[m] || ''}</span>` : ''; }
function inModeSeg() {
  const m = inMode();
  return `<div class="inseg">${[['voice', '🎤 声'], ['text', '⌨ 文字'], ['lever', '🕹 レバー']].map(([id, label]) => `<button data-inmode="${id}" class="${m === id ? 'on' : ''}">${label}</button>`).join('')}</div>`;
}

// マイクの準備: 1行の状態と2つのボタン。説明は「失敗したとき・ためしているとき」だけ広げる
function micPanel() {
  const label = UI === 'clock' ? { none: 'まだ準備していません', checking: 'たしかめています…', ok: '声で答える', text: '文字で答える', lever: 'レバーで答える', error: '声が使えません' }[prep.state] : { none: '未準備', checking: '準備中…', ok: '✓ 声で答える', text: '⌨ 文字で答える', lever: '🕹 レバーで答える', error: '✕ 声が使えません' }[prep.state];
  const open = prep.state === 'error' || prep.state === 'checking' || prep.heard;
  return `<div class="card micprep ${prep.state}">
    <div class="mp-head"><span class="lbl">${UI === 'clock' ? ICON.mic + ' 声の準備' : '🎤 マイク'}</span><span class="mp-state">${label}</span>
      <span class="mp-acts"><button class="chip ${prep.state === 'ok' ? 'on' : ''}" data-mic-check ${prep.state === 'checking' ? 'disabled' : ''}>${prep.state === 'ok' ? 'もう一度ためす' : 'マイクを準備'}</button><button class="chip ${prep.state === 'text' ? 'on' : ''}" data-mic-text>⌨ 文字で</button><button class="chip ${prep.state === 'lever' ? 'on' : ''}" data-mic-lever>🕹 レバーで</button></span></div>
    ${hq.ok && prep.state === 'ok' ? `<p class="mp-hq"><button class="chip ${hq.want ? 'on' : ''}" data-hq>✨ 高精度の聞き取り ${hq.want ? 'ON' : 'OFF'}</button> <small>答えの一覧を知っている聞き取り(使えないときは自動でふつうに戻る)</small></p>` : ''}
    ${open && prep.heard ? `<p class="mp-heard">聞こえた言葉: 「${esc(prep.heard)}」</p>` : ''}
    ${open && prep.msg ? `<p class="mp-msg">${esc(prep.msg)}</p>` : ''}
    ${prep.diag && prep.state === 'error' ? `<details class="mp-diag"><summary>くわしい情報(うまくいかないとき)</summary><ul><li>ブラウザ: ${esc(prep.diag.ua)} ${esc(prep.diag.os)}</li><li>https: ${prep.diag.secure ? 'はい' : 'いいえ'} / 声の聞き取り: ${prep.diag.speech ? 'あり' : 'なし'} / マイクの機能: ${prep.diag.media ? 'あり' : 'なし'}</li><li>マイクの許可: ${esc(prep.diag.perm)} / エラー: ${esc(prep.diag.err || '-')}</li></ul></details>` : ''}
  </div>`;
}

// ---- 画面の状態 ----
const S = {
  screen: 'home', // home / pick / lobby / play
  mode: 'local', // local / online
  genre: store.get('kif.genre', 'animal'),
  timeMs: Number(store.get('kif.time', 60000)),
  play: store.get('kif.play', 'versus'),
  timeCoop: Number(store.get('kif.timecoop', 180000)),
  qmode: store.get('kif.qmode', 'text'),
  face: store.get('kif.face', 'side'), // 画面の向き(ローカルのみ): side=ならんで見る / face=はさんで対面
  names: [store.get('kif.name1', 'プレイヤー1'), store.get('kif.name2', 'プレイヤー2')],
  name: store.get('kif.name', ''),
  local: null, // ローカルの試合
  room: null, // オンラインの部屋(サーバーの room メッセージ)
  got: 0, // room を受けとった時刻(この端末)
  heard: '', // いま聞き取っている文(自分 or 相手)
  qHeard: [], qInterim: '', qWrongs: 0, qTyped: false, // 失敗の記録用(いまの問題で聞き取れた言葉)
  flash: null, // 正解・不正解の知らせ
  lastSeq: 0,
  typing: false,
  sheet: false, // ジャンルの選択パネルを開いているか
  sheetEmpty: false, // オンラインで全消しした直後の未選択状態(サーバーは空を受け付けないので端末側で持つ)
  quickWait: false, // クイックマッチの相手を探しているか
};
if (S.genre !== RANDOM && !genresOf(S.genre).length) S.genre = 'animal'; // 全消しのまま再読み込みされた等で空が残っていたら戻す

// ---- オンライン ----
const net = {
  ws: null, offset: 0, want: null, retry: 0,
  connect() {
    if (this.ws && this.ws.readyState <= 1) return;
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    this.ws = ws;
    ws.onopen = () => {
      this.retry = 0;
      this.ping();
      if (this.want) this.send(this.want);
      else if (S.room) this.send({ t: 'join', code: S.room.code, name: S.name });
    };
    ws.onmessage = (e) => onServer(JSON.parse(e.data));
    ws.onclose = () => {
      if (S.mode !== 'online' || S.screen === 'home') return;
      // つなぎ直す(自分で出ない限り、席は残っている)
      setTimeout(() => this.connect(), Math.min(4000, 500 * 2 ** this.retry++));
      render();
    };
  },
  send(m) {
    if (this.ws?.readyState === 1) this.ws.send(JSON.stringify({ pid, ...m }));
  },
  ping() { this.send({ t: 'ping', c: Date.now() }) },
  close() { this.want = null; const ws = this.ws; this.ws = null; try { ws?.close() } catch { /* */ } },
  // サーバーの時刻に合わせたいまの時刻
  now() { return Date.now() + this.offset },
};
setInterval(() => net.ping(), 5000);
// 画面に戻った・ネットが戻ったら、すぐつなぎ直す(スマホは裏に回すと切れることがある)
const rejoinNow = () => { if (S.mode === 'online' && S.room && !(net.ws && net.ws.readyState <= 1)) { net.retry = 0; net.connect() } };
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') rejoinNow() });
window.addEventListener('online', rejoinNow);

function onServer(m) {
  if (m.t === 'pong') {
    const rtt = Date.now() - m.c;
    if (rtt < 2000) net.offset = m.now + rtt / 2 - Date.now();
    return;
  }
  if (m.t === 'queued') { S.quickWait = true; render(); return }
  if (m.t === 'error' && /見つかりません/.test(m.text)) store.set('kif.lastRoom', '');
  if (m.t === 'error') { if (S.quickWait) { S.quickWait = false; render() } toast(m.text); return }
  if (m.t === 'heard') { S.heard = m.text; render(); return }
  if (m.t === 'room') {
    net.want = null;
    S.quickWait = false;
    S.room = m;
    S.got = Date.now();
    if (S.screen !== 'play' && m.match) S.screen = 'play';
    if (!m.match && S.screen === 'play') S.screen = 'lobby';
    if (S.screen === 'home' || S.screen === 'pick') S.screen = 'lobby';
    history.replaceState(null, '', `?room=${m.code}`);
    // アプリを閉じても「部屋に戻る」で戻れるように覚えておく(自分で出たら消す)
    store.set('kif.lastRoom', JSON.stringify({ code: m.code, at: Date.now() }));
    // 部屋に入った・つなぎ直したら、マイクの準備の状態を伝える
    const mine = m.seats[m.you];
    const want = S.inMode || (prep.state === 'ok' ? 'voice' : prep.state === 'text' ? 'text' : prep.state === 'lever' ? 'lever' : '');
    if (mine && mine.ready !== want) net.send({ t: 'ready', mic: want });
    if (m.match) react(m.match, m.you);
    render();
  }
}

// ---- 試合の出来事に合わせて音・知らせ・マイク ----
function react(v, me) {
  const e = v.last;
  if (e && e.seq !== S.lastSeq) {
    S.lastSeq = e.seq;
    if (e.kind === 'correct') { beep('ok'); const l = v.log?.at(-1); S.flash = { ok: true, text: `◯ 正解: ${e.item.name}`, sub: e.said !== e.item.name ? `「${e.said}」` : '', at: Date.now(), by: e.by, ms: l && l.result === 'correct' ? l.ms : null }; S.heard = '' }
    else if (e.kind === 'wrong') { beep('ng'); S.flash = { ok: false, text: '✕ ちがう', sub: `「${e.said}」`, at: Date.now() } }
    else if (e.kind === 'repeat') { beep('ng'); S.flash = { ok: false, text: '✕ さっきも言った', sub: `「${e.said}」`, at: Date.now() } }
    else if (e.kind === 'pass') { beep('pass'); S.flash = { ok: false, text: `パス −${v.o.passPenaltyMs / 1000}秒`, sub: `答え: ${e.item.name}`, at: Date.now() }; S.heard = '' }
    else if (e.kind === 'timeout') { beep('pass'); S.flash = { ok: false, text: '時間切れ → 次の問題', sub: `答え: ${e.item.name}`, at: Date.now() }; S.heard = '' }
    else if (e.kind === 'lever') beep('tick');
    else if (e.kind === 'lever-miss') { beep('ng'); S.flash = { ok: false, text: v.o.leverMissMs ? `✕ ちがう −${v.o.leverMissMs / 1000}秒` : '✕ ちがう', sub: `「${e.ch}」`, at: Date.now() } }
    else if (e.kind === 'out') { beep('pass'); S.flash = { ok: false, text: `💥 ${v.players[e.by]?.name || ''} 脱落`, sub: '', at: Date.now() } }
    else if (e.kind === 'begin') beep('go');
    // 聞き取りの失敗の記録: パス・時間切れ、または間違えたあとの正解。答えた人の端末だけが送る
    if (e.kind === 'wrong' || e.kind === 'repeat') S.qWrongs++;
    if ((e.kind === 'pass' || e.kind === 'timeout' || (e.kind === 'correct' && S.qWrongs > 0)) && e.item && (me === -2 || e.by === me)) logMiss(e.kind, e.item, v);
    if (e.kind === 'begin') hq.failed = false;
    if (e.kind === 'correct' || e.kind === 'pass' || e.kind === 'timeout' || e.kind === 'begin') { S.qHeard = []; S.qInterim = ''; S.qWrongs = 0; S.qTyped = false }
    // 続けての正解(試合中の記録は最後の数件だけなので、出来事ごとに数える)
    S.streaks ||= [0, 0];
    if (e.kind === 'begin' || e.kind === 'countdown') S.streaks = [0, 0];
    else if (e.kind === 'correct') S.streaks[e.by]++;
    else if (e.kind === 'pass' || e.kind === 'timeout') S.streaks[e.by] = 0;
    if (UI === 'clock' && (e.kind === 'correct' || e.kind === 'pass' || e.kind === 'timeout')) { beep('clack'); try { navigator.vibrate?.(28) } catch { /* 震えない端末もある */ } }
    else if (e.kind === 'over') { beep('end'); S.heard = '' }
  }
  // 問題が変わったら(正解・パス・時間切れ・はじめ)聞き直す。前の問題の言葉が次の問題の答えにならないように
  if (v.asked !== mic.qn) mic.reset(v.asked);
  // 「文字で答える」を選んだ人・試合中にマイクが使えなくなった人は、文字の欄を出す
  if (mic.state === 'denied' && inMode() === 'voice') { S.inMode = 'text'; S.typing = true; }
  // マイクは試合中ずっと聞く(番が来るたびにつけ直すと、言い始めが切れる)。相手の番に聞こえた言葉は送らない
  const listen = v.phase === 'play' && (me === -2 || me >= 0) && inMode() === 'voice';
  if (listen && !mic.on) mic.start();
  if (!listen && mic.on) mic.stop();
  if (mic.on && mic.engine === 'hq') hq.sync();
}

function logMiss(result, item, v) {
  const heard = [...S.qHeard];
  if (S.qInterim && !heard.includes(S.qInterim)) heard.push(S.qInterim);
  if (!heard.length && result !== 'correct') return; // 何も言っていないパスは記録しない
  const body = { result, id: item.id, name: item.name, genre: item.genre || (genresOf(v.genre)[0] ?? ''), heard, wrongs: S.qWrongs, typed: S.qTyped, mode: S.mode, drops: mic.drops, gapMs: mic.gapMs + (mic.endAt ? Date.now() - mic.endAt : 0), android: /Android/.test(navigator.userAgent), engine: mic.engine };
  fetch('/api/miss', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), keepalive: true }).catch(() => {});
}

mic.onText = async (alts, final, qn) => {
  const c = current();
  // 前の問題のときに言い始めた言葉は使わない
  if (!c || (qn !== undefined && qn !== c.v.asked)) return;
  // オンラインの対戦で相手の番のときは、聞こえても使わない(協力はどちらも答えてよい)
  if (c.me >= 0 && !c.v.coop && (c.v.teamMode ? c.me % 2 !== c.v.turn : c.v.turn !== c.me)) return;
  S.heard = alts[0];
  // 失敗の記録用: この問題で聞き取れた言葉(確定した候補ぜんぶと、いちばん新しい途中の文)
  if (final) for (const a of alts) if (!S.qHeard.includes(a)) S.qHeard.push(a);
  S.qInterim = alts[0];
  if (S.mode === 'local' && S.local) {
    const m = S.local;
    // 聞き取りの候補(言い間違いの別候補)のどれかが正解なら正解。文字でだめなら読み(サーバーに聞く)でも比べる
    let e = null;
    for (const a of alts) { e = answer(m, m.turn, a, false, performance.now()); if (e) break }
    if (!e) {
      const asked = m.asked;
      const readings = await fetch('/api/yomi?' + alts.map((a) => 't=' + encodeURIComponent(a)).join('&')).then((r) => r.json()).catch(() => []);
      if (m.asked !== asked) return; // 待っている間に次の問題になった
      for (const r of readings) { if (r && (e = answer(m, m.turn, r, false, performance.now()))) break }
    }
    if (!e && final) e = answer(m, m.turn, alts[0], true, performance.now());
    if (e) react(view(m, performance.now()), -2);
  } else if (S.room?.match) {
    const n = c.v.asked;
    for (const a of alts) net.send({ t: 'answer', text: a, final: false, n });
    if (final) net.send({ t: 'answer', text: alts[0], final: true, n });
    net.send({ t: 'heard', text: alts[0] });
  }
  render();
};

function sendTyped(text) {
  if (!text.trim()) return;
  S.qTyped = true;
  if (S.mode === 'local' && S.local) {
    const now = performance.now();
    const e = answer(S.local, S.local.turn, text, true, now);
    if (e) react(view(S.local, now), -2);
  } else net.send({ t: 'answer', text, final: true, n: S.room?.match?.asked });
}

// レバー入力: 8方向に 正解の文字+ダミー7つ。倒して離す(またはタップ)で1文字選ぶ
const LEVER_DIRS = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];
const SMALL_KANA = 'ぁぃぅぇぉっゃゅょゎ';
const fmtKana = (ch) => (SMALL_KANA.includes(ch) ? `<span class="sm">${esc(ch)}</span>` : esc(ch));
function leverPad(v) {
  const lv = v.question?.lever;
  if (!lv) return '';
  const got = [...lv.got].map((c) => `<b>${fmtKana(c)}</b>`).join('') + '<span class="lever-rest">' + '・'.repeat(Math.max(0, lv.len - lv.pos)) + '</span>';
  return `<div class="lever">
    <div class="lever-got">${got}</div>
    <div class="lever-pad">${lv.set.map((c, i) => `<button type="button" class="lever-k" data-lever="${esc(c)}" style="left:${50 + LEVER_DIRS[i][0] * 37}%;top:${50 + LEVER_DIRS[i][1] * 37}%">${fmtKana(c)}</button>`).join('')}<div class="lever-c"></div></div>
  </div>`;
}

function doLeverPick(ch) {
  if (S.mode === 'local' && S.local) {
    const now = performance.now();
    const e = leverPick(S.local, S.local.turn, ch, now);
    if (e) react(view(S.local, now), -2);
  } else net.send({ t: 'lever', ch });
  render();
}

function doPass() {
  if (S.mode === 'local' && S.local) {
    const now = performance.now();
    if (pass(S.local, S.local.turn, now)) react(view(S.local, now), -2);
  } else net.send({ t: 'pass' });
  render();
}

// ---- 毎フレーム: 時計を進めて描く ----
function frame() {
  if (S.screen === 'play') {
    if (S.mode === 'local' && S.local) {
      const now = performance.now();
      const e = tick(S.local, now);
      if (e) react(view(S.local, now), -2);
    }
    paintClocks();
  }
  requestAnimationFrame(frame);
}

// いまの試合の様子(オンラインはサーバーから届いた分を、届いてからの時間だけ進める)
function current() {
  if (S.mode === 'local') return S.local && { v: view(S.local, performance.now()), me: -2 };
  const r = S.room;
  if (!r?.match) return null;
  const v = structuredClone(r.match);
  const dt = Math.max(0, net.now() - r.now);
  // レバーの入力中で時計が止まっているとき(frozen)は減らさない
  if (v.phase === 'play' && !v.frozen) { if (v.coop) { const c = Math.max(0, v.players[0].clock - dt); v.players[0].clock = c; v.players[1].clock = c } else if (v.teamMode) { v.teamClocks[v.turn] = Math.max(0, v.teamClocks[v.turn] - dt); v.players.forEach((p, i) => { p.clock = v.teamClocks[i % 2] }) } else v.players[v.turn].clock = Math.max(0, v.players[v.turn].clock - dt); v.qLeft = Math.max(0, v.qLeft - dt) }
  if (v.phase === 'countdown') v.startIn = Math.max(0, v.startIn - dt);
  return { v, me: r.you };
}

let lastTickSec = -1;
function paintClocks() {
  const c = current();
  if (!c) return;
  const { v } = c;
  v.players.forEach((p, i) => {
    const el = document.querySelector(`[data-clock="${i}"]`);
    if (el) { if (UI === 'clock') { const s = Math.max(0, Math.ceil(p.clock / 100) / 10); el.innerHTML = `${Math.floor(s)}<small>.${Math.round((s % 1) * 10) % 10}</small>` } else el.textContent = fmt(p.clock) }
    const bar = document.querySelector(`[data-bar="${i}"]`);
    if (bar) bar.style.width = `${(100 * p.clock) / v.o.timeMs}%`;
    const panel = document.querySelector(`[data-panel="${i}"]`);
    panel?.classList.toggle('low', p.clock < 10000 && v.phase === 'play' && v.turn === i);
  });
  // 対局時計の版: お題の場所も、残り10秒で赤く(描き直しを待たずに毎コマ)
  document.querySelector('.kstage')?.classList.toggle('low', v.phase === 'play' && v.players[v.turn].clock < 10000);
  const q = document.querySelector('[data-qbar]');
  if (q) q.style.width = `${(100 * v.qLeft) / v.o.questionTimeoutMs}%`;
  const cd = document.querySelector('[data-count]');
  if (cd) cd.textContent = String(Math.max(1, Math.ceil(v.startIn / 1000)));
  // 自分の持ち時間が10秒を切ったら1秒ごとに音
  const mine = c.me === -2 ? v.turn : c.me;
  if (v.phase === 'play' && (v.teamMode ? c.me >= 0 && c.me % 2 === v.turn : v.turn === mine)) {
    const sec = Math.ceil(v.players[mine].clock / 1000);
    if (sec <= 10 && sec !== lastTickSec) { lastTickSec = sec; beep('tick') }
  }
  if (S.flash && Date.now() - S.flash.at > 1600) { S.flash = null; render() }
}

// ---- 描く ----
function render() {
  const fn = UI === 'clock' ? { home: homeViewClock, pick: pickView, lobby: lobbyView, play: playViewClock }[S.screen] : { home: homeView, pick: pickView, lobby: lobbyView, play: playView }[S.screen];
  document.body.classList.toggle('ui-clock', UI === 'clock');
  // 文字で答えている途中なら、入力中の文字とカーソルを残す
  const typing = document.activeElement?.matches('[data-answer]') ? document.activeElement.value : null;
  // ジャンルの選択パネルを開いているときは、さがす欄の文字とスクロール位置を残す
  const sheetTop = $app.querySelector('.sheet-body')?.scrollTop;
  const gq = $app.querySelector('[data-gsearch]')?.value || '';
  const gfocus = document.activeElement?.matches('[data-gsearch]');
  // 画面が切りかわったときだけフェードする(描き直しのたびにやると、ちらついて薄く見える)
  const entering = $app.dataset.screen !== S.screen;
  $app.innerHTML = UI === 'clock' ? deEmoji(fn()) : fn();
  if (entering) $app.firstElementChild?.classList.add('enter');
  if (typing !== null) { const i = $app.querySelector('[data-answer]'); if (i) { i.value = typing; i.focus() } }
  const sb = $app.querySelector('.sheet-body');
  if (sb) { if (sheetTop) sb.scrollTop = sheetTop; const gs = $app.querySelector('[data-gsearch]'); gs.value = gq; if (gq) applyGenreSearch(gq); if (gfocus) gs.focus() }
  document.body.classList.toggle('sheet-open', !!sb);
  $app.dataset.screen = S.screen;
  bind();
  if (S.screen === 'play') paintClocks();
}

// 前にいた部屋(2時間以内)。切れたりアプリを閉じたりしても、ここから戻れる
function lastRoom() {
  try { const r = JSON.parse(store.get('kif.lastRoom', '') || 'null'); return r && Date.now() - r.at < 2 * 3600 * 1000 ? r.code : '' } catch { return '' }
}
function homeView() {
  return `<section class="home">
    <h1 class="logo">KNOW IT<br>FAST.</h1>
    <p class="tag">知っているなら、即答しろ。<br><small>思い出す速さが、勝敗を決める。</small></p>
    <div class="home-actions">
      <button class="big" data-go="local">🎮 ローカル対戦<small>1台を2人で</small></button>
      <button class="big alt" data-go="online" style="display:none">📡 オンライン対戦<small>別々の端末で</small></button>
      ${lastRoom() ? `<button class="big alt" data-rejoin="${lastRoom()}">↩ 部屋に戻る<small>部屋 ${lastRoom()}</small></button>` : ''}
    </div>
    <details class="rules"><summary>あそびかた</summary>
      <ol><li>ジャンルをひとつ選ぶ。試合中はそのジャンルだけが出る</li><li>お題を見て、答えを<b>声で</b>言う(文字でも答えられる)</li><li>正解 → 相手の番。ちがう → そのまま続く。パスは −5秒</li><li>自分の番のあいだだけ、自分の持ち時間が減る。先に0になった方の負け</li><li>問題はだんだんマニアックになる</li></ol>
      ${mic.ok ? '' : '<p class="warn">この端末のブラウザは声の聞き取りに対応していません(Chrome がおすすめ)。文字で答えられます。</p>'}
    </details>
    <button class="chip uitry" data-ui="clock">対局時計の見た目にする</button>
  </section>`;
}

// ---- 設定(ローカル・オンラインの部屋で共通) ----
// 2026-11-13 本人「UIがあらためてダサい。雰囲気を壊さず快適な体験へ再構築」:
// 53ジャンルの札を設定画面に全部並べていたので、画面が長く、下の固定バーも詰まっていた。
// 設定は1画面に収め(出しかた・持ち時間は横1列の切りかえ、マイクは1行)、ジャンルは全画面の選択パネルで選ぶ
function segmented(attr, items, selected, disabled, cls = '') {
  return `<div class="seg ${cls}">${items.map(([v, label, sub]) => `<button class="${cls === 'modes' ? 'mode ' : ''}${String(v) === String(selected) ? 'on' : ''}" data-${attr}="${v}" ${disabled ? 'disabled' : ''}><b>${label}</b>${sub ? `<small>${sub}</small>` : ''}</button>`).join('')}</div>`;
}

function rulesCard(setup, canEdit, online = false) {
  const coop = setup.play === 'coop';
  return `<div class="card rules-card">
    <div class="row"><span class="lbl">あそびかた</span>${segmented('play', online ? [['versus', '⚔️ 対戦', '勝ち負けを競う'], ['coop', '🤝 協力', '2人で何問解けるか'], ['royale', '👑 バトロワ', '最後の1人まで'], ['team', '🚩 チーム戦', '2対2・時計は共有']] : [['versus', '⚔️ 対戦', '勝ち負けを競う'], ['coop', '🤝 協力', '2人で何問解けるか']], setup.play || 'versus', !canEdit)}</div>
    <div class="row"><span class="lbl">出しかた</span>${segmented('mode', MODES.map(([id, label, sub]) => [id, label, sub]), setup.mode, !canEdit, 'modes')}</div>
    <div class="row"><span class="lbl">持ち時間<small>${coop ? '(2人で)' : setup.play === 'team' ? '(チームで)' : setup.play === 'royale' ? '(ひとり・脱落式)' : '(ひとり)'}</small></span>${segmented('time', (coop ? COOP_TIMES : TIMES).map((t) => [t, `${t / 1000}`, '秒']), setup.timeMs, !canEdit, 'times')}</div>
    ${coop ? '<p class="note">協力モード: 時計は2人で1つ。どちらの答えでもOKで、パスは無料です</p>' : setup.play === 'royale' ? '<p class="note">バトルロイヤル: 2〜4人。順番に答えて、時計が尽きた人から脱落します。パスでも次の人へ進みます</p>' : setup.play === 'team' ? '<p class="note">チーム戦: 2対2。入った順で交互にチーム分け、時計はチームで1つ。チームの番なら誰が答えてもOKです</p>' : ''}
  </div>`;
}

function genreCard(key, mode, canEdit) {
  const n = mode === 'image' ? imageCount(key) : textItemsOf(key).length;
  const many = key === RANDOM || genresOf(key).length > 1;
  return `<button class="card gcard" ${canEdit ? 'data-open-genres' : 'disabled'}>
    <span class="lbl">ジャンル</span>
    <span class="picked">${keepEmoji(genreLabel(key))}</span>
    <span class="gsub">${n}問${many ? '・選んだ中からランダムに出る' : ''}</span>
    ${canEdit ? '<span class="gopen">変更 ›</span>' : ''}
  </button>`;
}

// 全画面のジャンル選び: さがす欄・グループの見出し・いくつでも選べる札
function genreSheet(key, mode) {
  const cell = (g) => {
    const n = mode === 'image' ? imageCount(g.id) : textItemsOf(g.id).length;
    const off = mode === 'image' && n < 10;
    const on = key === RANDOM ? g.id === RANDOM : genresOf(key).includes(g.id);
    return `<button class="genre ${g.diff ? `d${g.diff}` : ''} ${on ? 'on' : ''}" data-genre="${g.id}" data-gname="${esc(g.name + g.group)}" ${off ? 'disabled' : ''}><span class="gi">${keepEmoji(g.icon)}</span><b>${esc(g.name)}${g.fresh ? ' <span class="newb">NEW</span>' : ''}</b><small>${g.diff ? '<i class="dot"></i>' : ''}${off ? '画像なし' : `${n}問`}</small><i class="check">✓</i></button>`;
  };
  const groups = [];
  for (const g of GENRES) { const gr = groups.find((x) => x.name === g.group); if (gr) gr.items.push(g); else groups.push({ name: g.group, items: [g] }) }
  // 選択中はシート上部に固定表示し、ここから直接外せる(探し直さなくてよい)
  const selIds = key === RANDOM ? [RANDOM] : genresOf(key);
  const none = key !== RANDOM && selIds.length === 0;
  const chips = none ? `<span class="sh-none">なし — 下からジャンルを選んでね</span>` : selIds.map((id) => id === RANDOM
    ? `<span class="selchip fixed">${keepEmoji('🎲')} ランダム</span>`
    : `<button class="selchip" data-ungenre="${id}" aria-label="${esc(genreOf(id).name)}を外す">${keepEmoji(genreOf(id).icon)} ${esc(genreOf(id).name)}<i class="x">×</i></button>`).join('');
  return `<div class="sheet ${S.sheetEnter ? 'enter' : ''}" role="dialog" aria-label="ジャンルを選ぶ">
    <div class="sheet-head">
      <div class="sh-title"><b>ジャンルを選ぶ</b><small>いくつでも選べる。2つ以上はその中からランダム</small></div>
      <button class="big sh-done" data-sheet-close ${none ? 'disabled' : ''}>決定</button>
    </div>
    <div class="sh-tools"><input data-gsearch placeholder="ジャンルをさがす(例: 歴史、ポケモン)" autocomplete="off"></div>
    <div class="sh-modes"><span class="sh-sel-lbl">出しかた</span>${segmented('mode', MODES.map(([id, label]) => [id, label]), mode, false)}</div>
    <div class="sh-selected"><span class="sh-sel-lbl">選択中</span>${chips}${none ? '' : '<button class="selclear" data-clear-genres>全消し</button>'}</div>
    <p class="dlegend">難易度 <span class="d1"><i class="dot"></i>やさしい</span><span class="d2"><i class="dot"></i>ふつう</span><span class="d3"><i class="dot"></i>むずかしい</span><span class="d4"><i class="dot"></i>げきむず</span></p>
    <div class="sheet-body"><div class="genres">${groups.map((gr) => `<div class="ghead">${esc(gr.name)}</div>${gr.items.map(cell).join('')}`).join('')}</div></div>
  </div>`;
}

function applyGenreSearch(q) {
  const w = q.trim().toLowerCase();
  const cells = [...$app.querySelectorAll('.sheet .genre')];
  for (const c of cells) c.hidden = !!w && !c.dataset.gname.toLowerCase().includes(w);
  for (const h of $app.querySelectorAll('.sheet .ghead')) {
    let el = h.nextElementSibling, any = false;
    while (el && !el.classList.contains('ghead')) { if (!el.hidden) any = true; el = el.nextElementSibling }
    h.hidden = !any;
  }
}

function pickView() {
  const ready = prepReady();
  return `<section class="setup">
    <header class="top"><button class="back" data-go="home">← もどる</button><h2>${S.play === 'coop' ? 'ローカル協力' : 'ローカル対戦'}</h2></header>
    <div class="card players names">
      <label class="p0"><span>先に答える人</span><input data-name="0" value="${esc(S.names[0])}" maxlength="12"></label>
      <label class="p1"><span>あとに答える人</span><input data-name="1" value="${esc(S.names[1])}" maxlength="12"></label>
    </div>
    ${genreCard(S.genre, S.qmode, true)}
    ${rulesCard({ mode: S.qmode, timeMs: S.play === 'coop' ? S.timeCoop : S.timeMs, play: S.play }, true)}
    <div class="card rules-card"><div class="row"><span class="lbl">画面の向き</span>${segmented('face', [['side', '📱 ならんで見る', '2人とも同じ向き'], ['face', '🔄 はさんで対面', '相手側は逆向きに表示']], S.face, false, 'faces')}</div></div>
    ${micPanel()}
    <div class="startbar"><button class="big start" data-start ${ready ? '' : 'disabled'}>${ready ? 'はじめる' : 'マイクを準備するか「文字で」を選んでください'}</button></div>
    ${S.sheet ? genreSheet(S.genre, S.qmode) : ''}
  </section>`;
}

function lobbyView() {
  const r = S.room;
  if (!r) {
    return `<section class="setup">
      <header class="top"><button class="back" data-go="home">← もどる</button><h2>オンライン対戦</h2></header>
      <div class="card entry">
        <label class="field">名前<input data-myname value="${esc(S.name)}" maxlength="12" placeholder="名前"></label>
        ${S.quickWait ? `<p class="note">⚡ クイックマッチ: 対戦相手を探しています…</p>
        <button class="big alt" data-quick-cancel>やめる</button>` : `<button class="big" data-quick>⚡ クイックマッチ<small>待っている人と自動で対戦</small></button>
        <div class="or"><span>または 部屋を作る・コードで入る</span></div>
        <button class="big alt" data-create>部屋を作る</button>
        <div class="join"><input data-code maxlength="4" placeholder="ABCD" autocapitalize="characters"><button class="big alt" data-join>入る</button></div>`}
      </div>
      ${net.ws && net.ws.readyState !== 1 ? '<p class="warn">サーバーにつないでいます…</p>' : ''}
    </section>`;
  }
  const host = r.host;
  // 招待リンクは、外から入れるアドレスがあればそちら(Tailscale のアドレスで開いていても、友だちが入れるように)
  const link = `${publicUrl || location.origin}/?room=${r.code}`;
  const cap = r.setup.play === 'royale' || r.setup.play === 'team' ? 4 : 2;
  const need = r.setup.play === 'team' ? 4 : 2;
  const both = r.seats.length >= need && r.seats.every((s) => s.ready);
  const why = r.seats.length < need ? (r.setup.play === 'royale' ? 'あと1人いれば始められます' : r.setup.play === 'team' ? 'メンバーを待っています' : '相手を待っています') : !r.seats[r.you]?.ready ? 'マイクを準備するか「文字で」を選んでください' : !both ? (cap > 2 ? 'みんなの準備を待っています' : '相手のマイクの準備を待っています') : '';
  return `<section class="setup">
    <header class="top"><button class="back" data-leave>← 部屋を出る</button>
      <div class="code">部屋 <b>${r.code}</b></div>
      <div class="share"><button class="chip" data-copy="${esc(link)}">招待リンクをコピー</button>${navigator.share ? `<button class="chip" data-share="${esc(link)}">送る</button>` : ''}</div>
    </header>
    <div class="seats${cap > 2 ? ' multi' : ''}">${Array.from({ length: cap }, (_, i) => { const s = r.seats[i]; return `<div class="seat p${i % 2} ${r.you === i ? 'me' : ''}">${s ? `<b>${esc(s.name)}${r.you === i ? '<small>(あなた)</small>' : ''}</b>${s.online ? '' : '<small>切断中</small>'}<small class="rdy ${s.ready ? 'ok' : ''}">${s.ready === 'voice' ? '🎤 準備OK' : s.ready === 'text' ? '⌨ 文字で' : s.ready === 'lever' ? '🕹 レバーで' : 'マイク準備中'}</small>` : '<small>相手を待っています…</small>'}</div>` }).join(cap > 2 ? '' : '<span class="vs">VS</span>')}</div>
    ${r.you < 0 ? '<p class="note">観戦しています</p>' : micPanel()}
    ${genreCard(r.setup.genre, r.setup.mode, host)}
    ${rulesCard(r.setup, host, true)}
    ${host ? '' : '<p class="note">あそびかた・ジャンル・持ち時間は、部屋を作った人が決めます</p>'}
    <div class="startbar">${host ? `<button class="big start" data-start ${both ? '' : 'disabled'}>${both ? 'はじめる' : why}</button>` : `<p class="sb-wait">${esc(why || '部屋を作った人が始めるのを待っています')}</p>`}</div>
    ${S.sheet && host ? genreSheet(S.sheetEmpty ? '' : r.setup.genre, r.setup.mode) : ''}
  </section>`;
}

// 「猫に□□ ― 意味」は、穴あきの文を大きく、意味を小さく
function clueHtml(clue) {
  const [head, meaning] = String(clue).split(' ― ');
  return meaning ? `<div class="clue phrase"><span>${esc(head).replace(/□/g, '<i class="blank">□</i>')}</span><small>${esc(meaning)}</small></div>` : `<div class="clue">${esc(clue)}</div>`;
}

function playView() {
  const c = current();
  if (!c) return '';
  if (c.v.royale || c.v.teamMode) return multiPlayView();
  const { v, me } = c;
  const label = genreLabel(v.genre);
  const local = me === -2;
  const face = local && S.face === 'face';
  const mine = local ? v.turn : me;
  const panel = (i) => {
    const p = v.players[i];
    const active = v.phase === 'play' && v.turn === i;
    const who = local ? '' : i === me ? '<small>あなた</small>' : '<small>相手</small>';
    return `<div class="panel p${i} ${active ? 'active' : ''} ${v.winner === i ? 'win' : ''}${face && i === top ? ' flip' : ''}" data-panel="${i}">
      <div class="pname">${esc(p.name)} ${who} ${modeBadge(i)}</div>
      <div class="clock" data-clock="${i}">${fmt(p.clock)}</div>
      <div class="cbar"><i data-bar="${i}"></i></div>
      <div class="pstat">${active ? '<b class="now">答える番</b> · ' : ''}正解 ${p.correct}${p.passes ? ` · パス ${p.passes}` : ''}</div>
    </div>`;
  };
  // 上が相手・下が自分(ローカルは 1人目が上)
  const top = local ? 0 : me === 0 ? 1 : 0;
  const bottom = 1 - top;
  let card = '', controls = '';
  if (v.phase === 'countdown') card = `<div class="qcard"><div class="qmain"><div class="count" data-count>3</div><p class="note">${esc(v.players[v.turn].name)} から</p></div></div>`;
  else if (v.phase === 'play') {
    const q = v.question;
    const myTurn = v.turn === mine;
    // いまどっちの番か: お題カードの頭に番の人の色の帯(矢印はその人の欄の向き)
    const arrow = v.turn === top ? (face ? '▼' : '▲') : '▼';
    const turnText = v.coop ? (local ? `${esc(v.players[v.turn].name)} の番` : myTurn ? 'あなたの番! 答えて' : `${esc(v.players[v.turn].name)} の番 · 答えてもOK`) : local ? `${esc(v.players[v.turn].name)} の番` : myTurn ? 'あなたの番! 答えて' : `相手(${esc(v.players[v.turn].name)})の番`;
    card = `<div class="qcard turn-p${v.turn}${face && v.turn === top ? ' flip' : ''}">
      <div class="turnbar p${v.turn} ${local || myTurn ? 'mine' : 'theirs'}"><span>${arrow}</span>${turnText}<span>${arrow}</span></div>
      <div class="qbar"><i data-qbar></i></div>
      <div class="qhead"><span class="lv lv${q.level}">Lv.${q.level}</span><span>${esc(LEVEL_NAME[q.level])}</span>${isMix(v.genre) ? `<span class="qgenre">${genreOf(q.genre).icon} ${esc(genreOf(q.genre).name)}</span>` : ''}<span class="qn">第${q.n}問</span></div>
      <div class="qmain">
        ${qBody(q)}
      </div>
      <div class="qfoot">
        ${S.flash ? `<div class="flash ${S.flash.ok ? 'ok' : 'ng'}">${esc(S.flash.text)} <small>${esc(S.flash.sub)}</small></div>` : `<div class="heard">${S.heard ? `「${esc(S.heard)}」` : (local || myTurn) && mic.ok && inMode() === 'voice' ? `<span class="mic ${mic.state}">${mic.state === 'denied' ? 'マイクが使えません' : `🎤 話して${mic.engine === 'hq' ? ' ✨' : ''}`}</span>` : '&nbsp;'}</div>`}
        ${v.wrong.length ? `<div class="wrongs">${v.wrong.map((w) => `<s>${esc(w)}</s>`).join('')}</div>` : ''}
      </div>
    </div>`;
    controls = local || myTurn || v.coop ? `<div class="controls${face && v.turn === top ? ' flip' : ''}">
        ${inMode() === 'lever' ? leverPad(v) : S.typing || !mic.ok ? '<form class="typed" data-typed><input data-answer placeholder="答えを入力" autocomplete="off" enterkeyhint="send"><button>送る</button></form>' : ''}
        <div class="acts"><button class="pass" data-pass>${v.coop ? 'パス <small>無料</small>' : `パス <small>−${v.o.passPenaltyMs / 1000}秒</small>`}</button>${inModeSeg()}</div>
      </div>` : `<div class="controls waiting">${esc(v.players[v.turn].name)} が考え中…</div>`;
  } else if (v.phase === 'over' && v.coop) {
    const total = v.team?.correct ?? v.players[0].correct + v.players[1].correct;
    const reason = v.reason === 'left' ? '(相手が抜けました)' : '';
    card = `<div class="qcard result"><div class="winner">🤝 合計 ${total} 問正解!</div><p class="note">${esc(label)} · ${coopTier(total)} · 最高 Lv.${v.level} · 全${v.asked}問 ${reason}</p>
      <ol class="log">${v.log.map((l) => `<li class="${l.result}"><span class="lv lv${l.item.level}">Lv.${l.item.level}</span><b>${esc(l.item.name)}</b><small>${esc(v.players[l.by]?.name || '2人')} · ${{ correct: `◯ ${(l.ms / 1000).toFixed(1)}秒`, pass: 'パス', timeout: '時間切れ', lost: '持ち時間切れ', timeup: '時間おわり' }[l.result]}</small><em>${esc(l.item.clue)}${(v.mode === 'image' || l.item.both) && l.item.credit ? `<br>画像: ${esc(l.item.credit)}` : ''}</em></li>`).join('')}</ol></div>`;
    controls = `<div class="controls acts"><button class="big" data-again>もう一度</button><button class="big alt" data-go="home">ホームへ</button></div>`;
  } else if (v.phase === 'over') {
    const w = v.players[v.winner];
    const reason = v.reason === 'left' ? '(相手が抜けました)' : '';
    card = `<div class="qcard result"><div class="winner">🏆 ${esc(w?.name || '')} の勝ち</div><p class="note">${esc(label)} · 最高 Lv.${v.level} · 全${v.asked}問 ${reason}</p>
      <ol class="log">${v.log.map((l) => `<li class="${l.result}"><span class="lv lv${l.item.level}">Lv.${l.item.level}</span><b>${esc(l.item.name)}</b><small>${esc(v.players[l.by].name)} · ${{ correct: `◯ ${(l.ms / 1000).toFixed(1)}秒`, pass: 'パス', timeout: '時間切れ', lost: '持ち時間切れ', timeup: '時間おわり' }[l.result]}</small><em>${esc(l.item.clue)}${(v.mode === 'image' || l.item.both) && l.item.credit ? `<br>画像: ${esc(l.item.credit)}` : ''}</em></li>`).join('')}</ol></div>`;
    controls = `<div class="controls acts"><button class="big" data-again>もう一度</button><button class="big alt" data-go="home">ホームへ</button></div>`;
  }
  return `<section class="play${face ? ' face' : ''}">
    <div class="bar"><span>${esc(label)}</span>${S.mode === 'online' ? `<span class="code">部屋 ${esc(S.room.code)}</span>` : '<button class="chip" data-quit>やめる</button>'}</div>
    ${panel(top)}
    ${card}
    ${controls}
    ${panel(bottom)}
  </section>`;
}

// 3人以上の画面(バトルロイヤル・チーム戦、オンライン専用): 全員の時計を上に並べ、お題と答える場所は下に固定
function multiPlayView() {
  const c = current();
  if (!c) return '';
  const { v, me } = c;
  const label = genreLabel(v.genre);
  const teamName = (t) => (t === 0 ? 'Aチーム' : 'Bチーム');
  const tiles = v.players.map((p, i) => {
    const active = v.phase === 'play' && (v.teamMode ? v.turn === p.team : v.turn === i);
    return `<div class="mtile ${v.teamMode ? `tm${p.team}` : `p${i % 2}`} ${active ? 'active' : ''} ${p.out ? 'out' : ''} ${me === i ? 'me' : ''}">
      <div class="mt-name">${esc(p.name)}${me === i ? '<small>(あなた)</small>' : ''}${v.teamMode ? `<small class="mt-team">${teamName(p.team)}</small>` : ''} ${modeBadge(i)}</div>
      <div class="mt-clock" data-clock="${i}">${fmt(p.clock)}</div>
      <div class="cbar"><i data-bar="${i}"></i></div>
      <div class="mt-stat">${p.out ? '脱落' : `正解 ${p.correct}`}</div>
    </div>`;
  }).join('');
  const head = `<div class="bar"><span>${esc(label)}${v.royale ? ' · 👑 バトルロイヤル' : ' · 🚩 チーム戦'}</span><span class="code">部屋 ${esc(S.room.code)}</span></div>
    <div class="mtiles">${tiles}</div>`;
  if (v.phase === 'countdown') return `<section class="play multi">${head}<div class="qcard"><div class="qmain"><div class="count" data-count>3</div><p class="note">${v.teamMode ? `${teamName(v.turn)}から` : `${esc(v.players[v.turn].name)} から`}</p></div></div></section>`;
  if (v.phase === 'over') {
    let result = '';
    if (v.royale) {
      const outs = v.log.filter((l) => l.result === 'out').map((l) => l.by);
      const rank = [v.winner, ...outs.reverse(), ...v.players.map((p, i) => i).filter((i) => i !== v.winner && !outs.includes(i))];
      result = `<div class="winner">🏆 ${esc(v.players[v.winner]?.name || '')} の勝ち</div>
        <ol class="mrank">${rank.map((i, r) => `<li><b>${r + 1}位</b> ${esc(v.players[i].name)} <small>正解 ${v.players[i].correct}</small></li>`).join('')}</ol>`;
    } else {
      result = `<div class="winner">🏆 ${teamName(v.winnerTeam)} の勝ち</div>
        <p class="note">Aチーム 正解 ${v.teamCorrect?.[0] ?? 0} · Bチーム 正解 ${v.teamCorrect?.[1] ?? 0}</p>
        <ol class="mrank">${v.players.map((p, i) => `<li><b>${teamName(p.team)}</b> ${esc(p.name)} <small>正解 ${p.correct}</small></li>`).join('')}</ol>`;
    }
    return `<section class="play multi">${head}<div class="qcard result">${result}
      <ol class="log">${v.log.map((l) => `<li class="${l.result}"><span class="lv lv${l.item.level}">Lv.${l.item.level}</span><b>${esc(l.item.name)}</b><small>${esc(v.players[l.by]?.name || '')} · ${{ correct: `◯ ${((l.ms || 0) / 1000).toFixed(1)}秒`, pass: 'パス', timeout: '時間切れ', lost: '持ち時間切れ', out: '脱落', timeup: '時間おわり' }[l.result] || l.result}</small><em>${esc(l.item.clue)}</em></li>`).join('')}</ol></div>
      <div class="controls acts"><button class="big" data-again>もう一度</button><button class="big alt" data-go="home">ホームへ</button></div></section>`;
  }
  const q = v.question;
  const canMe = me >= 0 && (v.teamMode ? me % 2 === v.turn : v.turn === me && !v.players[me].out);
  const turnText = v.teamMode ? (canMe ? 'あなたのチームの番! 答えて' : `${teamName(v.turn)} の番`) : canMe ? 'あなたの番! 答えて' : `${esc(v.players[v.turn].name)} の番`;
  const card = `<div class="qcard">
      <div class="turnbar ${canMe ? 'mine' : 'theirs'}"><span>${turnText}</span></div>
      <div class="qbar"><i data-qbar></i></div>
      <div class="qhead"><span class="lv lv${q.level}">Lv.${q.level}</span><span>${esc(LEVEL_NAME[q.level])}</span>${isMix(v.genre) ? `<span class="qgenre">${genreOf(q.genre).icon} ${esc(genreOf(q.genre).name)}</span>` : ''}<span class="qn">第${q.n}問</span></div>
      <div class="qmain">
        ${qBody(q)}
      </div>
      <div class="qfoot">
        ${S.flash ? `<div class="flash ${S.flash.ok ? 'ok' : 'ng'}">${esc(S.flash.text)} <small>${esc(S.flash.sub)}</small></div>` : `<div class="heard">${S.heard ? `「${esc(S.heard)}」` : canMe && mic.ok && inMode() === 'voice' ? `<span class="mic ${mic.state}">🎤 話して${mic.engine === 'hq' ? ' ✨' : ''}</span>` : '&nbsp;'}</div>`}
        ${v.wrong.length ? `<div class="wrongs">${v.wrong.map((w) => `<s>${esc(w)}</s>`).join('')}</div>` : ''}
      </div>
    </div>`;
  const controls = canMe ? `<div class="controls">
        ${inMode() === 'lever' ? leverPad(v) : S.typing || !mic.ok ? '<form class="typed" data-typed><input data-answer placeholder="答えを入力" autocomplete="off" enterkeyhint="send"><button>送る</button></form>' : ''}
        <div class="acts"><button class="pass" data-pass>パス <small>−${v.o.passPenaltyMs / 1000}秒</small></button>${inModeSeg()}</div>
      </div>` : `<div class="controls waiting">${me >= 0 && v.royale && v.players[me].out ? '脱落しました。観戦中…' : `${esc(v.teamMode ? teamName(v.turn) : v.players[v.turn].name)} が考え中…`}</div>`;
  return `<section class="play multi">${head}${card}${controls}</section>`;
}

// ==== 対局時計の版(UI === 'clock') ====
// 画面を2つに分け、答える番の側が広がってその人の色で光る。お題・答え・パスは番の側の中。
// 縦長は上下、横長は左右。はさんで対面は上(左)の人の側を逆さに。
function homeViewClock() {
  const ver = document.getElementById('ver')?.textContent || '';
  return `<section class="khome">
    <p class="kh-kicker">2人対戦・即答クイズ</p>
    <h1 class="klogo">KNOW IT<br>FAST<i>.</i></h1>
    <p class="ktag">知っているなら、即答しろ。</p>
    <div class="kh-acts">
      <button class="kbig" data-go="local"><span class="kn">01</span><b>ローカル対戦</b><small>1台を2人で</small></button>
      <button class="kbig" data-go="online" style="display:none"><span class="kn">02</span><b>オンライン対戦</b><small>別々の端末で</small></button>
      ${lastRoom() ? `<button class="kbig" data-rejoin="${lastRoom()}"><span class="kn">↩</span><b>部屋に戻る</b><small>部屋 ${lastRoom()}</small></button>` : ''}
    </div>
    <details class="krules"><summary>あそびかた</summary>
      <ol><li>ジャンルを選ぶ。試合中はそのジャンルだけが出る</li><li>お題を見て、答えを<b>声で</b>言う(文字でも答えられる)</li><li>正解すると相手の番。ちがうときはそのまま続く。パスは −5秒</li><li>自分の番のあいだだけ、自分の持ち時間が減る。先に0になった方の負け</li><li>問題はだんだんマニアックになる</li></ol>
      ${mic.ok ? '' : '<p class="warn">この端末のブラウザは声の聞き取りに対応していません(Chrome がおすすめ)。文字で答えられます。</p>'}
      <p class="kver">版 ${esc(ver)}</p>
    </details>
    <div class="kui">見た目 <button class="on" data-ui="clock">対局時計</button><button data-ui="classic">いつもの</button></div>
  </section>`;
}

const speedWord = (ms) => (ms < 1500 ? '即答' : ms < 4000 ? '正解' : 'ねばり勝ち');
const secs = (ms) => (ms / 1000).toFixed(1);

function playViewClock() {
  const c = current();
  if (!c) return '';
  const { v, me } = c;
  if (v.royale || v.teamMode) return multiPlayView();
  if (v.phase === 'over') return resultViewClock(v, me);
  const local = me === -2;
  const face = local && S.face === 'face';
  const mine = local ? v.turn : me;
  // 上(左)が相手・下(右)が自分。ローカルは 1人目が上
  const top = local ? 0 : me === 0 ? 1 : 0;
  const order = [top, 1 - top];
  const recent = S.flash && Date.now() - S.flash.at < 1500;
  // 2026-11-21 本人「ならんで見るとき、問題の位置が変わるのが残念」:
  // はさんで対面のときだけ、お題が番の人の側へ動く(向きも変わる)。ならんで見る・オンラインは、お題を下の決まった場所に置き、上に時計を2つ並べる
  const moving = face;
  const half = (i) => {
    const p = v.players[i];
    const active = (v.phase === 'play' || v.phase === 'countdown') && v.turn === i;
    const who = local ? '' : i === me ? '<small>あなた</small>' : '<small>相手</small>';
    const st = S.streaks?.[i] || 0;
    const stamp = recent && S.flash.ok && S.flash.by === i && S.flash.ms != null
      ? `<div class="flash ok kstamp"><b>${speedWord(S.flash.ms)}</b>${secs(S.flash.ms)}<small>秒</small><em>${esc(S.flash.text.replace(/^◯ 正解: /, ''))}</em></div>` : '';
    return `<div class="khalf panel p${i} ${active ? 'active' : ''}${face && i === top ? ' flip' : ''}" data-panel="${i}">
      <div class="kinner">
        <div class="kwho"><i class="kdot"></i><span class="pname">${esc(p.name)} ${who}</span>${modeBadge(i)}${st >= 2 ? `<span class="kstreak">${st}連続</span>` : ''}<span class="kscore">正解 ${p.correct}${p.passes ? ` ・ パス ${p.passes}` : ''}</span></div>
        <div class="kclock"><span class="clock" data-clock="${i}"></span></div>
        <div class="cbar"><i data-bar="${i}"></i></div>
        ${active && moving ? questionClock(v, i, local || i === mine || v.coop, local) : ''}
        ${stamp}
      </div>
    </div>`;
  };
  if (!moving) {
    // 時計は左が先(ローカル)・自分(オンライン)
    const tiles = local ? [0, 1] : [me < 0 ? 0 : me, me < 0 ? 1 : 1 - me];
    const low = v.phase === 'play' && v.players[v.turn].clock < 10000;
    return `<section class="kplay kfixed">
      <div class="kclocks">${tiles.map(half).join('')}</div>
      <div class="kstage p${v.turn}${low ? ' low' : ''}">${questionClock(v, v.turn, local || v.turn === mine || v.coop, local)}</div>
      ${S.mode === 'online' ? `<span class="kroom">部屋 ${esc(S.room.code)}</span>` : `<button class="kquit" data-quit aria-label="やめる">${ICON.close}</button>`}
    </section>`;
  }
  return `<section class="kplay${face ? ' face' : ''}">
    <div class="kboard">${order.map(half).join('')}</div>
    ${S.mode === 'online' ? `<span class="kroom">部屋 ${esc(S.room.code)}</span>` : `<button class="kquit" data-quit aria-label="やめる">${ICON.close}</button>`}
  </section>`;
}

function questionClock(v, i, canAnswer, local) {
  if (v.phase === 'countdown') return `<div class="kq kcount"><div class="count" data-count>3</div><p>${esc(v.players[v.turn].name)} から</p></div>`;
  const q = v.question;
  const recent = S.flash && Date.now() - S.flash.at < 1600;
  const ng = recent && !S.flash.ok;
  const shake = ng && Date.now() - S.flash.at < 450;
  const genre = isMix(v.genre) ? `<span class="qgenre">${esc(genreOf(q.genre).name)}</span>` : `<span>${esc(genreLabel(v.genre))}</span>`;
  const listen = mic.ok && !S.typing;
  // 本人「パスボタンが押しづらい」: 答えの欄の下に、大きく横長に
  const answerRow = canAnswer ? `<div class="kans${shake ? ' shake' : ''}">
      ${inMode() === 'lever' ? leverPad(v) : S.typing || !mic.ok ? `<form class="typed" data-typed><input data-answer placeholder="答えを入力" autocomplete="off" enterkeyhint="send"><button>送る</button></form>`
        : `<div class="klisten ${mic.state}">${ICON.mic}<span class="wave"><i></i><i></i><i></i><i></i></span><span class="heard">${S.heard ? `「${esc(S.heard)}」` : mic.state === 'denied' ? 'マイクが使えません' : `話してください${mic.engine === 'hq' ? ' ✨' : ''}`}</span></div>`}
      <div class="kbtns"><button class="kpass" data-pass>パス<small>${v.coop ? '無料' : `−${v.o.passPenaltyMs / 1000}秒`}</small></button>
      ${inModeSeg()}</div>
    </div>` : `<div class="kwait">${esc(v.players[v.turn].name)} が考え中…${S.heard ? ` <span class="heard">「${esc(S.heard)}」</span>` : ''}</div>`;
  return `<div class="kq">
    <div class="qbar"><i data-qbar></i></div>
    <div class="kmeta"><span class="klv">LV.${q.level}</span>${genre}<span class="kmeta-sub">${esc(LEVEL_NAME[q.level])}</span><span class="qn">第${q.n}問</span></div>
    <div class="kclue">${qBody(q)}</div>
    ${answerRow}
    <div class="kfeed">${ng ? `<div class="flash ng">${esc(S.flash.text.replace(/^✕ /, ''))} <small>${esc(S.flash.sub)}</small></div>` : ''}${v.wrong.length ? `<div class="wrongs">${v.wrong.map((w) => `<s>${esc(w)}</s>`).join('')}</div>` : ''}</div>
  </div>`;
}

// 結果(協力モード): 勝ち負けではなく、2人で何問解けたかと称号
function resultCoopClock(v, me) {
  const total = v.team?.correct ?? v.players[0].correct + v.players[1].correct;
  const reason = v.reason === 'left' ? '相手が抜けました' : '';
  const corrects = v.log.filter((l) => l.result === 'correct');
  const fastest = corrects.reduce((a, l) => (!a || l.ms < a.ms ? l : a), null);
  const slowest = corrects.reduce((a, l) => (!a || l.ms > a.ms ? l : a), null);
  const hl = [];
  if (fastest) hl.push(['いちばん速い即答', fastest]);
  if (slowest && slowest !== fastest && slowest.ms > 4000) hl.push(['ねばり勝ち', slowest]);
  const stat = (i) => {
    const mineC = corrects.filter((l) => l.by === i);
    const avg = mineC.length ? mineC.reduce((s, l) => s + l.ms, 0) / mineC.length : 0;
    const best = mineC.length ? Math.min(...mineC.map((l) => l.ms)) : 0;
    return `<div class="kst p${i}"><b>${esc(v.players[i].name)}</b>
      <dl><div><dt>正解</dt><dd>${mineC.length}</dd></div><div><dt>平均</dt><dd>${mineC.length ? secs(avg) : '-'}<small>秒</small></dd></div><div><dt>最速</dt><dd>${mineC.length ? secs(best) : '-'}<small>秒</small></dd></div><div><dt>パス</dt><dd>${v.players[i].passes}</dd></div></dl></div>`;
  };
  return `<section class="kresult result">
    <div class="kres-head">
      <span class="kres-lbl">🤝 協力モード</span>
      <div class="winner">${total} 問正解!</div>
      <div class="kres-left"><b>${coopTier(total)}</b></div>
      <p class="kres-note">${esc(genreLabel(v.genre))} ・ 最高 LV.${v.level} ・ 全${v.asked}問${reason ? ` ・ ${reason}` : ''}</p>
    </div>
    ${hl.length ? `<div class="khl">${hl.map(([t, l]) => `<div class="khl-i p${l.by}"><span class="khl-t">${t}</span><b>${secs(l.ms)}<small>秒</small></b><span class="khl-a">${esc(l.item.name)}</span><span class="khl-w">${esc(v.players[l.by].name)}</span></div>`).join('')}</div>` : ''}
    <div class="kstats">${stat(0)}${stat(1)}</div>
    <h3 class="klog-h">出た問題</h3>
    <ol class="log">${v.log.map((l) => `<li class="${l.result}"><span class="klv">LV.${l.item.level}</span><b>${esc(l.item.name)}</b><small>${esc(v.players[l.by]?.name || '2人')} ・ ${{ correct: `${(l.ms / 1000).toFixed(1)}秒`, pass: 'パス', timeout: '時間切れ', timeup: '時間おわり' }[l.result]}</small><em>${esc(l.item.clue)}${(v.mode === 'image' || l.item.both) && l.item.credit ? `<br>画像: ${esc(l.item.credit)}` : ''}</em></li>`).join('')}</ol>
    <div class="kres-acts"><button class="kbig" data-again><b>もう一度</b></button><button class="kbig alt" data-go="home"><b>ホームへ</b></button></div>
  </section>`;
}

// 結果: 勝った人を大きく、名場面(いちばん速い即答・ねばり勝ち・決め手)、2人の成績、全部の問題
function resultViewClock(v, me) {
  if (v.coop) return resultCoopClock(v, me);
  const w = v.players[v.winner];
  const reason = v.reason === 'left' ? '相手が抜けました' : '';
  const corrects = v.log.filter((l) => l.result === 'correct');
  const fastest = corrects.reduce((a, l) => (!a || l.ms < a.ms ? l : a), null);
  const slowest = corrects.reduce((a, l) => (!a || l.ms > a.ms ? l : a), null);
  const decisive = [...v.log].reverse().find((l) => l.by === v.winner && l.result === 'correct');
  const hl = [];
  if (fastest) hl.push(['いちばん速い即答', fastest]);
  if (slowest && slowest !== fastest && slowest.ms > 4000) hl.push(['ねばり勝ち', slowest]);
  if (decisive && decisive !== fastest && decisive !== slowest) hl.push(['決め手', decisive]);
  const stat = (i) => {
    const mineC = corrects.filter((l) => l.by === i);
    const avg = mineC.length ? mineC.reduce((s, l) => s + l.ms, 0) / mineC.length : 0;
    const best = mineC.length ? Math.min(...mineC.map((l) => l.ms)) : 0;
    let run = 0, maxRun = 0;
    for (const l of v.log) if (l.by === i) { run = l.result === 'correct' ? run + 1 : 0; maxRun = Math.max(maxRun, run) }
    return `<div class="kst p${i} ${v.winner === i ? 'win' : ''}"><b>${esc(v.players[i].name)}</b>
      <dl><div><dt>正解</dt><dd>${mineC.length}</dd></div><div><dt>平均</dt><dd>${mineC.length ? secs(avg) : '-'}<small>秒</small></dd></div><div><dt>最速</dt><dd>${mineC.length ? secs(best) : '-'}<small>秒</small></dd></div><div><dt>連続</dt><dd>${maxRun}</dd></div></dl></div>`;
  };
  return `<section class="kresult result">
    <div class="kres-head p${v.winner}">
      <span class="kres-lbl">WINNER</span>
      <div class="winner">${esc(w?.name || '')}</div>
      <div class="kres-left">残り <b>${secs(w?.clock || 0)}</b>秒で勝利</div>
      <p class="kres-note">${esc(genreLabel(v.genre))} ・ 最高 LV.${v.level} ・ 全${v.asked}問${reason ? ` ・ ${reason}` : ''}</p>
    </div>
    ${hl.length ? `<div class="khl">${hl.map(([t, l]) => `<div class="khl-i p${l.by}"><span class="khl-t">${t}</span><b>${secs(l.ms)}<small>秒</small></b><span class="khl-a">${esc(l.item.name)}</span><span class="khl-w">${esc(v.players[l.by].name)}</span></div>`).join('')}</div>` : ''}
    <div class="kstats">${stat(0)}${stat(1)}</div>
    <h3 class="klog-h">出た問題</h3>
    <ol class="log">${v.log.map((l) => `<li class="${l.result}"><span class="klv">LV.${l.item.level}</span><b>${esc(l.item.name)}</b><small>${esc(v.players[l.by].name)} ・ ${{ correct: `${(l.ms / 1000).toFixed(1)}秒`, pass: 'パス', timeout: '時間切れ', lost: '持ち時間切れ', timeup: '時間おわり' }[l.result]}</small><em>${esc(l.item.clue)}${(v.mode === 'image' || l.item.both) && l.item.credit ? `<br>画像: ${esc(l.item.credit)}` : ''}</em></li>`).join('')}</ol>
    <div class="kres-acts"><button class="kbig" data-again><b>もう一度</b></button><button class="kbig alt" data-go="home"><b>ホームへ</b></button></div>
  </section>`;
}

// ---- 操作 ----
function bind() {
  $app.querySelectorAll('[data-go]').forEach((b) => b.onclick = () => go(b.dataset.go));
  $app.querySelectorAll('[data-ui]').forEach((b) => b.onclick = () => { UI = b.dataset.ui === 'clock' ? 'clock' : 'classic'; store.set('kif.ui', UI); render() });
  const og = $app.querySelector('[data-open-genres]');
  if (og) og.onclick = () => { S.sheet = true; S.sheetEmpty = false; S.sheetEnter = true; render(); S.sheetEnter = false };
  const sc = $app.querySelector('[data-sheet-close]');
  if (sc) sc.onclick = () => { S.sheet = false; S.sheetEmpty = false; render() };
  const gs = $app.querySelector('[data-gsearch]');
  if (gs) gs.oninput = () => applyGenreSearch(gs.value);
  $app.querySelectorAll('[data-genre]').forEach((b) => b.onclick = () => {
    if (S.screen === 'lobby') { const next = toggleGenre(S.sheetEmpty ? '' : S.room.setup.genre, b.dataset.genre, S.room.setup.mode); S.sheetEmpty = false; net.send({ t: 'setup', genre: next }) }
    else { S.genre = toggleGenre(S.genre, b.dataset.genre, S.qmode); store.set('kif.genre', S.genre); render() }
  });
  const cg = $app.querySelector('[data-clear-genres]');
  if (cg) cg.onclick = () => {
    if (S.screen === 'lobby') { S.sheetEmpty = true; render() }
    else { S.genre = ''; store.set('kif.genre', ''); render() }
  };
  $app.querySelectorAll('[data-ungenre]').forEach((b) => b.onclick = () => {
    const key = S.screen === 'lobby' ? S.room.setup.genre : S.genre;
    const mode = S.screen === 'lobby' ? S.room.setup.mode : S.qmode;
    if (key === RANDOM || genresOf(key).length <= 1) { toast('最後の1つは外せないよ。先に別のジャンルを選んでね'); return }
    const next = toggleGenre(key, b.dataset.ungenre, mode);
    if (S.screen === 'lobby') net.send({ t: 'setup', genre: next });
    else { S.genre = next; store.set('kif.genre', S.genre); render() }
  });
  $app.querySelectorAll('[data-mode]').forEach((b) => b.onclick = () => {
    if (S.screen === 'lobby') net.send({ t: 'setup', mode: b.dataset.mode });
    else {
      S.qmode = b.dataset.mode;
      store.set('kif.qmode', S.qmode);
      if (S.qmode === 'image' && S.genre !== RANDOM) { const ok = genresOf(S.genre).filter((g) => imageCount(g) >= 10); S.genre = (ok.length ? ok : [IMAGE_GENRES.find((g) => imageCount(g) >= 10) || 'animal']).join(',') }
      render();
    }
  });
  $app.querySelectorAll('[data-time]').forEach((b) => b.onclick = () => {
    if (S.screen === 'lobby') net.send({ t: 'setup', timeMs: Number(b.dataset.time) });
    else if (S.play === 'coop') { S.timeCoop = Number(b.dataset.time); store.set('kif.timecoop', S.timeCoop); render() }
    else { S.timeMs = Number(b.dataset.time); store.set('kif.time', S.timeMs); render() }
  });
  $app.querySelectorAll('[data-play]').forEach((b) => b.onclick = () => {
    if (S.screen === 'lobby') net.send({ t: 'setup', play: b.dataset.play, timeMs: b.dataset.play === 'coop' ? 180000 : 60000 });
    else { S.play = b.dataset.play; store.set('kif.play', S.play); render() }
  });
  $app.querySelectorAll('[data-face]').forEach((b) => b.onclick = () => { S.face = b.dataset.face; store.set('kif.face', S.face); render() });
  $app.querySelectorAll('[data-name]').forEach((i) => i.oninput = () => { S.names[i.dataset.name] = i.value; store.set(`kif.name${Number(i.dataset.name) + 1}`, i.value) });
  const my = $app.querySelector('[data-myname]');
  if (my) my.oninput = () => { S.name = my.value; store.set('kif.name', my.value) };
  const mc = $app.querySelector('[data-mic-check]');
  if (mc) mc.onclick = () => { beep('turn'); micCheck() };
  const mtx = $app.querySelector('[data-mic-text]');
  if (mtx) mtx.onclick = () => setPrep('text', '声は使わず、文字で答えます');
  const mhq = $app.querySelector('[data-hq]');
  if (mhq) mhq.onclick = () => { hq.want = !hq.want; store.set('kif.hq2', hq.want ? '1' : '0'); render() };
  const mlv = $app.querySelector('[data-mic-lever]');
  if (mlv) mlv.onclick = () => setPrep('lever', '声は使わず、レバーで答えます');
  const lpad = $app.querySelector('.lever-pad');
  if (lpad) {
    const knob = lpad.querySelector('.lever-c');
    let dragging = false;
    const aim = (idx) => lpad.querySelectorAll('.lever-k').forEach((b, i) => b.classList.toggle('aim', i === idx));
    const dirOf = (e) => {
      const r = lpad.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      const d = Math.hypot(dx, dy);
      if (d < 8) return { idx: -1, ux: 0, uy: 0, d };
      const ai = ((Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) % 8) + 8) % 8;
      return { idx: (ai + 2) % 8, ux: dx / d, uy: dy / d, d };
    };
    lpad.addEventListener('pointerdown', () => { dragging = true; });
    lpad.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const { idx, ux, uy, d } = dirOf(e);
      if (knob) knob.style.transform = `translate(${ux * Math.min(26, d / 3)}px, ${uy * Math.min(26, d / 3)}px)`;
      aim(d >= 24 ? idx : -1);
    });
    lpad.addEventListener('pointerup', (e) => {
      dragging = false;
      const c = current(); if (!c) return;
      const set = c.v.question?.lever?.set; if (!set) return;
      const { idx, ux, uy, d } = dirOf(e);
      if (d >= 30 && idx >= 0) {
        if (knob) knob.style.transform = `translate(${ux * 32}px, ${uy * 32}px)`;
        aim(idx);
        const ch = set[idx];
        setTimeout(() => doLeverPick(ch), 110);
      } else {
        const b = e.target.closest('[data-lever]');
        if (b) {
          const i = set.indexOf(b.dataset.lever);
          const a = LEVER_DIRS[i] || [0, 0];
          if (knob) knob.style.transform = `translate(${a[0] * 32}px, ${a[1] * 32}px)`;
          aim(i);
          const ch = b.dataset.lever;
          setTimeout(() => doLeverPick(ch), 110);
        } else { if (knob) knob.style.transform = ''; aim(-1); }
      }
    });
    lpad.addEventListener('pointercancel', () => { dragging = false; if (knob) knob.style.transform = ''; aim(-1); });
  }
  const startBtn = $app.querySelector('[data-start]');
  if (startBtn) startBtn.onclick = () => { beep('turn'); if (S.screen === 'lobby') net.send({ t: 'start' }); else startLocal() };
  const quick = $app.querySelector('[data-quick]');
  if (quick) quick.onclick = () => { beep('turn'); net.want = { t: 'quick', name: S.name || 'ななし' }; net.connect(); net.send(net.want) };
  const qcancel = $app.querySelector('[data-quick-cancel]');
  if (qcancel) qcancel.onclick = () => { net.want = null; net.send({ t: 'quick_cancel' }); S.quickWait = false; render() };
  const create = $app.querySelector('[data-create]');
  if (create) create.onclick = () => { beep('turn'); net.want = { t: 'create', name: S.name || 'ななし' }; net.connect(); net.send(net.want) };
  const join = $app.querySelector('[data-join]');
  if (join) join.onclick = () => { const code = $app.querySelector('[data-code]').value.trim().toUpperCase(); if (code.length === 4) joinRoom(code) };
  const rejoin = $app.querySelector('[data-rejoin]');
  if (rejoin) rejoin.onclick = () => joinRoom(rejoin.dataset.rejoin);
  const leaveBtn = $app.querySelector('[data-leave]');
  if (leaveBtn) leaveBtn.onclick = () => go('home');
  const copy = $app.querySelector('[data-copy]');
  if (copy) copy.onclick = async () => { try { await navigator.clipboard.writeText(copy.dataset.copy); toast('招待リンクをコピーしました') } catch { prompt('招待リンク', copy.dataset.copy) } };
  const share = $app.querySelector('[data-share]');
  if (share) share.onclick = () => navigator.share({ title: 'KNOW IT FAST.', text: `部屋 ${S.room?.code} で対戦しよう`, url: share.dataset.share }).catch(() => {});
  const passBtn = $app.querySelector('[data-pass]');
  if (passBtn) passBtn.onclick = doPass;
  $app.querySelectorAll('[data-inmode]').forEach((b) => b.onclick = () => { setInMode(b.dataset.inmode); if (b.dataset.inmode === 'text') $app.querySelector('[data-answer]')?.focus(); });
  const typed = $app.querySelector('[data-typed]');
  if (typed) typed.onsubmit = (e) => { e.preventDefault(); const i = typed.querySelector('input'); sendTyped(i.value); i.value = ''; render(); $app.querySelector('[data-answer]')?.focus() };
  const again = $app.querySelector('[data-again]');
  if (again) again.onclick = () => { if (S.mode === 'local') { S.screen = 'pick'; S.local = null; render() } else net.send({ t: 'again' }) };
  const quit = $app.querySelector('[data-quit]');
  if (quit) quit.onclick = () => { if (confirm('試合をやめますか?')) go('home') };
}

function go(where) {
  mic.stop();
  S.sheet = false;
  S.quickWait = false;
  if (where === 'home') {
    // 自分で出た: サーバーに伝えて席を空ける(切れただけなら席は残る)
    if (S.room) net.send({ t: 'leave' });
    store.set('kif.lastRoom', '');
    S.screen = 'home'; S.local = null; S.room = null; S.mode = 'local';
    net.close();
    history.replaceState(null, '', '/');
  } else if (where === 'local') { S.mode = 'local'; S.screen = 'pick' }
  else if (where === 'online') { S.mode = 'online'; S.screen = 'lobby'; net.connect() }
  render();
}

function joinRoom(code) {
  S.mode = 'online';
  S.screen = 'lobby';
  net.want = { t: 'join', code, name: S.name || 'ななし' };
  net.connect();
  net.send(net.want);
  render();
}

function startLocal() {
  S.sheet = false;
  const names = S.names.map((n, i) => n.trim() || `プレイヤー${i + 1}`);
  const image = S.qmode === 'image' && imageCount(S.genre) >= 10;
  S.local = createMatch({ genre: S.genre, items: image ? imageItemsOf(S.genre) : textItemsOf(S.genre), names, timeMs: S.play === 'coop' ? S.timeCoop : S.timeMs, coop: S.play === 'coop', picture: image ? (it) => `/img/i/${it.id}` : null, sidePicture: (it) => IMAGED.has(it.id) ? `/img/i/${it.id}` : undefined });
  start(S.local, performance.now());
  S.screen = 'play';
  S.lastSeq = 0;
  S.flash = null;
  S.heard = '';
  react(view(S.local, performance.now()), -2);
  render();
}

// 試合の様子が変わったら描き直す(ローカルは出来事のたび、オンラインは届くたび)
let lastKey = '';
setInterval(() => {
  const c = current();
  if (!c) return;
  const key = `${c.v.phase}|${c.v.turn}|${c.v.asked}|${c.v.last?.seq}|${c.v.wrong.length}`;
  if (key !== lastKey) { lastKey = key; render() }
}, 100);

// ジャンルの選択パネルは Esc でも閉じる
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && S.sheet) { S.sheet = false; render() } });

// 招待リンク(?room=ABCD)から来たら、その部屋へ
const invited = new URLSearchParams(location.search).get('room');
if (invited && /^[A-Z0-9]{4}$/i.test(invited)) {
  if (!S.name) S.name = 'ゲスト';
  joinRoom(invited.toUpperCase());
} else render();
requestAnimationFrame(frame);
// テスト用
window.__kif = { S, net, mic, hq, sendTyped, doPass, prep };
