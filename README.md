<p align="center">
  <img src="extension/icons/ai-translate-light.svg" alt="OpenTransAI 图标" width="88" height="88">
</p>

<h1 align="center">OpenTransAI</h1>

<p align="center">划词翻译 · 图片与截图翻译 · X / Reddit 原位翻译 · 本地简繁转换</p>

<p align="center">
  <a href="#快速开始"><img src="https://img.shields.io/badge/Chrome-123%2B-4285F4?style=flat-square&amp;logo=googlechrome&amp;logoColor=white" alt="Chrome 123+"></a>
  <a href="extension/manifest.json"><img src="https://img.shields.io/badge/Manifest-V3-34A853?style=flat-square" alt="Manifest V3"></a>
  <a href="#开发"><img src="https://img.shields.io/badge/JavaScript-Vanilla-F7DF1E?style=flat-square&amp;logo=javascript&amp;logoColor=black" alt="原生 JavaScript"></a>
  <a href="https://polyformproject.org/licenses/noncommercial/1.0.0"><img src="https://img.shields.io/badge/License-PolyForm_Noncommercial-7057FF?style=flat-square" alt="License: PolyForm Noncommercial 1.0.0"></a>
  <a href="https://github.com/szj-coder/OpenTransAI/stargazers"><img src="https://img.shields.io/github/stars/szj-coder/OpenTransAI?style=flat-square" alt="GitHub Stars"></a>
  <a href="https://github.com/szj-coder/OpenTransAI/issues"><img src="https://img.shields.io/github/issues/szj-coder/OpenTransAI?style=flat-square" alt="GitHub Issues"></a>
</p>

OpenTransAI 是一款 Chrome 翻译扩展。选中文字、右键图片或框选网页区域，就能在浮窗中对照阅读原文和译文。在 X 和 Reddit 上，还可以直接在帖子里切换原文和译文。

使用你自己的模型和 API Key，浏览器直接向你配置的云端或本机 AI 服务发送请求。无需注册 OpenTransAI 账号或部署项目后端。

<p align="center">
  <img src="docs/images/translation-example.jpg" alt="选中英文段落后，OpenTransAI 在下方浮窗中显示简体中文译文" width="840">
  <br>
  <sub>划词翻译示例，译文为模拟数据</sub>
</p>

## 快速开始

需要 **Chrome 123+**。下载并解压[仓库源码](https://github.com/szj-coder/OpenTransAI)，或克隆到本地。加载扩展无需安装 Node.js。

1. 打开 `chrome://extensions`，开启 **开发者模式**，点击 **加载已解压的扩展程序**。使用源码时选择 **`extension/`** 目录。使用 `OpenTransAI.zip` 时，先将它解压到一个空目录，再选择直接包含 **`manifest.json`** 的目录。
2. 点击工具栏中的 OpenTransAI 图标，阅读[隐私政策](extension/privacy/index.html)。选择 **同意并继续** 后，如未配置，**AI 服务** 会自动展开。按[服务配置表](#配置-ai-服务)选择协议，填写 API 地址、模型 ID 和 API Key。
3. 点击 **保存**，按提示允许访问服务地址。也可以先点 **测试连接** 并授权，测试成功后仍需保存。
4. 刷新已打开的普通网页，选中一句英文，点击选区旁的翻译图标。使用默认设置时，浮窗会逐步显示简体中文译文。

<details>
<summary>查看首次隐私说明和服务设置界面</summary>

<img src="docs/images/privacy-consent.png" alt="首次启用前的隐私说明，可选择暂不启用或同意并继续" width="400">
<img src="docs/images/settings.jpg" alt="工具栏设置面板，显示截图翻译、默认语言和展开的 AI 服务表单" width="400">

</details>

**只需简繁转换时，可以跳过服务配置。** 选中文字并点击翻译图标。扩展识别出中文后，点浮窗里的 **简** 或 **繁** 即可在本机转换。

## 功能

| 想翻译的内容 | 操作 |
| --- | --- |
| 网页文字 | 用鼠标或键盘选中文字，点击翻译图标。可展开原文、固定浮窗、复制译文或重译。浮窗支持浅色和深色显示。 |
| 图片中的文字 | 右键图片，选择 **OpenTransAI · 翻译图片**。浮窗显示识别出的原文和译文，网页上的图片保持原样。 |
| 无法选中的内容 | 点击工具栏中的 OpenTransAI → **截图翻译**，或右键扩展图标选择 **框选截图翻译**。适合画布、背景图和局部截图。 |
| X / Twitter 帖子 | 帖子和引用帖可分别点击 **AI 翻译**。点击 **显示原文** 可随时切回原文。 |
| Reddit 帖子和评论 | 标题、正文和评论可分别点击 **AI 翻译**。图文混排时保留原图和图片链接，图中文字可另用右键翻译。 |
| 驼峰命名 | 单独选中 `getUserName` 或 `GetUserName` 可按单词含义翻译。若英文译文是短语，悬停在 `aB` 上可预览小驼峰，点击即可把 `User ID` 复制为 `userId`。双页图标可原样复制译文。 |

**框选截图后**，拖动选区可移动位置，拖动边角可调整大小。用方向键微调，按住 <kbd>Shift</kbd> 时每次移动 10 像素。按 <kbd>Enter</kbd> 翻译，按 <kbd>Esc</kbd> 取消。译完后可在浮窗中点击 **重新截图**。

### 翻译方向与简繁转换

**默认语言** 有 16 个选项，初始为简体中文。原文与默认语言相同时自动译为英语，否则译为默认语言。简繁中文视为同一种语言。例如，默认语言为简体中文时，选中繁体中文也会先译为英语。

浮窗中切换目标语言只影响当前任务。新译文出现前取消切换，可恢复上次结果。中文原文改选 **简体中文** 或 **繁體中文** 时，扩展在本机转换。已配置服务时，首次自动翻译仍会请求模型。图片和截图需先由视觉模型识别，切换语言时会复用已识别的文字。

## 配置 AI 服务

按服务名称选择同名协议。**DeepSeek 和其他兼容 Chat Completions 的服务请选择 OpenAI**。只切换协议会保留原输入，编辑地址会清空 Key。请先确认实际接收方，再填写 Key。

| 服务 | API 基础地址示例 |
| --- | --- |
| OpenAI | <code>https://<wbr>api.openai.com/v1</code> |
| DeepSeek | <code>https://<wbr>api.deepseek.com/v1</code> |
| Anthropic | <code>https://<wbr>api.anthropic.com/v1</code> |
| Google Gemini | <code>https://<wbr>generativelanguage.<wbr>googleapis.com/v1beta</code> |
| 本机兼容服务 | <code>http://<wbr>127.0.0.1:端口/v1</code> |

- 填写基础地址即可，扩展会补全请求路径。远程地址须使用 HTTPS。本机服务请将示例中的 `端口` 换成实际端口号，也需填写 API Key。
- 文字翻译需要模型按要求输出 JSON，流式显示需要接口支持 SSE。**测试连接** 只用 `Hello, world!` 测试文字翻译。翻译图片和截图时，扩展用同一个模型识别文字并翻译，请选择支持视觉输入的模型。
- **启用翻译** 和 **默认语言** 修改后立即生效。AI 服务表单需单独保存，未保存的内容会在本次浏览器会话中暂存。重新打开可继续填写或点击 **放弃修改**。
- **浏览器重启、扩展重载、停用或更新后，需重新填写并保存 Key。** 旧版已保存的 Key 会在同意后移入本次会话，并从持久设置中移除。请先确认自己另有备份，也可以在同意前选择 **清除旧配置**。

## 常见问题

- **更新后看不到翻译入口？** 确认更新的是 Chrome 实际加载的目录，在 `chrome://extensions` 重新加载扩展，再刷新目标网页。打开工具栏设置，查看隐私说明并检查 **启用翻译** 开关。Chrome 内部页面、扩展商店和内置 PDF 阅读器不支持翻译。
- **图片无法读取？** 跨域图片可能需要单独授权访问图片来源。后台只向 HTTPS 或本机回环地址重新请求原图。也可从工具栏启动 **截图翻译**，只框选需要的部分。如果从浮窗截图时提示允许全站访问，可取消并改用工具栏的临时授权。
- **原文太长？** 单次划词、帖子文本块和图片识别原文上限均为 12,000 个字符。长文可分段选取。
- **翻译中断？** 浮窗和帖子都会保留已收到的片段，标记为 **译文未完成**。可按提示重试或检查设置。X 和 Reddit 上也可以点击 **显示原文** 切回。
- **如何排查请求失败？** 点击设置页右上角的 **诊断日志** 图标，查看失败阶段、模型和 HTTP 状态等信息。可复制单条或全部日志，也可清空记录。

## 隐私

在工具栏设置顶部打开 **隐私政策** 可离线阅读[中英文全文](extension/privacy/index.html)。OpenTransAI 对用户数据（包括从 Google API 获取的信息）的使用遵守[《Chrome 网上应用店用户数据政策》及其有限使用要求](https://developer.chrome.com/docs/webstore/program-policies/limited-use)。

- 同意并启用后，扩展在本机读取网页和输入框选区，在 X 和 Reddit 识别帖子、评论及链接。点击翻译、切换语言或重试时，所选内容可能发给你配置的 AI 服务。原位译文会写入网页，网站脚本可能读取。
- 翻译图片时可能向源站重新请求原图。截图先在本机获取当前标签页可见区域，再裁剪并仅发送确认的选区。图片识别出的文字可能再次发给同一服务翻译。测试连接会发送固定示例。翻译和测试通过请求头向所填地址发送 Key，保存不会调用模型。
- 一般设置和同意状态保存在 `chrome.storage.local`。Key 和服务草稿仅保存在 `chrome.storage.session` 会话内存，两种存储均限扩展可信上下文访问。请勿把凭据写入地址或模型名。扩展无广告和遥测，不持久保存翻译历史。
- 展开 **AI 服务** 可清除服务配置、Key 和草稿，或 **撤回同意** 并停止翻译。诊断日志在本机保留最多 100 条，读取或新增时清理超过 7 天的记录，可在 **诊断日志** 页清空。网站权限需在 Chrome 中单独管理。已发送内容的保留、删除及 Key 注销请联系实际服务商。

<details>
<summary>图片授权与后台恢复</summary>

为在扩展后台重启后恢复图片读取，扩展会在会话存储中暂存图片标识和授权域名，不保存完整图片来源地址、图片、原文或译文。待处理的授权请求五分钟后过期，网页跳转或标签页关闭时清理。浏览器退出，或扩展重新加载、更新、停用后，会话存储清空。模型请求不会自动重发，旧截图需重新框选。

</details>

## 开发

扩展采用 Manifest V3 和原生 HTML、CSS、JavaScript，随包提供 `opencc-js` 和简繁转换词典。开发需要 **Node.js 22+**（`.nvmrc` 默认 24），打包另需系统 `zip` 和 `unzip`。

```sh
npm test          # 单元测试
npm run check     # 清单、语法、CSP 与资源检查
npm run preview   # 本地预览 http://127.0.0.1:4173/，使用模拟响应，请勿填写真实 Key
npm run package   # 检查并生成本地加载目录和一份 Chrome 网上应用店 ZIP
```

- **本地调试**时，首次加载 `dist/OpenTransAI/`。以后每次打包成功，在 `chrome://extensions` 中点击 OpenTransAI 的“重新加载”，再刷新已打开的网页。若加载的是其他解压目录，需先用新包更新那个目录。
- **提交到 Chrome 网上应用店**时，使用 `npm run verify` 验收通过的 `dist/OpenTransAI.zip`。打包脚本按[商店要求](https://developer.chrome.com/docs/webstore/prepare)将 `manifest.json` 放在 ZIP 根目录，无需重新压缩。包内保留 `LICENSE`、`NOTICE` 和 OpenCC 第三方许可，排除仓库 README 和本地构建记录。

<details>
<summary>浏览器测试、完整验收与打包校验</summary>

Playwright 仅用于开发验证。浏览器测试使用独立的 Chromium 配置和本地模拟服务。

```sh
npm ci
npx --no-install playwright install chromium
npm run test:browser     # 模拟页面回归
npm run test:extension   # 加载真实 MV3 扩展
npm run verify           # 完整验收，通过后更新 dist
```

打包先在临时目录核对版本、文件清单、ZIP 完整性与 SHA-256，通过后替换 `dist/` 中的产物。校验失败时保留上一份产物。`dist/OpenTransAI/BUILD_INFO.json` 记录版本、提交、工作区是否有未提交改动及包内文件摘要。ZIP 摘要见 `dist/OpenTransAI.zip.sha256`。

`npm run package` 不执行浏览器验收。`npm run verify` 会解压待提交的 ZIP，用解压后的目录运行 MV3 扩展测试。验收期间源码变化会使整轮失败，成功记录见 `test-results/verification.json`。[GitHub Actions](.github/workflows/verify.yml) 在 PR、推送到 main 和手动触发时使用 Node.js 24 完整验收，测试结果及失败截图、trace 保留七天，不自动发布。

</details>

[设计说明](docs/design.md) · [隐私申报与发布核对](docs/chrome-web-store/privacy.md) · [图片交互规范](docs/image-translation-interaction-spec.md) · [图片翻译验收](docs/image-translation-verification.md) · [浏览器验收清单](docs/optimization-verification.md) · [历史验证记录](docs/verification.md)

## 许可与商业授权

项目采用 [PolyForm Noncommercial 1.0.0](LICENSE)。协议未许可的商业用途须另行取得书面授权，可通过 [Issues](https://github.com/szj-coder/OpenTransAI/issues) 咨询。第三方组件与词典的许可说明见 [NOTICE](NOTICE)。
