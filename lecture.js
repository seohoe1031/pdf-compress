// 수업자료 이름 붙이기 — 시간표(앱 knu1 의 DATA)에서 수업을 찾아
// "MMDD_교시_수업 제목_교수님" 으로 저장 이름을 만든다.
//   예) 1201_02_정신의학의 역사_이승재 · 1202_02-03_정신병리, 정신장애의 진단분류체계_김경민
//
// 시간표는 Classification-of-Past-Exam 저장소의 앱 파일(app.html)에 들어 있는 `const DATA = [...]` 를
// 그대로 읽어 온다(시간표가 바뀌면 여기도 자동으로 따라감). 코드를 실행하지 않고 값만 읽는다.

const SRC = 'https://raw.githubusercontent.com/seohoe1031/Classification-of-Past-Exam/main/'
  + encodeURIComponent('_자동관리') + '/app/app.html';
const CACHE_KEY = 'pdfc.timetable.v1';

/** @typedef {{key:string, date:string, w:string, p1:number, p2:number, title:string, prof:string, day:number, idx:number}} Session */

// ---------- 자바스크립트 값(객체·배열·문자열·숫자)만 읽는 작은 파서 ----------
function parseLiteral(src) {
  let i = 0;
  const ws = () => { for (;;) { while (/\s/.test(src[i])) i++; if (src[i] === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; } else if (src[i] === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i) + 2; } else return; } };
  const fail = () => { throw new Error('시간표 형식을 읽지 못했어요 (' + i + ')'); };
  function str() {
    const q = src[i++]; let out = '';
    while (i < src.length && src[i] !== q) {
      if (src[i] === '\\') { const c = src[i + 1]; out += c === 'n' ? '\n' : c === 't' ? '\t' : c; i += 2; } else out += src[i++];
    }
    i++; return out;
  }
  function val() {
    ws(); const c = src[i];
    if (c === '[') { i++; const a = []; for (;;) { ws(); if (src[i] === ']') { i++; return a; } a.push(val()); ws(); if (src[i] === ',') i++; else if (src[i] !== ']') fail(); } }
    if (c === '{') {
      i++; const o = {};
      for (;;) {
        ws(); if (src[i] === '}') { i++; return o; }
        let k; if (src[i] === '"' || src[i] === "'") k = str(); else { const m = /^[\w$]+/.exec(src.slice(i, i + 64)); if (!m) fail(); k = m[0]; i += k.length; }
        ws(); if (src[i++] !== ':') fail(); o[k] = val(); ws(); if (src[i] === ',') i++; else if (src[i] !== '}') fail();
      }
    }
    if (c === '"' || c === "'") return str();
    const m = /^-?\d+(\.\d+)?/.exec(src.slice(i, i + 32)); if (m) { i += m[0].length; return Number(m[0]); }
    for (const [w, v] of [['true', true], ['false', false], ['null', null]]) if (src.startsWith(w, i)) { i += w.length; return v; }
    fail();
  }
  return val();
}

function extractData(html) {
  const at = html.indexOf('const DATA = [');
  if (at < 0) throw new Error('시간표를 찾지 못했어요');
  return parseLiteral(html.slice(at + 'const DATA = '.length));
}

function toSessions(data) {
  /** @type {Session[]} */ const out = [];
  data.forEach((d, day) => (d.s || []).forEach((r, idx) => {
    if (!r || typeof r[0] !== 'number' || !r[2]) return;
    out.push({ key: d.d + '#' + idx, date: d.d, w: d.w || '', p1: r[0], p2: r[1] || r[0], title: String(r[2]), prof: r[3] ? String(r[3]) : '', day, idx });
  }));
  return out;
}

let loading = null;
/** 시간표 불러오기 (한 번만). 인터넷이 안 되면 지난번에 받아 둔 것을 쓴다. */
export function loadTimetable() {
  if (loading) return loading;
  loading = (async () => {
    try {
      const r = await fetch(SRC + '?t=' + Math.floor(Date.now() / 600000), { cache: 'no-cache' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const data = extractData(await r.text());
      try { localStorage.setItem(CACHE_KEY, JSON.stringify(data)); } catch { /* 저장 공간 없음 */ }
      return toSessions(data);
    } catch (err) {
      try { const c = localStorage.getItem(CACHE_KEY); if (c) return toSessions(JSON.parse(c)); } catch { /* */ }
      loading = null;
      throw err;
    }
  })();
  return loading;
}

// ---------- 파일 이름 → 수업 찾기 ----------
const norm = (s) => String(s || '').normalize('NFC').replace(/Ⅰ/g, 'I').replace(/Ⅱ/g, 'II').replace(/Ⅲ/g, 'III')
  .replace(/[\s·.,/\\()（）[\]{}_\-–—:~+&'"!?]+/g, '').toLowerCase();

// 제목에서 비교할 조각들: 통째, (CP)·(OSCE)·강의·case 제시 뺀 것, / , + 로 나눈 조각
function titleParts(t) {
  const parts = new Set([t]);
  const clean = t.replace(/\((CP|OSCE|multimedia)\)/gi, '').replace(/\s*(강의|교육|case 제시)\s*/g, ' ').replace(/^TBL\((.*)\)$/, '$1');
  parts.add(clean);
  clean.split(/\s*[/,+]\s*/).forEach((p) => parts.add(p));
  return [...parts].map(norm).filter((p) => p.length >= 2);
}

function score(fileN, s) {
  let best = 0;
  for (const p of titleParts(s.title)) {
    if (fileN.includes(p)) best = Math.max(best, p.length * 2);
    else {
      const bare = p.replace(/(\d+|i{1,3})$/, '');   // 「인간정신의 발달」 → 발달1·발달2 둘 다
      if (bare.length >= 3 && bare !== p && fileN.includes(bare) && !/\d/.test(fileN.slice(fileN.indexOf(bare) + bare.length, fileN.indexOf(bare) + bare.length + 1))) best = Math.max(best, bare.length * 2 - 1);
    }
  }
  if (!best) return 0;
  if (s.prof && s.prof.split(/\s*[/,]\s*/).some((p) => p.length >= 2 && fileN.includes(norm(p)))) best += 3;
  return best;
}

const dayMs = (iso) => Date.parse(iso + 'T12:00:00+09:00');

/**
 * 파일 이름(과 파일 날짜)으로 수업 범위를 고른다. → {start:Session, end:Session} 또는 null
 * @param {Session[]} S @param {string} fileName @param {number} fileTime
 */
export function guess(S, fileName, fileTime) {
  const base = String(fileName).normalize('NFC').replace(/\.[^.]+$/, '');
  let pool = S;
  // 이미 「1201_…」 처럼 날짜가 붙어 있으면 그날 수업 안에서만
  const md = /^(\d{2})(\d{2})(?=[_\s-])/.exec(base);
  if (md) { const sameDay = S.filter((s) => s.date.slice(5, 7) === md[1] && s.date.slice(8, 10) === md[2]); if (sameDay.length) pool = sameDay; }
  const fileN = norm(base.replace(/^\d{4}[_\s-]+(\d{1,2}(-\d{1,2})?[_\s-]+)?/, ''));
  const scored = pool.map((s) => ({ s, v: score(fileN, s) })).filter((x) => x.v > 0);
  if (!scored.length) {
    if (pool === S) return null;
    const per = /^\d{4}[_\s-]+(\d{1,2})(?:-(\d{1,2}))?[_\s-]/.exec(base);   // 「1201_06_…」 → 그날 6교시
    const at = per ? pool.find((s) => s.p1 <= +per[1] && +per[1] <= s.p2) : pool.length === 1 ? pool[0] : null;
    const to = per && per[2] ? pool.find((s) => s.p1 <= +per[2] && +per[2] <= s.p2) : at;
    return at ? { start: at, end: to && to.idx >= at.idx ? to : at } : null;
  }
  const top = Math.max(...scored.map((x) => x.v));
  const when = fileTime || Date.now();
  // 같은 점수면 파일 날짜(받은 날)에 가장 가까운 수업, 그날 이전 수업을 조금 더 앞세움
  const dist = (s) => { const d = (when - dayMs(s.date)) / 864e5; return d >= -0.6 ? d : -d * 1.5 + 0.5; };
  const best = scored.filter((x) => x.v === top).sort((a, b) => dist(a.s) - dist(b.s))[0].s;
  // 같은 날 바로 앞뒤 수업도 이름에 들어 있으면 함께 (예: 정신병리, 정신장애의 진단분류체계)
  const hit = new Set(scored.filter((x) => x.s.date === best.date).map((x) => x.s.idx));
  const sameDay = S.filter((s) => s.date === best.date).sort((a, b) => a.idx - b.idx);
  let a = sameDay.findIndex((s) => s.idx === best.idx), b = a;
  while (a > 0 && hit.has(sameDay[a - 1].idx)) a--;
  while (b < sameDay.length - 1 && hit.has(sameDay[b + 1].idx)) b++;
  return { start: sameDay[a], end: sameDay[b] };
}

// ---------- 저장 이름 ----------
const safe = (s) => s.normalize('NFC').replace(/\s*\/\s*/g, '·').replace(/[\\:*?"<>|]/g, '').replace(/\s+/g, ' ').trim();
const pp = (n) => String(n).padStart(2, '0');

/** @param {Session[]} S @param {Session} start @param {Session} end */
export function lectureName(S, start, end) {
  const day = S.filter((s) => s.date === start.date && s.idx >= start.idx && s.idx <= (end || start).idx).sort((a, b) => a.idx - b.idx);
  const p1 = Math.min(...day.map((s) => s.p1)), p2 = Math.max(...day.map((s) => s.p2));
  // 「양극성 관련장애1, 양극성 관련장애2」 처럼 번호만 다른 같은 수업은 번호 빼고 한 번만
  const uniq = [...new Set(day.map((s) => safe(s.title)))];
  const stem = (t) => t.replace(/\s*(\d+|I{1,3}|Ⅰ|Ⅱ|Ⅲ)$/, '');
  const count = {}; uniq.forEach((t) => { count[stem(t)] = (count[stem(t)] || 0) + 1; });
  const titles = [...new Set(uniq.map((t) => (count[stem(t)] > 1 ? stem(t) : t)))].join(', ');
  const profs = [...new Set(day.flatMap((s) => s.prof.split(/\s*[/,]\s*/)).map((p) => p.trim()).filter(Boolean))].join(', ');
  return `${start.date.slice(5, 7)}${start.date.slice(8, 10)}_${pp(p1)}${p2 !== p1 ? '-' + pp(p2) : ''}_${titles}${profs ? '_' + safe(profs) : ''}`;
}

/** 고르기 목록: 오늘까지의 수업은 최근 날부터, 그 뒤 앞으로의 수업 */
export function datesForPicker(S) {
  const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const dates = [...new Set(S.map((s) => s.date))];
  const past = dates.filter((d) => d <= today).sort().reverse(), future = dates.filter((d) => d > today).sort();
  return [...past, ...future].map((d) => ({ date: d, sessions: S.filter((s) => s.date === d).sort((a, b) => a.idx - b.idx) }));
}
export const periodLabel = (s) => (s.p1 === s.p2 ? `${s.p1}교시` : `${s.p1}-${s.p2}교시`);
