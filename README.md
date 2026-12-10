
Dịch truyện, dịch tiêu đề YouTube, tạo mô tả & SEO tags bằng DeepSeek.
API Key có thể nhập ngay trong giao diện (nút ⚙ góc dưới bên phải, có nút **Kiểm tra kết nối**) hoặc đặt ở **server** qua biến môi trường. Key nhập trong giao diện được ưu tiên; để trống thì dùng key của server.

## Chạy local
1. `npm install`
2. (Tuỳ chọn) `cp .env.example .env` rồi điền `DEEPSEEK_API_KEY` — hoặc bỏ qua và nhập key trong phần Cài đặt
3. `npm run dev` → http://localhost:3000

## Deploy Render
- Build: `npm install && npm run build`
- Start: `npm start`
- Environment: `DEEPSEEK_API_KEY` (tuỳ chọn nếu nhập key trong giao diện), `APP_PASSWORD` (khuyên dùng), `NODE_VERSION=22`
