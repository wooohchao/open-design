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

容器以宿主机用户 `501:20` 运行。完整 `codes` 目录只读挂载，`projects/design` 单独覆盖为可写挂载，因此 Codex 可以查阅其他代码，生成文件落在设计项目内。挂载列表以 `compose.local.yaml` 为准。

Codex 在容器内采用 `danger-full-access`：原因是非特权 Docker 内部的二次 Linux 沙箱可能不可用。容器根文件系统只读、关闭新增权限，只允许已挂载的设计项目和私有运行目录写入；未授予整个宿主机写权限，也没有挂载 Docker socket。

部署状态和认证副本位于仓库内的私有目录，已从 Git 和 Docker 上下文排除。daemon 数据布局遵循根 [AGENTS.md 的 Daemon data directory contract](../AGENTS.md#daemon-data-directory-contract)，实际位置以 Compose 和准备脚本为准。

## 本地模式的变化

- Web 构建开启 `NEXT_PUBLIC_OD_LOCAL_ONLY=1`：默认选择 Codex，跳过云登录引导，隐藏云账户、订阅、邀请、团队、云模型及在线发布入口。
- daemon 开启 `OD_LOCAL_ONLY=1`：关闭指标、内容、产物清单和云端遥测出口，即使残留配置包含上报地址也不启用。
- 本地单个与批量删除项目不查询云分享状态；取消操作保留项目，实际删除仍由 daemon 校验权限。
- 保留本地项目、模板、设计系统、插件、对话、文件预览和导出。第三方模型仍可通过自己的 API 配置使用；这些服务是否可用取决于对应认证。
- 云端实现代码保留在仓库，本地构建关闭入口，减少与上游升级合并的冲突；不修改上游默认构建行为。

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

可直接查看 [验收示例](http://127.0.0.1:7456/projects/08184a8b-853c-4174-ab43-034073c81ed2/files/local-check.html)。图片首聊、续聊和自动生成的原始日志、截图及验收 JSON 保留在仓库临时目录，未纳入 Git。原有项目的历史聊天并未从桌面应用数据库迁移，本次载入的是指定目录里的项目清单和文件。

Codex 使用现有 ChatGPT 认证，仍需要联网调用模型。图片、视频等独立媒体供应商保留 BYOK 配置，需要填写相应供应商的 API 凭据；本机部署不提供 OpenDesign 云套餐、额度或托管媒体服务。

删除修复补充验收：18 个聚焦测试通过；真实网页已验证取消保留、确认删除返回 200、刷新后测试项目仍已移除。未对原有项目执行删除测试。

## 后续改动的代码入口

| 目录 | 职责 |
| --- | --- |
| `apps/web` | 浏览器界面、设置、模型选择、预览与导出；本地构建开关集中在 `src/runtime/local-only.ts` |
| `apps/daemon` | HTTP/SSE 接口、项目与文件、SQLite、Codex 启动和图片输入；代理定义在 `src/runtimes/defs/` |
| `packages/contracts` | Web 与 daemon 共用的纯 TypeScript 协议和数据结构 |
| `plugins`、`design-templates`、`design-systems` | 随镜像提供的本地插件、模板和设计体系 |
| `deploy` | 本机 Compose、镜像、Nginx、准备脚本与本手册 |
