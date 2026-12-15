# 开发与贡献

使用 `.node-version` 指定的 Node.js 和 `package.json` 指定的 pnpm 版本。

```sh
pnpm install --frozen-lockfile
pnpm fmt              # 格式化 TS、JSON、Markdown 等
pnpm lint             # Oxlint 和 Stylelint
pnpm typecheck        # 不构建产物，只检查类型
pnpm check:boundaries # 检查工具之间的导入
pnpm test             # Vitest：构建、检查和 dist 替换测试
pnpm build            # 类型检查、构建并更新 dist/
```

## 新建小工具

1. 单文件脚本：`src/gadgets/Example/index.ts`。
2. 带 UI 的脚本：从 `index.ts` 或 `index.tsx` 初始化，组件可放在 `components/`；同目录的 `style.scss` 由入口显式导入，样式随脚本加载。
3. 纯样式：`src/gadgets/Example/index.scss`，不要另建脚本入口。

目录名是工具名，也是产物名及提交 scope。只在跨工具确实有复用时才抽到 `src/shared/`。萌百专有声明仅供 TypeScript 使用；如依赖 `ext.gadget.site-lib`、`ext.gadget.libOOUIDialog` 或 `ext.gadget.libDiscussionUtil`，仍需按各自的 ResourceLoader 依赖加载，类型声明不会加载运行时模块。

新增、移除或重命名工具时运行 `pnpm scopes`，将生成的编辑器 scope 随源码提交。只要有任何工具构建失败，就不会替换 `dist/`；构建成功后将生成的文件随源码提交，CI 会验证两者一致。

如果构建进程在替换产物时被强制结束，先确认没有构建还在运行，再移除残留的 `.dist-lock/` 后重跑。`.dist-backup/` 是可能的上一份完整产物，由下次成功的构建回收，不需要手动删除。
