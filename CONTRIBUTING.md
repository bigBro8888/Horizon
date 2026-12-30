# Contributing to Now AI News / 参与贡献

This repository is the website adaptation of [Horizon](https://github.com/Thysrael/Horizon). Contributions to the site/exporter, deployment, documentation, and tests are welcome. For an issue in upstream scraping or AI processing, first check whether it reproduces upstream. The upstream maintainers are not responsible for this site's operations.

## Local development

1. Fork or clone this repository and create a focused branch.
2. For a static preview, follow the key-free preview in [README.md](README.md).
3. For code changes, install development dependencies and run the relevant tests:

   ```sh
   uv sync --extra dev
   uv run pytest
   npm run test:functions
   python scripts/check_static_site.py
   ```

4. For frontend changes, update the source under `src/web/static/`, not only the generated `public/` snapshot. When required, run the static exporter locally and inspect the resulting output; avoid committing unrelated generated daily news or media.
5. For a pull request, explain the problem, intended fix, test commands and actual results, and any remaining limitations. Clearly identify material AI-assisted changes and verify them yourself. Keep upstream attribution and the MIT license intact.

## Reporting issues

Use the [repository's issue tracker](https://github.com/bigBro8888/Horizon/issues) for reproducible website bugs and feature proposals. Include the affected commit/branch, expected vs observed behavior, environment, and a small reproducible example or redacted screenshot. Avoid duplicate reports, personal data, credentials, live user records, and proprietary material. Never use production credentials in tests. Do not post security vulnerabilities publicly; see [SECURITY.md](SECURITY.md) for guidance.

For a source proposal, describe the public source, its relevance, and any applicable access and reuse restrictions; do not submit private feeds or tokens.

## 中文贡献说明

欢迎围绕站点适配、静态导出、部署、文档和测试提供真实的改进。先按中文 README 本地预览，开发后执行相关测试；提交 PR 需说明问题、改动、实测结果和未验证事项，保持改动聚焦，保留上游署名。不要把真实账号、密钥、用户数据或日常生成的无关内容提交到仓库。上游问题先在上游复现，安全问题不要公开披露。
