# 第六阶段公开验收证据

日期：2026-11-01。完整结论及发布前待办见 [第六阶段报告](../../../第六阶段-联调与发布准备-2026-11-01.md)。

- `cloud-verification.json`：修复后真实云端场景结果，21 次函数调用均有请求 ID；实际微信账号 1、物理设备 0，并非独立测试环境。
- `database-permissions.json`：客户端直读和对不存在文档的非新增更新均被拒绝；云函数可读取。未创建探针文档。
- `native-verification.json`：顺序运行反馈、逐组类型、超级组的原生模拟器检查；每批后完整本机存储一致，原生弹层方法恢复通过。
- `cleanup-status.json`：首次失败轮及修复后重测轮均回读确认合成记录剩余 0。
- `rollback-package.json`：只读应急包的离线构建检查；未部署、未进行真实回退演练。

公开证据仅包含通过标记、数量、时间和源码哈希，不含微信身份、个人计划、完整请求 ID、精确文档 ID 或原始备份。私有原始结果保存在工程之外。原生截图由对应脚本保存在本机 `.impeccable/review`，本批不重复上传以前已留存的界面图片。

本机命令：

```powershell
node --test tools/review-regression.test.cjs tools/training-regression.test.cjs
node tools/build-recognition-catalog.cjs --check
node tools/verify-project.cjs
node tools/compile-wxml.cjs
```

其他脚本需要开发者工具自动化端口 9420，并设置工程外的 `TIEPU_STAGE6_PRIVATE_DIR`。`stage6-cloud-check.cjs verify` 会写入预登记的四条合成记录，应先备份并安排精确清理；禁止盲目重复。`acl` 仅读取并尝试更新不存在的文档，`cleanup-check` 仅读取已登记记录的剩余数量。`miniapp-stage6-check.cjs` 使用隔离的本机合成账号，不写训练云数据。

本批检查不替代独立测试环境、真实双账号隔离、iOS／Android 实机、小范围试用和微信平台隐私设置核验。
