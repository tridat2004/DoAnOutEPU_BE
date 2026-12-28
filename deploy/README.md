# Deploy TaskPilot lên một server

Cả hệ thống (web, API, AI, PostgreSQL, Redis) chạy bằng Docker Compose trên một máy, dùng chung một tên miền. Caddy tự xin và gia hạn chứng chỉ HTTPS. Chỉ cổng 80 và 443 mở ra ngoài.

## Cần có

- Một VPS Ubuntu, nên từ 2 GB RAM (lúc build frontend tốn nhiều RAM nhất).
- Một tên miền có bản ghi `A` trỏ về IP của VPS. Phải trỏ xong trước khi chạy thì mới xin được HTTPS.
- Cổng 80 và 443 đã mở trong tường lửa.
- Docker đã cài: <https://docs.docker.com/engine/install/ubuntu/>

## Cài lần đầu

Ba repo phải nằm cạnh nhau và đúng tên thư mục:

```bash
mkdir taskpilot && cd taskpilot
git clone https://github.com/tridat2004/DoAnOutEPU_BE.git task-core-nestjs
git clone https://github.com/tridat2004/DoAnOutEPU_FE.git jira-v2-fe
git clone https://github.com/tridat2004/AI_AGENT_DATN.git ai-assignment-agent-fastapi

cd task-core-nestjs/deploy
cp .env.example .env
nano .env
docker compose up -d --build
```

Database được tạo bảng tự động mỗi lần API khởi động. Kiểm tra bằng `docker compose ps`, rồi mở `https://<tên miền>`.

## Tạo dữ liệu

Tạo role, quyền, tài khoản demo và các project demo. Mật khẩu này dùng chung cho mọi tài khoản demo, mà trang đã ở trên internet, nên **đừng dùng lại mật khẩu trong tài liệu**:

```bash
read -rsp 'Mat khau demo: ' SEED_DEFAULT_PASSWORD; export SEED_DEFAULT_PASSWORD
docker compose exec -e ALLOW_DEMO_SEED=true -e SEED_DEFAULT_PASSWORD api npm run seed
docker compose exec -e ALLOW_DEMO_SEED=true -e SEED_DEFAULT_PASSWORD api npm run seed:scenario
```

Đăng nhập bằng `system.admin@example.com` (admin) hoặc `manager@example.com`. Ngày trong dữ liệu demo tính từ hôm chạy lệnh, nên chạy sát ngày cần demo. `seed:scenario` chỉ chạy được một lần trên mỗi database.

## Cập nhật bản mới

```bash
cd taskpilot
for d in task-core-nestjs jira-v2-fe ai-assignment-agent-fastapi; do git -C $d pull; done
cd task-core-nestjs/deploy && docker compose up -d --build
```

## Sao lưu

```bash
docker compose exec -T db pg_dump -U taskpilot taskpilot > backup-$(date +%F).sql
docker compose cp api:/app/uploads ./uploads-$(date +%F)
```

## Khi có lỗi

| Hiện tượng | Xem |
|---|---|
| Không vào được trang, lỗi chứng chỉ | `docker compose logs web`. Thường do tên miền chưa trỏ đúng IP |
| `api` không lên | `docker compose logs api` |
| Suggest báo không phải AI xếp hạng | `docker compose logs ai`. Thường do sai `GEMINI_API_KEY` hoặc hết quota |

`docker compose down` tắt hệ thống và giữ dữ liệu. **Đừng thêm `-v`**: tuỳ chọn đó xoá cả database và file đã tải lên.

## Dùng PostgreSQL thuê ngoài

API hỗ trợ SSL qua `DB_SSL` (`true`, hoặc `no-verify` nếu nhà cung cấp dùng chứng chỉ tự ký). File Compose này dùng PostgreSQL chạy kèm, nên muốn đổi thì sửa các biến `DB_*` của `api`.
