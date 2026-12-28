# 浏览器求解与 ONNX 接口

[项目首页](../README.md) · [开发指南](DEVELOPMENT.md) · [数值约定](NUMERICS.md) · [模型接口](#model) · [复现检查](#verify)

## 在浏览器内计算

页面打开后默认展示原生 Metal 参考库。点顶部 **浏览器求解**，选试件、来流速度、网格与设备。初次建议选择 0.5 mm 和 WebGPU。求解器先生成几何并推进流场，再求耦合温度。热场的 100 W 参考温升会按照页面上的功率与进风温度换算。

![浏览器求解设置面板](../results/web-panel.png)

- **继续观察**　按「后台计算」或关闭面板，求解线程继续工作。顶部按钮显示流场进度或传热阶段。再次打开可取消，结果就绪时点「查看结果」。刷新、关闭标签页或取消会中止当前计算。
- **比较同组方案**　在结果下方点「＋ 求解」可沿用风速、网格并切换布局。奖杯只比较同一来源组、风速和网格下已求出的候选。原生参考库与浏览器结果分开，CPU 与 GPU 路径都归入浏览器组。当前结果右侧的「Wasm」按钮可查看数值检查。
- **保存和返回**　结果按布局、风速和网格保留最近七组，同一组合再次完成时覆盖旧版本。浏览器求解面板列出本页记录。「重置」或「返回参考库」切回资料库。关页前通过「导出数据」分别保存场的 JSON 和 BIN，两者需配对。下载的场用于离线分析，页面暂未提供导入操作。
- **低配置设备**　可以只读参考场。没有可用的 WebGPU 时可手选单线程 CPU 做标准网格求解，耗时较长。内存不足时应缩小网格规模或关闭其他任务。加密模式仅开放 WebGPU，单个分布函数缓冲区需容纳 941,359,104 字节。满足缓冲区上限的设备仍可能受可用内存限制。

## 手工编辑与反向对比

[设计台](EDITOR.md)直接使用已打包的 Wasm、Worker 与三维渲染器。设计台采用 0.5 mm 网格。输入设计经验证后，按每片五个半毫米整数写入 `design_buffer()`，再调用 `init_design(count, speed)`。CPU 和 GPU 均读取同一份掩码。每次修改几何或速度都会终止未完成的旧任务，避免异步结果覆盖新设计。两个候选依次复算，比较只使用同网格、同风速、同设备路径的结果。

## 静态托管

交付的目录已包含编译产物。[FinLab-Web.zip](../FinLab-Web.zip) 解压后根目录直接包含 index.html。把选定目录的**内容**放在站点根目录或子目录，使用 HTTPS，或在本机用 HTTP 回环地址。页面按相对路径访问模块、Worker、Wasm、GLB、清单与场数据。模块以 JavaScript MIME 类型返回，Wasm 推荐 `application/wasm`。不要将缺失文件重写成 HTML。浏览器约束见 [WorkerNavigator.gpu](https://developer.mozilla.org/en-US/docs/Web/API/WorkerNavigator/gpu)。

| 目录或命令 | 开箱可用内容 | 求解路径 |
|---|---|---|
| [web/](../web/) | 约 34 MB。一个默认直板场、21 个标准网格参考读数、几何与求解器。点缺少场文件的方案会打开计算面板 | 浏览器 |
| [public/](../public/) | 约 1.2 GB。交付时有 21 个标准场和 3 个加密场 | 浏览器 |
| `node server.mjs` | 完整 public，端口默认 4178。动态生成 `cases.json`，与 `/api/cases` 同源 | 浏览器，另可在受支持的 Mac 上调用原有 Metal 加密任务 |

```sh
python3 -m http.server 8080 --bind 127.0.0.1 --directory web
# 浏览器访问 http://127.0.0.1:8080/
```

修改源码并重新构建后，可以在项目根目录执行下列命令刷新压缩包。

```sh
python3 -c "import shutil; shutil.make_archive('FinLab-Web', 'zip', 'web')"
```

纯静态模式没有任务 API。浏览器计算不会调用 `/api/refine`，也不向服务器上传计算结果。三个入口的初始显示都使用参考库。轻量包若未收录指定的三维场，会保留默认场直至用户发起并完成计算。

## 从源码重建

本项目使用 Node.js 22.20.0、Rust 1.91.0 和 Chrome 验证。Rust crate 没有第三方依赖，构建用标准 Cargo 目标，无需安装 wasm-pack。

```sh
npm ci
rustup target add wasm32-unknown-unknown
npm run build:web
npm start
```

[构建脚本](../sim/rust/build.mjs) 从同一 crate 分别编译标准版与带 `fine` 特性的加密版，输出 `public/finlab.wasm` 和 `public/finlab-fine.wasm`。[前端打包](../build.mjs) 内联 WGSL 至 Worker，扫描 `public/data/*.json` 生成静态清单和模型样本，再复制部署文件到 `web/`。新增原生算例后也要更新静态清单。

| 改动 | 最小构建命令 |
|---|---|
| 只改 Rust，更新 public 的 Wasm | `npm run build:sim` |
| 改 JS、WGSL，或静态清单过时 | `npm run build` |
| 刷新轻量包并复用现有 Wasm | `node build.mjs --web` |
| 重新生成两套 Wasm 和两套页面 | `npm run build:web` |

## 数值实现

| 阶段 | 代码 | 职责 |
|---|---|---|
| 场初始化 | [lib.rs](../sim/rust/src/lib.rs) | 格心固体掩码、单位、Wasm 导出和 int16 打包 |
| 流动 | [flow.rs](../sim/rust/src/flow.rs) · [flow.wgsl](../sim/rust/flow.wgsl) | Rust 提供 D3Q19 方向、物性、恒流控制、统计和 CPU 实现。GPU 内核执行迁移、正则化碰撞、Smagorinsky 亚格子黏度、采样和归约 |
| 传热 | [heat.rs](../sim/rust/src/heat.rs) | Rust 投影面通量，迭代空气能量方程与铝材导热方程。铝材用双精度、不完全 Cholesky 预条件共轭梯度 |
| 调度 | [worker.js](../sim/rust/worker.js) | 从 Wasm 读取方向表展开 WGSL，分配设备缓冲区，提交计算，回传进度和可转移的场数据 |
| 展示 | [compute.js](../src/compute.js) · [main.js](../src/main.js) | 参数、取消、缓存、选取结果。复用参考场的采样、流线、剖面和探针 |

| 网格 | 格点数 | 流动步数 | 采样帧数 | 场文件字节 |
|---|---:|---:|---:|---:|
| 0.5 mm | 1,548,288 | 14,400 | 676 | 28,311,552 |
| 0.25 mm | 12,386,304 | 28,800 | 1,352 | 226,492,416 |

每个 Worker 独占一个 Wasm 实例。流场的两份分布函数留在 GPU，每 32 步读回工作组速度和，由 Rust 更新驱动力。流动结束只取回统计场和末帧，随后释放计算设备，进入 Rust 热求解。CPU 模式直接调用 `cpu_block`。Wasm 线性内存扩大后旧 TypedArray 视图可能失效，因此每次借用缓冲区都按当前内存重新构造视图。

**发布条件。** 传热外迭代最多 32 轮，峰值变化小于 0.008 K 且界面功率差小于 0.04 W 后追加空气扫掠。要求最大截面流量偏差小于 4%、热量偏差绝对值小于 2.5%、固体残差小于 10⁻⁴，场值有限且可定标。失败时保留上一个场。压降漂移单独展示。网格误差、非稳态采样与实物偏差需另行评估。

导出的 `id` 如 `offset4-1.7`，后缀 `x` 表示加密。JSON 中的 `backend` 为 `gpu` 或 `cpu`，`seconds` 是该次浏览器运行耗时，`duration` 是风洞中的物理时长。BIN 采用与 [Metal 场](NUMERICS.md) 相同的量纲与布局。初始几何、控制和统计口径一致，浮点运算顺序与瞬态轨迹会有差异。

<a id="model"></a>
## ONNX 模型接口

[模型模块](../src/model.js) 以 `finlab/v1` 约定数据。浏览器导出按钮可保存模型样本，构建也会生成 [24 组参考样本](../public/features.json)。其中加密场只有 3 组，无法据此确认跨几何、跨网格的预测精度。

| 张量名 | 类型与形状 | 顺序和单位 |
|---|---|---|
| `features` | float32 [1, 6] | 直板、错列、方针三个独热值，节距 mm、来流 m/s、网格 mm |
| `targets` | float32 [1, 2] | 热阻 K/W、压降 Pa |

输入保留物理单位。定物性下，热阻采用 100 W 温升除以 100，预测后可用进风温度加功率乘热阻换算峰温。其他尺寸和材料固定。改变结构、物性、边界或归一化时需升级版本。样本的 `source` 与 `checks` 便于按来源和数值质量筛选，建议按几何或工况留出验证集，避免同工况跨后端泄漏。

静态包内含 [散热片模型](MODEL.md)和拟合系数。可以在自己的模块中注入 [ONNX Runtime Web](https://onnxruntime.ai/docs/get-started/with-javascript/web.html) 的 [InferenceSession](https://onnxruntime.ai/docs/api/js/interfaces/InferenceSession.html)。例如将运行时与 Wasm 配套文件置于本地 `ort/`，再加载如下代码。

```js
import * as ort from './ort/ort.wasm.min.mjs';
import {predict} from './model.js';
const session = await ort.InferenceSession.create('./fins.onnx', {
  executionProviders: ['wasm']
});
try {
  const estimate = await predict(session, ort.Tensor, {
    mode: 'offset', pitch: 4, speed: 1.7, res: 2
  });
  console.log(estimate.source, estimate.resistance, estimate.dp);
} finally {
  await session.release();
}
```

网页直接计算与 ONNX 等价的公式，默认无需加载运行时。返回值带 `source: 'prediction'`，独立于模拟结果。仅接受七种已知布局、1 至 3 m/s 和 0.5 mm 网格。域外输入由适配器拒绝。实测 Chrome 在 147 个有效输入点上通过了 ONNX 与网页公式的一致性检查。独立的数值复算误差见[模型验证](MODEL.md)。

<a id="verify"></a>
## 复现检查

从项目根目录执行，下列命令中仅 `tests/solver.mjs` 需要事先启动完整实验服务。长时间的 GPU 测试顺序执行可减小资源争用。计时随硬件、并发和浏览器调度变化。

| 命令 | 覆盖范围 |
|---|---|
| `npm run test:rust` | 标准网格七种几何的固体体积、定标和 CPU 直管基准 |
| `npm run test:rust -- --features fine` | 加密网格同组检查 |
| `npm run test:wasm` | 在两档编译产物上逐格对照七种几何与三维场的固体判定 |
| `npm run test:web` | 在子目录托管轻量包，检查取消、收起、1.7 m/s 错列求解、三维切换、记录、导出和网络请求 |
| `npm run test:solver` | Wasm CPU 与 WebGPU 直管、5 个代表工况的浏览器与 Metal 对比 |
| `npm run test:solver -- --all` | 全部 21 个标准网格工况 |
| `npm run test:solver -- --fine` | 直板 3 mm 净距、2 m/s 的加密工况 |
| `npm test` | 选型范围、模型接口异常处理、留出指标、参考库全部 24 个场 |
| `npm run test:design` | 对照两档 Wasm 掩码、七种模板和自定义高度 |
| `npm run test:editor` | Chrome 编辑、双目标反向比较、两次真实 WebGPU 求解和结果切换 |
| `npm run test:selector` | 运行本地服务后，检查不同窗口宽度、临界预算、降速、下载和复算入口 |
| `npm ci --prefix models --ignore-scripts`，随后 `npm test --prefix models` | 用隔离依赖在真实 Chrome 中运行 [拟合模型推理检查](../models/smoke.mjs) |

直管在 0.5 mm 下的解析压降梯度为 1.137259 Pa/m，参考 Metal 为 1.184673 Pa/m，Wasm CPU 为 1.184698 Pa/m，Wasm 配合 WebGPU 为 1.184675 Pa/m。误差约 4.17%。0.25 mm 的 Rust CPU 与 Metal 约为 1.14883 Pa/m，误差降至约 1.02%。这些检查只覆盖直管，不能替代鳍片实测。

[静态页面测试记录](../results/web-ui.json) 含首屏以来的请求路径及自定义风速结果。复现时页面仅请求了默认直板二进制场，错列场完全在浏览器内生成。

<!-- check:start -->
### 后端一致性附图

![21 个标准网格工况的逐布局压降与最高铝温差异](figures/web-check.svg)

在本机 Chrome 159.0.8154.113 的 21 个标准算例中，最大压降相对差为 **0.478%**（pin6-1），最大铝温绝对差为 **0.100 °C**（pin6-1）。压降以相同网格的 Metal 值为分母。温度按 65 W 和 25 °C 换算。

检查风速与湍流强度时，先分别取每个场的统计量，再对同工况作差。21 组中，最大时均风速的差最多为 0.124 m/s。湍流强度全域均值（固体取零）的差最多为 0.301 个百分点，峰值的差最多为 4.294 个百分点。局部极值对采样和扰动更敏感，这些汇总量不能证明瞬时涡结构逐格一致。

另选 3 mm 净距直板、2 m/s 复算加密网格。两档网格的同一工况如下。

| 格距 | WebGPU 压降 | Metal 压降 | WebGPU 铝温 | Metal 铝温 | 浏览器热量偏差 |
|---|---:|---:|---:|---:|---:|
| 0.5 mm | 22.827 Pa | 22.736 Pa | 79.986 °C | 79.985 °C | -0.372% |
| 0.25 mm | 7.909 Pa | 7.903 Pa | 83.270 °C | 83.275 °C | -0.349% |

这两行分别检验实现一致性。跨行观察到的变化反映网格敏感性。不能据此推断所有布局已经收敛，也不能代替实体风洞标定。

[下载逐工况 CSV](data/web-check.csv) · [标准网格记录](../results/web-all.json) · [加密网格记录](../results/web-fine.json)

两项批量测试结束后，运行 `npm run report:web` 可从本地结果刷新本节、附图和 CSV。计时数据受并发测试影响。
<!-- check:end -->
