# MWGadgets

为 MediaWiki 构建独立部署的小工具。

## 开发命令

```sh
pnpm install --frozen-lockfile
pnpm fmt              # 格式化
pnpm fmt:check        # 检查格式
pnpm lint             # 运行 Oxlint（含类型感知检查）和 Stylelint
pnpm lint:fix         # 自动修复 lint 问题
pnpm build            # 类型检查并构建小工具
```

Oxfmt 保留 120 列宽度，箭头函数参数加括号，JSON 和 YAML 使用两空格缩进，其余源码使用四空格。

## 目录与部署

- `src/gadgets/<GadgetName>/` 存放单个小工具，入口文件与目录同名。脚本小工具以独立 IIFE 加载，纯样式小工具直接生成 CSS。
- `src/shared/` 存放共享 API、页面读取及通知模块。调用方按模块直接导入，例如 `@/shared/api`。
- `src/types/` 存放项目使用的站点类型声明。

构建成功后会整体替换 `dist/`。改动影响产物时，运行构建并将生成文件随源码一并提交。CI 会检查产物与源码是否同步。
