# 本机 Docker 部署

浏览器入口为 `http://127.0.0.1:7456`。本部署面向这台 Mac 的单人使用，不需要 OpenDesign 云账号；AI 对话复用已有 Codex 认证。

## 审查部署步骤

1. 在仓库根目录准备独立认证副本和项目设置：

   ```bash
   cd /Users/huangchao/workspace/codes/github/open-design
   node deploy/prepare-local.ts
   ```

   使用 Node 24。脚本只复制现有认证，不修改原始 `~/.codex`；后续认证刷新可再次运行。脚本会将默认项目位置设置为 `/Users/huangchao/workspace/codes/projects/design`，保留现有项目文件。

2. 从当前源码构建并启动：

   ```bash
   docker compose -f deploy/compose.local.yaml up -d --build --wait
   ```

   Dockerfile 安装 Linux 版 Codex CLI 0.172.0、Chromium、FFmpeg、PDF 工具，构建 daemon 和 Web 静态文件。OpenDesign 应用使用 Node 24 与锁定的 pnpm 10.33.2。镜像直接保留已锁定、已构建的工作区依赖，避免生产打包再次解析和下载依赖；代价是保留部分开发依赖，镜像体积略大。

3. 核对服务与日志：

   ```bash
   docker compose -f deploy/compose.local.yaml ps
   curl --fail http://127.0.0.1:7456/api/health
   docker compose -f deploy/compose.local.yaml logs --tail 100
   ```

4. 在浏览器打开入口。项目位置扫描通过原有 `/api/project-locations/scan` 导入已有项目清单；不改写原有项目文件。新生成的文件遵循项目自己的配置。

5. 修改后重新执行第 2 步。停止服务使用：

   ```bash
   docker compose -f deploy/compose.local.yaml down
   ```

   停止容器保留绑定目录及项目文件。首次构建需要联网下载系统和 npm 依赖，之后复用 Docker 缓存。

## 进程与访问边界

浏览器连接容器内 Nginx，Nginx 转发给只监听容器回环地址的 daemon。这样本地专用接口仍能校验回环来源，也能连续传送对话 SSE；宿主机端口只绑定 `127.0.0.1`。单服务复用 Docker 默认 bridge，避免本机现有自定义网络池耗尽时无法启动。

容器内的 `127.0.0.1:3939` 由 Nginx 转发到 `host.docker.internal:3939`，用于访问宿主机现有 Workbench。这样代理可直接使用仓库文档中的本机工作台链接。该监听只绑定容器回环，没有新增宿主机端口；宿主机 Workbench 需要保持运行。调整此代理后，在仓库根目录校验实际配置并平滑重载，不需要重启 daemon 或中断生成任务：

```bash
docker compose -f deploy/compose.local.yaml exec -T open-design nginx -t -c /app/deploy/nginx.local.conf
docker compose -f deploy/compose.local.yaml exec -T open-design nginx -s reload -c /app/deploy/nginx.local.conf
```

容器以宿主机用户 `501:20` 运行。完整 `codes` 目录只读挂载，`projects/design` 单独覆盖为可写挂载，因此 Codex 可以查阅其他代码，生成文件落在设计项目内。挂载列表以 `compose.local.yaml` 为准。

Codex 在容器内采用 `danger-full-access`：原因是非特权 Docker 内部的二次 Linux 沙箱可能不可用。容器根文件系统只读、关闭新增权限，只允许已挂载的设计项目和私有运行目录写入；未授予整个宿主机写权限，也没有挂载 Docker socket。

部署状态和认证副本位于仓库内的私有目录，已从 Git 和 Docker 上下文排除。daemon 数据布局遵循根 [AGENTS.md 的 Daemon data directory contract](../AGENTS.md#daemon-data-directory-contract)，实际位置以 Compose 和准备脚本为准。

## 本地模式的变化

- Web 构建开启 `NEXT_PUBLIC_OD_LOCAL_ONLY=1`：默认选择 Codex，跳过云登录引导，隐藏云账户、订阅、邀请、团队、云模型及在线发布入口。
- daemon 开启 `OD_LOCAL_ONLY=1`：不启动云同步、发布文件监听、Hub 订阅、团队资源/账单轮询、云诊断与上报、云分享恢复队列和 Composio 后台目录刷新。即使环境残留云地址或认证，也不选择云传输；Vela/AMR 云接口直接返回 `503 cloud-services-disabled`。
- 本地单个与批量删除项目、HTML 文件删除和设计系统删除不查询云分享状态；取消操作保留内容，实际删除仍由 daemon 校验权限。
- 打开本地文件和导出菜单不再读取云分享、部署、登录和评论同步状态；Web 不创建云账单/团队轮询或工作区事件连接。本机项目归属检查与本地任务、文件、评论事件继续保留。
- 普通项目复制遵循默认项目位置，副本写入独立目录与清单；刷新或重新扫描目录后仍可见，修改副本不影响原文件。
- 保留本地项目、模板、设计系统、插件、对话、文件预览和导出。第三方模型仍可通过自己的 API 配置使用；这些服务是否可用取决于对应认证。
- 云端实现代码保留在仓库，本地构建关闭入口，减少与上游升级合并的冲突；不修改上游默认构建行为。

## 浏览器选择目录

Docker 没有宿主机的图形桌面，不能通过容器内的 `zenity` 或 `osascript` 弹出 Mac 目录窗口。私有 Web 构建现在使用网页弹窗：点击“工作目录 → 选择目录”，进入子目录或输入完整路径后点击“打开”，再确认选择；取消会保留已有选择，错误路径可直接修改后重试。项目位置设置和关联本地代码入口复用同一选择器。

Compose 的 `OD_LOCAL_DIRECTORY_ROOT` 将可浏览范围限制在已挂载的 `codes` 根目录。接口只列举目录，不上传目录内容；服务端解析真实路径后再次检查范围，越界路径和指向范围外的符号链接会被拒绝。未挂载的 Mac 目录不可选，原有只读/可写挂载权限不变。

同一目录接口也提供 `od directories --path <绝对路径> --json`，CLI 与网页使用相同范围校验。

首页的“工作目录”是提供给 AI 阅读的参考目录，对应项目的 `linkedDirs`；选择代码仓库不会把生成文件写入该仓库。生成位置继续使用默认的 `design` 配置。要修改实际项目输出位置，使用设置中的项目位置配置，并确保该位置有可写挂载。

目录选择补充验收：29 条聚焦测试、工作区类型检查、guard 和独立审查通过；真实浏览器验证进入子目录、返回、手工路径、越界拒绝和取消保留。选定参考目录后创建项目，确认 `linkedDirs` 包含所选目录且输出仍在默认设计目录；Codex 实际读取目录内验证码并成功回复，未调用原生选目录接口。运行容器的 JSON CLI 也已通过同一接口验证。

## Codex 图片问题

丢图有两处原因：Codex 没声明图片输入能力，服务端在启动代理前清空附件；网页项目上传的 PNG 又被标记为文件，任务快照只按类型标记筛图，漏掉了真实图片。另补齐 `exec-json` 备用模式的 `--image` 参数。修复保留原有图片字节校验，并按校验后的媒体类型投影附件，复用 app-server 的 `localImage` 协议。

已保留首聊、多图和续聊的回归测试。测试先复现丢图，再证明修复后能够识别。浏览器与部署验收结果记录在交付时补充的验证段落。

## 2026-12-05 现场验收

| 检查 | 实际结果 |
| --- | --- |
| 容器与目录 | 健康检查通过；仅本机 7456 端口；用户 501:20；design 可写，其他 codes 目录只读；镜像约 1.45 GB |
| 原有项目 | 已载入原有 9 个项目；另保留 1 个“本地部署验收”示例，临时失败复现文件已归档 |
| 图片对话 | 浏览器上传两张图片，首聊依次回答红色、蓝色；同一会话再上传新图回答绿色，原生会话恢复状态为 resumed |
| 生成、预览与导出 | Codex 自动创建 local-check.html；鼠标和键盘计数均有效；实际下载 HTML 并核对内容；页面脚本错误与云账户请求均为 0 |
| 持久化与检查 | 容器重启后项目与生成文件保留；PTY、Chromium、FFmpeg、PDF 工具可用；guard、工作区 typecheck、相关聚焦测试和独立审查通过 |

上述示例为最初部署时的验收记录；后续验收使用独立临时项目，不依赖该示例一直保留。图片首聊、续聊和自动生成的原始日志、截图及验收 JSON 保留在仓库临时目录，未纳入 Git。原有项目的历史聊天并未从桌面应用数据库迁移，本次载入的是指定目录里的项目清单和文件。

Codex 使用现有 ChatGPT 认证，仍需要联网调用模型。图片、视频等独立媒体供应商保留 BYOK 配置，需要填写相应供应商的 API 凭据；本机部署不提供 OpenDesign 云套餐、额度或托管媒体服务。

删除修复补充验收：18 个聚焦测试通过；真实网页已验证取消保留、确认删除返回 200、刷新后测试项目仍已移除。未对原有项目执行删除测试。

## 云工作区清理补充验收

- 同一个本地 HTML 页面：原有 2 次协作状态、1 次分享状态、1 次部署列表查询，更新后均为 0；首页和文件页无脚本异常。这里统计的是云功能查询，不包含本地任务和文件接口。
- 容器健康检查通过，`amrTerminalReporter.status` 为 `disabled`；Vela 登录/状态、AMR 模型接口返回 `503 cloud-services-disabled`。
- 真实浏览器验证 HTML 交互和实际下载、文件删除、项目重命名；聚焦测试覆盖设计系统删除及原云模式的权限检查。副本确认落在默认设计目录，刷新后预览正常；取消删除保留项目，确认删除返回 200，刷新后不再出现。验收操作未触发云查询。
- 云服务启动、账单/团队轮询、协作客户端、分享/评论依赖、项目位置复制均有聚焦回归；`pnpm guard`、工作区 `pnpm typecheck` 与独立代码审查通过。

## 后续改动的代码入口

| 目录 | 职责 |
| --- | --- |
| `apps/web` | 浏览器界面、设置、模型选择、预览与导出；本地构建开关集中在 `src/runtime/local-only.ts` |
| `apps/daemon` | HTTP/SSE 接口、项目与文件、SQLite、Codex 启动和图片输入；代理定义在 `src/runtimes/defs/` |
| `packages/contracts` | Web 与 daemon 共用的纯 TypeScript 协议和数据结构 |
| `plugins`、`design-templates`、`design-systems` | 随镜像提供的本地插件、模板和设计体系 |
| `deploy` | 本机 Compose、镜像、Nginx、准备脚本与本手册 |

## Workbench 访问补充验收

已复现旧配置从容器访问 `127.0.0.1:3939` 连接失败，而 `host.docker.internal:3939` 返回 200。添加回环转发并平滑重载后，截图中的 `/w/WS-001/p/P-000/workflows` 地址返回 200，与直接访问宿主机的响应摘要一致，OpenDesign 健康检查继续通过。只改变网络入口，没有扩大文件挂载的写权限。

命令工具的单次非零退出与整体任务状态分别判断：本次截图中的第一次 `rg` 在新设计目录里没有匹配文件，返回非零；后续代理继续查阅参考代码，最终运行状态为 `succeeded`。

## 本机 Codex 与 DeepSeek Harness MCP

本机客户端不能直接执行容器内的 `/app/...` 路径。两边都以标准输入输出启动 Docker 中的同一个 MCP 服务，不另启 daemon，使用以下命令（客户端里的 command 为 Docker 的绝对路径，后续参数拆为 args）：

```bash
/opt/homebrew/bin/docker compose -f /Users/huangchao/workspace/codes/github/open-design/deploy/compose.local.yaml exec -T -e OD_DATA_DIR=/app/.od open-design /usr/local/bin/node /app/apps/daemon/dist/cli.js mcp --daemon-url http://127.0.0.1:7457
```

- Codex：通过 `codex mcp add open-design` 写入本机 `~/.codex/config.toml`；保留原有 MCP 和模型设置。
- DeepSeek Harness：在当前使用的 `~/.dsh/profiles/web/cordis.patch.yml` 的 `mcp-manager` 项下合并 `config.servers.open-design`，传输为 `stdio`，命令和参数同上；保留原 profile 设置。这里配置的是 DeepSeek 客户端使用 OpenDesign MCP，未更换 OpenDesign 的默认生成代理。
- 启动客户端时保持本机 OpenDesign Docker 服务运行。已打开的客户端如果没有显示新工具，重新打开对应会话或重启 DeepSeek Harness web profile，使新配置加载。
- 配置原件备份存于仓库忽略的 `.local/config-backups/`，没有把认证或用户完整配置提交到 Git；未修改两边模型认证。

已实际完成 MCP 握手、22 个工具发现和只读 `list_projects` 调用；DeepSeek 原生 MCP probe 成功并确认连接已清理，最终组合配置中只有一个 MCP manager 且含 `open-design`。Codex 原生配置读取成功，添加服务外的设置与备份完全一致。
