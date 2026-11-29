// lib/pairs.js — tách 1 chữ Hán thành 2 phần kanji.
// Thuật toán giống public/js/triple.js (multiset cover, ưu tiên phần ghép nhiều nét).

function countMap(arr) {
  const m = new Map();
  for (const x of arr) m.set(x, (m.get(x) || 0) + 1);
  return m;
}

function subsetOf(small, big) {
  for (const [k, v] of small) {
    if ((big.get(k) || 0) < v) return false;
  }
  return true;
}

function buildPairFinder(kanjiList) {
  const kanji = {};
  for (const e of kanjiList) kanji[e.character] = e;

  const byComponent = new Map();
  for (const e of kanjiList) {
    for (const c of new Set(e.components || [])) {
      if (!byComponent.has(c)) byComponent.set(c, []);
      byComponent.get(c).push(e);
    }
  }

  function findPair(ch) {
    const entry = kanji[ch];
    if (!entry) return null;

    const flat = entry.components || [];
    if (flat.length < 2) return null;
    const flatMap = countMap(flat);

    const cand = new Map();
    for (const c of flat) {
      for (const e of byComponent.get(c) || []) {
        if (e.character === ch) continue;
        const comps = e.components || [];
        if (!comps.length) continue;
        if (subsetOf(countMap(comps), flatMap)) cand.set(e.character, e);
      }
    }

    const chars = [...cand.keys()];
    let best = null;
    let bestScore = -1;

    for (let i = 0; i < chars.length; i++) {
      for (let j = i; j < chars.length; j++) {
        const a = cand.get(chars[i]);
        const b = cand.get(chars[j]);

        const rest = new Map(flatMap);
        for (const x of a.components) rest.set(x, rest.get(x) - 1);
        for (const x of b.components) rest.set(x, rest.get(x) - 1);

        let covered = true;
        for (const v of rest.values()) {
          if (v !== 0) {
            covered = false;
            break;
          }
        }
        if (!covered) continue;

        const score = a.components.length + b.components.length;
        if (score > bestScore) {
          bestScore = score;
          best = [a.character, b.character];
        }
      }
    }

    return best;
  }

  // Kiểu tách ưu tiên: parts đã lưu trong truyện (nếu hợp lệ), sau đó thuật toán.
  function pairOf(ch, stories) {
    const s = stories && stories[ch];
    if (
      s &&
      Array.isArray(s.parts) &&
      s.parts.length === 2 &&
      s.parts.every((p) => kanji[p])
    ) {
      return s.parts.slice();
    }
    return findPair(ch);
  }

  return { kanji, findPair, pairOf };
}

module.exports = { buildPairFinder };
