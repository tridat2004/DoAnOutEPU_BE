# Task Core Service (NestJS)

Core service kiểu Jira-like cho:
- users
- projects
- tasks
- workload
- AI assignment proxy

## Cài thư viện

```bash
npm install
```

## Chạy local

```bash
cp .env.example .env
npm run start:dev
```

## Khoi tao tai khoan Admin

He thong khong mo API dang ky cong khai. Sau khi chay migration, tao tai khoan Admin dau tien bang bien moi truong trong `.env`:

```bash
npm run migration:run
npm run seed:admin
```

Seed co the chay lai: neu dung cung `ADMIN_EMAIL` va `ADMIN_USERNAME`, tai khoan Admin se duoc cap nhat va mo khoa.

## Seed role, permission va tai khoan demo

```bash
npm run seed
```

Lenh nay seed ma tran permission, project `DEMO` va cac tai khoan:

- `system.admin@example.com`: system role `ADMIN`
- `project.admin@example.com`: project role `admin`
- `manager@example.com`: project role `manager`
- `member@example.com`: project role `member`
- `viewer@example.com`: project role `viewer`

Mat khau chung lay tu `SEED_DEFAULT_PASSWORD`. Seed co the chay lai ma khong tao trung du lieu.

## Deploy

- Một server riêng, chạy cả hệ thống bằng Docker Compose: [deploy/README.md](deploy/README.md)
- Dịch vụ miễn phí (Vercel, Render, Neon): [deploy/FREE.md](deploy/FREE.md)

## Chạy test

```bash
npm test            # test nhanh, không cần database
npm run test:e2e    # chạy cả API thật qua HTTP, khoảng 1 phút
```

`test:e2e` cần PostgreSQL và Redis đang bật. Mỗi file test tự tạo một database riêng rồi xoá khi xong, dùng AI giả và máy chủ mail giả, nên không đụng dữ liệu đang có, không tốn quota Gemini và không gửi mail thật. Đặt `E2E_LOG=1` để xem log của ứng dụng.

Test giao diện nằm trong repo frontend.

## Thư viện chính đang dùng

- `@nestjs/common`
- `@nestjs/core`
- `@nestjs/platform-express`
- `@nestjs/config`
- `@nestjs/axios`
- `class-validator`
- `class-transformer`
- `rxjs`

## Các thư viện nên cài thêm khi lên phase tiếp theo

```bash
npm install @nestjs/typeorm typeorm pg
npm install @nestjs/jwt @nestjs/passport passport passport-jwt bcrypt
npm install @nestjs/swagger swagger-ui-express
npm install @nestjs/microservices amqplib amqp-connection-manager
```

## API base

- `GET /api/v1/health`
- `GET /api/v1/users`
- `GET /api/v1/projects`
- `GET /api/v1/tasks`
- `POST /api/v1/ai-assignment/recommend`

## Swagger

- UI: `http://localhost:3000/api/v1/docs`
- JSON: `http://localhost:3000/api/v1/docs-json`
