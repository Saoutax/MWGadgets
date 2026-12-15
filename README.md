# MWGadgets

为 MediaWiki 构建独立部署的小工具。所有工具共用一套依赖和构建，产物分别部署。

- `src/gadgets/<GadgetName>/`：入口为 `index.ts`、`index.tsx` 或 `index.scss`，三选一。
- `src/shared/`：跨工具复用的代码。工具之间不直接引用内部文件。
- `src/types/`：项目类型声明；站点注入的全局类型归入 `moegirl/`。
- `scripts/` 和 `tests/`：构建、仓库检查及其测试。
- `dist/`：脚本以独立 IIFE 和 sourcemap 发布，纯样式只发布 CSS。文件名取工具目录名，不取入口名。

开发、添加工具和提交产物的步骤见 [CONTRIBUTING.md](CONTRIBUTING.md)。
