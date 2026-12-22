# 发布新版本步骤

在准备发布前先阅读本文件与仓库根目录的 [AGENTS.md](../../AGENTS.md)。

1. 确认待发布改动已合入当前分支，工作区没有无关改动；仓库默认分支是 `master`。
2. 更新 `package.json` 的 `version` 为 `X.Y.Z`（不带 `v` 前缀）。`src/version.ts` 由构建脚本从 `package.json` 生成，不要手改或提交。
3. 在 `CHANGELOG.md` 顶部新增 `## vX.Y.Z` 条目，记录用户可见的改动。
4. 确认根 `package.json` 含 DeckyHub 要求的 `repository`：`https://github.com/tangjiahui-cn/ds5-haptics`。
5. 本地验证：
   - `pnpm install --frozen-lockfile`
   - `pnpm build`（生成 `src/version.ts` → `tsc --noEmit` → `rollup`）
   - 改过 Python 时运行 `python3 -m py_compile main.py mhwild_haptics.py`
   - 改过 shell 脚本时运行 `bash -n scripts/*.sh`
6. 提交版本改动，沿用仓库风格，例如 `fix: <摘要> (vX.Y.Z)` 或 `chore: <摘要> (vX.Y.Z)`。
7. 为提交打附注标签，消息沿用历史格式：
   `git tag -a vX.Y.Z -m "DS5-Haptics vX.Y.Z: <一句话摘要>"`
8. 推送当前分支和标签：`git push origin master --tags`。
   - workflow 的 `on.push.branches` 只有 `main`，因此普通 push 到 `master` 不会触发 CI；`v*` 标签会触发 `.github/workflows/build.yml` 并创建 GitHub Release。
9. 等待 `Build Decky Plugin` 成功，并检查生成的 Release 资产 `DS5-Haptics.zip`：
   - 顶层目录为 `DS5-Haptics/`
   - 包含 `plugin.json`、`package.json`、`main.py`、`mhwild_haptics.py` 和 `dist/index.js`
   - zip 内 `package.json` 的 `version` 为 `X.Y.Z`
10. 不要修改已发布的 tag、Release 或其 zip 资产；需要修复时发布新版本。
