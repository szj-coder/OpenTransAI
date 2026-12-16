# Reddit 原位翻译图片兼容验证

日期：2026-10-27。分支：`codex/reddit-translation`。沿用当前任务分支，以本次实施前的未提交工作区为基线。

## 原因与行为

此前首段译文到达后隐藏整个正文元素，导致正文内部的图片也被隐藏；图片 alt 文本还会被当成正文发送翻译。

本次对图文混排仅临时隐藏原文字，译文显示在原图片区上方。图片、`picture/source/srcset`、懒加载属性、图片链接及媒体控件保留原节点和父子关系，多图维持原顺序。文字说明（如 `figcaption`）仍参与正文翻译，图片 alt 和资源地址不参与请求。纯图片正文或评论不创建文字翻译入口，独立图片区不受标题翻译影响。

媒体保留在原正文内，翻译期间临时解除正文及其祖先的预览裁剪；切回原文、取消、配置变化、禁用和卸载时恢复原样式。对裸文本使用临时包装，恢复时解包并保留原文本节点；不会复制、搬移或重建图片。若站点同时更新无关样式或图片 URL，清理时保留这些更新。

新增或移除图片时，当前任务失效并恢复原文；进度处理及延迟绘制也校验媒体节点列表，拒绝旧布局结果。仅更新既有图片的懒加载地址不会取消任务。后台协议、模型配置和 X 逻辑不变。

## 本地验证

| 项目 | 结果 |
| --- | --- |
| Reddit 浏览器回归 | 37/37 通过，含新增 8 项图文专项；未捕获异常 0 |
| X 浏览器回归 | 40/40 通过，未捕获异常 0 |
| `npm test` | 294/294 通过 |
| `npm run check` | Manifest V3、17 个 manifest 资源、JS 语法、资源与 CSP 检查通过 |
| `npm run package` | 成功；38 个扩展文件加 README/LICENSE/NOTICE，共 41 个文件与源码、解压目录、ZIP 逐字节一致，ZIP 完整性通过 |
| 最终检查 | `git diff --check` 及本次未跟踪文件的空白检查通过；两个预览页的 error/warn 控制台日志为空 |

图文专项覆盖：正文及评论多图、内联图片和裸文本、`picture/srcset` 与懒加载、原节点/HTML/样式恢复、图片链接及原生控件事件、纯图片不发请求、独立图片区、生成及完成、缓存、部分失败及重试、取消及迟到结果、图片新增/删除、站点样式更新、配置/开关/卸载和旧版 Reddit。

浏览器入口：`http://127.0.0.1:4176/tests/reddit-browser.html`。新增“图文示例”，使用项目已有图片资源与模拟模型响应；这不是实页模型结果。

可见预览检查：浅色生成中译文与原图同时可见，深色断流后保留最后片段和原图，并显示“译文未完成”与重试入口。截图为 `/tmp/opentransai-reddit-media-progress.png`、`/tmp/opentransai-reddit-media-incomplete.png`；完整浏览器回归结果为 `/tmp/opentransai-reddit-media-browser-results.json`，单元回归日志为 `/tmp/opentransai-reddit-media-node-tests.log`。

## 实页证据与边界

已检查真实 `r/mac` 信息流：图片帖独立媒体区使用 `slot="post-media-container"`；标题和正文翻译不能替换该区域。另在以下公开帖子中发现两条图文评论：

`https://www.reddit.com/r/mac/comments/1srbxpc/seeking_a_recommendation_for_a_docking_station/`

评论正文为 `[slot="comment"]`，其内含 `figure.rte-media > div > a[data-comment-image-lightbox] > img`、用于预览的 `template` 与文字段落。图片具有 `srcset/sizes/loading` 属性，修复保留这些原节点及链接。

用户确认重载后，2026-10-27 14:35 起（Asia/Shanghai）在上述帖子真实评论页完成复验，使用现有模型配置，没有注入模拟响应。评论直达页：`https://www.reddit.com/r/mac/comments/1srbxpc/comment/oheedqk/`。

| 实页验证项 | 实际观察 |
| --- | --- |
| 真实生成与完成 | 评论 `oheedqk` 首段 2 字符时仍为 `aria-busy=true`，完成后为 38 字符、`aria-busy=false`；原图在两个状态均加载成功且可见，正文没有整体隐藏，原文字段落在译文旁不重复显示 |
| 图片资源和链接 | 生成中及完成后，图片 `outerHTML` 与翻译前一致，包含 `src/srcset/sizes/loading`；原链接地址保留 |
| Reddit 原生大图预览 | 完成后点击原图片链接，实际打开带 `Comment Image` 的预览对话框，并通过 `Close lightbox` 正常关闭 |
| 关闭预览后的生命周期 | 观察到翻译入口重新挂载、旧结果清理，原图文 `innerHTML`、样式及图片属性与最初一致；再次点击立即显示相同 38 字符完成结果，图片仍可见 |
| 切回原文 | 再次查看后点击“显示原文”，正文 `innerHTML`、样式与图片属性均完整恢复 |
| 真实图文取消 | 评论 `ohf48sn` 生成到 17 字符、仍为 `aria-busy=true` 时取消；原图始终可见，原文 HTML、样式与图片属性恢复一致 |
| 迟到内容与结束状态 | 取消后稍后再次读取，未出现迟到译文；结束时译文容器为 0，两条图文评论已恢复原文 |

采集日志未发现 OpenTransAI 适配器异常；有 Reddit 自身 `redditstatic.com/shreddit/sentry-BnateBsO.js` 动态模块加载失败，发生在页面加载阶段，与本次翻译结果分别记录。

真实模型原始记录：`/tmp/opentransai-reddit-media-real-results.json`。完整译文与原图同屏截图：`/tmp/opentransai-reddit-media-real-complete.jpg`。上述实页样本为两条各含一张图片的评论；单文字块多图、旧版 Reddit、配置变化及失败恢复等组合的证据仍来自前述本地回归。真实调用未发生断流，不把模拟错误当成真实模型失败验收。

本轮由用户完成扩展重载；浏览器安全策略禁止工具访问扩展管理页，未通过其他方式绕过。

## 交付

本地代码与说明已更新；安装包为 `dist/OpenTransAI/`、`dist/OpenTransAI.zip`。以实施前快照校验，102 个无关基线文件内容未变。已 review 本次增量，未发现未处理的 High 级别问题。未提交、推送或发布。

## 后续按钮留白调整

按用户要求缩小入口空间，保留原有 12px 字号及字重。只调整 Reddit 的入口行高、外边距、内容宽度和按钮焦点框，未改动翻译状态、图片处理或 X 逻辑。

本地浏览器相同标题及正文样本实测：入口行高 20px → 16px，上下外边距各 4px → 0，总纵向占用 28px → 16px（减少约 43%）；外层从占满 720px 改为按内容收缩至约 51px。主按钮字宽增加的 4px 来自左右各 2px 的内边距，字形大小保持 12px。键盘焦点框改在按钮内部显示，避免紧凑布局裁剪外侧焦点框。

本节尺寸为本地页面测量；前述真实图文验收发生在此次样式调整前。新版扩展需重载并刷新 Reddit 后生效。

本轮 Reddit 浏览器回归 37/37 通过、未捕获异常 0，保留整卡透明链接实际命中、图片、流式状态与恢复原文覆盖；预览已确认键盘焦点可见且文字仍为 12px。测量与回归记录为 `/tmp/opentransai-reddit-spacing-results.json`，预览截图为 `/tmp/opentransai-reddit-compact-entry.jpg`。`npm run package`、静态检查及 `git diff --check` 通过，41 个安装包文件与源码、解压目录一致，104 个无关基线文件内容未变。已 review 本轮增量，未发现未处理的 High 级别问题，未提交或推送。
