---
name: 铁谱
description: 新手橙色教学与进阶蓝色训练共用的微信小程序视觉系统
colors:
  advanced-primary: "#2563EB"
  advanced-primary-ink: "#FFFFFF"
  advanced-soft: "#DCE9FF"
  advanced-bg: "#F3F7FF"
  advanced-surface: "#FFFFFF"
  advanced-control: "#E5EDFA"
  advanced-text: "#172B46"
  advanced-body: "#344760"
  advanced-muted: "#506580"
  advanced-link: "#1D4ED8"
  advanced-line: "#D6E1F0"
  advanced-disabled: "#E1E9F4"
  advanced-success: "#1C6D50"
  advanced-error: "#B3263A"
  advanced-dark-primary: "#8CB9FF"
  advanced-dark-primary-ink: "#102342"
  advanced-dark-soft: "#254873"
  advanced-dark-bg: "#132238"
  advanced-dark-surface: "#1B304D"
  advanced-dark-raised: "#243D60"
  advanced-dark-text: "#F2F6FF"
  advanced-dark-body: "#D0DDF0"
  advanced-dark-muted: "#AEC2DF"
  advanced-dark-link: "#9CC5FF"
  advanced-dark-line: "#385472"
  advanced-dark-disabled: "#24364E"
  advanced-dark-success: "#87DCBB"
  advanced-dark-error: "#FFB6BC"
  beginner-primary: "#F56828"
  beginner-primary-ink: "#30170B"
  beginner-soft: "#FFF0E6"
  beginner-bg: "#F6F4F1"
  beginner-surface: "rgba(255, 255, 255, .82)"
  beginner-text: "#292724"
  beginner-body: "#514B46"
  beginner-muted: "#655D57"
  beginner-link: "#B74310"
  beginner-dark-primary: "#F78343"
  beginner-dark-soft: "#41302A"
  beginner-dark-bg: "#17191C"
  beginner-dark-surface: "rgba(41, 43, 48, .92)"
  beginner-dark-text: "#FAF5EF"
  beginner-dark-body: "#DDD5CE"
  beginner-dark-muted: "#C4BCB4"
  beginner-dark-link: "#FFB087"
typography:
  headline: { fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif', fontSize: "58rpx", fontWeight: 700, lineHeight: 1.22, letterSpacing: "-1rpx" }
  title: { fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif', fontSize: "34rpx", fontWeight: 650, lineHeight: 1.4 }
  body: { fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif', fontSize: "28rpx", lineHeight: 1.75 }
  label: { fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif', fontSize: "24rpx" }
  button: { fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif', fontSize: "30rpx", fontWeight: 650, lineHeight: 1.5 }
  dock-label: { fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif', fontSize: "12px", fontWeight: 500, lineHeight: 1.3 }
rounded:
  card: "64rpx"
  control: "32rpx"
  primary-button: "36rpx"
  field: "20rpx"
  compact: "16rpx"
  chip: "999rpx"
  dock: "36px"
  dock-item: "30px"
spacing:
  page: "40rpx"
  card: "32rpx"
  card-gap: "24rpx"
  field-gap: "12rpx"
  dock-inset: "12px"
components:
  button-primary: { backgroundColor: "{colors.advanced-primary}", textColor: "{colors.advanced-primary-ink}", typography: "{typography.button}", rounded: "{rounded.primary-button}", padding: "22rpx 24rpx", width: "100%" }
  button-secondary: { backgroundColor: "{colors.advanced-control}", textColor: "{colors.advanced-link}", rounded: "{rounded.control}", padding: "22rpx", width: "100%" }
  training-input: { backgroundColor: "{colors.advanced-control}", textColor: "{colors.advanced-text}", rounded: "{rounded.field}", padding: "12rpx 16rpx", width: "100%" }
  chip: { backgroundColor: "{colors.advanced-soft}", textColor: "{colors.advanced-link}", typography: "{typography.label}", rounded: "{rounded.chip}", padding: "0 18rpx" }
  card: { backgroundColor: "{colors.advanced-surface}", rounded: "{rounded.card}", padding: "{spacing.card}" }
  dock: { backgroundColor: "{colors.advanced-surface}", rounded: "{rounded.dock}", padding: "4px" }
  compact-completion: { backgroundColor: "{colors.advanced-soft}", textColor: "{colors.advanced-link}", rounded: "{rounded.compact}", padding: "12rpx 4rpx", width: "44px" }
---

# Design System: 铁谱

## Overview

铁谱是帮助用户学习动作并记录真实训练表现的微信小程序。新手保留橙色教学，进阶以蓝色组织高频训练操作；浅色使用浅蓝底与白色表面，暗色使用深蓝底与亮蓝强调。两种模式共享系统字体、字号、圆角、控件与导航交互。
本记录沿用用户于 2026-10-24 确认的既有风格，不新增北极星比喻。使用场景为 Operate：优先读清动作与实际组数据。
**Key Characteristics:**
- 先看清动作与实际组数据，再呈现辅助信息。
- 主题改变颜色语义，不改变共同控件和导航交互。
- 浅暗主题覆盖页面、原生栏、勾选色和底部导航。
证据：PRODUCT.md；miniprogram/app.wxss、styles/professional.wxss、styles/training.wxss；workout 样式、persistent-dock、experience-mode.js 与 app.js。代表截图见 .impeccable/review/phone-{a-home,b-home,b-workout,b-mine}.png。
独立审查 blue-theme-review.json 为 ship，仅含实际浅色开发工具截图。暗色已核对源码、受控主题测试与对比度；尚无暗色模拟器或真机截图，不代表暗色真机验收通过。

## Colors

### Primary
进阶训练蓝用于主操作；强调浅底用于选中、组记录与胶囊；强调文字蓝用于链接。暗色用亮蓝与深色按钮文字保持层次。新手教学橙及暖色表面沿用全局样式。
### Neutral
进阶浅色以浅蓝页面底、白色表面与蓝灰文字分层；暗色以深蓝页面底、深蓝表面及更亮的控件层分层。成功绿与错误红承担状态语义，不替代主题主色。
主题映射：bg→--bg-main；surface→--card-bg（进阶同时为 --sheet-bg）；control/raised→--control-bg/--card-raised；text/body/muted/link→对应 --text-*；line→--line-soft/--glass-line；disabled→--disabled-bg 与骨架底；success/error→--state-green/--state-red。
进阶浅色 --card-raised/--sheet-bg/骨架高光复用白色；暗色 --control-bg 复用 raised，骨架高光复用 line；--nav-bg/--peach-bg/--stone-bg 均复用对应页面底。禁用文字复用 muted。
历史兼容名 --accent-orange 表示当前主题主色；进阶时它承载蓝色。--accent-foreground 为按钮前景；--accent-soft 为强调浅底。新手暗色未重写按钮前景，沿用新手浅色前景。
**The Theme Semantics Rule.** 橙色属于新手教学，蓝色属于进阶训练；进阶必须同时提供浅蓝浅色与深蓝暗色主题。

## Typography

所有文字使用 frontmatter 的系统字体栈；页面继承行高（1.5），正文说明按 body 使用更松行高。标题、章节、正文与标签沿用既有层级，主题样式不覆盖它们。底部导航选中标签字重（600）。
**The Shared Geometry Rule.** 切换训练模式时沿用共享字体、圆角和控件尺寸；主题层不另建排版体系。

## Layout

页面纵向流式布局：顶边（32rpx），左右使用 page 间距；底部预留 calc(112px + env(safe-area-inset-bottom))。窄于（350px）时左右间距（28rpx）、页标题（52rpx）；训练页顶边（36rpx）。
训练字段默认三等分网格，间隔使用 field-gap；紧凑组表使用 flex，两侧菜单/完成列各固定（44px），中间重量与次数列可收缩且 min-width: 0。保留实际数值和未记/完成状态，不以视觉填充代替数据。

## Elevation & Depth

以背景与表面色分层，卡片和浮动导航辅以柔和阴影。源阴影及导航动画记录在 sidecar；进阶浅色阴影偏蓝、暗色偏黑。新手沿用暖色渐变背景，进阶背景为实色，不据此扩展新页面装饰。

## Shapes

共享大圆角卡片、较小圆角控件与胶囊标签；字段和紧凑组控件使用各自已存在的圆角。Dock 保持 px 尺寸，其余已提取布局 token 多为 rpx；两者不可互换。

## Components

主按钮整行，最小高度（52px）；通用按钮最小高度（44px）。次按钮使用控件底与主题链接色；文字操作透明底，内边距（12rpx 16rpx）。按下透明度（.86），禁用使用禁用底与禁用文字且 opacity: 1；键盘焦点为主题链接色（2px）轮廓、偏移（3px）。
输入框使用控件底和主文字，最小高度（46px）；占位符使用 muted，光标使用主题链接色。紧凑字段收缩并居中；紧凑完成按钮（44px × 最小46px），完成后使用成功绿与控件底。
卡片使用 card token，底间距使用 card-gap；标签最小高度（48rpx）。训练完成块选中/完成分别使用强调浅底与成功状态，不能只依靠颜色隐藏文字或组数据。
底部 Dock 为固定四等分导航：左右各（12px），底部 calc(12px + env(safe-area-inset-bottom))，轨道/按钮高度（60px），图标（22px），标签见 dock-label；选中态为主题浅底透镜与强调图标/文字。保留 aria-current、无 clip-path 回退与减少动态效果行为。
进阶选中 SVG 使用 blue-* 与 blue-dark-* 配对，保持同一描边形状；系统主题变化同步原生栏、页面勾选色与导航状态。sidecar 预览将 rpx 按 375px 视口换算以供浏览器展示，不构成新尺寸规范。

## Do's and Don'ts

### Do:
- Do 按主题角色引用源变量，保留 rpx 与 px 的原始单位。
- Do 将动作名、实际重量/次数和组完成状态保持为训练操作的主要信息。
- Do 保留原生栏、勾选色及浅暗导航图标的同步更新。
### Don't:
- Don't 将内部 A/B 存储值写成用户可见模式名称。
- Don't 将进阶固定成黑色界面，或依据历史变量名把它改回橙色。
- Don't 将缩放截图像素当成布局规格，或将暗色源码验证称为暗色真机验收。
- Don't 将旧新手页面局部 kicker 等遗留漂移升格为系统规则（not-canonized）；本次仅记录主题系统，不修复既有漂移。
