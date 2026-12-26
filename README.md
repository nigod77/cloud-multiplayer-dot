# 曲江中学：夜巡

一款浏览器第一人称低模联机探险原型，场景取材于曲江中学。

## 当前状态

- 项目目录已初始化
- 游戏类型：第一人称 3D 校园探险，低模程序化场景
- 运行平台：桌面浏览器（WebGL）
- 技术栈：Three.js + Node.js + WebSocket
- 联机：共享玩家位置、服务器统一昼夜时钟与分时校园事件
- 账号：昵称/密码注册登录，未登录不能加入联机；密码使用 Argon2id 哈希
- 管理端：`/admin.html`，管理员可查看在线人数、用户状态、创建和最近登录时间，并启用/停用普通账号

## 开发规范与规划

- [项目架构与开发规范](docs/architecture.md)：目录目标、模块边界、设计模式、账号/背包/排行榜安全规则、照片资产流程和 Git 发布约定。
- [开发路线图](docs/roadmap.md)：从原型、工程化、真实校园还原，到联机玩法、账号、背包和排行榜的分阶段验收标准。
- [校园照片采集指南](docs/school-reference-guide.md)：后续上传学校照片时的拍摄、分类、隐私处理与 3D 还原流程。
- [架构决策记录](docs/adr/0001-progressive-game-architecture.md)：为什么选择渐进式单体架构。

## AI 协作方式

1. 先完成一个可探索的小型校园场景和稳定联机。
2. 逐步增加互动目标、校园事件、道具和关卡内容。
3. 由 AI 生成并迭代代码、美术资源和玩法，再通过实际运行反馈调整。

## 下一步

运行 `npm install` 后执行 `npm start`，打开 `http://localhost:3000` 即可体验。点击进入后使用 WASD 移动、鼠标转向、Shift 奔跑；将同一地址发给其他人即可联机。

游戏时钟由服务器按现实时间对齐，1 个游戏日约 24 分钟，服务器重启后仍保持时间进度。事件按时段轮换：早读铃、午间广播、傍晚路灯、晚自习脚步声、午夜人影和清晨广播。

## 云服务器部署

服务器安装 Node.js 后，在项目目录执行 `npm install` 和 `npm start`，并放行 TCP 端口 `3000`。如果使用域名或 HTTPS，建议在 Nginx 等反向代理后转发到 `127.0.0.1:3000`，这样浏览器会自动使用安全的 WebSocket 连接。

代码推送到 GitHub 后，在服务器执行以下命令即可拉取、测试、迁移数据库并重启服务：

```bash
cd /home/ubuntu/apps/cloud-multiplayer-dot
bash scripts/deploy.sh
```

脚本默认部署 `main` 分支到 `qujiang-night-watch.service`，并检查 `http://127.0.0.1:3000/api/me`。服务器需要保持 `.env` 私有、Node.js/npm、Git、curl 和 systemctl 可用；脚本拒绝覆盖服务器上的未提交改动。

生产环境可以设置 `REQUIRE_HTTPS=true` 强制注册/登录走 HTTPS；默认兼容 HTTP 部署，但 HTTP 不会加密传输中的密码。生产服务需要单独的 `DATABASE_URL` 指向 PostgreSQL 游戏专用数据库。数据库迁移命令为 `npm run db:migrate`；管理员通过服务器 SSH 上的 `npm run admin:create` 交互创建，密码输入不回显。不要把数据库地址、密码或 `.env` 加入 Git。
