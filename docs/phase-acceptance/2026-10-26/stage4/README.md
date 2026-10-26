# 第四阶段界面与结果

原生微信开发者工具模拟器，隔离演示数据，没有云端训练写入；原有账号与关键本机数据已恢复。

| 场景 | 截图 |
| --- | --- |
| 动作级难度与可选原因，重复回答不改记录 | [反馈与原因](feedback-and-reason.png) |
| 来源、主观回答、实际记录范围与超级组差异 | [依据与差异](basis-and-differences.png) |
| 课表改变后旧选择失效，不能直接开始 | [旧选择失效](stale-choice.png) |
| 应用后保留来源与单场记录 | [应用来源](applied-once.png) |
| 已使用、撤销和失效记录保留原依据 | [调整记录](adjustment-audit.png) |
| 不适与普通调整分开 | [不适分流](discomfort-separated.png) |

[脱敏运行结果](evidence.json)。复现工具为 `tools/miniapp-stage4-check.cjs`，需启用自动化端口 9420；可通过 `TIEPU_UI_PRIVATE_BACKUP` 指定工程之外的私人原状态备份。

此处是模拟器与本机逻辑验收；真实双设备离线并发、跨账号与完整云端新增字段往返仍为发布前待办。
