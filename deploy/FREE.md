# Deploy miễn phí: Vercel, Render, Neon

| Phần | Nơi chạy | Địa chỉ |
|---|---|---|
| Web | Vercel | `app.tenmien.vn` |
| API | Render | `api.tenmien.vn` |
| AI, Redis | Render | địa chỉ Render cấp |
| PostgreSQL | Neon | địa chỉ Neon cấp |

Thay `tenmien.vn` bằng tên miền của bạn. Web và API **phải** là hai tên miền con của cùng một tên miền, không thì trình duyệt chặn cookie đăng nhập.

## 1. Neon: tạo database

1. Tạo project ở <https://neon.com>, chọn vùng Singapore.
2. Bấm **Connect**, tắt **Connection pooling**, ghi lại host, user, password và tên database.

## 2. Render: API, AI và Redis

1. Vào <https://dashboard.render.com>, chọn **New > Blueprint**, chọn repo backend. Render đọc `render.yaml` rồi tạo cả ba dịch vụ. Repo AI để riêng tư thì phải cấp quyền cho Render đọc cả repo đó.
2. Điền các giá trị được hỏi:

   | Biến | Giá trị |
   |---|---|
   | `APP_WEB_URL` | `https://app.tenmien.vn` |
   | `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | lấy ở bước 1 |
   | `GEMINI_API_KEY` | key Gemini |

3. Khi xong, mở `taskpilot-api` > **Environment**, kiểm tra `AI_AGENT_BASE_URL` là địa chỉ `https://...onrender.com` của `taskpilot-ai`. Nếu trống thì dán địa chỉ đó vào.
4. Ở `taskpilot-api` > **Settings > Custom Domains**, thêm `api.tenmien.vn`.

API tự tạo bảng trong database mỗi lần khởi động.

## 3. Vercel: web

1. Vào <https://vercel.com>, chọn **Add New > Project**, chọn repo frontend.
2. Thêm biến môi trường **trước khi** bấm Deploy: `VITE_API_BASE_URL` = `https://api.tenmien.vn/api/v1`. Đổi sau thì phải deploy lại.
3. Ở **Settings > Domains**, thêm `app.tenmien.vn`.

## 4. DNS

Ở trang quản lý tên miền, thêm hai bản ghi:

| Loại | Tên | Giá trị |
|---|---|---|
| CNAME | `app` | giá trị Vercel hiện ở mục Domains |
| CNAME | `api` | `<tên dịch vụ API>.onrender.com` |

Đợi Vercel và Render báo đã xác nhận tên miền. Chứng chỉ HTTPS được cấp tự động.

## 5. Tạo dữ liệu demo

Gói miễn phí của Render không có terminal, nên chạy từ máy cá nhân và trỏ vào Neon. Dùng một cửa sổ PowerShell **mới** và đóng lại ngay khi xong, để các lệnh sau không vô tình chạy vào database trên mạng:

```powershell
cd D:\DATN\task-core-nestjs
$env:DB_HOST='<host Neon>'; $env:DB_PORT='5432'; $env:DB_SSL='true'
$env:DB_USER='<user>'; $env:DB_PASSWORD='<password>'; $env:DB_NAME='<database>'
$env:SEED_DEFAULT_PASSWORD='<mật khẩu demo mới, mạnh>'
npm run seed
npm run seed:scenario
```

Đăng nhập bằng `system.admin@example.com` hoặc `manager@example.com`. Không dùng lại mật khẩu ghi trong tài liệu, vì trang đã mở ra internet. Ngày trong dữ liệu demo tính từ hôm chạy lệnh, và `seed:scenario` chỉ chạy được một lần trên mỗi database.

## 6. Email (không bắt buộc)

Render miễn phí chặn cổng 465 và 587, nên không dùng được Gmail. Có thể dùng Brevo (300 email mỗi ngày): xác thực tên miền trong Brevo, tạo **SMTP key**, rồi thêm vào `taskpilot-api`:

```env
SMTP_HOST=smtp-relay.brevo.com
SMTP_PORT=2525
SMTP_SECURE=false
SMTP_USER=<login SMTP của Brevo>
SMTP_PASSWORD=<SMTP key>
SMTP_FROM=no-reply@tenmien.vn
```

## Giới hạn cần biết

- API và AI ngủ sau 15 phút không ai dùng, lần gọi đầu mất khoảng một phút. **Trước khi demo**, mở `https://api.tenmien.vn/api/v1/health` và địa chỉ `/health` của AI, đợi cả hai trả lời.
- File đính kèm mất khi API ngủ dậy hoặc deploy lại.
- Nhắc hạn hằng giờ chỉ chạy lúc API đang thức.
