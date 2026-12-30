# Simulation Industry

Phần mềm mô phỏng 3D dây chuyền công nghiệp chạy trong trình duyệt: băng tải, bàn xoay, trục linear, đế, trụ, tay đỡ, camera, đèn và sản phẩm. Các thành phần được lắp với nhau bằng ràng buộc kiểu SolidWorks (Coincident, Concentric, Distance, Limit, Coupler…) rồi mô phỏng chuyển động của cả hệ.

Bản dùng ngay, không cần cài gì: mở file [`dist/mo-phong-he-thong-3d.html`](dist/mo-phong-he-thong-3d.html) bằng Chrome, Edge hoặc Firefox. File này tự chứa đủ mã và giao diện, chạy cả khi không có mạng.

## Chạy và build

Cần Node.js 20 trở lên.

```bash
npm install          # cài three.js, esbuild, jsdom
npm run build        # tạo dist/mo-phong-he-thong-3d.html, rồi docs/API.md
npm run watch        # build lại mỗi khi sửa file trong src/
npm run docs         # chỉ viết lại docs/API.md (từ bản build)
npm test             # build, viết docs/API.md, rồi chạy toàn bộ bài kiểm tra
node scripts/test.mjs t3   # chỉ chạy các bài có tên bắt đầu bằng t3
```

Khi đang sửa mã, chạy `npm run watch` và mở file trong `dist/` trên trình duyệt, sửa xong chỉ cần tải lại trang.

`dist/` được commit vào repo để ai cũng mở được bản mới nhất mà không phải build. Sau khi sửa `src/`, hãy chạy `npm test` rồi commit cả `src/` lẫn `dist/`.

## Cấu trúc thư mục

```
src/
  index.html            khung trang: thanh công cụ, các panel, canvas
  main.js               điểm vào: nối các module, nạp bản thiết kế, chạy vòng render
  styles/
    base.css            bố cục và thành phần giao diện cơ bản
    panels.css          panel thuộc tính, PropertyManager ràng buộc, menu chuột phải
    theme.css           giao diện kiểu SolidWorks: nền trắng chữ đen, CommandManager icon lớn có tab, thanh xem nổi, Motion Study
    pro.css             bảng màu sáng/tối theo Open Industry Project, ô X/Y/Z có nhãn màu, nút mắt và khóa trên cây
    help.css            panel Help (ngăn kéo bên phải), dùng bảng màu của pro.css nên theo giao diện sáng/tối

  core/                 dùng chung cho mọi tầng
    util.js             hàm nhỏ: query DOM, escape HTML, định dạng số; đặt trục Z hướng lên
    storage.js          lưu và đọc localStorage; báo khi bộ nhớ trình duyệt đầy (onStoreFull) thay vì mất dữ liệu im lặng
    idb.js              kho khóa-giá trị nhỏ trên IndexedDB cho dữ liệu lớn (nội dung STEP)
    state.js            trạng thái ứng dụng: tài liệu đang mở, đối tượng đang chọn, undo/redo

  cad/                  lõi CAD OpenCascade, chạy trong Web Worker
    client.js           phía trang: khởi động worker lần đầu cần, gửi lệnh cad(op, args) và nhận kết quả
    worker.js           điểm vào của worker: giải nén lõi, chạy lệnh, trả kết quả
    ops.js              các lệnh worker chạy trên lõi: đọc STEP, dựng Part, dựng các khối của một part, xuất STEP lắp ráp
    mesh.js             lưới tam giác của khối B-rep, kèm bảng mặt (mặt phẳng, trục trụ) và cạnh (đoạn thẳng, đường tròn)
    sketch.js           mô hình sketch 2D: đường, cung, tròn, điểm, ràng buộc, kích thước, Trim, tìm biên kín (profile)
    gcs.js              gọi bộ giải PlaneGCS của FreeCAD: giải sketch, đếm bậc tự do, tìm ràng buộc xung đột
    part-build.js       dựng cây feature của Part trên OpenCascade, tìm lại mặt và cạnh sau mỗi lần dựng
    legacy.js           chuyển chi tiết kiểu cũ (phác thảo + Extrude, Revolve, Cut) sang feature của môi trường Part
    registry.js         lưới của các part trong Assembly theo khóa nguồn (khóa băm từ nội dung part hoặc file STEP)

  equipment/            mô hình thiết bị (không đụng tới DOM)
    catalog.js          danh sách loại thiết bị, tham số, preset trong thư viện, newItem/fixItem
    parts.js            vật liệu, màu, khối hình cơ bản, chi tiết trang trí deco(), texture băng tải
    drives.js           số liệu động cơ và hộp số (bảng catalogue): tốc độ, mô-men, số cấp, hiệu suất (thuần JS)
    drive-geo.js        kích thước vẽ động cơ và hộp số, cổng trục (ports), điểm nhận truyền động của thiết bị (drivePoint), khớp trục (snap, re-seat) (thuần JS)
    sample-line.js      dây chuyền mẫu khi mở lần đầu
    builders/           mỗi file dựng mô hình 3D cho một nhóm thiết bị
      index.js          bảng BUILD: loại thiết bị -> hàm dựng
      conveyor.js  rotary.js  linear.js  structure.js  vision.js  product.js
      sensor.js         Photo Eye (đầu phát, gương phản xạ, chùm tia) và Reject Pusher (xi lanh với tấm đẩy)
      part.js           chi tiết vẽ trong Component Designer
      cad.js            part từ môi trường Part hoặc file STEP: lưới của lõi CAD kèm bảng mặt B-rep để mate
      custom.js         linh kiện tự tạo từ thư viện, dựng thành một World con
      drives.js         động cơ AC (IEC, chân đế B3 / mặt bích B5 / B14), động cơ bước (NEMA), hộp số hành tinh, trục vít, bánh răng nghiêng, bánh răng côn; trục quay (mov.shaft)
      control.js        PLC (module trên thanh DIN) và máy tính công nghiệp (box, panel, rack, DIN rail)
    sketch.js           phác thảo 2D, Extrude, Revolve, Cut-Extrude (Blind, Through All), mẫu chi tiết

  mates/                ràng buộc lắp ghép kiểu SolidWorks (không đụng tới DOM)
    types.js            các loại ràng buộc và loại đặc trưng mỗi loại nhận
    features.js         đặc trưng (mặt, cạnh, trục, điểm) chọn trên chi tiết
    measure-core.js     Measure: khoảng cách nhỏ nhất (điểm, đoạn, tam giác), khoảng cách tâm, pháp tuyến, góc, giá trị chính xác trên mặt trụ (thuần JS, chạy trên Node)
    measure.js          Measure: biến mặt, cạnh, đỉnh, gốc tọa độ thành dữ liệu đo (giá trị B-rep chính xác cho part CAD)
    geometry.js         chi tiết nào di chuyển, phép xoay và tịnh tiến
    advanced.js         ràng buộc nâng cao: Profile Center, Symmetric, Width, Path, Limit, Coupler
    coupler.js          giữ Coupler đồng bộ khi mô phỏng chạy
    mech.js             Tangent và các mate cơ khí (Hinge, Slot, Gear, Rack Pinion, Screw) viết thành phương trình dùng chung cho bộ giải, đếm bậc tự do và mô phỏng; tìm rãnh (slot) trên bảng mặt B-rep
    sub.js              cụm con và Suppress: các mate thực sự tham gia giải (Lock ẩn giữ cụm Rigid)
    dist.js             Coincident/Distance với đỉnh, Distance trục–trục và trục–mặt
    solver.js           bộ giải toàn cục: mọi chi tiết chưa cố định cùng di chuyển, mate cũ được ưu tiên, đo sai số, làm sạch ràng buộc đã lưu
    dof.js              đếm bậc tự do còn lại của mỗi chi tiết, tìm chi tiết đi theo khi chi tiết khác di chuyển
    dof-free.js         trong Component Designer: gọi tên từng bậc tự do còn trống (trục, điểm) để gán chuyển động

  simulation/           mô phỏng (không đụng tới DOM)
    kinematics.js       biên dạng chuyển động hình thang, vị trí trục linear, góc bàn xoay
    world.js            lớp World: dựng cây scene từ tài liệu, chạy băng tải, trục, bàn xoay, sản phẩm, cảm biến, pusher, camera kiểm tra; world.events
    logic.js            Line Logic: luật IF-THEN (trigger, hành động), làm sạch khi mở file, kiểm tra luật, chạy luật mỗi bước
    vision.js           camera kiểm tra: sản phẩm nằm trọn trong vùng nhìn và rõ nét không (hình học, không vẽ)
    stats.js            số liệu sản xuất của lần chạy và nhật ký sự kiện dạng CSV
    mechanism.js        chuyển động gán cho bậc tự do: giới hạn, tốc độ, gia tốc, kiểu chạy
    collide.js          phát hiện va chạm giữa hai chi tiết trên lưới tam giác (Move Component, Stop at collision)
    drive.js            chuỗi truyền động (động cơ, hộp số) theo cây gắn: trạng thái, tỷ số, hiệu suất, tốc độ, mô-men, tốc độ hiệu dụng của thiết bị có Drive theo động cơ
    control.js          PLC và IPC: số I/O của PLC so với nhu cầu của dây chuyền, cổng GigE của IPC so với số camera

  viewport/             khung nhìn 3D
    scene.js            renderer, camera, đèn, lưới, đối tượng World
    look.js             ánh sáng môi trường, bóng đổ, sàn bê tông
    factory.js          nhà xưởng: khung thép, vì kèo, tường và mái tôn, cửa cuốn, đèn, vạch sơn sàn
    views.js            các hướng nhìn chuẩn và Zoom to Fit
    selection.js        chọn đối tượng và gizmo di chuyển/xoay
    camera-controls.js  xoay, zoom, kéo pan bằng chuột phải hoặc chuột giữa
    pointer.js          thao tác chuột trên canvas: chọn, kéo chi tiết, nhấn giữ, chuột phải
    render-loop.js      đổi kích thước và vòng animation
    dof-overlay.js      mũi tên chỉ bậc tự do còn lại của chi tiết đang chọn
    cad-view.js         vẽ môi trường Part: ba mặt phẳng gốc, sketch theo màu trạng thái, nhãn kích thước và ràng buộc
    sketch-input.js     chuột trong sketch: các công cụ vẽ, Trim, Convert Entities, Smart Dimension, chọn và kéo
    sketch-model.js     cạnh của khối trong sketch: điểm và cạnh để bắt, chiếu cạnh hay mặt vào sketch (Convert Entities)
    sketch-infer.js     bắt điểm khi vẽ: đầu mút, tâm, trung điểm, góc phần tư, giao điểm, đường gióng, hướng line
    body-view.js        vẽ khối của Part, tô sáng và chọn mặt, cạnh

  document/             các lệnh trên bản thiết kế
    query.js            tra cứu chỉ đọc: tìm item, item đang chọn, item có bị khóa không
    lifecycle.js        nạp, lưu, undo/redo, giải lại ràng buộc sau mỗi thay đổi
    edit.js             thêm từ thư viện, sao chép, xóa, xoay, dịch
    assembly.js         gắn vào giá đỡ, tháo ra, Fix/Float
    playback.js         Play, Pause, Step, Reset; lưu bản thiết kế trước khi chạy để Reset khôi phục; báo sự kiện của lần chạy (onRunEvents)
    logic-doc.js        thêm, sửa, xóa luật Line Logic trong tài liệu (mỗi lần một bước Undo), dùng chung cho giao diện và sim.logic
    designer.js         mở và đóng Component Designer, bản nháp, lưu vào thư viện; chuyển giữa các môi trường lắp ghép
    asm.js              môi trường Assembly: chèn part, mở/lưu .asm.json, xuất STEP lắp ráp
    subasm.js           cụm con (Rigid/Flexible, Dissolve, Fix), Suppress mate và component, View Mates
    asm-extra.js        Exploded View (bước nổ), Positions (vị trí đã lưu) và Bill of Materials của assembly
    lib-env.js          môi trường Library: mở .asm.json, STEP hoặc .component.json làm linh kiện; Add Motion từ Assembly
    lib-asm.js          Assembly ↔ Library: Save to Library trong Assembly (lưu hoặc cập nhật linh kiện), Open in Assembly, chèn linh kiện thư viện vào assembly
    edit-part.js        Edit Part: sửa một part của assembly hoặc linh kiện trong môi trường Part rồi đặt lại; Convert chi tiết cũ sang B-rep
    cad-src.js          nguồn của các part (feature của part hoặc nội dung STEP), giữ trong trình duyệt, dựng lưới khi cần
    library.js          thư viện linh kiện: library/components.json cộng thay đổi lưu trong trình duyệt
    part.js             tài liệu Part: các feature, sketch, undo/redo, lưu trong trình duyệt
    part-features.js    PropertyManager của feature, xem trước, dựng lại, mở/lưu .part.json, xuất STEP
    part-hooks.js       các lời gọi từ part.js ra giao diện, để part.js không phụ thuộc DOM

  ui/                   các panel giao diện
    ribbon.js           thanh công cụ
    library.js          thư viện thiết bị, kéo thả vào canvas
    icons.js            bộ biểu tượng CAD nhiều tông màu, cùng khung 24×24
    properties.js       panel thuộc tính và cây lắp ghép
    mate-manager.js     PropertyManager tạo và sửa ràng buộc
    mate-pane.js        danh sách ràng buộc và dòng hướng dẫn khi chọn đặc trưng
    part-editor.js      sửa phác thảo và tính năng của chi tiết, bậc tự do, chuyển động
    context-menu.js     menu chuột phải
    dialogs.js          thông báo, hộp thoại, tải file
    recorder.js         quay video vùng 3D (Record trong Motion Study): MP4 hoặc WebM, lưu khi bấm Stop
    keyboard.js         phím tắt
    part-ui.js          môi trường Part: ribbon, FeatureManager, PropertyManager của sketch, hướng nhìn, phím tắt
    part-pm.js          PropertyManager của Extrude, Revolve, Fillet, Chamfer, Hole Wizard, Pattern, Mirror
    asm-ui.js           nút Assembly, Insert Part, Export STEP, Add Motion và hộp chọn file của môi trường Assembly và Library; chọn nhiều file, kéo thả file vào vùng 3D
    move-pm.js          PropertyManager Move Component và Rotate Component
    interfere-pm.js     PropertyManager Interference Detection
    measure-pm.js       PropertyManager Measure (Layout, Assembly, Library): chọn mặt, cạnh, đỉnh, gốc tọa độ; lớp vẽ đường đo và nhãn
    pattern-pm.js       PropertyManager Linear/Circular Component Pattern và Mirror Components (cùng tay hoặc part đối xứng)
    asm-tools.js        PropertyManager Exploded View, Bill of Materials, Positions
    logic-pm.js         PropertyManager Line Logic (Motion Study): danh sách luật, When, Delay, Then
    stats.js            PropertyManager Statistics (Motion Study): số liệu, nhật ký sự kiện, Export CSV
    prog-dock.js        khung Program dưới vùng 3D: tab, bảng vận hành, kéo đổi chiều cao, cập nhật trực tiếp (refreshProg)
    prog-seq.js         tab Sequences: danh sách Sequence, bảng step / transition, sửa action, bộ chọn điều kiện, wizard mẫu, sơ đồ SFC (sfcSVG)
    prog-io.js          tab I/O Tags (địa chỉ PLC, giá trị, forcing), Variables, Text

  api/                  API công khai window.sim cho script và AI agent (xem "API cho agent")
    conventions.js      quy ước của API viết một lần (tên hàm, id, cờ bật/tắt, dạng kết quả, async, mã lỗi): docs/API.md và chủ đề Help "API cho agent" cùng hiện danh sách này
    core.js             SimError (code, message, details: { retry, fix? }) và mã lỗi, def() đăng ký hàm kèm mô tả, kiểm tra đối số và môi trường, đổi sang JSON (mm, độ, Z lên)
    index.js            dựng window.sim từ các hàm đã đăng ký, sim.describe()
    describe.js         mô tả của một hàm dạng JSON (nguồn của sim.describe, docs/API.md và chủ đề Help "API cho agent")
    items.js            JSON của component (vị trí, trạng thái ràng buộc) dùng chung
    app.js  line.js  mates.js  run.js  logic.js  view.js  record.js  assembly.js  part.js  library.js  help.js  measure.js
                        mỗi file một namespace: sim.app, sim.line, sim.mates, sim.run, sim.logic, sim.view, sim.record, sim.assembly, sim.part, sim.library, sim.help, sim.measure

  help/                 Help: tài liệu tra cứu cách sử dụng (F1, nút ? trên thanh trên cùng)
    content.js          nội dung các chủ đề (tiếng Việt, tên lệnh tiếng Anh như trên nút) dạng dữ liệu, ví dụ API mẫu
    panel.js            panel Help: danh sách chủ đề, tìm kiếm, liên kết giữa chủ đề, chủ đề API sinh từ mô tả của API, nút Copy

docs/
  API.md                tài liệu API sinh tự động từ mô tả của từng hàm (không sửa tay)

library/
  components.json       thư viện linh kiện mặc định, được gói vào bản build và nạp khi app mở

scripts/
  build.mjs             gói src/ thành một file HTML duy nhất bằng esbuild
  test.mjs              chạy mọi bài kiểm tra trong test/
  convert-legacy-library.mjs  chuyển các chi tiết kiểu cũ trong một file thư viện sang part của môi trường Part
  gen-api-docs.mjs      viết docs/API.md từ sim.describe() của bản build (--check: báo khi file chưa cập nhật)

test/
  t1–t13.mjs            kiểm tra phần lõi (thiết bị, ràng buộc, mô phỏng, CAD) chạy thẳng trên Node
  ui–ui32.mjs           kiểm tra giao diện: nạp file đã build trong jsdom và thao tác như người dùng
  t30.mjs               STEP lắp ráp (XCAF), tìm slot, va chạm, chạy thẳng trên Node
  t31.mjs, ui33–ui35    Assembly vòng 2: Interference, cụm con, Suppress, đỉnh và trục, Component Pattern
  lib/step-fixtures.mjs tạo các file STEP mẫu bằng chính lõi OpenCascade (`node test/lib/step-fixtures.mjs` ghi ra test/fixtures/)
  ui40–ui42.mjs         Library: Assembly → Library từ đầu đến cuối (STEP nhiều khối, tải lại trang, Export/Import), Save to Library trong Assembly, quản lý thư viện, bộ nhớ (IndexedDB, bộ nhớ đầy)
  ui47–ui49.mjs         Library vòng 3: linh kiện thư viện chèn vào assembly thành một sub-assembly (rigid, flexible khi chuyển động được), mỗi bản một sub-assembly riêng; file part khi đóng/ẩn trang giữa lúc ghi và khi IndexedDB đầy (báo rõ, ⚠ Part files missing); Keep both; bậc tự do bỏ component Suppress; Version History và Revert; tìm kiếm và Favourites trong Assembly
  ui43–ui46.mjs         Library vòng 2: mục thư viện trong IndexedDB (tải lại, chuyển dữ liệu cũ, đóng trang giữa chừng, bảng Storage, dọn file part), Import có xung đột và Pack and Go, Grid / Favourites / Select / Properties, linh kiện có Gear và Rack Pinion chạy trong dây chuyền
  lib/fake-idb.mjs      IndexedDB giả trong bộ nhớ và localStorage có giới hạn, cho các bài kiểm tra bộ nhớ
  lib/sim-page.mjs      bản build trong jsdom không có lõi CAD, cho các bài kiểm tra window.sim và Help
  t45.mjs, ui68–ui69    Measure: hình học trên Node (điểm, đoạn, tam giác, mặt cong chính xác), Measure trong Assembly và Library trên lõi CAD, trong Layout; Save to Library giữ tên linh kiện sau Add Motion
  ui70–ui74.mjs         Help (F1, chủ đề theo môi trường, tìm kiếm, liên kết, Esc, lệnh in đậm có thật) và API window.sim: mô tả đầy đủ, mã lỗi, docs/API.md cập nhật, phiên làm việc qua API ở Layout, Assembly, Library và Part
  t40–t44.mjs           vòng 5, lõi trên Node: Photo Eye, Line Logic, camera kiểm tra, sản phẩm NG và Reject Pusher (tất định), số liệu và CSV; dây chuyền không có luật chạy y như engine cũ
  ui75–ui79.mjs         vòng 5 trong app: Photo Eye và Reject Pusher, PropertyManager Line Logic và sim.logic, Inspection và View Through Camera, trạm loại NG qua API, Statistics, Export CSV, chủ đề Help
  ui80–ui85.mjs         (agent C) window.sim như một agent dùng: ví dụ chạy đúng nguyên văn, kết quả khớp dòng returns, Layout (một bước Undo mỗi lệnh, lệnh hỏng không đổi gì, RUNNING khi chạy), tham số sai hàng loạt, Help theo yêu cầu của A, Part/Assembly/Library trên lõi CAD, thư viện
  ui88–ui95.mjs         (agent C vòng 2) tự động hóa dây chuyền: Photo Eye trên dây chuyền mẫu, Line Logic qua window.sim, camera kiểm tra và View Through Camera, sản phẩm NG và Reject Pusher, Statistics và CSV, Measure trong Layout / Assembly / Library, hồi quy, lưu và hiệu năng
  ui96–ui99.mjs         (agent C vòng 3) kiểm tra các sửa C1–C34 ở biên: batch lồng nhau và hai batch cùng lúc, REFUSED/BUSY/RUNNING trên mọi lệnh, Help (Ctrl+S, Back/Forward khi đóng), Part trên lõi CAD (sketchAdd tất cả hoặc không, lệnh sim.app.* BUSY khi lệnh Part đang chạy, insert bị ngắt), features({ near }) ở góc, describe() như agent đọc (async, không có thuộc tính ẩn)
  ui100–ui103.mjs       (agent C vòng 4) quy ước của API trên cả 161 hàm (async, BAD_ARG, WRONG_MODE, RUNNING, { removed }, kết quả khớp dòng returns), mọi ví dụ của describe() chạy đúng nguyên văn, một agent dựng trạm kiểm tra chỉ từ docs/API.md, C35–C61 ở biên
  ui104.mjs             (agent B vòng 4) Reject Pusher thêm lên băng tải đứng ở mép băng và đẩy sản phẩm ra, lens / aim của camera, mọi tham số có mô tả, Help và docs/API.md có mục đặt thiết bị và bảng preset, hình suy biến trong sketch, rời môi trường khi Mate PropertyManager mở hay khi đang chạy
  ui105–ui108.mjs       (agent C vòng 5) C50–C61 với biến thể, các ghi chú đặt thiết bị so với hành vi thật (camera, photo eye, pusher, trục linear), ui102 không còn mẹo vòng, một lượt kiểm tra như người dùng; số không hữu hạn, tên trống, lệnh bị từ chối không đổi rev, chủ đề Help API = panel (C62–C71)
  ui109.mjs             (agent B vòng 5) số không hữu hạn / chuỗi số ở mọi độ sâu của đối số là BAD_ARG, giá trị ngoài khoảng (feature, kích thước sketch, timer, A / B của trục linear) là BAD_ARG, quy tắc tên chung (cắt khoảng trắng, trống là BAD_ARG), lệnh hỏng giữ nguyên rev, chủ đề Help API có mọi dòng tham số và ví dụ
  ui110–ui112.mjs       (agent C vòng 6) C62–C71 với biến thể: số và giá trị logic ở mọi namespace, quy tắc tên trên mọi hàm có tên, rev / 'change' khi lệnh hỏng, text Help API = panel, hành trình trục linear, ghi chú camera / sản phẩm, BAD_ARG hay REFUSED; dùng hợp lệ không bị BAD_ARG nhầm (get → update, file cũ, Pack and Go, thư viện, ô Properties)
  ui113.mjs             (agent B vòng 6) rev chỉ tăng (lệnh Part bất đồng bộ: một 'change' khi xong, không có khi hỏng), addSketch hỏng giữ sketch đang mở, trường có / không chỉ nhận true / false, L / Lc cùng A / B trong một patch, assembly.insert opts.name đặt tên linh kiện (STEP một khối, bản sao), góc Component Pattern 0 / 400 / −30 là BAD_ARG
  ui114–ui115.mjs       (agent C vòng 7) C72–C77 với biến thể (rev chỉ tăng, giá trị có / không ở mọi namespace, hành trình trục linear, tên khi chèn, khoảng của pattern); C78–C81: `origin` của tham chiếu đo chỉ nhận true / false, file cũ có trục quá hành trình hay số lưu dạng chuỗi, batch hỏng không có 'change'
  ui116–ui118.mjs       (agent C vòng 8) C78–C81 với biến thể, autosave cũ lúc khởi động, rà lại các sửa trước; C82–C85
  ui119.mjs             (agent B vòng 8) C82 `origin` cạnh mục / điểm (true thắng, cần linh kiện), C83 Lc ≤ L − 10 (maxOf, không kẹp trong API), C84 batch hỏng giữ Redo, C85 batch chờ lệnh async không được await, số rác / boolean trong file tự sửa
  ui120–ui121.mjs       (agent C vòng 9) C82–C85 với biến thể; C86 (lịch sử Undo đầy), C87 (lệnh không await hỏng ở kiểm tra đối số)
  ui122.mjs             (agent B vòng 9) C86 lịch sử Undo đầy (120 bước) ở Layout, Assembly, Library, Part: batch, update nhiều trường, add có pos vẫn một bước, hỏng thì không đổi gì; undo trong batch hỏng được trả lại; C87 lệnh không await hỏng ở bước kiểm tra đối số làm batch hỏng, `.catch` của fn thì không; measure `face` / `point` thừa cạnh `ref`, loadDocument trả `defaulted`
  ui123–ui125.mjs       (agent C vòng 10) C86, C87 với biến thể ở cả bốn môi trường, các gợi ý vòng 9; C88 (hộp Modify còn mở giữ Undo), C89 (batch lồng nhau)
  ui126.mjs             (agent B vòng 10) C88 hộp Modify đóng và thôi giữ Undo khi sketch thôi được sửa (exitSketch, sketch khác, part.new, undo trong Part, đóng Part, setMode, loadDocument; hộp bị gỡ khỏi trang thì lệnh API kế tiếp thả), C89 batch lồng nhau chờ lệnh không await của chính nó, S3 lịch sử Layout lấy lại sau khi đổi môi trường được cắt về 120
  ui127–ui129.mjs       (agent C vòng 11) C88, C89 với biến thể; C90 (batch lồng nhau), C91 (hộp Modify và lệnh API), S1, S3
  ui130.mjs             (agent B vòng 11) quy tắc batch mới (chỉ batch ngoài cùng là giao dịch, batch lồng nhau không tự trả lại), C91 hộp Modify đóng trước lệnh API, S6 đổi môi trường trong batch là REFUSED
  ui131.mjs             (agent C vòng 12) quy tắc batch theo cách agent dùng (lồng nhau trước / sau await, bắt / không bắt, batch từ nơi khác, đổi môi trường REFUSED), C91 với biến thể; lỗi mới C92–C95
  ui132.mjs             (agent B vòng 12) người dùng và agent cùng lúc: lệnh sửa của người dùng tạm không chạy khi batch chạy (phím, nút, đổi môi trường, Properties, menu chuột phải, hộp Modify, kéo), xem vẫn được, `state().batch` và sự kiện `batch`, C93 sketch mở lại, C95 REFUSED khi fn rời môi trường rồi hỏng, toast khi batch hỏng
  ui133.mjs             (agent C vòng 13) chốt chung không gây lỗi khi không có batch (44 thao tác thật), không bao giờ kẹt (27 kiểu kết thúc batch), giữ lệnh sửa trong Assembly / Part / thư viện; lỗi mới C96–C99
  ui134.mjs             (agent B vòng 13) C96 lưu / xuất file trong lúc batch chạy, C97 thanh "Agent working…" với Stop (ABORTED) và giới hạn thời gian của batch (TIMEOUT, `opts.timeout`), lệnh xong muộn của batch bị dừng không ghi gì, `signal` của fn; C98 ô bị giữ hiện lại giá trị; C99 batch Part hỏng đóng sketch nó mở; Favourites, chọn nhiều, Line Logic, Copy được qua chốt
  ui135–ui136.mjs       (agent C vòng 14) Stop và TIMEOUT trong cả bốn môi trường, mọi đường lưu / xuất khi batch chạy, thanh "Agent working…"; C100–C103
  ui137.mjs             (agent B vòng 14) C100 batch lồng nhau còn chạy khi batch ngoài bị dừng không còn giữ số batch (epoch), batch sau là batch đầy đủ; C101 Export Library trong hộp Storage; C102 null cho đối số tuỳ chọn = bỏ trống; C103 ô chọn bị giữ hiện lại lựa chọn đầu
  ui138.mjs             (agent C vòng 15) C100–C103, S7, S8 với biến thể; C104
  ui139.mjs             (agent B vòng 15) C104 sự kiện đến mọi listener theo đúng thứ tự (hàng đợi trong emit), `seq` của sự kiện `batch`; S9 `null` trong patch của updateFeature; S10 lệnh trong khoảng dừng batch: `details.stopping`
  ui140.mjs             (agent B vòng 16) góp ý F1–F4 của agent A: sự kiện transfer / remove / unload có `product` (= `id`), mọi sự kiện về sản phẩm có `product`; ngoại lệ 1 / 0 của `params.run` / `params.show` trong quy ước; `opts.type` của `line.list` lấy từ catalog (có sensor, pusher); bảng tham số Help: Triggered, Every N-th product is NG
  ui141.mjs             (agent C vòng 16) F1–F4, C104, S9, S10 với biến thể: `product` trên luồng sự kiện `event` (dây chuyền mẫu, trạm mẫu, hai băng tải), CSV không đổi; null trong patch cho mọi trường của mọi loại feature; thứ tự sự kiện với handler gọi lại; thông báo khoảng dừng; C105–C107
  ui86–ui87.mjs         sửa lỗi vòng 1 của C: sim.app.version().api, sim.app.batch, sự kiện error, ẩn/hiện trong Layout, component cố định, Help (tìm không dấu, Back/Forward, F1 trong Mate), screenshot theo kích thước, record.stop() (Promise), packAndGo; trên lõi CAD: một bước Undo cho addSketch/sketchRelate/app.new, Promise.all an toàn, BUSY và REFUSED, chuyển động của linh kiện thư viện trong dây chuyền đọc được, updateCopies; vòng 2 của C (C26–C34): inspections theo id camera, cảm biến trên băng `loop` và qua tia trong một bước, pusher nhanh, id sản phẩm tất định, trường lạ trong luật, sim.describe một hàm; C18: OK của mate trong Layout gắn part (parent.mate, attaches), xóa mate đó thì part thôi đi theo trong cùng một bước Undo
  old/                  bản mô hình cũ, để t4 kiểm tra file thiết kế cũ vẫn mở đúng

dist/
  mo-phong-he-thong-3d.html   bản build, mở trực tiếp bằng trình duyệt
```

## Help và API cho agent

- **Help** (nút **?** trên thanh trên cùng, hoặc **F1**): tài liệu tra cứu cách sử dụng bằng tiếng Việt, mở trong một ngăn kéo bên phải nên vùng 3D vẫn thấy. Mở ở môi trường nào thì vào đúng chủ đề của môi trường đó (Layout, Assembly, Library, Part, hay Sketch khi đang vẽ). Có danh sách chủ đề, ô tìm kiếm (tìm cả tiêu đề và nội dung, gõ không dấu vẫn tìm được: "lap rap" = "lắp ráp"; chủ đề hướng dẫn đứng trước tài liệu API), liên kết giữa các chủ đề, nút **‹ Back** / **› Forward** (Alt+← / Alt+→); F1 trong Mate PropertyManager mở Mates reference; **Esc** đóng. Chủ đề: Bắt đầu nhanh, Bố trí dây chuyền, Thư viện linh kiện, Assembly, Mates reference, Measure (đo), Part, Sketch 2D, Mô phỏng, Cảm biến, logic và kiểm tra (mở bằng F1 khi Line Logic hoặc Statistics đang mở), Quay video, Phím tắt, Giao diện, API cho agent. Nội dung nằm trong `src/help/content.js`.
- **API cho agent** (`window.sim`): mọi thao tác chính có một hàm để AI agent hay script tự làm việc với app: `sim.app` (môi trường, trạng thái, undo/redo, mở/lưu tài liệu dạng JSON, sự kiện, kể cả `on('event')` cho sự kiện của lần chạy: mọi sự kiện `sim.run.events()` liệt kê, ai tạo ra cũng vậy, cả lần inspect của `sim.run.trigger`, gửi khi lệnh tạo ra nó kết thúc), `sim.line`, `sim.mates`, `sim.run` (Play, Step, chạy một khoảng thời gian, đọc vị trí và trạng thái trục, bàn xoay, băng tải, cảm biến, pusher, camera; `inspect`, `trigger`, `fire`, `stats`, `events`, `exportCsv`), `sim.logic` (luật Line Logic), `sim.view` (hướng nhìn, camera, ảnh), `sim.record`, `sim.assembly`, `sim.part`, `sim.library` (kể cả `packAndGo()` trả file Pack and Go dạng object và `updateCopies()` = Update this copy / all copies), `sim.help`, `sim.measure` (đo khoảng cách, góc, bán kính giữa các mặt, cạnh, đỉnh). Đối số và kết quả là JSON thuần (mm, độ, giây, Z lên); bộ lọc của list (`sim.line.list({ type })`, `sim.part.faces / edges({ type })`, `sim.run.events({ kind })`) chỉ nhận các giá trị mô tả ghi, giá trị khác là BAD_ARG kèm danh sách, không trả `[]`; `sim.part.updateFeature` không đổi được loại feature (`patch.type` khác loại là BAD_ARG); lỗi là `SimError` có `code` (BAD_ARG, NOT_FOUND, WRONG_MODE, RUNNING, BUSY, REFUSED, ABORTED, TIMEOUT, UNSUPPORTED, INTERNAL) và `details: { retry, fix? }`: chỉ BUSY (một lệnh khác đang chạy) là "thử lại"; RUNNING (đang chạy hay dừng giữa lần chạy) có `fix: 'sim.run.reset()'`; REFUSED nghĩa là phải làm điều thông báo nói trước. Mỗi hàm đi qua đúng đường của giao diện nên Undo/Redo, lưu và vẽ lại như khi bấm nút; mỗi lệnh thay đổi là một bước Undo, `sim.app.batch(fn)` gộp nhiều lệnh thành một bước (tất cả hoặc không; batch hỏng giữ nguyên cả ngăn Undo lẫn Redo; mọi lệnh trả Promise mà fn gọi, có `await` hay không, đều được batch chờ và gộp vào cùng bước; lệnh nào hỏng, kể cả hỏng ngay ở bước kiểm tra đối số, mà Promise của nó không có ai bắt (`await`, `.catch`, `.then(f, g)`, `Promise.all`) thì cả batch hỏng và được trả về như cũ; `sim.app.undo()` trong fn cũng thuộc batch; batch lồng nhau cũng chờ các lệnh fn của nó gọi theo đúng quy tắc đó, và Promise của nó mang lỗi ra ngoài; Promise fn tự tạo bằng `.then(f)` hay `.finally(g)` rồi để bị từ chối là của fn, môi trường báo là chưa bắt, nên kết thúc chuỗi bằng `.catch`). Lịch sử Undo giữ 120 bước gần nhất, và các quy tắc trên vẫn đúng khi lịch sử đã đầy: trong lúc một lệnh hay batch đang chạy, bước cũ nhất chưa bị bỏ (`holdUndo` / `capUndo` trong `core/state.js`, dùng chung cho Layout, Assembly, Library và Part), xong mới cắt về 120. Một lần giữ có chủ (hộp Modify) không bao giờ sống lâu hơn chủ: khi sketch của hộp thôi được sửa, part bị thay hay đóng, hoặc đổi môi trường, hộp đóng và thôi giữ (`reapHolds`, chạy cả ở mỗi bước push và đầu mỗi lệnh API). Promise chỉ xong khi việc thật sự xong (part đã rebuild); các lệnh Part trả Promise chạy lần lượt nên `Promise.all` an toàn. Phiên bản API: `sim.app.version().api`. Sự kiện `sim.app.on('error')` báo lệnh hỏng, mate không còn thỏa (`UNSATISFIED`), feature dựng lỗi (`BUILD_FAILED`).
- **Quy ước của API** (viết một lần trong `src/api/conventions.js`, hiện ở đầu `docs/API.md` và trong chủ đề Help "API cho agent"), để agent đoán được hàm nó chưa gặp: mỗi namespace có `list` / `get(id)` / `add` / `update(id, patch)` / `remove(id)`; mọi `remove` trả `{ removed: [ids] }`; id ở vị trí đối số luôn tên `id`; trạng thái bật/tắt là boolean cùng tên trong kết quả và trong `update` (`fixed`, `hidden`, `suppressed`, `rigid`, `enabled`, `favourite`), không có hàm đặt riêng; boolean luôn có mặt, không có thuộc tính ẩn; `move` / `rotate` của line và assembly cùng nghĩa đối số (`by: [x, y, z]`, `to`) và cùng dạng kết quả `{ id, pos, rot, world, limited, note }`; hàm có `async: true` trong `sim.describe()` luôn trả Promise (cả lỗi đối số cũng là Promise bị từ chối), hàm khác không bao giờ; mọi tên / tiêu đề trong đối số được cắt khoảng trắng hai đầu, để trống là BAD_ARG (bỏ hẳn thì dùng mặc định); mọi số trong đối số, ở bất kỳ độ sâu nào, phải là số hữu hạn (NaN, Infinity, chuỗi `'45'` là BAD_ARG, không bị đổi thành 0 hay mặc định), giá trị ngoài khoảng (chiều sâu 0, vị trí trục quá hành trình ±(L − Lc)/2, khoảng cách / góc 0 của Component Pattern) cũng là BAD_ARG; mọi giá trị có / không (`keepOpen`, `flip`, `both`, `mid`, `flip2`, `equal` của feature, `construction` của entity sketch...) chỉ nhận `true` / `false`, chuỗi `'false'` hay số 0 / 1 là BAD_ARG (ngoại lệ: `params` của thiết bị nhận giá trị `sim.line.types()` liệt kê, nên `params.run` của băng tải và `params.show` của camera, photo eye là `1` / `0`; còn `then[k].run` của Line Logic là `true` / `false`); lệnh hỏng không đổi gì, kể cả `rev` (không có sự kiện `change`); `rev` chỉ tăng, không bao giờ lùi hay lặp lại một giá trị đã thấy (trong lúc lệnh Part bất đồng bộ hay `sim.app.batch` đang chạy, `rev` đứng yên và chỉ nhảy một lần khi xong, hỏng mà được trả về như cũ thì không nhảy); lệnh không đổi gì (như `update` với đúng giá trị đang có) không thêm bước Undo; số lưu dạng chuỗi trong file cũ (`v: "300"`) được đọc thành số khi mở file, giá trị không phải số (`'abc'`, `''`, `null`) lấy mặc định của loại (thông báo khi mở file nêu tên), lựa chọn 0 / 1 lưu thành `true` / `false` được đọc thành 1 / 0, nên `get` → `update` luôn được nhận. `sim.describe()` là tài liệu tra cứu duy nhất (đã bỏ `sim.help.api`, `fn.help()`, `sim.version`, `sim.mates.measure`, `sim.library.search`).
- **Chuyển môi trường khi đang chạy**: `sim.app.setMode`, `sim.assembly.open`, `sim.part.open`, `sim.library.edit`, `sim.library.openInAssembly` và các hàm `close` không bao giờ tự kết thúc lần chạy (mất số liệu, sự kiện): khi mô phỏng đang chạy hay dừng giữa chừng chúng báo `RUNNING` (`fix: 'sim.run.reset()'`), khi Mate PropertyManager đang mở báo `REFUSED` (`fix: 'sim.mates.cancel()'`), giống `sim.app.new` / `loadDocument`. Nút trên giao diện vẫn tự Reset hay tự đóng PropertyManager như trước.
- **Đặt thiết bị** (cũng viết một lần trong `src/api/conventions.js`, `PLACEMENT`, hiện trong `docs/API.md` mục "Placing equipment" và trong Help): `pos` theo khung của chỗ đứng (sàn hay mặt gắn của `opts.on`); băng tải có gốc dưới tâm mặt băng, x dọc băng −L/2…L/2, y ngang băng, z 0 = mặt băng; thiết bị gắn lên băng tải đứng yên trên khung băng, không bị chở; **ống kính camera nằm dưới gốc camera 100 mm** và Working distance tính từ ống kính (`sim.line.get(cam).lens` / `.aim`, cả khi đang chạy); camera thêm bằng `on` mà không có `pos` thì mặt băng rõ nét, muốn mặt trên sản phẩm cao H rõ nét thì **nâng** camera thêm H; vị trí A / B của trục linear nằm trong ±(L − Lc)/2 (API từ chối giá trị quá hành trình, kể cả khi chỉ đổi L hay Lc làm A / B ra ngoài hành trình mới hay xa hơn; file cũ có A / B đã quá hành trình vẫn sửa được các giá trị khác, `get` → `update` và đổi B vào hành trình đều được nhận; Properties thì kẹp lại); bàn trượt nằm trên thân trục: **Lc ≤ L − 10** (`types()` cho `maxOf: { key: 'L', offset: -10 }`), API từ chối Lc quá giới hạn hay L ngắn đi làm Lc quá giới hạn (BAD_ARG nêu cả Lc và L) và không bao giờ tự đổi một giá trị không được đưa, Properties thì kẹp lại; Reject Pusher đẩy theo +Y của nó, thêm bằng `on: convId` mà không có `pos` thì đứng ở mép gần của băng (y −W/2); `fired` của luật đếm lần điều kiện xảy ra, không phải lần hành động đã chạy xong. Bảng preset và tham số (khóa, đơn vị, giá trị nhỏ nhất, mặc định) trong `docs/API.md` sinh từ `sim.line.presets()` / `types()`.
- Mô tả của mỗi hàm (tham số, kết quả, ví dụ) viết ngay cạnh hàm trong `src/api/` bằng `def()`; `sim.describe()` trả về tất cả (`sim.describe('logic')` một namespace, `sim.describe('logic.add')` danh sách một hàm), chủ đề Help "API cho agent" và [`docs/API.md`](docs/API.md) (sinh bằng `npm run docs`, cũng chạy trong `npm run build`) đều lấy từ đó. Thêm một hàm: viết nó bằng `def(ns, name, { summary, modes, params, returns, example }, fn)` trong file của namespace, rồi chạy `npm run build`. Tham số không có `desc` nhận mô tả mặc định theo tên (`opts` / `patch` liệt kê các trường, `id` nói là id của gì theo namespace). `sim.help.topic('api').text` là đúng nội dung panel hiện (quy ước, mã lỗi, đặt thiết bị, preset, các hàm). Bài `ui71` báo lỗi khi một hàm thiếu mô tả hay `docs/API.md` chưa cập nhật.
- **Batch** (`sim.app.batch(fn)`, vòng 11): một quy tắc đơn giản. Chỉ batch ngoài cùng là một giao dịch (một bước Undo, được cả hoặc không gì cả). Batch mở trong lúc một batch khác đang chạy (lồng nhau, trước hay sau `await`, hay từ nơi khác) nhập vào batch ngoài cùng và không bao giờ tự trả lại gì; Promise của nó trả giá trị của fn, hoặc bị từ chối với lỗi của fn hay lỗi đầu tiên không được bắt của các lệnh fn gọi trước `await` đầu tiên (lệnh gọi sau `await` thuộc batch ngoài cùng). Không bắt lỗi đó thì batch ngoài cùng hỏng và trả lại tất cả; bắt thì nó chạy tiếp và giữ mọi thay đổi. Trong lúc batch chạy, lệnh đổi môi trường (`setMode`, `open`, `close`, `loadDocument` sang môi trường khác) là `REFUSED`, nên batch luôn là một bước. Không còn `BUSY` cho batch thứ hai (trừ lúc batch ngoài đang kết thúc).
- **Người dùng và agent cùng lúc**: lệnh Part làm đổi part khi hộp **Modify** của kích thước đang mở thì đóng hộp trước (bỏ giá trị gõ chưa áp dụng, giá trị đã Rebuild giữ thành bước Undo riêng), nên Cancel của hộp không trả lại thay đổi của API và lệnh API không bị gộp vào bước của hộp. Vòng 12: trong lúc một batch đang chạy, các lệnh sửa của người dùng trên giao diện (thanh công cụ, ribbon, phím tắt Ctrl+D / Delete / Ctrl+Z, đổi môi trường, mở hộp Modify, kéo trong khung 3D, ô Properties, PropertyManager làm đổi tài liệu) tạm không chạy và chỉ báo "An agent is making changes. Try again in a moment." (một chốt chung, `src/ui/agent-hold.js`, nghe mọi phím, click, đổi giá trị, thả file trước mọi handler của app); xem vẫn được (camera, chọn, Help, Measure, Statistics). `sim.app.state().batch` cho biết một batch đang chạy và sự kiện `batch` (`start` / `end`) báo lúc bắt đầu và kết thúc, để mỗi lúc chỉ một client làm việc. Batch hỏng sau khi người dùng đã thấy thay đổi thì báo bằng toast; batch Part hỏng mở lại sketch đang mở lúc nó bắt đầu; batch mà fn đã rời môi trường rồi hỏng thì `REFUSED` nói rằng không gì được trả lại. Vòng 13: khi batch giữ lệnh sửa, app hiện thanh nhỏ "Agent working…" có nút **Stop**; Stop làm batch hỏng với mã `ABORTED` và trả lại mọi thay đổi, nên người dùng luôn lấy lại được app. Batch có giới hạn thời gian `sim.app.batch(fn, { timeout })` (giây, mặc định 120), quá giờ thì hỏng với `TIMEOUT` và được trả lại như vậy; fn nhận `{ signal }` (`AbortSignal`) để tự thoát. Lệnh của batch bị dừng mà xong muộn hơn bị từ chối với cùng mã, không ghi gì sau khi đã trả lại (lệnh Part kiểm tra trước khi đổi part, lệnh chèn đang đọc file không còn chỗ để chèn). Lưu và xuất file vẫn chạy trong lúc batch chạy (link tải của app không bị giữ, toast "Downloaded" chỉ hiện khi tải thật); ô Properties / tên tài liệu bị giữ thì hiện lại giá trị cũ; batch Part hỏng đóng sketch mà fn mở khi lúc đầu không có sketch nào mở; Favourites, chọn nhiều linh kiện thư viện, mở Line Logic và nút Copy của hộp dự phòng không bị giữ. Vòng 14: số batch đang mở thuộc về batch ngoài cùng (`batchQ.epoch` trong `api/core.js`): khi nó kết thúc vì bất kỳ lý do gì, batch lồng nhau còn chạy không còn giữ số đó, batch lồng nhau còn chờ lúc batch ngoài kết thúc thì ngừng chờ và hỏng với cùng mã, và batch kế tiếp luôn là một batch đầy đủ (giao dịch, giới hạn thời gian, Stop, sự kiện). Sau Stop hay TIMEOUT lời từ chối có thể đến chậm tới 10 giây (chờ các lệnh đang chạy xong). Truyền cho `batch` một hàm của mình, không phải hàm API (`() => sim.app.undo()`). `null` cho một đối số tuỳ chọn (hay một trường của `opts`) được coi như bỏ trống, hợp với cầu nối JSON / Python gửi `None`.
- `window.__app` vẫn là tay cầm nội bộ cho các bài kiểm tra; agent nên dùng `window.sim`.

## Cảm biến, Line Logic, camera kiểm tra, sản phẩm NG và thống kê (vòng 5)

Biến dây chuyền từ các chuyển động chạy theo giờ thành một trạm máy thật, để kiểm tra thời gian chu kỳ của một trạm machine vision. Hướng dẫn chi tiết: Help › **Cảm biến, logic và kiểm tra**.

- **Photo Eye** (loại `sensor`, nhóm Sensors and Actuators, preset `eye`): chùm tia dài `L` ngang (local Y) hoặc dọc (local X) ở độ cao `h`. Gốc tọa độ là mặt nó đứng (mặt băng tải). Mỗi bước mô phỏng, World biến đoạn tia về hệ tọa độ của từng sản phẩm rồi cắt với hộp hoặc trụ (không raycast, không vẽ thêm); ON khi có sản phẩm cắt tia (tia đỏ), OFF khi trống (tia xanh); cạnh lên/xuống là sự kiện `sensor`, có đếm. Tia còn được thử trên quãng di chuyển từ bước trước (tư thế tia và sản phẩm khi đó và bây giờ, chia nhỏ hơn sản phẩm), nên sản phẩm nhỏ trên băng nhanh đi qua tia trong một bước vẫn được đếm, với cặp ON/OFF ở bước đó; cú nhảy về đầu băng `loop` không tính.
- **Line Logic** (`doc.logic`, nút **Line Logic** trên thanh Motion Study, `src/simulation/logic.js`): luật `{ id, name, on, when, delay, then }`. Trigger: `sensor` (ON/OFF, có thể lọc sản phẩm đã kiểm tra NG/OK), `camera` (kết quả OK/NG), `timer`, `start`. Hành động: `conveyor` (Run/Stop, ghi đè State trong lúc chạy), `axis` (Go to A/B), `rotary` (Index), `camera` (Trigger), `pusher` (Fire), `wait`. Trục linear và bàn xoay có thêm Motion type **Triggered** (`mode: 'trig'`): đứng ở A tới khi có lệnh, đi theo biên dạng hình thang của chính nó (`World.linPos`, `World.rotAngle`). Luật tham chiếu thiết bị đã xóa được giữ lại (Undo xóa thì chạy lại), hiện đỏ và bị bỏ qua; cảnh báo khi trục chưa Triggered. Mỗi lần kích hoạt là sự kiện `rule`. Qua API (`sim.logic.add/update`), trường lạ trong `when` hay một hành động (gõ sai như `reslt`, `strat`) bị từ chối BAD_ARG kèm danh sách trường hợp lệ (`TRIGGER_FIELDS`, `ACTION_FIELDS`), không bị bỏ qua lặng lẽ; file mở ra vẫn dễ dãi (bỏ trường lạ).
- **Camera kiểm tra** (`src/simulation/vision.js`): tham số `trig` (`off` / `every` + `period` / `logic`) và `dof`. Khi chụp: điểm viền của sản phẩm chiếu phối cảnh lên mặt phẳng ở khoảng cách làm việc (ống kính ở z = −100 của camera); `full` khi mọi điểm lọt khung, `focus` khi mặt trên cách ống kính trong wd ± dof/2. Lịch **Every** có bộ đếm riêng (`World.camPer`), nên lần chụp thêm do luật hay `sim.run.trigger` không làm lệch lịch. Sự kiện `inspect`, vùng nhìn chớp màu 0,2 s, sản phẩm nhớ kết quả (`insp`) để luật lọc NG. **View Through Camera** (`viewport/views.js`): đặt camera 3D tại gốc camera, nhìn dọc trục, góc nhìn dọc khớp `fh` ở `wd + 100`; mọi hướng nhìn chuẩn trả lại góc 38°.
- **Sản phẩm NG**: sản phẩm có tham số `q` (OK/NG); bộ cấp băng tải có `ngEvery` (cứ sản phẩm thứ N là NG, đếm theo từng băng tải nên lần chạy nào cũng như nhau). Sản phẩm NG có nhãn đỏ (chi tiết trang trí, không đổi chỉ số mesh). Sản phẩm bộ cấp tạo ra có id tất định `<id băng tải>-p<k>` (k: thứ tự cấp trong lần chạy; thêm `-2`… nếu tài liệu đã dùng id đó), nên hai lần chạy giống nhau cho `sim.run.events()` giống hệt.
- **Reject Pusher** (loại `pusher`, preset `pusher`): đẩy theo +Y của nó, mặt tấm đẩy ở y = 0 khi thu về. Khi bắn, tấm đẩy ra với tốc độ `v`; sản phẩm mà mặt tấm đẩy quét qua trong bước đó (từ vị trí ở bước trước tới bây giờ, cuối hành trình là đủ `S` dù hành trình ngắn hơn một bước) được gắn vào cần đẩy (`mounts.rod`) với mặt gần áp vào mặt tấm đẩy, nên pusher 2–20 m/s không xuyên qua sản phẩm nhỏ; hết hành trình nó sang băng tải/bàn xoay bên dưới, trở về băng nếu hành trình chưa đẩy ra khỏi băng, hoặc ra khỏi hệ. Sự kiện `reject`.
- **Statistics** (nút **Statistics**, `src/simulation/stats.js`, `src/ui/stats.js`): số sản phẩm cấp (OK/NG), chuyển tiếp, rời dây chuyền, bị loại, năng suất, đếm và thời gian chu kỳ ở từng cảm biến, số lần chụp của camera, pusher, luật; nhật ký sự kiện (2000 dòng cuối) và **Export CSV** (`t,kind,item,product,from,to,state,result,detail`). Cập nhật 4 lần/giây khi chạy, không vẽ thêm khung 3D.
- Tất cả chạy trong `world.step(dt)`, tất định, Reset xóa trạng thái và giữ luật. Một dây chuyền không có cảm biến, camera kiểm tra hay luật không chạy phần mới nào (bài `t41` so sự kiện với engine cũ). File cũ mở như trước: tham số mới có giá trị mặc định không làm gì; dây chuyền không có luật được lưu không có khóa `logic`.
- API: `sim.line.add({ preset: 'eye' | 'pusher' })`, `sim.logic.*` (luật qua API có `enabled` thay cho `on` của file), `sim.run.equipment()` (trạng thái lúc này: photoEyes, pushers, cameras `{ id, name, inView }`, inspections một dòng mỗi camera theo id, motions của linh kiện thư viện trong dây chuyền; `sim.run.stats()` là số đếm từ lúc bắt đầu chạy: `photoEyes`, `inspectionTotals`, `cameras`…), `sim.run.poses()` (kèm các part bên trong linh kiện thư viện), `sim.run.inspect/trigger/fire/stats/events/exportCsv`, `sim.view.throughCamera`, `sim.app.on('event')`. Ví dụ trạm kiểm tra đầy đủ: `STATION_EXAMPLE` trong `src/help/content.js` (bài `ui78` chạy đúng nguyên văn).

## Động cơ, hộp số, PLC và IPC

Hướng dẫn chi tiết: Help › **Động cơ và hộp số** và **PLC và máy tính công nghiệp**.

- **Động cơ** (loại `motor`, nhóm Mechanical › Motors and Gearboxes): `kind` `ac` (động cơ không đồng bộ 3 pha, khung IEC 63…132 theo công suất và số cực, lắp B3 / B5 / B14, lưới 50 / 60 Hz hay biến tần) hoặc `step` (động cơ bước NEMA 17 / 23 / 34, vi bước, tần số xung). **Servo Motor** (`servo`) giữ nguyên, thêm tốc độ `rpm`. **Hộp số** (`gearbox`): `kind` `pl`, `worm`, `helical`, `bevel`, `ratio` tùy ý (≥ 1), hiệu suất điển hình theo loại và tỷ số. Bảng số liệu trong `src/equipment/drives.js`, kích thước vẽ trong `src/equipment/drive-geo.js`.
- **Ghép**: chuỗi truyền động chính là cây gắn (Moves with, `sim.line.attach`, `sim.line.add({ on })`), không có trường mới. Gắn hộp số vào động cơ (hay động cơ vào hộp số, hay cả cụm vào băng tải, trục, bàn xoay) thì nó khớp trục (`drive-geo.js` `snapPose`, `seatPose`), và chuỗi treo trên thiết bị được đặt lại (re-seat) để trục ra cuối nằm đúng chỗ nhận truyền động (`drivePoint`): trục tang chủ động của băng tải, khối đầu trục tuyến tính, cổng vào bên hông bàn xoay. Một bước Undo. `sim.line.attach(id, { to, snap: false })` giữ nguyên chỗ.
- **Drive** của Conveyor, Linear Axis, Rotary Table: `'set'` (mặc định: như trước, từng byte) hoặc `'motor'`: tốc độ = tốc độ động cơ ÷ tích tỷ số × bộ truyền (đường kính tang `drum`, bước `lead`, tỷ số bàn `itab`); trục động cơ và hộp số quay đúng tốc độ thật (`mov.shaft`, chỉ `rotation.x`, không cấp phát mỗi khung). Mô-men chỉ tính và cảnh báo, không có mô hình tải. Với `'motor'` băng tải không vẽ động cơ giảm tốc gắn sẵn và trục tuyến tính không vẽ servo gắn sẵn.
- **PLC** (`plc`) và **IPC** (`ipc`), nhóm Control Systems: mô hình kích thước thật, không đổi mô phỏng; `sim.line.get(id).io` so số I/O của PLC với nhu cầu của dây chuyền (cảm biến, camera, băng tải, trục, pusher, động cơ bước / servo / biến tần đang kéo), `.ports` so cổng GigE của IPC với số camera.
- Ngân sách GPU: mỗi mô hình ≤ 16 mesh, ≤ 2200 tam giác (`node scripts/mech-budget.mjs --all`), vật liệu dùng chung `M()`.

## Program (sequences): lập trình chu trình máy (vòng 10)

Lập trình máy như PLC, ngay trong mô phỏng: đọc cảm biến, đóng mở van khí nén, chạy và dừng băng tải, chia độ bàn xoay, gắp đặt sản phẩm, theo từng bước của một chu trình máy. Hướng dẫn chi tiết: Help › **Lập trình logic (Sequence / SFC)** (F1 trong khung Program).

- **Mở**: nút **Program** trên thanh Motion Study (cạnh Line Logic) mở khung **Program** dưới vùng 3D (`#dock`, kéo mép trên để đổi chiều cao, được nhớ; Esc khi con trỏ ở trong khung để đóng). Bốn tab: **Sequences** (danh sách Sequence, bảng step và transition, sơ đồ SFC thu nhỏ chỉ đọc), **I/O Tags** (mọi tín hiệu, địa chỉ PLC Siemens / Mitsubishi, giá trị lúc chạy, forcing, Export CSV), **Variables**, **Text** (cả chương trình dạng chữ, Apply = một bước Undo). Bảng vận hành: **Start**, **Stop**, **Reset**, **Step mode**, **Next**, **Ack**, **Auto**, đèn RUN / STOP / FAULT, số chu kỳ và thời gian chu kỳ.
- **Tag và tín hiệu**: mỗi cơ cấu có tag (`CV1`, `PE1`, `RT1`, `CYL1`…) và bộ lệnh / trạng thái riêng (`CV1.RUN`, `RT1.INDEX`, `CYL1.EXT`, `PE1.ON`, `CYL1.AT_EXT`…). **Sequence** = biểu đồ SFC (IEC 61131-3): step với action N S R P D L, SET, INC / DEC, LOG, ALARM; transition với điều kiện (`PE1.ON AND NOT CYL1.BUSY`, `S2.T > 1.5s`, `RE(…)`), delay, rẽ nhánh, song song; watchdog, chu kỳ máy. Trong action, chọn **cơ cấu** thì ô kế tiếp chỉ liệt kê lệnh của nó; nút **…** cạnh điều kiện mở bộ chọn điều kiện (cơ cấu → tín hiệu → giá trị → AND / OR).
- **Mẫu** (**From template…**, `sim.seq.templates / fromTemplate`, `src/simulation/prog-templates.js`): dừng băng tải tại cảm biến; đẩy sang bàn xoay rồi chia độ; chụp và loại NG; gắp đặt; xi lanh ra vào; chia độ bàn xoay. Wizard chỉ liệt kê thiết bị đúng loại cho từng vai trò.
- **Forcing**: ép input / output ở tab I/O Tags khi chạy thử; dòng bị ép có vạch cam và chữ F, thanh trạng thái hiện **FORCED n**; không lưu vào file.
- Giao diện kiểu công nghiệp: panel xám, đường kẻ 1 px, không gradient, không bóng, không hiệu ứng (trừ màu đèn); bảng dòng 24 px; một họ chữ giao diện và một họ chữ mono (tag, địa chỉ, điều kiện, Text). Mọi chỉnh sửa đi qua `src/document/prog-doc.js` (một bước Undo, khóa khi đang chạy). Mã: `src/ui/prog-dock.js` (khung, tab, bảng vận hành, cập nhật trực tiếp ≤ 4 lần/giây không dựng lại HTML), `src/ui/prog-seq.js` (Sequences, bộ chọn điều kiện, wizard mẫu, `sfcSVG`), `src/ui/prog-io.js` (I/O Tags, Variables, Text), `src/styles/prog.css`.
- **Chữ**: một chuẩn cho cả app (`src/styles/pro.css`): `--font-ui` (Segoe UI, system-ui…), `--font-mono` (Consolas…), bốn cỡ `--fs-xs` 11 px (tiêu đề cột viết hoa, đơn vị), `--fs-sm` 12 px (nội dung, bảng, ô nhập), `--fs-md` 13 px, `--fs-lg` 15 px. Mọi khai báo `font-size` / `font-family` trong `src/styles/*.css` dùng các token này (trừ hai dòng `/* fs-exception */`).

## Các tầng và quy tắc phụ thuộc

Mã chia làm hai tầng.

- **Lõi** gồm `equipment/`, `mates/`, `simulation/` và `cad/` (trừ `client.js`). Tầng này không dùng DOM, nên chạy và kiểm tra được trực tiếp trên Node (`t1`–`t7`). Khi thêm logic mới về thiết bị, ràng buộc hay chuyển động, hãy đặt ở đây.
- **Ứng dụng** gồm `core/`, `viewport/`, `document/`, `ui/` và `main.js`. Tầng này dùng lõi và trình duyệt, được kiểm tra qua bản build (`ui`–`ui9`).

Lõi không được import từ tầng ứng dụng.

Một số quy ước cần giữ:

- Đơn vị là mm, giây và độ. Trục Z hướng lên, thứ tự góc Euler là `'ZYX'`.
- Các module giao diện không chạy lệnh nào khi được import. Phần gắn sự kiện nằm trong hàm `init()` của từng module, và `main.js` gọi chúng theo đúng thứ tự.
- Trạng thái dùng chung nằm trong `core/state.js` (đối tượng `S`). Không gán lại một biến được import từ module khác, vì JavaScript không cho phép. Nếu cần đổi giá trị, hãy viết một hàm trong module sở hữu biến đó, ví dụ `panEnd()` trong `camera-controls.js`.
- Ràng buộc lưu chỉ số của các mesh chọn được trên chi tiết. Vì vậy thứ tự, loại hình và số phân đoạn của các mesh này là một phần của định dạng file. Chi tiết trang trí mới phải thêm bằng `deco()`, `dbox()`, `dcylZ()`… trong `parts.js`, để không làm lệch chỉ số. Bài `t4` sẽ báo lỗi nếu điều này bị phá vỡ.

## Môi trường Library và thư viện linh kiện

Nút **Library** (trước đây là Component Designer) mở một không gian thiết kế riêng, dây chuyền được cất lại và trở về nguyên vẹn khi đóng.

1. Bấm **Open** để mở một assembly `.asm.json` hoặc một file STEP. File STEP được đọc kèm cấu trúc lắp ráp (XCAF, như Insert trong môi trường Assembly): mỗi part đặt trong file là một part ở đúng vị trí, góc xoay, tên và màu trong file (part dùng hai lần là hai part cùng một khối); file STEP không có cấu trúc thì mỗi khối một part. Part đầu tiên được cố định. Trong môi trường Assembly, nút **Add Motion** đưa thẳng assembly đang mở sang đây. **Insert Part** chèn thêm part từ môi trường Part hoặc từ file. Cũng có thể thêm chi tiết đơn giản từ Part Templates. Chi tiết đầu tiên được cố định ở gốc tọa độ.
2. Chọn một part rồi nhấn **Edit Part** để sửa nó trong môi trường Part (sketch, feature, Hole...). Nhấn **Back** để đặt part đã sửa trở lại: mọi bản sao của part đổi theo, mate được chuyển sang mặt mới cùng hướng gần nhất, và có thể Undo. Part của môi trường Part trong trình duyệt không bị đụng tới. Part Templates vẫn là chi tiết kiểu cũ, sửa nhanh ngay trong panel thuộc tính (phác thảo trên XY, XZ, YZ, Extrude, Revolve, Cut-Extrude Blind hoặc Through All); nút **Convert** chuyển chúng sang part B-rep.
3. Dùng Mate để lắp ghép. Panel thuộc tính và cây hiện số bậc tự do còn lại của từng chi tiết, mũi tên trên chi tiết đang chọn chỉ các bậc đó. Khi còn 0 bậc, chi tiết là fully defined.
4. Với mỗi bậc tự do còn lại, nhấn **Add motion** để gán chuyển động: giới hạn A và B, tốc độ, gia tốc, thời gian dừng, kiểu chạy (qua lại, một lần, quay liên tục, chia độ).
5. Nhấn Play để mô phỏng thử, Reset để về vị trí lắp.
6. **Save to Library** lưu linh kiện vào My Components rồi trở về dây chuyền. Linh kiện chưa lưu được giữ làm bản nháp. Linh kiện làm từ part của môi trường Part hoặc file STEP mang theo các file part đó (trường `srcs` của mục thư viện), nên thư viện, file `.component.json` và file dây chuyền đều mở được một mình.

Trong thư viện, mỗi linh kiện có nút Edit và Delete. Linh kiện đặt vào dây chuyền chạy chuyển động của nó cùng mô phỏng, và các chi tiết của nó là điểm gắn cho thiết bị khác.

### Từ Assembly sang Library

- **Save to Library** (nút `#bAsmSaveLib` trên thanh của môi trường Assembly): lưu assembly đang mở (các part và mate, không cần chuyển động) thành một linh kiện trong My Components chỉ trong một bước, hỏi tên và loại. Môi trường Assembly vẫn mở và từ đó được nối với linh kiện vừa lưu.
- **Open in Assembly** (nút trên mỗi linh kiện của My Components, hoặc chuột phải): mở các part và mate của linh kiện trong môi trường Assembly, nối với linh kiện đó. Khi đó Save to Library hỏi **Update** (thành phiên bản mới, giữ chuyển động, mặt lắp và thuộc tính của linh kiện ở các part còn đó) hoặc **Save as New**. Bản đã đặt trong dây chuyền thấy có phiên bản mới và có Update this copy / Update all copies như trước.
- **Add Motion** từ một assembly đã nối với linh kiện mang theo chuyển động, mặt lắp và thuộc tính của linh kiện, và Save to Library trong môi trường Library cập nhật đúng linh kiện đó.
- Trong môi trường Assembly, bảng Insert Components có nhóm **My Components** (ô tìm kiếm tìm cả mô tả và từ khóa, linh kiện yêu thích ★ đứng đầu): bấm hoặc kéo một linh kiện vào khung nhìn để chèn nó **thành một sub-assembly mang tên linh kiện**, như SolidWorks chèn một cụm, đặt cạnh assembly hoặc ở chỗ thả. Linh kiện không chuyển động (không mate, hoặc đã khóa hết) vào ở dạng **Rigid** (đi như một khối); linh kiện chuyển động được (có chuyển động, hoặc có mate để lại bậc tự do như con trượt, hộp số) vào ở dạng **Flexible** để cơ cấu vẫn chạy và kéo được (`libMoves` trong `document/lib-asm.js`). Sub-assembly chỉ một tầng: các sub-assembly bên trong linh kiện được gộp vào nó, riêng một sub-assembly rigid bên trong linh kiện flexible thì đứng riêng cạnh nó với tên `<linh kiện> / <tên>` để vẫn là một khối. Mỗi bản chèn có sub-assembly của riêng nó (id mới) và nhớ mục thư viện và phiên bản đã chèn (`sub.lib`). Chuột phải để đổi Rigid/Flexible hoặc Dissolve. Chỉ khi assembly đang trống thì part cố định của linh kiện vẫn cố định; chuyển động của linh kiện ở lại trong thư viện. Undo lấy ra cả cụm. Linh kiện một part vào như một component.
- Sub-assembly (`doc.subs`) đi theo assembly ở mọi bước: Save to Library, Add Motion (môi trường Library thấy sub-assembly rigid là một khối), Open in Assembly → Update, Export/Import, Pack and Go và bản đặt trong dây chuyền. Save to Library và Add Motion lấy assembly đã xác nhận (`committedDoc()`), không mang mate hay Move chỉ đang xem trước. Số bậc tự do ghi vào thư viện không tính component bị Suppress.
- **Library đổi trong lúc assembly đang mở** (vòng 4): Save to Library ghi phiên bản assembly đã mở (`S.doc.fromLib.v`). Nếu trong lúc đó thư viện đã có phiên bản mới hơn (Revert, hoặc Update từ assembly khác), hộp thoại cảnh báo (`#mLibNewer`) như SolidWorks cảnh báo file đã bị người khác sửa và đưa **Save as New** lên làm nút chính, kèm **Update anyway** (phiên bản đó vào Version History) và **Cancel**.
- **Rigid hay Flexible** (vòng 4): `libMoves` tính bậc tự do của cơ cấu so với chính đế của linh kiện (`mechDof`: tổng DOF trừ 6 cho mỗi nhóm part trôi tự do không gắn vào part cố định nào, theo `refParts`). Một bản sao giữ vào seed bằng mate Lock (Mirror/Pattern "Keep with seed") mà cả cặp chỉ trôi cùng nhau thì vào Rigid; con trượt trôi tự do (thanh ray không cố định) vẫn Flexible vì con trượt chạy trên ray.
- **Update from Library** (vòng 4): khi mục thư viện của một sub-assembly đã chèn (`sub.lib`) có phiên bản mới hơn, dòng của sub-assembly trên cây có dấu ↻ (`[data-sublib]`) và chuột phải có **Update from Library** (`updateSubFromLib` trong `document/lib-asm.js`). Part của phiên bản mới thay vào chỗ cũ: sub-assembly giữ vị trí (khung của linh kiện đặt theo anchor của nó), tên, Rigid/Flexible; part còn trong linh kiện (nhận qua `item.lref` = bản chèn và part trong mục thư viện, hoặc theo tên với bản chèn cũ) giữ id, tên, Fixed/Hidden/Suppress, nên mate từ phần còn lại của assembly vẫn giữ nếu mặt, cạnh hoặc đỉnh nó dùng vẫn còn trên part (so với bảng mặt/cạnh của khối mới khi file part đổi). Mate không giữ được bị xóa và được liệt kê; mate bên trong là của phiên bản mới; Exploded View và Positions bỏ part không còn. Một bước Undo. **Replace with Library Component…** đặt một linh kiện khác vào cùng chỗ (part khớp theo tên), sub-assembly mang tên linh kiện mới.
- **Exploded View và Positions** (vòng 4) đi theo linh kiện: Save to Library lưu `doc.explode` và `doc.positions` vào `def` của mục thư viện (`fixDef` giữ chúng), Open in Assembly mở lại, Edit in Library / Add Motion giữ nguyên, Update không có thì bỏ, Revert, Export/Import mang theo. Khi chèn linh kiện vào assembly khác thì chúng không được thêm vào assembly đó.

### Quản lý My Components

- Lọc theo loại (ô **All categories**), sắp xếp theo tên, mới nhất, kích thước hoặc số part; ô tìm kiếm tìm cả tên, loại, hãng, mã, từ khóa, mô tả.
- Mỗi dòng ghi số part, số chuyển động, số bậc tự do còn lại (lúc lưu) và kích thước (kể cả file part).
- Nút ⋯ hoặc chuột phải: Edit in Library, Open in Assembly, **Properties…** (tên, loại, mô tả, từ khóa, hãng, mã, giữ phiên bản), Rename… (tên và loại), Duplicate (bản sao mới, phiên bản 1), Add to / Remove from Favourites, Export Component… (`.component.json` kèm file part và số phiên bản), **Version History…**, Delete… (hỏi trước).
- **Version History…**: mỗi lần linh kiện có phiên bản mới (Update, Save to Library, Import bản mới hơn), phiên bản cũ được giữ lại, tối đa 5 phiên bản gần nhất, trong IndexedDB (`libver:<id>`; trình duyệt không có IndexedDB thì chỉ trong phiên này). Hộp thoại liệt kê từng phiên bản (số part, chuyển động, bậc tự do, thời điểm); **Revert to version n** đưa part, mate và chuyển động của phiên bản đó trở lại thành phiên bản mới nhất (phiên bản bị thay vào lịch sử, tên và thuộc tính giữ như hiện tại), bản đặt trong dây chuyền thấy có bản mới. File part mà chỉ một phiên bản cũ dùng không bị Clean up bỏ. Rename và Properties không tạo phiên bản. Delete xóa cả lịch sử.
- Linh kiện mà trình duyệt không có file part của nó (ví dụ lưu khi bộ nhớ đầy) ghi **⚠ Part files missing** trên dòng và giải thích khi rê chuột; chèn vào assembly thì báo `Could not insert …` kèm lý do, đặt vào dây chuyền thì báo vì sao không thấy part, thay vì im lặng không dựng được.
- Danh sách là mặc định; nút **Grid** (`#lView`) hiện My Components thành lưới ảnh lớn, **List** trở lại.
- **Favourites**: ngôi sao trên mỗi dòng; chọn **★ Favourites** trong ô loại để chỉ hiện linh kiện yêu thích (lưu trong trình duyệt này, `vsim3d-libfav`).
- **Select** (`#lPick`): mỗi dòng có ô chọn (bấm vào dòng cũng là chọn, không đặt vào dây chuyền), thanh chọn có **All**, **★**, **Export** (một file thư viện chỉ gồm các linh kiện đã chọn, kèm file part) và **Delete** (hỏi trước, xóa tất cả một lần).
- **Import** (file thư viện, `.component.json` hoặc `.pack.json`): linh kiện mới được thêm, bản có phiên bản mới hơn thì cập nhật, bản giống hệt thì bỏ qua. Bản cũ hơn hoặc khác nội dung cùng id thì hỏi **Keep mine** (giữ bản của bạn), **Replace** (lấy bản trong file) hoặc **Keep both** (thêm bản trong file với tên "… (imported)"); Cancel không nhập gì. Thông báo ghi rõ đã thêm, cập nhật, bỏ qua bao nhiêu.
- **Pack and Go** (`#lPack`): đóng gói dây chuyền đang mở, các linh kiện thư viện đặt trong đó và mọi file part chúng dùng thành một file `.pack.json`. **Open** file đó ở trình duyệt khác: các linh kiện vào My Components (hỏi khi xung đột như Import) rồi dây chuyền mở ra, các bản đặt dựng lại chỉ từ file part trong gói. Trả lời **Keep both** thì các bản đặt của dây chuyền thuộc về bản "… (imported)" đi cùng gói, không phải bản khác đang có ở đây. Một linh kiện đơn lẻ thì dùng Export Component, nhiều linh kiện thì Select → Export.

### Lưu trong trình duyệt

- Mục thư viện (cả ảnh xem trước) và file part (nội dung STEP có thể nhiều MB, và feature của part) được giữ trong **IndexedDB**: mỗi mục một bản ghi `lib:<id>`, file part `src:<khóa>`. Mục thư viện chỉ ghi tên khóa của file part, nên một file STEP không bị lưu hai lần. Ứng dụng đọc từ bản trong bộ nhớ (đồng bộ), ghi ra IndexedDB ở nền; khi trang mở, thư viện hiện lại ngay khi IndexedDB trả lời. Dữ liệu cũ trong localStorage (`vsim3d-lib`, `vsim3d-srcs`, mục thư viện có `srcs`) tự chuyển sang khi mở trang, bản nào mới hơn thì giữ bản đó.
- Đóng hoặc ẩn trang (`pagehide`, `visibilitychange`) khi một lần ghi chưa xong: lần ghi được đẩy đi ngay và một bản sao được giữ trong localStorage, lần mở sau gộp lại và chuyển sang IndexedDB. File part chưa ghi xong cũng được chép ngay vào localStorage (`srcStash()` trong `cad-src.js`, một lần, mục thư viện không mang thêm bản thứ hai); mục thư viện mang theo file part nào chưa được giữ mà cũng không chép được (`srcKept`). Ghi xong thì bản sao trong localStorage được bỏ. Xóa một mục trước khi IndexedDB trả lời cũng không bị bản trong IndexedDB đưa trở lại.
- Trình duyệt không có IndexedDB thì thư viện và file part vẫn giữ trong localStorage như trước.
- Khi bộ nhớ đầy (localStorage khoảng 5 MB, hoặc IndexedDB), trang báo rõ phần nào không giữ được (hộp thoại lần đầu, sau đó là thông báo nhỏ), không mất gì khi trang còn mở, và gợi ý **Export Library** / lưu file. Save to Library không giữ được thì không báo đã lưu, linh kiện vẫn mở. Lưu được mục thư viện mà không giữ được file part (IndexedDB đầy) thì Save to Library báo `… is in My Components for now, but its part file … could not be kept`, kèm cách giữ (Export Component, dọn bộ nhớ), thay vì "Saved".
- **Storage…** (`#lStorage`): nơi lưu (IndexedDB hay localStorage), số mục thư viện và file part cùng dung lượng, phần trình duyệt cho dùng và còn trống (`navigator.storage.estimate`, khi trình duyệt có), và **Clean up unused part files**: bỏ các file part không assembly, part, dây chuyền, bước Undo hay linh kiện thư viện nào dùng nữa (ví dụ part đã chèn rồi xóa), khỏi bộ nhớ và IndexedDB.
- Bảng thư viện ghi số file part và dung lượng đang giữ trong trình duyệt.

### Linh kiện như một mục catalogue

Ý tưởng học từ các dự án mã nguồn mở về thư viện CAD (chỉ học cách làm, không chép mã): build123d (Apache 2.0) cho mỗi part các khớp nối có tên để lắp vào nhau; PartCAD (Apache 2.0) cho mỗi part mô tả, tham số và giao diện lắp; URDF của ROS ghi giới hạn của từng khớp; thư viện part của FreeCAD xếp part theo thư mục loại.

- **Component Properties** (panel tổng quan của môi trường Library khi không chọn gì): loại (Category), hãng (Manufacturer), mã (Part number), từ khóa tìm kiếm và mô tả. My Components chia nhóm theo loại, ô tìm kiếm tìm cả mã, hãng, từ khóa và mô tả. Bản đặt vào dây chuyền mang theo hãng và mã.
- **Mounting Face** (mặt lắp, như Mate Reference của SolidWorks): chuột phải một mặt phẳng của một part, chọn **Set as Mounting Face**. Khi Save to Library, linh kiện được xoay và dời để mặt này nằm ở đáy, quay xuống, tâm ở gốc tọa độ; tư thế tham chiếu của mate Gear và Linear/Linear Coupler xoay theo, nên bánh răng không nhảy khi chạy trong dây chuyền. Đặt vào dây chuyền, linh kiện đứng trên mặt này; thả lên mặt của thiết bị khác thì mate Coincident (SmartMate) dùng đúng mặt này.
- **Ảnh xem trước**: Save to Library chụp một ảnh nhỏ góc Isometric, hiện trong My Components.
- **Phiên bản**: mỗi lần Save to Library tăng số phiên bản. Bản đã đặt trong dây chuyền nhớ phiên bản của nó; khi thư viện có bản mới hơn, panel của nó có **Update this copy** và **Update all copies** (Undo được). Export và Import giữ số phiên bản.
- Bài `ui27` kiểm tra các phần này.

### Bậc tự do và chuyển động trong Library

- Bậc tự do được đếm trên cả assembly (`dofAll` trong `mates/dof-free.js`): các chi tiết mate với nhau cùng di chuyển. Bàn trượt có tấm gắn cứng trên nó vẫn trượt được và nhận chuyển động, tấm đi theo. Số bậc của một chi tiết là các chuyển động của nó so với chi tiết nó treo vào (chi tiết kế tiếp về phía chi tiết cố định), khi chuỗi đó đứng yên và các chi tiết khác tự do đi theo. Cây Assembly dùng số cách chi tiết di chuyển được trong cả assembly, nên tấm gắn cứng trên bàn trượt là (-) như SolidWorks.
- Trục của chuyển động được giữ theo khung của chính chi tiết, nên mate thêm sau làm chi tiết dời chỗ thì chuyển động vẫn ở đúng chỗ.
- Chuyển động mà một mate mới đã khóa được đánh dấu đỏ, Play bỏ qua nó và báo, Save to Library cũng nhắc.
- Khi mô phỏng, chi tiết không có chuyển động bắt đầu từ vị trí ở khung hình trước, nên cơ cấu 4 khâu chạy trọn vòng mà không nhảy sang nhánh đối xứng. Bài `ui26` kiểm tra các phần này.

### Chi tiết của Component Designer cũ

Slide Unit và Rotary Table trong `library/components.json` đã được chuyển sang part của môi trường Part, mang theo file part của chúng. Linh kiện, file `.component.json` và file dây chuyền làm bằng Component Designer cũ vẫn mở và chạy như trước. Khi mở một linh kiện cũ trong môi trường Library, panel tổng quan có **Convert all**, và panel của từng chi tiết cũ có **Convert**: chi tiết được dựng lại bằng OpenCascade từ đúng các feature cũ (cung bo góc thành cung thật), giữ vị trí, mate và chuyển động. Mã chuyển ở `src/cad/legacy.js`; `node scripts/convert-legacy-library.mjs <file>` chuyển cả một file thư viện.

`library/components.json` được gói vào bản build và nạp mỗi lần app mở. Thay đổi trong trình duyệt (lưu, sửa, xóa) được giữ trong IndexedDB (hoặc localStorage khi không có) chồng lên file này. Muốn đổi thư viện mặc định cho mọi người, nhấn **Export Library**, chép file tải về vào `library/components.json` rồi build lại. **Import** thêm linh kiện từ một file thư viện, file `.component.json` hoặc `.pack.json` (xem "Quản lý My Components").

## Giao diện

Giao diện bố trí theo SolidWorks, còn màu sắc và cách vẽ thiết bị học theo [Open Industry Project](https://github.com/Open-Industry-Project/Open-Industry-Project) (giấy phép MIT, Copyright Automation Standard LLC). Chỉ học ý tưởng và các giá trị màu, vật liệu, ánh sáng; không chép mã hay ảnh, texture, mô hình nào của dự án đó.

- **Giao diện tối mặc định**, nút mặt trăng/mặt trời trên thanh trên cùng đổi sang giao diện sáng; lựa chọn được giữ trong trình duyệt (`localStorage` khóa `sim3d.theme`). Tiêu đề nhóm viết hoa nhỏ, ô X/Y/Z có nhãn màu đỏ, xanh lá, xanh dương phía trước. Mỗi dòng trong Assembly Tree có nút con mắt (ẩn/hiện) và ổ khóa (Fix/Float).
- **Ánh sáng và vật liệu:** bầu trời xanh xám, đèn bán cầu trời mát trên nền đất ấm, đèn chính ấm đặt cao khoảng 70° có bóng mềm, đèn phụ mát. Kim loại có vân xước nhẹ (texture tạo bằng code), các lớp hoàn thiện: sơn tĩnh điện (khung), mạ kẽm (chân), thép tấm (che chắn), bu lông sáng, con lăn bóng.
- **Băng tải:** khung sơn tĩnh điện xanh `#56a7c8`, chân mạ kẽm, băng vải xám, tấm che trắng trên hai khung và bu lông dọc khung. Trường **Style** chọn băng tải dây đai hay **băng tải con lăn**: con lăn cách nhau 75 mm, quay theo tốc độ dây chuyền, sản phẩm vẫn chạy trên mặt con lăn. Hai kiểu có cùng các mặt chọn được nên mate không bị lệch. File cũ có màu xám mặc định cũ được đổi sang màu xanh khi mở.
- **Sản phẩm:** thùng carton có băng keo, đường ghép nắp và nhãn vận chuyển.

Nền trắng, chữ đen như SolidWorks vẫn có ở giao diện sáng. Biểu tượng là một bộ vẽ riêng, cùng khung 24×24, đổ bóng nhiều tông (vàng cho chi tiết, thép xám, xanh dương cho thao tác, xanh lá cho OK, đỏ cho Cancel và xóa), nằm trong `src/ui/icons.js`. Nút chỉ cần `<svg class="i xi" data-ic="tên">`, `fillIcons()` lúc khởi động sẽ vẽ vào:

- **Thanh trên cùng:** tên hệ thống, thanh công cụ chuẩn chỉ có biểu tượng (New, Open, Save, Undo, Redo, lưu ảnh; rê chuột để xem tên), các nút chuyển môi trường Part, Assembly, Library, nút giao diện sáng/tối và nút **?** mở Help (F1).
- **CommandManager:** nút lệnh icon lớn có chữ bên dưới, dưới nó là hàng tab. Trong Part có tab **Features** (Extruded Boss/Base, Revolved Boss/Base, Extruded Cut, Revolved Cut, Fillet, Chamfer, Hole Wizard, Linear Pattern, Circular Pattern, Mirror) và **Sketch** (Sketch, Smart Dimension, Line, Corner Rectangle, Straight Slot, Circle, 3 Point Arc, Point, Trim Entities, Convert Entities, Construction Geometry). Bấm tab chỉ đổi nhóm lệnh. Bấm một công cụ phác thảo khi chưa có sketch sẽ hỏi mặt phẳng rồi mở sketch với đúng công cụ đó. Trong Assembly, Insert Components nằm cạnh Mate.
- **Bên trái:** trong Part, FeatureManager và PropertyManager dùng chung một ô, chuyển bằng hai tab nhỏ phía trên. PropertyManager tự hiện khi mở một feature hoặc chọn nét trong sketch. Ba mặt phẳng Top, Front, Right ẩn hiện được: bấm con mắt cạnh tên trong FeatureManager, chuột phải chọn Hide hay Show, hoặc nút Hide/Show Planes trên thanh xem nổi để ẩn hiện cả ba. Mặt phẳng đang ẩn vẫn hiện tạm khi được chọn trong cây, và trạng thái ẩn được lưu cùng part. Ở Layout và Assembly là Properties và Assembly Tree. **Bên phải:** Component Library, như Design Library trong Task Pane.
- **Chuột trong vùng xem:** như SolidWorks, mỗi nấc con lăn zoom khoảng 15% về phía con trỏ, ở độ sâu của chi tiết dưới con trỏ (chỗ trống thì lấy giữa mô hình, không lấy nền sàn). Kéo chuột phải hay chuột giữa thì điểm dưới con trỏ đi theo con trỏ. Xoay, pan hay kéo mà nhả chuột ngoài trang thì lần rê sau tự kết thúc, view không tự xoay. Mặt cắt gần và xa đi theo mức zoom. Bài `ui18` kiểm tra phần này.
- **Kích thước góc:** như SolidWorks, góc hiện là góc của khoảng mà nhãn nằm trong (góc nhọn ở góc tam giác, góc bù ở khoảng bên cạnh), và gõ góc nào thì khoảng đó thành góc ấy. Pattern có tối đa 100 bản, Revolve cần góc trên 0°. Lưu vào Library một tên đã có thì tên mới được thêm số, như `Tên (2)`. Xóa một sketch mà feature khác đang dùng thì app hỏi có xóa luôn các feature đó không. Revolve báo khi biên dạng cắt qua trục. Mate hai mặt của cùng một chi tiết thì app báo lý do. Xóa chi tiết cố định duy nhất thì chi tiết còn lại đầu tiên thành cố định. Bài `ui19` kiểm tra phần này.
- **Nhẹ GPU:** vùng vẽ chỉ vẽ lại khi có thay đổi (bấm hay kéo chuột, phím, con lăn, mô hình hay giao diện đổi, camera di chuyển, đang chạy mô phỏng). Chỉ rê chuột thì không vẽ, trừ khi thứ được tô sáng dưới con trỏ hay nét xem trước của sketch đổi và vẽ tiếp thêm nửa giây; khi đứng yên chỉ vẽ một khung mỗi 2 giây. Vẽ ở độ phân giải 1x, có khử răng cưa. Shadows tắt mặc định, khi bật chỉ có ở Layout. Nhà xưởng được giải phóng khỏi GPU khi ẩn và dựng lại khi hiện, hình khối Part được giải phóng khi đóng Part. Bài `ui20` kiểm tra phần này.
- **Vùng vẽ:** ở Part, Assembly và Library là nền trơn (trắng ở giao diện sáng, xám đậm ở giao diện tối), không sàn, không lưới, không nhà xưởng như SolidWorks. Sàn, lưới, nhà xưởng và nền chuyển màu nhẹ chỉ có ở Layout, nơi mô phỏng dây chuyền. Phía trên có thanh xem nổi ở giữa phía trên (Zoom to Fit, Isometric, Top, Front, Right, Normal To). Góc trên bên phải là **góc xác nhận**: ✓ OK và ✕ Cancel khi đang mở feature hoặc Mate, ✓ Exit Sketch khi đang phác thảo.
- **Motion Study:** Play, Step, Reset, tốc độ và thời gian nằm ngay dưới vùng vẽ. Thanh này ẩn trong Assembly và Part vì ở đó chưa có chuyển động.
- **Quay video (Record):** nút Record trong Motion Study quay lại đúng những gì vùng 3D đang hiện, nên xoay, zoom, pan, đổi hướng nhìn hay Zoom to Fit trong lúc quay đều có trong video. Khi quay, nút thành màu đỏ ghi `Stop 0:12` và góc trên bên trái vùng vẽ có nhãn REC (nhãn này không vào video, bấm vào nó cũng dừng). Bấm Stop thì video được lưu thành `<tên-hệ-thống>-<ngày>-<giờ>.mp4`. Trình duyệt tự mã hóa (`canvas.captureStream` + `MediaRecorder`) ở 30 hình/giây, kích thước bằng vùng vẽ: MP4 (H.264) khi trình duyệt quay được MP4 (Chrome, Edge bản mới, Safari), không thì WebM (VP9 hoặc VP8, ví dụ Firefox). Trong lúc quay vùng vẽ vẽ liên tục mọi khung để video không bị đứng hình, và kích thước khung được làm tròn về số chẵn cho bộ mã hóa H.264. Chỉ canvas WebGL được quay: thanh xem nổi, nhãn kích thước trong Part và thông báo không có trong video. Bài `ui29` kiểm tra phần này.
- **Thanh trạng thái:** gợi ý ngắn cho lệnh đang dùng, tọa độ, các nút bật tắt Grid, Snap, Shadows, Origin, trạng thái sketch (Under Defined, Fully Defined, Over Defined) và dòng cho biết đang sửa gì (Editing Layout, Assembly, Library Component, Part, Sketch).

Màu nằm trong `src/styles/theme.css` (bố cục kiểu SolidWorks) và `src/styles/pro.css` (bảng màu sáng/tối, token chữ `--font-ui`, `--font-mono`, `--fs-xs/sm/md/lg`, ô X/Y/Z, nút trên cây; nạp sau theme.css, chỉ có prog.css và help.css nạp sau nó). Cỡ chữ ở mọi file CSS chỉ dùng bốn token cỡ chữ. Bài `ui28` kiểm tra đổi giao diện, băng tải con lăn và các nút trên cây.

## Thêm một loại thiết bị mới

1. Trong `equipment/catalog.js`, thêm loại mới vào `TYPES` (nhãn, nhóm, màu, tham số mặc định, các trường hiện trong panel thuộc tính) và thêm một preset vào `PRESETS` để nó hiện trong thư viện.
2. Tạo file dựng mô hình trong `equipment/builders/`, ví dụ `gripper.js`, với hàm `buildGripper(it)` trả về `{ g, mounts, mov }`:
   - `g` là nhóm gốc, gốc tọa độ ở tâm đáy;
   - `mounts` là các điểm gắn chi tiết khác lên;
   - `mov` là các phần chuyển động mà `World` sẽ cập nhật.
3. Đăng ký hàm đó trong `equipment/builders/index.js`.
4. Nếu thiết bị chuyển động, thêm phần cập nhật theo thời gian trong `World` ở `simulation/world.js` và công thức chuyển động trong `simulation/kinematics.js`.
5. Thêm bài kiểm tra vào `test/` rồi chạy `npm test`.

## Trạng thái ràng buộc trong Assembly Tree

Mỗi dòng trong tab Assembly Tree có một ký hiệu như SolidWorks:

- **(f)** chi tiết được Fix, hoặc đã được ràng buộc đủ: các ràng buộc của nó khóa cả 6 bậc tự do (3 tịnh tiến, 3 xoay). Ký hiệu màu xanh là ràng buộc đủ, màu xám là Fix.
- **(-)** chưa ràng buộc đủ. Rê chuột lên để xem còn mấy bậc tự do.
- **(+)** có ràng buộc mâu thuẫn, không thỏa được.

Trong Assembly và Library, ký hiệu theo số cách chi tiết di chuyển được trong cả assembly (xem "Bậc tự do và chuyển động trong Library"). Ở dây chuyền, cách đếm nằm ở `mates/dof.js`. Mỗi ràng buộc được viết thành một véc-tơ sai số (cùng sai số hướng và khoảng cách mà bộ giải dùng). Chi tiết được nhích thử theo 6 chuyển động trong khi các chi tiết khác đứng yên, và hạng của bảng đạo hàm thu được là số bậc tự do mà ràng buộc đã khóa.

Một ràng buộc chỉ tính cho chi tiết bị nó di chuyển, tức lựa chọn đầu tiên, giống bộ giải và SolidWorks. Nếu lựa chọn đầu tiên đang Fix thì ràng buộc tính cho lựa chọn thứ hai. Vì vậy, khi đặt chi tiết A lên B, A có thể là (f) trong khi B vẫn là (-).

### Chi tiết đi theo

Nếu A được ràng buộc đủ 6 bậc tự do, và mọi ràng buộc đó đều gắn A với cùng một phần của B (thân B, bàn trượt hay mặt bàn xoay của B), thì A đi theo phần đó. Điều này áp dụng khi B được kéo bằng chuột, kéo bằng tay cầm Move/Rotate, nhích bằng phím mũi tên hoặc gõ tọa độ, và cả khi mô phỏng chạy.

- Nếu A được ràng buộc với hai chi tiết độc lập, A đứng yên.
- Tính năng Moves with (lồng chi tiết dưới chi tiết khác) vẫn giữ nguyên.
- Ở dây chuyền (Layout), OK của một ràng buộc đặt luôn Moves with của chi tiết di chuyển vào chi tiết kia nếu nó đang đứng trên sàn, và đánh dấu ràng buộc đó (`att: 1` trong tài liệu, được giữ qua Edit Feature, Save/Open). Xóa ràng buộc đó (nút ×, `sim.mates.remove`) thì trong cùng một bước Undo chi tiết thôi đi theo và đứng yên tại chỗ, nhưng chỉ khi nó vẫn đi theo đúng chi tiết mà ràng buộc đã gắn. Nếu còn ràng buộc khác nối nó với cùng chi tiết đó thì nó vẫn đi theo và dấu chuyển sang ràng buộc kia. Đổi Moves with bằng tay, `sim.line.attach` hay Detach thì bỏ dấu: chỗ gắn là của người dùng. Tài liệu cũ (không có `att`) giữ cách cũ. Trong API: `sim.line.get(id).parent` là `{ id, mount, mate? } | null` (`mate` là id ràng buộc đã gắn, `null` là đứng trên sàn), và `sim.mates.list()` ghi `attaches: true` cho ràng buộc đó. Mã ở `document/assembly.js` (`mateAttach`, `dropAtt`) và `ui/mate-manager.js` (`delMate`).

## Hệ tọa độ của từng chi tiết

Nút có biểu tượng trục ở cuối mỗi dòng Assembly Tree bật hoặc tắt hệ tọa độ của riêng chi tiết đó: trục X đỏ, Y xanh lá, Z xanh dương, đặt tại gốc của chi tiết. Nút này cũng có trong mục Position and Assembly của bảng thuộc tính và trong menu chuột phải.

- Lựa chọn được lưu cùng bản thiết kế, và có thể Undo.
- Hệ tọa độ global ở gốc mặt sàn dùng cùng kiểu trục và cùng màu. Nút **Origin** ở thanh trạng thái bật hoặc tắt nó.
- Các trục luôn vẽ đè lên chi tiết, không chọn được bằng chuột và không dùng làm đặc trưng để ràng buộc.

## Nhà xưởng

Dây chuyền được đặt trong một nhà xưởng 30 × 20 m, tường cao 7 m, đỉnh mái 8,4 m (các kích thước nằm trong `HALL` ở `viewport/factory.js`). Nút **Building** ở thanh trạng thái bật hoặc tắt nhà xưởng.  Nhà xưởng, sàn và lưới chỉ hiện ở Layout.

- Nhà xưởng được dựng hoàn toàn bằng code, không dùng file mô hình, rồi gộp lại thành khoảng 11 mesh, nên nhẹ và chạy mượt.
- Đây chỉ là cảnh nền: không nằm trong bản thiết kế, không đổ bóng và không chọn được bằng chuột.
- Tường và mái chỉ hiện mặt trong, nên khi xoay camera ra ngoài vẫn nhìn xuyên vào trong xưởng.

## Lõi CAD (OpenCascade)

Môi trường Part, Assembly và Library dựng khối bằng OpenCascade 8, bản WebAssembly của gói `occt-wasm`. Đây cũng là lõi FreeCAD dùng, nên khối là B-rep thật và xuất được STEP.

- Lõi nặng khoảng 21 MB. Bản build nén gzip rồi nhúng vào trang dưới dạng văn bản (`#occt-wasm`), cùng mã worker (`#cad-worker`). Vì vậy file HTML khoảng 10 MB và vẫn mở offline.
- Worker chỉ khởi động khi một màn hình CAD cần tới, nên màn hình dây chuyền mở nhanh như trước. Lần đầu khởi động mất khoảng một giây.
- Gọi lệnh từ trang: `await cad('importStep', { text })`. Lệnh mới thêm vào `cad/ops.js`, nhận và trả dữ liệu thuần (mảng số đi kèm được chuyển chứ không sao chép).
- Trình duyệt cần hỗ trợ WebAssembly SIMD, tail call và exception: Chrome hoặc Edge 112+, Firefox 121+, Safari 18.2+.
- Bài `t7` chạy lõi thẳng trên Node. Bài `ui9` chạy đúng worker đã nhúng trong bản build, bằng một worker thread của Node (`test/lib/cad-worker.mjs`).

## Môi trường Part và sketch 2D

Nút Part trên thanh công cụ mở môi trường dựng chi tiết, giống file part của SolidWorks. Dây chuyền được ẩn đi và hiện lại khi bấm Back to Line.

- Chọn Top Plane (XY), Front Plane (XZ) hoặc Right Plane (YZ) trong cây hoặc trong khung nhìn, rồi bấm Sketch (hoặc nhấp đúp vào mặt phẳng).
- **Right-click nhanh:** right-click vào một mặt phẳng gốc (trong cây hay trong khung nhìn) hoặc một mặt phẳng của khối thì mặt đó được chọn và hiện thanh icon như SolidWorks: Sketch, Normal To, và Show/Hide với mặt phẳng gốc. Mặt cong không có Sketch.
- Công cụ vẽ: Line (L), Rectangle (R), Circle (C), 3 Point Arc (A), Straight Slot, Point, Trim (T), Convert Entities, Smart Dimension (D) và Construction.
- Khi vẽ, con trỏ tự bắt điểm như SolidWorks (`src/viewport/sketch-infer.js`): đầu mút, tâm, giao điểm, trung điểm, góc phần tư của đường tròn hay cung, rồi điểm trên nét và trục sketch. Điểm bắt được có dấu cam, cạnh con trỏ có biểu tượng nhỏ cho biết kiểu bắt. Bấm xong thì tự thêm ràng buộc tương ứng: Coincident, Midpoint, điểm trên đường tròn cùng Horizontal hay Vertical với tâm (góc phần tư), hay Coincident với cả hai nét (giao điểm).
- Con trỏ cũng bắt vào khối đã dựng (`src/viewport/sketch-model.js`): các cạnh nằm trên mặt phẳng sketch, đầu mút, trung điểm và tâm của chúng. Cạnh được bắt sáng vàng. Điểm bắt trên khối không thêm ràng buộc. Cạnh không nằm trên mặt phẳng sketch thì không bắt, để cạnh bị che không kéo con trỏ.
- **Convert Entities:** bấm một cạnh của khối, hoặc một mặt để lấy mọi cạnh của mặt đó, thì cạnh được chiếu vào sketch. Cạnh thẳng thành line, cạnh tròn song song mặt vẽ thành circle hay arc, cạnh khác thành chuỗi line, cạnh tròn nhìn nghiêng hẳn thành một line, cạnh vuông góc với mặt vẽ thì bỏ qua. Nét chiếu vào được Fix nên hiện đen. Chọn một mặt rồi bấm Convert Entities khi chưa có sketch thì app mở sketch trên mặt đó và chiếu sẵn các cạnh của nó. Bấm lại cạnh đã có thì không thêm.
- Khi đang sửa sketch, khối vẫn đặc nhưng xám đậm hơn, nên nét và cạnh nằm sau khối bị che như khi nhìn hình chiếu. Sketch đang sửa luôn vẽ trên cùng, các sketch khác xám nhạt và cũng bị khối che. Mở sketch thì view tự quay Normal To.
- Đường gióng nét đứt màu xanh hiện khi con trỏ thẳng hàng ngang hay dọc với một điểm có sẵn; con trỏ bắt theo đường đó nhưng không thêm ràng buộc. Giữ Shift để tắt đường gióng và lưới.
- Line gần ngang hay dọc (dưới 3°) tự thành Horizontal hay Vertical. Line nối tiếp từ đầu một line khác mà gần vuông góc thì thành Perpendicular, nối tiếp từ đầu một cung mà gần tiếp tuyến thì thành Tangent. Ràng buộc nào làm sketch thừa ràng buộc thì bị bỏ.
- Smart Dimension: rê chuột lên điểm thì điểm sáng lên với dấu bắt điểm. Chọn nét hay điểm xong, kích thước đi theo chuột (ngang, dọc hay thẳng tùy chỗ đặt) trước khi bấm để đặt.
- **Hộp Modify:** đặt kích thước xong, hoặc nhấp đúp nhãn kích thước, thì hiện hộp Modify như SolidWorks: ✓ (Enter), ✕ (Esc, trả lại giá trị cũ), Rebuild (thử giá trị mà vẫn giữ hộp), Reverse (đổi phía cho Horizontal/Vertical Distance), tên kích thước kiểu `D1@Sketch1`, ô giá trị có đơn vị và mũi tên tăng giảm. Mũi tên, phím lên xuống và lăn chuột tăng giảm 1 (Shift: 0,1) và sketch đổi theo ngay. Ô nhận phép tính đơn giản như `10+2.5`, `(40-4)/2` và đơn vị `mm`, `cm`, `in`. Bấm ra ngoài hộp là nhận giá trị. Cả lần sửa trong một hộp chỉ là một bước Undo. Rời sketch (Exit Sketch, mở sketch khác, New, Undo, đóng Part, đổi môi trường, mở tài liệu) thì hộp tự đóng, giữ giá trị đã Rebuild.
- Add Relations ở panel bên phải: Coincident, Horizontal, Vertical, Parallel, Perpendicular, Collinear, Tangent, Equal, Concentric, Coradial, Symmetric, Midpoint, Fix (với cung và đường tròn: giữ tâm, bán kính và hai đầu cung), cùng kích thước Distance, Radius, Diameter, Angle. Nhấp đúp nhãn kích thước để sửa giá trị.
- **Properties khi chọn nhiều nét:** chọn một hay nhiều nét (Ctrl+click) thì panel hiện như SolidWorks: Selected Entities, Existing Relations của các nét đó (bấm × để xóa), trạng thái Under/Fully/Over Defined của phần đang chọn, Add Relations có icon với mọi ràng buộc hợp lệ, và Options > For construction. Chọn nhiều line thì Horizontal, Vertical và Fix áp cho từng line.
- **Danh sách Add Relations theo SolidWorks:** một line: Horizontal, Vertical, Fix · nhiều điểm (cả Origin): Horizontal, Vertical, Fix, và Coincident khi có 2 điểm · nhiều line: Horizontal, Vertical, Collinear, Parallel, Equal, Fix, và Perpendicular khi có 2 line · nhiều cung/đường tròn: Concentric, Coradial, Equal, Fix, và Tangent khi có 2 · điểm + line: Coincident, Midpoint, Fix · điểm + cung/tròn: Coincident, Concentric, Fix · line + cung/tròn: Tangent, Fix · 2 điểm, 2 line hoặc 2 đường tròn + một centerline: Symmetric. Chọn từ 3 nét trở lên thì ràng buộc được thêm theo từng cặp từ nét đầu (Origin luôn đứng đầu); cặp nào đã có thì bỏ qua, nếu tất cả đã có thì báo "already there". Fix bỏ qua Origin và trục. Ràng buộc làm sketch over-defined (xung đột, hoặc đã được các ràng buộc khác quy định) bị từ chối kèm lý do, sketch giữ nguyên và vẫn giữ phần đang chọn. Bài `t13` kiểm tra 179 kiểu chọn và từng ràng buộc được đề xuất, `ui23` kiểm tra Ctrl+click hai tâm đường tròn và Origin rồi Horizontal.
- **Bộ giải:** nếu DogLeg không hội tụ thì thử tiếp Levenberg-Marquardt rồi BFGS; nếu lời giải làm co một line về một điểm hay đường tròn về bán kính 0 thì giải lại có giữ kích thước, và chỉ coi là over-defined khi buộc phải co. Fix trên một line đã Horizontal (cạnh hình chữ nhật) không còn bị báo thừa.
- **Symmetric khi một phần đã có sẵn:** Symmetric (và Midpoint) gồm 2 điều kiện. Nếu một điều kiện đã được các ràng buộc khác quy định (ví dụ 2 tâm đã Horizontal với Origin rồi chọn Symmetric quanh Origin), bộ giải tách ra và chỉ bỏ phần trùng, phần còn lại vẫn được thêm. Chọn 3 điểm thì điểm nằm giữa (theo vị trí trên hình, không theo thứ tự click) là tâm đối xứng. Symmetric chỉ thoả được khi 2 điểm chập vào nhau thì bị từ chối. Ràng buộc mới không làm giảm bậc tự do nào thì bị coi là thừa, như SolidWorks báo. Bộ giải chỉ nhận lời giải "Success", còn "Converged" chỉ được dùng khi đang kéo chuột.
- **Chọn và làm sáng:** điểm đang chọn được vẽ to hơn, Origin đổi màu cam khi chọn và vàng khi rê chuột qua. Ctrl/Shift+click chỉ thêm vào vùng chọn, không kéo điểm. Click một hàng trong Selected Entities hoặc Existing Relations thì làm sáng (màu vàng) đối tượng, hoặc ràng buộc cùng các nét nó nối tới, trên hình. Vùng chọn giữ nguyên, click lại thì tắt. Nhấn Delete thì xoá ràng buộc đang sáng. Các danh sách giữ vị trí cuộn khi bảng được vẽ lại.
- Màu theo trạng thái như SolidWorks: xanh là còn bậc tự do, đen (trắng khi giao diện tối) là fully defined, đỏ là ràng buộc xung đột. Panel và thanh trạng thái ghi số bậc tự do còn lại.
- Bộ giải là PlaneGCS của FreeCAD (gói `@salusoft89/planegcs`), nhúng vào trang dưới dạng base64 (`#planegcs-wasm`, khoảng 650 KB). Tiếp tuyến tại điểm chung dùng ràng buộc góc tại điểm, như FreeCAD, để không bị báo thừa.
- Part đang mở tự lưu trong trình duyệt. Bài `t8` kiểm tra mô hình sketch và bộ giải trên Node, bài `ui10` kiểm tra môi trường Part trong bản build.

### Feature dựng khối

Sau khi có sketch kín, các nút trên ribbon dựng khối bằng OpenCascade trong Web Worker. Mỗi lần sửa, cả cây feature được dựng lại từ đầu, giống FeatureManager của SolidWorks.

- Features: Extruded Boss, Revolved Boss, Extruded Cut, Revolved Cut. End Condition có Blind, Through All (một hoặc hai phía), Up To Face, Mid Plane. Cut mặc định đi ngược pháp tuyến của sketch, tức là vào trong vật liệu; tick Reverse Direction để đổi chiều.
- Modify: Fillet, Chamfer (một hoặc hai khoảng cách), Hole Wizard (Hole, Counterbore, Countersink; Blind với độ sâu tùy chỉnh và góc mũi khoan, 0 là đáy phẳng, hoặc Through All), Linear Pattern (một hoặc hai hướng), Circular Pattern, Mirror. Pattern và Mirror chép các feature được tick, hoặc cả khối nếu không tick gì.
- PropertyManager bên phải có ✓ (Enter) và ✕ (Esc). Kết quả xem trước ngay khi đổi thông số. Ô chọn đang viền cam nhận mặt hoặc cạnh bấm trong khung nhìn; lúc đó khối trước feature được vẽ để chọn, còn kết quả hiện dạng bóng vàng.
- Bấm một mặt phẳng của khối rồi bấm Sketch (hoặc nhấp đúp vào mặt) để vẽ sketch trên mặt đó. Sketch này đi theo mặt khi khối đổi kích thước.
- Nhấp đúp một feature trong cây để sửa. Cây lùi về feature đó (các feature sau mờ đi) cho tới khi bấm ✓.
- Mặt và cạnh được lưu bằng đặc trưng hình học (mặt phẳng, trục, đường thẳng, đường tròn) và tìm lại sau mỗi lần dựng. Nếu chỉ dời chỗ, feature vẫn dựng nhưng có dấu ⚠; nếu không còn, feature báo đỏ, rê chuột lên để xem lý do.
- File: Save Part lưu `.part.json` để mở sửa tiếp; Export STEP xuất khối ra `.step`; Open mở `.part.json` hoặc `.step` (STEP thành một khối nhập vào, có thể thêm feature lên trên).
- Mã: `src/cad/part-build.js` dựng cây feature (chạy cả trên Node), `src/document/part-features.js` quản lý PropertyManager và việc dựng lại, `src/viewport/body-view.js` vẽ và chọn mặt, cạnh, `src/ui/part-pm.js` là các bảng thuộc tính. Bài `t9` kiểm tra từng feature trên Node, bài `ui11` kiểm tra thao tác bằng chuột trong bản build với kernel thật.

## Môi trường Assembly

Bấm **Assembly** trên thanh công cụ để mở môi trường lắp ghép. Viền khung nhìn đổi màu xanh lá.

- **Insert Part** chèn part đang mở trong môi trường Part, hoặc một file `.part.json` hay STEP. Part đầu tiên được cố định, giống part đầu tiên trong một assembly của SolidWorks. File STEP có nhiều khối được chèn thành mỗi khối một part, một STEP lắp ráp thành mỗi part một component ở đúng vị trí (xem dưới). Panel bên trái liệt kê các part đã có để chèn thêm bản sao.
- **Mate** dùng các kiểu ràng buộc SolidWorks sẵn có, chọn trên mặt B-rep thật: mặt phẳng là mặt, mặt trụ hoặc mặt côn cho trục của nó. Rê chuột cách cạnh thẳng hay cạnh tròn dưới 7 px thì chọn được cạnh: cạnh thẳng là trục dọc theo nó, cạnh tròn là trục qua tâm. Bài `ui21` kiểm tra phần cạnh trong sketch, Convert Entities và Mate theo cạnh. Mặt và cạnh đang chọn trong Part tô xanh như SolidWorks, còn cái dưới con trỏ tô vàng. Bài `ui22` kiểm tra right-click nhanh, hộp Modify, màu chọn, khối đặc khi vẽ sketch và panel Properties.
- **Bộ giải mate** giải mọi mate cùng lúc như SolidWorks: chi tiết nào chưa cố định cũng có thể di chuyển, không chỉ chi tiết chọn trước. Mate mới gắn một chi tiết vào cụm đã lắp thì chi tiết mới đi tới cụm, cụm đứng yên. Khi các mate không thể cùng đúng, mate cũ được giữ và mate gây thừa ràng buộc bị đánh đỏ, dấu (+) trên cây, kèm thông báo. Coincident và Distance giữa hai mặt cùng hướng mặc định là Aligned (hai mặt phẳng hàng), hai mặt ngược hướng là Anti-Aligned. Kéo một chi tiết thì các chi tiết mate với nó đi theo. Fix trong Assembly chỉ giữ chi tiết tại chỗ, không gắn nó vào chi tiết bên dưới. Bài `ui24` kiểm tra các trường hợp này.
- Hai cạnh tròn mate **Coincident** thì vành này đặt lên vành kia (chốt ngồi vào lỗ), hai cạnh thẳng mặc định là Coincident (cùng một đường). Kiểu mate không hợp với lựa chọn (như Concentric giữa hai mặt phẳng) bị từ chối.
- **Hide Component / Show Component** trong menu chuột phải: chi tiết ẩn không chọn được, mate vẫn giữ, dòng trên cây mờ đi, lưu trong `.asm.json`.
- Kéo, nhích hay gõ tọa độ mà mate không cho thì chi tiết đứng yên, app báo, và Undo không ghi bước đó. Mate đỏ không làm chậm hay xê dịch khi kéo. Undo rồi Redo, hay lưu rồi mở lại, cho đúng vị trí cũ. Bài `ui25` kiểm tra các phần này, kèm các chuỗi thao tác ngẫu nhiên.
- Mỗi part cho biết còn bao nhiêu bậc tự do. Khi các mate lấy hết 6 bậc, part là fully defined. Bậc tự do còn lại sẽ được gán chuyển động trong môi trường Library.
- **Save** ghi file `.asm.json`: các part, vị trí, mate và các file part mà chúng tham chiếu (tên file gốc cùng nội dung part, nên file mở được một mình). **Open** mở lại file `.asm.json`, hoặc chèn một file part.
- **Export STEP** ghi cả assembly thành một file STEP có cấu trúc lắp ráp, mỗi part giữ tên, màu và vị trí.
- **Add Motion** mở assembly trong môi trường Library để gán chuyển động cho các bậc tự do còn trống.
- Mã: `src/document/asm.js`, `src/document/cad-src.js`, `src/cad/registry.js`, `src/equipment/builders/cad.js`. Bài `t10` kiểm tra phần lõi trên Node, bài `ui12` lắp một chốt vào lỗ của tấm bằng chuột trong bản build với kernel thật. Bài `ui13` lắp ray và con trượt, đưa sang Library, gán chuyển động, mô phỏng, lưu vào thư viện và chạy trong dây chuyền. Bài `t11` so mọi Part Template cũ với bản chuyển sang B-rep (thể tích, kích thước, mặt mate), bài `ui14` kiểm tra Slide Unit và Rotary Table đã chuyển, Convert, Edit Part và Back.

### Nhập STEP, Move/Rotate Component và mate cơ khí (như SolidWorks)

- **Insert Components** nhận nhiều file một lần (chọn nhiều file trong hộp chọn), hoặc kéo thả file `.step`, `.stp`, `.part.json`, `.asm.json` thẳng vào vùng 3D: file được chèn đúng chỗ thả. Ở Layout, thả một `.asm.json` sẽ mở nó trong Assembly.
- **File STEP là một assembly** được đọc kèm cấu trúc lắp ráp (XCAF của OpenCascade): mỗi part là một component ở đúng vị trí và góc xoay trong file, mang tên và màu trong file. Cụm con bên trong file được trải phẳng thành các component (cả file là một cụm con khi chèn vào assembly đã có component, xem dưới). Part dùng nhiều lần (ví dụ hai trục giống nhau) dùng chung một lưới. Đơn vị là mm (lõi đổi đơn vị khi đọc). Part lớn được chia lưới thưa hơn (0,15 mm đến 2 mm theo kích thước) để nhẹ GPU; mặt và cạnh để mate vẫn là B-rep chính xác. Nguồn STEP đọc kiểu này có cờ `xcaf: 1`; file `.asm.json` cũ (không có cờ) vẫn mở như trước.
- Component đầu tiên của assembly trống được cố định. Các lần chèn sau đặt cả cụm **cạnh assembly** (theo trục X, cách 40 mm hoặc 10% kích thước), không chồng lên gốc tọa độ; các part trong một file STEP giữ nguyên vị trí tương đối. Chèn một `.asm.json` vào assembly đang mở đưa vào các component và mate của nó (id mới, thả nổi), như chèn cụm con. Mỗi lần chèn là một bước Undo. File hỏng báo `Could not read <tên file>: <lý do>`.
- **Move Component / Rotate Component** (nút trên CommandManager): PropertyManager kiểu SolidWorks. Move: Free Drag, Along Assembly XYZ (kéo chỉ đi theo X, Y hoặc Z), Along Entity (theo một cạnh, trục hay pháp tuyến mặt chọn trong vùng 3D), By Delta XYZ, To XYZ Position (gốc của component). Rotate: Free Drag (quanh tâm chi tiết), About Entity, By Delta XYZ. Mate luôn được giữ: chi tiết mate theo đi cùng, chi tiết cố định không di chuyển, lệnh gõ số mà mate không cho thì không làm gì và báo. Góc lớn được xoay từng bước 45° để bánh răng, thanh răng, vít đi theo. Tùy chọn **Collision Detection: Stop at collision**: khi kéo, chi tiết dừng ngay trước khi cắt vào chi tiết khác (mặt chạm nhau không tính là va chạm). Esc hoặc OK đóng bảng.
- **Tangent** (Standard Mates): mặt trụ tiếp xúc mặt phẳng, hoặc hai mặt trụ tiếp xúc (Aligned: ngoài, Anti-Aligned: trong).
- **Mechanical Mates** (tab thứ ba trong PropertyManager Mate):
  - **Hinge**: Concentric và Coincident trong một mate, chỉ còn quay quanh trục; tùy chọn giới hạn góc (đo từ vị trí lúc đặt giới hạn).
  - **Slot**: chốt hay trục trong rãnh thẳng hai đầu tròn (bấm mặt bên hay đầu tròn của rãnh): Free (trượt giữa hai đầu rãnh), Center in slot, Distance along slot, Percent along slot.
  - **Gear**: hai chi tiết quay theo tỉ số, mặc định là hai đường kính đã chọn, quay ngược chiều như hai bánh răng ăn khớp; Reverse cho quay cùng chiều.
  - **Rack Pinion**: chọn cạnh thẳng của thanh răng và mặt trụ của bánh răng; một vòng bánh răng đi π × đường kính vòng chia.
  - **Screw**: hai trục đồng tâm, mỗi vòng quay đi một bước (Distance/revolution).
  - Các mate ghép nối (Gear, Rack Pinion, Screw) đo góc quay và quãng đi từ một tư thế tham chiếu lưu trên mate (`ref`), được dời lên tư thế hiện tại mỗi khi mate thỏa và đã quay quá 90°, nên quay bao nhiêu vòng cũng không trượt răng. Kéo, gõ góc hay chạy chuyển động trên một chi tiết thì chi tiết kia đi theo; trong Library, gán chuyển động cho bánh răng chủ động rồi Play thì bánh bị động quay theo tỉ số. Bậc tự do được đếm đúng (Gear, Rack Pinion lấy 1 bậc, Hinge 5, Slot 3, Screw 5, giới hạn không lấy bậc nào).
- Mã: `src/document/asm.js` (chèn, đặt vị trí), `src/cad/ops.js` (đọc STEP lắp ráp), `src/mates/mech.js`, `src/ui/move-pm.js`, `src/simulation/collide.js`. Bài `t30` kiểm tra phần lõi trên Node, `ui30` nhập STEP (gearbox.step có cụm con, nhiều file, kéo thả, chèn `.asm.json`, lắp gearbox.step thành cơ cấu rồi chạy), `ui31` các mate mới, `ui32` Move/Rotate Component và va chạm.

### Cụm con, Suppress, đo khoảng cách theo đỉnh và trục, Interference Detection, Component Pattern (vòng 2)

- **Cụm con (sub-assembly)** như SolidWorks: một file STEP lắp ráp hay một `.asm.json` chèn vào assembly đã có component trở thành **một nút** trên cây, các component nằm dưới nó. Mặc định là **Rigid**: cả cụm đi như một khối, mate bên trong được giữ nguyên như lúc làm cứng (đánh dấu *rigid*, không giải lại), mỗi component được giữ vào component đầu tiên bằng một Lock ẩn (`activeMates` trong `mates/sub.js`, bộ giải, đếm bậc tự do và mô phỏng đều dùng). **Flexible**: các component của cụm chuyển động theo mate riêng của cụm trong assembly cha. Chuột phải (hoặc nút ▣/⇄ trên dòng của cụm): Make Sub-assembly Rigid/Flexible, Fix/Float Sub-assembly, Suppress, **Dissolve Sub-assembly** (component và mate ở lại, thành của assembly), và Form New Sub-assembly cho một component. Tạo mate giữa hai component của một cụm Rigid thì cụm tự chuyển sang Flexible (có thông báo), để lắp được ngay các part của file STEP. File STEP mở vào assembly trống: các part là component riêng (component đầu cố định), còn các cụm con ở tầng trên cùng của file giữ là cụm con Rigid (từ vòng 3). Lưu trong `.asm.json`: `subs: [{ id, name, flex, anchor, locks }]` và `sub` trên mỗi component; file cũ mở như cũ.
- Thư viện có thể tạo cụm con bằng `makeSub(doc, items, { name, flex })` trong `document/subasm.js`.
- **Export STEP** ghi mỗi cụm con thành một assembly lồng trong file STEP (mang tên cụm), như SolidWorks. Chuột phải vào chỗ trống: **Fix All Components** (như SolidWorks cố định mọi component khi mở STEP lắp ráp) và **Float All Components** (thả nổi để lắp, component đầu vẫn cố định).
- **Suppress / Unsuppress**: mate (nút ● trên dòng mate) và component (chuột phải). Mate bị suppress vẫn trong danh sách, mờ đi, không tham gia giải; component bị suppress không hiện, không mate, không va chạm, không xuất STEP, dấu (s) trên cây. **View Mates**: số trên mỗi dòng cây mở danh sách mate của component đó ngay dưới nó.
- **Distance** giữ chi tiết ở phía mặt nó đang ở (trước đây có thể lật sang phía kia), ô **Flip dimension** đưa sang phía kia (`fl` trên mate). Distance thêm các cặp: trục–trục (song song, cách nhau), trục–mặt, đỉnh–mặt, đỉnh–đỉnh, đỉnh–trục. **Đỉnh** (đầu cạnh thẳng) chọn được bằng chuột khi đang tạo mate (trong 8 px), dùng cho Coincident và Distance (`mates/dist.js`).
- **Gear** đo góc quay so với giá mang hai trục (đường nối hai trục), nên xoay cả hộp số, đặt linh kiện xoay trong Layout, hay bộ bánh răng hành tinh (cần quay quanh bánh mặt trời) đều đúng tỉ số. Mate Gear cũ được lấy lại tham chiếu tại chỗ khi mở.
- Xoay hay kéo phần đế của một cụm đang thả nổi (không chi tiết nào cố định) thì cả cụm đi theo như một khối; bánh răng giữ góc trong hộp. Kéo một bánh răng thì nó quay trong cụm.
- **Interference Detection** (nút trên CommandManager): tính mọi cặp component có khối giao nhau trên lõi CAD (phép giao Boolean), liệt kê thể tích giao (mm³), tô đỏ phần giao trong vùng 3D (bấm một dòng để làm nổi), tùy chọn bỏ qua cặp trong cùng một cụm con. Mặt chạm nhau không tính. Không thay đổi assembly, không chạy vòng render liên tục.
- **Component Pattern**: Linear (theo cạnh, trục hay pháp tuyến mặt; khoảng cách, số bản), Circular (quanh trục, cạnh tròn hay mặt trụ; chia đều 360° hoặc góc), **Mirror Components** (qua một mặt phẳng). Bản sao là component mới cùng part; tùy chọn giữ với chi tiết gốc bằng mate Lock để cả dãy đi theo chi tiết gốc. Một bước Undo.
- **Move/Rotate Component** gõ số vượt giới hạn (Limit Angle, Limit Distance, giới hạn góc của Hinge) thì dừng tại giới hạn và báo; Rotate By Delta 360° quay đủ một vòng và kéo bánh răng theo. Stop at collision kiểm tra mọi chi tiết đang đi theo, chi tiết bắt đầu đã chồng lên chi tiết khác vẫn kéo ra được.
- Save, Save to Library và Export STEP khi một mate mới chỉ đang xem trước không ghi mate đó (`committedDoc()` trong `document/asm.js`). Export STEP chi tiết đọc từ STEP lắp ráp đúng vị trí (không áp vị trí hai lần). Mở file `.asm.json` hỏng báo `Could not read <tên>: …`, file có component hay mate bị bỏ thì nói rõ đã bỏ gì.
- Bậc tự do: ở tư thế kỳ dị (tay quay – thanh truyền thẳng hàng tại điểm chết) app thử thêm một tư thế lân cận, nên con trượt vẫn là (-) chứ không bị coi là fully defined.
- Mã: `src/mates/sub.js`, `src/document/subasm.js`, `src/mates/dist.js`, `src/ui/interfere-pm.js`, `src/ui/pattern-pm.js`. Bài `t31` (lõi trên Node: Interference, xuất STEP, cụm con), `ui33` (cụm con, Suppress, View Mates, xoay 360°, dừng ở giới hạn, Flip dimension, bánh răng hành tinh), `ui34` (đỉnh, khoảng cách trục, Interference Detection), `ui35` (Component Pattern, Mirror).

### Vòng 3: số thứ tự cụm con, Mirror đúng, cấu trúc STEP, Exploded View, BOM, Positions

- **Số thứ tự cụm con** như SolidWorks: hai bản của `gearbox.step` là `gearbox<1>` và `gearbox<2>` trên cây, menu chuột phải và thông báo; tên cụm vẫn là `gearbox` (`sub.inst`, giữ nguyên khi xoá một bản; file cũ không có số thì lấy số trống đầu tiên). `subLabel`, `subInst`, `nextInst` trong `mates/sub.js`.
- **Export STEP** gom part theo **id** cụm con (không theo tên): hai cụm cùng tên là hai assembly lồng nhau; instance ghi `gearbox<n>`, product ghi `gearbox`.
- **Cấu trúc STEP được giữ (một tầng)**: mở một STEP vào assembly trống thì mỗi assembly con ở tầng trên cùng của file (con trực tiếp của gốc) thành một cụm con Rigid mang tên của nó (Gears của `gearbox.step`); sâu hơn thì gộp vào cụm đó. Gốc chỉ bọc một assembly duy nhất thì được nhìn xuyên qua. Vì vậy file Export STEP của app mở lại được đúng các cụm con với tên của chúng. Chèn STEP vào assembly đã có component thì cả file là một cụm con (cụm con chỉ sâu một tầng). Giới hạn: assembly chỉ gồm đúng một cụm con, xuất STEP rồi mở lại thì các part ra ngoài (gốc bọc một assembly được nhìn xuyên qua).
- **Mirror Components**: bản sao là ảnh gương đúng với mọi gốc toạ độ của part: phản xạ qua mặt phẳng rồi lật một trục của chính part quanh **tâm hộp bao** của nó; chọn trục mà part đối xứng (so bảng mặt B-rep, không phụ thuộc lưới tam giác), ưu tiên trục nằm ngang để bản sao vẫn đứng như chi tiết gốc. Part không đối xứng theo trục nào: thông báo rằng bản sao cùng tay không phải ảnh gương; tick **Create opposite-hand version** thì lõi CAD tạo part đối xứng (`mirrorBody` trong `cad/ops.js`, lưu như một nguồn STEP mới tên `… (opposite hand)`), bản sao là ảnh gương chính xác.
- **File hỏng**: cụm con Rigid có khoá NaN, khoá thiếu, khoá không phải phép dời hình hay anchor không có thì khi mở (`fixSubs`) khoá được lấy lại theo vị trí hiện tại, cụm vẫn đi như một khối.
- **Exploded View**: bước nổ (component, hướng X/Y/Z, đảo chiều, khoảng cách gõ hay kéo thanh trượt, xem trước ngay), Explode / Collapse, sửa khoảng cách trong danh sách, xoá bước; component của cụm Rigid kéo theo cả cụm. Chỉ hình vẽ dịch (mesh trong nhóm của component), tư thế, mate, Save và Export STEP không đổi; mọi lần giải mate đều gập lại trước (`beforeSolve` trong `lifecycle.js`) nên bộ giải không đọc part đang nổ. Lưu trong `.asm.json` (`explode.steps`). Không có hoạt hình, không tốn GPU khi đứng yên.
- **Bill of Materials**: Parts only, Top-level only (mỗi cụm con một dòng, số lượng = số instance), Indented (part của cụm dưới nó, 2.1, 2.2…); bỏ component bị suppress; **Export CSV**.
- **Positions** (giống Mate Controller): lưu vị trí cơ cấu đang đứng với một tên, Go để quay lại (một bước Undo), lưu trong `.asm.json` (`positions`).
- API cho Library: `makeSub(doc, items, { name, flex, file })` (items có sub id bên trong thì bị gộp vào cụm mới), `remapSubs(doc, subs, ids, items)` (chép cụm con theo bản sao component: id mới, khoá và anchor theo id mới, số thứ tự tiếp theo), `activeItems(doc)`, `dofSum(doc, S.dof)` (DOF của cơ cấu, bỏ component bị suppress), `subLabel(doc, s)`.
- Mã: `src/document/asm-extra.js` (dữ liệu Exploded View, Positions, BOM), `src/ui/asm-tools.js` (PropertyManager), `src/ui/pattern-pm.js`, `src/mates/sub.js`, `src/cad/ops.js`. Bài `t32`, `t33` (lõi trên Node), `ui36` (Mirror), `ui37` (số thứ tự cụm, cấu trúc STEP, file hỏng), `ui38` (Exploded View, BOM, Positions).

### Vòng 4: xoá anchor của cụm Rigid, mate đỏ được giải lại, Positions với bánh răng, DOF của cơ cấu

- **Xoá anchor** (chi tiết đầu tiên mà cụm Rigid được khoá vào): các khoá được tính lại theo component còn lại đầu tiên có khoá (`rebaseLocks` trong `mates/sub.js`: inv(L(a))·L(k)), nên không part nào nhảy, kể cả sau Save và Open. File cũ đã mất anchor cũng được `fixSubs` (và `remapSubs` khi chép không có anchor) tính lại như vậy, không đọc khoá như thể chúng tương đối với part đầu.
- **Xoá component** dọn mọi chỗ nhắc đến nó (`pruneGone` trong `document/asm-extra.js`, gọi từ `del()`): cụm con không còn component bị bỏ (và không ghi vào `.asm.json`), id bị bỏ khỏi Explode Step và Positions (bước / vị trí rỗng bị bỏ).
- **Mate đỏ được giải lại** khi nguyên nhân hết: chữ ký của `solveNow` gồm cả các khoá của cụm Rigid, component bị suppress và trạng thái cụm con, nên Dissolve, Make Flexible hay Suppress part giữ nó giải lại ngay, không cần mở lại file.
- **Positions với mate Gear / Rack / Screw**: mỗi vị trí lưu thêm tham chiếu của các mate ghép (`refs`), Go đặt lại cả tham chiếu; mate tạo sau vị trí thì lấy tham chiếu tại tư thế của vị trí. Bánh răng đã quay hơn một vòng vẫn quay về đúng góc.
- **DOF của cơ cấu**: Library ghi số bậc tự do của cả cơ cấu (không gian nghiệm của mọi cụm chi tiết, chi tiết cố định đứng yên: `dof.mech` từ `dofAll`), không cộng từng part: bảy bánh răng ăn khớp với một pinion là 1 DOF. `dofSum(doc, S.dof)` và `dofTotal()` trả về số này.
- **Export STEP** đặt tên product theo tên part (tên instance vẫn là tên component), nên part opposite-hand mở lại vẫn là `lblock (opposite hand)` trong BOM.
- Bài `t34` (lõi trên Node).

### Measure (đo, như SolidWorks)

- Nút **Measure** (nhóm **Evaluate** trên ribbon) có trong Layout, Assembly và Library. Bấm mặt, cạnh, đỉnh trong vùng 3D (đỉnh gần con trỏ được ưu tiên hơn cạnh, cạnh hơn mặt; rê chuột thì thực thể sáng màu cam); ô **Origin of** + **Add Origin** thêm gốc tọa độ của một component. Bấm lại để bỏ một lựa chọn, lựa chọn thứ ba bắt đầu phép đo mới, **Clear Selections**, **✓ Close** hoặc **Esc** để đóng.
- Một thực thể: tọa độ đỉnh/gốc; chiều dài, đầu, cuối của cạnh thẳng; bán kính, đường kính, tâm, chu vi của cạnh tròn; diện tích, pháp tuyến, tâm của mặt phẳng; bán kính, đường kính, trục, chiều dài, diện tích của mặt trụ. Với part B-rep (Part, STEP) đó là giá trị B-rep chính xác của lõi CAD.
- Hai thực thể: **Distance** (khoảng cách nhỏ nhất, đường màu cam, kèm hai điểm đo), **Center Distance** (giữa hai tâm, nét đứt), **Normal Distance** (hai mặt song song, mặt và đỉnh, mặt và trục song song, hai trục song song, trục và đỉnh), **Angle** (0–90°; mặt với cạnh/trục là góc giữa đường và mặt), **dX/dY/dZ** (từ tâm thứ nhất tới tâm thứ hai). **Show XYZ** vẽ ba đoạn dX, dY, dZ; **Decimal places** đổi số chữ số.
- Khoảng cách nhỏ nhất tính trên tam giác của mặt và đoạn của cạnh (cặp gần nhất trước, dừng khi không cặp nào có thể gần hơn); với mặt trụ và cạnh tròn, kết quả được thay bằng giá trị trên bề mặt thật (trụ với mặt phẳng hay trục song song, trụ hay đường tròn với một điểm) khi hai cách tính khớp trong sai số của lưới (độ võng `sagOf` đo ở trung điểm các dây cung, r·(1 − cos(Δ/2)), là độ võng thật lớn nhất của mặt phẳng tam giác; hai trục Ø30 và Ø50 cách 120 cho đúng 80).
- Không thay đổi tài liệu, không thêm bước Undo; kết quả đi theo part khi part chạy trong mô phỏng (tối đa 10 lần mỗi giây), sau Undo hay khi part dựng lại. Mở lệnh khác (Mate, Interference Detection, Component Pattern, Move Component, Exploded View) thì Measure đóng. Lớp vẽ chỉ dựng lại khi có thay đổi, không thêm lượt render.
- API: `sim.measure.between({ a, b })`, `sim.measure.entity(ref)` (đo thẳng, không mở PropertyManager), `open`, `pick`, `unpick`, `clear`, `state`, `close` (điều khiển PropertyManager như người dùng). `ref` là mục của `sim.mates.features()` (hoặc `.ref` của nó), `{ item, face: 'top' | 'bottom' }`, `{ item, origin: true }` hay `{ point: [x, y, z] }`. `origin` ở bất kỳ dạng nào (cạnh `item`, cạnh cả mục của `features()`, cạnh `point`, trong `ref`) chỉ nhận true / false; `origin: true` luôn đo gốc của linh kiện (thắng `face`, đối tượng của mục, `ref`) và cần một linh kiện, nên `{ point, origin: true }` là BAD_ARG. `sim.mates.features(id, { near })` sắp theo khoảng cách thật từ điểm tới mặt, cạnh hay đỉnh (trên tam giác của mặt B-rep, như Measure; `distToFeature` trong `src/mates/measure.js`), không theo điểm mẫu của mặt, nên một điểm trên mặt lớn chọn đúng mặt đó.
- Mã: `src/mates/measure-core.js` (hình học thuần, không three.js), `src/mates/measure.js` (thực thể từ feature), `src/ui/measure-pm.js`, `src/api/measure.js`. Bài `t45`, `ui68` (Assembly, Library), `ui69` (Layout).
- Sửa lỗi: assembly đã lưu vào thư viện dưới tên khác (ví dụ assembly "Mechanism" lưu thành "Gear plate") không còn bị đổi tên theo tiêu đề assembly khi Save to Library với Update, hay khi Add Motion rồi Save to Library trong Library; môi trường Library mang tên linh kiện, người dùng vẫn đổi tên được ở ô tiêu đề (bài `ui69`).

## Ghi chú

- Giao diện dùng tiếng Anh cho thống nhất với thuật ngữ SolidWorks. Chữ hiển thị hiện viết trực tiếp trong các module `ui/`; nếu sau này cần nhiều ngôn ngữ, nên gom chúng vào một module `i18n/` riêng.
- Bản thiết kế tự lưu trong trình duyệt (localStorage) và có thể lưu ra file `.json` bằng nút Save.
- three.js r187, giấy phép MIT.
- OpenCascade 8 qua `occt-wasm` 5.28.0: phần WebAssembly theo giấy phép LGPL-2.1 kèm OCCT exception, mã nguồn ở https://github.com/Open-Cascade-SAS/OCCT và https://github.com/andymai/occt-wasm. Bộ giải sketch PlaneGCS của FreeCAD qua `@salusoft89/planegcs` 1.3.0, giấy phép LGPL-2.0 trở lên.
