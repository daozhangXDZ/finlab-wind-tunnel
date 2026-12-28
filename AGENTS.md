# FinLab 项目协作

作用范围为本目录及子目录。先读 [README](README.md) 了解实验边界，再按任务选择入口。命令均从项目根目录执行。

| 任务 | 先看 | 完成时检查 |
|---|---|---|
| 改界面、三维交互或导出 | [开发指南](docs/DEVELOPMENT.md) 和 `src/main.js` | 修改 JS 后执行 `npm run build`，启动服务后运行 `node tests/browser.mjs`。涉及加密对比再运行 `node tests/fine.mjs` |
| 改 Rust、WGSL、Worker 或静态部署 | [Web 求解指南](docs/WEB.md) | 运行 `npm run build:web`、`npm run test:rust`、`npm run test:wasm`、`npm run test:web`。数值改动按指南复算相应网格 |
| 改散热片选型或拟合公式 | [拟合和验证](docs/MODEL.md) | 保持 1.5 和 2.5 m/s 工况独立。训练只读 21 组原始标准网格摘要。执行训练、评估、Web 构建、ONNX 测试和 `npm run test:selector`。更新误差图表与模型适用范围 |
| 改模型输入、导出标签或 ONNX 接口 | [模型约定](docs/WEB.md#model) | 同步字段版本、样本和 `tests/model.mjs`，通过浏览器 ONNX 测试 |
| 改自定义鳍片设计或反向对比 | [编辑器约定](docs/EDITOR.md) | 同步 `src/design.js`、Rust 掩码、探针和 Blender 导入。运行 `npm run test:design`、`npm run test:editor`。手绘件独立复算，禁止冒用最近样板的预测或场数据 |
| 改鳍片形状、坐标或添加布局 | [几何对齐](docs/DEVELOPMENT.md#geometry) | 同步数值掩码、Blender、前端采样与可选算例。用剖面、固体体积和固体零速度核对同一试件 |
| 改流动、换热、场文件或读数 | [数值与数据约定](docs/NUMERICS.md) | 在隔离目录复算受影响的算例。流动变更还要跑直管基准。用 `npm test` 核对所交付的场和汇总 |
| 改论文、图表或实验结论 | [论文构建](docs/DEVELOPMENT.md#paper) | 修改 `docs/paper.md` 正文或 `docs/tools/`，运行 `npm run paper` 和 `npm run check:docs`，检查离线 HTML 和图表依据 |

## 容易出错的约定

- `web/` 是部署产物。编辑 `src/`、`sim/rust/`、`public/index.html` 或 `public/style.css` 后重建。保留 Metal 参考库、浏览器计算和模型预测的来源标记。
- 浏览器回归的截图和导出放在 `results/qa/`，审核后只将文档引用的图和记录复制到 `results/`。原生计算日志存放在 `results/logs/`，直管基准仍使用 `results/duct.log`。
- 识别码里的数字是节距。例 `plate3-2x` 为 3 mm 节距、2 mm 净距、2 m/s、0.25 mm 网格。坐标用 mm，速度用 m/s。
- 仿真发布会写入 `public/data/`，调用前核对输出名。保留用户已有场和日志。说明文档的排版工作可以直接复用已有场，无需重新求解。
- 同风速、同网格内按压降预算筛选，再比较最高铝温。报告标明候选范围、热边界和网格依赖性。分清数值验证、浏览器检查与实物标定。
- 交付时说明实际执行的验证、未覆盖项和会影响结论的假设。测得新数值后同步检查 README、结果摘要和论文中的引用。
