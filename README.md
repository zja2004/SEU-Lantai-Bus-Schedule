# 🚌 SEU 兰台接驳车时刻表（智能定位版）

东南大学兰台研究生公寓接驳车实时时刻表查询 Web / PWA 应用，基于 [xzh-xzh/shuttle-bus-schedule](https://github.com/xzh-xzh/shuttle-bus-schedule) 复刻并新增**定位智能推荐最近上车点与步行时间估算**功能。

🌐 **在线访问（GitHub Pages）**：https://zja2004.github.io/SEU-Lantai-Bus-Schedule/

## ✨ 核心特性

- 📍 **智能定位最近上车点（新增）**：调用浏览器 Geolocation API，自动判断离当前位置更近的上车点（**兰台研究生公寓** / **北门转盘**），并置顶高亮对应发车方向。
- 🚶 **步行时间粗略估算与赶车提示（新增）**：基于 Haversine 球面距离与经验步行系数估算步行距离与耗时，并结合下一班发车倒计时动态提示 `来得及` / `抓紧出发` / `可能赶不上`。
- 🎯 **实时班次查询**：实时倒计时显示即将发车的班次，支持早高峰循环发车时段识别。
- 📅 **智能节假日与校历调休**：内置东南大学 2026–2027 校历调休预设，支持自定义日期/时间查询与节假日规则导入导出。
- 📱 **桌面端 / 移动端自适应布局**：自动根据设备与窗口尺寸加载对应布局，支持 `?platform=mobile` 或 `?platform=desktop` 手动切换预览。
- 📲 **PWA 与离线查询**：支持添加到手机桌面（Android Chrome/Edge、iPhone Safari），联网缓存后即可离线查询。

## 📍 上车点坐标与估算说明

内置上车点 WGS-84 参考坐标（定义于 `utils/locationUtils.ts`）：

| 上车点 | 对应发车方向 | 参考纬度 (WGS-84) | 参考经度 (WGS-84) |
| --- | --- | --- | --- |
| 兰台研究生公寓 | 从兰台出发 | `31.9028439` | `118.8132272` |
| 北门转盘 | 前往兰台 | `31.8936631` | `118.8186983` |

- 估算方式：将直线距离乘以 `1.25` 绕行系数，再按约 `75 米/分钟`（`4.5 km/h`）普通步行速度粗略换算为步行分钟数（60 米以内提示“约 1 分钟内”），仅作日常赶车参考。
- 定位权限：浏览器地理定位 API 需要 **HTTPS** 或 **`localhost` / `127.0.0.1`** 环境。

## 🚀 本地开发与构建

### 环境要求
- Node.js 24+（或支持 `--experimental-strip-types` 的较新 Node 版本）

### 常用命令

```bash
# 安装依赖
npm install

# 启动本地开发服务器
npm run dev

# 类型检查
npm run type-check

# 校验时刻表与节假日校历数据
npm run validate-data

# 生产构建（生成 PWA 离线缓存）
npm run build

# 校验 PWA 配置与离线资源完整性
npm run validate-pwa

# 本地预览生产构建
npm run preview
```

## 📂 项目结构

```text
.
├── .github/workflows/deploy-pages.yml  # GitHub Pages 自动构建与发布工作流
├── assets/                             # 应用图标资源
├── components/                         # React 组件（含 NearestStopCard、HolidayManager 等）
├── data/                               # 2026-2027 校历节假日预设数据
├── public/icons/                       # PWA 桌面图标
├── scripts/                            # 数据与 PWA 校验脚本
├── utils/                              # 日期、节假日管理与定位步行估算工具
├── App.desktop.tsx                     # 桌面端主页面
├── App.mobile.tsx                      # 移动端主页面
├── App.tsx                             # 降级默认主页面
├── constants.ts                        # 接驳车时刻表数据
└── types.ts                            # TypeScript 类型定义
```

## 🙏 致谢与协议

- 时刻表数据、原始 UI 设计、校历节假日管理与 PWA 方案源自开源项目 [xzh-xzh/shuttle-bus-schedule](https://github.com/xzh-xzh/shuttle-bus-schedule)（MIT License）。
- 本项目继续采用 [MIT License](./LICENSE) 开源。
