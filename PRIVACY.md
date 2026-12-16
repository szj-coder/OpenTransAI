# OpenTransAI 隐私政策 / Privacy Policy

[简体中文](#隐私政策) · [English](#privacy-policy)

## 隐私政策

OpenTransAI Chrome 扩展 · 更新于 2026 年 12 月 16 日

由你选择翻译内容和 AI 服务。浏览器直接请求你填写的地址。OpenTransAI 不设置翻译中转服务器，无需注册账号，扩展没有广告和遥测服务。

### 翻译之前

普通 HTTP 和 HTTPS 网页中的扩展脚本会检查你是否已同意并启用翻译。在此之前，脚本不读取选区或扫描帖子。若你在同意前使用右键翻译菜单，扩展会打开设置，不处理这次翻译。

启用后，扩展在本机检查网页、内嵌页面和支持的文本输入框中的选区，以定位翻译按钮。密码输入框除外。在 X（Twitter）和 Reddit 上，扩展还会在本机读取帖子、标题和评论文本、当前页面及帖子链接和标识，用于放置入口和识别内容变化。仅划词或浏览帖子不会将内容发给模型。

### 哪些内容会离开浏览器

- **文字翻译**。点击翻译、重试或切换语言时，所配置的服务可能收到选中文字或对应帖子文本块、语言信息、翻译指令、模型 ID 和部分标识符的拆词结果。文本中包含的链接、姓名和私人通信也可能一起发送。扩展不会附带浏览历史或周围的整页内容。
- **图片翻译**。选择翻译图片时，扩展读取所选整张图片。若网页无法提供像素，扩展可能在获得网站权限后向图片源站重新请求原图。源站能收到图片地址及其查询参数。此请求不携带浏览器凭据或模型 Key。
- **截图翻译**。确认选区后，Chrome 在内存中截取当前标签页的可见区域。扩展在本机裁剪，仅将选区图片发送给模型识别。请在确认前检查是否包含敏感信息。
- **识别和翻译**。模型收到图片数据后，识别文字可能通过第二次请求发给同一服务翻译。更换目标语言时可复用识别结果。
- **测试连接**。即使尚未保存，测试也会用表单里的 Key、模型配置和指令发送固定示例“Hello, world!”。单独保存不会调用模型。

简繁转换使用随扩展提供的本地词典。已配置服务时，首次自动翻译仍可能请求模型。图片识别需要视觉模型。若只需本地文字简繁转换，可跳过服务配置。

### 谁会收到数据

实际接收方由你填写的 API 地址决定，可能是 OpenAI、DeepSeek、Anthropic、Google Gemini、兼容网关或本机程序。扩展通过鉴权请求头把 Key 发给该地址。网关或本机程序可能继续转发数据。服务商和图片源站还可能获得 IP 地址等常规网络信息。远程模型请求和图片回源使用 HTTPS，仅本机回环地址允许 HTTP。这些请求不跟随重定向。

请使用可信地址，查阅实际服务商关于保存期限、模型训练、人工审核、处理地区和删除方式的条款。OpenTransAI 无法替服务商决定这些规则，也无法撤回已发送的内容。请勿提交未经授权分享的资料。

### 本机保存哪些数据

- **偏好设置**。Chrome 扩展本地存储会跨浏览器重启保留同意选择、启用开关、默认语言、服务协议、API 地址、模型和配置版本。扩展没有为这些设置和本机诊断日志另做加密，也不通过 Chrome 同步。凭据只应填入 Key 栏。
- **Key 和草稿**。保存的 Key 和自动暂存的服务草稿（含输入中的 Key）保存在 Chrome 会话内存中。关闭弹窗后仍可使用。浏览器重启、扩展停用、重载或更新时清空。两类存储仅允许扩展可信上下文访问，不具备系统密钥链级别的保护。若旧版曾在本机持久保存 Key，它会保留至你同意将其移入会话、清除旧配置或卸载扩展。迁移失败不会启用翻译。
- **当前任务**。文字、译文、图片地址、图片和识别结果可暂留在网页或扩展后台内存中。X 和 Reddit 每个页面各缓存最多 100 条翻译结果。原位译文会写入网页，该网站脚本可能读取。扩展不持久保存翻译历史。复制译文或诊断信息会写入系统剪贴板。
- **任务恢复**。会话内存可保存标签页、框架、文档、图片和任务标识、截图状态、待授权网站范围及入口错误。恢复记录不含完整图片地址、图片像素或翻译内容。待处理的授权请求五分钟后失效，标签页重新加载或关闭时触发清理。已授予的网站权限由 Chrome 单独管理。
- **诊断日志**。本地错误记录可包含时间、操作及阶段、模型、协议、语言代码、状态码、耗时、响应结构、页面类型及请求、任务、标签页、框架和配置标识。日志不记录 Key 字段、原文、译文、图片、完整网址或完整响应。日志最多 100 条，读取或写入新错误时清理超过七天的记录。扩展不上传日志。

### 权限和你的选择

扩展使用 Chrome 权限保存本地设置、提供右键菜单、临时访问当前标签页，以及在网页无法显示翻译浮窗时提供错误提示。保存或测试配置时请求访问 API 所在网站。重新读取图片可能需要图片源站权限。网站授权可能覆盖其他路径和端口。从网页浮窗截图时可能请求全站访问，你可以取消并改用工具栏临时授权截图。

- 使用设置顶部的开关可暂停翻译。展开「AI 服务」可放弃草稿、清除服务配置和 Key，或撤回同意。撤回后停止翻译，并清除服务配置、Key 和草稿，保留其他偏好和诊断日志。
- 在「诊断日志」页可清空日志。刷新或关闭网页以释放页面结果。剪贴板内容需单独管理。进入 Chrome 的「扩展程序 → 管理扩展程序 → OpenTransAI → 详情」管理网站访问权限。清除配置不会撤销 Chrome 权限，也不会注销服务商签发的 Key。
- 卸载扩展会清除扩展本地存储。清除浏览记录不会清除这些数据。若需注销 Key 或删除已发送的数据，请联系相应服务商。

### 有限使用声明

OpenTransAI 对用户数据（包括从 Google API 获取的信息）的使用遵守[《Chrome 网上应用店用户数据政策》及其有限使用要求](https://developer.chrome.com/docs/webstore/program-policies/limited-use)。我们仅为提供、维护翻译功能和相关故障诊断使用数据。我们不出售数据，不将数据用于广告、信用评估或借贷决策，不为无关用途转交数据。我们不向工作人员开放翻译内容。需要支持时，请只提供你同意我们阅读的脱敏说明。

### 更新与联系

如数据用途发生实质变化，我们会在采用新方式前显著告知，并重新征求同意。如有非敏感问题，可通过 [GitHub Issues](https://github.com/szj-coder/OpenTransAI/issues) 联系 OpenTransAI 项目维护者（szj-coder）。问题单内容公开，请勿提交 Key、私人文字、图片、完整日志或个人信息。访问 GitHub 托管页面和提交问题时，GitHub 按其条款处理相关数据。

---

## Privacy Policy

OpenTransAI for Chrome · Updated December 16, 2026

You choose what to translate and which AI service to use. Your browser sends requests directly to the address you configure. OpenTransAI has no translation relay, account system, advertising or analytics service.

### Before you translate

On ordinary HTTP and HTTPS pages, extension scripts check whether you have agreed and enabled translation. Until then, they do not read selections or scan posts. If you use the context menu before agreeing, the extension opens settings and does not process that translation.

While enabled, the extension checks selections in pages, frames and supported text fields locally to position the translation button. It excludes password fields. On X (Twitter) and Reddit, it reads post, title and comment text, page and post links, and identifiers locally to place buttons and detect changes. Selecting text or viewing a post alone does not send it to an AI service.

### What leaves your browser

- **Text.** When you translate, retry or change languages, the configured service may receive the selected text or post section, language information, instructions, model ID and, for some identifiers, a word breakdown. Links, names and private messages in the text can be included. The extension does not attach your browsing history or the surrounding page.
- **Images.** Choosing image translation reads the entire selected image. If the page cannot supply its pixels, the extension may fetch the original image from its host with site access. That host sees the requested URL, including any query parameters. This request omits browser credentials and the model key.
- **Screenshots.** After you confirm a region, Chrome captures the active tab’s visible area in memory. The extension crops it locally and sends only the selected region for recognition. Check for sensitive details before confirming.
- **Recognition.** The model receives image data. Recognized text may be sent to the same service in another request for translation. Changing languages can reuse recognized text.
- **Connection test.** Testing sends the fixed sample “Hello, world!” with model settings, instructions and the key currently in the form, even before saving. Saving alone does not call the model.

Chinese script conversion uses a bundled dictionary locally. With a configured service, the initial automatic translation can still call the model. Image recognition requires a vision model. If you only need local text conversion, leave the service unconfigured.

### Who receives data

The actual API address determines the recipient. Examples include OpenAI, DeepSeek, Anthropic, Google Gemini, a compatible gateway or a local program. The key goes to that address in an authentication header. A gateway or local program may forward data. The service and any image host can receive normal network information such as your IP address. Remote API requests and image downloads require HTTPS. Only local loopback addresses can use HTTP. The extension does not follow redirects for these requests.

Use an endpoint you trust. Check its terms for retention, training, human review, location of processing and deletion. OpenTransAI cannot set those terms or recall requests already sent. Do not submit content that you are not authorized to share.

### What stays on this device

- **Preferences.** Chrome local extension storage retains your consent choice, switch, language, service protocol, API address, model and configuration revision across restarts. OpenTransAI does not separately encrypt these preferences or local diagnostics and does not sync them through Chrome. Put credentials only in the Key field.
- **Keys and drafts.** The saved key and the automatically saved service draft, including any key entered, are held in Chrome session memory. Closing the popup leaves them available. Restarting the browser or disabling, reloading or updating the extension clears this memory. Access to both storage areas is restricted to trusted extension contexts. This is not a system keychain. If an older version stored a key locally, it stays there until you agree to move it into session memory, clear the old configuration or uninstall. A failed migration does not enable translation.
- **Tasks.** Text, translations, image URLs, images and recognition results can remain in page or worker memory. Each X or Reddit page caches up to 100 translation results in memory. Inline results appear in the webpage and may be visible to scripts on that site. There is no persistent translation history. Copying a result or diagnostic writes to your system clipboard.
- **Recovery.** Session memory can hold tab, frame, document, image and task identifiers, capture state, requested host patterns and entry errors. Recovery records exclude full image URLs, pixels and translated content. Pending permission requests expire after five minutes. Tab loading or closure triggers cleanup. Chrome site permissions last separately.
- **Diagnostics.** Local errors may include timestamps, operation and stage, model, protocol, language codes, status, timings, response shape, page type and request, task, tab, frame and configuration IDs. Logs exclude the key field, text, images, full URLs and full responses. The extension keeps up to 100 entries and removes entries older than seven days when logs are read or new errors are stored. It does not upload logs.

### Permissions and your choices

Chrome permissions support local storage, context menus, temporary access to the active tab, and error messages when a page cannot open the translation panel. Saving or testing requests access to the API host. Reading an image may require access to its host. Host grants can cover other paths and ports. Starting a capture inside a webpage may request access to all sites. You can decline and use the toolbar capture option for temporary access.

- Use the switch at the top of settings to pause translation. In AI service settings, discard a draft, clear the service configuration and key, or withdraw consent. Withdrawal stops translation and clears the service configuration, key and draft. It preserves other preferences and diagnostics.
- Clear diagnostics on the diagnostics page. Refresh or close pages to discard page results. Manage clipboard data separately. Manage site access in Chrome under Extensions → Manage extensions → OpenTransAI → Details. Clearing the configuration does not revoke Chrome permissions or invalidate the key with its issuer.
- Uninstalling removes the extension’s local storage. Clearing browsing history does not. To revoke a key or request deletion of data already sent, contact the relevant provider.

### Limited use

OpenTransAI’s use of user data, including information received from Google APIs, complies with the [Chrome Web Store User Data Policy and its Limited Use requirements](https://developer.chrome.com/docs/webstore/program-policies/limited-use). We use data only to provide and maintain translation and related diagnostics. We do not sell data, use it for advertising or credit decisions, or transfer it for unrelated purposes. We do not give people access to translation content. If you need support, share only a redacted description you want us to read.

### Changes and contact

We will disclose material changes before using data differently and request renewed consent. For non-sensitive questions, contact the OpenTransAI project (szj-coder) through [GitHub Issues](https://github.com/szj-coder/OpenTransAI/issues). Posts are public. Never post keys, private text, images, complete logs or personal details. GitHub processes visits to the hosted page and support posts under its own terms.
