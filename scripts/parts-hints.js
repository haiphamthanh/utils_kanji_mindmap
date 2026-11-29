// parts-hints.js — thêm danh sách cặp parts gợi ý (xếp theo độ phủ) vào các batch parts.
//
//   node scripts/parts-hints.js

const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const GEN = path.join(ROOT, "data", ".gen");
const list = JSON.parse(fs.readFileSync(path.join(ROOT, "data/final/kanji.json"), "utf8"));
const kanji = Object.fromEntries(list.map((e) => [e.character, e]));

const cm = (arr) => {
  const m = new Map();
  for (const x of arr) m.set(x, (m.get(x) || 0) + 1);
  return m;
};
const subsetOf = (small, big) => {
  for (const [k, v] of small) if ((big.get(k) || 0) < v) return false;
  return true;
};

function candidatesFor(item) {
  const flat = item.components || [];
  const flatMap = cm(flat);
  const bc = item.biggest_component;

  const parts = new Set();
  for (const c of flat) if (kanji[c] && c !== item.character) parts.add(c);
  if (bc && kanji[bc] && bc !== item.character) parts.add(bc);
  for (const e of list) {
    if (e.character === item.character) continue;
    const comps = e.components || [];
    if (!comps.length) continue;
    if (subsetOf(cm(comps), flatMap)) parts.add(e.character);
  }

  const arr = [...parts];
  const coverOf = (p) => new Set([p, ...(kanji[p]?.components || [])]);

  const pairs = [];
  for (let i = 0; i < arr.length; i++) {
    for (let j = i + 1; j < arr.length; j++) {
      const A = arr[i];
      const B = arr[j];
      const cov = new Set([...coverOf(A), ...coverOf(B)]);
      let covered = 0;
      for (const c of new Set(flat)) {
        if (cov.has(c)) {
          covered++;
          continue;
        }
        const cc = kanji[c]?.components || [];
        if (cc.length && cc.every((x) => cov.has(x))) covered++;
      }
      const grounded = (p) =>
        p === bc || flat.includes(p) || subsetOf(cm(kanji[p]?.components || []), flatMap);
      const bonus = (grounded(A) ? 1 : 0) + (grounded(B) ? 1 : 0);
      const size = (kanji[A]?.components?.length || 1) + (kanji[B]?.components?.length || 1);
      pairs.push({ pair: [A, B], covered, bonus, size });
    }
  }

  pairs.sort(
    (a, b) =>
      b.covered - a.covered || b.bonus - a.bonus || b.size - a.size
  );
  const out = [];
  const seen = new Set();
  for (const p of pairs) {
    const key = p.pair.join("+");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p.pair);
    if (out.length >= 4) break;
  }
  return out;
}

let updated = 0;
const dir = path.join(GEN, "parts-batches");
for (const file of fs.readdirSync(dir)) {
  if (!file.endsWith(".json")) continue;
  const full = path.join(dir, file);
  const batch = JSON.parse(fs.readFileSync(full, "utf8"));
  if (!Array.isArray(batch.items)) continue;
  for (const item of batch.items) {
    item.candidates = candidatesFor(item);
  }
  fs.writeFileSync(full, JSON.stringify(batch, null, 2) + "\n");
  updated++;
}
console.log(`Đã thêm candidates cho ${updated} batch parts.`);
