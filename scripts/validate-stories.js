// validate-stories.js — kiểm tra 1 file output truyện so với batch tương ứng.
//
//   node scripts/validate-stories.js data/.gen/batches/batch-001.json data/.gen/out/batch-001.json
//
// Thoát code 1 nếu có lỗi.

const fs = require("fs");
const path = require("path");
const { buildPairFinder } = require("./lib/pairs");

const ROOT = path.join(__dirname, "..");
const batchPath = process.argv[2];
const outPath = process.argv[3];

if (!batchPath || !outPath) {
  console.error(
    "Dùng: node scripts/validate-stories.js <batch-input.json> <batch-output.json>"
  );
  process.exit(2);
}

const batch = JSON.parse(fs.readFileSync(batchPath, "utf8"));
const out = JSON.parse(fs.readFileSync(outPath, "utf8"));
const kanjiList = JSON.parse(
  fs.readFileSync(path.join(ROOT, "data/final/kanji.json"), "utf8")
);
const existing = JSON.parse(
  fs.readFileSync(path.join(ROOT, "data/final/stories.json"), "utf8")
);
const { kanji } = buildPairFinder(kanjiList);

const EMOJI = /\p{Extended_Pictographic}/u;
const VI_DIACRITIC =
  /[ăâđêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/i;
const norm = (s) => String(s || "").replace(/\s+/g, " ").trim();

const errors = [];
const fail = (ch, message) => errors.push(`${ch}: ${message}`);
const items = new Map(batch.items.map((item) => [item.character, item]));

if (out.batch !== batch.batch) {
  errors.push(
    `batch id lệch: input ${batch.batch}, output ${out.batch || "(trống)"}`
  );
}

if (!out.stories || typeof out.stories !== "object") {
  errors.push("Thiếu object stories.");
}

for (const [ch, story] of Object.entries(out.stories || {})) {
  if (!items.has(ch)) {
    fail(ch, "chữ không có trong batch.");
    continue;
  }
  if (existing[ch]) fail(ch, "chữ đã có truyện trong stories.json (sẽ bị merge bỏ qua).");

  const item = items.get(ch);
  const parts = story.parts;
  if (!Array.isArray(parts) || parts.length !== 2) {
    fail(ch, "parts phải là mảng 2 phần.");
  } else if (parts[0] !== item.parts[0] || parts[1] !== item.parts[1]) {
    fail(ch, `parts phải là [${item.parts.join(", ")}], nhận [${parts.join(", ")}].`);
  }
  if (!Array.isArray(parts) || parts.some((p) => !kanji[p])) {
    fail(ch, "parts chứa chữ không có trong dữ liệu.");
  }

  const text = typeof story.story === "string" ? story.story : "";
  const len = [...text].length;
  if (!text) fail(ch, "thiếu story.");
  else {
    if (len < 60 || len > 400) fail(ch, `story dài ${len} ký tự (yêu cầu 60–400).`);
    if (/[\r\n]/.test(text)) fail(ch, "story không được xuống dòng.");
    if (/…|\.\.\./.test(text)) fail(ch, 'story chứa "…"/"..." (bị cắt nội dung).');
    if (EMOJI.test(text)) fail(ch, "story chứa emoji/icon.");
    if (/[`*#]|\[|\]/.test(text)) fail(ch, "story chứa ký tự markdown.");
    if (!VI_DIACRITIC.test(text)) fail(ch, "story không có dấu tiếng Việt.");
    if (!text.includes(ch)) fail(ch, `story phải nhắc tới chữ ghép ${ch}.`);
    for (const p of item.parts) {
      if (!text.includes(p)) fail(ch, `story phải nhắc tới phần ${p}.`);
    }
  }

  const beats = Array.isArray(story.beats) ? story.beats : [];
  if (!beats.length) {
    fail(ch, "thiếu beats.");
  } else {
    if (beats.length < 3 || beats.length > 5) {
      fail(ch, `beats có ${beats.length} nhịp (yêu cầu 3–5).`);
    }
    const validRefs = ["part1", "part2", "result"];
    let resultLen = 0;
    const counts = { part1: 0, part2: 0, result: 0 };
    let joined = [];
    for (const beat of beats) {
      if (!beat || typeof beat.text !== "string" || !beat.text.trim()) {
        fail(ch, "có beat rỗng.");
        continue;
      }
      if (!validRefs.includes(beat.ref)) fail(ch, `ref không hợp lệ: ${beat.ref}.`);
      else counts[beat.ref]++;
      const bt = beat.text.trim();
      const blen = [...bt].length;
      if (/…|\.\.\./.test(bt)) fail(ch, `beat "${bt}" chứa "…"/"...".`);
      if (EMOJI.test(bt)) fail(ch, `beat "${bt}" chứa emoji/icon.`);
      if (beat.ref === "part1" || beat.ref === "part2") {
        if (blen > 45) fail(ch, `beat ${beat.ref} dài ${blen} ký tự (tối đa 45).`);
      } else {
        resultLen += blen;
      }
      joined.push(bt);
    }
    if (counts.part1 !== 1) fail(ch, "phải có đúng 1 beat part1.");
    if (counts.part2 !== 1) fail(ch, "phải có đúng 1 beat part2.");
    if (counts.result < 1 || counts.result > 3) {
      fail(ch, "phải có 1–3 beat result.");
    }
    if (resultLen > 240) fail(ch, `tổng result dài ${resultLen} ký tự (tối đa 240).`);

    const b1 = beats.find((b) => b.ref === "part1");
    const b2 = beats.find((b) => b.ref === "part2");
    if (b1 && !b1.text.includes(item.parts[0])) {
      fail(ch, `beat part1 phải chứa ${item.parts[0]}.`);
    }
    if (b2 && !b2.text.includes(item.parts[1])) {
      fail(ch, `beat part2 phải chứa ${item.parts[1]}.`);
    }
    if (text && norm(joined.join(" ")) !== norm(text)) {
      fail(ch, "story phải bằng đúng các beat nối bằng dấu cách.");
    }
  }
}

for (const ch of items.keys()) {
  if (!out.stories || !out.stories[ch]) fail(ch, "thiếu trong output.");
}

// Trùng lặp nội dung trong batch.
const seen = new Map();
for (const [ch, story] of Object.entries(out.stories || {})) {
  if (!story || typeof story.story !== "string") continue;
  const key = norm(story.story);
  if (seen.has(key)) fail(ch, `story trùng với ${seen.get(key)}.`);
  else seen.set(key, ch);
}

if (errors.length) {
  console.error(`✗ ${path.basename(outPath)}: ${errors.length} lỗi`);
  for (const e of errors) console.error("  - " + e);
  process.exit(1);
}

console.log(
  `✓ ${path.basename(outPath)}: ${Object.keys(out.stories || {}).length} truyện hợp lệ`
);
