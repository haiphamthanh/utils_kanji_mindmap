# Quy chuẩn tạo truyện ghi nhớ (stories.json)

Mục tiêu: mỗi chữ ghép có **một truyện ngắn tiếng Việt** giúp nhớ đồng thời 2 chữ phần + nghĩa chữ ghép, hiển thị **đầy đủ** trên graph (không bị cắt "…"), giữ đúng format và tinh thần của app.

## Đầu vào (batch)

`data/.gen/batches/batch-XXX.json`:

```json
{
  "batch": "001",
  "items": [
    {
      "character": "明",
      "name": "Minh",
      "jlpt": "N5",
      "level": 2,
      "meanings": ["sáng", "..."],
      "parts": ["日", "月"],
      "part1": { "character": "日", "name": "Nhật", "meanings": ["mặt trời", "ngày"] },
      "part2": { "character": "月", "name": "Nguyệt", "meanings": ["mặt trăng", "tháng"] }
    }
  ]
}
```

## Đầu ra (mỗi batch 1 file)

`data/.gen/out/batch-XXX.json`:

```json
{
  "batch": "001",
  "stories": {
    "明": {
      "parts": ["日", "月"],
      "story": "...",
      "beats": [
        { "ref": "part1", "text": "..." },
        { "ref": "part2", "text": "..." },
        { "ref": "result", "text": "..." }
      ]
    }
  }
}
```

## Quy tắc bắt buộc

1. **parts** giữ đúng y batch (đúng 2 chữ, đúng thứ tự, không đổi).
2. **story** là 1 đoạn văn tiếng Việt **60–400 ký tự**, một dòng, không markdown, không emoji, **không dùng "…" hoặc "..."**, không viết tắt tùy tiện.
3. Story phải:
   - nhắc tới **cả 2 chữ phần** (kèm tên Hán-Việt trong ngoặc), ví dụ "mặt trời (日)";
   - nhắc tới **chính chữ ghép** và nêu **nghĩa của nó** (lấy từ `meanings` của batch, có thể diễn giải);
   - liên kết nghĩa 2 phần thành **một hình ảnh/câu chuyện cụ thể**, dễ hình dung;
   - giọng văn tự nhiên, **không lặp khuôn** giữa các chữ trong batch.
4. **beats** 3–5 nhịp:
   - đúng **1 part1** (chứa chữ phần 1) và **1 part2** (chứa chữ phần 2);
   - **1–3 result** (nêu nghĩa chữ ghép);
   - part beat **≤ 45 ký tự** (để nhãn cạnh graph không bị cắt);
   - tổng các result beat **≤ 240 ký tự**;
   - **story phải bằng đúng các beat nối bằng 1 dấu cách**: `story === beats.map(b => b.text).join(" ")`.
5. Không emoji/icon; không bịa nghĩa mới ngoài `meanings` (được diễn giải bằng lời).
6. Chữ ghép và cả 2 chữ phần **phải xuất hiện trong story**.
7. Ưu tiên từ ngữ đời thường, hình ảnh cụ thể (tiền, mắt, núi, nhà, tay...).

## Ví dụ chuẩn (đang dùng trong app)

```json
{
  "貼": {
    "parts": ["貝", "占"],
    "story": "Có tiền (貝) mới chiếm (占) được một việc, mới làm cho vật đó không thể tách rời (đây là sự dán chặt lại) (dùng chữ 貼 để mô tả ý nghĩa này - đọc là Thiếp).",
    "beats": [
      { "ref": "part1", "text": "Có tiền (貝)" },
      { "ref": "part2", "text": "mới chiếm (占) được một việc" },
      { "ref": "result", "text": "mới làm cho vật đó không thể tách rời" },
      { "ref": "result", "text": "(đây là sự dán chặt lại)" },
      { "ref": "result", "text": "(dùng chữ 貼 để mô tả ý nghĩa này - đọc là Thiếp)" }
    ]
  },
  "崇": {
    "parts": ["山", "宗"],
    "story": "Núi (山) chồng lên tông miếu (宗) — càng lên cao càng đáng tôn sùng; chữ 崇 (Sùng) nghĩa là cao, tôn sùng.",
    "beats": [
      { "ref": "part1", "text": "Núi (山)" },
      { "ref": "part2", "text": "chồng lên tông miếu (宗)" },
      { "ref": "result", "text": "càng lên cao càng đáng tôn sùng" },
      { "ref": "result", "text": "chữ 崇 (Sùng) nghĩa là cao, tôn sùng." }
    ]
  }
}
```

## Kiểm tra trước khi merge

```bash
node scripts/validate-stories.js data/.gen/batches/batch-001.json data/.gen/out/batch-001.json
node scripts/merge-stories.js data/.gen/out/batch-001.json
```

Validator sẽ báo lỗi nếu: sai parts, story quá ngắn/dài, có "…"/emoji/markdown, thiếu chữ phần/chữ ghép, beats không khớp story, part beat quá 45 ký tự, result quá 240 ký tự.
