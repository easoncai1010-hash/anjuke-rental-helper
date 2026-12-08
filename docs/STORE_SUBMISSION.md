# Microsoft Edge Add-ons / Chrome Web Store 上架资料包

本文档整理了上架 **Microsoft Edge 外接程序商店（免费）** 与 **Chrome Web Store** 所需的全部现成文案、权限说明、隐私政策链接和提交流程，直接复制粘贴即可提交审核。

---

## 1. 上传文件与基础信息

- **审核安装包**：本地 `release/anjuke-rental-helper-v1.4.0.zip`（与 GitHub Releases 中同名压缩包一致，根目录直接包含 `manifest.json`、`icons/`、`src/`，不含任何多余开发文件）
- **隐私政策 URL（必填）**：`https://github.com/easoncai1010-hash/anjuke-rental-helper/blob/main/PRIVACY.md`
- **项目主页 / 支持 URL**：`https://github.com/easoncai1010-hash/anjuke-rental-helper`
- **分类建议**：
  - Edge Add-ons：`效率工具 (Productivity)` 或 `购物与生活`
  - Chrome Web Store：`Productivity（效率工具）` / `Workflow & Planning`
- **商店截图素材**（直接使用仓库 `docs/images/` 下的 4 张高清图）：
  1. `docs/images/01-map-view.png`（地图找房 5 色气泡 + 侧边栏 + 悬浮筛选面板）
  2. `docs/images/02-list-view.png`（列表页左侧大标 + 中介一房多发识别）
  3. `docs/images/03-compare-table.png`（横向看房对比表 + 性价比最高 + Excel 导出）
  4. `docs/images/04-popup-priority.png`（重点小区高优监控 + 新房提醒收件箱）
- **商店图标**：`icons/icon128.png`（128×128 px PNG）

---

## 2. 中文商店文案（直接复制）

### 扩展名称
`安居客看房标记助手`

### 简短描述（Short Description，≤ 132 字符）
`安居客租房地图5色状态机、已看自动打标、重点小区多房型高优推送、中介一房多发识别、降价下架追踪及横向对比表导出Excel。`

### 详细描述（Full Description）
```text
专为安居客租房（*.zu.anjuke.com）打造的高效找房助手，帮你解决刷房看过就忘、地图小区重复点、心仪小区抢不到新房、中介刷屏发重复房源、收藏房降价不知情等核心痛点。

【核心功能】
1. 地图找房 5 色小区气泡状态机（/ditu/）
   - 全部已看且无有兴趣、无更新的小区自动置灰（✓已看全），不再反复点进去确认；一旦有新房上架立刻恢复亮绿并弹出红色 NEW 角标，点开新房后 NEW 立刻消失。
   - 有兴趣小区金橙高亮（★N），重点小区紫红常驻高亮（🎯重点）。
   - 支持按楼龄、面积区间、上班通勤距离（深圳热门地标）实时筛选地图小区。

2. 列表页 / 地铁页自动打标与中介「一房多发」识别
   - 点击房源或打开详情页自动记录「✓ 已看过」，随时切换「★ 有兴趣」「✕ 已排除」并写看房备注。
   - 自动识别同小区同户型同面积多家中介重复发布的房源，显示「🔁 同套×N」并支持一键折叠刷屏房源。
   - 一键隐藏已看、隐藏排除、已看变灰、实时面积区间筛选。

3. 重点小区高优推送 & 多商圈/地铁定时盯盘
   - 将心仪小区设为「🎯 重点小区」，支持同时多选房型（如三室 + 四室）、租金与面积区间，每 5 分钟高优检测并弹出常驻置顶桌面通知。
   - 支持多商圈/多地铁站组合定时监控，严格校验条件并自动过滤“周边推荐”噪声房源。

4. 「★ 有兴趣」降价/下架追踪 & 横向看房对比表
   - 自动记录首次收藏价，发现降价自动标出「📉 直降XXX元」并通知；房源下架自动提醒。
   - 独立全屏横向对比表：自动计算每平米单价（元/㎡）并标出「🔥 性价比最高」，支持管理看房阶段、五星评分、看房备注、一键复制微信清单及导出 Excel（CSV）。

【隐私承诺】
100% 纯本地运行，所有记录与配置仅保存在本地浏览器，不收集任何个人数据，无任何第三方服务器上传，开源透明。
```

---

## 3. 英文商店文案（如商店要求补充英文）

### Name
`Anjuke Rental Helper - Viewed Marker & Alerts`

### Short Description (≤ 132 chars)
`Auto-mark viewed Anjuke rentals, color-code map communities, get priority new-listing & price-drop alerts, and export Excel sheets.`

### Detailed Description
```text
Anjuke Rental Helper upgrades Anjuke rental pages (*.zu.anjuke.com) for faster apartment hunting:

- Smart Map Community Color Coding (/ditu/): Automatically grays out communities once all listings are viewed, highlights favorites in gold, pins priority communities in violet, and flashes green + NEW when new listings appear (clearing NEW instantly once opened).
- Auto Viewed Marking & Duplicate Detection: Automatically tracks viewed listings across list, subway, map, and detail pages. Detects multi-agent duplicate postings and lets you collapse duplicates with one click.
- Priority Community & Area/Subway Alerts: Watch favorite communities for specific layouts (e.g., 3BR + 4BR) with high-priority desktop notifications, plus multi-area/subway monitoring with strict filtering.
- Price-Drop / Offline Tracking & Excel Comparison Table: Tracks price drops on favorited homes and offers a full-screen comparison sheet with automatic price-per-sqm calculation, best-value highlights, ratings, notes, and UTF-8 Excel CSV export.

100% local storage (chrome.storage.local), open-source, zero analytics, and zero third-party data uploads.
```

---

## 4. 商店审核必填：权限用途说明（Permission Justifications）

提交 Chrome Web Store 或 Edge Add-ons 审核时，直接复制以下逐项说明：

- **Single Purpose Description（单一用途说明）**：
  > 帮助用户在安居客租房网站（`*.zu.anjuke.com`）上标记已看/有兴趣房源、高亮地图小区状态、监控关注小区/商圈的新房与降价动态，并提供本地横向看房对比表。
  > *(Helps users mark viewed/favorited rental listings on Anjuke, visualize community status on map search, monitor user-configured communities/areas for new listings and price drops, and compare saved homes locally.)*

- **`storage`**：
  > 仅用于在用户本地浏览器保存看房记录、状态标签、备注、重点小区及盯盘规则，支持 JSON 本地导出/导入备份。

- **`alarms`**：
  > 用于按用户主动配置的监控周期（5~60 分钟）在 Manifest V3 Service Worker 中定时唤醒，执行新房检查与收藏房源降价检查。

- **`notifications`**：
  > 当用户开启的重点小区盯盘、区域/地铁盯盘发现符合条件的新房，或收藏房源降价/下架时，向用户发送本地桌面通知。

- **`activeTab`**：
  > 当用户在扩展弹窗点击“读取当前页面”创建盯盘任务时，读取当前激活的安居客标签页 URL，以便自动填充筛选条件。

- **`host_permissions` (`*://*.zu.anjuke.com/*`)**：
  > 仅限定于安居客租房域，用于在页面注入看房标记 UI 与地图气泡增强功能，并在后台按用户设定的盯盘任务请求公开租房列表与收藏房源详情页以检查上新和价格变化。

- **Remote Code（是否使用远程代码）**：
  > 选择 **No（不使用）**。所有脚本均打包在扩展本地，不动态加载或执行任何远程代码。

---

## 5. 快速提交流程

### A. Microsoft Edge Add-ons（推荐首选，免费、国内直连）
1. 访问 Microsoft Partner Center：https://partner.microsoft.com/dashboard/microsoftedge/overview
2. 使用微软账号免费注册 Edge 扩展开发者。
3. 点击 **创建新扩展** → 上传本地 `release/anjuke-rental-helper-v1.4.0.zip`。
4. 按上文填入图标、4 张截图、商店介绍、隐私政策链接与权限说明 → 提交审核（通常 2~5 个工作日过审）。

### B. Chrome Web Store（全球流量最大，一次性注册费 $5）
1. 访问开发者控制台：https://chrome.google.com/webstore/devconsole
2. 完成开发者注册后点击 **New Item** → 上传 `release/anjuke-rental-helper-v1.4.0.zip`。
3. 在 **Store listing** 与 **Privacy practices** 标签页填入上文对应信息 → 点击 **Submit for review**。
