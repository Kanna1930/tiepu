# 铁谱微信小程序

## 2026-10-25 最新进度

阶段 1 的关键流程原型、状态说明及模拟器视觉验收已完成。阶段 2 已新增明确的次数口径、不同口径的历史隔离、独立客户端恢复与冲突测试，并保留旧打卡的原始含义。截图、验证层级及尚待实机验证的项目见 [阶段验收与后续任务](docs/阶段验收与后续任务-2026-10-25.md)。原始 [开发流程](docs/A-B模式与自适应训练开发流程-2026-10-23.md) 按用户附件原样保留。

阶段 2 后续补充：休息计时支持退出页面后恢复原截止时间；新增次数字段已通过真实云端回读、独立客户端恢复、旧版记录模块编辑与冲突重试，合成记录已清理。详见 [恢复与真实云端验收](docs/phase-acceptance/2026-10-25/recovery.md)。真实双设备与双微信账号尚未验收。

`syncProfile`、`syncTraining` 已于 10 月 24 日部署并完成真实云端回读和集合权限复核，当前状态见 [部署报告](docs/云函数部署与真实回读-2026-10-24.md)。新版小程序客户端尚未发布。以下 10 月 23 日及之前的段落为历史实施记录，不代表当前云端状态。

## 2026-10-23 A/B 模式与训练记录首版

新增新手 A / 进阶 B 模式、自定义课表与双动作超级组、独立训练场次、逐组实际记录、历史纠错、训练后及下次恢复反馈、可预览的减量安排。详细交付范围、真实云端核查结果、发布依赖与限制见 [实施与云端核查](docs/实施与云端核查-2026-10-23.md)。

云端核查确认已有四周计划，但当前部署的 `syncProfile` 是旧协议，本机最新计划尚未与云端一致。客户端新增“立即备份并核验云端计划”；训练历史备份需要单独同意并部署新增的 `syncTraining`。本轮本地实现不代表已发布，详见核查说明。

本轮校验：

```powershell
node --test tools/review-regression.test.cjs tools/training-regression.test.cjs
node tools/build-recognition-catalog.cjs --check
node tools/verify-project.cjs
node tools/compile-wxml.cjs
```

后两个模拟器工具需要先启动开发者工具自动化端口 9420：`tools/miniapp-probe.cjs` 只读核查云端计划；`tools/miniapp-ui-check.cjs` 使用独立演示账号的本机数据测试，并在 finally 中恢复原账号和关键本机数据，不进行云端写入。

## 2026-10-21 审查修复

已同步 GitHub `2fb5d0c` 的 GLM-4.6V 识别方案，并优化档案冲突保护、目录维护、页面数据传输与错误兜底。逐项处理、模型判断、验证结果和发布注意事项见 [审查修复说明](docs/审查修复说明-2026-10-21.md)。仓库同步保存源码、生成工具与测试说明；云函数和小程序尚未部署或发布。

本地检查无需安装根目录 npm 依赖：

```powershell
node tools/build-recognition-catalog.cjs --check
node tools/verify-project.cjs
node --test tools/review-regression.test.cjs
```

识别目录维护以 `tools/recognition-catalog.source.json` 为准，修改后运行 `node tools/build-recognition-catalog.cjs`。以下为原工程清理与导入说明。

本目录是清理后的可编译工程，保留小程序源码、云函数及微信开发者工具配置。素材原包、实验、预览、视频导出、历史文档和测试工具已移出工程。

## 打开与编译

在微信开发者工具中导入本文件夹，沿用现有 AppID 和项目配置，然后点击“编译”。无需在根目录安装 npm 包。

- `miniprogram/`：页面、组件、训练计划、器械目录和运行必需的本地图片。
- `cloudfunctions/`：原有六个云函数、新增训练记录同步函数及部署必需的目录、素材清单和配置。重新部署时使用云端安装依赖；服务端密钥仍应配置在云环境，不要放入客户端。
- `project.config.json`：小程序和云函数入口、编译及打包配置。
- `project.private.config.json`：本机开发者工具设置。

教学视频、动图等线上素材继续通过现有云存储及目录清单使用；本次清理未删除云端文件、数据库或云函数，也未重新部署或发布。

## 备份与清理记录

- 完整备份：`C:\Users\l8866\Desktop\WeChat.zip`，本次未改动。
- 最新兼容版介绍视频与原始 1080p 导出：`C:\Users\l8866\Desktop\铁谱视频成品-20261016`。
- 删除与验证记录、额外保留的压缩包：`C:\Users\l8866\Documents\Codex\2026-10-16\wechat-cleanup`。
- 清理内容发送至 Windows 回收站，确认工程可用前不要清空。完整开发历史、测试与生成工具可从备份恢复。

本次已保留现有全部小程序与云函数源码，未借清理修改产品功能。
