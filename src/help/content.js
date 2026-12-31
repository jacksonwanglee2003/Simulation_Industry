// The Help panel's content (tài liệu tra cứu cách sử dụng), as data: each topic has an id, a title, the
// modes it is the first topic of, a one-line summary and blocks. Kept apart from the panel so the tests and
// the public API (sim.help) read the same text.
//
// Blocks: { h: 'Heading' } · { p: 'text' } · { ul: ['item', ...] } · { ol: [...] } · { table: [[cells], ...], head: [...] }
//         · { code: 'text' } · { note: 'text' }
// Inline: **bold** (command names, as on the buttons), `code`, [[topic-id|link text]] (a link to a topic,
// or [[topic-id]] for its title). The text is Vietnamese; command names stay in English exactly as on the buttons.
// The 'api' topic is built from the API's own descriptions (src/api), see apiTopic() in src/help/panel.js.

// The worked example of the API (also in docs/API.md): a conveyor, a camera and a box, a mate, a 2 s run.
export const EXAMPLE = `// Bố trí: một băng tải, một camera phía trên, một thùng hàng trên băng
sim.app.setMode('line');
sim.app.new({ title: 'Inspection line' });
const conv = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 2000, v: 200 } });
const cam = sim.line.add({ preset: 'cam', pos: [-400, 0, 1200] });   // nhìn xuống chỗ thùng tới sau 2 s
const box = sim.line.add({ preset: 'box', on: conv.id, pos: [-800, 0, 0] });
// Mate: đáy thùng trùng mặt băng tải (Coincident)
const belt = sim.mates.features(conv.id, { kind: 'plane', normal: [0, 0, 1], near: [0, 0, 800], limit: 1 })[0];
sim.mates.add({ type: 'coin', refs: [{ item: box.id, face: 'bottom' }, belt.ref] });
// Chạy 2 giây, đọc vị trí và camera
sim.run.advance(2);
console.log(sim.run.poses({ ids: [box.id] })[0].pos);   // → [-400, 0, 750]
console.log(sim.run.equipment().cameras[0].inView);    // → [box.id]
const shot = sim.view.screenshot();   // { dataUrl, width, height }
sim.run.reset();`;

// A worked example of a machine-vision station through the API: a photo eye triggers a camera, the camera's NG
// result fires a reject pusher, then the statistics and the event log (also in the Help topic "API cho agent").
export const STATION_EXAMPLE = `// Trạm kiểm tra: cảm biến quang → camera chụp → sản phẩm NG bị đẩy ra
sim.app.setMode('line');
sim.app.new({ title: 'Vision station' });
const conv = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 2000, v: 150, feed: 2, ngEvery: 3, end: 'remove' } });
const eye = sim.line.add({ preset: 'eye', on: conv.id, pos: [0, 0, 0] });              // ngang băng tải, giữa băng
const cam = sim.line.add({ preset: 'cam', pos: [-60, 0, 750 + 80 + 100 + 300], params: { trig: 'logic' } });
const pusher = sim.line.add({ preset: 'pusher', on: conv.id, pos: [450, -150, 0] });  // cạnh băng, đẩy theo +Y
sim.logic.add({ name: 'Chụp', when: { type: 'sensor', id: eye.id, edge: 'on' }, then: [{ do: 'camera', id: cam.id }] });
sim.logic.add({ name: 'Loại NG', when: { type: 'camera', id: cam.id, result: 'NG' }, delay: 3, then: [{ do: 'pusher', id: pusher.id }] });
sim.run.advance(30);
const s = sim.run.stats();
console.log(s.fed, s.fedNG, s.rejected, s.inspectionTotals.ng);   // sản phẩm cấp, NG, bị đẩy, camera thấy NG
console.log(sim.run.events({ kind: 'reject' }).length);
const csv = sim.run.exportCsv().text;                          // nhật ký sự kiện dạng CSV
sim.run.reset();`;

// The worked example of Program (round 10): the owner's cycle conveyor → photo eye → pusher onto a rotary table → index,
// as program text (sim.seq.setText, the Text tab) and as sim.seq.add code. Tags come in the order the components are added.
export const PROG_TEXT = `// Line 1 program
PROGRAM AUTO
VAR
  nParts : INT := 0;  // parts moved onto the table
END_VAR

SEQUENCE SEQ1 "Infeed to table"
  STEP S0 INITIAL "Conveyor runs, wait for a part"
    N CV1.RUN
  TRANSITION T0 FROM S0 TO S1 WHEN PE1.ON
  STEP S1 "Push the part onto the table" TIMEOUT 3s
    N PU1.EXT
    INC nParts
  TRANSITION T1 FROM S1 TO S2 WHEN PU1.AT_EXT
  STEP S2 "Retract" TIMEOUT 3s
  TRANSITION T2 FROM S2 TO S3 WHEN PU1.AT_RET
  STEP S3 "Index the table" TIMEOUT 5s
    P RT1.INDEX
  TRANSITION T3 FROM S3 TO S0 DELAY 0.1s WHEN RT1.INPOS
END_SEQUENCE`;
// The layout of the example (the tags CV1, PE1, PU1, RT1 follow the order of adding)
const PROG_LAYOUT = `sim.app.setMode('line');
sim.app.new({ title: 'Infeed to table' });
const cv = sim.line.add({ preset: 'conv', pos: [0, 0, 0], params: { L: 1500, W: 300, H: 750, v: 150, feed: 4, end: 'stop' } });   // CV1
const pe = sim.line.add({ preset: 'eye', on: cv.id, pos: [550, 0, 0] });                                  // PE1: gần cuối băng
const pu = sim.line.add({ preset: 'pusher', on: cv.id, pos: [550, -150, 0], params: { S: 400 } });       // PU1: mép gần (−Y), đẩy theo +Y
const rt = sim.line.add({ preset: 'rot', pos: [550, 450, 0], params: { D: 500, H: 750, mode: 'trig', step: 90, out: 180 } });  // RT1: bên +Y của băng`;
export const PROG_EXAMPLE = `// Trạm cấp liệu: băng tải → cảm biến → đẩy sang bàn xoay → bàn xoay chia độ, lập trình bằng Sequence (SFC)
${PROG_LAYOUT}
const PROGRAM = \`${PROG_TEXT}\`;
sim.seq.setText(PROGRAM);                       // cả chương trình bằng text (một bước Undo)
sim.run.advance(60);
console.log(sim.io.read('nParts'));             // số sản phẩm đã đẩy lên bàn
console.log(sim.seq.state().charts[0].cycles);  // { n, last, min, avg, max }: số chu kỳ và thời gian chu kỳ (s)
sim.run.reset();`;
export const PROG_EXAMPLE_ADD = `// Cùng chương trình bằng sim.seq.add (bố trí như trên)
sim.seq.addVar({ name: 'nParts', type: 'INT', init: 0, desc: 'parts moved onto the table' });
sim.seq.add({ name: 'Infeed to table', tag: 'SEQ1',
  steps: [
    { id: 'S0', name: 'Conveyor runs, wait for a part', init: true, actions: [{ q: 'N', sig: 'CV1.RUN' }] },
    { id: 'S1', name: 'Push the part onto the table', timeout: 3, actions: [{ q: 'N', sig: 'PU1.EXT' }, { q: 'INC', sig: 'nParts' }] },
    { id: 'S2', name: 'Retract', timeout: 3 },
    { id: 'S3', name: 'Index the table', timeout: 5, actions: [{ q: 'P', sig: 'RT1.INDEX' }] },
  ],
  trans: [
    { id: 'T0', from: ['S0'], to: ['S1'], cond: 'PE1.ON' },
    { id: 'T1', from: ['S1'], to: ['S2'], cond: 'PU1.AT_EXT' },
    { id: 'T2', from: ['S2'], to: ['S3'], cond: 'PU1.AT_RET' },
    { id: 'T3', from: ['S3'], to: ['S0'], cond: 'RT1.INPOS', delay: 0.1 },
  ] });
// Viết gọn bằng next: mỗi step "chờ tới khi" điều kiện của nó rồi sang step sau (step cuối về step đầu)
// sim.seq.add({ name: 'Cylinder', steps: [{ name: 'Out', actions: [{ q: 'N', sig: 'CYL1.EXT' }], next: 'CYL1.AT_EXT' }, { name: 'In', next: 'CYL1.AT_RET' }] });
sim.run.advance(60);
sim.run.reset();`;

export const TOPICS = [
  {
    id: 'start', title: 'Bắt đầu nhanh', modes: [], summary: 'Các môi trường làm việc, mở và lưu file, những thao tác đầu tiên.',
    blocks: [
      { p: 'Ứng dụng mô phỏng 3D dây chuyền công nghiệp chạy ngay trong trình duyệt: băng tải, bàn xoay, trục linear, đế, trụ, tay đỡ, camera, đèn và sản phẩm, lắp với nhau bằng ràng buộc (mate) kiểu SolidWorks rồi chạy mô phỏng chuyển động của cả hệ. Mọi thứ chạy offline trong một file HTML.' },
      { h: 'Bốn môi trường' },
      { table: [
        ['**Layout** (dây chuyền)', 'Bố trí thiết bị, gắn thiết bị lên nhau, chạy mô phỏng cả dây chuyền. Đây là màn hình khi mở app.', '[[line]]'],
        ['**Part**', 'Vẽ sketch 2D rồi dựng khối 3D (Extrude, Revolve, Cut, Fillet, Hole...) trên lõi CAD OpenCascade, xuất STEP.', '[[part]], [[sketch]]'],
        ['**Assembly**', 'Lắp các part và file STEP bằng mate, Move/Rotate Component, cụm con, Exploded View, BOM, xuất STEP lắp ráp.', '[[assembly]]'],
        ['**Library**', 'Biến một assembly thành linh kiện có chuyển động (Add motion trên bậc tự do còn trống) rồi lưu vào My Components.', '[[library]]'],
      ], head: ['Môi trường', 'Dùng để', 'Xem thêm'] },
      { p: 'Các nút **Part**, **Assembly**, **Library** trên thanh trên cùng mở môi trường tương ứng; **Back to Line** (hoặc **Back** trong Part) trở về dây chuyền. Dây chuyền, assembly, linh kiện và part đều được giữ lại khi chuyển qua lại. Nhãn ở góc thanh trên cùng và dòng cuối thanh trạng thái cho biết đang ở môi trường nào.' },
      { h: 'Năm phút đầu tiên' },
      { ol: [
        'Mở app: dây chuyền mẫu hiện sẵn. Bấm **Play** (hoặc phím Space) để xem nó chạy, **Reset** (phím Home) để đưa về như cũ.',
        'Bấm **New** để bắt đầu dây chuyền trống (Ctrl+Z để lấy lại). **Sample** nạp lại dây chuyền mẫu.',
        'Bên phải là **Component Library**: kéo **Conveyor** vào vùng 3D, rồi kéo **Box Product** thả lên mặt băng tải. Thả lên mặt trên của thiết bị khác thì thiết bị mới được gắn vào đó bằng mate Coincident (SmartMate).',
        'Chọn băng tải, sửa **Belt speed** trong panel **Properties** bên trái, rồi **Play**.',
        'Bấm **Save** (Ctrl+S) để lưu dây chuyền ra file `.json`; **Open** để mở lại.',
      ] },
      { h: 'Mở và lưu file' },
      { table: [
        ['Layout', '**Save** ghi `.json` (dây chuyền kèm file part mà nó dùng). **Open** mở `.json`, `.component.json` (mở trong Library), `.asm.json` (mở trong Assembly) hoặc file **Pack and Go** `.pack.json`.'],
        ['Assembly', '**Save** ghi `.asm.json` (part, vị trí, mate, cụm con, Exploded View, Positions và nội dung các file part). **Open** mở `.asm.json` hoặc chèn một file part. **Export STEP** ghi cả assembly thành một file STEP.'],
        ['Library', '**Open** mở `.asm.json`, file STEP hoặc `.component.json`. **Save** ghi `.component.json`. **Save to Library** lưu vào My Components.'],
        ['Part', '**Save Part** ghi `.part.json`; **Open** mở `.part.json` hoặc STEP (thành một khối nhập vào); **Export STEP** xuất khối ra `.step`.'],
      ], head: ['Môi trường', 'File'] },
      { p: 'Bản thiết kế đang mở tự lưu trong trình duyệt (localStorage và IndexedDB), nên đóng tab rồi mở lại vẫn còn. Nút **Export PNG** lưu ảnh vùng 3D. Kéo thả file `.step`, `.stp`, `.part.json`, `.asm.json` thẳng vào vùng 3D để chèn (xem [[assembly]]).' },
      { note: 'Nhấn **F1** hoặc nút **?** trên thanh trên cùng bất kỳ lúc nào để mở Help đúng chủ đề của môi trường đang làm. Esc để đóng.' },
    ],
  },
  {
    id: 'line', title: 'Bố trí dây chuyền', modes: ['line'], summary: 'Layout: thêm thiết bị, di chuyển, tham số, gắn và cố định, dây chuyền mẫu.',
    blocks: [
      { h: 'Thêm thiết bị' },
      { p: 'Panel **Component Library** bên phải xếp các preset theo nhóm: **Motion** (Conveyor, Conveyor with Feeder, Roller Conveyor, Indexing Rotary Table, Continuous Rotary Table, Horizontal Linear Axis, Vertical Z Axis, Pneumatic Cylinder), **Structure** (Base, Post, Bracket), **Mechanical** (chi tiết cơ khí tiêu chuẩn: profile nhôm, ke góc, chân tăng chỉnh, bánh xe, hàng rào an toàn; ray dẫn hướng, vít me bi; động cơ servo, động cơ AC, động cơ bước, hộp số (xem [[drives]]); khớp nối, gối đỡ, bộ truyền đai răng; xi lanh khí nén, tay kẹp, giác hút: xem [[mech]]), **Machine Vision** (camera và đèn chiếu sáng: Camera, Ring Light...), **Sensors and Actuators** (cảm biến theo nhóm Photoelectric (Photo Eye, Through-Beam Photo Eye, Fibre-Optic Sensor...), Proximity, Distance and Measuring, Position and Motion; Reject Pusher trong Actuators: xem [[sensors]]), **Products** (Box Product, Cylinder Product) và **My Components** (linh kiện bạn đã lưu). Trong một nhóm, các preset chia theo nhóm con (ví dụ Frame and Profiles, Linear Motion). Ô tìm kiếm tìm theo tên, thông số, hãng và từ khóa tiếng Anh lẫn tiếng Việt ("vít me", "giác hút", "nhôm định hình"; gõ không dấu cũng được). Cảm biến, logic và trạm loại NG: xem [[automation]].' },
      { ul: [
        'Kéo một mục vào vùng 3D để đặt nó ở chỗ thả. Bấm một lần thì nó vào giữa khung nhìn, hoặc lên thiết bị đang chọn.',
        'Thả lên mặt trên của băng tải, bàn xoay, bàn trượt (carriage) hay đế thì nó được gắn lên đó và đi theo (mate Coincident tự tạo, gọi là SmartMate).',
        'Camera và đèn treo phía trên (ống kính cách mặt gắn đúng Working distance; mặt đèn cách mặt gắn Working distance của đèn); **Backlight** đặt nằm, mặt sáng hướng lên. Camera hiện vùng nhìn (field of view) ở khoảng cách làm việc; camera line-scan hiện đường quét. Chọn loại camera, đèn và cách tính quang học: xem [[vision]].',
      ] },
      { h: 'Chọn và di chuyển' },
      { ul: [
        'Bấm vào thiết bị để chọn. Kéo bằng chuột trái để dời nó trên mặt phẳng ngang (công cụ **Select**, phím V).',
        '**Move** (W) hiện mũi tên 3 trục, **Rotate** (E) hiện vòng xoay 3 trục. **Rotate 90°** xoay quanh trục đứng; phím R xoay 15°, Shift+R xoay ngược.',
        'Phím mũi tên dời 10 mm (giữ Shift: 1 mm), PageUp/PageDown dời theo Z.',
        'Gõ tọa độ X, Y, Z và góc trong mục **Position and Assembly** của panel **Properties**. **Snap** trên thanh trạng thái bắt bước 10 mm và 15°.',
        '**Copy** (Ctrl+D) sao chép thiết bị cùng những gì gắn trên nó; **Delete** xóa nó cùng những gì gắn trên nó.',
      ] },
      { h: 'Tham số' },
      { p: 'Panel **Properties** hiện tham số của thiết bị đang chọn: kích thước (chiều dài, bề rộng, chiều cao...), chuyển động và bộ cấp sản phẩm.' },
      { table: [
        ['Conveyor', '**Style** (Belt conveyor / Roller conveyor), Length, Belt width, Belt height, **State** (Running/Stopped), **Belt speed**, **Direction**, **At the end of the belt** (Stop and accumulate, Return to the start, Remove from the system), **Feed one product every** (s, 0 = tắt), hình dạng, kích thước, màu sản phẩm, **Product material** (vật liệu sản phẩm được cấp, xem [[sensors]]) và **Every N-th product is NG** (0 = mọi sản phẩm đều tốt; 3 = cứ sản phẩm thứ 3 được cấp là NG, để thử camera và Reject Pusher).'],
        ['Rotary Table', 'Table diameter, Height, **Motion type** (Indexing, Continuous, Oscillate between 2 angles, **Triggered (index on Line Logic)**: bàn chỉ quay một bước khi rule Line Logic ra lệnh, Stationary), Index angle, Rotation speed, Acceleration, Dwell time, Direction, Start delay, Unload products after turning.'],
        ['Linear Axis', 'Orientation (Horizontal/Vertical), Body length, Carriage length, **Motion type** (Back and forth A ↔ B, Once from A → B, **Triggered (Go to A / B on Line Logic)**: bàn trượt chỉ đi tới A hoặc B khi rule Line Logic ra lệnh, Stay at A), Position A, Position B, Speed, Acceleration, Dwell at A/B, Start delay.'],
        ['Camera', 'Mục **Camera and Optics**: **Camera type** (Area-scan, Smart camera có đèn tích hợp, Line-scan), Working distance, Field of view width (line-scan: chiều dài đường quét), Field of view height, Show field of view, **Sensor pixels across**, **Sensor pixels down**, **Pixel size**, **Max line rate** và **Line trigger** (line-scan), **Lens** (Standard FA / Telecentric), kích thước thân (**Body width**, **Body height**, **Body length**), cùng phần tính sẵn: cảm biến, mm/pixel, tiêu cự ống kính. Mục **Inspection**: **Trigger**, **Trigger every**, **Depth of field**, **Integrated light** (smart camera). Xem [[vision]] và [[automation]].'],
        ['Light', '**Light type** (Ring, Low-angle ring, Dome, Flat dome, Coaxial, Backlight, Bar, Spot, Line light), kích thước theo loại (Outer diameter, Inner / aperture diameter, Length, Width, Height; 0 = tỉ lệ thường dùng của loại đó), **Tilt** (đèn thanh), **Working distance**, **Colour / wavelength**, **State** (On/Off). Xem [[vision]].'],
        ['Sensor', '**Sensor type** (14 loại), **Beam length**, **Slot width**, **Lens offset**, **Beam direction** (Across / Along / Down), **Beam height**, **Sensing distance**, **Barrel size**, **Mounting** (Flush / Non-flush), **Measuring range, near**, **Measuring range, far**, **Switch point**, **Curtain height**, **Beam pitch**, **Pulses per revolution**, **Measuring wheel**, **Output a pulse every**, **Switches at**, **Switching window**, **Taught colour**, **Colour tolerance**, **Show beam**; mục **Output**: **Output** (NO / NC), **On-delay**, **Off-delay**, **Output type** (PNP / NPN, chỉ là nhãn). Mỗi loại chỉ hiện trường của nó. Preset Photo Eye là loại retro-reflective. Xem [[sensors]].'],
        ['Reject Pusher', 'Paddle width, Paddle height, Paddle above origin, **Stroke**, Speed, Dwell at full stroke.'],
        ['Product', '**Shape** (Box / Cylinder), **Length (or diameter)**, Width (hộp), Height, **Material** (Cardboard / paper, Plastic, Wood, Glass, Steel, Aluminium: cảm biến tiệm cận điện cảm chỉ thấy thép và nhôm; hộp thép, nhôm vẽ bằng kim loại trần) và **Quality** (Good (OK) / Defective (NG)).'],
        ['Base, Post, Bracket', 'Kích thước.'],
        ['Thiết bị cơ khí', 'Aluminium Profile, Corner Bracket, Levelling Foot, Caster, Safety Fence Panel, Linear Guide, Ball Screw, Servo Motor, Motor, Gearbox, Flexible Coupling, Pillow Block Bearing, Timing Belt Drive, Air Cylinder, Parallel Gripper, Vacuum Cup: cỡ theo tiêu chuẩn (series, size, bore...) và chiều dài; mô hình tĩnh (xem [[mech]]), trừ động cơ và hộp số đang kéo thiết bị (xem [[drives]]); xi lanh khí nén, tay kẹp, giác hút chuyển động khi chương trình đóng van của chúng (xem [[program]]).'],
      ], head: ['Thiết bị', 'Tham số chính'] },
      { ul: [
        '**Drive** (Conveyor, Linear Axis, Rotary Table): "Speed set here" (mặc định) dùng tốc độ gõ trong Properties; "By the attached motor" lấy tốc độ từ động cơ và hộp số gắn vào (tỷ số truyền như máy thật, với **Drive drum diameter**, **Travel per revolution** hay **Table reduction ratio**): xem [[drives]].',
      ] },
      { h: 'Hệ tọa độ và cách đặt thiết bị' },
      { ul: [
        'X, Y, Z và góc trong **Properties** (và `pos` / `rot` trong API) tính theo khung của chỗ thiết bị đứng: sàn (gốc ở sàn, Z hướng lên) hoặc mặt gắn của thiết bị mà nó gắn lên (**Moves with**, `opts.on`). Gắn lên trục hay bàn xoay thì nó đi theo khi trục, bàn chuyển động; gắn lên băng tải thì nó đứng yên trên khung băng tải, không bị băng chở đi (chỉ sản phẩm được chở).',
        '**Conveyor**: gốc ở sàn, dưới tâm mặt băng; mặt gắn (**Belt surface**) là mặt trên của băng, cao **Belt height** (H). Trên mặt gắn: X dọc băng từ −L/2 tới +L/2 (sản phẩm đi theo +X khi Direction = Forward, bộ cấp đặt sản phẩm ở đầu −L/2), Y ngang băng từ −W/2 tới +W/2, Z = 0 là mặt băng. Sản phẩm thêm lên băng (`opts.on`) mà không cho `pos` thì nằm giữa băng (Y = 0); có `pos` thì nằm đúng chỗ `pos` (cả Y).',
        '**Linear Axis**: gốc ở tâm thân trục; bàn trượt (**Carriage**) chạy theo X của nó (Horizontal) hoặc Z (Vertical). **Position A** và **Position B** tính từ tâm thân và phải nằm trong hành trình ±(Body length − Carriage length)/2 (±320 mm với 800 và 160 mặc định). Gõ quá giới hạn trong Properties thì bàn trượt dừng ở cuối hành trình (dòng Note báo đã kẹp); API thì từ chối (`BAD_ARG`, nêu khoảng cho phép). "N mm stroke" của các preset là hành trình A ↔ B, "max" là cả hành trình.',
        '**Camera** nhìn theo trục −Z của nó. Ống kính nằm dưới gốc camera 100 mm, và **Working distance** tính từ ống kính: sản phẩm rõ nét khi mặt trên cách ống kính trong khoảng Working distance ± Depth of field / 2. Bấm Camera khi đang chọn băng tải thì nó treo với ống kính cách mặt băng đúng Working distance (Z = Working distance + 100); khi đó mặt băng rõ nét, nên muốn mặt trên sản phẩm cao 80 mm rõ nét thì nâng camera lên 80 mm (Z = Working distance + 100 + 80; hạ xuống thì mặt trên lại gần ống kính hơn Working distance và ra khỏi vùng rõ nét). API: `sim.line.get(id).lens` và `.aim` (tâm vùng nhìn ở khoảng cách làm việc) theo tọa độ dây chuyền.',
        '**Sensor** (Photo Eye và các loại khác): gốc ở mặt nó đứng; cảm biến hai đầu (retro-reflective, through-beam, fibre-optic) có chùm tia theo Y của nó (Across) từ −L/2 tới +L/2, cao **Beam height** trên mặt đó; cảm biến một phía (khuếch tán, màu, tiệm cận, siêu âm, laser, công tắc hành trình) có mặt cảm biến ở −**Lens offset** và nhìn theo +Y (hay +X), hoặc nhìn xuống (Down) từ độ cao **Beam height** với trụ gá đứng lệch sang bên; khe của cảm biến chữ U nằm giữa gốc; hai thanh của light curtain ở ±(L/2 + 15), tia từ Beam height cách nhau **Beam pitch** tới Beam height + **Curtain height**; encoder đặt trên băng tải, bánh xe tì lên mặt băng; cảm biến xi lanh gắn (**Moves with**) lên Linear Axis / Pneumatic Cylinder, Reject Pusher hay Air Cylinder, trạng thái lấy từ thiết bị đó, chỗ đặt không quan trọng.',
        '**Reject Pusher**: gốc ở mặt nó đứng, tại mặt tấm đẩy khi thu vào; tấm đẩy chạy theo **+Y** của nó một đoạn **Stroke**. Bấm Reject Pusher trong Component Library khi đang chọn băng tải (hoặc `sim.line.add({ preset: \'pusher\', on: convId })` không có `pos`) thì nó đứng ở mép gần của băng (Y = −W/2), đẩy ngang qua băng. Sản phẩm rời băng khi tâm của nó ra quá mép băng (|Y| > W/2): Y của pusher + Stroke + nửa bề rộng sản phẩm phải lớn hơn W/2.',
      ] },
      { h: 'Gắn, tháo, cố định' },
      { ul: [
        '**Moves with** trong Properties chọn thiết bị mà nó đi theo (băng tải, bàn xoay, bàn trượt, đế, hay một part của linh kiện thư viện). Vị trí hiện tại được giữ.',
        '**Detach** (U) tháo thiết bị khỏi chỗ gắn và xóa mate của nó; nó đứng yên tại chỗ. Tháo (hay xóa bằng Delete) một động cơ hay hộp số khỏi chuỗi truyền động trên băng tải, trục hay bàn xoay thì phần chuỗi còn lại trên thiết bị dời về chỗ nhận truyền động: các trục đã khớp nối lại, trục ra cuối nằm đúng chỗ nhận truyền động (cùng một bước Undo).',
        '**Fix** cố định thiết bị (đứng trên thiết bị khác thì được cố định lên đó và đi theo nó); **Float** thả ra để di chuyển lại. Ổ khóa trên dòng của **Assembly Tree** cũng làm việc này.',
        '**Mate** (M) để lắp chính xác bằng mặt, trục: xem [[mates]]. Trong Layout, ✓ OK của mate đặt luôn **Moves with** của part di chuyển (nếu nó đang đứng trên sàn) vào thiết bị kia. **Delete mate** đó thì các part đứng yên tại chỗ, và part chỉ đi theo thiết bị kia vì mate này thôi đi theo nó (Ctrl+Z lấy lại cả mate lẫn chỗ gắn). Đổi Moves with bằng tay thì chỗ gắn là của bạn: xóa mate không đụng tới nó.',
        '**Measure** (nhóm Evaluate trên ribbon) đo khoảng cách, góc, bán kính giữa mặt, cạnh, đỉnh của thiết bị, ví dụ khoảng cách làm việc từ camera tới mặt sản phẩm: xem [[measure]].',
        'Thiết bị đi theo: nếu A bị các mate khóa đủ 6 bậc tự do vào cùng một phần của B, A đi theo B khi B được kéo, nhích hay chạy mô phỏng.',
      ] },
      { h: 'Dây chuyền mẫu và nhà xưởng' },
      { p: '**Sample** nạp dây chuyền mẫu (băng tải cấp sản phẩm, bàn xoay chia độ, trục, camera). Dây chuyền được đặt trong nhà xưởng 30 × 20 m; **Building** trên thanh trạng thái bật/tắt nhà xưởng, **Grid** bật/tắt lưới 100 mm. **Pack and Go** (dưới Component Library) đóng gói dây chuyền cùng các linh kiện thư viện và file part nó dùng thành một file `.pack.json` để mở ở máy khác.' },
      { p: 'Chạy thử: xem [[motion]]. Quay video: xem [[record]].' },
    ],
  },
  {
    id: 'library', title: 'Thư viện linh kiện', modes: ['library'], summary: 'Môi trường Library, My Components, phiên bản, nhập và xuất.',
    blocks: [
      { h: 'Môi trường Library' },
      { p: 'Nút **Library** mở một không gian riêng để biến một cơ cấu thành linh kiện có chuyển động; dây chuyền được cất lại và trở về nguyên vẹn khi bấm **Back to Line**.' },
      { ol: [
        '**Open** một assembly `.asm.json`, một file STEP (đọc kèm cấu trúc lắp ráp: mỗi part ở đúng vị trí, tên, màu) hoặc `.component.json`. Từ Assembly, nút **Add Motion** đưa thẳng assembly đang mở sang đây. **Insert Components** chèn thêm part. Part đầu tiên được cố định.',
        'Lắp bằng **Mate** (xem [[mates]]). Panel và cây hiện số bậc tự do còn lại; mũi tên trên part đang chọn chỉ các bậc đó.',
        'Chọn một part, với mỗi bậc tự do còn trống bấm **Add motion**: giới hạn A và B, tốc độ, gia tốc, dừng, kiểu chạy (qua lại, một lần, quay liên tục, chia độ).',
        '**Play** để thử, **Reset** để về vị trí lắp (xem [[motion]]).',
        '**Save to Library** lưu linh kiện vào **My Components** rồi trở về dây chuyền.',
      ] },
      { ul: [
        '**Edit Part** trên panel của một part mở nó trong môi trường Part; **Back** đặt part đã sửa trở lại (mọi bản sao đổi theo, mate được chuyển sang mặt mới).',
        'Chuột phải một mặt phẳng, chọn **Set as Mounting Face**: khi đặt vào dây chuyền linh kiện đứng trên mặt này.',
        'Panel tổng quan (không chọn gì): **Component Properties** gồm loại (Category), hãng (Manufacturer), mã (Part number), từ khóa và mô tả.',
        'Part kiểu cũ (Part Templates) có nút **Convert** / **Convert all** để chuyển thành part B-rep.',
      ] },
      { h: 'My Components' },
      { ul: [
        'Ô tìm kiếm tìm theo tên, loại, hãng, mã, từ khóa, mô tả. Ô **All categories** lọc theo loại, **★ Favourites** chỉ hiện linh kiện yêu thích (ngôi sao trên mỗi dòng).',
        '**New Component** (đầu danh sách) mở môi trường Library với một linh kiện trống: chèn part, mate, thêm chuyển động, rồi **Save to Library**.',
        'Mỗi dòng có nút **Edit** (mở trong Library) và **Delete**. Nút ⋯ hoặc chuột phải: **Edit in Library**, **Open in Assembly**, **Properties…**, **Rename…**, **Duplicate**, **Add to Favourites**, **Export Component…**, **Version History…**, **Delete…**.',
        '**Grid** / **List** đổi kiểu hiển thị; **Select** cho chọn nhiều linh kiện để **Export** hay **Delete** một lần.',
        'Kéo linh kiện vào dây chuyền: chuyển động của nó chạy cùng mô phỏng, các part của nó là điểm gắn cho thiết bị khác.',
        'Bằng bàn phím: dùng Tab đến một mục trong Component Library rồi nhấn Enter hoặc Space để thêm mục đó, như khi bấm vào nó.',
        'Trong Assembly, nhóm **My Components** của bảng Insert Components chèn linh kiện thành một sub-assembly mang tên nó (Rigid, hoặc Flexible khi nó chuyển động được).',
      ] },
      { h: 'Phiên bản' },
      { p: 'Mỗi lần **Save to Library** (hay **Update**) tăng số phiên bản. Bản đã đặt trong dây chuyền nhớ phiên bản của nó; khi có bản mới hơn, panel của nó có **Update this copy** và **Update all copies**. **Version History…** giữ tối đa 5 phiên bản cũ, **Revert to version n** đưa một phiên bản cũ trở thành mới nhất. Trong Assembly, cụm con chèn từ thư viện có dấu ↻ khi thư viện có bản mới; chuột phải chọn **Update from Library** hoặc **Replace with Library Component…**.' },
      { h: 'Từ Assembly sang Library' },
      { p: '**Save to Library** trong Assembly lưu assembly (part, mate, cụm con, Exploded View, Positions) thành linh kiện chỉ trong một bước. **Open in Assembly** mở lại linh kiện để sửa; khi đó Save to Library hỏi **Update** (phiên bản mới, giữ chuyển động) hay **Save as New**.' },
      { h: 'Nhập, xuất, bộ nhớ' },
      { ul: [
        '**Export Library** tải cả thư viện thành `components.json` (chép vào `library/` rồi build lại để làm thư viện mặc định).',
        '**Import** thêm linh kiện từ file thư viện, `.component.json` hoặc `.pack.json`. Linh kiện đã có ở phiên bản khác thì hỏi **Keep mine**, **Replace** hoặc **Keep both**.',
        '**Storage…** cho biết dung lượng và có **Clean up unused part files**.',
        'Linh kiện thiếu file part ghi **⚠ Part files missing**: Import lại file linh kiện của nó.',
      ] },
      { h: 'Pack and Go' },
      { ul: [
        '**Pack and Go** (dưới Component Library, trong Layout) đóng gói dây chuyền cùng mọi linh kiện thư viện nó dùng và nội dung các file part thành một file `.pack.json`, để mở ở máy khác.',
        '**Open** file `.pack.json`: linh kiện của nó vào My Components rồi dây chuyền mở ra. Linh kiện đã có ở phiên bản khác thì hỏi **Keep mine**, **Replace** hoặc **Keep both**.',
        '**Export Component…** (nút ⋯ của một linh kiện) là Pack and Go cho một linh kiện: `.component.json` kèm file part.',
      ] },
    ],
  },
  {
    id: 'mech', title: 'Thư viện cơ khí', modes: [], summary: 'Profile nhôm, ray dẫn hướng, vít me bi, servo, động cơ, hộp số, khớp nối, gối đỡ, đai răng, xi lanh khí nén, tay kẹp, giác hút: cỡ tiêu chuẩn, gốc tọa độ, cách gắn.',
    blocks: [
      { p: 'Nhóm **Mechanical** của Component Library có các chi tiết cơ khí tiêu chuẩn, vẽ theo kích thước catalogue (gần đúng), để dựng khung máy, cụm truyền động và đầu gắp quanh băng tải, bàn xoay và trục. Mỗi chi tiết có tham số trong **Properties**: chọn cỡ (series, size, bore...) thì các kích thước khác theo bảng tiêu chuẩn của cỡ đó.' },
      { table: [
        ['Frame and Profiles', '**Aluminium Profile** (series 20 × 20, 30 × 30, 40 × 40, 45 × 45, 40 × 80, có rãnh T; **Length**; **Orientation** đứng theo Z hoặc nằm theo X / Y), **Corner Bracket** (ke góc 20…45), **Levelling Foot** (chân tăng chỉnh M12 / M16 / M20), **Caster** (bánh xe xoay Ø75 / 100 / 125), **Safety Fence Panel** (hàng rào an toàn: **Width**, **Height**, **Gap under the mesh**).'],
        ['Linear Motion', '**Linear Guide** (ray dẫn hướng cỡ 15 / 20 / 25 / 30, **Rail length**, **Block position**, 1 hoặc 2 con trượt), **Ball Screw** (vít me bi Ø12…25, **Lead** 5 / 10 mm, **Screw length**, **Nut position**, gối đỡ BK / BF ở hai đầu).'],
        ['Motors and Gearboxes', '**Servo Motor** (servo AC, có thể kéo băng tải, trục, bàn xoay), **Motor** (động cơ AC 3 pha IEC hay động cơ bước NEMA), **Gearbox** (hộp số hành tinh, trục vít, bánh răng nghiêng, bánh răng côn với **Gear ratio** tùy ý): xem [[drives]].'],
        ['Drives and Transmission', '**Servo Motor** (mặt bích 40 / 60 / 80 / 130 mm: 100 W, 400 W, 750 W, 1,5 kW; tùy chọn **Planetary gearbox** và **Gear ratio**), **Flexible Coupling** (khớp nối mềm Ø20…40), **Pillow Block Bearing** (gối đỡ UCP204…207), **Timing Belt Drive** (đai răng HTD 5M: số răng hai puly, **Centre distance**, **Belt width**).'],
        ['Pneumatics and Handling', '**Air Cylinder** (Compact hoặc ISO 15552, **Bore** Ø12…63, **Stroke**, **Rod** thu vào / đẩy ra lúc bắt đầu chạy, **Valve** một / hai cuộn coil, **Rod speed**), **Parallel Gripper** (tay kẹp 2 ngàm Ø10…25, **Finger length**, **Jaws** Open / Closed lúc bắt đầu chạy, **Valve**, **Jaw time**, **Finger opening**), **Vacuum Cup** (giác hút Ø10…50, Flat hoặc Bellows, **Holder length**). Ba chi tiết này chạy khi chương trình đóng / mở van (xem dưới).'],
      ], head: ['Nhóm', 'Chi tiết và tham số'] },
      { h: 'Mô hình tĩnh' },
      { ul: [
        'Chi tiết cơ khí là mô hình tĩnh: tự nó không chuyển động (Lead hay Gear ratio chỉ đổi hình dạng hoặc để ghi thông số), trừ động cơ và hộp số khi chúng kéo một thiết bị có Drive theo động cơ (xem [[drives]]): khi đó trục của chúng quay; và trừ **Air Cylinder**, **Parallel Gripper**, **Vacuum Cup** khi một chương trình (nút **Program**, xem [[program]]) đóng / mở van của chúng. Cần chi tiết khác chuyển động thì gắn nó lên **Linear Axis**, **Pneumatic Cylinder** hoặc **Rotary Table** (thả lên carriage, mặt bàn, hoặc dùng **Mate**): chi tiết gắn lên đi theo thiết bị đó.',
        'Không có chương trình thì xi lanh, tay kẹp, giác hút đứng yên như tham số **Rod** / **Jaws** cho thấy (giống các phiên bản trước). Cần đẩy sản phẩm ra khỏi băng tải thì dùng **Reject Pusher** (có lệnh FIRE và EXT); preset **Pneumatic Cylinder** (nhóm Motion) là trục chạy A ↔ B.',
      ] },
      { h: 'Xi lanh, tay kẹp, giác hút chạy theo chương trình' },
      { ul: [
        '**Air Cylinder**: lệnh `CYL1.EXT` (cuộn coil 14) và `CYL1.RET` (cuộn coil 12, chỉ van hai cuộn coil); trạng thái `AT_EXT`, `AT_RET` (cảm biến từ ±1 mm ở hai đầu hành trình), `POS` (mm), `BUSY`. **Valve** Single solenoid (5/2 một cuộn coil, lò xo hồi): cần ra khi EXT = TRUE, lò xo kéo về khi EXT = FALSE (không có RET). Double solenoid (5/2 hai cuộn coil): EXT đẩy ra, RET kéo về, van giữ vị trí khi cả hai tắt. Cần chạy với **Rod speed** (mm/s): hành trình mất Stroke / Rod speed giây. **Rod** là vị trí cần lúc bắt đầu chạy.',
        '**Parallel Gripper**: lệnh `GR1.CLOSE` (và `GR1.OPEN` với van hai cuộn coil); trạng thái `CLOSED`, `OPENED`, `HOLD`. Ngàm đi hết hành trình (jaw stroke) trong **Jaw time** (s). **Finger opening** = 0: ngón tiêu chuẩn; > 0: ngón riêng mở rộng đúng khoảng này (lớn hơn sản phẩm một chút), khép lại bằng jaw stroke. Khi khép, nếu có sản phẩm nằm giữa hai ngón (tâm giữa hai ngón, bề rộng theo X nằm giữa khe khép và khe mở, chiều cao chạm vùng ngón) thì ngàm dừng trên sản phẩm và **gắp** nó (HOLD = TRUE, CLOSED = TRUE); không có thì khép hết. Mở ra là **thả**.',
        '**Vacuum Cup**: lệnh `VC1.VAC`; trạng thái `HOLD` (công tắc chân không). Khi VAC bật, giác hút **gắp** sản phẩm mà mép giác nằm trên mặt trên của nó (cách mặt trên tối đa 3 mm, giác xếp ly thêm 0,3 chiều cao giác; trong mặt trên; trục giác lệch không quá 25°) sau 0,1 s. Tắt VAC là **thả**.',
        'Gắp: sản phẩm đi theo dụng cụ qua mọi tầng gắn (tay kẹp trên đầu cần xi lanh, xi lanh trên carriage của trục): băng tải, bàn xoay và pusher không đẩy nó nữa. Thả: sản phẩm đặt lên băng tải hoặc bàn xoay ngay dưới nó; không có thì nằm yên tại chỗ (chưa có trọng lực). Nhật ký sự kiện có dòng `pick` / `place`.',
        'Gắn tay kẹp hoặc giác hút lên **Air Cylinder** (đang chọn xi lanh rồi bấm preset, hay `opts.on` không có pos / rot): nó nằm ở đầu cần, trục theo cần (`pos` [0, 0, 0], `rot` [0, −90, 0]). Xoay xi lanh `rot` [0, 90, 0] (cần hướng xuống) thì tay kẹp hướng xuống: gắn xi lanh lên carriage của **Linear Axis** (Motion type Triggered) là có cụm gắp-đặt (pick and place). Chương trình mẫu và bảng lệnh của từng cơ cấu: xem [[program]] (nút **Program**).',
      ] },
      { h: 'Gốc tọa độ và cách gắn' },
      { ul: [
        'Gốc tọa độ ở mặt đáy, giữa chi tiết: thả xuống sàn hay lên mặt trên của thiết bị khác là nó đứng đúng trên mặt đó (SmartMate tạo mate Coincident).',
        '**Parallel Gripper** và **Vacuum Cup** treo từ mặt lắp phía trên (thân hướng xuống −Z), như camera: bấm khi đang chọn một **Bracket** thì treo dưới mặt dưới của bracket; đang chọn thiết bị khác thì đầu ngàm kẹp / mép giác hút cách mặt gắn 10 mm; không chọn gì thì gốc cao 1000 mm trên sàn.',
        '**Servo Motor** nằm theo trục X: mặt bích ở X = 0, thân về phía −X, trục ra (hoặc hộp số) về +X, tâm trục cao bằng nửa cỡ mặt bích. **Motor** cũng vậy (mặt lắp ở X = 0, trục ra +X); **Gearbox** có mặt vào ở X = 0 và thân về +X (trục ra +X, hộp vuông góc: trục ra theo +Y). **Air Cylinder** nằm theo +X tính từ đuôi xi lanh; **Ball Screw** và **Flexible Coupling** có trục theo X; **Timing Belt Drive** có hai puly cách nhau **Centre distance** theo X, trục puly theo Y; lỗ trục của **Pillow Block Bearing** theo Y. **Aluminium Profile** nằm (theo X / Y) thì gốc ở giữa chiều dài.',
        'Mặt gắn (để thả chi tiết khác lên, hay `opts.on` trong API): đầu trên của profile (mặt trên khi nằm), đầu ren của chân tăng chỉnh, tấm trên của bánh xe, mặt trên con trượt (theo **Block position**), mặt trên đai ốc vít me, mặt trên thân servo, đầu cần xi lanh.',
        'Ví dụ: khung từ 4 profile 40 × 40 đứng trên **Levelling Foot M16** và 2 profile 40 × 80 nằm; **Linear Guide 25** và vít me bi Ø16 trên khung, **Servo with Gearbox** nối vít me qua **Flexible Coupling**; **Vacuum Cup** treo dưới **Vertical Z Axis**.',
      ] },
      { h: 'Tìm trong thư viện' },
      { p: 'Ô tìm kiếm của Component Library tìm cả từ khóa tiếng Anh và tiếng Việt của từng preset, gõ có dấu hay không dấu đều được: "nhôm định hình", "ray dẫn hướng", "vít me bi", "động cơ servo", "động cơ bước", "hộp số", "hộp giảm tốc", "khớp nối", "gối đỡ", "dây đai", "xi lanh khí nén", "tay kẹp", "giác hút", "hàng rào an toàn"... Rê chuột lên một preset để xem kích thước và công dụng.' },
      { p: 'API: `sim.line.presets()` cho mỗi preset `group` (nhóm con) và `tags` (từ khóa); `sim.line.types()` liệt kê tham số của từng loại (`profile`, `angle`, `foot`, `caster`, `fence`, `guide`, `screw`, `servo`, `motor`, `gearbox`, `coupling`, `bearing`, `belt`, `aircyl`, `gripper`, `cup`). Xem [[api]].' },
    ],
  },
  {
    id: 'drives', title: 'Động cơ và hộp số', modes: [], summary: 'Động cơ AC, động cơ bước, servo, hộp số; ghép hộp số vào động cơ, Drive theo động cơ, tỷ số truyền, mô-men.',
    blocks: [
      { p: 'Nhóm **Motors and Gearboxes** (trong **Mechanical** của Component Library) có động cơ điện AC 3 pha (động cơ không đồng bộ, khung IEC), động cơ bước (NEMA, driver vi bước), **Servo Motor** và hộp số (hộp giảm tốc) hành tinh, trục vít bánh vít, bánh răng nghiêng, bánh răng côn. Ghép hộp số vào động cơ, đặt cả cụm lên **Conveyor**, **Linear Axis** hay **Rotary Table** và chọn **Drive** "By the attached motor": tốc độ của thiết bị tính từ tốc độ động cơ, tỷ số truyền của các hộp số và bộ truyền của thiết bị, như máy thật. Tìm trong thư viện: "động cơ", "động cơ bước", "hộp số", "hộp giảm tốc", "biến tần", "tỷ số truyền", "mô-men xoắn".' },
      { h: 'Động cơ' },
      { table: [
        ['**Motor** · **Motor type** AC induction motor', '**Rated power** (0,18…5,5 kW), **Poles** (2, 4, 6), **Mounting** (B3 foot, B5 flange, B14 face); **Mains frequency** (50 / 60 Hz), **Speed control** (Direct on line / Inverter (VFD)), **Inverter output frequency** (Hz).', 'n = 120·f/p − trượt (f: tần số lưới, hay tần số biến tần; p: số cực; trượt giữ nguyên số vòng/phút như khi tải định mức). 0,75 kW 4 cực 50 Hz: 1500 − 60 = 1440 vòng/phút; biến tần 25 Hz: 690 vòng/phút. Mô-men định mức = 9550·P / n định mức; trên tần số định mức (giảm từ thông) mô-men giảm theo f định mức / f.'],
        ['**Motor** · **Motor type** Stepper motor', '**Size** (NEMA 17, 23, 34), **Step angle** (1,8° / 0,9°), **Microstepping** (1 … 1/256), **Pulse frequency** (kHz).', 'n = 60·f_xung/(bước/vòng × vi bước): 8 kHz, 200 bước, 1/8 → 300 vòng/phút. Mô-men giữ theo cỡ; mô-men kéo ở tốc độ đó giảm trên tốc độ góc (corner speed); quá khoảng 4,5 lần tốc độ góc mô-men dưới 20 % mô-men giữ: cảnh báo có thể mất bước.'],
        ['**Servo Motor**', 'Flange size, Gearbox (hộp số hành tinh gắn sẵn), Gear ratio, **Motor speed** (vòng/phút, định mức 3000; cỡ 130: 2000).', 'Mô-men định mức = 9550·P / n định mức; trên tốc độ định mức mô-men giảm. Hộp số gắn sẵn tính là hộp số đầu tiên của chuỗi.'],
      ], head: ['Loại', 'Tham số', 'Tốc độ và mô-men'] },
      { h: 'Hộp số' },
      { ul: [
        '**Gearbox type**: Planetary (hành tinh, thẳng trục), Worm (trục vít bánh vít, vuông góc), Helical (bánh răng nghiêng, đồng trục), Bevel-helical (bánh răng côn, vuông góc).',
        '**Gear ratio**: số vòng trục vào cho một vòng trục ra (i), gõ đúng số của catalogue, cả số lẻ như 17,33. **Efficiency** (%): 0 = hiệu suất điển hình theo loại và tỷ số. Cỡ: **Size (flange)** (hành tinh 42…142), **Size (centre distance)** (trục vít 030…110), **Size** (bánh răng nghiêng và côn 1…5); cỡ cho mô-men ra định mức.',
        'Số cấp và hiệu suất điển hình: hành tinh 1 cấp đến i 10 (97 %), 2 cấp đến 100 (94 %), 3 cấp (91 %); bánh răng nghiêng 1 cấp đến 8 (98 %), 2 cấp đến 60 (96 %), 3 cấp (94 %); bánh răng côn 2 cấp đến 20 (96 %), 3 cấp (94 %); trục vít 1 cấp, hiệu suất giảm theo tỷ số (i 5: 87 %, i 30: 71 %, i 100: 48 %).',
        'Hộp trục vít từ i 60 trở lên tự hãm (không quay ngược được khi đứng yên): chỉ ghi trong Properties.',
      ] },
      { h: 'Ghép hộp số vào động cơ' },
      { ul: [
        'Chọn động cơ rồi bấm một hộp số trong Component Library (hoặc kéo thả hộp số lên động cơ): hộp số khớp trục, mặt vào của nó nằm đúng trên trục ra của động cơ. Hay chọn hộp số rồi đặt **Moves with** là động cơ (cũng khớp trục). Chọn hộp số rồi bấm một động cơ: động cơ lắp phía sau trục vào của hộp số.',
        'Ghép nhiều hộp số nối tiếp (bất kỳ loại nào): mỗi hộp số mới khớp vào trục ra của cái trước; khi phía trên chưa có động cơ (hộp số đứng riêng hay gắn trên thiết bị), hộp số mới lắp phía sau, trục ra vào trục vào của hộp trước, và động cơ lắp sau cùng. Tỷ số tổng là tích các tỷ số, hiệu suất tổng là tích các hiệu suất. Hộp số gắn sẵn của **Servo Motor** tính là hộp số đầu tiên.',
        'Đặt động cơ (hay cả cụm) lên băng tải, trục hay bàn xoay: chọn thiết bị rồi bấm động cơ, kéo thả lên thiết bị, hay **Moves with**. Trục ra cuối của chuỗi nằm ở chỗ nhận truyền động của thiết bị: trục tang chủ động của băng tải (ở thành băng phía −Y, đầu ra của băng), khối đầu trục tuyến tính (trục đứng: phía trên, hướng xuống), cổng vào bên hông bàn xoay. Thêm hộp số vào động cơ đã nằm trên băng tải thì động cơ lùi ra đúng bằng chiều dài hộp số.',
        'Một chuỗi phải thẳng: một động cơ ở một đầu, các hộp số nối tiếp, chỉ một cụm gắn trực tiếp vào thiết bị. Sai thì Properties báo lý do (không có động cơ, hai động cơ, rẽ nhánh, động cơ không ở đầu chuỗi) và thiết bị đứng yên.',
        'Đổi tỷ số, cỡ hay loại (hay kích thước thiết bị) thì cụm đã khớp được khớp lại: trục vẫn nối nhau và trục ra cuối vẫn ở chỗ nhận truyền động (một bước Undo). Bản sao (Ctrl+D) của động cơ hay hộp số trong cụm đứng riêng, chưa gắn vào đâu. Tháo (Detach) hay xóa một phần của cụm thì phần còn lại trên thiết bị dời về chỗ nhận truyền động, cả khi cụm đang rẽ nhánh và chỉ còn lại một nhánh (cùng một bước Undo).',
      ] },
      { h: 'Drive theo động cơ' },
      { p: 'Trong Properties của **Conveyor**, **Linear Axis** và **Rotary Table**, **Drive** "Speed set here" (mặc định, như trước) giữ tốc độ gõ tay; "By the attached motor" lấy tốc độ từ chuỗi động cơ gắn vào: băng tải không vẽ động cơ giảm tốc gắn sẵn nữa, trục tuyến tính không vẽ servo gắn sẵn.' },
      { table: [
        ['Conveyor', '**Drive drum diameter** (mm; băng tải con lăn: đường kính con lăn chủ động)', 'v = n_ra · π · D / 60 (mm/s)'],
        ['Linear Axis', '**Travel per revolution** (mm: bước vít me 5, 10, 20 mm; trục đai: chu vi puly)', 'v = n_ra · bước / 60 (mm/s)'],
        ['Rotary Table', '**Table reduction ratio** (tỷ số truyền riêng của bàn: 1 = dẫn động trực tiếp; bàn cam, bàn trục vít 10…90)', 'ω = 6 · n_ra / i_bàn (°/s)'],
      ], head: ['Thiết bị', 'Tham số', 'Tốc độ'] },
      { p: 'Ví dụ: động cơ AC 0,75 kW 4 cực 50 Hz (1440 vòng/phút) + hộp số hành tinh 20:1 (cỡ 90, 2 cấp, hiệu suất 94 %) trên băng tải tang Ø100: n_ra = 1440 / 20 = 72 vòng/phút, v = 72 · π · 100 / 60 ≈ 377 mm/s; mô-men ra = 4,97 Nm · 20 · 0,94 ≈ 93,5 Nm. Đổi tỷ số thành 10:1 thì băng chạy 754 mm/s.' },
      { h: 'Những gì được mô phỏng' },
      { ul: [
        'Tốc độ: chính xác theo công thức trên, ở mọi bước mô phỏng; Line Logic Run / Stop, cảm biến, camera, encoder dùng tốc độ đó. Trục động cơ và trục hộp số quay đúng tốc độ thật, đồng bộ với thiết bị (trên khoảng 600 vòng/phút mắt thấy như đứng yên hay quay chậm ở 60 hình/giây: đó là thật).',
        'Gia tốc: vẫn là **Acceleration** của thiết bị (thay cho ram của biến tần); băng tải khởi động tức thì như trước.',
        'Mô-men: chỉ tính và báo (động cơ, từng hộp số, trục ra) kèm cảnh báo ⚠ khi vượt mô-men định mức của hộp số, tỷ số ngoài khoảng thường dùng, động cơ bước quá nhanh, servo quá tốc độ tối đa; không có mô hình tải, không có gì bị kẹt.',
        'Động cơ không kéo gì (đứng một mình, hay thiết bị có Drive "Speed set here") là mô hình tĩnh: trục không quay.',
      ] },
      { h: 'Qua API' },
      { p: '`sim.line.get(id).drive` (thiết bị: tỷ số, hiệu suất, tốc độ động cơ, tốc độ ra, mô-men, tốc độ thiết bị, cảnh báo; động cơ và hộp số: tốc độ, mô-men, thiết bị nó kéo); `sim.run.equipment().motors` và `.gearboxes` (tốc độ lúc này: 0 trước khi chạy và sau Reset); `sim.line.attach(id, { to, snap })` (snap mặc định true, false thì giữ nguyên chỗ); `sim.line.add({ preset: \'gbPl10\', on: motorId })` khớp trục. Xem [[api]].' },
    ],
  },
  {
    id: 'assembly', title: 'Assembly', modes: ['assembly'], summary: 'Chèn part và STEP, mate, Move/Rotate Component, cụm con, Exploded View, BOM, xuất STEP.',
    blocks: [
      { p: 'Bấm **Assembly** trên thanh trên cùng; viền khung nhìn đổi màu xanh lá. Assembly lắp các part của môi trường Part và file STEP bằng mate trên mặt B-rep thật.' },
      { h: 'Chèn part' },
      { ul: [
        '**Insert Components**: part đang mở trong môi trường Part, hoặc file `.part.json`, `.asm.json`, STEP (chọn nhiều file một lần). Kéo thả file vào vùng 3D thì file được chèn đúng chỗ thả. Panel **Component Library** bên phải liệt kê các part đã có để chèn thêm bản sao, và nhóm **My Components**.',
        'Part đầu tiên được cố định, như part đầu tiên của assembly SolidWorks. Lần chèn sau đặt cả cụm cạnh assembly.',
        'File STEP lắp ráp giữ cấu trúc: mỗi part ở đúng vị trí, tên, màu. Chèn vào assembly đã có component thì cả file thành một **sub-assembly** Rigid.',
      ] },
      { h: 'Mate' },
      { p: 'Bấm **Mate** (M), chọn mặt, mặt trụ (lấy trục), cạnh thẳng, cạnh tròn hay đỉnh trên hai part, chọn kiểu mate rồi ✓ OK (Enter). Bộ giải giải mọi mate cùng lúc; mate không thỏa được bị đánh đỏ, dấu (+) trên cây. Chi tiết từng kiểu: [[mates]].' },
      { h: 'Di chuyển' },
      { ul: [
        'Kéo một part: các part mate với nó đi theo; part cố định đứng yên.',
        '**Move Component**: Free Drag, Along Assembly XYZ, Along Entity, By Delta XYZ, To XYZ Position; tùy chọn **Collision Detection: Stop at collision**.',
        '**Rotate Component**: Free Drag, About Entity, By Delta XYZ. Góc lớn được xoay từng bước 45° để bánh răng, thanh răng, vít đi theo.',
        'Mate luôn được giữ: lệnh gõ số mà mate không cho thì không làm gì và báo; gặp giới hạn (Limit, Hinge) thì dừng tại giới hạn.',
      ] },
      { h: 'Cây, ẩn, khóa' },
      { ul: [
        'Mỗi dòng của **Assembly Tree**: (f) cố định hoặc đủ ràng buộc, (-) còn bậc tự do, (+) mate mâu thuẫn, (s) bị Suppress. Con mắt: **Hide Component** / **Show Component**; ổ khóa: Fix/Float. Số trên dòng mở danh sách mate của component (View Mates).',
        'Chuột phải: **Suppress** / **Unsuppress**, **Hide Component**, **Fix** / **Float**, **Show Coordinate System**; chuột phải chỗ trống: **Fix All Components**, **Float All Components**.',
      ] },
      { h: 'Cụm con (sub-assembly)' },
      { p: 'Một cụm con **Rigid** đi như một khối; **Flexible** cho các part của nó chuyển động theo mate riêng. Chuột phải: **Make Sub-assembly Rigid/Flexible**, **Dissolve Sub-assembly**, **Form New Sub-assembly**, Fix/Float, Suppress. Mate giữa hai part của một cụm Rigid tự chuyển cụm sang Flexible. Hai bản của một file là `tên<1>`, `tên<2>`.' },
      { h: 'Công cụ Assembly' },
      { table: [
        ['**Component Pattern**', 'Linear (theo cạnh, trục, pháp tuyến mặt; khoảng cách, số bản), Circular (quanh trục), **Mirror Components** (qua mặt phẳng; **Create opposite-hand version** tạo part đối xứng). Tùy chọn giữ bản sao với chi tiết gốc bằng mate Lock.'],
        ['**Measure**', 'Đo khoảng cách nhỏ nhất, khoảng cách tâm, dX/dY/dZ, góc, bán kính, đường kính, chiều dài cạnh, diện tích mặt. Xem [[measure]].'],
        ['**Interference Detection**', 'Liệt kê các cặp part có khối giao nhau và thể tích giao (mm³), tô đỏ phần giao. Mặt chạm nhau không tính.'],
        ['**Exploded View**', 'Explode Step: chọn component, hướng X/Y/Z, khoảng cách, **Add Step**. Explode / Collapse. Chỉ hình vẽ dịch, mate và vị trí không đổi.'],
        ['**Bill of Materials**', 'Parts only, Top-level only, Indented; **Export CSV**.'],
        ['**Positions**', 'Lưu vị trí cơ cấu đang đứng với một tên (như Mate Controller), Go để quay lại.'],
      ], head: ['Lệnh', 'Làm gì'] },
      { h: 'Lưu và chuyển tiếp' },
      { ul: [
        '**Save** ghi `.asm.json`; **Export STEP** ghi cả assembly thành một file STEP có cấu trúc lắp ráp (cụm con thành assembly lồng nhau).',
        '**Save to Library** lưu thành linh kiện trong My Components (xem [[library]]).',
        '**Add Motion** mở assembly trong môi trường Library để gán chuyển động cho các bậc tự do còn trống.',
        'Chọn một part, **Edit Part** trên panel của nó mở part trong môi trường Part; **Back** đặt lại.',
      ] },
    ],
  },
  {
    id: 'mates', title: 'Mates reference', modes: ['mate'], summary: 'Từng kiểu mate: chọn gì, làm gì. Standard, Advanced, Mechanical.',
    blocks: [
      { p: 'Mở **Mate** (M hoặc chuột phải › **Mate…**). Mate tiêu chuẩn: chọn hai thực thể trên hai part, app gợi ý kiểu phù hợp (Coincident cho hai mặt, Concentric cho hai trục). Mate nâng cao và cơ khí: chọn kiểu trước trong tab **Advanced** hoặc **Mechanical**, rồi điền từng ô chọn. Lựa chọn đầu tiên là part di chuyển. **Aligned / Anti-Aligned** đổi chiều; ✓ OK (Enter) hoặc ✕ Cancel (Esc). Bấm lại một lựa chọn để bỏ nó. F1 trong Mate PropertyManager mở chủ đề này.' },
      { p: 'Bậc tự do (DOF, degrees of freedom): mỗi part tự do có 6 bậc (3 tịnh tiến, 3 quay); mỗi mate lấy bớt một số bậc. Trong Assembly và Library, cây ghi (-) khi part còn bậc tự do (di chuột để xem còn mấy), (f) khi đã xác định hoàn toàn, (+) khi thừa ràng buộc; mũi tên DOF trên part đang chọn chỉ các hướng nó còn chuyển động được.' },
      { p: 'Chọn được: mặt phẳng (là mặt), mặt trụ hoặc mặt côn (là trục của nó), cạnh thẳng (trục dọc theo cạnh), cạnh tròn (trục qua tâm), đỉnh (đầu cạnh thẳng, khi đang tạo mate).' },
      { h: 'Standard Mates' },
      { table: [
        ['**Coincident**', 'Hai mặt, hai trục, mặt và trục, hay đỉnh', 'Đặt hai mặt trên cùng một mặt phẳng (mặt đối mặt: Anti-Aligned; cùng hướng: Aligned), hai trục trên cùng một đường, vành tròn lên vành tròn.'],
        ['**Parallel**', 'Mặt/trục', 'Giữ song song.'],
        ['**Perpendicular**', 'Mặt/trục', 'Giữ vuông góc 90°.'],
        ['**Concentric**', 'Hai trục (mặt trụ, cạnh tròn)', 'Hai trục trên cùng một đường.'],
        ['**Distance**', 'Hai mặt song song, hai trục, trục và mặt, đỉnh', 'Giữ khoảng cách (mm). **Flip dimension** đưa sang phía kia.'],
        ['**Angle**', 'Hai mặt hoặc hai trục', 'Giữ góc (0–180°).'],
        ['**Lock**', 'Hai thực thể bất kỳ', 'Khóa vị trí và hướng của part này với part kia.'],
        ['**Tangent**', 'Mặt trụ và mặt phẳng, hoặc hai mặt trụ', 'Tiếp xúc (hai trụ: Aligned là ngoài, Anti-Aligned là trong).'],
      ], head: ['Mate', 'Chọn', 'Làm gì'] },
      { h: 'Advanced Mates' },
      { table: [
        ['**Profile Center**', 'Hai mặt phẳng', 'Hai mặt áp vào nhau và tâm thẳng hàng; có khoảng lệch.'],
        ['**Symmetric**', 'Hai mặt (hoặc hai trục) và **Symmetry Plane**', 'Hai thực thể đối xứng qua mặt phẳng.'],
        ['**Width**', 'Hai mặt **Width selections** (cùng part) và hai mặt **Tab selections** (part khác)', 'Đặt tab ở giữa hai mặt.'],
        ['**Linear/Linear Coupler**', 'Mặt/trục part đi theo, mặt/trục part dẫn', 'Part này đi theo tỉ lệ (Ratio) quãng đi của part kia.'],
        ['**Limit Distance**', 'Hai mặt phẳng', 'Khoảng cách thay đổi trong [min, max].'],
        ['**Limit Angle**', 'Hai mặt hoặc trục', 'Góc thay đổi trong [min, max].'],
        ['**Path Mate**', '–', 'Chưa có ở đây (app không có đường path để chọn).'],
      ], head: ['Mate', 'Chọn', 'Làm gì'] },
      { h: 'Mechanical Mates' },
      { table: [
        ['**Hinge**', 'Hai trục (**Concentric Selections**) và hai mặt (**Coincident Selections**)', 'Concentric + Coincident trong một mate: chỉ còn quay quanh trục; tùy chọn giới hạn góc.'],
        ['**Slot**', 'Chốt (trục) và một mặt của rãnh thẳng hai đầu tròn', 'Free, Center in slot, Distance along slot, Percent along slot.'],
        ['**Gear**', 'Mặt trụ hoặc cạnh tròn của hai bánh', 'Quay theo tỉ số (mặc định là hai đường kính), ngược chiều; Reverse cho cùng chiều.'],
        ['**Rack Pinion**', 'Cạnh thẳng của thanh răng, mặt trụ của bánh răng', 'Một vòng bánh răng đi π × đường kính vòng chia.'],
        ['**Screw**', 'Trục của đai ốc (di chuyển) và trục vít', 'Mỗi vòng quay đi một bước (Distance/revolution).'],
      ], head: ['Mate', 'Chọn', 'Làm gì'] },
      { h: 'Xóa mate' },
      { p: 'Nút × trên dòng mate (hoặc `sim.mates.remove`) xóa mate; các part đứng yên tại chỗ. Part chỉ đi theo part kia vì mate này (Layout: OK của mate đã đặt Moves with) thôi đi theo nó; còn mate khác nối nó với cùng thiết bị đó thì nó vẫn đi theo. Một bước Undo.' },
      { h: 'Bậc tự do' },
      { p: 'Mỗi mate khóa một số bậc tự do (Gear, Rack Pinion lấy 1, Hinge 5, Slot 3, Screw 5; Limit không lấy bậc nào). Khi các mate lấy hết 6 bậc, part là fully defined (f). Mate làm thừa ràng buộc được đánh đỏ, các mate cũ được giữ. Bậc tự do còn trống được gán chuyển động trong [[library]].' },
    ],
  },
  {
    id: 'measure', title: 'Measure (đo)', modes: ['measure'], summary: 'Measure: đo khoảng cách, góc, bán kính, chiều dài, diện tích giữa mặt, cạnh, đỉnh và gốc tọa độ.',
    blocks: [
      { p: 'Lệnh **Measure** giống công cụ Measure của SolidWorks: bấm vào mặt, cạnh, đỉnh trong vùng 3D để biết kích thước của nó, hoặc khoảng cách và góc giữa hai thực thể. Có trong Layout, Assembly và Library (nút **Measure** ở nhóm **Evaluate** trên ribbon). Đo không làm thay đổi bản thiết kế và không thêm bước Undo.' },
      { h: 'Cách đo' },
      { ol: [
        'Bấm **Measure**. PropertyManager **Measure** mở bên trái; dòng nhắc dưới vùng 3D ghi “Measure · click faces, edges or vertices”.',
        'Rê chuột: thực thể dưới con trỏ sáng màu cam. Đỉnh (đầu cạnh thẳng) trong vài pixel được ưu tiên hơn cạnh, cạnh hơn mặt.',
        'Bấm thực thể thứ nhất (tô xanh dương): mục **Results** hiện thông tin của nó.',
        'Bấm thực thể thứ hai (tô hồng): **Results** hiện khoảng cách và góc giữa hai thực thể; vùng 3D vẽ đường đo màu cam và nhãn giá trị.',
        'Bấm lại một thực thể đã chọn để bỏ nó; bấm thực thể thứ ba thì bắt đầu phép đo mới. **Clear Selections** xóa hết; nút × trên từng dòng bỏ một lựa chọn.',
        'Đo tới gốc tọa độ của một component: chọn nó ở ô **Origin of** rồi bấm **Add Origin**.',
        '**✓ Close** hoặc phím **Esc** để đóng.',
      ] },
      { h: 'Một thực thể' },
      { table: [
        ['Đỉnh, gốc tọa độ', 'Tọa độ X, Y, Z (mm); gốc tọa độ kèm góc xoay.'],
        ['Cạnh thẳng', '**Length**, điểm đầu **Start**, điểm cuối **End**.'],
        ['Cạnh tròn', '**Radius**, **Diameter**, **Center**, **Circumference** (cung: **Arc length**).'],
        ['Mặt phẳng', '**Area** (mm²), **Normal** (pháp tuyến), **Center** (tâm khối lượng của mặt).'],
        ['Mặt trụ', '**Radius**, **Diameter**, **Axis**, **Length** (dọc trục), **Area**.'],
      ], head: ['Chọn', 'Kết quả'] },
      { h: 'Hai thực thể' },
      { table: [
        ['**Distance**', 'Khoảng cách nhỏ nhất giữa hai thực thể (đường màu cam). Với mặt trụ và cạnh tròn, giá trị tính trên bề mặt thật, không phải lưới tam giác.'],
        ['**Center Distance**', 'Khoảng cách giữa hai tâm (đường nét đứt): tâm mặt phẳng, trung điểm cạnh thẳng, tâm cạnh tròn, tâm trục của mặt trụ, đỉnh.'],
        ['**Normal Distance**', 'Khoảng cách vuông góc, khi có: hai mặt song song; mặt và đỉnh; mặt và trục song song với nó; hai trục song song; trục và đỉnh.'],
        ['**Angle**', 'Góc giữa hai mặt phẳng, hai cạnh hoặc trục (0–90°); giữa mặt và cạnh/trục là góc giữa đường thẳng và mặt phẳng.'],
        ['**dX**, **dY**, **dZ**', 'Hiệu tọa độ từ tâm thực thể thứ nhất tới tâm thực thể thứ hai, theo trục của assembly (Z hướng lên).'],
      ], head: ['Kết quả', 'Nghĩa'] },
      { h: 'Options' },
      { ul: [
        '**Show XYZ**: vẽ dX, dY, dZ thành ba đoạn đỏ, xanh lá, xanh dương.',
        '**Decimal places**: số chữ số thập phân (mặc định 3).',
      ] },
      { note: 'Kết quả tự cập nhật khi part di chuyển: trong lúc chạy mô phỏng (đo khoảng cách camera tới sản phẩm đang chạy), sau Undo, sau khi part được dựng lại. Mở một lệnh khác (Mate, Interference Detection, Component Pattern, Move Component...) thì Measure tự đóng. Với file STEP và part từ môi trường Part, giá trị là giá trị B-rep chính xác; thiết bị trong Layout được đo trên lưới của nó.' },
      { h: 'Dùng bằng API' },
      { code: "const a = sim.mates.features(p1.id, { kind: 'plane', normal: [0, 0, 1], limit: 1 })[0];\nconst b = sim.mates.features(p2.id, { kind: 'plane', normal: [0, 0, -1], limit: 1 })[0];\nsim.measure.between({ a, b });   // → { distance, center, normal, angle, delta: [dX, dY, dZ], points, a, b }\nsim.measure.entity(sim.mates.features(p1.id, { entity: 'cylinder', limit: 1 })[0]).diameter;\nsim.measure.between({ a: { item: cam.id, origin: true }, b: { item: box.id, face: 'top' } }).normal;" },
    ],
  },
  {
    id: 'part', title: 'Part', modes: ['part'], summary: 'Môi trường Part: feature dựng khối, mở, lưu, xuất STEP.',
    blocks: [
      { p: 'Nút **Part** (trong Layout) mở môi trường dựng chi tiết như file part của SolidWorks; **Back to Line** trở về. Bên trái là **FeatureManager** và **PropertyManager** (hai tab nhỏ phía trên). CommandManager có tab **Features** và **Sketch**.' },
      { h: 'Quy trình' },
      { ol: [
        'Chọn **Top Plane (XY)**, **Front Plane (XZ)** hoặc **Right Plane (YZ)** trong cây hay trong khung nhìn (hoặc một mặt phẳng của khối), bấm **Sketch** (hoặc nhấp đúp mặt phẳng). Xem [[sketch]].',
        'Vẽ biên dạng kín, thêm ràng buộc và kích thước cho tới khi sketch thành màu đen (Fully Defined), **Exit Sketch**.',
        'Bấm **Extruded Boss/Base** hoặc **Revolved Boss/Base**, chỉnh thông số trong PropertyManager (xem trước ngay), ✓ (Enter).',
        'Thêm **Extruded Cut**, **Fillet**, **Hole Wizard**... Nhấp đúp một feature trong cây để sửa.',
      ] },
      { h: 'Features' },
      { table: [
        ['**Extruded Boss/Base**', 'Kéo biên dạng kín thành khối. End Condition: Blind, Through All (một hoặc hai phía), Up To Face, Mid Plane.'],
        ['**Extruded Cut**', 'Cắt vật liệu theo biên dạng; mặc định đi vào trong vật liệu, tick Reverse Direction để đổi chiều.'],
        ['**Revolved Boss/Base**, **Revolved Cut**', 'Quay biên dạng quanh một trục (góc trên 0°). Báo khi biên dạng cắt qua trục.'],
        ['**Fillet**', 'Bo tròn cạnh hoặc mặt đã chọn (bán kính).'],
        ['**Chamfer**', 'Vát cạnh (một hoặc hai khoảng cách).'],
        ['**Hole Wizard**', 'Hole, Counterbore, Countersink; Blind (độ sâu, góc mũi khoan, 0 là đáy phẳng) hoặc Through All. Bấm mặt phẳng để đặt lỗ.'],
        ['**Linear Pattern**', 'Chép feature (hoặc cả khối) theo một hoặc hai hướng.'],
        ['**Circular Pattern**', 'Chép quanh một trục, chia đều hoặc theo góc. Tối đa 100 bản.'],
        ['**Mirror**', 'Chép đối xứng qua mặt phẳng gốc hoặc một mặt phẳng của khối.'],
      ], head: ['Lệnh', 'Làm gì'] },
      { p: 'Ô chọn đang viền cam nhận mặt hoặc cạnh bấm trong khung nhìn. Feature lỗi tô đỏ trên cây (rê chuột để xem lý do); dấu ⚠ là mặt/cạnh tham chiếu đã dời chỗ. Xóa một sketch mà feature khác đang dùng thì app hỏi có xóa luôn không.' },
      { h: 'File' },
      { ul: [
        '**New Part** bắt đầu part mới. **Save Part** lưu `.part.json`; **Open** mở `.part.json` hoặc STEP (thành khối nhập vào, có thể thêm feature lên trên); **Export STEP** xuất khối.',
        'Ba mặt phẳng gốc ẩn hiện được: con mắt trong FeatureManager, chuột phải **Hide**/**Show**, hoặc **Hide/Show Planes** trên thanh xem nổi.',
        'Part đang mở tự lưu trong trình duyệt. Để dùng part trong Assembly: **Insert Components** › Insert part đang mở (xem [[assembly]]).',
      ] },
    ],
  },
  {
    id: 'sketch', title: 'Sketch 2D', modes: ['sketch'], summary: 'Công cụ vẽ, bắt điểm, ràng buộc (relations), kích thước, trạng thái sketch.',
    blocks: [
      { h: 'Công cụ vẽ' },
      { table: [
        ['**Line** (L)', 'Bấm điểm đầu rồi từng điểm tiếp; Esc, nhấp đúp hoặc bấm vào điểm có sẵn để kết thúc chuỗi.'],
        ['**Corner Rectangle** (R)', 'Bấm hai góc đối diện.'],
        ['**Straight Slot**', 'Bấm hai tâm cung, rồi một điểm bên cạnh cho bề rộng.'],
        ['**Circle** (C)', 'Bấm tâm, rồi một điểm trên vành.'],
        ['**3 Point Arc** (A)', 'Bấm hai đầu, rồi một điểm trên cung.'],
        ['**Point**', 'Bấm để đặt điểm.'],
        ['**Trim Entities** (T)', 'Bấm đoạn cần bỏ, tới các giao điểm gần nhất.'],
        ['**Convert Entities**', 'Bấm cạnh của khối (hoặc một mặt để lấy mọi cạnh của nó) để chiếu vào sketch; nét chiếu được Fix.'],
        ['**Construction Geometry**', 'Đổi nét đang chọn thành nét dựng (hoặc ngược lại); không chọn gì thì nét mới vẽ là nét dựng.'],
        ['**Smart Dimension** (D)', 'Bấm một hoặc hai đối tượng, rồi bấm chỗ đặt kích thước và gõ giá trị.'],
        ['**Select** (S, Esc)', 'Chọn và kéo nét; Ctrl+click để chọn thêm.'],
      ], head: ['Công cụ', 'Cách dùng'] },
      { p: 'Bấm một công cụ vẽ khi chưa có sketch thì app hỏi mặt phẳng rồi mở sketch với đúng công cụ đó. Mở sketch thì view tự quay **Normal To** (N).' },
      { h: 'Bắt điểm (inference)' },
      { p: 'Con trỏ tự bắt đầu mút, tâm, giao điểm, trung điểm, góc phần tư của đường tròn hay cung, điểm trên nét và trục, và các cạnh của khối nằm trên mặt sketch. Bấm xong thì ràng buộc tương ứng được thêm. Đường gióng nét đứt hiện khi thẳng hàng với điểm có sẵn. Giữ Shift để tắt bắt điểm và lưới. Line gần ngang/dọc (dưới 3°) tự thành Horizontal/Vertical.' },
      { h: 'Add Relations' },
      { p: 'Chọn một hay nhiều nét (Ctrl+click), panel **Properties** hiện **Selected Entities**, **Existing Relations** (bấm × để xóa) và **Add Relations** với mọi ràng buộc hợp lệ: Coincident, Horizontal, Vertical, Parallel, Perpendicular, Collinear, Tangent, Equal, Concentric, Coradial, Symmetric (cần một centerline), Midpoint, Fix; tùy chọn **For construction**. Ràng buộc làm sketch over-defined bị từ chối kèm lý do.' },
      { h: 'Kích thước và hộp Modify' },
      { p: 'Đặt kích thước xong, hoặc nhấp đúp nhãn kích thước, thì hiện hộp **Modify**: ✓ (Enter), ✕ (Esc), Rebuild, Reverse, ô giá trị nhận phép tính (`10+2.5`, `(40-4)/2`) và đơn vị `mm`, `cm`, `in`. Mũi tên, phím lên xuống và lăn chuột tăng giảm 1 (Shift: 0,1). Góc hiện là góc của khoảng mà nhãn nằm trong. Hộp đóng (như OK, nhưng bỏ giá trị gõ mà chưa Rebuild) khi một lệnh khác làm đổi part, ví dụ lệnh của agent qua API: giá trị đã Rebuild giữ thành bước Undo riêng.' },
      { h: 'Trạng thái' },
      { table: [
        ['Xanh dương', '**Under Defined**: còn bậc tự do (số bậc ghi trên panel và thanh trạng thái).'],
        ['Đen (trắng ở giao diện tối)', '**Fully Defined**: mọi nét cố định về kích thước và vị trí.'],
        ['Đỏ', '**Over Defined**: ràng buộc xung đột; xóa bớt một cái.'],
      ], head: ['Màu', 'Ý nghĩa'] },
      { p: '**Exit Sketch** (Enter, hoặc ✓ ở góc trên phải) đóng sketch và dựng lại part. Tiếp theo: [[part]].' },
    ],
  },
  {
    id: 'motion', title: 'Mô phỏng', modes: [], summary: 'Motion Study: Play, Pause, Step, Reset, tốc độ, chuyển động trên bậc tự do.',
    blocks: [
      { p: 'Thanh **Motion Study** nằm dưới vùng 3D (ẩn trong Assembly và Part, nơi chưa có chuyển động).' },
      { table: [
        ['**Play** / **Pause**', 'Space', 'Chạy hoặc tạm dừng. Lần Play đầu tiên giữ lại bản thiết kế để Reset trả về đúng như cũ.'],
        ['**Step**', '.', 'Tiến 0,1 s rồi dừng.'],
        ['**Reset**', 'Home', 'Dừng và đưa mọi thứ về vị trí trước khi chạy; sản phẩm do bộ cấp tạo ra biến mất.'],
        ['**Speed**', '', 'Tốc độ phát: 0.25×, 0.5×, 1×, 2×, 4×.'],
        ['**Record**', '', 'Quay video vùng 3D (xem [[record]]).'],
      ], head: ['Nút', 'Phím', 'Làm gì'] },
      { p: 'Ô thời gian ghi số giây và trạng thái (Ready, Running, Paused). Trong lúc chạy vẫn xoay, zoom được khung nhìn, nhưng không sửa được bản thiết kế: bấm **Reset** trước.' },
      { h: 'Chuyển động trong Layout' },
      { ul: [
        'Băng tải chở sản phẩm theo **Belt speed** và **Direction**; ở cuối băng sản phẩm dừng lại, quay về đầu, hoặc bị bỏ đi, hay sang băng tải hoặc bàn xoay kế tiếp. **Feed one product every** cấp sản phẩm định kỳ.',
        'Bàn xoay: chia độ (Indexing), quay liên tục, lắc giữa hai góc; có thể dỡ sản phẩm sau một góc.',
        'Trục linear: qua lại A ↔ B, một lần A → B; tốc độ, gia tốc, thời gian dừng.',
        'Linh kiện thư viện chạy chuyển động của nó; thiết bị gắn trên phần chuyển động đi theo.',
        'Cảm biến (Photo Eye, tiệm cận, siêu âm, laser, encoder...), luật **Line Logic**, camera chụp khi có trigger, sản phẩm NG và Reject Pusher, bảng **Statistics**: xem [[automation]] và [[sensors]].',
      ] },
      { h: 'Chuyển động trên bậc tự do (Library)' },
      { p: 'Trong môi trường Library, chọn một part còn bậc tự do và bấm **Add motion** cạnh bậc đó: tuyến tính (Back and forth A ↔ B, Once from A → B, Stay at A) hay quay (Swing between angles A ↔ B, Once, Continuous, Indexing, Stay at A), với giới hạn, tốc độ, gia tốc, dừng, trễ. Mate Gear, Rack Pinion, Screw, Coupler kéo các part khác theo. Chuyển động mà một mate mới đã khóa được đánh đỏ và Play bỏ qua nó.' },
    ],
  },
  {
    id: 'automation', title: 'Cảm biến, logic và kiểm tra', modes: ['logic'], summary: 'Cảm biến (Photo Eye và 13 loại khác), Line Logic (IF-THEN), camera kiểm tra khi trigger, sản phẩm NG, Reject Pusher, Statistics và nhật ký sự kiện.',
    blocks: [
      { p: 'Biến dây chuyền từ các chuyển động chạy theo giờ thành một trạm máy thật: cảm biến thấy sản phẩm tới, luật dừng băng tải hay kích camera, camera xem sản phẩm có nằm trọn trong vùng nhìn và rõ nét không, sản phẩm lỗi (NG) bị đẩy ra, và bảng số liệu cho biết năng suất, thời gian chu kỳ. Tất cả chạy trong vòng mô phỏng, lưu trong file `.json` của dây chuyền, Undo/Redo được, **Reset** xóa trạng thái nhưng giữ các luật.' },
      { h: 'Cảm biến (Sensor)' },
      { ul: [
        'Trong **Component Library**, nhóm **Sensors and Actuators**, kéo **Photo Eye** thả lên mặt băng tải: chùm tia mặc định nằm ngang băng (trục Y của nó), dài 400 mm, cao 40 mm trên mặt băng.',
        'Tham số: **Beam length**, **Beam direction** (Across (local Y) / Along (local X)), **Beam height**, **Show beam**. Dời bằng X/Y/Z trong Properties như mọi thiết bị.',
        'Khi chạy: cảm biến ON khi thân một sản phẩm cắt chùm tia (tính hình học, hộp hay trụ), tia chuyển đỏ; OFF khi tia trống lại, tia xanh. Mỗi lần ON được đếm; dòng trạng thái trong Properties ghi **Beam ON / OFF** và **Count**. Sản phẩm nhỏ trên băng rất nhanh đi qua tia giữa hai bước mô phỏng vẫn được đếm (tia được thử trên cả quãng di chuyển), với cặp ON/OFF ở cùng bước.',
        'Mỗi cạnh lên/xuống là một sự kiện `sensor` (thời điểm, sản phẩm, thời gian bị che).',
        'Photo Eye là một trong 14 loại cảm biến (**Sensor type**): quang thu phát, khuếch tán, sợi quang, chữ U, màu, tiệm cận điện cảm và điện dung, siêu âm, laser, light curtain, encoder, cảm biến xi lanh, công tắc hành trình. Từng loại phát hiện gì và đặt ra sao: xem [[sensors]].',
        'Mọi loại cảm biến cho tín hiệu ON / OFF giống nhau, nên luật **When** dùng được cho tất cả; NO / NC, On-delay, Off-delay áp dụng sau khi phát hiện (mục **Output** trong Properties).',
        'Cảm biến đo (siêu âm, laser, light curtain, encoder) còn có giá trị (mm, xung): Properties, Statistics, `sim.run.sensor(id)`.',
      ] },
      { h: 'Line Logic: luật IF-THEN' },
      { p: 'Bấm **Line Logic** trên thanh Motion Study để mở bảng luật (bấm lại, **Close** hoặc Esc để đóng). **+ Add Rule** thêm một luật; mỗi luật có ô bật/tắt, tên, **When** (điều kiện), **Delay** và danh sách hành động **Then** chạy theo thứ tự. **+ Add Action** thêm hành động, nút × xóa, ↑ đổi thứ tự; **Delete Rule** xóa luật.' },
      { table: [
        ['**Sensor**', 'Cảm biến (Photo Eye hay loại khác) turns ON / turns OFF; có thể chỉ cho sản phẩm đã được camera đánh giá NG hoặc OK (theo dõi NG như PLC; encoder và cảm biến xi lanh không thấy sản phẩm nên điều kiện này không bao giờ đúng).'],
        ['**Camera result**', 'Camera vừa chụp và thấy sản phẩm nguyên vẹn, rõ nét là NG (hay OK).'],
        ['**Timer**', 'Mỗi N giây (lần đầu ở start + N).'],
        ['**Simulation start**', 'Một lần khi bắt đầu chạy.'],
      ], head: ['When', 'Khi nào'] },
      { table: [
        ['**Conveyor Run / Stop**', 'Chạy hoặc dừng băng tải (bộ cấp sản phẩm cũng dừng theo).'],
        ['**Linear axis Go to A / B**', 'Trục linear về vị trí A hay B theo tốc độ, gia tốc của nó. **Motion type** phải là **Triggered**.'],
        ['**Rotary table Index**', 'Bàn xoay quay một góc chia độ; lệnh tới khi đang quay thì chờ tới lượt. **Motion type** phải là **Triggered**.'],
        ['**Camera Trigger**', 'Camera chụp (kiểm tra). **Trigger** của camera là **By Line Logic** (hoặc Every period).'],
        ['**Pusher Fire**', 'Reject Pusher đẩy ra.'],
        ['**Wait**', 'Chờ vài giây trước hành động sau.'],
      ], head: ['Then', 'Làm gì'] },
      { ul: [
        'Ví dụ: When Photo Eye 1 turns ON → Then Stop Infeed Conveyor, Wait 2 s, Run Infeed Conveyor: sản phẩm dừng với mặt trước ngay tại tia, băng đứng yên 2 giây rồi chạy tiếp.',
        'Luật tham chiếu thiết bị đã bị xóa hiện đỏ (⛔) và bị bỏ qua khi chạy; cảnh báo cam (⚠) là hành động không có tác dụng, ví dụ trục chưa ở chế độ Triggered.',
        'Khi đang chạy các ô bị khóa và mỗi luật ghi số lần đã kích hoạt; mỗi lần kích hoạt là một sự kiện `rule`. Số này (`fired` trong API) đếm lúc điều kiện xảy ra: hành động sau **Delay** hay **Wait** có thể chưa chạy, nên muốn biết hành động đã xong thì xem thiết bị (`sim.run.equipment()`) hay sự kiện của nó (`reject`, `inspect`...).',
        'Thiết bị không do luật điều khiển vẫn chạy theo chuyển động của nó như trước; dây chuyền cũ không có luật chạy y hệt.',
      ] },
      { h: 'Line Logic hay Program?' },
      { p: 'Line Logic là luật sự kiện: "khi cảm biến ON thì dừng băng, chờ 2 s, chạy lại", hợp với một trạm đơn giản. Một chu trình máy nhiều bước (chờ sản phẩm → kẹp → nâng → di chuyển → nhả → về), nhiều cơ cấu chờ nhau, watchdog và bảng vận hành Start / Stop / Reset thì dùng **Program** (Sequence / SFC): xem [[program]]. Cả hai chạy cùng lúc được: luật trước, Sequence sau.' },
      { h: 'Camera kiểm tra khi có trigger' },
      { ul: [
        'Chọn camera, mục **Inspection**: **Trigger** = Off (no inspection), **Every period** (mỗi **Trigger every** giây) hoặc **By Line Logic**; **Depth of field** (mm).',
        'Mỗi lần chụp: sản phẩm nào có toàn bộ thân nằm trong khung nhìn ở khoảng cách làm việc (phép chiếu phối cảnh) là "whole", lọt một phần là "partly" (ảnh hỏng); rõ nét khi mặt trên cách ống kính trong khoảng Working distance ± Depth of field / 2.',
        'Kết quả: NG nếu có sản phẩm thấy trọn, rõ nét mà là NG; OK nếu tất cả là OK; none nếu không thấy trọn sản phẩm nào. Vùng nhìn chớp xanh (OK), đỏ (NG) hay cam (none) trong 0,2 s.',
        '**View Through Camera** (nút trong Properties của camera, hoặc chuột phải › View Through Camera): khung nhìn 3D nhìn ra từ camera, dọc trục của nó, góc nhìn khớp chiều cao vùng nhìn. Khi đang chạy, khung nhìn đi theo camera (trên trục chuyển động); phím F, 1–4 hay **Zoom to Fit** trở lại bình thường.',
      ] },
      { p: '**Camera line-scan** (Camera type = Line-scan camera) không chụp cả khung hình: nó quét một đường ngang và ghép ảnh khi sản phẩm đi qua. **Trigger** = **Each product that passes**: mỗi sản phẩm đi hết qua đường quét được chụp một lần, kết quả có ngay khi mép sau của nó rời đường quét (sự kiện `inspect` có `scan: true`, số dòng `lines` và tỉ lệ pixel `aspect`). **By Line Logic**: hành động Camera Trigger (hay `sim.run.trigger`) "nạp" camera, sản phẩm kế tiếp tới đường quét được chụp. Luật **Camera result** dùng được như với camera thường. Chi tiết: [[vision]].' },
      { h: 'Sản phẩm NG và Reject Pusher' },
      { ul: [
        'Bộ cấp của băng tải: **Every N-th product is NG** (0 = tất cả tốt; 3 = cứ sản phẩm thứ 3, 6, 9... là NG), lặp lại đúng như nhau mỗi lần chạy. Sản phẩm NG có nhãn đỏ trên nắp và cạnh. Sản phẩm đặt tay có **Quality** = Good (OK) / Defective (NG).',
        '**Reject Pusher**: xi lanh khí nén với tấm đẩy, đẩy theo trục +Y của nó. Đặt cạnh băng tải với mặt tấm đẩy ở mép băng (ví dụ trên băng rộng 300 mm: Y = −150); bấm nó trong Component Library khi đang chọn băng tải thì nó tự đứng ở đó. Sản phẩm chỉ rời băng khi hết hành trình tâm của nó ra quá mép băng; nếu không nó nằm lại trên băng. Tham số **Stroke**, Speed, Dwell at full stroke, kích thước tấm đẩy, và Paddle above origin khi nó đứng trên sàn.',
        'Khi bắn (hành động Pusher Fire): tấm đẩy chạy ra, sản phẩm trước nó bị đẩy ngang; hết hành trình, sản phẩm sang băng tải hay bàn xoay ở phía đó, hoặc ra khỏi hệ (thùng loại). Sự kiện `reject`. Bắn khi không có gì phía trước: không sao cả.',
        'Trạm loại NG điển hình: Photo Eye ON → Camera Trigger; Camera result NG → Delay (quãng đường tới pusher / tốc độ băng) → Pusher Fire. Hoặc đặt cảm biến thứ hai ngay trước pusher với luật "turns ON, product inspected NG → Pusher Fire".',
      ] },
      { h: 'Statistics và nhật ký sự kiện' },
      { ul: [
        'Bấm **Statistics** trên thanh Motion Study: thời gian chạy, sản phẩm đã cấp (OK / NG), đang trong dây chuyền, đã chuyển tiếp, rời dây chuyền ở cuối băng hay bàn xoay, bị loại; năng suất ở dòng **Throughput** (leaving the line), tính bằng sản phẩm/phút rời dây chuyền; bảng **Sensors**: trạng thái, số đếm, cột **Cycle time** (thời gian chu kỳ: khoảng cách trung bình giữa hai sản phẩm) và cột **Value** (giá trị đo của cảm biến đo); mỗi camera: số lần chụp, whole, partly, missed, OK, NG; pusher; số lần mỗi luật kích hoạt.',
        'Bảng cập nhật vài lần mỗi giây khi chạy (không vẽ thêm khung 3D). **Reset** xóa số liệu.',
        '**Event Log**: mỗi sự kiện một dòng (thời gian, loại, thiết bị, sản phẩm, chi tiết), mới nhất ở cuối, hiện 2000 dòng cuối. **Export CSV** lưu toàn bộ nhật ký thành file `.csv` với cột `t,kind,item,product,from,to,state,result,detail`.',
      ] },
      { h: 'Qua API' },
      { p: '`sim.line.add({ preset: \'eye\' })`, `sim.line.add({ preset: \'pusher\' })`; `sim.logic.add / list / get / update (enabled) / remove / check / schema`; `sim.run.equipment()` (trạng thái lúc này: sensors, photoEyes, pushers, cameras, inspections), `sim.run.sensor(id)` (một cảm biến: ON / OFF, giá trị đo), `sim.run.inspect(id)`, `sim.run.trigger(id)`, `sim.run.fire(id)`, `sim.run.stats()` (số đếm từ lúc bắt đầu chạy), `sim.run.events({ kind })`, `sim.run.exportCsv()`; `sim.view.throughCamera(id)`; `sim.app.on(\'event\', fn)`. Xem [[api]].' },
    ],
  },
  {
    id: 'sensors', title: 'Các loại cảm biến', modes: [], summary: 'Quang (thu phát, phản xạ gương, khuếch tán BGS, sợi quang, chữ U, màu), tiệm cận điện cảm / điện dung, siêu âm, laser, màn sáng, encoder, cảm biến xi lanh, công tắc hành trình.',
    blocks: [
      { p: 'Một thiết bị **Sensor** có 14 loại (**Sensor type** trong Properties), theo các họ cảm biến công nghiệp thật (Keyence, Sick, Omron, Banner, IFM, Pepperl+Fuchs, Balluff...). Trong **Component Library**, nhóm **Sensors and Actuators**, các preset chia theo nhóm con **Photoelectric**, **Proximity**, **Distance and Measuring**, **Position and Motion** (Reject Pusher ở **Actuators**). Đổi loại thì mô hình đổi theo, các giá trị khác được giữ (Ctrl+Z lấy lại); mỗi loại chỉ hiện trường của nó.' },
      { table: [
        ['**Photoelectric, retro-reflective (reflector)**', 'Sản phẩm cắt chùm tia giữa đầu phát và gương phản xạ (preset Photo Eye).', 'Beam length, Beam height'],
        ['**Photoelectric, through-beam (emitter + receiver)**', 'Sản phẩm cắt chùm tia giữa đầu phát và đầu thu riêng; tầm xa và tin cậy nhất.', 'Beam length, Beam height'],
        ['**Photoelectric, diffuse with background suppression**', 'Sản phẩm trong khoảng **Sensing distance** trước thấu kính; vật xa hơn (nền) bị bỏ qua. Nhìn xuống: mặt băng ở khoảng Beam height cũng là vật, nên Sensing distance ≥ Beam height thì luôn ON.', 'Lens offset, Sensing distance'],
        ['**Fibre-optic (amplifier + fibre heads)**', 'Như thu phát: hai đầu sợi quang M6 đối diện ở ±L/2, bộ khuếch đại trên thanh DIN; cho chi tiết nhỏ.', 'Beam length, Beam height'],
        ['**Fork / slot sensor (U-shaped)**', 'Vật đi qua khe giữa hai càng: nhãn, mép, chi tiết nhỏ.', 'Slot width, Beam height'],
        ['**Colour sensor**', 'Như khuếch tán (tầm Sensing distance) và màu sản phẩm gần màu đã dạy: khoảng cách RGB ≤ Colour tolerance (100 % = từ đen tới trắng). Giá trị là màu nó thấy.', 'Taught colour, Colour tolerance'],
        ['**Inductive proximity (metal only)**', 'Chỉ kim loại (Material Steel / Aluminium) trong khoảng Sn trước mặt cảm biến; nhôm chỉ ~0,4·Sn.', 'Barrel size, Mounting; Sn theo IEC: M8 1,5/2,5, M12 2/4, M18 5/8, M30 10/15 mm (flush / non-flush); Sa = 0,81·Sn'],
        ['**Capacitive proximity (any material)**', 'Mọi vật liệu, tầm giảm theo vật liệu (carton 0,3, nhựa 0,5, gỗ 0,5, kính 0,6, kim loại 1).', 'Barrel size, Mounting; Sn: M12 4/8, M18 8/12, M30 15/25 mm'],
        ['**Ultrasonic distance**', 'Khoảng cách tới vật gần nhất trong nón âm ±6°, vùng mù = Measuring range, near; nhìn xuống thì thấy cả mặt băng ở khoảng Beam height. Giá trị làm tròn 1 mm.', 'Measuring range, near / far, Switch point; M18, M30'],
        ['**Laser distance / displacement**', 'Như siêu âm nhưng một tia, chấm đỏ ở chỗ chạm; độ phân giải 0,01 mm (tầm xa ≤ 1000 mm, đo tam giác) hay 1 mm (time of flight).', 'Measuring range, near / far, Switch point'],
        ['**Light curtain**', 'Số tia bị che, chiều cao tia cao nhất bị che (đo chiều cao theo bước tia); không thử quét giữa hai bước.', 'Curtain height, Beam pitch; dừng an toàn: luật When Sensor ON → Stop conveyor'],
        ['**Rotary encoder with measuring wheel**', 'Xung theo quãng băng chạy: xung = quãng × ppr / chu vi bánh; Output a pulse every N mm để chụp camera theo quãng.', 'Pulses per revolution, Measuring wheel, Output a pulse every; đặt lên băng tải'],
        ['**Cylinder position switch (reed / magnetic)**', 'ON khi piston của Linear Axis / Pneumatic Cylinder / Reject Pusher / Air Cylinder mà nó gắn (Moves with) ở A hay B ± Switching window.', 'Switches at, Switching window (reed ~±3 mm, từ trở ~±1 mm)'],
        ['**Limit switch (roller lever)**', 'Sản phẩm (mọi vật liệu) chạm con lăn: vùng tiếp xúc 6 mm trước con lăn; cần gạt xoay khi bị ấn.', 'Lens offset, Beam height'],
      ], head: ['Loại', 'Phát hiện gì', 'Tham số chính'] },
      { h: 'Đặt cảm biến' },
      { ul: [
        'Cảm biến một phía (khuếch tán, màu, tiệm cận, siêu âm, laser, công tắc hành trình): mặt cảm biến ở −**Lens offset** theo hướng chùm tia và nhìn qua gốc. Đặt Lens offset = nửa bề rộng sản phẩm + khe hở nhỏ hơn Sn (hộp rộng 100 mm, Inductive Sensor M18 Sn 8 mm: Lens offset 55 → khe 5 mm).',
        '**Beam direction** Down (local −Z) cho cảm biến nhìn xuống (khuếch tán, màu, tiệm cận, siêu âm, laser): mặt cảm biến ở độ cao **Beam height**, trụ gá đứng lệch Lens offset sang bên. Ví dụ đo chiều cao: Laser Displacement Sensor ở 300 mm trên băng đọc 300 mm khi trống, 220 mm khi có hộp cao 80 mm; **Switch point** 260 → ON khi có hộp.',
        'Vật liệu: sản phẩm có **Material** (Properties của Product; băng tải cấp sản phẩm: **Product material**). Tiệm cận điện cảm chỉ thấy Steel (Sn × 1) và Aluminium (Sn × 0,4); tiệm cận điện dung thấy mọi vật liệu với Sn × hệ số.',
        'Encoder: đặt lên băng tải (bánh xe tì lên mặt băng, gần mép băng), đếm theo quãng băng chạy; băng dừng thì không đếm. Cảm biến xi lanh: gắn (**Moves with**) lên trục, pusher hay xi lanh; nó không cần đặt đúng chỗ.',
        'Light curtain: hai thanh hai bên băng (Beam length lớn hơn bề rộng băng), tia thấp nhất ở Beam height. Preset Safety Light Curtain (Type 4, độ phân giải 14 mm) cùng luật When Sensor ON → Stop conveyor mô phỏng ý tưởng dừng máy khi có vật đi qua; trong thực tế ngõ ra an toàn (OSSD, 2 kênh) phải qua relay hoặc PLC an toàn, Line Logic ở đây không phải một chức năng an toàn.',
      ] },
      { h: 'Ngõ ra' },
      { ul: [
        '**Output** NO: ON khi phát hiện; NC: ON khi không phát hiện gì (ON ngay từ đầu, không có sự kiện). Số đếm luôn đếm lần phát hiện.',
        '**On-delay**: ngõ ra chỉ ON khi điều kiện kéo dài đủ lâu (lọc xung ngắn); **Off-delay**: giữ ON thêm sau khi điều kiện hết (kéo dài xung ngắn). Cảm biến thật đóng cắt trong 0,5–2 ms (quang, điện cảm) và 30–150 ms (siêu âm); On-delay mô phỏng một cảm biến chậm, còn bước mô phỏng thường lớn hơn nhiều.',
        '**Output type** PNP / NPN chỉ là nhãn cho danh sách đấu dây, không đổi mô phỏng.',
        'Sản phẩm đi rất nhanh qua tia giữa hai bước mô phỏng vẫn được đếm với cảm biến có tia hay trục (quang, sợi quang, chữ U, khuếch tán, màu, tiệm cận, công tắc hành trình); light curtain, siêu âm và laser đo ở từng bước.',
        '**Show beam** ẩn / hiện tia và vùng cảm biến (trụ trong suốt của tiệm cận, nón âm của siêu âm, tia laser, vùng tiếp xúc của công tắc hành trình). Tia, vùng chuyển đỏ khi thấy vật; đèn LED trên thân sáng theo ngõ ra.',
      ] },
      { h: 'Qua API' },
      { p: '`sim.line.add({ preset: \'ind18\', on: convId })`; `sim.line.get(id).sensing` (Sn, Sa, tầm đo, số tia, mm mỗi xung, thiết bị chủ); `sim.run.sensor(id)` (on, detected, count, value, unit); `sim.run.equipment().sensors`, `sim.run.stats().sensors`; sự kiện `sensor` của cảm biến đo có `value`. Luật Line Logic: xem [[automation]]; API: xem [[api]].' },
    ],
  },
  {
    id: 'control', title: 'PLC và máy tính công nghiệp', modes: [], summary: 'PLC compact / modular, mô-đun I/O, kiểm tra số I/O của dây chuyền; IPC dạng box, panel (HMI), rack, DIN rail.',
    blocks: [
      { p: 'Nhóm **Control Systems** của **Component Library** có hai nhóm con: **PLC** (bộ điều khiển lập trình, PLC compact hay modular với mô đun vào ra trên thanh DIN) và **Industrial PCs** (máy tính công nghiệp: box, panel PC / HMI màn hình cảm ứng, rack 19 inch, DIN rail). Đây là mô hình thư viện với kích thước thật; chúng không đổi mô phỏng (Line Logic đã đóng vai một PLC lý tưởng). Giá trị của chúng là phép kiểm tra: PLC đếm I/O dây chuyền cần so với ngõ vào / ra nó có, IPC đếm camera so với cổng GigE. Gốc tọa độ ở giữa mặt đáy, mặt trước (đèn, màn hình, cổng) hướng −Y, không có mount; đặt lên Base hay tủ bằng **Moves with** như mọi thiết bị.' },
      { h: 'PLC' },
      { table: [
        ['**PLC type**', 'Compact PLC (CPU with built-in I/O): CPU có I/O tích hợp, dải đèn I/O và hai hàng cầu đấu (S7-1200, FX5U). Modular PLC (CPU and I/O modules on a rail): CPU nhỏ có màn hình và cửa trước (S7-1500); cả hai loại đều nhận I/O tích hợp và mô đun, loại chỉ đổi hình dáng.'],
        ['**CPU width**, **Height**, **Depth**, **Module width**', 'Kích thước (mm): CPU rộng CPU width, mọi mô đun cao Height, sâu Depth, rộng Module width (mô đun nguồn rộng 1,5 × Module width).'],
        ['**Built-in digital inputs**, **Built-in digital outputs**, **Built-in analog inputs**, **Built-in analog outputs**', 'I/O tích hợp trên CPU (0 tới 256).'],
        ['**Built-in high-speed counters / pulse outputs**', 'Bộ đếm tốc độ cao / ngõ ra xung tích hợp (0 tới 16): cho encoder và động cơ bước, servo.'],
        ['**DI modules**, **DQ modules**, **AI modules**, **AQ modules**', 'Số mô đun vào ra số / tương tự (0 tới 16 mỗi loại).'],
        ['**Inputs per DI module**, **Outputs per DQ module**', '8, 16 hay 32 kênh mỗi mô đun (hiện khi có mô đun).'],
        ['**Inputs per AI module**, **Outputs per AQ module**', 'AI: 2, 4 hay 8 kênh; AQ: 2 hay 4 kênh.'],
        ['**High-speed counter modules**', 'Mô đun đếm tốc độ cao, 2 kênh mỗi mô đun.'],
        ['**Communication modules**', 'PROFINET, EtherNet/IP, RS-485...: được vẽ và đếm, không có I/O.'],
        ['**Power supply module**', 'No (external 24 V) hay Yes, on the rail: mô đun nguồn ở đầu trái thanh DIN.'],
      ], head: ['Trường', 'Ý nghĩa'] },
      { p: 'Mô đun xếp trên thanh DIN theo +X: nguồn, CPU, rồi DI, DQ, AI, AQ, đếm tốc độ cao, truyền thông (vẽ tối đa 40 mô đun). Số I/O = tích hợp + số mô đun × số kênh (đếm tốc độ cao: tích hợp + 2 × số mô đun). Preset: **Compact PLC 14 DI / 10 DQ** (S7-1200 1214C), **Compact PLC 32 I/O** (FX5U-32MT), **Compact PLC + I/O Modules** (1214C + 2 × DI16, DQ16, AI4), **Modular PLC Station** (S7-1500 + nguồn + 2 × DI32, DQ32, AI8, AQ4).' },
      { h: 'Dây chuyền cần bao nhiêu I/O' },
      { table: [
        ['Ngõ vào số (DI)', '1 mỗi tín hiệu vào có lớp DI trong tab **I/O Tags** của Program: ON của mỗi cảm biến (trừ encoder); AT_EXT và AT_RET (công tắc từ hai đầu hành trình) của mỗi xi lanh khí nén; CLOSED và OPENED của mỗi tay kẹp; HOLD (công tắc chân không) của mỗi giác hút; INPOS của mỗi Rotary Table; AT_A và AT_B của mỗi Linear Axis; DONE, OK và NG của mỗi camera'],
        ['Ngõ vào tương tự (AI)', '1 mỗi cảm biến siêu âm hay laser (VALUE, giá trị đo)'],
        ['Đếm tốc độ cao (HS)', '1 mỗi encoder; 1 mỗi động cơ bước hay servo đang kéo một thiết bị (chuỗi xung); không có địa chỉ, Assign không gán'],
        ['Ngõ ra số (DQ)', '1 mỗi băng tải (RUN: contactor hay lệnh chạy biến tần); 1 mỗi Reject Pusher (EXT, van); 2 mỗi Linear Axis (GO_A, GO_B); 1 mỗi Rotary Table (INDEX); 1 mỗi camera (TRIG); 1 mỗi xi lanh khí nén hay tay kẹp van đơn (cuộn 14), 2 nếu van kép (cuộn 14 và 12); 1 mỗi giác hút (van chân không)'],
        ['Ngõ ra tương tự (AQ)', '1 mỗi băng tải do động cơ AC qua biến tần kéo (**Drive** "By the attached motor", **Speed control** Inverter (VFD)) (SPEED: đặt tốc độ cho biến tần). Băng tải **Drive** "Speed set here": `SPEED` chỉ là setpoint của mô phỏng, không có ngõ ra; động cơ chạy thẳng lưới (Direct on line): chỉ `RUN` (contactor), không có AQ; động cơ bước hay servo: chuỗi xung (HS), không có AQ'],
      ], head: ['Tín hiệu', 'Đếm'] },
      { ul: [
        'Dây chuyền cần đúng những tín hiệu mà **Assign** (Assign all) của tab **I/O Tags** gán địa chỉ, nên Properties của PLC và tab I/O Tags luôn nói cùng một số. Thiết bị bị **Suppress** và sản phẩm do băng tải cấp không được đếm. Nhiều PLC trên một dây chuyền: dung lượng cộng lại.',
        'Properties của PLC hiện mỗi tín hiệu dạng `14 built in + 32 = 46 · line needs 9`; thiếu thì có ⚠ và dòng **I/O check** nói thiếu gì (thêm mô đun hay thêm PLC).',
      ] },
      { h: 'Máy tính công nghiệp (IPC)' },
      { table: [
        ['**IPC type**', 'Box IPC; Panel PC / HMI (touch screen) đứng trên cạnh dưới, màn hình cảm ứng mặt trước; Rack IPC (19-inch) rộng 482,6 mm qua tai; DIN-rail IPC 142 × 92 × 100 mm trên thanh DIN.'],
        ['**Size class**', '(Box) Mini fanless 140 × 110 × 50, Fanless box 210 × 150 × 70, Expansion box (GPU) 240 × 260 × 120 mm.'],
        ['**Screen size**', '(Panel) 7", 10.1", 12.1" (4:3), 15.6", 18.5", 21.5": viền màn hình theo cỡ, màn 16:9.'],
        ['**Height (rack units)**', '(Rack) 1U 44 mm, 2U 89 mm, 4U 177 mm.'],
        ['**Processor**', 'Intel Atom / Celeron, Core i3, i5, i7, i9 / Xeon: nhãn.'],
        ['**LAN ports (GigE)**', 'Số cổng mạng (0 tới 16): một cổng cho mỗi camera GigE.'],
        ['**GPU**', 'None hay Yes (deep learning): nhãn.'],
      ], head: ['Trường', 'Ý nghĩa'] },
      { p: 'Properties của IPC: **GigE ports** `4 · cameras in the line 2`, ⚠ khi số camera của dây chuyền nhiều hơn tổng cổng của mọi IPC. Preset: Fanless Box IPC, Vision IPC with GPU (8 × GigE, cho xử lý ảnh deep learning), Panel PC 15.6", HMI Touch Panel 7" (màn hình HMI), Rack IPC 4U, DIN-Rail IPC.' },
      { h: 'Qua API' },
      { p: '`sim.line.add({ preset: \'plcCx\' })`; `sim.line.get(plcId).io` = { capacity, line, total, ok, short } (khóa di, dq, ai, aq, hs); `sim.line.get(ipcId).ports` = { lan, cameras, total, ok }. Cảm biến: xem [[sensors]]; camera: xem [[vision]].' },
    ],
  },
  {
    id: 'program', title: 'Lập trình logic (Sequence / SFC)', modes: ['prog'], summary: 'Program: tag và tín hiệu của từng cơ cấu, Sequence (SFC) step và transition, qualifier N S R P D L, biểu thức điều kiện, bảng vận hành Start / Stop / Reset, watchdog, chu kỳ máy, forcing, Text, mẫu.',
    blocks: [
      { p: 'Lập trình máy như PLC: đọc cảm biến, đóng mở van khí nén, chạy và dừng băng tải, chia độ bàn xoay, gắp đặt sản phẩm, theo từng bước của một chu trình máy (machine cycle). Mỗi cơ cấu có sẵn lệnh (output) và trạng thái (input) của nó; một **Sequence** là biểu đồ SFC / GRAFCET (IEC 61131-3) gồm các **step** nối bằng **transition**. Nhiều Sequence chạy song song, mỗi bước mô phỏng (1/60 s) quét một lần, như vòng quét của PLC. Luật **Line Logic** (IF-THEN, xem [[automation]]) vẫn giữ nguyên và chạy trước các Sequence.' },
      { h: 'Khái niệm' },
      { table: [
        ['**Tag**', 'Tên ngắn của một thiết bị có tín hiệu: `PE1`, `CV1`, `RT1`, `CYL1`. Tự đặt theo loại và thứ tự trong dây chuyền; đổi ở tab **I/O Tags** (mọi chỗ dùng tag trong chương trình đổi theo, một bước Undo).'],
        ['Tín hiệu (**Signal**)', '`TAG.SIG`, ví dụ `PE1.ON`, `CYL1.AT_EXT`. **Input**: chương trình đọc (cảm biến ON, xi lanh đã ra hết). **Output**: chương trình ghi (lệnh): kiểu **level** (theo giá trị: cuộn van, công tắc tơ động cơ), **pulse** (tác dụng ở sườn lên: chia độ bàn, bắn pusher, chụp camera), **setpoint** (một số: vị trí đích, tốc độ). Kiểu dữ liệu `BOOL`, `INT`, `REAL`.'],
        ['**Step**', '`S0`, `S1`…: một trạng thái của máy, có tên, ô **Initial** (step bắt đầu), **Timeout** (watchdog, giây) và các **action**. Step đang active tô xanh.'],
        ['**Transition**', '`T0`, `T1`…: đi từ step này sang step khác khi **điều kiện** (biểu thức BOOL) đúng; **Delay**: điều kiện phải đúng liên tục chừng ấy giây. Nhiều transition cùng ra từ một step là rẽ nhánh (nhánh trên trước); một transition tới nhiều step là chạy song song (parallel), từ nhiều step là hợp nhánh (join, chờ đủ các step).'],
        ['**Action**', 'Việc một step làm: `N CV1.RUN` (bật khi step active), `S` / `R` (set / reset giữ), `P` (một xung), `D` / `L` (trễ / giới hạn thời gian), `SET`, `INC` / `DEC`, `LOG`, `ALARM`.'],
        ['**Variable**', 'Biến của chương trình (cờ BOOL, bộ đếm INT, số REAL) với giá trị đầu: tab **Variables**.'],
      ], head: ['Từ', 'Nghĩa'] },
      { h: 'Mở Program' },
      { ul: [
        'Bấm **Program** trên thanh Motion Study (cạnh **Line Logic**): khung **Program** mở ở dưới khung 3D. Kéo mép trên để đổi chiều cao (được nhớ); **×** hoặc Esc (khi con trỏ đang ở trong khung) để đóng; F1 khi đang ở trong khung mở trang này.',
        'Bốn tab: **Sequences** (danh sách Sequence, bảng step và transition, sơ đồ SFC thu nhỏ), **I/O Tags** (mọi tín hiệu, địa chỉ PLC, giá trị lúc chạy, forcing), **Variables**, **Text** (cả chương trình dạng chữ).',
        'Bên phải đầu khung là bảng vận hành (operator panel): đèn trạng thái, **Start**, **Stop**, **Reset**, **Step mode**, **Next**, **Ack**, số chu kỳ và thời gian chu kỳ.',
        'Khi đang chạy mô phỏng, các ô sửa bị khóa (như Line Logic): bấm **Reset** của Motion Study (Home) để sửa. Forcing, bảng vận hành và chọn Sequence vẫn dùng được.',
        '**Sequences**: **+ New** thêm Sequence rỗng, **From template…** tạo từ mẫu; **Duplicate**, **Delete**, ↑ ↓ đổi thứ tự (thứ tự quét). Trên bảng: **+ Step** chèn một step sau step đang chọn (kèm transition `TRUE`), các nút ⧉ ↑ ↓ ✕ của từng step (✕ khi step chỉ có một transition ra: nối step trước sang step sau, chuỗi không bị đứt; xóa step Initial thì step sau nó thành Initial, sau một nhánh song song thì mọi step của nhánh đều thành Initial; xóa step **Cycle** thì step sau nó thành step Cycle. Step cuối của một nhánh song song (ra bằng transition hợp nhánh): join chờ step trước nó. Step rẽ nhánh hay không có step sau: chỉ xóa step và transition của nó. Rê chuột lên ✕ để xem nó sẽ làm gì), **+ Branch** thêm một transition ra từ step đó, **Renumber** đánh số lại `S0…`, `T0…` theo thứ tự.',
        'Đóng chu trình: step chưa có transition ra có nút **↺ S0**, một bấm thêm transition quay về step đầu chu trình (step **Cycle**, mặc định `S0`) với điều kiện `TRUE` để sửa tiếp. Ô **TO** của transition luôn đặt step đầu chu trình lên trước, ghi `↺ start`.',
        'Action: bấm **+ Action** trong ô Actions (hay bấm một action để sửa): chọn qualifier, chọn cơ cấu ở ô **Mechanism** (tag · tên) rồi lệnh của nó hiện ở ô **Command** kế tiếp, dạng `PU1.FIRE — full push cycle (pulse)` (rê chuột lên một lệnh để xem mô tả đầy đủ) (với `SET`: cả setpoint và biến; nhóm **Variables** / **Flags** liệt kê biến). **OK** (Enter) ghi lại, **Cancel** (Esc) bỏ, **Remove** xóa action, ← đổi chỗ sang trái.',
        'Điều kiện: gõ thẳng (có gợi ý mọi tín hiệu, biến, cờ step; gõ chữ thường cũng được: `pe1.on and not pu1.busy` được ghi thành `PE1.ON AND NOT PU1.BUSY`, tên biến giữ như đã khai báo), hoặc bấm nút chọn điều kiện: **Mechanism** → **Signal** → `= TRUE` / `= FALSE` hay `> < =` một số → nối bằng `AND` / `OR` → **Insert**.',
        'Lỗi (⛔, đỏ) và cảnh báo (⚠, cam) hiện dưới bảng; bấm vào một dòng để tới step hay transition đó. Sequence có lỗi không chạy (sự kiện alarm "has errors and does not run").',
      ] },
      { h: 'Tags và địa chỉ PLC' },
      { ul: [
        'Tag tự đặt theo tiền tố của loại: `CV` băng tải, `RT` bàn xoay, `AX` trục linear (và preset Pneumatic Cylinder), `CYL` xi lanh khí nén, `PU` Reject Pusher, `GR` tay kẹp, `VC` giác hút, `PE` cảm biến quang (retro, thru, diffuse, fiber, fork), `CS` cảm biến màu, `PX` tiệm cận, `DS` siêu âm / laser, `LC` light curtain, `ENC` encoder, `RS` cảm biến xi lanh, `LS` công tắc hành trình, `CAM` camera, `M` động cơ, `SV` servo. Đế, profile, hộp số, đèn, sản phẩm, PLC, IPC không có tín hiệu nên không có tag.',
        'Tag: chữ cái đầu rồi chữ, số, `_` (tối đa 16 ký tự), không phân biệt hoa thường, không trùng; không dùng từ dành riêng `OP`, `SYS`, `TRUE`, `FALSE`, `AND`, `OR`, `XOR`, `NOT`, `RE`, `FE`, `ABS`, `MIN`, `MAX` và dạng `S3`, `T2`. Khi chương trình đã có Sequence, địa chỉ PLC hay một tag đã đổi tên, mọi tag được giữ cố định (thêm, xóa thiết bị không làm đổi tên; đổi tên `PE1` thành `PE9` thì `PE2`, `PE3` giữ nguyên, cùng một bước Undo).',
        'Địa chỉ: kiểu **Siemens** (`I0.0`…`I0.7`, `I1.0`…; `Q0.0`; analog `IW64`, `QW64`) hoặc **Mitsubishi** (`X0`…`X7`, `X10`… bát phân; `Y0`; analog `D100`, `D200`). **Assign addresses** đánh địa chỉ cho các tín hiệu chương trình dùng (hoặc tất cả); dòng **DI / DQ / AI / AQ** so với số I/O của các PLC trong dây chuyền (màu cam khi thiếu). Địa chỉ chỉ là nhãn, không đổi mô phỏng. Tín hiệu không có lớp PLC (như `SPEED` của băng tải không chạy qua biến tần) không được Assign đánh địa chỉ, nhưng vẫn gõ tay được. Xóa một thiết bị thì địa chỉ của nó đi theo (được dùng lại cho thiết bị khác, thiết bị mới không thừa hưởng); Ctrl+Z trả lại cả thiết bị lẫn địa chỉ. Xi lanh và tay kẹp van đơn không có dòng `RET` / `OPEN` (không có cuộn 12 để đi dây). **Export CSV**: bảng tag cho PLC thật.',
      ] },
      { h: 'Lệnh và trạng thái của từng cơ cấu' },
      { table: [
        ['Băng tải `CV`', '`RUN` (level: TRUE chạy, FALSE dừng; cả bộ cấp), `SPEED` (setpoint mm/s, 0…5000): **Drive** "Speed set here": băng chạy theo `SPEED` (setpoint của mô phỏng, không có địa chỉ PLC); động cơ AC qua biến tần: tham chiếu tốc độ của biến tần (ngõ ra AQ), băng chạy theo `SPEED` tới tốc độ ở 120 Hz; động cơ chạy thẳng lưới, động cơ bước, servo: `SPEED` bị bỏ qua (cảnh báo ⚠), băng chạy theo tốc độ của động cơ', '`RUNNING`'],
        ['Bàn xoay `RT`', '`INDEX` (pulse: quay một góc chia độ), `GOTO` (pulse: quay tới trạm `STATION_SP`), `STATION_SP` (setpoint INT 0…N−1), `HOME` (pulse: về trạm 0)', '`INPOS` (đứng yên ở một trạm), `BUSY`, `STATION`'],
        ['Trục linear `AX`', '`GO_A`, `GO_B` (pulse: về A / B), `TARGET` (setpoint mm), `GO` (pulse: tới TARGET)', '`AT_A`, `AT_B` (±0,5 mm), `INPOS`, `BUSY`, `POS` (mm)'],
        ['Xi lanh khí nén `CYL`', '`EXT`: van đơn (5/2 lò xo hồi) ra khi TRUE, lò xo kéo về khi FALSE; van kép (5/2 hai cuộn) sườn lên của `EXT` ra (giữ), sườn lên của `RET` về', '`AT_EXT`, `AT_RET` (công tắc từ ±1 mm), `POS` (mm), `BUSY`'],
        ['Reject Pusher `PU`', '`FIRE` (pulse: một chu kỳ ra, dừng, về như luật Pusher Fire), `EXT` (level: ra và giữ ở cuối hành trình khi TRUE, về khi FALSE)', '`AT_EXT`, `AT_RET`, `BUSY`'],
        ['Tay kẹp `GR`', '`CLOSE` (van đơn: kẹp khi TRUE, mở khi FALSE; van kép: sườn lên kẹp), `OPEN` (chỉ van kép: sườn lên mở)', '`CLOSED`, `OPENED`, `HOLD` (đang giữ sản phẩm)'],
        ['Giác hút `VC`', '`VAC` (level: hút khi TRUE, nhả khi FALSE)', '`HOLD` (công tắc chân không, 0,1 s sau khi môi giác áp vào sản phẩm)'],
        ['Cảm biến `PE` `PX` `DS`…', '–', '`ON` (sau NO / NC và on / off delay), `VALUE` (cảm biến đo: mm, encoder: xung), `NG` / `OK` (ON và sản phẩm đã được camera đánh giá NG / OK), `COUNT`'],
        ['Camera `CAM`', '`TRIG` (pulse: chụp; Trigger không được Off)', '`DONE` (đã có kết quả sau lần TRIG cuối), `OK`, `NG`, `COUNT`'],
        ['Động cơ `M`, servo `SV`', '– (chạy theo lệnh của băng tải, trục, bàn mà nó dẫn động)', '`RPM`'],
        ['Hệ thống `OP`, `SYS`', '–', '`OP.START`, `OP.STOP`, `OP.RESET`, `OP.NEXT` (TRUE một lần quét khi bấm; `OP.START` khi bấm Start lúc đang RUN, hay lúc chạy tiếp từ STOP, dùng cho step chờ nút Start; `OP.STOP` / `OP.RESET`: lần quét cuối trước khi dừng), `OP.RUN`, `OP.FAULT`, `OP.STEPMODE`; `SYS.FIRST` (lần quét đầu), `SYS.T` (giây từ khi chạy), `SYS.CLK1` (xung 1 Hz), `SYS.SCAN` (giây của lần quét)'],
        ['Sequence', '–', '`S3.X` (step S3 đang active), `S3.T` (giây step S3 đã active), `SEQ2.S3.X`, `SEQ2.S3.T` (của Sequence khác), `SEQ2.CYCLES`, `SEQ2.CYCLE_T`'],
      ], head: ['Cơ cấu', 'Lệnh (output)', 'Trạng thái (input)'] },
      { p: 'Bàn xoay và trục do chương trình điều khiển cần **Motion type** = **Triggered**; camera cần **Trigger** khác Off. Xi lanh khí nén, tay kẹp, giác hút chỉ chuyển động khi chương trình đóng van của chúng (tham số **Valve**, **Rod speed**, **Jaw time**, **Finger opening**: xem [[mech]]); tay kẹp hay giác hút gắn trên đầu cần xi lanh gắp sản phẩm và mang nó theo mọi chuyển động, nhả ra thì đặt lên băng tải hay bàn ở dưới.' },
      { h: 'Qualifier N S R P D L, SET, INC, LOG, ALARM' },
      { table: [
        ['`N CYL1.EXT`', 'TRUE khi step active (không nhớ). Output BOOL hoặc biến BOOL.'],
        ['`S GR1.CLOSE`', 'Set khi vào step, giữ TRUE qua các step sau cho tới một `R`.'],
        ['`R GR1.CLOSE`', 'Reset khi vào step (xóa giá trị đã `S`).'],
        ['`P RT1.INDEX`', 'TRUE đúng một lần quét khi vào step: sườn lên cho lệnh pulse.'],
        ['`D CV1.RUN, 2s`', 'TRUE khi step active và đã active ít nhất 2 s (trễ).'],
        ['`L CV1.RUN, 2s`', 'TRUE khi step active nhưng chưa quá 2 s (giới hạn).'],
        ['`SET AX1.TARGET := 250`', 'Khi vào step: ghi giá trị biểu thức vào biến hay setpoint (`AX1.TARGET`, `RT1.STATION_SP`, `CV1.SPEED`).'],
        ['`INC nParts` / `DEC nParts`', 'Khi vào step: biến INT cộng / trừ 1.'],
        ['`LOG "text"`', 'Khi vào step: ghi một dòng vào nhật ký sự kiện (**Statistics**).'],
        ['`ALARM "text"`', 'Khi vào step: báo lỗi như watchdog (Sequence có Fault = Stop thì máy dừng ở FAULT).'],
      ], head: ['Action', 'Nghĩa'] },
      { p: 'Một output nhiều step cùng ghi: TRUE nếu bất kỳ action nào đang bật nó. Output chương trình không ghi thì không bị đụng tới (băng tải không có trong chương trình chạy theo **State** của nó). Chương trình chỉ ghi output khi giá trị đổi, nên luật Line Logic cùng ghi một output thì lần đổi sau cùng thắng.' },
      { h: 'Biểu thức điều kiện' },
      { ul: [
        'Toán tử: `NOT` (`!`), `* /`, `+ -`, so sánh `= <> < <= > >=` (`==`, `!=`), `AND` (`&&`, `&`), `OR` (`||`), `XOR`; ngoặc `( )`. Ví dụ: `PE1.ON AND NOT CYL1.BUSY`, `DS1.VALUE > 120`, `nParts >= 10 OR S2.T > 5s`.',
        'Thời gian: `200ms`, `1.5s`, `T#2s` (giây). Ví dụ `S2.T > 1.5s`: step S2 đã active hơn 1,5 s.',
        'Hàm: `RE(PE1.ON)` sườn lên, `FE(PE1.ON)` sườn xuống (so với lần quét trước), `ABS(x)`, `MIN(a, b)`, `MAX(a, b)`.',
        'Kiểu: tín hiệu BOOL dùng với AND / OR (hoặc so sánh `= TRUE`), số dùng với so sánh; điều kiện phải là BOOL. Chia cho 0 ra 0. Lỗi ghi rõ cột: "T1 condition, col 12: expected a value after AND".',
      ] },
      { h: 'Bảng vận hành (operator panel)' },
      { table: [
        ['**Start**', 'IDLE → RUN: mọi step Initial active, biến về giá trị đầu. STOP / FAULT → RUN: chạy tiếp từ chỗ đang dừng (FAULT: xác nhận lỗi). Nếu mô phỏng chưa chạy, Start bấm luôn **Play**. Đang RUN: bấm Start cho `OP.START` một lần quét (step chờ nút Start).'],
        ['**Stop**', 'RUN → STOP: chương trình được quét thêm đúng một lần với `OP.STOP` = TRUE (một transition `WHEN OP.STOP` có thể chuyển, một action vào step đó được chạy), rồi dừng chuyển step và bộ đếm thời gian; mọi output giữ nguyên (van ở đâu ở đó, băng tải giữ trạng thái). **Start** chạy tiếp từ chỗ đó.'],
        ['**Reset**', 'Về IDLE (đang RUN thì chương trình được quét thêm một lần với `OP.RESET` = TRUE trước): bỏ mọi step active, latch về 0, biến về giá trị đầu, nhả các output chương trình đã ghi (băng tải về State của nó, xi lanh van đơn về, giác hút nhả), xóa báo lỗi. Khác với **Reset** của Motion Study (Home), nút đưa cả hệ về trước khi chạy.'],
        ['**Step mode**', 'Chạy từng bước: transition chỉ chuyển khi bấm **Next** (điều kiện vẫn phải đúng).'],
        ['**Next**', 'Cho phép một lần chuyển step ở Step mode.'],
        ['**Ack**', 'Xác nhận (xóa) báo lỗi; FAULT vẫn giữ tới khi Start hay Reset.'],
      ], head: ['Nút', 'Làm gì'] },
      { p: 'Trạng thái: **READY** (chưa chạy), **RUN**, **STOP**, **FAULT**, **IDLE**; đèn xanh RUN, vàng STOP, đỏ FAULT. **Auto start** (mặc định bật, `PROGRAM AUTO`): chương trình vào RUN ngay khi bấm Play; `PROGRAM MANUAL`: chờ **Start**.' },
      { h: 'Watchdog và chu kỳ máy' },
      { ul: [
        '**Timeout** của step: step active lâu hơn chừng ấy giây thì báo lỗi `Step S2 "Push" of Infeed took longer than 3 s`. Sequence có **Fault** = **Stop**: máy sang FAULT (như Stop, output giữ); **Warn**: chỉ ghi nhật ký, vẫn chạy. Ở **Step mode** watchdog không báo lỗi (để chạy thử từng bước; thời gian step `S2.T` vẫn đếm).',
        '**Cycle**: step mà mỗi lần transition quay về nó là xong một chu kỳ (mặc định step Initial đầu tiên). Bảng vận hành và **Statistics** (mục **Sequences**) cho số chu kỳ, thời gian chu kỳ lần cuối, nhỏ nhất, trung bình, lớn nhất; `SEQ1.CYCLES`, `SEQ1.CYCLE_T` dùng được trong điều kiện.',
        'Nhật ký sự kiện có thêm `step` (một step active), `cycle`, `alarm`, `log`, `prog` (trạng thái vận hành), `force`, `pick` / `place` (tay kẹp, giác hút).',
      ] },
      { h: 'Forcing khi chạy thử' },
      { ul: [
        'Tab **I/O Tags**, cột **Force**: ép một input (cảm biến ON / OFF, một giá trị đo) hay một output (đẩy xi lanh ra, chạy băng tải) bất kể chương trình, để chạy thử từng cơ cấu (commissioning). Dòng bị ép có vạch cam và chữ **F**; thanh trạng thái hiện **FORCED n**.',
        'Input bị ép chỉ Sequence thấy (luật Line Logic vẫn theo cảm biến thật). Output bị ép được ghi ra thiết bị khi mô phỏng chạy (Play hay Step), kể cả khi chưa có chương trình.',
        'Lệnh pulse (`INDEX`, `FIRE`, `TRIG`, `GO_A`…) có nút **Pulse**: gửi một xung (jog) ở lần quét sau.',
        'Forcing không lưu vào file và vẫn giữ sau Reset; **Clear forces** bỏ hết.',
      ] },
      { h: 'Text' },
      { p: 'Tab **Text**: cả chương trình dạng chữ (giống SFC của IEC), để copy, so sánh, gửi cho người khác hay cho AI agent. Sửa rồi bấm **Apply** (một bước Undo; lỗi ghi `dòng:cột`, bấm để tới chỗ đó), **Revert** bỏ chỗ đã sửa. Tag và địa chỉ không nằm trong text (thuộc thiết bị, sửa ở tab I/O Tags).' },
      { code: '// comment\nPROGRAM AUTO                                   // AUTO | MANUAL\nVAR\n  nParts : INT := 0;   // mô tả\nEND_VAR\nSEQUENCE SEQ1 "Tên" FAULT WARN CYCLE S0         // DISABLED | FAULT STOP|WARN | CYCLE <step>: không bắt buộc\n  STEP S0 INITIAL "Tên step" TIMEOUT 3s\n    N CV1.RUN\n    D CV1.RUN, 2s\n    SET AX1.TARGET := 250\n    INC nParts\n    LOG "text"\n  TRANSITION T0 FROM S0 TO S1, S2 DELAY 0.5s WHEN PE1.ON AND NOT CYL1.BUSY\nEND_SEQUENCE' },
      { h: 'Mẫu (templates)' },
      { p: '**From template…** hỏi thiết bị cho từng vai trò (chỉ liệt kê thiết bị đúng loại) và vài tham số; **Add Sequence** thêm một Sequence hoàn chỉnh (một bước Undo):' },
      { table: [
        ['**Stop a conveyor at a sensor**', 'Băng tải chạy tới khi cảm biến thấy sản phẩm, dừng N giây, chạy lại tới khi sản phẩm qua khỏi.'],
        ['**Push onto a rotary table and index**', 'Cảm biến → dừng băng → pusher đẩy sản phẩm lên bàn → về → bàn chia độ → chờ INPOS → chạy lại (ví dụ dưới đây).'],
        ['**Inspect and reject NG**', 'Cảm biến → camera chụp → NG (hoặc không có kết quả): pusher đẩy ra rồi về; OK: đi tiếp (rẽ nhánh).'],
        ['**Pick and place**', 'Có sản phẩm → xi lanh xuống → kẹp (hay hút) → chờ HOLD → lên → trục tới B → xuống → nhả → lên → trục về A.'],
        ['**Cylinder in and out**', 'Ra, chờ AT_EXT, dừng, về, chờ AT_RET, dừng, lặp lại.'],
        ['**Index a rotary table**', 'Chia độ, chờ INPOS, dừng, lặp lại.'],
      ], head: ['Mẫu', 'Chu trình'] },
      { h: 'Ví dụ: băng tải, đẩy sang bàn xoay, chia độ' },
      { p: 'Băng tải `CV1` (dài 1500, rộng 300, cao 750, 150 mm/s, cấp sản phẩm mỗi 4 s), Photo Eye `PE1` gần cuối băng, Reject Pusher `PU1` ở mép gần (−Y) cùng vị trí X, hành trình 400 mm, bàn xoay `RT1` (Ø500, cao 750, **Motion type** Triggered, góc chia 90°, dỡ sản phẩm sau 180°) bên +Y của băng để sản phẩm bị đẩy rơi lên bàn. Chu trình: băng chạy tới khi PE1 thấy sản phẩm → dừng băng, đẩy sản phẩm lên bàn (đếm `nParts`) → pusher về → bàn quay một trạm → chờ bàn tới vị trí → băng chạy lại.' },
      { code: PROG_TEXT },
      { p: 'Cùng ví dụ qua API (dán vào console của trình duyệt):' },
      { code: PROG_EXAMPLE },
      { code: PROG_EXAMPLE_ADD },
      { h: 'Lỗi thường gặp' },
      { ul: [
        '⚠ "RT1 is not in Triggered mode (Motion type), so it does not move": chọn bàn xoay (trục linear) và đặt **Motion type** = **Triggered**.',
        '⛔ "CYL1 has a single solenoid valve: no RET coil (use R / FALSE on EXT)": xi lanh van đơn chỉ có cuộn `EXT`; muốn dùng `RET` thì đặt **Valve** = Double solenoid. Tay kẹp tương tự với `OPEN`.',
        '⚠ "P on CV1.RUN (a level output) acts for one scan (1/60 s): use N, or S and R": lệnh level cần giữ (N, hoặc S rồi R); P chỉ dành cho lệnh pulse (`INDEX`, `FIRE`, `TRIG`, `GO_A`…) và cuộn van kép (`P CYL2.EXT`, `P CYL2.RET`: van kép tác động theo sườn lên, không báo cảnh báo).',
        '⚠ "S on RT1.INDEX (a pulse command) acts once; use P".',
        '⛔ "No initial step": tick **Initial** ở step bắt đầu. ⚠ "Step S5 has no transition out": Sequence dừng ở đó.',
        '⛔ "PE1.ON is an input: a program reads it, it does not write it": action chỉ ghi output và biến.',
        'Sản phẩm không lên bàn: đặt pusher cùng X với cảm biến, hành trình đủ dài để tâm sản phẩm qua mép băng, bàn sát mép băng cùng độ cao.',
      ] },
      { h: 'Qua API' },
      { p: '`sim.seq.add / get / list / update / remove`, `addStep / updateStep / removeStep`, `addTrans / updateTrans / removeTrans`, `renumber`, `vars / addVar / updateVar / removeVar`, `text / setText`, `check`, `schema`, `templates / fromTemplate`, `setAuto`, `start / stop / reset / next / ack / stepMode / state`; `sim.io.list / get / read / rename / setAddr / setStyle / assign / force / unforce / unforceAll / forces / pulse / exportCsv`. Xem [[api]].' },
    ],
  },
  {
    id: 'vision', title: 'Camera và chiếu sáng', modes: [], summary: 'Chọn camera (area, smart, line-scan), tính quang học, line-scan với encoder, chọn đèn và bước sóng.',
    blocks: [
      { p: 'Nhóm **Machine Vision** trong Component Library có hai phần: **Cameras** (Camera 2.3 MP, Compact Area Camera 5 MP, High-Resolution Camera 20 MP, Smart Camera with Light, Telecentric Camera, Line-Scan Camera 2k / 4k / 8k) và **Lighting** (Ring, Small Ring, Low-Angle Ring, Dome, Flat Dome, Coaxial, Backlight, Bar, Spot, Line Light). Mỗi preset là một cấu hình thường gặp; mọi tham số sửa được trong **Properties**.' },
      { h: 'Chọn loại camera' },
      { table: [
        ['**Area-scan camera**', 'Chụp cả khung hình fw × fh mỗi lần trigger. Dùng cho sản phẩm đứng yên hoặc chạy chậm, kiểm tra ngoại quan, đọc mã, định vị.'],
        ['**Smart camera**', 'Camera có bộ xử lý và đèn tích hợp (vòng LED quanh ống kính, chọn màu ở **Integrated light**). Gọn, ít dây, hợp với trạm đơn giản; vùng nhìn và độ phân giải nhỏ hơn.'],
        ['**Line-scan camera**', 'Cảm biến chỉ một dòng pixel: quét một đường ngang băng và ghép ảnh khi sản phẩm chạy qua. Dùng cho băng chạy nhanh, sản phẩm dài hoặc liên tục (cuộn vải, giấy, thép tấm), mặt trụ quay.'],
        ['**Telecentric lens**', 'Ống kính không phối cảnh: kích thước ảnh không đổi khi vật xa gần, dùng để đo kích thước chính xác. Mặt trước ống kính lớn hơn vùng nhìn; vùng nhìn hiện là hình lăng trụ (cạnh song song).'],
      ], head: ['Loại', 'Khi nào dùng'] },
      { h: 'Tính quang học' },
      { ul: [
        'Mục **Camera and Optics** trong Properties tính sẵn: kích thước cảm biến = số pixel × kích thước pixel; **mm/pixel** = vùng nhìn ÷ số pixel (độ phân giải trên vật); tiêu cự ≈ Working distance × bề rộng cảm biến ÷ Field of view width (gần đúng thấu kính mỏng), và tiêu cự ống kính FA tiêu chuẩn gần nhất (4, 6, 8, 12, 16, 25, 35, 50, 75 mm).',
        'Ví dụ: 1920 px × 3,45 µm = cảm biến 6,6 mm; vùng nhìn 200 mm ở 300 mm → 0,104 mm/px, tiêu cự ≈ 9,9 mm: ống kính 8 mm (gần nhất) cho vùng nhìn rộng hơn một chút, ống 12 mm thì phải lùi camera ra.',
        'Quy tắc thường dùng: lỗi nhỏ nhất cần thấy nên phủ ít nhất 3–4 pixel.',
        'API: `sim.line.get(id).optics` → `{ sensor, mmPerPx, focal, focalStd, lineRateAt100? }`.',
      ] },
      { h: 'Line-scan: đường quét, encoder và free-run' },
      { ul: [
        'Đường quét nằm theo trục X của camera, dài **Field of view width** ở Working distance; sản phẩm phải chạy ngang qua nó, theo trục Y của camera. Đặt lên băng tải (chọn băng tải rồi bấm mục trong thư viện, kéo thả lên băng, hay `sim.line.add({ on })` không có `rot`), camera được xoay sẵn 90° quanh Z để đường quét nằm ngang băng; **Line Light** cũng được xoay như vậy, nằm dọc theo đường quét. Camera hay đèn đã ở trên băng mà đổi sang Line-scan / Line light (ô **Camera type** / **Light type** hay `sim.line.update`) khi còn ở góc 0 cũng được xoay 90° như thế, trong cùng một bước Undo; nếu đã xoay góc khác thì giữ nguyên. Ở chỗ khác, tự xoay sao cho trục Y của camera theo hướng sản phẩm chạy.',
        'Sản phẩm được chụp khi đi hết qua đường quét (mép trước tới, mép sau rời đi ở phía bên kia). Ảnh "whole" khi sản phẩm luôn nằm trong bề rộng đường quét, rõ nét khi mặt trên trong Working distance ± Depth of field / 2. Sản phẩm đã nằm trên đường quét lúc bắt đầu chạy, bị lấy đi giữa chừng hay quay lại phía nó đến là ảnh hỏng (none).',
        '**Line trigger = Encoder**: mỗi dòng ứng với một bước dịch của băng (encoder gắn trên băng), nên pixel vuông ở mọi tốc độ (aspect = 1), miễn tốc độ không vượt Max line rate × mm/pixel.',
        '**Free-run**: camera quét đều ở Max line rate. Băng nhanh hơn tốc độ "pixel vuông" thì ảnh bị nén theo chiều chạy (aspect > 1), chậm hơn thì ảnh bị kéo dài (aspect < 1). Tốc độ dòng cần cho pixel vuông = tốc độ băng ÷ mm/pixel (Properties ghi số dòng/giây cần ở 100 mm/s).',
        '**Trigger**: **Each product that passes** (mỗi sản phẩm đi qua) hoặc **By Line Logic** (luật Camera Trigger "nạp" camera cho sản phẩm kế tiếp). Kết quả dùng với luật **Camera result** như camera thường: xem [[automation]].',
        '**View Through Camera** của camera line-scan cho khung nhìn cao bằng 1/8 chiều dài đường quét (camera chỉ có một dòng pixel).',
      ] },
      { h: 'Chọn đèn' },
      { table: [
        ['**Ring light**', 'Ánh sáng đều từ trên, quanh ống kính: bề mặt mờ, nhãn, in ấn, đếm và định vị.'],
        ['**Low-angle ring** (dark field)', 'Ánh sáng gần như nằm ngang: mặt phẳng tối, chỉ cạnh, vết khắc, chữ dập nổi, trầy xước sáng lên.'],
        ['**Dome light**', 'Ánh sáng khuếch tán từ mọi hướng ("trời nhiều mây"): bề mặt cong, bóng, nhăn, lá nhôm, vỉ thuốc.'],
        ['**Flat dome** và **Coaxial**', 'Ánh sáng đi cùng trục ống kính: bề mặt phẳng bóng, khắc laser trên kim loại, mặt wafer.'],
        ['**Backlight**', 'Đặt dưới sản phẩm, chiếu ngược lên camera: biên dạng (silhouette), lỗ, đo kích thước, có/không có chi tiết.'],
        ['**Bar light**', 'Chiếu xiên từ một phía (chỉnh **Tilt**): làm nổi gờ, vết lõm theo một hướng; ghép 2–4 thanh cho vùng lớn.'],
        ['**Spot light**', 'Vùng nhỏ, cường độ cao.'],
        ['**Line light**', 'Dải sáng hẹp, rất sáng, đi kèm camera line-scan: đặt dọc theo đường quét.'],
      ], head: ['Đèn', 'Khi nào dùng'] },
      { h: 'Bước sóng (Colour / wavelength)' },
      { ul: [
        '**Đỏ 625 nm**: phổ biến nhất, tăng tương phản trên nền đỏ/vàng, ít bị ánh sáng xung quanh ảnh hưởng khi có kính lọc.',
        '**Xanh dương 470 nm**: bề mặt kim loại, chi tiết nhỏ (bước sóng ngắn cho ảnh nét hơn). Xanh lá 525 nm: tương phản trên nền đỏ, xanh.',
        '**Hồng ngoại 850 nm**: giảm ảnh hưởng của màu in, xuyên qua một số loại nhựa và bao bì. **UV 365 nm**: làm phát quang keo, dầu, mực UV.',
        'Màu và trạng thái On/Off của đèn hiện trong 3D nhưng **chưa ảnh hưởng** kết quả kiểm tra của camera.',
      ] },
    ],
  },
  {
    id: 'record', title: 'Quay video', modes: [], summary: 'Record: quay vùng 3D thành MP4 hoặc WebM.',
    blocks: [
      { p: 'Nút **Record** trong thanh Motion Study quay lại đúng những gì vùng 3D đang hiện: chạy mô phỏng, xoay, zoom, pan, đổi hướng nhìn hay Zoom to Fit trong lúc quay đều có trong video.' },
      { ol: [
        'Bấm **Record**. Nút thành màu đỏ ghi `Stop 0:12`, góc dưới trái vùng vẽ có nhãn REC (nhãn này không vào video).',
        'Bấm **Play**, xoay hoặc zoom khung nhìn tùy ý.',
        'Bấm **Stop** (hoặc bấm nhãn REC): video được lưu thành `<tên-hệ-thống>-<ngày>-<giờ>.mp4`.',
      ] },
      { ul: [
        'MP4 (H.264) khi trình duyệt quay được (Chrome, Edge bản mới, Safari), không thì WebM (ví dụ Firefox). 30 hình/giây, kích thước bằng vùng vẽ.',
        'Chỉ vùng 3D được quay: thanh xem nổi, nhãn kích thước và thông báo không có trong video.',
        'Đóng tab khi đang quay thì app hỏi lại, vì video chưa được lưu.',
      ] },
    ],
  },
  {
    id: 'keys', title: 'Phím tắt', modes: [], summary: 'Mọi phím tắt của Layout, Assembly, Library, Part và Sketch.',
    blocks: [
      { h: 'Chung' },
      { table: [
        ['F1', 'Mở Help (đúng chủ đề của môi trường đang làm)'], ['Esc', 'Đóng Help, hộp thoại, menu; bỏ chọn'],
        ['Ctrl+Z', 'Undo'], ['Ctrl+Y, Ctrl+Shift+Z', 'Redo'], ['Ctrl+S', 'Save (Layout: dây chuyền `.json`; Assembly: `.asm.json`; Library: `.component.json`; Part: **Save Part**, `.part.json`)'],
        ['Alt+← / Alt+→', 'Trong Help: **Back** / **Forward** (chủ đề trước / sau)'],
      ], head: ['Phím', 'Lệnh'] },
      { h: 'Layout, Assembly, Library' },
      { table: [
        ['Space', '**Play** / **Pause**'], ['Home', '**Reset**'], ['.', '**Step** (0,1 s)'],
        ['V', '**Select**'], ['W', '**Move** (mũi tên 3 trục)'], ['E', '**Rotate** (vòng xoay 3 trục)'],
        ['M hoặc G', '**Mate**'], ['Enter', 'OK của Mate PropertyManager'], ['Esc', 'Cancel của Mate, đóng **Measure**, hoặc bỏ chọn'],
        ['U', '**Detach**'], ['Delete, Backspace', '**Delete** component đang chọn'], ['Ctrl+D', '**Copy**'],
        ['R / Shift+R', 'Xoay 15° quanh trục đứng / ngược lại'],
        ['Mũi tên', 'Dời 10 mm theo X, Y (Shift: 1 mm)'], ['PageUp / PageDown', 'Dời theo Z'],
        ['F', '**Zoom to Fit**'], ['1, 2, 3, 4', '**Isometric**, **Top**, **Front**, **Right**'],
        ['Phím menu (ContextMenu)', 'Menu chuột phải của component đang chọn'],
      ], head: ['Phím', 'Lệnh'] },
      { h: 'Part' },
      { table: [
        ['Enter', 'OK của feature PropertyManager, hoặc **Exit Sketch**'], ['Esc', 'Cancel feature, bỏ công cụ, bỏ chọn'],
        ['Delete, Backspace', 'Xóa phần đang chọn trong sketch, hoặc feature đang chọn trên cây'],
        ['N', '**Normal To**'], ['1', '**Isometric**'], ['F', '**Zoom to Fit**'],
      ], head: ['Phím', 'Lệnh'] },
      { h: 'Sketch' },
      { table: [
        ['L', '**Line**'], ['R', '**Corner Rectangle**'], ['C', '**Circle**'], ['A', '**3 Point Arc**'],
        ['D', '**Smart Dimension**'], ['T', '**Trim Entities**'], ['S', '**Select**'],
        ['Shift (giữ khi vẽ)', 'Tắt bắt điểm và lưới'], ['Ctrl+click', 'Chọn thêm nét'],
        ['Hộp Modify: Enter / Esc', 'Nhận / trả lại giá trị cũ'], ['Hộp Modify: ↑ ↓, con lăn', 'Tăng giảm 1 (Shift: 0,1)'],
      ], head: ['Phím', 'Lệnh'] },
    ],
  },
  {
    id: 'ui', title: 'Giao diện', modes: [], summary: 'Giao diện sáng/tối, hướng nhìn, điều khiển camera, thanh trạng thái.',
    blocks: [
      { h: 'Bố cục' },
      { ul: [
        'Thanh trên cùng: tên hệ thống, các nút New, Open, Save, Undo, Redo, Export PNG (rê chuột để xem tên), chuyển môi trường, nút giao diện sáng/tối (mặt trăng/mặt trời) và **?** (Help).',
        '**CommandManager**: lệnh icon lớn; hàng tab bên dưới (Layout/Assembly/Library, hoặc Features/Sketch trong Part).',
        'Bên trái: **Properties** và **Assembly Tree** (trong Part: FeatureManager và PropertyManager). Bên phải: **Component Library**.',
        'Góc xác nhận trên phải vùng 3D: ✓ OK và ✕ Cancel khi đang mở feature hay Mate, ✓ Exit Sketch khi đang phác thảo.',
        'Thanh trạng thái: gợi ý cho lệnh đang dùng, tọa độ, các nút bật tắt **Grid**, **Snap**, **Field of View**, **Building**, **Shadows**, **Origin**, số component và môi trường đang sửa.',
      ] },
      { h: 'Giao diện sáng và tối' },
      { p: 'Giao diện tối là mặc định. Nút mặt trăng/mặt trời trên thanh trên cùng đổi sang giao diện sáng (nền trắng chữ đen như SolidWorks); lựa chọn được giữ trong trình duyệt. Help cũng đổi màu theo.' },
      { h: 'Hướng nhìn' },
      { p: 'Thanh xem nổi phía trên vùng 3D: **Zoom to Fit** (F), **Isometric** (1), **Top** (2), **Front** (3), **Right** (4); trong Part có **Normal To** (N), **Isometric** và **Hide/Show Planes**.' },
      { h: 'Điều khiển camera' },
      { table: [
        ['Kéo chuột trái trên nền', 'Xoay quanh mô hình'], ['Kéo chuột phải hoặc chuột giữa', 'Pan (điểm dưới con trỏ đi theo con trỏ)'],
        ['Lăn chuột', 'Zoom khoảng 15% mỗi nấc về phía con trỏ'], ['Chuột phải (không kéo)', 'Menu ngữ cảnh'],
      ], head: ['Thao tác', 'Kết quả'] },
      { p: '**Origin** bật tắt hệ trục toàn cục; nút trục ở cuối mỗi dòng Assembly Tree bật hệ trục riêng của từng chi tiết (X đỏ, Y xanh lá, Z xanh dương). **Shadows** tắt mặc định để nhẹ GPU. Vùng vẽ chỉ vẽ lại khi có thay đổi.' },
    ],
  },
  {
    id: 'api', title: 'API cho agent', modes: [], summary: 'window.sim: điều khiển app bằng mã (cho AI agent và script).',
    blocks: [
      { p: 'Mọi thao tác chính của app có một hàm trong đối tượng `window.sim`, để AI agent hay script tự động làm việc với app: bố trí dây chuyền, lắp ráp, vẽ part, chạy mô phỏng, đọc vị trí, chụp ảnh. Mỗi hàm đi qua đúng đường của giao diện, nên Undo/Redo, lưu và vẽ lại đều như khi người dùng bấm.' },
      { ul: [
        'Đối số và kết quả là JSON thuần; id là chuỗi; đơn vị mm, độ, giây; trục Z hướng lên.',
        'Tên thống nhất: `list` / `get` / `add` / `update(id, patch)` / `remove(id)` ở mọi namespace; mọi `remove` trả `{ removed: [ids] }`; trạng thái bật/tắt (`fixed`, `hidden`, `suppressed`, `rigid`, `enabled`, `favourite`) là boolean trong `update`, không có hàm riêng.',
        'Lỗi là `SimError` có `code` (BAD_ARG, NOT_FOUND, WRONG_MODE, RUNNING, BUSY, REFUSED, ABORTED, TIMEOUT, UNSUPPORTED, INTERNAL), message nói cách sửa và `details: { retry, fix? }`: chỉ BUSY đáng thử lại; `fix` là lệnh cần gọi trước (ví dụ `sim.run.reset()`). ABORTED: người dùng bấm Stop trên batch của bạn; TIMEOUT: batch chạy quá giới hạn thời gian; cả hai đều đã trả lại mọi thay đổi và không nên thử lại y nguyên.',
        'Hàm có `async: true` trong `sim.describe()` luôn trả về Promise; hàm khác không bao giờ.',
        'Đối số tuỳ chọn hay trường của `opts` là `null` thì như bỏ trống (dùng mặc định); đối số bắt buộc là `null` thì `BAD_ARG`. Trong `patch`, `null` tuỳ trường: trường có thể trống thì bị xoá (ví dụ `dir2` của pattern), trường luôn phải có giá trị thì `BAD_ARG` (ví dụ `sim.part.updateFeature(id, { sketch: null })`).',
        '`sim.describe()` là tài liệu tra cứu duy nhất cho máy: mọi hàm với tham số, kết quả và ví dụ; `sim.describe(\'logic\')` một namespace, `sim.describe(\'logic.add\')` một hàm. Quy ước đầy đủ ở mục **Quy ước của API** bên dưới và trong `docs/API.md`.',
        'Gọi một hàm chuyển môi trường (`sim.app.setMode`, `sim.assembly.open`, `sim.part.open`, `sim.library.edit`, `sim.library.openInAssembly`, các hàm `close`) khi mô phỏng đang chạy hay đang dừng giữa chừng thì bị từ chối (`RUNNING`, sửa bằng `sim.run.reset()`), khi Mate PropertyManager đang mở thì `REFUSED` (sửa bằng `sim.mates.cancel()`). Các nút trên giao diện thì tự Reset hay tự đóng PropertyManager như trước.',
        '`sim.app.batch(fn)` gom các lệnh thành một bước Undo, được cả hoặc không gì cả: hỏng thì mọi thay đổi được trả lại. Chỉ batch ngoài cùng là một giao dịch: batch mở trong lúc một batch khác đang chạy (batch lồng nhau, trước hay sau `await`, hay từ nơi khác) nhập vào batch ngoài, không tự trả lại gì. Promise của nó trả giá trị của fn, hoặc bị từ chối với lỗi của fn hay lỗi đầu tiên không được bắt của các lệnh fn gọi trước `await` đầu tiên; lệnh không `await` gọi sau một `await` thuộc batch ngoài cùng, nên trong fn lồng nhau hãy `await` hoặc `.catch` mọi lệnh sau `await` đầu tiên. Không bắt lỗi của batch lồng nhau thì batch ngoài hỏng và trả lại tất cả; bắt (`.catch`, `try`) thì batch ngoài chạy tiếp và giữ mọi thay đổi. Trong lúc batch chạy, lệnh đổi môi trường (`setMode`, `open`, `close`, `loadDocument` sang môi trường khác) bị từ chối (`REFUSED`). Batch có giới hạn thời gian: `sim.app.batch(fn, { timeout })` tính bằng giây, mặc định 120; quá giờ thì batch bị dừng với lỗi `TIMEOUT` và mọi thay đổi được trả lại. fn được gọi với `{ signal }` (một `AbortSignal` bị hủy lúc batch bị dừng): JavaScript không dừng được fn, nên sau mỗi `await` hãy xem `signal.aborted` rồi thoát. Đừng bao giờ `await` trong fn một thứ chỉ đến sau khi batch xong (sự kiện `change` hay `batch`, `state().batch` thành false, người dùng): fn sẽ chờ đến hết giờ.',
        'Người dùng và agent cùng lúc: lệnh Part làm đổi part khi người dùng đang mở hộp **Modify** của một kích thước thì đóng hộp trước: giá trị mới gõ mà chưa áp dụng bị bỏ, giá trị đã thử bằng Rebuild giữ thành một bước Undo riêng, lệnh API là một bước của nó (Cancel của hộp không bao giờ trả lại thay đổi của API).',
        'Trong lúc một batch của agent đang chạy, các lệnh sửa của người dùng trên giao diện (nút trên thanh công cụ và ribbon, phím tắt như Ctrl+D, Delete, Ctrl+Z, đổi môi trường, mở hộp **Modify**, kéo chi tiết hay hình vẽ, ô Properties, PropertyManager làm đổi tài liệu) tạm không chạy: app chỉ báo "An agent is making changes. Try again in a moment."; làm lại khi batch xong. Xem vẫn được: xoay camera, chọn, Help, Measure, Statistics. Batch hỏng sau khi người dùng đã thấy thay đổi của nó thì app báo thay đổi đó được trả lại. Agent và script: `sim.app.state().batch` là true khi một batch đang chạy (của bất kỳ client nào) và sự kiện `batch` báo lúc bắt đầu và kết thúc; chỉ bắt đầu batch của mình khi nó là false, để mỗi lúc chỉ một client làm việc. Khi batch giữ các lệnh sửa, app hiện một thanh nhỏ "Agent working…" có nút **Stop**: bấm Stop thì batch bị dừng với lỗi `ABORTED` và mọi thay đổi của nó được trả lại, người dùng lấy lại app ngay. Lệnh của batch bị dừng xong muộn hơn cũng bị từ chối với cùng mã và không đổi gì; `ABORTED` và `TIMEOUT` có `details.retry` false. Trong lúc batch chạy vẫn lưu và xuất file được (Save, Ctrl+S, Export, STEP, CSV, Pack and Go, video), mở Line Logic, đánh dấu Favourites và chọn nhiều linh kiện trong thư viện; ô người dùng đã gõ mà bị giữ thì hiện lại giá trị của tài liệu. Sau Stop, app có thể cần tới 10 giây để các lệnh đang chạy dừng hẳn rồi mới trả lại; batch tiếp theo luôn là một batch đầy đủ. Lệnh gọi trong khoảng đó bị từ chối với cùng mã và `details.stopping: true`: client khác (không thuộc batch bị dừng) thử lại khi `sim.app.state().batch` là false. Sự kiện `batch` có `seq` (số thứ tự của batch, giống nhau ở start và end); mỗi sự kiện đến mọi handler trước sự kiện kế tiếp, nên mọi client thấy cùng một thứ tự.',
        'Cách đặt thiết bị (khung tọa độ, `opts.on`, ống kính camera nằm dưới gốc 100 mm, hướng đẩy của Reject Pusher, `fired` của luật) ở mục Đặt thiết bị bên dưới; bảng preset và tham số ở mục Preset và tham số.',
      ] },
      { h: 'Ví dụ: một dây chuyền nhỏ' },
      { code: EXAMPLE },
      { h: 'Ví dụ: trạm kiểm tra và loại NG' },
      { p: 'Cảm biến quang kích camera, kết quả NG của camera bắn Reject Pusher; chạy 30 giây rồi đọc số liệu và nhật ký (xem [[automation]]).' },
      { code: STATION_EXAMPLE },
    ],
  },
];

// Plain text of a topic, for search and for the API (no markup).
export function topicText(t) {
  const strip = s => String(s).replace(/\*\*(.+?)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1').replace(/\[\[([\w-]+)(?:\|([^\]]+))?\]\]/g, (_, id, l) => l || (TOPICS.find(x => x.id === id) || { title: id }).title);
  const out = [t.title, t.summary];
  for (const b of t.blocks) {
    if (b.h) out.push(b.h); if (b.p) out.push(b.p); if (b.note) out.push(b.note); if (b.code) out.push(b.code); if (b.text) out.push(b.text);
    for (const k of ['ul', 'ol']) if (b[k]) out.push(...b[k]);
    if (b.table) { if (b.head) out.push(b.head.join(' · ')); for (const r of b.table) out.push(r.join(' · ')); }
  }
  return out.map(strip).join('\n');
}
// The topic opened first in a mode ('line', 'assembly', 'library', 'part', 'sketch').
export const topicFor = mode => (TOPICS.find(t => t.modes.includes(mode)) || TOPICS[0]).id;
