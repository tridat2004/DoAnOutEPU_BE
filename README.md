# TaskPilot – Quản lý dự án có AI hỗ trợ (Backend)

Đồ án tốt nghiệp: hệ thống quản lý dự án nội bộ theo kiểu Jira/Trello, dùng AI để gợi ý người làm, lập kế hoạch phân công và báo cáo rủi ro.

**Dùng thử: https://app.nguyentridat.id.vn**

| Phần | Công nghệ | Cổng khi chạy trên máy |
|---|---|---|
| **Backend (repo này)** | NestJS, TypeORM, PostgreSQL, Redis, Socket.IO | 3000 |
| [Giao diện](https://github.com/tridat2004/DoAnOutEPU_FE) | React, Vite, TypeScript | 5173 |
| [Dịch vụ AI](https://github.com/tridat2004/AI_AGENT_DATN) | FastAPI, Google Gemini hoặc Ollama | 8001 |

Giao diện chỉ gọi backend, backend mới gọi dịch vụ AI.

## Dùng thử trên web

| Email | Mật khẩu | Vai trò |
|---|---|---|
| `viewer@example.com` | `Seed123!` | Viewer, chỉ xem các project demo |

Máy chủ miễn phí sẽ ngủ khi không ai dùng, nên **lần đăng nhập đầu có thể mất khoảng một phút**. Dữ liệu trên trang là dữ liệu giả lập. Đây là tài khoản dùng chung, xin đừng đổi mật khẩu hay nhập thông tin thật.

**Xem project có sẵn**

1. Mở project **Customer Support CRM** hoặc **Commerce Platform**.
2. **Board:** task theo từng cột. Bấm vào task để xem mô tả, kỹ năng cần có và bình luận.
3. **Summary:** tiến độ và tải công việc của từng người.
4. **Timeline:** lịch của các task.

**Thử tính năng AI**

Viewer không được sửa project demo, nhưng là quản trị của project do mình tạo:

1. Bấm **New project**, chọn **Create with AI**.
2. Nhập tên và ý tưởng, để AI soạn bản nháp gồm mục tiêu, phạm vi và danh sách task.
3. Sửa lại nếu cần rồi bấm **Create project and tasks**.
4. Ở **Board** của project mới, thử **Suggest assignees** (gợi ý người làm cho một task) hoặc **Plan with AI agent** (lập kế hoạch cho nhiều task). AI chỉ chọn trong số thành viên của project, nên cần thêm thành viên trước để có người mà so sánh.

AI chỉ đề xuất, người dùng xem lại rồi mới áp dụng. Muốn thử đủ các vai trò, hãy chạy trên máy theo hướng dẫn bên dưới.

## Chạy trên máy

Cần Node.js 22, PostgreSQL và Redis.

**1. Backend**

```bash
npm install
cp .env.example .env
```

Tạo một database trống tên `task_core`, sửa `DB_*` và `REDIS_URL` trong `.env` cho khớp máy, rồi chạy:

```bash
npm run migration:run
npm run seed            # quyền, project DEMO và 5 tài khoản theo vai trò
npm run seed:scenario   # 4 project, 40 task và 12 nhân viên giả lập
npm run start:dev
```

`seed:scenario` chỉ chạy được một lần trên mỗi database.

**2. Giao diện:** làm theo README của [repo giao diện](https://github.com/tridat2004/DoAnOutEPU_FE), rồi mở http://localhost:5173.

**3. Dịch vụ AI:** làm theo README của [repo AI](https://github.com/tridat2004/AI_AGENT_DATN), cần key Gemini riêng. Không bật dịch vụ này thì các chức năng khác vẫn chạy, và gợi ý người làm chuyển sang tính bằng công thức.

### Tài khoản trên máy

Mật khẩu chung là giá trị `SEED_DEFAULT_PASSWORD` trong `.env`, mặc định `Seed123!`.

| Email | Vai trò | Dùng để thử |
|---|---|---|
| `system.admin@example.com` | Admin hệ thống | Tạo tài khoản, duyệt kỹ năng |
| `project.admin@example.com` | Project Admin | Quản lý project và thành viên |
| `manager@example.com` | Manager | Giao việc, gợi ý bằng AI, lập kế hoạch bằng agent |
| `member@example.com` | Member | Làm task, bình luận, nhận thông báo |
| `viewer@example.com` | Viewer | Chỉ xem |

Kịch bản demo chi tiết: [docs/DEMO-DATA.md](docs/DEMO-DATA.md).

Hệ thống không cho tự đăng ký. Admin tạo tài khoản, hoặc quản lý project mời qua email (cần cấu hình `SMTP_*`). Nếu không muốn dữ liệu demo, điền `ADMIN_*` trong `.env` rồi chạy `npm run seed:admin` để tạo admin đầu tiên. Lệnh này chạy lại được: trùng `ADMIN_EMAIL` và `ADMIN_USERNAME` thì tài khoản được cập nhật và mở khoá.

## API

Swagger khi chạy trên máy: http://localhost:3000/api/v1/docs. Trang này tắt ở môi trường production.

## Chạy test

```bash
npm test            # test nhanh, không cần database
npm run test:e2e    # chạy cả API thật qua HTTP, khoảng 1 phút
```

`test:e2e` cần PostgreSQL và Redis đang bật. Mỗi file test tự tạo một database riêng rồi xoá khi xong, dùng AI giả và máy chủ mail giả, nên không đụng dữ liệu đang có, không tốn quota Gemini và không gửi mail thật. Đặt `E2E_LOG=1` để xem log của ứng dụng.

Test giao diện nằm trong repo giao diện.

## Deploy

- Một server riêng, chạy cả hệ thống bằng Docker Compose: [deploy/README.md](deploy/README.md)
- Dịch vụ miễn phí (Vercel, Render, Neon): [deploy/FREE.md](deploy/FREE.md)

## Tài liệu

- Nghiệp vụ: [nghiep-vu-quan-ly-du-an.md](nghiep-vu-quan-ly-du-an.md)
