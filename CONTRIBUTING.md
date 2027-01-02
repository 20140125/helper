# 贡献指南

感谢你对 **Helper 智能提醒系统** 的关注！本文档说明如何参与项目贡献。

---

## 目录

- [行为准则](#行为准则)
- [如何贡献](#如何贡献)
- [开发环境搭建](#开发环境搭建)
- [分支规范](#分支规范)
- [提交规范](#提交规范)
- [代码规范](#代码规范)
- [提交 Merge Request](#提交-merge-request)
- [报告问题](#报告问题)

---

## 行为准则

- 尊重所有贡献者，保持友善和专业的沟通
- 聚焦于技术问题，避免无关争论
- 接受建设性的批评，共同提升代码质量

---

## 如何贡献

你可以通过以下方式参与贡献：

| 方式 | 说明 |
|------|------|
| 🐛 报告 Bug | 提交 Issue 描述问题复现步骤 |
| 💡 功能建议 | 提交 Issue 描述新功能需求 |
| 📝 改进文档 | 修正文档错误或补充说明 |
| 🔧 提交代码 | Fork 后提交 Merge Request |

---

## 开发环境搭建

### 环境要求

| 依赖 | 版本 | 用途 |
|------|------|------|
| Bash | ≥ 4.0 | 脚本运行环境 |
| Python 3 | ≥ 3.6 | 农历转换、JSON 处理 |
| Node.js | ≥ 16 | Web 管理界面 |
| curl | 任意 | API 请求 |

> 以下初始化步骤适用于 Linux 生产机 / 宿主机开发；macOS 开发机改用 Docker 环境对齐生产 Linux，见 [README](README.md)「用 Docker 启动」。

### 初始化步骤

```bash
# 1. 克隆仓库
git clone <repository-url>
cd helper

# 2. 配置环境变量
cp web/.env.example web/.env
# .env 只填 DB_* 数据库连接；Webhook 与 API Keys 在 Web 管理界面 /「系统配置」页维护（存 hp_env_config）

# 3. 安装 Python 依赖
pip3 install lunar-python

# 4. 安装 Web 依赖
cd web && npm install
cd frontend && npm install

# 5. 验证脚本语法
find scripts/ -name "*.sh" | xargs -I{} bash -n {}
bash -n docker/code-spec-inspect.sh .githooks/pre-commit
echo "✅ 语法检查通过"
```

### 启动开发环境

```bash
# 启动守护进程
bash scripts/daemon.sh start

# 启动 Web 管理界面（开发模式）
cd web && npx ts-node server.ts
# 访问 http://localhost:9527
```

---

## 分支规范

| 分支类型 | 命名格式 | 说明 |
|----------|----------|------|
| 主分支 | `master` | 稳定版本，受保护 |
| 功能分支 | `feature/xxx` | 新功能开发 |
| 修复分支 | `fix/xxx` | Bug 修复 |
| 文档分支 | `docs/xxx` | 文档更新 |
| 重构分支 | `refactor/xxx` | 代码重构 |

```bash
# 创建功能分支示例
git checkout -b feature/add-weather-forecast
```

---

## 提交规范

提交信息遵循 [Conventional Commits](https://www.conventionalcommits.org/zh-hans/) 规范：

```
<类型>(<范围>): <简短描述>

[可选正文]

[可选脚注]
```

### 提交类型

| 类型 | 说明 |
|------|------|
| `feat` | 新增功能 |
| `fix` | 修复 Bug |
| `docs` | 文档更新 |
| `style` | 代码格式调整（不影响逻辑） |
| `refactor` | 代码重构（不新增功能，不修复 Bug） |
| `perf` | 性能优化 |
| `test` | 添加或修改测试 |
| `chore` | 构建流程或辅助工具变更 |

### 提交示例

```bash
# 新增功能
git commit -m "feat(scripts): 新增自定义规则执行脚本 custom_rules.sh"

# 修复 Bug
git commit -m "fix(workday): 修复 exit 0 与 log_info 拼在同一行的语法错误"

# 文档更新
git commit -m "docs: 在知识库管理页更新文档并重新导出种子 SQL"

# 重构
git commit -m "refactor(daemon): 整合 start_daemon.sh 和 stop_daemon.sh 为 daemon.sh"
```

---

## 代码规范

### Shell 脚本规范

所有 Shell 脚本必须遵循以下规范（详见 [.codebuddy/skills/helper-scripts-spec/SKILL.md](/.codebuddy/skills/helper-scripts-spec/SKILL.md)）：

```bash
#!/bin/bash
# 脚本说明注释

# 1. 加载路径配置（必须第一个加载）
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/project_config.sh"

# 2. 定义日志文件（必须在 source log_utils.sh 之前）
LOG_FILE="${LOG_DIR}/your_script.log"

# 3. 加载日志工具
source "${SCRIPT_DIR}/log_utils.sh"

# 4. 业务逻辑
main() {
    log_info "脚本开始执行"
    # ...
    log_info "脚本执行完成"
}

main "$@"
```

**关键规范：**

- ✅ 所有脚本必须通过 `bash -n` 语法检查，CI 的 `shell:lint` 还会跑 `shellcheck --severity=error`；范围含 `scripts/` 下的 `.sh`、`docker/code-spec-inspect.sh` 与 `.githooks/pre-commit`
- ✅ 使用 `log_info`、`log_warning`、`log_error` 统一日志输出
- ✅ 使用 `${PROJECT_DIR}` 替代硬编码路径
- ✅ 函数名使用 `snake_case`
- ✅ 变量名使用大写 + 下划线（全局变量）或小写（局部变量）
- ❌ 禁止硬编码 `/data/workspace` 等绝对路径
- ❌ 禁止在脚本中直接 `echo` 输出，统一使用日志函数

### Web 代码规范

Web 部分（TypeScript/Vue）遵循项目内置 ESLint 规范（详见 [.codebuddy/skills/helper-web-spec/SKILL.md](/.codebuddy/skills/helper-web-spec/SKILL.md)）：

```bash
# 运行代码检查（内容哈希缓存 + --max-warnings 0，warning 也会阻断）
cd web && npm run lint

# 前端类型检查（vue-tsc，覆盖 .vue 的 script setup）
cd web && npm run typecheck

# 自动修复（不带缓存）
cd web && npm run lint:fix
```

提交前与构建前会自动跑阻断式规范巡检（ESLint + `.codebuddy/skills/helper-web-spec/scripts/` 的 7 个 `check-*.ts`，见 [README](README.md)「提交前 / 构建前规范巡检」）；巡检共 9 项，另含前端类型检查 `typecheck`（`vue-tsc --noEmit`，需 `web/frontend/node_modules`）；失败项若实现了 `--fix` 会先自动修一次再复检（`pre-commit` 下重新暂存修复文件，CI 只校验不改写），仍有残留才阻断；clone 后执行一次 `bash docker/install-git-hooks.sh` 安装提交钩子，CI 的构建阶段也会跑同一组检查。

---

## 提交 Merge Request

1. **Fork 仓库**并创建功能分支
2. **编写代码**，确保遵循代码规范
3. **本地验证**：
   ```bash
   # 验证脚本语法
   find scripts/ -name "*.sh" | xargs -I{} bash -n {}
   bash -n docker/code-spec-inspect.sh .githooks/pre-commit

   # 验证 Web 代码
   cd web && npm run lint
   cd web && npm run typecheck
   ```
4. **提交代码**，遵循提交规范
5. **创建 MR**，填写以下信息：
   - **标题**：简洁描述变更内容
   - **描述**：说明变更原因、实现方式、测试方法
   - **关联 Issue**：如有相关 Issue，使用 `Closes #xxx` 关联
6. **等待 Review**：根据反馈修改代码

### MR 检查清单

提交 MR 前，请确认以下事项：

- [ ] 代码通过 `bash -n` 语法检查与 `shellcheck --severity=error`，范围含 `docker/code-spec-inspect.sh`、`.githooks/pre-commit`
- [ ] 新增脚本已加载 `project_config.sh` 和 `log_utils.sh`
- [ ] 无硬编码路径，使用 `${PROJECT_DIR}` 变量
- [ ] 相关文档已同步更新（知识库文档内容、`scripts/README.md`、`web/README.md`、根目录 `README.md`）
- [ ] 架构 / 流程变更后已同步 `.codebuddy/skills/` 规范文档与 `.codebuddy/commands/` 快捷指令
- [ ] 新增 i18n 文案后已手工补 `sql/i18n/35_i18n_messages.sql` 种子并跑 `npm run i18n:types`
- [ ] 改过权限码 / 触发脚本配置后已同步对应种子（`sql/rbac/03_permissions.sql`、`sql/trigger/43_trigger_scripts.sql`）
- [ ] 新增接口已在 `hp_api_permissions` 登记映射并同步 `sql/rbac/07_api_permissions.sql`
- [ ] 新增页面已同步 `hp_nav_items`（经贾维斯 `manage_navigation` 审批变更，或补 `sql/navigation/41_navigation.sql` 种子；`/navigation-admin` 为只读详情）
- [ ] 删除 / 收起页面前已核对 `hp_nav_items` 注册表、贾维斯 `query_pages` 工具、仪表盘快捷入口与路由依赖（从菜单收起的隐藏页仍是贾维斯直连入口，不可直接删路由）
- [ ] 改过前端源码（含 CSS）后已 `cd web/frontend && npm run build`
- [ ] `CHANGELOG` 已记录本次变更
- [ ] 提交信息符合 Conventional Commits 规范

> 数据库唯一真源、全库备份下载、接口鉴权与 9527 构建托管等实现细节，见 `web/README.md`；贾维斯的技能说明书由 `manage_skill_docs` 工具经人工审批维护，正文与工具参数 Schema 同存 `hp_ai_skill_docs`，Web「技能库」页（`/skill-store`）只读详情 + 装卸；改动后同步 `sql/ai/48_ai_skill_docs.sql` 种子。

---

## 报告问题

提交 Issue 时，请提供以下信息：

### Bug 报告模板

```
**问题描述**
简洁描述遇到的问题。

**复现步骤**
1. 执行 `bash scripts/xxx.sh`
2. 查看日志 `tail -50 logs/xxx.log`
3. 出现错误 `...`

**期望行为**
描述期望的正确行为。

**实际行为**
描述实际发生的错误行为。

**环境信息**
- 操作系统：Ubuntu 20.04
- Bash 版本：5.0.17
- Python 版本：3.8.10
- Node.js 版本：18.x

**日志输出**
粘贴相关日志内容。
```

### 功能建议模板

```
**功能描述**
简洁描述希望新增的功能。

**使用场景**
描述该功能的使用场景和价值。

**实现思路**（可选）
如有实现思路，可以简要描述。
```

---

## 联系维护者

如有疑问，可通过以下方式联系：

- 提交 Issue
- 企业微信联系项目维护者

---

感谢你的贡献！🎉
