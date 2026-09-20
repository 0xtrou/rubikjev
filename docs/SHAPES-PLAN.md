# Plan: bigger cubes (NxN) & other shapes (pyraminx, skewb, megaminx)

Giữ nguyên 4 bất biến đã chốt: (1) cube chỉ xoay bởi nước Jev phán hoặc tool
Jev tự gọi (⚡, tag riêng), (2) không key/ready → không xoay gì, (3) Jev thua →
thua thật, không giải thay, (4) mọi solution phải qua verification gate trước
khi stream + thinking time là số đo thật.

## 1. Vấn đề cốt lõi của kiến trúc hiện tại

- `cubie.ts` là model cứng cho 3x3 (8 corners + 12 edges, cp/co/ep/eo) — 4x4+ có
  center di chuyển, wing edges, parity — model này không mở rộng được.
- Solver duy nhất (cubejs) chỉ biết 3x3.
- `RubiksCube.tsx` chọn layer theo toạ độ ±1 — chỉ đúng 3x3.
- Facelet string (54 ký tự) là payload cho Jev — mỗi shape cần payload riêng.

## 2. Nền tảng chung (Phase 0 — refactor, không đổi UX)

- **Generic puzzle model**: state = mảng sticker (mỗi shape tự mô tả: 6×N×N cho
  cube, 4×3×3 cho pyraminx, 12×11 cho megaminx) + **bảng hoán vị move sinh tự
  động từ hình học** (xoay layer k của mặt f ⇒ hoán vị sticker). Hết bảng tay.
- **Move alphabet sinh tự động** theo shape: 3x3 = 18; 4x4 = outer + inner
  slices (U, 2U, 3U… chuẩn WCA: Uw/2R…); mỗi move là 1 option của Jev.
- **Render generalize**: cubies ở mọi toạ độ nguyên thuộc mặt ngoài (N³ − core),
  sticker gắn theo mặt hướng ngoài — center 4x4 tự di chuyển đúng vì center cũng
  chỉ là cubie 1 sticker. Wide turns = pivot group gồm nhiều layer. Camera scale
  theo N. Không đổi gì cho 3x3.
- **Verification gate kép**: model lib ↔ mô phỏng 3D headless (như
  `cube-math-check.mjs`) — hai cách biểu diễn độc lập phải đồng nhất sau mỗi
  move; move^4 = identity; scramble+solve phải solved ở cả hai. Với 3x3 giữ
  thêm cubejs làm reference thứ ba.

## 3. Solver cho từng shape (chính là tool ⚡)

| Shape | Solver | Ghi chú |
|---|---|---|
| 2x2 | BFS/IDA* full-state (~3.6M) | optimal, ms-level, dễ |
| 3x3 | cubejs (giữ nguyên) | đã verify |
| 4x4/5x5 | **LBL generic tự viết**: centers → edges → giai đoạn 3x3 | dài (~45–120 moves) nhưng đúng; parity 4x4 xử lý bằng thuật toán chuẩn (OLL/P PLL parity) |
| Pyraminx | BFS (~933K trạng thái) | nhỏ, dễ |
| Skewb | BFS (~3.1M) | dễ |
| Megaminx | LBL tự viết (12 mặt) | nặng nhất, để sau |

Solver nào cũng phải đi qua verification gate + property tests trước khi đóng
vai tool. Không có thư viện ngoài nào được add mà chưa qua dependency-safety.

## 4. Agent loop & UI

- Agent loop **không đổi bản chất**: Jev thấy state (sticker string + progress
  theo shape) và phán 1 move/lượt; guards giữ nguyên (không undo tức thời, không
  3 nước cùng trục liên tiếp, 20 nước không tiến triển → dừng); ⚡ là option Jev
  tự gọi; fail = thua thật. Thinking time giữ nguyên cách đo.
- UI: selector shape + N (2x2/3x3/4x4/5x5/…); bảng move buttons sinh tự động
  (NxN có hàng chục move — gom nhóm outer/wide, thu gọn dạng dropdown); scramble
  presets scale theo N; XP scale theo shape; 📜 Audit + feed + thinking time
  shape-agnostic sẵn.
- Token/budget: 4x4+ solution dài → Jev gần như chắc gọi ⚡ sớm (như hiện nay);
  vẫn trung thực vì đó là lựa chọn của nó.

## 5. Phases & ước lượng

- **Phase 0 — generic spine** (ẩn với user): model facelet + move generator +
  render theo N + dual-representation harness. Nền móng, làm kỹ.
- **Phase 1 — 2x2, 4x4, 5x5** + selector + solver từng loại (2x2 BFS; 4x4/5x5
  LBL generic). Phase lớn nhất.
- **Phase 2 — pyraminx, skewb**: geometry render mới (tetra/octa) + BFS solvers.
- **Phase 3 — megaminx**: dodecahedron render + LBL 12 mặt.

## 6. Rủi ro & quyết định cần chốt

- 4x4/5x5 solver tự viết là khối code dễ sai nhất — bù bằng dual-representation
  tests + property tests (move^4, commutator effects).
- Non-3x3 mất "reference độc lập thư viện" (chỉ 3x3 có cubejs) — bù bằng việc
  render engine (nơi khác, code khác) là verification thứ hai thật sự.
- Cần chốt: shape nào trước (đề xuất 2x2 → 4x4 → 5x5 → pyraminx → skewb →
  megaminx); 4x4 có cần ⚡ ngay ngày đầu hay ship Jev-only + honest fail trước;
  bảng move buttons cho NxN hiển thị thế nào.
