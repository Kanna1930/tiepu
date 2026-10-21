# 铁谱微信小程序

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
- `cloudfunctions/`：六个云函数及部署必需的目录、素材清单和配置。重新部署时使用云端安装依赖；服务端密钥仍应配置在云环境，不要放入客户端。
- `project.config.json`：小程序和云函数入口、编译及打包配置。
- `project.private.config.json`：本机开发者工具设置。

教学视频、动图等线上素材继续通过现有云存储及目录清单使用；本次清理未删除云端文件、数据库或云函数，也未重新部署或发布。

## 备份与清理记录

- 完整备份：`C:\Users\l8866\Desktop\WeChat.zip`，本次未改动。
- 最新兼容版介绍视频与原始 1080p 导出：`C:\Users\l8866\Desktop\铁谱视频成品-20261016`。
- 删除与验证记录、额外保留的压缩包：`C:\Users\l8866\Documents\Codex\2026-10-16\wechat-cleanup`。
- 清理内容发送至 Windows 回收站，确认工程可用前不要清空。完整开发历史、测试与生成工具可从备份恢复。

本次已保留现有全部小程序与云函数源码，未借清理修改产品功能。
