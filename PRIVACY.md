# 隐私政策（Privacy Policy）

**最后更新日期**：2026-12-08  
**扩展名称**：安居客看房标记助手（Anjuke Rental Helper）  
**开源仓库**：https://github.com/easoncai1010-hash/anjuke-rental-helper

---

## 1. 数据收集与存储原则

本扩展坚持 **100% 纯本地运行、零数据上传** 原则：

- **不收集任何个人身份信息（PII）**：不收集姓名、手机号、邮箱、账号密码、Cookie 或登录凭据。
- **不向任何第三方服务器发送数据**：本扩展没有自建后端服务器，不包含任何统计埋点（Analytics）、广告 SDK 或第三方追踪代码。
- **所有用户数据仅保存在本地浏览器**：您在看房过程中产生的已看标记、有兴趣/排除状态、个人备注、重点小区配置、区域/地铁盯盘规则及偏好设置，均仅存储在您本机浏览器的 `chrome.storage.local` 中。

## 2. 权限使用说明

| 权限 | 用途说明 |
| --- | --- |
| `storage` | 在本地保存您的看房标记记录、备注、重点小区与盯盘任务配置。 |
| `alarms` | 仅用于按您设定的时间间隔（5~60 分钟）触发后台定时新房检查与降价巡检。 |
| `notifications` | 当监控到重点小区新房上架、关注区域上新或收藏房源降价/下架时，向您发送本地系统桌面通知。 |
| `activeTab` | 当您在插件弹窗点击「一键获取当前标签页」或快捷盯盘时，读取当前安居客标签页的网址用于自动填入筛选条件。 |
| `host_permissions` (`*://*.zu.anjuke.com/*`) | 仅在安居客租房页面注入看房标记界面，并在后台按您开启的盯盘任务读取对应公开房源列表页。 |

## 3. 数据导出与清除

- 您可以随时在扩展弹窗的「看房记录」中点击 **导出备份（JSON）** 导出您的全部本地数据，或在横向对比表中导出 **Excel（CSV）**。
- 您可以随时在扩展弹窗中清空记录，或卸载本扩展，浏览器将自动清除全部本地存储数据。

## 4. 联系方式

如对本隐私政策有任何疑问，请通过 GitHub Issues 联系维护者：  
https://github.com/easoncai1010-hash/anjuke-rental-helper/issues

---

## English Summary

**Anjuke Rental Helper** operates 100% locally in your browser. It does **not** collect, transmit, sell, or share any personal data, browsing history, or credentials with any external or third-party server. All viewed listings, favorites, notes, priority communities, and watch rules are stored exclusively in your local browser via `chrome.storage.local`. Network requests are strictly limited to public Anjuke rental pages (`*.zu.anjuke.com`) explicitly configured by the user.
