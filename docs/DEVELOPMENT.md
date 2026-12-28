# FinLab 开发指南

[返回项目](../README.md) · [数值与数据约定](NUMERICS.md) · [Web 求解和 ONNX](WEB.md) · [论文源文](paper.md) · [协作说明](../AGENTS.md)

## 1　先选择运行方式

| 目标 | 环境 | 最短路径 |
|---|---|---|
| 看论文 | 任意现代浏览器 | 双击 `docs/paper.html`，可断网 |
| 看现成的实验 | Node.js 20.11+，Chrome | 在根目录执行 `npm start`，打开 [4178 端口](http://127.0.0.1:4178/) |
| 改网页、图表或做自动化测试 | Node.js 20.11+ 与 npm。浏览器测试使用已安装的 Chrome | 初次开发或锁文件变更后执行 `npm ci`，本项目使用 Node.js 22.20.0 验证 |
| 改场景 | Blender，当前工程由 5.2.3 LTS 生成 | 改 [tunnel.py](../blender/tunnel.py)，从 Blender 后台重建 |
| 在浏览器复算 | 静态 HTTP 本机服务或 HTTPS，推荐支持 WebGPU 的 Chrome | 使用页面顶部「浏览器求解」。两档网格均已提供 Wasm，CPU 只开放标准网格 |
| 改 Rust 或重新生成静态包 | Rust 1.91、wasm32-unknown-unknown、Node.js、npm | [构建和测试](WEB.md)，用 `npm run build:web` 更新部署文件 |
| 按原生流程计算参考场 | 在 Apple Silicon Mac 上验证，需 Metal、clang++ 和系统框架 | 先执行 `sh sim/build.sh`，再按第 4 节复算 |

现成的页面和三维资产已经打包。用 HTTP 提供 `public/` 全量包或 `web/` 轻量包，避免 file 协议对模块和 Worker 的限制。服务仅监听本机，macOS 启动脚本会检查 4178 上的已有实验，再决定是否新建进程。另选端口时用 `PORT=4180 node server.mjs` 并手动打开相应地址。

## 2　从改动定位到文件

| 层次 | 可编辑入口 | 产物与责任 |
|---|---|---|
| 几何 | [blender/tunnel.py](../blender/tunnel.py)、[sim/core.hpp](../sim/core.hpp) | 前者生成展示模型，后者定义计算掩码 |
| 浏览器求解 | [Rust](../sim/rust/src/)、[WGSL](../sim/rust/flow.wgsl)、[Worker](../sim/rust/worker.js)、[面板](../src/compute.js) | 求解、GPU 调度和本页结果管理。见 [Web 求解指南](WEB.md) |
| 鳍片设计台 | [几何与导入](EDITOR.md)、[界面](../src/editor.js)、[反向比较](../src/inverse.js) | 临时几何、撤销栈、两案顺序求解、取消、结果切换 |
| 快速选型 | [训练和复算](MODEL.md)、[公式](../src/surrogate.js)、[窗口](../src/selector.js) | 标准网格固定分组拟合、限压预选和独立评估 |
| 模型 | [model.js](../src/model.js) | 特征顺序、目标、版本化样本和可注入的 ONNX 会话 |
| 原生流动 | [metal.mm](../sim/metal.mm)、[flow.metal](../sim/flow.metal) | 主机调度、恒流控制、GPU 碰撞迁移及采样 |
| 传热 | [heat.cpp](../sim/heat.cpp)、[main.cpp](../sim/main.cpp)、[export.hpp](../sim/export.hpp) | 求解温升、保存中间量、发布 JSON 与 BIN |
| 服务 | [server.mjs](../server.mjs) | 读取清单、提供本地静态文件、启动单个加密任务 |
| 交互 | [main.js](../src/main.js)、[index.html](../public/index.html)、[style.css](../public/style.css) | 工况状态、切换、探针、比较、导出 |
| 场与图形 | [field.js](../src/field.js)、[scene.js](../src/scene.js)、[isofield.js](../src/isofield.js)、[profile.js](../src/profile.js) | 格点解码、流线积分、光照和剖切、等值面、沿程积分 |
| 文档 | [论文正文](paper.md)、[构建脚本](tools/build.mjs) | 论文 HTML、图表、可下载数据和文档检查 |

### 前端迭代

```sh
npm ci
npm run build
npm start
```

修改 JS 后重新执行构建并刷新页面。HTML 与 CSS 由服务直接读取。[构建入口](../build.mjs) 把 Three.js 映射到 WebGPU 版本，并打包成 `public/app.js`。URL 查询参数 `?gl=1` 强制 WebGL 2，`?case=offset4-2x` 直达指定场，也可组合使用。清单缺少该识别码时页面回到标准直板算例。

轻量目录还需要执行 `node build.mjs --web`。该命令复用现有 Wasm。修改 Rust 后执行 `npm run build:web` 重新编译两档网格。

### 本地服务接口

| 请求 | 用途及注意事项 |
|---|---|
| `GET /cases.json` 或 `GET /api/cases` | 返回 `cases`、`job`、`canSolve`。后者只判断操作系统与 CPU 架构。JSON 解析成功不保证同名 BIN 完整 |
| `GET /data/<id>.bin` | 获取格点场。一个标准场 28,311,552 B，加密场 226,492,416 B |
| `POST /api/refine?id=plate4-2` | 网页按钮提交同源请求并带 `X-FinLab: refine`。参数为标准识别码。返回任务后页面轮询清单，任务运行中或目标已有 JSON 时返回 409。错误请求返回 400 或 403 |

每个服务进程同时跟踪一项加密作业，进度保存在内存。多进程共用同一工作目录时无法互相协调。算例落盘后清单会再次从文件读取。重启服务不会恢复先前的进度记录。

<a id="geometry"></a>
## 3　添加一种鳍片布局

只需要试验一组自定义矩形片时，用 [设计台](EDITOR.md) 即可。它经独立的 Wasm 接口生成掩码，不会增加新的标准标签或覆盖 Metal 数据。以下步骤用于扩展固定参考库。

1. **固定几何含义。** 先给出底板边界、节距、厚度、段长与边缘截断规则。格心位于 `(i + 0.5) Δx`，世界坐标原点在底板顶面中心。保持两档网格下固体体积一致。
2. **同步几何。** 在 `sim/core.hpp` 与 `sim/rust/src/lib.rs` 的 Grid、`src/field.js` 的 Field.solid 和 `blender/tunnel.py` 同时表达布局。脚本把网页坐标 (x, y, z) 映射到 Blender (x, −z, y)。导出后根组名应等于布局名加节距，如 `offset4`。
3. **接通入口。** 更新 `sim/main.cpp` 参数检查、`sim/rust/worker.js` 布局映射、`src/model.js` 特征版本、`sim/batch.sh` 任务列表、`server.mjs` 加密白名单及解析、`src/field.js` 中 CASES/TYPES、`src/main.js` 的布局图标与间距选项。当前解析器按末尾一位数字取节距，多位数要同时修改。
4. **重建并验证。** 新布局使用独立算例名。核对 `tests/verify.mjs` 中的理论体积和 `tests/browser.mjs` 中的方案顺序、数量、导出行数。打开水平与横向剖面，检查固体边缘、读数和流线遮挡。

```sh
/Applications/Blender.app/Contents/MacOS/Blender -b -P blender/tunnel.py
```

脚本会重写 `blender/WindTunnel.blend` 和 `public/tunnel.glb`。如需保留在 Blender 内手工改过的版本，先另存。试验台装饰、倒角及紧固件不参与计算。

## 4　复算和数据发布

先在项目根目录用独立工作目录验证一组。下面只复制求解源码，生成的新场与原有网页清单分离。

```sh
work="$(mktemp -d)"
mkdir -p "$work/sim" "$work/results" "$work/public/data"
cp sim/*.hpp sim/*.cpp sim/*.mm sim/*.metal sim/build.sh "$work/sim/"
(
  cd "$work" || exit 1
  sh sim/build.sh
  ./sim/finlab plate 4 2 2 results/plate4-2
)
printf '%s\n' "$work"
```

参数依次为布局、节距 mm、风速 m/s、每毫米格数和输出前缀。上例代表 3 mm 净距直板，0.5 mm 网格。精细算例改为 `./sim/finlab plate 4 2 4 results/plate4-2x`。每个精细算例的原始场和网页场合计约 722 MB，另需数 GB 运行内存。

- `results/<id>.raw` 保存本地浮点流动数据。工程不附带这一缓存。首次须完整计算出 RAW，之后仅调整热求解时可用 `REUSE=1` 重跑同一命令。RAW 不校验几何和风速，尺寸相同仍可能对应完全不同的实验。
- `public/data/<id>.bin` 与同名 JSON 先写临时文件，再分别改名。发布时核对识别码、几何、格距、文件长度与测试，成对更新。流动步数可由 `CYCLES` 改写，变更后记录实际时长和采样数。
- 在项目根目录运行 `sh sim/batch.sh` 会编译并补齐缺少 JSON 的标准场。已有 JSON 会跳过，即使 BIN 缺失也会跳过。需要修复时定位单个算例。
- `results/logs/` 保存原生计算日志。保留发布场和元数据后，可清理无需继续复用的 RAW、临时测试输出及编译产物。
- 大型原始场、网页用场和测试截图用途不同。分发浏览器实验时可单独提供静态包。若要通过本地服务更新 Metal 参考库，需携带 `server.mjs`、完整 `public/`、`sim/` 并建立可写的 `results/`。只分发论文时复制单个 HTML 即可。

## 5　按风险选择检查

| 检查 | 命令 | 成功依据及副作用 |
|---|---|---|
| 浏览器求解和模型接口 | [Web 测试矩阵](WEB.md#verify) | 静态子目录、守恒、导出、同网格跨后端差异、ONNX 张量 |
| 场文件完整性 | `npm test` | 逐组读场，检查几何、速度、通量、热量和流线。重写 [comparison.csv](../results/comparison.csv)，末行列出算例数及最大热量偏差 |
| 空管流动 | `sh tests/duct.sh` | 重建测试内核，查看 [duct.log](../results/duct.log) 中三条 DUCT 记录，与解析梯度对照。脚本会打印误差，不自动判定收敛 |
| 网页主路径 | 服务运行后 `node tests/browser.mjs` | [browser.json](../results/browser.json) 记录浏览器、所有标准算例、交互、下载和窗口宽度。默认 4178，脚本也读取 URL 环境变量 |
| 自定义试件 | `npm run test:design` 和本地服务运行后的 `npm run test:editor` | 两档掩码、导出、交互、两案求解和取消。将 [示例记录](../results/editor-case.json) 导入 Blender 后复核鳍片体积为 18,491.625 mm³ |
| 精细场筛选 | `node tests/fine.mjs` | [fine.json](../results/fine.json) 记录三组精细场和读数，脚本还断言 15、9 Pa 选择。固定使用 4178 |
| 论文 | `npm run paper` 后 `npm run check:docs` | 生成本地网页与配图，再验证文件、链接、无网络加载、阈值选择、下载和窄屏 |

浏览器交互回归将截图、导出和报告写入 `results/qa/`。审核后可按需替换 `results/` 中的文档插图和报告。修改实验默认参数或增加精细场后应同步调整测试预期。历史日志只代表对应版本。帧率记录是浏览器动画回调频率，不能等同于求解吞吐。

<a id="paper"></a>
## 6　论文构建

正文在 [paper.md](paper.md)。图表和附录由 [tools/build.mjs](tools/build.mjs) 从汇总表、直管日志和三组加密场生成。标记包围的表格会重建。手工论述写在标记之外，实验条件改变时逐处核对摘要、数值、候选范围和结论。

```sh
npm test
npm run paper
npm run check:docs
```

构建会读取场数据，不调用流动或热求解器。HTML 内嵌 CSS、图表、图像与 CSV，支持 `file://`。论文正文和图表是一次固定实验的记录。若新增加密场，需明确是否纳入论文，更新构建脚本中的样本范围及回归测试后重新出图。Markdown 与配图一起搬运时保留 `docs/figures/`、`docs/data/` 和项目相对路径。
