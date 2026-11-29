# utils_kanji_mindmap — 漢字 MAP

Ứng dụng web offline (Express + static front-end) vẽ **sơ đồ quan hệ Kanji 3 cấp độ** từ bộ dữ liệu `data/final/` (2272 Hán tự): chọn 1 chữ làm trung tâm, ứng dụng bóc tách thành phần cấp dưới/cấp trên và vẽ thành mindmap (lưới / hướng tâm), kèm nhận diện **viết tay** để tìm chữ.

## Chạy ứng dụng

```bash
./start.sh   # khởi động server tại http://127.0.0.1:5188 (ghi PID/port vào .server.*)
./stop.sh    # dừng server
```

## Tính năng

- **Sơ đồ Kanji**: tìm chữ (tên Hán-Việt / nghĩa tiếng Việt), chuyển trung tâm bằng double-click, breadcrumb lịch sử khám phá, lọc JLPT N5–N1, độ sâu 1–3 cấp, zoom/pan, theme sáng/tối.
- **Viết tay**: pad viết tay nhận diện 5 chữ gần nhất (KanjiCanvas offline, Google IME fallback online).
- **Danh sách / đánh dấu**: modal danh sách toàn bộ chữ; đánh dấu đã nhớ (✓) và yêu thích (★) lưu server-side.
- **Học 1 được 3 (nút 1→3)**: tab phân tích kiểu mới — tách 1 chữ ghép thành đúng 2 phần kanji, hiển thị công thức `A + B = C` (khối công thức mặc định thu gọn thành 1 hàng tóm tắt, bấm Mở rộng để xem 3 thẻ đầy đủ), kèm **truyện ghi nhớ**: đoạn văn mặc định thu gọn (nút Mở rộng/Thu gọn) + **graph liên kết dựng từ truyện** — cây tách chữ **tối đa 4 lớp** (2 chữ phần nối vào chữ ghép, phần nào còn tách được thì mở tiếp), nhãn cạnh là các nhịp truyện, mũi tên đứt nét thể hiện thứ tự kể; chữ ở lớp 4 dừng tách và hiển thị như một kanji có nghĩa (tên + nghĩa dưới node). Nhịp tự sinh từ đoạn văn và sửa được (thêm/xóa/đổi chữ/tự tách lại). Dữ liệu lưu trong `data/final/stories.json` (`story`, `beats`, `parts`) — **đã có truyện cho 2000/2272 chữ** (1362 chữ tách được theo dữ liệu gốc + 638 chữ có parts biên soạn riêng); 272 chữ còn lại là chữ đơn (<2 thành phần) nên không thể áp dụng 1→3. Hàng **"Các mẫu sample"** chỉ hiện tối đa 10 chữ đại diện cho các kiểu kết hợp (độ sâu + cấp 2 phần), phần còn lại rút gọn thành "…".
- **View 1→3 dạng docked**: hiển thị thành panel nằm dưới detail panel ở rail phải (không phải popup toàn trang), bấm chuột phải → "Phân tích — Học 1 được 3" để mở, nút **×** để đóng; khi đang mở thì mỗi lần click chữ trên sơ đồ view tự cập nhật theo chữ đó, không tự tắt. Trạng thái mở/đóng lưu server-side (`ui_setting.tripleOpen`) và khôi phục khi mở lại web.
- **Menu chuột phải**: chuột phải trên node Kanji (hoặc thẻ trong tab 1→3) mở menu ngữ cảnh: Phân tích — Học 1 được 3, đặt làm trung tâm, đánh dấu đã nhớ, yêu thích, ẩn/hiện node, sao chép liên kết; chuột phải nền sơ đồ có menu xem nhanh (phân tích chữ trung tâm, danh sách, lịch sử, vừa vặn màn hình).

## Cấu trúc

```
server.js          # Express: static + API marks/ui/stories/handwriting
public/            # front-end: index.html, style.css, js/ (app, data, graph, layout, render, animation, interaction, handwriting, triple)
data/final/        # nguồn chuẩn: kanji.json, level.json, learned/favorites/hidden.json, stories.json, ui_setting.json
scripts/           # script xử lý dữ liệu nguồn
idea/              # ghi chú ý tưởng
```

## Sinh dữ liệu truyện ghi nhớ

**2000/2272 chữ đã có truyện** (1362 chữ tách được 2 phần theo dữ liệu gốc + 638 chữ có `parts` biên soạn riêng), chia thành 119 batch đã validate và merge. 272 chữ còn lại là chữ đơn (<2 thành phần) nên không thể phân tích A+B.

Với các chữ mà dữ liệu gốc không cho tách đúng 2 phần (ví dụ 慎 = 心 + 十 + 具 trong khi 真 được ghi 十 + 目 + 八), dùng pipeline biên soạn riêng:

```bash
node scripts/parts-batches.js --size 20                 # batch chữ cần biên soạn parts
node scripts/validate-parts.js <batch> <parts-output>   # kiểm tra 2 phần hợp lệ
node scripts/merge-parts.js <parts-output>              # gộp vào data/final/parts.json
```

`data/final/parts.json` lưu cách tách 2 phần do người/agent biên soạn; `story-batches.js` tự dùng file này khi tạo batch truyện cho các chữ đó (stories.json lưu `parts` nên app không cần đổi gì).

```bash
node scripts/story-batches.js --jlpt N5 --size 16   # tạo batch trong data/.gen/batches/
node scripts/validate-stories.js data/.gen/batches/batch-001.json data/.gen/out/batch-001.json
node scripts/merge-stories.js data/.gen/out/batch-001.json
```

- Quy chuẩn nội dung bắt buộc: `scripts/story-spec.md`.
- Tiến độ từng batch: `data/.gen/manifest.json` (pending → merged).
- Ràng buộc format: parts đúng batch; `story = beats.join(" ")`; story 60–400 ký tự, không "…"/emoji/markdown; part beat ≤ 45 ký tự; result ≤ 240 ký tự; story chứa cả 2 phần + chữ ghép.
- Batch/file trung gian nằm trong `data/.gen/` (gitignored); chỉ `stories.json` được merge và commit.

## Quy ước

- Dữ liệu runtime lấy trực tiếp từ `data/final/` (server không rebuild).
- Ghi chú hoạt động vào `process.log` (`<yyyy-mm-dd>  <file>  <hành động>`), tiến độ theo ngày vào `tracking/<yyyy-mm-dd>.log`.
- **Mẫu/nội dung cho visualize**: không để nội dung bị cắt bằng "…" — phải hiển thị đầy đủ, xuống dòng theo từ (khoảng 26 ký tự/dòng với khối kết quả graph), khung/SVG tự giãn theo nội dung; chỉ giới hạn khi cực dài (trên 10 dòng) để bảo vệ layout. Nhãn cạnh graph cũng ưu tiên đủ ý, hạn chế viết tắt.
- Chữ ở lớp 4 của cây tách dừng phân rã và hiển thị như một kanji có nghĩa (tên + nghĩa), không tách tiếp.
