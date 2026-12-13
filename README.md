<p align="center">
  <a href="https://biotrip.eazylee.si">
    <img src="public/brand/readme-banner.webp" alt="BioTrip — 让旅途，照顾好今天的你。" width="100%" />
  </a>
</p>

<p align="center">
  <strong>一个听见身体感受，也陪你看世界的 AI 旅行伙伴。</strong>
</p>

<p align="center">
  <a href="https://biotrip.eazylee.si/app"><strong>开启旅程 ↗</strong></a> &nbsp; · &nbsp;
  <a href="https://biotrip.eazylee.si/#film">观看影片 · 01:12</a> &nbsp; · &nbsp;
  <a href="https://biotrip.eazylee.si">产品官网</a> &nbsp; · &nbsp;
  <a href="README.en.md">English</a>
</p>

<p align="center">
  <a href="https://github.com/EazyLee30/biotrip-fliggy-hackathon/actions/workflows/ci.yml"><img src="https://github.com/EazyLee30/biotrip-fliggy-hackathon/actions/workflows/ci.yml/badge.svg" alt="CI status" /></a>
  <a href="docs/verification.md"><img src="https://img.shields.io/badge/tests-530_passed-2b6a57?style=flat" alt="530 项测试通过" /></a>
  <img src="https://img.shields.io/badge/WHOOP-connected-849c7a?style=flat" alt="已接入 WHOOP" />
</p>

<br />

## 旅行计划，也应该听见你的感受

昨晚没睡好，走到下午有些累，或是想在喜欢的茶馆多坐一会儿。旅途中的状态一直在变，行程也应该留有余地。

BioTrip 将旅行偏好、当下自评和经授权的 WHOOP 记录带进规划，帮助你减少步行、增加休息、调整活动密度。看清变化，再决定采用；重要预约和已经完成的安排受到保护。

## 从感受出发，让下一步更适合你

<p align="center">
  <img src="public/landing/today.webp" width="30%" alt="今日行程：查看下一站，记录当下感受" /> &nbsp;
  <img src="public/landing/whoop-dashboard.webp" width="30%" alt="身体记录与 WHOOP 示例数据" /> &nbsp;
  <img src="public/landing/adjust-outcome.webp" width="30%" alt="休息后记录感受，并选择是否让助手记住偏好" />
</p>

<p align="center"><sub>今日行程 &nbsp; / &nbsp; 身体记录 &nbsp; / &nbsp; 调整与反馈</sub></p>

| 01 · 记录感受 | 02 · 调整旅程 | 03 · 体验反馈 | 04 · 优化建议 |
| :--- | :--- | :--- | :--- |
| 告诉 BioTrip 此刻的状态 | 预览变化，确认后采用 | 记录是否轻松了一些 | 近期反馈参与下一次建议 |

这是一条持续的反馈闭环。一次疲劳只代表当下，长期偏好由你选择记住。

WHOOP 已支持恢复、睡眠、活动负荷和步数；没有设备，也能通过自评使用核心功能。**后续将支持更多可穿戴设备的数据源。**

<sub>以上截图来自 BioTrip 移动端，使用示例旅程、自评和模拟 WHOOP 读数。</sub>

## 一路相伴的能力

| 能力 | 在旅途中如何帮助你 |
| :--- | :--- |
| **J 人 / P 人都能顺手用** | 支持「安排到点 / 定个框架 / 随走随看」三种计划详略，与活动量解耦，支持按单日独立切换，并保留手动编辑与版本回看。 |
| **贴合体力的出行比选** | 底部弹层横滑对比步行、公共交通与打车，结合高德核验路线、步行上限、禁用方式、带行李/陪长辈等约束及本地接驳提示。 |
| **从感官出发的有源发现** | 按声音、光线、气味等感官偏好筛选并横滑选点，支持 2–3 处并排对比（区分感官线索与待现场核实项），保留飞猪与公开来源。 |
| **随时聊聊的随行伙伴** | 查询安排、实查路线、整理清单并提出待确认调整；按会话保留草稿，支持单条「不用记忆和身体记录」隐私开关。 |
| **记住节奏，留住片刻** | 分层管理单日、旅程与长期记忆（可编辑/停用/撤销），支持离线文字版导出、收藏待安排与可控范围的旅行手记分享。 |

[用 2 分 37 秒，走进一次从身体感受出发的旅行 →](https://biotrip.eazylee.si/#film)

## 为真实旅行而构建

**React 19 · TypeScript · Next.js / vinext · Cloudflare Workers · D1 · Workflows**

阿里云百炼负责规划与随行对话（标准模型 API 与 5 个托管 Agent 均运行在 `qwen3.8-flash`），FlyAI 提供旅行服务检索，高德 MCP 核验路线，WHOOP 提供可选的身体数据。用户授权、来源核验、日程约束和版本校验由服务端执行。

<details>
<summary><strong>查看系统分工与数据边界</strong></summary>

```mermaid
flowchart LR
    I[偏好与本次授权] --> H[身体节奏解读]
    I --> T[旅行信息与路线检索]
    H --> C[行程编排]
    T --> C
    C --> V[来源与约束校验]
    V --> U[预览并确认]
    U --> J[保存旅程]
    J --> F[记录体验反馈]
    F --> I
```

- 身体原始记录仅进入专用解读环节，旅行检索使用公共旅行条件。
- 库存、当地资料、高德出行和编排各有独立职责与权限。
- 无依据的价格、路线数字和链接不会补写为事实；没有匹配结果时如实说明。
- 助手提出的行程变更需要确认，服务端再次核对归属、版本与固定安排。

详见 [系统设计](docs/architecture.md)。

</details>

## 本地运行

需要 **Node.js 22+** 和 **pnpm 10**。真实规划需配置百炼与 FlyAI；邮箱登录需配置邮件服务。WHOOP 为可选连接。

```bash
pnpm install --frozen-lockfile
cp .env.example .dev.vars
# 按接入文档填写本地环境变量
pnpm exec wrangler d1 migrations apply biotrip-users --local
pnpm dev:vinext
```

打开 [localhost:3001](http://localhost:3001)，从 `/app` 进入应用。独立部署时，请将 `wrangler.jsonc` 中的域名、数据库及服务标识替换为自己的配置。

| 文档 | 内容 |
| :--- | :--- |
| [服务接入](docs/platform-access-checklist.md) | 百炼、FlyAI、WHOOP 与账号配置 |
| [部署指南](docs/cloudflare-deployment.md) | Worker、D1 迁移与生产环境 |
| [百炼配置](docs/bailian-agent-setup.md) | 规划 Provider、Agent 与权限边界 |
| [旅行助手体验](docs/companion-experience.md) | 安排详略、身体感受、感官偏好与交通选择的验收路径 |
| [高德接入](docs/amap-mobility-setup.md) | 独立出行顾问与真实路线依据 |
| [邮箱登录](docs/email-auth-setup.md) | 发信域名与登录邮件 |
| [验证说明](docs/verification.md) | 检查命令、覆盖范围与已知限制 |

<details>
<summary><strong>项目结构与验证命令</strong></summary>

```text
src/app/             产品页面、API 与移动端交互
src/lib/             规划、助手、反馈与来源核验
src/workers/         Worker 入口与后台 Workflow
migrations/          D1 数据迁移
public/              应用必需素材、官网与产品影片
bailian/             FlyAI Skill 与配置参考
docs/                运行文档、系统设计与素材许可
```

```bash
pnpm exec tsc --noEmit
pnpm test
pnpm lint
pnpm run build:vinext
```

截至 2026-12-13，530 项自动化测试、类型检查、Lint 及 CI 检查全部通过，已完成真实百炼 `qwen3.8-flash`、飞猪检索、高德 MCP 路线联调与线上部署检查。浏览器移动端仿真与实体手机验收分别记录，详见验证说明。

</details>

## 数据与素材

WHOOP 授权信息按账户加密保存，公开分享排除健康数据与个人记忆。生产密钥保存在服务端；本地凭据、数据库、设计草稿、开发截图和视频制作工程不进入源码仓库。

[隐私说明](https://biotrip.eazylee.si/privacy) · [图片与字体来源](https://biotrip.eazylee.si/credits) · [素材许可档案](docs/assets/README.md)

本仓库公开源代码，未声明统一开源许可证。第三方素材与 Skill 保留各自许可。

<br />

<p align="center">
  <img src="public/biotrip-icon.svg" width="36" alt="BioTrip icon" /><br />
  <sub>独立构建 · <a href="https://github.com/EazyLee30">Eazy Lee</a></sub><br /><br />
  <strong>世界很大，按你的节奏走。</strong><br />
  <a href="https://biotrip.eazylee.si/app">与 BioTrip 一起出发 ↗</a>
</p>
