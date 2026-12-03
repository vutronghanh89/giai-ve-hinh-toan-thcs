# Hướng dẫn cập nhật mã nguồn Web Giải & Vẽ Hình Toán Hình Học THCS (v3.1.0)

## Các nâng cấp chính trong phiên bản này
1. **Thanh chia chiều dọc & chiều ngang linh hoạt (`src/App.jsx`, `src/components/GeometryCanvas.jsx`):**
   - Bổ sung thanh kéo chia **Chiều dọc** giữa hàng trên (**Đề bài** | **GT - KL**) và hàng dưới (**Hình vẽ** | **Lời giải chi tiết**), hoạt động mượt mà như thanh chia **Chiều ngang**.
   - Kéo trực tiếp thanh chia ngang ở bất kỳ bên nào (giữa *Đề bài ↔ Hình vẽ* hoặc giữa *GT - KL ↔ Lời giải*), khung hình vẽ tự động tính lại tỷ lệ và căn giữa hình ngay lập tức mà không bị méo hay cắt mất đỉnh.
   - Nhấp đúp chuột vào thanh chia (hoặc bấm nút đặt lại) để đưa tỷ lệ về mặc định (`Ngang: 50%`, `Dọc: 30%`). Tỷ lệ kéo được tự động lưu trên trình duyệt.
2. **Tự động tách dòng công thức dài & chống dính chữ tiếng Việt (`src/components/MathText.jsx`):**
   - Các dòng có lời dẫn kèm công thức dài tự động tách phần công thức xuống dòng riêng bên dưới.
   - Các chuỗi biến đổi có nhiều dấu `=` / `≈` tự động tách mỗi vế biến đổi thành 1 dòng riêng biệt, không bị ngắt gãy lửng lơ giữa chừng.
   - Tự động xử lý khoảng trắng tiếng Việt & đơn vị đo lường bên trong biểu thức LaTeX (`tại`, `và`, `cm`, `độ`...).
3. **Tự động căn tâm & thu phóng toàn bộ hình vẽ vừa khít khung (`src/components/GeometryCanvas.jsx`):**
   - Tính toán vùng bao thực tế của tất cả điểm, nhãn điểm, cung tròn/đường tròn, tia và đường thẳng để tự động căn giữa và thu phóng vừa khít khung hình.
4. **Bố cục chuẩn 4 khung + Thanh thuyết minh, Tiến trình & Xuất Video (`src/App.jsx`, `src/services/videoExporter.js`):**
   - Hỗ trợ nạp trực tiếp gói bài `.zip` (gồm `data.json` + `audio/full_audio.mp3`) hoặc `.json` từ máy tính để trình chiếu ngay.

## Cách cập nhật lên GitHub / Cloudflare Pages
1. Giải nén tệp `giai-ve-hinh-toan-thcs-v3.1.zip`.
2. Giữ nguyên thư mục `public/lessons/` hiện có trên repository GitHub của thầy (nơi lưu các bài mẫu và tệp âm thanh).
3. Chép đè toàn bộ các tệp trong gói mới này (`package.json`, `index.html`, `src/...`, `vite.config.js`, `tailwind.config.js`, `postcss.config.js`) vào repository GitHub và Commit.
4. Cloudflare Pages sẽ tự động build và cập nhật trang web sau khoảng 1 phút.
