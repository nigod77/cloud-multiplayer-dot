# 项目架构与开发规范

## 目标

把当前可运行的第一人称校园原型，逐步演进成可长期开发、可联机扩展的浏览器游戏。优先保证玩法可验证、模块边界清楚、服务端可信和校园资产可替换。避免一次性大迁移；每阶段都要保持可运行并可回退。

## 当前基线与目标技术栈

| 区域 | 当前基线 | 目标方向 | 采用时机 |
| --- | --- | --- | --- |
| 3D 客户端 | 原生 ES modules + Three.js | Three.js + TypeScript + Vite | 素材、玩法模块开始增加时迁移 |
| 实时通信 | 原生 WebSocket 广播 | Colyseus 房间、服务端权威状态 | 加入房间、背包和事件交互前先验证 |
| HTTP 服务 | Node.js 内置 HTTP | 同一 Node 服务承载静态站点、API、实时房间 | 保持单体部署，初期不拆微服务 |
| 持久化 | 尚未使用 | 复用服务器现有 PostgreSQL；迁移前先确认数据库隔离和备份 | 注册、背包、排行榜开始开发时 |
| 资源 | 代码生成的低模几何 | Blender 制作/清理的 glTF/GLB + WebP 贴图 | 取得并筛选校园参考照片后 |
| 部署 | systemd + 直连端口 | systemd、反向代理 HTTPS/WSS、GitHub 拉取发布 | 公网稳定使用前 |

目标框架不是要求现在全部重写。Three.js 官方手册建议把场景拆为模块，并支持用 Vite 等构建工具处理 ES modules；Colyseus 的房间模型和服务器拥有状态的设计适合后续加入多人房间与持久化。依据见文末参考。

## 目标目录结构

```text
.
├─ apps/
│  ├─ web/                         # Vite + TypeScript 浏览器客户端
│  │  └─ src/
│  │     ├─ app/                   # 启动、依赖装配、路由/页面
│  │     ├─ game/
│  │     │  ├─ core/               # GameLoop、时钟、事件总线、配置
│  │     │  ├─ scenes/             # CampusScene、加载与卸载
│  │     │  ├─ world/              # 校园区域、碰撞、交互热点
│  │     │  ├─ systems/            # 移动、交互、昼夜、音频
│  │     │  ├─ entities/           # 玩家、道具、事件实体
│  │     │  ├─ net/                # 房间连接、消息适配、插值
│  │     │  ├─ ui/                 # HUD、背包、登录、排行榜
│  │     │  └─ assets/             # 资源清单与加载器
│  │     └─ styles/
│  └─ server/                      # Node.js + TypeScript 服务器
│     └─ src/
│        ├─ app/                   # HTTP/API 入口和中间件
│        ├─ rooms/                 # Colyseus 房间和服务器权威状态
│        ├─ features/
│        │  ├─ auth/               # 注册、登录、会话
│        │  ├─ inventory/          # 背包和道具
│        │  ├─ leaderboard/        # 排行榜
│        │  └─ events/             # 昼夜时间和校园事件
│        ├─ persistence/           # 数据库连接、仓储实现、迁移
│        └─ shared/                # 服务端内部共用工具
├─ packages/
│  └─ contracts/                   # 客户端/服务端共享 DTO、枚举、Schema
├─ assets/
│  ├─ source/                      # 原始照片和 Blender 源文件，不直接服务网页
│  ├─ processed/                   # 清理、压缩后的 GLB/贴图/音频
│  └─ manifests/                   # 资源路径、版本、许可和场景映射
├─ docs/
│  ├─ architecture.md
│  ├─ roadmap.md
│  ├─ school-reference-guide.md
│  └─ adr/                         # 重要技术决策记录
├─ tests/
│  ├─ integration/
│  └─ e2e/
├─ package.json                   # workspace 命令
└─ README.md
```

这是目标结构，不会为了目录本身搬动当前能工作的原型。迁移按阶段进行，迁完的模块再移入对应目录。

## 模块边界

- **客户端表现层**：渲染、输入、动画、声音、UI。客户端可以预测移动并显示反馈，但不能决定账号权限、物品归属、排行榜分数或事件结算。
- **游戏应用层**：将玩家输入转换为命令，调用移动、交互、背包和事件用例；不直接操作 DOM 或 SQL。
- **实时房间层**：房间隔离玩家；服务器验证输入、速度、碰撞和交互距离，再更新权威状态并同步变化。大块地图资源只由 HTTP 静态资源加载，不塞进实时消息。
- **领域层**：用明确的数据结构表达玩家、背包槽位、道具定义、事件状态和排行榜记录；不依赖 Three.js、WebSocket 或数据库。
- **持久化层**：通过仓储接口读写用户档案、背包快照和排行榜数据；数据库结构变更用迁移脚本，不在请求处理中临时建表。
- **共享协议**：使用带 `type` 和版本的消息 DTO；服务端对所有外部数据做 schema 校验，拒绝未知消息和异常坐标。

## 设计模式约定

- **Composition Root（组合根）**：在启动入口创建 renderer、网络客户端、场景和系统，并显式注入依赖；不要让每个模块自行创建全局 WebSocket 或数据库连接。
- **System / ECS-lite**：移动、昼夜、碰撞和交互分别作为小型 system 更新明确的实体状态。当前阶段不引入重量级 ECS，只有对象/系统规模证明必要后再评估。
- **State Machine（状态机）**：游戏时段（黎明/白天/黄昏/夜晚）、事件（等待/触发/结束）、UI（未登录/登录/加载/游戏中）用显式状态转换，避免散落布尔标记。
- **Command + Server Authority**：客户端发“尝试移动/拾取/使用”的命令；服务器验证和执行，再广播结果。不能接受客户端发来的最终背包或排行榜结果。
- **Repository**：业务逻辑依赖 `UserRepository`、`InventoryRepository` 等接口；SQL 查询集中在 PostgreSQL 适配实现。
- **事件总线**：只用于同一进程内低耦合通知（例如时钟进入夜晚触发场景表现）；网络消息仍走显式协议，不让本地事件名偷偷变成线上协议。
- **Factory / Asset Manifest**：场景构件和道具根据资源清单创建，模型替换不要求改业务逻辑。

## 多人联机规范

1. 每个玩家只加入一个命名房间；早期一个校园探索房建议限制 2–4 人，经过压测再上调。
2. 服务器保存权威位置、方向、房间时钟、事件阶段和可持久化道具状态；客户端只发送输入意图。
3. 位置快照建议先按 10–20 Hz 发送，客户端对其他玩家做插值；不需要把渲染帧率同步到网络。
4. 消息至少含 `type`、`version`、必要的 `requestId`；服务端检查长度、数值范围、更新频率和交互距离。
5. 断线重连要重新鉴权并恢复玩家资料；房间不可信任客户端本地存档。
6. 加入房间/背包/排行后补充集成测试；客户端至少验证脚本能加载、关键 HUD 能初始化、双客户端状态能互相看到。

## 账号、背包和排行榜的数据边界

- **账号**：`users` 保存用户 ID、唯一登录标识、密码哈希、创建时间和状态；密码绝不明文保存或写入日志。密码哈希采用 Argon2id，配置按 OWASP 建议并在服务器压测调参。
- **会话**：通过 HTTPS 的 HttpOnly、Secure、SameSite Cookie 传递不可预测的服务端会话标识；WebSocket 握手复用已认证会话。登录、注册和敏感操作做限流。
- **背包**：`item_definitions` 是代码/资源版本管理的静态道具定义；`player_inventory` 保存玩家拥有数量和槽位。拾取、丢弃、使用是服务端事务，操作要可重试但不能重复发奖。
- **排行榜**：成绩由服务端根据完成事件计算并写入；客户端只读排行榜 API/订阅，不直接提交自己的分数。
- **数据库**：服务器已有 PostgreSQL，但在确认实例归属、库/用户隔离、外网可达范围和备份策略前，不直接把游戏表加到未知现有库。优先同机私网/容器网络访问，凭据放服务端环境文件，禁止提交到 Git。

## 真实校园照片与 3D 资产规范

- 照片先进入 `assets/source/school/`，保留原始文件；每张照片登记地点、朝向、拍摄日期（可选）、观察对象和可用于公开游戏的授权状态。
- 以照片建立“区域/视点/比例”参考表和校园平面草图。只将照片里能确认的门窗、楼层、颜色、标牌、道路和植被用于建模；遮挡处标记为推测，待更多照片确认。
- 先做 blockout（地面、建筑体块、门窗位置和比例）并对照多视角；确认布局后再加低模细节、烘焙/压缩贴图和灯光。
- 照片不会自动变成高质量 3D 模型。照片负责测量/外观参考，真正进入实时游戏的资产用 Blender 手工或 AI 辅助制作，再导出 glTF/GLB。
- 资产文件用稳定 ID 命名，例如 `campus_building_main_v001.glb`；场景通过 manifest 引用 ID，不在代码中散落绝对路径。
- 原图、导出图和授权信息分开记录；每个资产登记来源、许可、作者/处理方式、尺寸和导出版本。避免把学生正脸、姓名牌、电话等个人信息放进公开游戏。
- 目标性能：先按桌面 WebGL、中低画质和 2–4 人房间优化。单区域控制网格/材质数量，重复树木和灯具使用实例化；压缩贴图和 GLB，必要时添加 LOD 和区域加载。

## 代码与 Git 约定

- 默认中文沟通和文档，代码标识符用英文；函数做一件事，模块依赖方向从 UI/入口指向用例，再指向领域，领域不反向依赖基础设施。
- 每个功能按“需求/验收标准 → 实现 → 本地验证 → commit → push GitHub → 服务器 pull → 服务器验证”走。服务器只从 GitHub 拉代码；不以手工复制文件或本地 bundle 作为常规发布方式。
- commit 使用简短 Conventional Commits：`feat:`、`fix:`、`docs:`、`refactor:`、`test:`、`chore:`。一个提交对应一个可说明的变化。
- `main` 保持可运行；较大实验先用短期分支，验证后合并。密钥、服务器环境文件、原始大体积照片和临时构建输出不进 Git。
- 每次交付说明变更、验证结果、服务器版本/commit 和回退方式。

## 安全与运维

- 外网正式入口优先 HTTPS/WSS 反向代理；应用端口只对反向代理或必要网络开放。
- systemd 独立服务用户运行，配置资源上限；日志写 stdout/stderr 并限制保留量。
- PostgreSQL/Redis 等服务使用私网访问，不暴露给游戏浏览器；本项目只连接单独的数据库和最小权限账号。
- 先备份再做数据库迁移；部署失败可以 `git checkout` 到上一个提交并重启服务回退。
- 上线功能要有健康检查、错误日志、基本指标（在线人数、房间数、消息速率、内存/CPU）和可复现的部署说明。

## 参考

- [Three.js: Creating a scene](https://threejs.org/manual/pages/creating-a-scene.html) 与 [Installation](https://threejs.org/manual/pages/installation.html)：模块化场景和 Vite/ES module 工作流。
- [Colyseus: Rooms](https://docs.colyseus.io/room) 与 [State synchronization](https://docs.colyseus.io/state)：房间生命周期、服务器更新状态、客户端监听变化。
- [OWASP Authentication Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html)、[Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)、[Session Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)：登录、密码哈希和会话安全。
