# AGENTS.md

## 项目简介
- **runcat · 酷跑小猫**：给小朋友（6–10 岁）玩的浏览器跑酷游戏，主角是程序化建模的橘猫幼崽 Running Kitten（`model/running_kitten.glb`）。
- 技术栈：Vite + three.js（浏览器端，纯静态构建，无后端）。

## 目录导航
- `model/` — 小猫模型资产（`running_kitten.glb`、`.blend`、建模脚本、渲染图）**只读**
- `game/` — 跑酷游戏源码
  - `game/public/` 静态资源（复制/引用 `running_kitten.glb`）
  - `game/src/` 源码
  - `game/docs/` 截图与验证记录（如有）

## 本地命令（在 `game/` 下执行）
- 安装依赖：`npm install`
- 本地开发：`npm run dev`
- 生产构建：`npm run build`
- 预览构建：`npm run preview`
- 自动化检查：`<如 npm run lint / npm test，由实现任务补充>`

> 验收以这些命令的实际输出为准；跑不了要说明原因，不能假装通过。

## 代码规范
- 使用 ES modules；源码结构清晰（场景、角色、障碍、输入、UI、状态分离）
- 依赖保持精简，新增依赖需说明理由
- 内容必须适合儿童：无暴力、无恐怖元素，失败反馈温和鼓励
- 面向 6–10 岁：操作简单（跳跃 / 滑铲），难度渐进，触屏可用

## 禁止改动 / 禁区
- `model/` 下任何文件（glb、blend、脚本、渲染图）
- `node_modules/`、`dist/` 等生成物与密钥文件不得提交
- 不直接推 `main`；合并 PR 需人工批准

## 完成标准（DoD）
- [ ] `npm run build` 通过
- [ ] 核心玩法可运行：开始界面、自动奔跑、跳跃/滑铲避障、收集物、计分、失败与一键重开
- [ ] 桌面与移动端（触屏）都可玩，窗口缩放正常
- [ ] 画面与文案适合儿童，无控制台报错
- [ ] 截图/验证记录已保存，README 已更新

## PR 规范
- 标题：`feat(game): <summary>` 等 Conventional Commits 风格
- 描述：改了什么 / 怎么玩 / 怎么验证（命令 + 截图）/ 风险
- 一个 PR 一个任务，不夹带无关改动

## Agent 协作规则
- 提交署名：使用当前 git 用户身份，不添加 Claude Code 等 AI 共同作者署名/署名行
- 在独立分支 / worktree 中开发，不直接推 `main`
- 不修改其他 worker 的分支；冲突或阻塞先报告
- 汇报必须带证据：改动文件、运行命令与结果、截图路径、遗留问题
- 需要人工决策（合并、发布、需求歧义）时停下来上报
