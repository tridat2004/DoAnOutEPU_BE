# Nghiệp vụ: Hệ thống quản lý dự án nội bộ có AI hỗ trợ phân công

> Đồ án tốt nghiệp, dành cho một công ty (single-tenant, không có tầng Workspace).

## 1. Tổng quan

### 1.1 Bài toán

Khi giao việc, người quản lý thường phải tự nhớ ai biết gì và ai đang bận. Cách này có ba vấn đề:

- **Khó chọn đúng người**: thông tin kỹ năng nằm rải rác trong CV hoặc trong trí nhớ của quản lý.
- **Dễ gây quá tải**: một người có thể tham gia nhiều project, nhưng mỗi quản lý chỉ thấy project của mình.
- **Mất thời gian**: phân công cả một đợt công việc phải cân nhắc đồng thời kỹ năng, thời hạn và số giờ rảnh.

### 1.2 Mục tiêu

- Quản lý dự án và công việc nội bộ bằng board kiểu Kanban.
- Lưu kỹ năng của nhân viên theo một danh mục chung và tính tải công việc trên **tất cả** project.
- Dùng dữ liệu đó để gợi ý người làm và lập kế hoạch phân công, có giải thích lý do.

**Nguyên tắc chung: AI chỉ đề xuất, con người quyết định.**

### 1.3 Phạm vi

- Một công ty duy nhất. Tài khoản do Admin cấp hoặc tạo qua lời mời, không đăng ký công khai.
- Cấu trúc dữ liệu:

```
Hệ thống (1 công ty)
 ├── Danh mục kỹ năng
 ├── User ── Hồ sơ (kỹ năng, số giờ làm mỗi tuần)
 └── Project
      ├── Thành viên, lời mời
      └── Board → Column → Task
                            ├── Kỹ năng yêu cầu
                            ├── Comment (file đính kèm, reaction)
                            ├── File đính kèm
                            └── Lịch sử thay đổi
```

### 1.4 Thuật ngữ

| Thuật ngữ | Ý nghĩa |
|-----------|---------|
| Tải công việc | Số giờ đã được giao cho một người, chia theo từng ngày làm việc |
| Sức làm (capacity) | Số giờ một người có thể làm: số giờ mỗi tuần chia cho 5 ngày |
| Quá tải | Một ngày có số giờ được giao lớn hơn sức làm của ngày đó |
| Độ khớp kỹ năng | Mức đáp ứng kỹ năng mà task yêu cầu, từ 0 đến 1 |
| Agent | Chương trình dùng mô hình AI để tự chọn bước tiếp theo và gọi các công cụ có sẵn |

## 2. Phân quyền (RBAC)

### 2.1 Role cấp hệ thống

| Role | Mô tả |
|------|-------|
| `ADMIN` | Quản lý user và danh mục kỹ năng, xem toàn bộ project, xem log hệ thống |
| `USER` | Nhân viên, chỉ thấy project mình tham gia |

### 2.2 Role cấp project

Một user có thể có role khác nhau ở các project khác nhau.

| Role | Mô tả |
|------|-------|
| `admin` (Project Admin) | Toàn quyền trong project |
| `manager` | Có cùng bộ quyền với Project Admin. Người tạo project có role này và là chủ project (owner) |
| `member` | Tạo, sửa task, kéo thả, comment |
| `viewer` | Chỉ xem |

### 2.3 Ma trận quyền

| Hành động | Admin hệ thống | Project Admin / Manager | Member | Viewer |
|-----------|:---:|:---:|:---:|:---:|
| Tạo, khóa tài khoản, đặt lại mật khẩu | ✅ | ❌ | ❌ | ❌ |
| Duyệt danh mục kỹ năng | ✅ | ❌ | ❌ | ❌ |
| Xem tất cả project, khôi phục project đã xóa | ✅ | ❌ | ❌ | ❌ |
| Sửa, lưu trữ, xóa project | ✅ | ✅ | ❌ | ❌ |
| Thêm, mời, xóa thành viên, đổi role | ✅ | ✅ | ❌ | ❌ |
| Quản lý board, cột và bộ nhãn của project | ✅ | ✅ | ❌ | ❌ |
| Xác nhận kỹ năng yêu cầu của task | ✅ | ✅ | ❌ | ❌ |
| Dùng gợi ý người làm và agent lập kế hoạch | ✅ | ✅ | ❌ | ❌ |
| Tạo, sửa, giao task thủ công, kéo thả, gắn nhãn, checklist | ✅ | ✅ | ✅ | ❌ |
| Xóa, khôi phục task | ✅ | ✅ | Chỉ task mình tạo | ❌ |
| Comment | ✅ | ✅ | ✅ | ❌ |
| Xem board, task, tổng quan, tóm tắt AI | ✅ | ✅ | ✅ | ✅ |

Mọi tài khoản đang hoạt động đều tạo được project mới.

> **Lưu ý**: quyền luôn được kiểm tra ở **backend**. Ẩn nút ở frontend chỉ để dễ dùng, không phải bảo mật.

## 3. Chức năng quản lý dự án

### 3.1 Xác thực và tài khoản
- Đăng nhập, đăng xuất, tự đổi mật khẩu.
- Nhập sai mật khẩu 5 lần thì bị chặn 15 phút.
- Người quên mật khẩu yêu cầu liên kết đặt lại qua email. Liên kết dùng được một lần và hết hạn sau 30 phút. Đặt lại xong thì mọi thiết bị bị đăng xuất.
- Màn hình quên mật khẩu trả lời giống nhau dù email có tài khoản hay không, để không lộ ai có tài khoản. Mỗi tài khoản nhận tối đa 3 email trong 15 phút.
- Admin tạo tài khoản, sửa thông tin, khóa hoặc mở khóa, đặt lại mật khẩu, đổi role hệ thống. Hệ thống luôn giữ lại ít nhất một Admin đang hoạt động.

### 3.2 Project
- Tạo, sửa, lưu trữ (archive), xóa mềm và khôi phục.
- Trạng thái: `PLANNING`, `ACTIVE`, `ON_HOLD`, `COMPLETED`.
- Project đã lưu trữ chỉ được xem, không được sửa.
- Thành viên có thể tự rời project, trừ chủ project.
- Khi một người rời hoặc bị xóa khỏi project, task, bình luận và lịch sử vẫn giữ tên họ. Người đó không xem được project nữa và không được giao thêm task. Task chưa xong do Manager giao lại cho người khác.

### 3.3 Mời thành viên
Quản lý thêm người đã có tài khoản, hoặc mời người mới qua email:

1. Quản lý nhập email, chọn role và có thể điền trước kỹ năng (nhập tay hoặc lấy từ CV).
2. Hệ thống gửi email chứa đường dẫn, có hiệu lực 7 ngày và chỉ dùng được một lần.
3. Người được mời mở đường dẫn, kiểm tra lại kỹ năng, tạo tài khoản rồi vào project.

Lời mời mất hiệu lực nếu bị thu hồi, project bị lưu trữ hoặc người mời không còn quyền quản lý.

Để tránh gửi mail tràn lan: mỗi email chỉ có một lời mời đang chờ trong một project (muốn gửi lại thì thu hồi lời mời cũ), mỗi người gửi tối đa 20 lời mời và mỗi email nhận tối đa 5 lời mời trong 24 giờ.

Khi thêm thành viên, hệ thống gợi ý tối đa 5 người ngoài project, dựa trên kỹ năng mà các task đang mở cần (80%) và mức rảnh trong thời gian của project (20%).

### 3.4 Board và cột
- Mỗi project có một hoặc nhiều board.
- Thêm, đổi tên, sắp xếp, xóa cột. Có thể đặt giới hạn số task trong một cột (WIP).
- Khi có người thay đổi board, những người đang mở board đó thấy cập nhật ngay.

### 3.5 Task

| Trường | Ghi chú |
|--------|---------|
| Mã task | Tự sinh theo mã project, ví dụ `CRM-4` |
| Tiêu đề | Bắt buộc |
| Mô tả | Rich text |
| Loại task | Theo danh sách chung |
| Người làm | Không có hoặc **một người**, phải là thành viên project |
| Người tạo | Tự ghi nhận |
| Ngày bắt đầu, hạn hoàn thành | Dùng để tính tải công việc |
| Giờ ước tính, giờ còn lại | Dùng để tính tải công việc |
| Độ ưu tiên | Low / Medium / High / Urgent |
| Trạng thái | Chính là cột chứa task |
| Kỹ năng yêu cầu | Tối đa 20 kỹ năng, mỗi kỹ năng có mức từ 1 đến 5 |
| File đính kèm | Tối đa 20 MB mỗi file |
| Nhãn | Tối đa 10 nhãn mỗi task. Mỗi project có bộ nhãn riêng (tên và màu, tối đa 50 nhãn), hiện trên thẻ ở board |
| Checklist | Tối đa 50 mục, mỗi mục đánh dấu xong hoặc chưa. Thẻ ở board hiện tiến độ, ví dụ 2/5 |

Chức năng đi kèm: kéo thả giữa các cột, comment có file đính kèm (tối đa 10 MB mỗi file), reaction và @mention thành viên project, lịch sử thay đổi, thùng rác.

### 3.6 Các cách xem và lọc
- **List**: tìm theo từ khóa; lọc theo trạng thái, độ ưu tiên, người làm.
- **Board**: lọc theo người làm, nhãn, task của tôi, đã xong hay chưa, quá hạn, sắp đến hạn.
- **Timeline**: xem theo tuần, tháng, quý.

### 3.7 Thông báo
Thông báo trong ứng dụng, hiện ngay khi:
- Được giao task
- Task có comment mới (gửi cho người làm và người tạo task)
- Lời mời qua email được chấp nhận: người mới nhận thông báo đã vào project, người mời nhận thông báo lời mời được chấp nhận
- Được nhắc tên (@mention) trong comment. Chỉ thành viên project nhận được. Khi sửa comment, chỉ người mới được nhắc thêm nhận thông báo
- Task được giao đến hạn hôm nay hoặc ngày mai mà chưa xong. Hệ thống kiểm tra mỗi giờ, mỗi người được nhắc một lần cho mỗi hạn
- Task được giao đã quá hạn mà chưa xong. Mỗi người được báo một lần cho mỗi hạn, chỉ với task quá hạn trong 7 ngày gần nhất
- Task mình tạo được người khác hoàn thành
- Hạn của task thay đổi
- Được thêm vào project

Mỗi người tự bật hoặc tắt từng loại thông báo trong trang hồ sơ, riêng cho trong ứng dụng và qua email. Mặc định thông báo trong ứng dụng bật, email tắt. Gửi email lỗi không ảnh hưởng đến thao tác tạo ra thông báo.

### 3.8 Nhật ký hoạt động
- Ghi lại ai, làm gì, trên đối tượng nào, lúc nào.
- Xem theo project. Admin xem được toàn hệ thống.

### 3.9 Tổng quan project
- Số task theo trạng thái và độ ưu tiên, số task quá hạn.
- Tải công việc của từng thành viên trong 14 ngày tới.
- Tóm tắt và đánh giá rủi ro bằng AI (mục 5.5).

## 4. Kỹ năng và tải công việc

Đây là dữ liệu đầu vào cho phần gợi ý ở mục 5.

### 4.1 Hồ sơ nhân viên
- Giới thiệu ngắn, số giờ làm mỗi tuần (mặc định 40), danh sách kỹ năng.
- Mỗi kỹ năng có mức từ 1 đến 5, do nhân viên **tự khai**.

### 4.2 Danh mục kỹ năng
- Mọi kỹ năng đều lấy từ một danh mục chung, để "ReactJS" và "React" được hiểu là một.
- Kỹ năng có trạng thái `approved` (đã duyệt) hoặc `pending` (chờ duyệt).
- Admin duyệt, đổi tên, gộp kỹ năng trùng, hoặc xóa kỹ năng chưa được dùng.

### 4.3 Nhập kỹ năng từ CV
1. Nhân viên tải CV lên (PDF, DOCX hoặc TXT, tối đa 5 MB) hoặc dán nội dung.
2. AI đọc CV, trả về kỹ năng, mức đề xuất và **câu trích trong CV** làm bằng chứng.
3. Kỹ năng được chia thành hai nhóm: đã có trong danh mục, và mới.
4. Nhân viên chọn kỹ năng muốn giữ. Kỹ năng mới được thêm vào danh mục ở trạng thái chờ duyệt.

Kỹ năng mềm như "teamwork" bị loại, vì không so được với yêu cầu của task.

### 4.4 Kỹ năng yêu cầu của task
- Quản lý chọn thủ công hoặc nhờ AI đề xuất từ tiêu đề và mô tả, sau đó **xác nhận**.
- Nếu tiêu đề hoặc mô tả thay đổi, kỹ năng đã xác nhận bị coi là cũ và phải xác nhận lại trước khi xin gợi ý người làm.

### 4.5 Cách tính tải công việc
1. Lấy số giờ còn lại của task (nếu trống thì dùng giờ ước tính), chia đều cho các ngày làm việc từ ngày bắt đầu đến hạn. Thứ bảy và Chủ nhật không tính.
2. Phần thời gian đã qua được bỏ đi. Với task quá hạn, số giờ còn lại dồn vào thời gian từ hôm nay đến ngày làm việc gần nhất.
3. Cộng số giờ mỗi ngày của tất cả task chưa xong, trên **mọi project đang hoạt động**.
4. Ngày nào có tổng số giờ lớn hơn sức làm thì ngày đó quá tải.

**Ví dụ**: một người làm 40 giờ/tuần, tức 8 giờ/ngày. Trong cùng một tuần, người đó có task 35 giờ ở project SHOP và task 35 giờ ở project CRM. Mỗi ngày phải làm 7 + 7 = 14 giờ, vượt 6 giờ. Cả tuần vượt 30 giờ.

Khi lưu một phân công gây quá tải, hệ thống cảnh báo số ngày và số giờ vượt. Người dùng phải xác nhận thì mới lưu được.

**Giới hạn**: chưa tính ngày nghỉ phép và ngày lễ. Task thiếu ngày hoặc thiếu số giờ thì không tính được, và hệ thống báo rõ là chưa đủ dữ liệu.

## 5. AI hỗ trợ

### 5.1 Tổng hợp

| Chức năng | Ai dùng | Có gọi mô hình AI không |
|-----------|---------|:---:|
| Gợi ý người làm cho một task | Project Admin / Manager | Có |
| Agent lập kế hoạch phân công | Project Admin / Manager | Có |
| Đề xuất kỹ năng cho task | Project Admin / Manager | Có |
| Nhập kỹ năng từ CV | Nhân viên; quản lý khi mời người | Có |
| Tóm tắt và rủi ro project | Người xem được project | Có |
| Tạo bản nháp project | Mọi tài khoản đang hoạt động | Có |

Mô hình dùng Google Gemini, hoặc mô hình chạy nội bộ qua Ollama.

### 5.2 Gợi ý người làm
**Điều kiện**: task đã có ít nhất một kỹ năng được xác nhận. Ứng viên là thành viên project đang hoạt động và có quyền sửa task.

**Các bước**
1. Hệ thống tính số liệu của từng ứng viên: độ khớp kỹ năng, giờ quá tải nếu nhận task, số task đang mở và đang quá hạn.
2. Hệ thống loại người không khớp kỹ năng nào hoặc khai 0 giờ mỗi tuần, rồi gửi tối đa 20 người cho mô hình AI.
3. AI đọc tiêu đề, mô tả task, số liệu trên và tối đa 5 task gần đây mỗi người đã hoàn thành trong cùng project. AI chọn và xếp hạng tối đa 3 người, kèm điểm phù hợp (0-100), lý do và rủi ro.
4. Hệ thống kiểm tra kết quả: đúng số người, không trùng, đều nằm trong danh sách đã gửi. Số giờ quá tải hiển thị luôn lấy từ hệ thống, không lấy từ AI.
5. Quản lý chọn một người để giao. Nếu task đã thay đổi sau khi gợi ý, hệ thống yêu cầu tính lại.

**Quyền riêng tư**: hệ thống không gửi các trường tên, email và mã tài khoản của ứng viên. Mỗi người được thay bằng mã M1, M2...

**Khi AI lỗi hoặc quá 40 giây**: hệ thống xếp hạng bằng công thức dự phòng và ghi rõ trên màn hình là kết quả này không do AI xếp.

> Điểm dự phòng = 70% độ khớp kỹ năng + 20% khả năng nhận thêm việc + 10% mức độ đúng hạn

- **Độ khớp kỹ năng**: trung bình của (mức đang có / mức yêu cầu), mỗi kỹ năng tối đa là 1.
- **Khả năng nhận thêm việc**: giảm dần theo số giờ quá tải nếu nhận task. Nếu thiếu lịch thì tạm tính theo số task đang mở.
- **Mức độ đúng hạn**: giảm dần theo số task đang quá hạn, từ 5 task trở lên thì bằng 0.

### 5.3 Agent lập kế hoạch phân công
Dùng khi cần giao **nhiều task cùng lúc**, tối đa 20 task mỗi lần.

**Đầu vào**: các task cần giao, danh sách thành viên, kỹ năng và tải công việc từng ngày.

**Cách làm việc**: agent tự quyết định gọi công cụ nào, trong số bước giới hạn (mặc định 12):

| Công cụ | Tác dụng |
|---------|----------|
| `get_backlog` | Xem các task cần giao và các thành viên |
| `find_candidates` | Xếp hạng người phù hợp cho một hoặc nhiều task |
| `get_member` | Xem kỹ năng và những ngày bận nhất của một người |
| `check_plan` | Kiểm tra bản nháp có gây quá tải hay lệch kỹ năng không |
| `submit_plan` | Nộp kế hoạch cuối cùng |

**Kiểm soát kết quả**:
- Độ khớp kỹ năng, số giờ rảnh và quá tải đều do chương trình tính, không do mô hình tự nghĩ ra.
- Kế hoạch phải có đủ mọi task, và không được giao cho người không có kỹ năng nào phù hợp. Kế hoạch sai bị trả lại để agent sửa.
- Nếu hết số bước mà chưa có kế hoạch hợp lệ, hệ thống dùng thuật toán chọn lần lượt người có điểm cao nhất, và báo rõ kết quả này không phải do agent tạo.

**Đầu ra**: người đề xuất cho từng task, lý do, cảnh báo và các bước agent đã làm. Quản lý xem lại rồi mới áp dụng, và việc kiểm tra quá tải vẫn chạy khi lưu.

### 5.4 Đề xuất kỹ năng và tạo bản nháp project
- **Kỹ năng cho task**: chỉ chọn trong các kỹ năng đã duyệt. Quản lý xem lại rồi xác nhận.
- **Bản nháp project**: từ tên và ý tưởng, AI viết mục tiêu, phạm vi và danh sách task gợi ý. Người dùng sửa lại trước khi tạo.

### 5.5 Tóm tắt và rủi ro project
- Tóm tắt tình hình, mức độ sức khỏe, rủi ro chính và việc nên làm.
- Chỉ tạo khi người dùng yêu cầu.

### 5.6 Quy tắc chung cho AI
1. AI không tự thay đổi dữ liệu công việc. Mọi đề xuất phải được người dùng xác nhận.
2. Kết quả của AI phải qua kiểm tra trước khi hiển thị. Kết quả sai định dạng hoặc nhắc đến dữ liệu không tồn tại sẽ bị loại.
3. Điểm gợi ý là đánh giá của AI về mức phù hợp với một task, dựa trên dữ liệu đã khai, không phải đánh giá năng lực nhân viên.
4. Khi dịch vụ AI lỗi, người dùng vẫn chọn kỹ năng, giao việc và quản lý dự án thủ công được.

## 6. Luồng nghiệp vụ chính

### 6.1 Giao một task có gợi ý
1. Quản lý tạo task, điền ngày và số giờ.
2. Chọn kỹ năng yêu cầu hoặc nhờ AI đề xuất, rồi xác nhận.
3. Bấm gợi ý người làm, xem tối đa 3 ứng viên do AI chọn cùng lý do và rủi ro.
4. Chọn một người. Nếu gây quá tải thì xác nhận hoặc chọn người khác.
5. Người được giao nhận thông báo, board của mọi người tự cập nhật.

### 6.2 Lập kế hoạch cho nhiều task
1. Quản lý mở board, chọn "Plan with AI agent" và chọn task.
2. Theo dõi từng bước agent thực hiện.
3. Xem kế hoạch, lý do và cảnh báo.
4. Áp dụng. Task gây quá tải phải được xác nhận riêng.

### 6.3 Thêm người mới
1. Quản lý gửi lời mời, có thể kèm kỹ năng lấy từ CV.
2. Người mới tạo tài khoản và kiểm tra lại kỹ năng.
3. Admin duyệt các kỹ năng mới trong danh mục.
4. Người mới xuất hiện trong gợi ý khi có task phù hợp.

## 7. Quy tắc nghiệp vụ quan trọng

1. Task chỉ được giao cho thành viên của project đó tại thời điểm giao.
2. Chủ project không thể rời hoặc bị xóa khỏi project, và không thể bị đổi role.
3. Không xóa cứng user, chỉ khóa tài khoản. Dữ liệu và lịch sử cũ được giữ nguyên.
4. Project và task dùng **xóa mềm**, có thể khôi phục.
5. User không truy cập được project mình không tham gia, trừ Admin hệ thống.
6. Chỉ xóa được cột khi cột không còn task, kể cả task trong thùng rác. Board phải còn ít nhất một cột.
7. Phân công gây quá tải phải được xác nhận rõ ràng.
8. Người dùng chỉ sửa được hồ sơ kỹ năng của mình, trừ Admin hệ thống.

## 8. Yêu cầu phi chức năng

- **Bảo mật**: mật khẩu được hash bằng bcrypt; access token và refresh token lưu trong cookie httpOnly; giới hạn số lần đăng nhập sai theo tài khoản và theo địa chỉ IP; giới hạn số request mỗi phút theo IP và số lần gọi AI mỗi phút theo người dùng; header bảo mật (Helmet); khoá chung giữa backend và AI service khi triển khai; kiểm tra dữ liệu đầu vào; giới hạn dung lượng file.
- **Toàn vẹn dữ liệu**: khi hai người cùng giao việc hoặc sửa một task, hệ thống phát hiện xung đột và yêu cầu tải lại.
- **Hiệu năng**: phân trang danh sách; lưu tạm kết quả AI để không gọi lại với cùng dữ liệu.
- **Độ sẵn sàng của AI**: có giới hạn thời gian chờ và có thể cấu hình mô hình dự phòng khi mô hình chính bận.
- **Realtime**: thông báo và board cập nhật qua Socket.IO.
- **Chất lượng**: tài liệu API bằng Swagger, test tự động cho backend và dịch vụ AI.

## 9. Đánh giá phần AI

Mục 9.1 đến 9.4 đánh giá việc phân công nhiều task cùng lúc. Mục 9.5 đánh giá gợi ý người làm cho một task.

### 9.1 Cách đánh giá

So sánh bốn cách phân công trên cùng bộ dữ liệu:

| Cách | Mô tả |
|------|-------|
| Chỉ xét kỹ năng | Chọn người khớp kỹ năng nhất, không biết tải ở project khác. Đây là **mô phỏng** vấn đề nêu ở mục 1.1, không phải số đo từ người thật |
| Thuật toán | Giao lần lượt từng task cho người có điểm cao nhất, ưu tiên người không bị quá tải. Đây là thuật toán dự phòng của agent |
| Agent | Agent ở mục 5.3, mô hình `gemini-3.1-flash-lite`, mỗi kịch bản chạy 3 lần rồi lấy trung bình |
| Thủ công | Một người đọc đề và tự phân công |

- **Dữ liệu**: 12 kịch bản giả lập với 120 task, chia đều cho ba mức tải ban đầu: nhẹ (khoảng 20%), vừa (50%) và căng (80%). Mỗi kịch bản có 7 người và 8 đến 12 task trong hai tuần làm việc.
- **Tính khách quan**: kịch bản và cách đo được chốt trước khi chạy agent. Phần chấm điểm được viết tách khỏi phần tính toán của agent.
- **Quá tải thêm**: chỉ tính phần do kế hoạch gây ra, không tính phần đã quá tải từ trước.

### 9.2 Kết quả trên 12 kịch bản

Số giờ và số ngày là trung bình trên một kịch bản.

| Cách phân công | Độ khớp kỹ năng | Giờ quá tải thêm | Ngày quá tải thêm | Task có người làm |
|---|:---:|:---:|:---:|:---:|
| Chỉ xét kỹ năng | **89,8%** | 44,3 | 10,9 | **91,7%** |
| Thuật toán | 85,7% | 38,5 | **8,8** | **91,7%** |
| Agent | 85,4% | **33,1** | 9,1 | 86,9% |

Giờ quá tải thêm theo từng mức tải:

| Cách phân công | Nhẹ | Vừa | Căng |
|---|:---:|:---:|:---:|
| Chỉ xét kỹ năng | 20,6 | 30,2 | 82,2 |
| Thuật toán | 13,9 | 25,6 | 76,0 |
| Agent | 12,2 | 25,6 | 61,6 |

Độ ổn định của agent:
- Cả 36 lượt chạy thành công đều tự nộp được kế hoạch hợp lệ, không cần thuật toán dự phòng.
- Có thêm 4 lượt bị lỗi do mô hình phản hồi quá chậm và phải chạy lại (4 trên tổng số 40 lượt).
- Trung bình 7,2 bước. Thời gian mô hình xử lý có trung vị 13,4 giây, lâu nhất 24,7 giây.
- Chỉ 1 trên 12 kịch bản cho cùng một kế hoạch ở cả 3 lần chạy.

### 9.3 Kết quả phân công thủ công

Một người làm 3 kịch bản, mỗi mức tải một kịch bản. Bảng dưới chỉ so trên 3 kịch bản này.

| Cách phân công | Độ khớp kỹ năng | Giờ quá tải thêm | Task có người làm |
|---|:---:|:---:|:---:|
| Thủ công | 86,5% | 35,3 | 76,7% |
| Chỉ xét kỹ năng | 86,6% | 36,8 | 86,7% |
| Thuật toán | 80,5% | 30,3 | 86,7% |
| Agent | 79,6% | 28,5 | 84,4% |

Thời gian phân công thủ công chưa được đo.

### 9.4 Nhận xét

1. **Xét thêm tải công việc giúp giảm quá tải.** So với chỉ xét kỹ năng, thuật toán giảm 13% số giờ quá tải thêm với cùng số task được giao, đổi lại độ khớp kỹ năng thấp hơn 4,1 điểm phần trăm.
2. **Agent chưa tốt hơn thuật toán một cách rõ ràng.** Agent gây ít giờ quá tải hơn ở 7 kịch bản, bằng ở 2 và nhiều hơn ở 3. Tuy nhiên một phần là do agent để trống nhiều task hơn, nhất là khi đội đang căng (86,1% so với 95,8% task có người làm).
3. **Hai cách phù hợp với hai nhu cầu.** Thuật toán nhanh và luôn cho cùng kết quả. Agent giải thích được lý do và biết để trống task khi giao thêm sẽ gây quá tải, nhưng chậm hơn và kết quả có thể thay đổi giữa các lần chạy. Vì vậy kế hoạch của agent luôn cần người quản lý xem lại.
4. **Người làm thủ công chọn kỹ năng tốt nhưng khó theo dõi tải.** Độ khớp kỹ năng cao hơn thuật toán, nhưng gây nhiều giờ quá tải hơn dù giao ít task hơn. Mẫu này còn quá nhỏ để kết luận chung.

### 9.5 Gợi ý người làm cho một task: AI so với công thức

So sánh AI (mục 5.2, mô hình `gemini-3.1-flash-lite`) với công thức dự phòng trên 24 task giả lập. AI chạy 3 lần mỗi task. Task, đáp án và cách chấm được chốt trước khi gọi mô hình.

**12 task thông thường**: mỗi kịch bản ở mục 9.1 lấy một task mà hai người dẫn đầu theo công thức sát điểm nhau nhất. Phần này không có đáp án, chỉ so số liệu của người được chọn.

| Cách chọn | Độ khớp kỹ năng | Giờ quá tải của người được chọn | Chọn người thua kém rõ ràng |
|---|:---:|:---:|:---:|
| Công thức | 82,3% | **4,4** | **0%** |
| AI | 82,3% | 5,1 | 2,8% (1/36 lượt) |

"Thua kém rõ ràng" nghĩa là có người khác không kém ở cả kỹ năng, quá tải, task quá hạn, và hơn ở ít nhất một mục.

**12 ca khó**: tự viết, mỗi ca có 3 ứng viên và một đáp án định trước.

| Nhóm (mỗi nhóm 4 ca) | Công thức chọn đúng | AI chọn đúng |
|---|:---:|:---:|
| Kỹ năng và tải như nhau, một người từng làm việc tương tự | 33% | **100%** (12/12 lượt) |
| Mô tả task cần thêm một kỹ năng không nằm trong danh sách yêu cầu | 33% | **100%** (12/12 lượt) |
| Kiểm soát: chỉ cần số liệu là chọn được | 100% | 100% (12/12 lượt) |

Ở hai nhóm đầu, cả 3 ứng viên bằng điểm công thức, nên 33% là xác suất chọn trúng ngẫu nhiên.

**Độ ổn định**: 23/24 task có cùng người đứng đầu ở cả 3 lần chạy, 19/24 task có cùng thứ tự cả danh sách. Thời gian trung vị 1,2 giây, lâu nhất 7,0 giây. 2 trên 74 lần gọi bị lỗi và phải chạy lại. Khi chạy thật, hệ thống tự thử lại, nếu vẫn lỗi thì dùng công thức.

**Nhận xét**
1. **AI có ích khi thông tin nằm trong chữ.** AI dùng được mô tả task và việc từng làm, là hai thứ công thức không xét tới. Hai nhóm ca đầu được viết để kiểm tra đúng khả năng này, nên không có nghĩa là AI đúng 100% trong thực tế.
2. **Khi chỉ có số liệu, AI không tốt hơn công thức.** Độ khớp kỹ năng bằng nhau, còn giờ quá tải của AI nhỉnh hơn.
3. **AI có lúc xem nhẹ quá tải.** Ở một task, cả 3 lần AI đều chọn người quá tải 21,6 giờ thay vì người quá tải 13,2 giờ có cùng độ khớp, vì mức kỹ năng cao hơn và ít task quá hạn hơn. Vì vậy màn hình luôn hiện số giờ quá tải do hệ thống tính, và quản lý là người quyết định.

### 9.6 Giới hạn

- Dữ liệu là giả lập, chưa kiểm chứng trên công việc thật của một công ty.
- Chỉ có một người làm phần thủ công, và người đó thuộc nhóm phát triển.
- Các ca khó ở mục 9.5 do nhóm phát triển tự viết và số lượng ít, chỉ cho thấy AI làm được gì, không phải tỉ lệ đúng trên thực tế.
- Chỉ thử một mô hình. Mô hình khác có thể cho kết quả khác.
- Các chỉ số không đo được những yếu tố như kinh nghiệm với từng phần việc hay mong muốn của nhân viên.

Mã nguồn, dữ liệu từng lượt chạy và báo cáo nằm trong thư mục `evaluation/` của dịch vụ AI.

## 10. Hướng phát triển

- Phòng ban và thống kê theo phòng ban
- Tính ngày nghỉ phép và ngày lễ vào tải công việc
- Quản lý sprint đầy đủ (bắt đầu, kết thúc, burndown). Hiện agent chỉ lập kế hoạch phân công, chưa có đối tượng sprint riêng
- Epic, theo dõi thời gian làm, tích hợp GitHub hoặc Slack, nhiều công ty trên một hệ thống

## 11. Các bảng dữ liệu

| Nhóm | Bảng |
|------|------|
| Người dùng và quyền | `users`, `user_profiles`, `roles`, `permissions`, `role_permissions` |
| Project | `projects`, `project_members`, `project_invitations` |
| Board | `boards`, `board_columns` |
| Task | `tasks`, `task_types`, `task_statuses`, `priorities`, `task_histories`, `labels`, `task_labels`, `task_checklist_items` |
| Trao đổi | `task_comments`, `task_comment_attachments`, `task_comment_reactions` |
| Kỹ năng | `skills`, `skill_aliases`, `user_skills`, `task_skills`, `task_skill_state` |
| AI | `ai_assignment_logs` (lưu các lần gợi ý và kết quả áp dụng) |
| Hệ thống | `notifications`, `notification_preferences`, `activity_logs` |

Phiên đăng nhập và số lần đăng nhập sai được lưu trong Redis.
