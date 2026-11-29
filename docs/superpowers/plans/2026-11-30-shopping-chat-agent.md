# Kế hoạch triển khai chatbot tư vấn mua sắm Nexora

Ngày lập 30/11/2026, đối chiếu mã nguồn trên nhánh `remake-UI`. Tài liệu dùng để chia việc. Các giao diện và tiêu chí bên dưới là thiết kế cần triển khai.

## Tiến độ bàn giao ngày 30/11/2026

**Trạng thái: đã có mã cho luồng P0 và P1, đang dở kiểm thử và cải thiện tìm kiếm. Chưa nghiệm thu hoàn chỉnh.** Người dùng đã tạm dừng triển khai và yêu cầu ghi lại trạng thái. Các checkbox bên dưới vẫn là danh sách công việc/tiêu chí gốc, chưa được đánh dấu hoàn thành toàn bộ.

Trên nhánh `remake-UI`, các thay đổi chatbot và tài liệu vẫn nằm trong working tree. Nhiều file mới đang ở trạng thái untracked. Chưa stage, commit hay push. Agent tiếp theo phải xem `git status --short --untracked-files=all` và giữ toàn bộ thay đổi hiện có trước khi tiếp tục.

### Đã triển khai

| Gói              | Mã đã có và bằng chứng                                                                                                                                                                                                                                              | Còn kiểm tra                                                                                                                             |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| A – Retrieval    | `ai-agent/src/shopping/retrieval/` có indexer, CLIP văn bản/ảnh, Qdrant và gộp thứ hạng. Đã lập chỉ mục thật từ dump, alias `shopping_products` trỏ tới collection `shopping_products_a05a8c6fe55e` với 500 sản phẩm và 500 ảnh.                                    | Chất lượng truy vấn tiếng Việt chưa đạt mục tiêu. Indexer batch ảnh được sửa sau lần chạy thật và chưa được lập chỉ mục lại để xác nhận. |
| B – Python agent | `ai-agent/src/shopping/main.py` và `agent/` có endpoint plan/respond dùng DeepSeek. Các lượt thực tế đã gọi DeepSeek, tìm theo chữ và ảnh.                                                                                                                          | Kiểm tra thêm tính ổn định JSON, chất lượng tư vấn, lỗi provider và tương thích các thay đổi retrieval tiếp theo.                        |
| C – Catalog      | `backend/src/catalog/products/` có `resolveChatProducts`, tra ID nguồn, lọc giá/tồn/option trên cùng SKU và trả giá hiện tại.                                                                                                                                       | Ca lọc option đã có unit test. DB local lúc thử không có SKU với giá trị option để xác nhận lọc màu trực tiếp.                           |
| D – API và Redis | `backend/src/shopping-chat/` có AuthGuard, GET/DELETE conversation, POST JSON/multipart, TTL 1.800 giây, retry theo `clientMessageId`, khóa và kiểm tra phản hồi đến muộn. Ngữ cảnh ảnh lưu vector trong Redis.                                                     | Chạy lại toàn bộ kiểm tra sau thay đổi cuối, kiểm tra thêm hai thiết bị và các tình huống hết hạn thực tế.                               |
| E – Widget       | `frontend/src/features/shopping-chat/` có yêu cầu đăng nhập, chat, thẻ sản phẩm và gửi ảnh. Đã xem trình duyệt với tài khoản thử nghiệm, tìm chữ, hỏi lại mẫu thứ hai, F5 khôi phục lịch sử, gửi ảnh và hỏi tiếp với giá dưới 1 triệu. Tài khoản thử nghiệm đã xóa. | Chạy lại browser sau thay đổi lint/đổi tài khoản cuối. Chưa xác nhận đầy đủ hành vi hai thiết bị, lỗi và mọi kích thước màn hình.        |

### Kết quả kiểm tra đã ghi nhận

- Backend toàn bộ `npm test` từng đạt **139 passed, 12 skipped** trước một số chỉnh sửa cuối. Các test liên quan chat và Catalog sau đó được agent báo đạt **15 ca**. Backend typecheck và lint được agent báo đạt sau sửa lỗi. Cần chạy lại trên trạng thái cuối trước bàn giao.
- Frontend `npm run lint` và `npm run build` được agent báo đạt sau sửa. Build cảnh báo bundle khoảng 783 kB. Cần xác nhận lại trên trạng thái cuối.
- Python `pytest ai-agent/src/shopping/tests -q` từng đạt **6 ca**. Kết quả này có trước một số thay đổi cuối về prompt và cần chạy lại.
- Đã xem widget và trò chuyện trên browser local. Khi thử ảnh, lần đầu đường dẫn tệp thử bị gõ sai, sau đó gửi tệp catalog hợp lệ và nhận thẻ, tiếp theo lọc giá dưới 1 triệu. Ảnh thử là ảnh catalog; chưa đánh giá đủ ảnh chụp khác ảnh catalog.
- Đã kiểm tra `docker compose config --quiet` và `git diff --check` trong lúc triển khai. Cần chạy lại sau khi hoàn thiện.

### Việc ưu tiên cho agent tiếp theo

1. **Nâng chất lượng retrieval và đánh giá lại.** Bộ [đánh giá retrieval](../../../ai-agent/src/shopping/tests/retrieval-eval-v1.md) ghi 6/20 truy vấn dương tiếng Việt có sản phẩm được gán nhãn trong top 5, tức Recall@5 = 0,30. Đây là phép đo retrieval, chưa phải độ chính xác cuối của chatbot. Điểm CLIP của câu không có sản phẩm chồng lấn với câu có sản phẩm, nên chưa có ngưỡng cosine đáng tin cậy. Phép thử trùng từ khóa tiếng Anh đạt 20/20 trên tập có thiên lệch vì câu được viết theo tên sản phẩm, chỉ là tín hiệu để nghiên cứu. Cần thử kết hợp truy vấn tiếng Anh/tìm từ khóa và đánh giá bằng tập độc lập, rồi kiểm tra lại cả kết quả rỗng và xếp hạng chatbot. Không báo đạt mục tiêu Recall@5 80% khi chưa có bằng chứng.
2. **Xác nhận tích hợp sau các sửa cuối.** Chạy backend typecheck/lint/build/test, frontend lint/typecheck/build và Python tests. Đặc biệt kiểm tra tương thích `selectedSourceIds`, giá live sau khi thay đổi, reference mẫu thứ hai, retry cùng ID nhưng payload khác, xóa/hết hạn khi agent đang xử lý, và login/logout/chuyển tài khoản.
3. **Hoàn tất P1 và F12.** Kiểm thử ảnh mới, kết hợp chữ/ảnh, dùng lại ảnh sau F5 và thiết bị khác, kiểm tra ảnh sai định dạng/quá lớn. Thử TTL Redis thực tế và xác nhận đọc lịch sử không gia hạn. Đo thời gian trả lời và ghi rõ kết quả.
4. **Rà soát các thay đổi và hướng dẫn chạy.** Xem [hướng dẫn local](../../SHOPPING_CHAT.md), đối chiếu code thực tế, chạy `docker compose config --quiet`, kiểm tra diff và link. Không khôi phục dump hoặc reseed DB đang dùng.

Môi trường đã dùng gồm Conda `nexora-shopping` (Python 3.12), PostgreSQL local, Redis và Qdrant. Tại thời điểm ghi, các container `nexora-postgres-1`, `nexora-redis-1`, `nexora-qdrant-1` đang chạy; các cổng thử nghiệm 3001, 5174 và 8011 cũng đang có process lắng nghe. Xác minh lại trước khi dùng, tránh dừng hoặc ghi đè tiến trình không thuộc phiên kiểm thử. Hướng dẫn lệnh lập chỉ mục và chạy dịch vụ nằm trong `docs/SHOPPING_CHAT.md`. Khóa DeepSeek lấy từ cấu hình server hiện có và không được ghi ra báo cáo.

### Cập nhật phiên ngày 30/11/2026 (tiếp theo)

**Retrieval tiếng Việt đã vượt mục tiêu bằng cách thay text encoder.** Trước đó CLIP multilingual đạt 0,30 kể cả khi truy vấn tiếng Anh, chứng tỏ encoder là nút thắt. Đổi sang `intfloat/multilingual-e5-base` (768 chiều, prefix `query:`/`passage:` ở retriever/indexer, thứ tự trường đặt SKU/options trước mô tả để tránh cắt ở 512 token), lập chỉ mục lại thật: 500 sản phẩm + 500 ảnh (coverage 1.0, xác nhận luôn sửa batch ảnh của phiên trước). Kết quả đường sản xuất tiếng Việt: Recall@5 **0,85 trên fixture v1** và **0,857 trên holdout v2 mới lập** (14 truy vấn trên sản phẩm khác v1, ghi trong `ai-agent/src/shopping/tests/retrieval-eval-v2.md`). Khoảng điểm no-result 0,733–0,793 so với top-1 positive 0,791–0,859 — tách khá nhưng chưa đủ mẫu để chốt ngưỡng sản xuất.

**Đã sửa các lỗi tích hợp phát hiện khi kiểm thử thật:** (1) widget React treo vĩnh viễn ở trạng thái đang gửi vì effect tải hội thoại và luồng gửi dùng chung bộ đếm `requestSequence` — tách thành `loadSequence` riêng; (2) respond nhận tối đa 30 sản phẩm kèm mô tả đầy đủ làm chậm 20–30 s — tinh gọn còn 16 sản phẩm, mô tả 400 ký tự, luôn giữ các thẻ đã hiển thị trước đó để inspect/compare/ảnh tham chiếu chọn được; (3) respond Python tự chuẩn hóa ID trùng và vượt 4 thẻ, vẫn từ chối ID ngoài tập; (4) prompt PLAN/RESPOND: bắt buộc `useImage` khi khách nhắc ảnh cũ, không dùng ảnh khi đổi chủ đề bằng chữ, cấm nêu ID trong câu trả lời, chọn ứng viên cùng loại chỉ khác hoa văn. Đã xem trên browser: chat chữ, hỏi "mẫu thứ hai", F5 khôi phục, Chat mới, đăng nhập lại khôi phục hội thoại, ảnh catalog → thẻ đúng sản phẩm (JBL Flip 5 top-1), "tìm giống ảnh lúc nãy" trả thẻ tương tự, "tăng ngân sách lên 2 triệu" lọc đúng, đọc lịch sử không gia hạn TTL (đo PTTL thật).

**Kiểm tra đã chạy lại trên trạng thái cuối:** backend `npm test` 142 passed/12 skipped, typecheck/lint/build đạt; frontend lint/typecheck/build đạt; Python pytest 7 passed. Lưu ý backend watch mode đôi lúc tự restart gây EADDRINUSE/ConnectionReset khi đang có request — không phải lỗi chatbot.

**Còn lại:** chờ đủ 30 phút thực tế để xác nhận hết hạn TTL; hai thiết bị thật khác nhau (đã xác nhận cùng tài khoản qua API token mới); ảnh chụp ngoài ảnh catalog; đo phân bổ thời gian từng chặng cho DeepSeek khi chậm 20–30 s tự nhiên; tài khoản thử nghiệm `qa-agent-1130@example.test` (id 4) còn trong DB local để tiếp tục thử.

**Prompt hệ thống theo chính sách cửa hàng (cùng ngày):** `prompts.py` được viết lại với hai khối dùng chung cho plan và respond. STORE ghi phạm vi catalog (phụ kiện điện tử/điện thoại, laptop/tablet, gia dụng...) và nêu rõ Nexora KHÔNG bán điện thoại nguyên chiếc, không cung cấp dịch vụ, kèm chính sách thật lấy từ app: giao hàng 2–4 ngày làm việc, phí 1.000 ₫/đơn, đổi trả 7 ngày kể từ khi nhận với hàng chưa dùng còn tem nhãn, thanh toán COD/payOS, hỗ trợ T2–T7 08:00–20:00, email hello@nexora.vn. VOICE quy định giọng nhân viên tư vấn, 2–4 câu, không bịa dữ liệu, không nêu ID. Hành vi mới đã kiểm thử thật: hỏi "tôi muốn mua iphone" trả lời thẳng Nexora chưa bán và kèm 4 thẻ phụ kiện iPhone từ catalog; câu hỏi giao hàng/đổi trả trả đúng chính sách; yêu cầu dịch vụ bị từ chối rõ ràng ngay ở bước plan (không tốn lượt tìm kiếm). Kịch bản "kết quả tìm được chủ yếu là..." bị cấm trong prompt.

**Cập nhật UI ảnh + Qdrant Cloud (cuối ngày):** (1) thẻ sản phẩm trong widget chuyển sang hàng ngang gọn (ảnh 56px, một dòng tên, giá + liên kết cùng hàng) thay cho lưới 2 cột ảnh lớn; (2) tin nhắn gửi ảnh hiện thumbnail của ảnh đã gửi trong phiên (server vẫn chỉ lưu marker; giữ preview theo id khi tải lại, F5 mất); (3) ô chat nhận ảnh qua Ctrl+V; (4) ô search header công khai tìm bằng ảnh ngay khi gắn/dán (không cần Enter) qua endpoint mới `POST /api/v1/shopping/image-search` (module shopping-chat, không cần đăng nhập, không gọi LLM) → Python `/shopping/image-search` (encode CLIP + tìm vector ảnh) → `resolveChatProducts`, trang `/search` nhận ảnh qua router state và hiển thị "Results for your image" tối đa 12 sản phẩm. Vector sản phẩm chuyển sang **Qdrant Cloud** (`QDRANT_URL` + `QDRANT_API_KEY` trong `ai-agent/.env`; indexer/eval/agent đều đọc env), service `qdrant` đã bỏ khỏi `docker-compose.yml`, container cục bộ đã tắt. Đã xác minh cloud: collection `shopping_products_fac869d19580` green 500 điểm + 500 ảnh; lượt chat chữ ổn định 2,7 s, lượt ảnh 9,2 s qua cloud. Frontend lint/typecheck/build đạt; backend lint/test/build đạt; Python 9/9.

**Cache dùng chung nhiều người dùng (cuối ngày):** Redis hội thoại vốn đã per-user (key + lock + TTL theo userId, các user song song không chặn nhau). Thêm lớp cache dùng chung qua `AppCacheService` mới (`backend/src/shared/cache/`, Redis best-effort, lỗi cache tự bỏ qua): snapshot sản phẩm theo sourceId (`nexora:cache:chat-product:<id>`, TTL 60 s, miss 30 s) và ứng viên tìm ảnh theo hash ảnh (`nexora:cache:image-search:<sha256>`, TTL 5 phút) — dùng chung cho mọi tài khoản. Chỉ áp dụng cho lượt resolve KHÔNG có filter (giá/tùy chọn/kiểm tra hết hàng luôn tra PostgreSQL để không trả dữ liệu cũ sai ngữ cảnh). Smoke test Redis thật: user A tìm ảnh lần đầu 1,8 s tạo 501 key cache; user B khác gửi cùng ảnh 0,0 s cùng kết quả, không chạm agent/Qdrant/DB. Backend suite 148 passed/12 skipped, lint đạt; spec shopping-chat 18/18 (thêm test dùng chung giữa 2 tài khoản, bypass khi có filter, cache theo hash ảnh).

## 1. Người dùng sẽ làm được gì?

Khách mở widget ngay trên storefront, mô tả nhu cầu bằng tiếng Việt, nhận tối đa bốn thẻ sản phẩm và hỏi tiếp về những thẻ vừa thấy. Ví dụ, sau câu “Tìm balo đi làm dưới 800 nghìn”, khách mở thẻ thứ hai để xem chi tiết, quay lại widget rồi hỏi “Mẫu thứ hai có màu đen không?”. Hệ thống phải tra đúng sản phẩm và đúng biến thể màu đen trong Catalog hiện tại.

| Mốc | Tính năng                                                                | Hành vi nghiệm thu                                                                                                                                                 |
| --- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| P0  | F01 trò chuyện tự nhiên, F02 tìm theo ngữ nghĩa, F03 tư vấn theo nhu cầu | Hiểu ngân sách như “500k” và “1 triệu rưỡi”. Điều kiện rõ thì tìm ngay. Nếu thiếu dữ kiện quan trọng thì hỏi một câu cụ thể. Lý do gợi ý có căn cứ trong Catalog.  |
| P0  | F04 hội thoại nhiều lượt, F05 ghi nhớ ngữ cảnh                           | Hiểu “mẫu thứ hai”, “so sánh hai mẫu vừa rồi”, “tăng lên 1 triệu”. Khi khách chuyển sang loại sản phẩm mới, bỏ thuộc tính riêng của yêu cầu cũ.                    |
| P0  | F06 Product Card                                                         | Hiện ảnh, tên, giá VND, lựa chọn SKU phù hợp nếu có và liên kết đến trang sản phẩm. Thứ tự thẻ trên màn hình quyết định ý nghĩa của “mẫu thứ hai”.                 |
| P1  | F08 tìm bằng ảnh, F09 kết hợp ảnh với chữ                                | Khách gửi riêng ảnh hoặc gửi ảnh kèm “kiểu này nhưng màu đen dưới 800k”. Hình ảnh định hướng kiểu dáng. Màu và ngân sách bắt buộc phải khớp cùng một SKU đang bán. |
| P1  | F10 nhớ ngữ cảnh ảnh                                                     | Câu “tìm giống ảnh lúc nãy” dùng vector ảnh tham chiếu gần nhất của hội thoại. Gửi ảnh mới thay ảnh tham chiếu.                                                    |
| P0  | F12 lưu và xem hội thoại theo tài khoản                                  | Cần đăng nhập để chat. Trong vòng 30 phút từ tin nhắn cuối, người dùng mở lại hội thoại trên thiết bị bất kỳ. Sau 30 phút Redis tự xóa hội thoại.                  |

**Quyền sở hữu dữ liệu.** NestJS xác thực tài khoản và lưu hội thoại, thẻ sản phẩm và ngữ cảnh vào Redis. Mỗi tài khoản có một cuộc hội thoại hiện tại. Qdrant lưu vector sản phẩm. PostgreSQL cung cấp dữ liệu Catalog hiện tại. Python chạy trong `ai-agent` và dùng DeepSeek Flash.

## 2. Dữ liệu và hợp đồng chung để các nhóm làm song song

### Dữ liệu nguồn

Đã đọc [dump catalog](../../../backend/prisma/nexora_catalog500.dump) bằng `pg_restore` ở chế độ xuất dữ liệu. Snapshot có 500 sản phẩm ACTIVE, 500 mã `retailrocket_item_id` duy nhất, 500 mô tả, 500 SKU và 500 sản phẩm có ảnh liên kết. SHA-256 của dump là `1c8d10fbfc4662732d8c3c8cc4467237a4c19aadb73ed6df5b29d5444ffde04c`. Cả 500 đường dẫn ảnh đều có tệp trong `frontend/public` trên máy lập kế hoạch. Thư mục `frontend/public/real-catalog/` đang được Git bỏ qua. Agent chạy P1 ở checkout khác cần dùng bộ ảnh này và báo số tệp thiếu hoặc lỗi giải mã.

Dùng `retailrocket_item_id` dạng chuỗi để nối snapshot với DB website. `productId` cho đường dẫn và `variantId` trên thẻ phải lấy từ DB hiện tại. ID tuần tự trong dump chỉ dùng để join các bảng của cùng snapshot. SKU mới hoặc giá mới của sản phẩm đã lập chỉ mục có hiệu lực ở bước tra Catalog; sản phẩm hoàn toàn mới cần dump và chỉ mục mới để xuất hiện trong tìm kiếm ngữ nghĩa.

### Một lượt chat

1. Widget yêu cầu đăng nhập và gửi tin mới cho NestJS. NestJS xác định tài khoản từ AuthGuard, đọc hội thoại trong Redis và gửi tối đa sáu tin gần nhất cùng bộ lọc và thứ tự thẻ cho Python.
2. NestJS gọi Python để phân tích ý định. Python trả một hành động trong `reply | clarify | search | inspect | compare`. Với `search`, Python trả danh sách ứng viên từ chỉ mục. Với `inspect` và `compare`, NestJS đối chiếu vị trí tham chiếu với đúng thứ tự thẻ đã hiển thị.
3. NestJS gọi provider Catalog trong cùng tiến trình để lấy dữ liệu theo lô, kiểm tra sản phẩm/SKU và xếp ứng viên đủ điều kiện. Câu chào hoặc câu hỏi làm rõ có thể hoàn tất ở bước 2.
4. Python nhận dữ liệu sản phẩm đã kiểm tra rồi dùng DeepSeek viết câu trả lời. NestJS kiểm tra ID, dựng thẻ và lưu lượt chat vào Redis. React hiển thị phản hồi.

| Giao diện đề xuất                        | Đầu vào                                                                                                    | Đầu ra và quy tắc                                                                                                                                                                                             |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/v1/shopping-chat/messages`    | AuthGuard, `{text, clientMessageId}`, P1 hỗ trợ ảnh multipart.                                             | Lấy tài khoản từ token và ngữ cảnh từ Redis, trả phản hồi và thẻ.                                                                                                                                             |
| `GET /api/v1/shopping-chat/conversation` | AuthGuard.                                                                                                 | Trả hội thoại hiện tại cùng thời điểm hết hạn. Đọc không gia hạn TTL.                                                                                                                                         |
| `filters`                                | Nội dung tìm theo nghĩa, danh mục nếu xác định được, khoảng giá VND, lựa chọn SKU bắt buộc và ưu tiên mềm. | Giữ ý nghĩa của “dưới” và “tối đa” khi so giá. “Rẻ hơn mẫu vừa xem” lấy giá tham chiếu từ Catalog. Khi có nhiều mẫu khả dĩ, hỏi người dùng chọn mẫu.                                                          |
| Nội bộ Python, `POST /shopping/plan`     | Tin, ngữ cảnh, ảnh mới hoặc vector ảnh tham chiếu do NestJS cung cấp ở P1.                                 | Hành động, bộ lọc, danh sách tham chiếu, câu trả lời trực tiếp nếu có và ứng viên xếp hạng theo `sourceId`. Ứng viên có thể kèm SKU gợi ý.                                                                    |
| Nội bộ Catalog, `resolveChatProducts`    | Danh sách mã nguồn theo thứ tự, bộ lọc và mục đích tìm mới hoặc xem lại.                                   | Dữ liệu công khai tại thời điểm gọi, SKU phù hợp, giá VND dạng chuỗi thập phân, tồn khả dụng, ảnh và đặc điểm có căn cứ. Có thể trả trạng thái hết hàng cho câu hỏi về mẫu cụ thể.                            |
| Nội bộ Python, `POST /shopping/respond`  | Ý định, câu hỏi, điều kiện và các sản phẩm do Catalog xác nhận.                                            | JSON gồm `text` và `selectedSourceIds`. Python chọn tối đa bốn sản phẩm phù hợp từ ứng viên Catalog và trả ID theo thứ tự thẻ.                                                                                |
| `card`                                   | NestJS dựng từ kết quả Catalog.                                                                            | `{sourceId, productId, variantId, name, priceVnd, available, options, imageUrl}`. Cho phép null với `variantId`, `imageUrl`; frontend tạo liên kết `/products/{productId}` và dùng cách định dạng VND sẵn có. |

**Ảnh hội thoại.** P1 lưu vector ảnh tham chiếu gần nhất trong cùng bản ghi Redis theo tài khoản, cùng thời hạn hội thoại. Lịch sử hiển thị dấu đã gửi ảnh. Hỗ trợ dùng lại vector khi mở trên thiết bị khác. Giới hạn ảnh đề xuất 5 MiB, JPEG/PNG/WebP.

### Quy tắc lưu theo tài khoản

Dùng một key Redis cho hội thoại hiện tại của mỗi tài khoản. ID được lấy từ token đã xác thực. TTL 1.800 giây tính từ lúc server chấp nhận tin nhắn người dùng cuối cùng. Đọc lịch sử, thu gọn widget và phản hồi của bot không gia hạn thời hạn.

Ghi tin và thời điểm hết hạn đồng bộ. Lượt xử lý hoàn tất sau khi key hết hạn hoặc đã bị Chat mới xóa phải bị loại bỏ để không tạo lại hội thoại cũ. `DELETE /api/v1/shopping-chat/conversation` xóa hội thoại của tài khoản đang đăng nhập. Dùng `clientMessageId` để thử lại không nhân đôi tin hoặc gia hạn sai. Các tab tải lại trạng thái từ server khi mở widget hoặc hoàn tất lượt gửi. Khi Redis lỗi, hiển thị lỗi và cho thử lại.

## 3. Chia việc cho năm subagent

Mỗi mục dưới đây là một phiếu giao việc. Người điều phối giao cùng tài liệu này và mã gói cho từng agent. Tên thư mục mới là vị trí đề xuất để tránh hai agent cùng tạo một entrypoint.

### A — Dữ liệu, CLIP và Qdrant

**Sở hữu:** `ai-agent/src/shopping/retrieval/`, CLI lập chỉ mục và các test của phần retrieval. **Đầu vào:** dump, thư mục ảnh, địa chỉ Qdrant. **Bàn giao cho B:** hàm tìm kiếm theo chữ/ảnh trả danh sách ứng viên theo mã nguồn, lệnh dựng lại chỉ mục và báo cáo độ phủ.

- [ ] **A1 · P0.** Dùng PostgreSQL client tương thích để xuất đúng các bảng catalog bằng `pg_restore --data-only --table ... --file=-`. Giải mã dữ liệu COPY đúng quy tắc escape, UTF-8 và NULL. Join tên, danh mục, mô tả, thương hiệu nếu có, SKU và lựa chọn. Đối chiếu đủ 500 mã nguồn trước khi công bố chỉ mục.
- [ ] **A2 · P0.** Dùng `sentence-transformers/clip-ViT-B-32-multilingual-v1` tạo vector văn bản 512 chiều. Lưu một điểm cho mỗi mã nguồn với named vector `text`, khoảng cách cosine và payload phục vụ đối chiếu mã/tên/SKU. Lập chỉ mục vào collection phiên bản mới, kiểm đếm rồi chuyển alias `shopping_products`. Hash dump và phiên bản encoder đi kèm báo cáo.
- [ ] **A3 · P0.** Tìm theo nghĩa và theo tên/SKU chính xác, loại mã nguồn trùng. Trả thứ tự ổn định, ghim kết quả khớp chính xác ở đầu nếu có. Với snapshot 500, cho phép trả danh sách ứng viên có điểm liên quan đạt ngưỡng đến hết tập; D có thể đọc các lô tiếp theo sau khi Catalog lọc. Chọn ngưỡng qua tập hiệu chỉnh, ghi lại cấu hình và kiểm tra trên câu hỏi khác tập hiệu chỉnh.
- [ ] **A4 · P1.** Dùng `clip-ViT-B-32` mã hóa ảnh tham chiếu bởi từng sản phẩm, bổ sung named vector `image` vào điểm tương ứng của snapshot này. Truy vấn ảnh–ảnh dùng vector ảnh. Truy vấn phối hợp chạy nhánh chữ và ảnh, gộp hai danh sách bằng Reciprocal Rank Fusion theo mã nguồn. Điều kiện giá và màu chuyển cho Catalog. Cung cấp hàm truy vấn bằng vector ảnh đã lưu và trả vector khi ảnh mới được mã hóa.
- [ ] **Nghiệm thu.** Chạy hai lần cùng dump vẫn trả 500 điểm sản phẩm. Sản phẩm thiếu ảnh vẫn tìm được bằng chữ; báo chính xác độ phủ P1. Với dump hiện tại, mục tiêu là giải mã đủ 500 ảnh. Dùng câu tiếng Việt khác tên sản phẩm, mã SKU chính xác và một ảnh chụp khác ảnh lập chỉ mục để giao minh chứng cho E.

### B — Agent Python và DeepSeek Flash

**Sở hữu:** `ai-agent/src/shopping/agent/`, entrypoint `ai-agent/src/shopping/main.py` và test điều phối. **Đầu vào:** hợp đồng ở mục 2, hàm retrieval của A và dữ liệu Catalog qua D. **Bàn giao cho D:** hai endpoint nội bộ chạy được, mẫu request/response và các trường hợp lỗi.

- [ ] **B1 · P0.** Dựng FastAPI riêng cho shopping. Kiểm tra mã trên nhánh `agent` trước khi tái sử dụng hạ tầng Python. Cô lập module shopping với chatbot khiếu nại và tiến trình LightGCN. Khởi tạo CLIP một lần trên mỗi worker. Nếu dùng LangGraph để tổ chức các bước, mỗi lượt nhận state từ request.
- [ ] **B2 · P0.** Gọi DeepSeek Flash với schema cho ý định và bộ lọc. Bao phủ chào hỏi, truy vấn mới, đổi ngân sách, chuyển loại sản phẩm, xem thẻ theo thứ tự và so sánh. Nếu “mẫu thứ hai” vượt số thẻ đang có, hỏi lại. Khi có đủ thông tin, thực hiện tìm ngay.
- [ ] **B3 · P0.** Sinh lời tư vấn từ dữ liệu Catalog, kiểm tra JSON và các ID. Từ chối kết quả sinh thêm thông số hoặc lợi ích cụ thể thiếu căn cứ bằng cách dùng câu trả lời theo mẫu từ dữ liệu hợp lệ. Thử lại một lần với JSON rỗng/sai schema. Nếu bước soạn lời vẫn lỗi, trả cho D tín hiệu dùng thẻ đã kiểm tra.
- [ ] **B4 · P1.** Phân biệt ảnh mới, ảnh tham chiếu và đổi chủ đề. Kiểm tra định dạng thực trước khi giải mã, giới hạn kích thước và số pixel. Ảnh quyết định nét tương đồng; điều kiện chữ như màu, giá, kích thước chuyển thành ràng buộc có cấu trúc.
- [ ] **Nghiệm thu.** Test ý định và lỗi với provider giả để phát triển song song; sau đó chạy ít nhất một luồng thật với DeepSeek Flash và retrieval thật. Ghi kết quả riêng cho hai loại kiểm tra. Cấu hình khóa qua biến môi trường phía server.

### C — Catalog, giá, tồn kho và biến thể

**Sở hữu:** provider, repository và test trong `backend/src/catalog/`, cùng export trong `catalog.module.ts`. **Đầu vào:** danh sách mã RetailRocket và điều kiện đã chuẩn hóa. **Bàn giao cho D:** provider gọi trực tiếp được từ NestJS và mẫu kết quả cho sản phẩm có/không có SKU. Tham khảo [ProductService](../../../backend/src/catalog/products/product.service.ts).

- [ ] **C1 · P0.** Tìm nhiều sản phẩm bằng `retailrocketItemId` trong một truy vấn theo lô. Áp dụng quy tắc hiển thị công khai của Catalog. Ánh xạ về đúng thứ tự ứng viên; xử lý mã thiếu hoặc sản phẩm vừa ẩn.
- [ ] **C2 · P0.** Với sản phẩm có SKU, dùng `optionConfig` và options riêng của sản phẩm để kiểm tra mọi yêu cầu bắt buộc trên **cùng một SKU**. Tính tồn khả dụng bằng `onHand - reserved`. Nếu nhiều SKU cùng thỏa, chọn SKU còn hàng có giá thấp nhất, phá hòa bằng ID. Với sản phẩm không có SKU, dùng giá và tồn cấp Product.
- [ ] **C3 · P0.** Chọn ảnh của SKU phù hợp trước ảnh đại diện Product. Khi mục đích là tìm mua, chỉ đề xuất mẫu có thể mua. Khi khách hỏi một mẫu đã thấy, phản ánh tình trạng hiện tại như hết hàng hoặc ngừng bán. Trả dữ liệu công khai cần thiết để B giải thích.
- [ ] **Nghiệm thu.** Tối thiểu có ca “đen còn hàng nhưng vượt ngân sách, nâu đúng giá”, “đen đúng giá nhưng đã giữ hết”, sản phẩm không SKU, mã nguồn không còn trong DB và giá live khác dump. P1 dùng lại cùng provider.

### D — API NestJS, điều phối và kiểm tra kết quả

**Sở hữu:** `backend/src/shopping-chat/`, khai báo trong `backend/src/app.module.ts`, cấu hình ví dụ riêng của backend và test của module. **Đầu vào:** API Python của B và provider của C. **Bàn giao cho E:** endpoint xác thực hoàn chỉnh, hợp đồng lỗi và ví dụ để chạy widget.

- [ ] **D1 · P0.** Bảo vệ API bằng AuthGuard, lấy ID tài khoản từ actor. Lưu một hội thoại mỗi tài khoản trong Redis gồm tin nhắn, thẻ và ngữ cảnh. GET không gia hạn. Mỗi tin mới được chấp nhận đặt TTL 1.800 giây. Dùng clientMessageId để tránh trùng khi retry.
- [ ] **D2 · P0.** Gọi Python plan → Catalog → Python respond theo ý định. Với tìm kiếm, duyệt ứng viên theo lô 32 đến khi có 4 sản phẩm hợp lệ hoặc hết ứng viên. Chặn ID ngoài tập được xác nhận, bảo toàn thứ tự thẻ và dùng câu trả lời theo mẫu nếu chỉ bước soạn lời bị lỗi. Phân biệt tìm thành công nhưng rỗng với lỗi Qdrant/Catalog/DeepSeek.
- [ ] **D3 · P1.** Nhận ảnh multipart, kiểm tra giới hạn và lưu vector ảnh tham chiếu trong Redis cùng vòng đời hội thoại. Hỗ trợ tìm tiếp sau khi đăng nhập trên thiết bị khác.
- [ ] **Nghiệm thu.** Test tin đầu tiên, câu hỏi nối tiếp, lọc hết lô đầu nhưng có kết quả ở lô sau, ID ngoài tập, provider chậm/lỗi, JSON sai và ảnh quá lớn. Thử lại một lượt chỉ đọc cho kết quả hợp lệ và UI chỉ ghi một phản hồi.

### E — Widget React và kiểm thử trải nghiệm

**Sở hữu:** `frontend/src/features/shopping-chat/`, điểm gắn provider trong [App.tsx](../../../frontend/src/App.tsx) và điểm hiển thị widget trong [StoreLayout](../../../frontend/src/layouts/StoreLayout.tsx). **Đầu vào:** hợp đồng công khai của D. **Bàn giao:** widget P0/P1 cùng bằng chứng trình duyệt trên desktop/mobile.

- [ ] **E1 · P0.** Yêu cầu đăng nhập trước khi chat. Khi tài khoản đổi hoặc đăng xuất, xóa state hiển thị cũ. Sau đăng nhập, F5 hoặc mở tab mới, tải hội thoại từ API. Chat mới gọi API xóa hội thoại, hủy request và bỏ qua phản hồi cũ.
- [ ] **E2 · P0.** Làm khung chat, trạng thái đang gửi, rỗng, lỗi/thử lại và Product Card truy cập được bằng bàn phím. Tái sử dụng định dạng VND và đường dẫn sản phẩm hiện có. Khi thử lại, cập nhật lượt đang lỗi. Chỉ cho một lượt đang chờ trong cùng tab để thứ tự câu trả lời rõ ràng.
- [ ] **E3 · P1.** Thêm chọn ảnh, xem trước, bỏ ảnh và gửi ảnh. Hiển thị dấu ảnh đã gửi trong lịch sử, hỗ trợ dùng lại vector ảnh đã lưu sau khi tải lại.
- [ ] **Nghiệm thu.** Tài khoản mở lại trên cùng hoặc thiết bị khác trong 30 phút thấy đúng chat. Tài khoản khác không thấy dữ liệu. F5 khôi phục chat còn hạn, hết hạn bắt đầu trắng, Chat mới xóa hội thoại hiện tại.

## 4. Thứ tự giao việc và tích hợp

| Đợt                       | Có thể giao ngay                                                                                                                 | Điều kiện đi tiếp                                                                                                                                  |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1. Làm song song P0**   | A1–A3, B1–B3, C1–C3, D1–D2, E1–E2. B/D/E có thể dùng fixture theo hợp đồng trong test khi đầu bên kia đang làm.                  | A có chỉ mục thật và mẫu kết quả. B cung cấp mẫu plan/respond. C cung cấp provider và tình huống SKU biên. D công bố phản hồi HTTP để E đối chiếu. |
| **2. Ghép P0**            | Người điều phối ghép A+B, C+D, rồi D+E. Với tối đa ba agent cùng chạy, ưu tiên A/C/E trước, chuyển các slot hoàn thành sang B/D. | Một lượt tìm và hai lượt hỏi tiếp đi xuyên qua toàn bộ dịch vụ thật. Mở đúng trang sản phẩm và tra được giá mới. Đây là mốc P0 có thể bàn giao.    |
| **3. Làm và ghép P1**     | A4, B4, D3, E3 có thể làm song song theo hợp đồng ảnh. C hỗ trợ kiểm tra biến thể bằng các ca đã có.                             | Gửi ảnh → nhận thẻ → hỏi “giống ảnh đó nhưng rẻ hơn” → gửi ảnh khác → đổi kết quả tham chiếu.                                                      |
| **4. Nghiệm thu toàn bộ** | Người điều phối chạy checklist bên dưới trên cùng bản tích hợp.                                                                  | Ghi lệnh, dữ liệu, kết quả, phần bị chặn và bằng chứng cho từng tính năng.                                                                         |

**File dùng chung.** Người điều phối sở hữu cấu hình Qdrant và Redis cho local, manifest phụ thuộc và `.env.example` của Python, cùng hướng dẫn chạy tính năng. A/B báo thư viện và ràng buộc phiên bản cho người này; tách port shopping agent khỏi LightGCN, mặc định `8011`. NestJS nhận `SHOPPING_AGENT_URL` và `REDIS_URL`, Python nhận `QDRANT_URL`, `DEEPSEEK_API_KEY` và `DEEPSEEK_MODEL` (mặc định `deepseek-flash`). Trên máy local, chạy hai ứng dụng Node bằng npm, Python bằng môi trường Miniconda, PostgreSQL, Qdrant và Redis bằng Docker. Tên collection/phiên bản encoder do A quản lý. Chỉ người sở hữu file sửa file dùng chung.

**Mẫu prompt giao việc** (thay A bằng mã gói, chọn P0 hoặc P1):

> Implement work package A, P0, from this plan in the current Nexora checkout. Read AGENTS.md and the applicable repository skill. Own only the paths assigned to your package. Other agents are working in the same codebase. Preserve their edits and coordinate shared file changes with the integrator. Use section 2 as the integration contract. Report changed files, callable interfaces, commands run, observed results, and remaining blockers. Do not stage, commit, or push.

## 5. Checklist của người nghiệm thu

- [ ] **Kiểm tra kỹ thuật.** Backend chạy `npm run typecheck`, `npm test`, `npm run build`; frontend chạy `npm run typecheck`, `npm run lint`, `npm run build`. Chạy từ đúng thư mục ứng dụng. Python chạy `python -m pytest` cho retrieval, agent và API từ môi trường shopping agent. Kiểm tra Qdrant có đúng bộ vector được công bố và Catalog nối được các mã nguồn trên DB dùng để demo.
- [ ] **Đo chất lượng chữ.** Chuẩn bị 40 câu tiếng Việt có nhãn lấy từ sản phẩm trong dump, gồm truy vấn theo nhu cầu, cách nói khác tên sản phẩm, mã chính xác và câu không có đáp án. Giữ riêng bộ hiệu chỉnh với bộ nghiệm thu. Trên câu có đáp án, mục tiêu đề xuất là ít nhất 80% có một sản phẩm liên quan trong top 5 của retrieval. Trên widget tối đa 4 thẻ, kiểm tra riêng tính đúng của điều kiện bắt buộc trên từng thẻ. Thống kê riêng các câu lẽ ra cần trả rỗng.
- [ ] **Đo chất lượng ảnh.** Dùng ảnh chụp khác ảnh đã lập chỉ mục, thử cả ảnh và chữ. Ghi tập sản phẩm chấp nhận được, tỷ lệ có kết quả liên quan trong top 5 và lỗi màu/giá theo SKU. Đánh giá ảnh giống kiểu dáng riêng với việc nhận đúng mẫu.
- [ ] **Thử dữ liệu đang bán.** Trong DB kiểm thử dùng một sản phẩm có giá hoặc tồn khác snapshot. Chatbot phải lấy giá hiện tại. Nếu sản phẩm ẩn giữa hai lượt, câu hỏi nối tiếp phải phản ánh tình trạng mới. Không khôi phục dump hoặc reseed vào DB đang dùng để chạy ca này.
- [ ] **Thử vòng đời hội thoại.** Kiểm tra đăng nhập, đăng xuất, chuyển tài khoản, F5, hai tab và thiết bị khác. Đọc lịch sử ở phút 29 không gia hạn. Gửi tin ở phút 29 gia hạn thêm 30 phút. Kiểm tra hết hạn, retry, đồng thời và xử lý chậm qua mốc hết hạn.
- [ ] **Thử lỗi và ghi kết quả.** Kiểm tra thiếu ảnh local, Qdrant ngắt kết nối, DeepSeek timeout/JSON rỗng, Catalog không có ứng viên và người dùng bấm Chat mới khi request chưa xong. Ghi riêng kiểm tra chạy thật, kiểm tra dùng mock và kiểm tra chưa chạy. Đo thời gian xử lý từng chặng trên máy demo để tìm điểm chậm.

Tài liệu kỹ thuật dùng chung cho nhóm dữ liệu và agent gồm [model card của hai encoder văn bản/ảnh](https://huggingface.co/sentence-transformers/clip-ViT-B-32-multilingual-v1), [cơ chế gộp kết quả của Qdrant](https://qdrant.tech/documentation/search/hybrid-queries/) và [hướng dẫn JSON Output của DeepSeek](https://api-docs.deepseek.com/guides/json_mode/).
