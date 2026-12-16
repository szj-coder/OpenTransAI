# OpenTransAI 隐私申报与发布核对

本页供提交人核对。扩展内和公开站点共用[中英文政策](../../extension/privacy/index.html)。这里列出的地址、文案和选项尚未提交到商店。

## 安装前告知

将下列要点靠前放入商店详情，各语种保持一致。首次打开时还需在扩展内明确同意。用户拒绝后不启动网页翻译，右键入口只引导前往设置。

> 启用后，OpenTransAI 在本机检查网页和输入框中的选区，读取 X、Reddit 的帖子、评论和链接，以显示翻译入口。原位译文会写入网页。翻译、重试或切换语言时，所选内容可能发给你指定的 AI 服务。图片可能从原站重新读取。截图先在本机获取可见区域并裁剪，只发送确认的选区。识别文字可能再发给同一服务翻译。
>
> 翻译和测试连接使用你填写的 Key 向指定地址鉴权。测试仅发送固定示例。保存不会请求模型。Key 与草稿只在当前浏览器会话内保存，重启后需重新填写 Key。普通设置和诊断日志保存在本机。你可以清空日志、清除配置或撤回同意。服务商按各自条款处理收到的数据。

Google 的[披露条款](https://developer.chrome.com/docs/webstore/program-policies/disclosure-requirements)要求安装前说明并取得知情同意。[用户数据 FAQ 第 10 项](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq)要求在产品内、处理数据前明确同意。[审核排查说明](https://developer.chrome.com/docs/webstore/troubleshooting)也区分商店展示和开始收集前的告知。提交前逐项核对安装流程、商店详情与首次打开页面，不能用首次弹窗替代安装前披露，或仅在政策链接中说明。

## 商店隐私字段

依据 [Privacy 页填写说明](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy) 和 [Limited Use](https://developer.chrome.com/docs/webstore/program-policies/limited-use)，结合提交时表单的实际定义逐项核对。

| 项目 | 申报依据与建议 |
| --- | --- |
| 单一用途 | 让用户在当前网页按需翻译选中的文字、帖子、图片及截图区域，含本地简繁转换。 |
| 网站内容 | 包括输入框选区、帖子、评论、图片、截图选区和识别结果。应申报。 |
| 身份验证信息 | 用户提供的 API Key 用于向所填服务鉴权。即使只存在会话内存，也应申报。 |
| 浏览活动、网络历史和用户活动 | 会读页面及帖子链接、资源地址和来源域名，响应鼠标、键盘及选择操作。按表单定义核对相关类别，说明仅用于定位入口、读取图片和处理任务。未调用 Chrome 历史记录 API，无操作轨迹上报。 |
| 通信、身份信息等 | 选区、评论、原图、截图或地址可能含个人通信和身份信息。核对表单对这些内容及 IP、健康、财务等类型的定义。不能按“用户自选内容”一概排除，也没有独立的联系人、定位或支付功能。 |
| 第三方与用途承诺 | 用户所填服务、网关和图片源站各自接收相应请求。原位译文可能被网页读取。逐条核实出售、无关转移、广告、人工查阅、信用评估限制及服务商安排后再勾选。不可宣称所有服务商都不留存或不训练。 |
| 权限理由 | `storage` 保存偏好、诊断及会话数据，`contextMenus` 提供图片和截图菜单，`activeTab` 支持临时截图，`scripting` 用于网页入口异常时显示提示。HTTP(S) 页面及子框架支持就地划词，站点适配仅在指定站点顶层运行。 |
| 网站访问 | 模型及图片回源按主机申请权限。网页浮窗直接发起截图时可能单独申请 `<all_urls>`，用户可拒绝并用工具栏临时截图。复核最小权限及商店说明。清除配置不会替用户撤销 Chrome 授权。 |

## 公开地址与发布前验收

1. 核实发布主体、对外联系方式和支持流程。当前采用项目维护者 szj-coder 与公开 GitHub Issues，只收非敏感问题。若启用专用邮箱或私密渠道，同步更新两种语言。
2. 推荐仅把 `extension/privacy/index.html` 原样部署为项目 GitHub Pages 站点的 `privacy/index.html`，候选地址为 `https://szj-coder.github.io/OpenTransAI/privacy/`。也可用发布者控制的 HTTPS 静态站点。无需部署扩展源码或开启账号后台权限给用户。发布前不得把候选地址填作可用链接。
3. 在无登录窗口验证 HTTPS、最终响应 200、HTML 显示、中英文切换、移动端阅读和外链。核对线上内容与扩展内版本一致。从项目主页直接链接到该地址并保留有限使用声明。在商店隐私政策专用字段填写同一地址。参见[隐私政策要求](https://developer.chrome.com/docs/webstore/program-policies/privacy)。
4. 核对[用户数据 FAQ 第 8 至 10、14 至 16 项](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq)。强静态加密要求不等于限制存储访问。Chrome [说明扩展存储不提供加密](https://developer.chrome.com/docs/extensions/develop/security-privacy/user-privacy)，并[建议敏感数据使用会话内存](https://developer.chrome.com/docs/extensions/reference/api/storage)。当前 Key 和草稿只在会话内存，旧 Key 在同意迁移、清除旧配置或卸载前仍可能保留。普通设置、服务地址、模型及诊断元数据持久保存，未做应用层静态加密。提交前复核这些字段的实际内容、适用范围与保护措施。若需强加密，应先落实或停止相关持久化。不能把自带 Key 视作整款产品豁免，同机程序的传输例外也不覆盖远程网关。
5. 用隔离测试资料验证拒绝、同意、旧配置迁移及失败、关闭与重开浏览器、切换服务地址、清除、撤回及重启后台。检查本地存储、网络目标、截图裁剪范围、日志及过期授权。仅使用虚构输入和本机模拟服务。
6. 数据用途或接收方有实质变化时，先改中英文政策、商店、首次告知和 README，更新 [PRIVACY_VERSION](../../extension/lib/settings-store.js) 并验证旧同意不再生效，再发布对应版本。
