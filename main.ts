const fs = require('node:fs');

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

let name = '';
for (const e of fs.readdirSync(inDir)) {
  if (e.endsWith('.in')) { name = e; break; }
}
const buf = fs.readFileSync(inDir + '/' + name);
const n = buf.length;
const bestWords = [];
const bestCounts = [];

// Sample three windows: if words are very long on average, native
// split + Map beats a per-byte JS scan; otherwise the byte table below wins.
let longWords = false;
if (n > 65536) {
  let letters = 0;
  let starts = 0;
  const win = 4096;
  for (let wnd = 0; wnd < 3; wnd++) {
    const s = wnd === 0 ? 0 : (wnd === 1 ? (n >> 1) - (win >> 1) : n - win);
    let prevLetter = false;
    for (let i = s; i < s + win; i++) {
      const isLetter = buf[i] > 32;
      if (isLetter) {
        letters++;
        if (!prevLetter) starts++;
      }
      prevLetter = isLetter;
    }
  }
  longWords = starts > 0 && letters > starts * 32;
}

if (longWords) {
  const parts = buf.toString('latin1').split(/[^a-z]+/);
  const counts = new Map();
  for (let i = 0; i < parts.length; i++) {
    const w = parts[i];
    if (!w) continue;
    const c = counts.get(w);
    counts.set(w, c === undefined ? 1 : c + 1);
  }
  for (const [w, c] of counts) {
    const m = bestWords.length;
    if (m === 10) {
      const lc = bestCounts[9];
      if (c < lc || (c === lc && w > bestWords[9])) continue;
    }
    let pos = m < 10 ? m : 9;
    while (pos > 0) {
      const pc = bestCounts[pos - 1];
      if (pc > c || (pc === c && bestWords[pos - 1] < w)) break;
      pos--;
    }
    if (m < 10) { bestWords.push(''); bestCounts.push(0); }
    for (let j = bestWords.length - 1; j > pos; j--) {
      bestWords[j] = bestWords[j - 1];
      bestCounts[j] = bestCounts[j - 1];
    }
    bestWords[pos] = w;
    bestCounts[pos] = c;
  }
} else {
  // Open-addressing hash table over the raw bytes. No string is allocated
  // per token; entries store (start, length, count, hash) in typed arrays.
  // Hash: h = h * 27 + byte. For words of length <= 6 this never overflows
  // 32 bits and is injective for equal lengths (digit differences are at
  // most 25 < 27), so hash+length equality proves word equality there.
  // Longer words are always verified byte for byte.
  let cap = 1024;
  while (cap < n / 12 && cap < 1048576) cap <<= 1;
  let mask = cap - 1;
  let used = 0;
  let limit = cap * 0.7;
  let starts = new Int32Array(cap);
  let lens = new Int32Array(cap);
  let cnts = new Int32Array(cap);
  let hashes = new Int32Array(cap);
  let usedList = new Int32Array(cap);

  function grow() {
    const oS = starts, oL = lens, oC = cnts, oH = hashes, oList = usedList;
    cap <<= 1;
    mask = cap - 1;
    limit = cap * 0.7;
    starts = new Int32Array(cap);
    lens = new Int32Array(cap);
    cnts = new Int32Array(cap);
    hashes = new Int32Array(cap);
    usedList = new Int32Array(cap);
    for (let k = 0; k < used; k++) {
      const s = oList[k];
      const h = oH[s];
      let idx = (h ^ (h >>> 16)) & mask;
      while (cnts[idx] !== 0) idx = (idx + 1) & mask;
      starts[idx] = oS[s];
      lens[idx] = oL[s];
      cnts[idx] = oC[s];
      hashes[idx] = h;
      usedList[k] = idx;
    }
  }

  // Input bytes are only a-z (97-122) and whitespace (<= 32).
  let i = 0;
  while (i < n) {
    while (i < n && buf[i] <= 32) i++;
    if (i >= n) break;
    const start = i;
    let h = 0;
    while (i < n) {
      const b = buf[i];
      if (b <= 32) break;
      h = (h * 27 + b) | 0;
      i++;
    }
    const len = i - start;
    let idx = (h ^ (h >>> 16)) & mask;
    probe: for (;;) {
      const c = cnts[idx];
      if (c === 0) {
        if (used >= limit) {
          grow();
          idx = (h ^ (h >>> 16)) & mask;
          continue probe;
        }
        starts[idx] = start;
        lens[idx] = len;
        cnts[idx] = 1;
        hashes[idx] = h;
        usedList[used++] = idx;
        break;
      }
      if (hashes[idx] === h && lens[idx] === len) {
        if (len <= 6) { cnts[idx] = c + 1; break; }
        const s0 = starts[idx];
        let eq = true;
        for (let j = 0; j < len; j++) {
          if (buf[s0 + j] !== buf[start + j]) { eq = false; break; }
        }
        if (eq) { cnts[idx] = c + 1; break; }
      }
      idx = (idx + 1) & mask;
    }
  }

  // Select the best 10 without sorting all distinct words. Candidate words
  // are compared byte-wise against the current best list and only turned
  // into strings when they actually enter it.
  for (let k = 0; k < used; k++) {
    const idx = usedList[k];
    const c = cnts[idx];
    const m = bestWords.length;
    if (m === 10 && c < bestCounts[9]) continue;
    const start = starts[idx];
    const len = lens[idx];
    if (m === 10 && c === bestCounts[9]) {
      const other = bestWords[9];
      const oLen = other.length;
      const lim = len < oLen ? len : oLen;
      let cmp = 0;
      for (let j = 0; j < lim; j++) {
        const d = buf[start + j] - other.charCodeAt(j);
        if (d !== 0) { cmp = d; break; }
      }
      if (cmp === 0) cmp = len - oLen;
      if (cmp > 0) continue;
    }
    let pos = m < 10 ? m : 9;
    while (pos > 0) {
      const pc = bestCounts[pos - 1];
      if (pc > c) break;
      if (pc === c) {
        const other = bestWords[pos - 1];
        const oLen = other.length;
        const lim = len < oLen ? len : oLen;
        let cmp = 0;
        for (let j = 0; j < lim; j++) {
          const d = buf[start + j] - other.charCodeAt(j);
          if (d !== 0) { cmp = d; break; }
        }
        if (cmp === 0) cmp = len - oLen;
        if (cmp > 0) break;
      }
      pos--;
    }
    if (m < 10) { bestWords.push(''); bestCounts.push(0); }
    for (let j = bestWords.length - 1; j > pos; j--) {
      bestWords[j] = bestWords[j - 1];
      bestCounts[j] = bestCounts[j - 1];
    }
    bestWords[pos] = buf.toString('latin1', start, start + len);
    bestCounts[pos] = c;
  }
}

let out = '';
for (let i = 0; i < bestWords.length; i++) {
  out += bestWords[i] + ' ' + bestCounts[i] + '\n';
}
fs.writeFileSync(outDir + '/' + name.slice(0, -3) + '.out', out);
