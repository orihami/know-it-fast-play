import { EN_ALIASES } from './aliases-en.js';
// 問題ライブラリ(企画書 6章)。AI がその場で答えを作らず、ここに書いた確認済みの候補から出す。
// 問題は 1ジャンル1ファイル: src/data/<ジャンルid>.js(genre = ジャンルの設定、raw = 問題の行)。このファイルは束ねるだけ。
// 1行 = レベル|正式名称|読み(ひらがな)|別名・略称・表記ゆれ(,区切り)|お題
// 音声認識は漢字で返すことが多いので、漢字で書く名前は別名に漢字も入れる。
// 新しいジャンルは src/data/<id>.js を作り、下の import と ORDER(問題の並び)・MENU(選択画面の並び)に足す。
import * as animal from './data/animal.js';
import * as food from './data/food.js';
import * as country from './data/country.js';
import * as tool from './data/tool.js';
import * as sport from './data/sport.js';
import * as body from './data/body.js';
import * as produce from './data/produce.js';
import * as sea from './data/sea.js';
import * as bird from './data/bird.js';
import * as instrument from './data/instrument.js';
import * as vehicle from './data/vehicle.js';
import * as yoji from './data/yoji.js';
import * as kotowaza from './data/kotowaza.js';
import * as nandoku from './data/nandoku.js';
import * as pref from './data/pref.js';
import * as taigi from './data/taigi.js';
import * as chimei from './data/chimei.js';
import * as ryakugo from './data/ryakugo.js';
import * as abc from './data/abc.js';
import * as rekishi from './data/rekishi.js';
import * as gyouji from './data/gyouji.js';
import * as kanyoku from './data/kanyoku.js';
import * as koji from './data/koji.js';
import * as gairaigo from './data/gairaigo.js';
import * as hanakotoba from './data/hanakotoba.js';
import * as hogen from './data/hogen.js';
import * as capital from './data/capital.js';
import * as kencho from './data/kencho.js';
import * as ichiban from './data/ichiban.js';
import * as meisho from './data/meisho.js';
import * as onsen from './data/onsen.js';
import * as matsuri from './data/matsuri.js';
import * as sekaiisan from './data/sekaiisan.js';
import * as yamawa from './data/yamawa.js';
import * as seisan from './data/seisan.js';
import * as worldjin from './data/worldjin.js';
import * as jiken from './data/jiken.js';
import * as gengo from './data/gengo.js';
import * as hatsumei from './data/hatsumei.js';
import * as kagaku from './data/kagaku.js';
import * as genso from './data/genso.js';
import * as uchu from './data/uchu.js';
import * as houseki from './data/houseki.js';
import * as tenki from './data/tenki.js';
import * as mukashi from './data/mukashi.js';
import * as anime from './data/anime.js';
import * as pokemon from './data/pokemon.js';
import * as movie from './data/movie.js';
import * as game from './data/game.js';
import * as athlete from './data/athlete.js';
import * as gotouchi from './data/gotouchi.js';
import * as okashi from './data/okashi.js';
import * as building from './data/building.js';
import * as myouji from './data/myouji.js';
import * as bushu from './data/bushu.js';
import * as kyukoku from './data/kyukoku.js';
import * as shihei from './data/shihei.js';
import * as tsuka from './data/tsuka.js';
import * as sakusha from './data/sakusha.js';
import * as baseball from './data/baseball.js';
import * as olympic from './data/olympic.js';
import * as dq from './data/dq.js';
import * as akuma from './data/akuma.js';
import * as stand from './data/stand.js';
import * as jujutsu from './data/jujutsu.js';
import * as kimetsu from './data/kimetsu.js';
import * as naruto from './data/naruto.js';
import * as dbwaza from './data/dbwaza.js';
import * as doraemon from './data/doraemon.js';
import * as kirby from './data/kirby.js';
import * as toaru from './data/toaru.js';
import * as tensura from './data/tensura.js';
import * as zanpaku from './data/zanpaku.js';
import * as persona from './data/persona.js';
import * as gundam from './data/gundam.js';
import * as digimon from './data/digimon.js';
import * as chainsaw from './data/chainsaw.js';
import * as blackclover from './data/blackclover.js';
import * as hxh from './data/hxh.js';
import * as mha from './data/mha.js';
import * as frieren from './data/frieren.js';
import * as shikai from './data/shikai.js';

// 問題の並び(ランダムの出題・allItems の順)
const ORDER = [
  animal, food, country, tool, sport, body, produce, sea, bird, instrument, vehicle, yoji, kotowaza, nandoku,
  pref, taigi, chimei, ryakugo, abc, rekishi, gyouji, kanyoku, koji, gairaigo, hanakotoba, hogen, capital,
  kencho, ichiban, meisho, onsen, matsuri, sekaiisan, yamawa, seisan, worldjin, jiken, gengo, hatsumei,
  kagaku, genso, uchu, houseki, tenki, mukashi, anime, pokemon, movie, game, athlete, gotouchi, okashi,
  building, myouji, bushu, kyukoku, shihei, tsuka, sakusha, baseball, olympic, dq, akuma, stand, jujutsu,
  kimetsu, naruto, dbwaza, doraemon, kirby, toaru, tensura, zanpaku, persona, gundam, digimon, chainsaw,
  blackclover, hxh, mha, frieren, shikai,
];
const RAW = Object.fromEntries(ORDER.map((m) => [m.genre.id, m.raw]));

// ジャンルの選択画面の並び
const MENU = [
  animal, food, country, tool, sport, body, produce, sea, bird, instrument, vehicle, yoji, kotowaza, nandoku,
  myouji, bushu, pref, taigi, chimei, kyukoku, ryakugo, abc, rekishi, gyouji, kanyoku, koji, gairaigo,
  hanakotoba, hogen, capital, tsuka, kencho, ichiban, meisho, onsen, matsuri, sekaiisan, yamawa, seisan,
  worldjin, shihei, jiken, gengo, hatsumei, kagaku, genso, uchu, houseki, tenki, mukashi, anime, sakusha,
  baseball, olympic, pokemon, movie, game, athlete, gotouchi, okashi, building, dq, akuma, stand, jujutsu,
  kimetsu, naruto, dbwaza, doraemon, kirby, toaru, tensura, zanpaku, shikai, persona, gundam, digimon,
  chainsaw, blackclover, mha, frieren, hxh,
];
export const GENRES = [
  { id: 'random', name: 'ランダム', icon: '🎲', group: '全ジャンルから1問ずつ' },
  ...MENU.map((m) => m.genre),
];

const kata = (s) => s.replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));
const mora = (s) => s.normalize('NFKC').replace(/[ゃゅょぁぃぅぇぉゎ]/g, '').length;

function parse(genre, text) {
  return text.trim().split('\n').map((line, i) => {
    let [lv, name, reading, aliases, clue] = line.split('|');
    if (!clue) throw new Error(`${genre} の ${i + 1} 行目が読めません: ${line}`);
    const alias = aliases ? aliases.split(',').filter(Boolean) : [];
    // ことわざは、□を埋めた全体を言っても正解(「猫に小判」)
    if (genre === 'kotowaza') alias.push(clue.split(' ― ')[0].replaceAll('□□', name));
    // 答えが短い(音が2つ以下。「ゾウ」「胃」)問題は、声の聞き取りが外れやすいので出さない(2026-11-12 本人「割り切ってなくしてもいい」)。
    // ことわざは、まるごと言えば長くなるので出す
    const short = genre !== 'kotowaza' && mora(reading) <= 2;
    // お題の頭が 🖼 の問題は「画像だけ」(説明文では一意に定まらないので、説明文モードには出さない。お題の残りは結果の一覧に出す)
    const imageOnly = clue.startsWith('🖼');
    if (imageOnly) clue = clue.replace(/^🖼\s*/u, '');
    return { id: `${genre}-${String(i + 1).padStart(3, '0')}`, genre, level: Number(lv), name, reading, aliases: alias, clue, short, imageOnly };
  });
}

export const ITEMS = Object.fromEntries(Object.entries(RAW).map(([g, t]) => [g, parse(g, t)]));
// 「画像＋説明文」のジャンル(both): キャラの画像・キャラ名・説明文を同時に出して、能力などの名前を答える(2026-12-07 本人の形式)
for (const g of GENRES) if (g.both) for (const it of ITEMS[g.id] || []) it.both = true;
// 英語の題名の別名(src/aliases-en.js)を足す
for (const [g, byName] of Object.entries(EN_ALIASES)) for (const it of ITEMS[g] || []) if (byName[it.name]) it.aliases = [...new Set([...it.aliases, ...byName[it.name]])];
export const MAX_LEVEL = 5;

// 画像モードに出すジャンル(体のしくみは、図に名前が書いてあることが多いので外す)
export const IMAGE_GENRES = ['animal', 'food', 'country', 'tool', 'sport', 'produce', 'sea', 'bird', 'instrument', 'vehicle', 'building', 'pokemon', 'dq', 'akuma', 'stand', 'jujutsu', 'kimetsu', 'naruto', 'dbwaza', 'doraemon', 'kirby', 'toaru', 'tensura', 'zanpaku', 'persona', 'gundam', 'digimon', 'chainsaw', 'blackclover', 'hxh', 'mha', 'frieren', 'shikai'];

// 🎲 ランダム: 全ジャンル(画像モードは画像のあるもの)から出す
export const RANDOM = 'random';
export const allItems = () => Object.values(ITEMS).flat();
// 試合に出す問題(短い答えの問題をのぞく)
export const playable = (items) => items.filter((it) => !it.short);
// 説明文モードに出す問題(画像だけの問題をのぞく)
export const textable = (items) => playable(items).filter((it) => !it.imageOnly);

// ジャンルの選び方は「animal」「animal,bird」(いくつでも。2つ以上はその中からランダム)「random」(全部)の文字列
export function genresOf(key) {
  if (key === RANDOM) return Object.keys(ITEMS);
  const ids = [...new Set(String(key || '').split(',').filter((g) => ITEMS[g]))];
  return ids.length ? ids : [];
}
export const isMix = (key) => key === RANDOM || String(key).includes(',');
