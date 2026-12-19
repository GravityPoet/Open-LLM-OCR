# Open-LLM-OCR

## [0.7.5](https://github.com/GravityPoet/Open-LLM-OCR/releases/tag/v0.7.5) · OpenRouter 原图保真与服务排序

**OpenDocRouter 用户升级前请注意**：该入口已改为 LlamaParse，需新的 Llama Cloud API Key。其他服务不需要此密钥。标准包可在 Bob 中检查更新，精简包请手动更新。

「翻译 → 服务 → 文本识别」和「OCR → 服务」是两套配置。使用 OpenRouter 时选 **① 视觉大模型 API**，填写 `https://openrouter.ai/api/v1`、该平台的密钥和图像模型 ID，例如 `meta/muse-ember-1.1`。推荐自动 / OpenAI Chat、高图像细节、原图保真、快速。仅安装新版不会把已保存的其他服务改成 OpenRouter。

- 在 OpenRouter Chat / Responses 的内置保真模式下，使用 `regionInfos`，连续行在同一段内用单换行分隔，遇到真实空行才分区。避免把 Bob 1.22 的段间空行加在每两个菜单项之间。标准 `meta/muse-ember-1.1` Chat 还会要求模型返回逐行数组。不猜测替换标点，不虚构坐标。文本保真不等于还原字体、颜色和像素位置。
- Ember 1.1 Chat 在均衡和快速保真模式下用低思考、低随机性，不返回多余的思考正文。快速档仍优先低延迟，不减清晰度、不额外发起推理；排队时间和模型输出仍可能波动。自定义指令保持不变。

### LlamaParse 上传与档位（含 0.7.2 的改进）

Bob 1.22 的混合表单请求曾出现 HTTP 400：服务端收不到 `configuration`。现在将配置文本和原始文件一次编码为 multipart，使用一个 POST，不通过失败重试切换上传方式。档位显示官方英文名：日常图文、扫描件和表格可选 **Agentic**，保存后该服务固定使用此档；不是 Agentic Plus。不同服务的设置独立。

[Parse v2](https://developers.llamaindex.ai/llamaparse/parse/guides/migration-v1-to-v2/) 根据解析档位自动选模型；插件使用该档的 `latest` 版本。要指定 Claude、Gemini 或 Ember，请另选「视觉大模型 API」并使用对应平台的密钥。LlamaParse 报错时区分上传和结果查询，并提取脱敏的 [detail](https://developers.llamaindex.ai/llamaparse/general/troubleshooting/)，不重发失败的上传。

### LlamaParse 与按模型调速（含 0.7.0 的改进）

旧服务选项对应 LlamaParse，不沿用旧密钥、模型或自定义地址。尚未取得新密钥时，先保留旧安装包，或选用其他已配置的服务。

- 日常截图默认均衡；纯文字可选快速，扫描件与多栏表格可选精细。保留原图，优先读取结构化文字、表格和坐标。每次只上传一次，不自动升档、重传或切换供应商。
- 视觉模型使用通用「识别速度」菜单，保留原选择。内置指令下，Ember 1.1 在快速和均衡模式均使用 `low`，不发送关闭思考；「跟随模型」、自定义指令和未知模型不强设思考。OpenRouter 的低延迟路由只用于适配的快速模式，不保证实际耗时。

## 0.6.8 截图逐行与 Haiku 速度（Bob 1.20+）

- 「翻译 → 服务 → 文本识别」和「OCR → 服务」是两套配置。选择“视觉大模型 API”。默认**原图保真**要求逐行并保留缩进、空行、重复项；**智能阅读**仅要求合并文章段内软换行；**结构化排版**按空行分区、每行一段，向 Bob 返回 [regionInfos](https://bobtranslate.com/plugin/object/ocrresult.html)，不虚构坐标。连续空行在结构化模式下只代表一次分区。若模型已合行，不按空格猜拆。
- OpenRouter 标准 `/api/v1` Chat 接口 + `anthropic/claude-haiku-5.5` + 内置指令：**均衡**用 `reasoning.effort: low`；**极速**关闭思考并按低延迟排序；**高精度**不传思考或路由参数。只发一次请求，不降低清晰度、不改超时或工作区隐私策略。速度与识别质量须用同图实测，低延迟排序并不保证整图最快。[模型说明](https://openrouter.ai/docs/cookbook/evaluate-and-optimize/model-migrations/claude-5-5#claude-haiku-55) · [路由说明](https://openrouter.ai/docs/guides/routing/provider-selection)
- 修复完整 HTML 表格移位、Markdown 表格误删段落空行和错误转换表外管道符。保留代码围栏内的字面标签；独立文本块之间补必要换行，识别 Unicode 行分隔符。自定义指令优先，结果不做表格格式转换；清空指令可恢复内置模板。旧版默认指令在请求时迁移，不改写用户配置。

## 0.6.7 OpenDocRouter OCR 纯文字、UI 标签与坐标修复（Bob 1.20+）

- OpenDocRouter 视觉解析模型可能把图片、头像和图标生成 `[Figure: ...]`、`[图片：...]` 或 `[Icon]` 描述；插件现在在交给 Bob 前移除这些生成的非文字占位符，只保留实际可见文字。
- 图片仍正常发送给 OpenDocRouter，`layout=true` 和原图翻译坐标不变；代码围栏里的字面 `[Figure: ...]` / `[Icon]` 不会被误删。
- 同时清理解析器生成的成对 Markdown 粗体/删除线标记，避免 OCR 文本被 Bob 误当成加粗；原始单个符号、代码和真实文字保留。
- 兼容同一 Markdown 行被 OpenDocRouter 拆成多个布局元素的回包：跳过重复文本元素但保留其它有效坐标，避免整页布局回退。
- 清理 OCR 结果中误生成的 `<button>`、`<span>`、`<label>` 和链接包装，只保留按钮/控件中的可见文字；表格和代码 HTML 继续保留。

## 0.6.4 原图翻译坐标支持（Bob 1.20+）

- Mistral OCR 4.x、Roboflow PP-OCR Medium / Small / Tiny、OpenDocRouter Layout、Azure 和本地多边形路径现在返回 Bob 可用的归一化坐标，可被原图翻译调用。
- OpenDocRouter 请求启用 `layout=true`，解析官方 `layout.elements` 的行范围和 boxes；这会增加少量响应数据和布局费用。
- GLM-OCR、通用视觉模型、Qwen 和自定义 Workflow 仍只返回文字，不声明坐标能力，避免原图译文覆盖错位。

Bob 图片识别插件：本地 PaddleOCR、视觉大模型、微软 Document Intelligence、Mistral OCR、Roboflow OCR、LlamaParse 和百度异步 OCR。插件免费，云端费用与权限由服务商决定。

## 0.6.2 OpenDocRouter 表格与代码

- OpenDocRouter 的完整 HTML 表格先按原位置转换为制表符文本，再拆分结果行，避免多行表格留下 `</tr>`、`</table>` 等标签。
- 移除模型添加的代码围栏，保留代码缩进、Tab、注释和代码里的字面 HTML；支持多个表格与前后段落的原始顺序。
- 此修复只处理返回结果，不改变模型、密钥、请求参数或计费方式，不增加识别请求。模型原有的相似字符误认仍可能存在。

## 0.6.1 缩进与默认指令显示

- PP-OCR 使用同一次响应中的文字坐标恢复可辨认的水平缩进；保留原识别字符、重复行和已有空白，缺少有效坐标时保留原结果，不增加识别请求。
- 默认识别指令直接预填在输入框中，可见并可编辑；已有自定义内容保留。通用指令与 GLM-OCR / PaddleOCR-VL 的专用任务格式继续分开处理。
- 微软 Document Intelligence 与 Mistral 原生 OCR 完全忽略大模型指令、图像细节和接口协议字段；连接区与视觉大模型专用字段明确区分，避免无关设置误挡原生 OCR 请求。
- Roboflow 仍为一个入口、一把 Private API Key，默认 GLM-OCR。
- 同样两张合成图各三次：PP-OCR Medium 代码缩进保留从 0/3 改善为 3/3，中位耗时约 1.96 → 1.88 秒。GLM-OCR 中位耗时约 3.25 → 3.40 秒；网络和模型服务负载会产生波动。
- **已知字符限制**：两者忽略空白的整图完全一致次数仍为 3/6。GLM 原始模型响应仍会混淆部分相似符号；任务提示、结构化提取和去白边实验没有得到可靠改善，因此未加入默认调用。不会根据上下文猜测替换字符；这些样例结果不代表通用准确率。

## 0.6.0 模型选择与逐字识别

- Roboflow 保持一个入口、一把 Private API Key，模型下拉框默认 **GLM-OCR**；选择后直接识别当前截图，不需要先创建 Workflow。
- 可选 GLM-OCR、PP-OCR Small / Tiny / Medium、Qwen3-VL 2B、Qwen3.5 0.8B / 2B / 4B。此前均已在当前账号的免费额度内完成中英文截图实测；可用权限和计费仍以平台及账号为准。
- 自定义 Workflow 保留在同一个模型下拉框中，仅该选项需要填写下方的 Workflow ID；不显示工作区、图片 URL 或输出路径设置。
- 通用视觉模型默认按原文逐字转录，明确禁止纠错、润色和补全，表格列间使用制表符。旧默认指令自动升级，用户自定义指令保留；PaddleOCR-VL 仍使用专用 `OCR:`，GLM-OCR 使用 `OCR`，PP-OCR 不发送聊天提示词。
- 默认逐字 OCR 指令下，OpenRouter / Fireworks 的指定 DeepSeek V4.1 Flash 1017 模型关闭额外思考，减少输出等待和思考 token；保持图片清晰度和完整输出，自定义指令保留服务商默认行为。其他模型保留原请求参数。
- 升级后请确认模型菜单：默认是 GLM-OCR；旧 Workflow ID 仍保留，继续使用工作流时选择“自定义模型 / Workflow”。当前菜单选择优先。Private API Key 沿用原配置，不内置密钥。
- Workflow 入口认证与模型步骤权限错误继续分别提示；插件不会自动切换供应商、改变计费方式或重试收费请求。

## 0.4.6 修复

- OpenDocRouter 返回 HTTP 200 但页面失败时，透传页级错误（例如 `provider_error: invalid x-api-key`），不再误报“未识别到文字”。
- 保留已成功的模型路径；如果单个上游模型故障，可直接切换模型，不需要更换 OpenDocRouter Key。
- 云端 OCR 默认供应商改为微软 Document Intelligence，默认 Endpoint 使用备用 Azure 资源，模型固定为 `prebuilt-read`。
- Mistral 和视觉模型返回的 HTML 表格转换为制表符文本，避免 `<table>`、`<tr>`、`<td>` 等标签污染 OCR 结果。

## 0.4.0 更新

- **微软 OCR**：Document Intelligence `prebuilt-read`，API `2024-11-30`。同一资源的 Endpoint 与一把 Key 即可；自动轮询并保留文字坐标。
- **Mistral OCR**：原生 `/v1/ocr`，可选最新稳定别名 `mistral-ocr-latest`、固定 OCR 4.1 或自定义模型。保留分页、表格和结构块。
- **视觉大模型**：OpenAI Chat / Responses、Gemini generateContent、Claude Messages。完整端点自动识别，保留代理路径与 query 参数。
- **PaddleOCR-VL 修复**：按其专用格式发送图片和 `OCR:` 任务提示。通用聊天提示会导致识别错误；自定义 Table / Formula 等任务提示仍可使用。
- **结果完整性**：保留空行、代码缩进和字面标签；长行不再静默截断；上游截断、拒绝和失败明确报错。
- **请求生命周期**：提交、轮询和下载共享总超时；单次完成、迟到回调隔离；宿主传入取消信号时停止后续请求。
- **真实验证**：点击“验证”会识别一张内置公开样例，检查实际文字，可能产生一次识别费用。
- **本地服务**：默认端口统一为 **50000**；内存解码，减少磁盘写入；繁忙时明确返回 503；Relay 不再记录签名下载 URL，并限制下载大小和重定向。

用户安装入口始终使用 [GitHub Releases 最新版本](https://github.com/GravityPoet/Open-LLM-OCR/releases/latest)，不会固定到仓库中的某一份包。

## 安装与选择

只需要 `.bobplugin`，无需伴随 App。

| 安装包                                 | 用途                       | 设置                              |
| -------------------------------------- | -------------------------- | --------------------------------- |
| `Open-LLM-OCR.bobplugin`               | 升级已有服务、切换所有后端 | 保留原 identifier、名称和旧配置键 |
| `Open-LLM-OCR-Azure.bobplugin`         | 只用微软                   | Endpoint、Key、总超时三个字段     |
| `Open-LLM-OCR-Mistral.bobplugin`       | 只用 Mistral               | 接口地址、Key、模型、超时         |
| `Open-LLM-OCR-Roboflow-Workflow.bobplugin` | 只用 Roboflow OCR | 模型下拉框、Private Key、可选 Workflow ID、超时 |
| `Open-LLM-OCR-LlamaParse.bobplugin` | 只用 LlamaParse（沿用旧精简包 ID） | 新 API Key、档位、缓存、PDF 页数、超时 |

请从 [GitHub Releases 最新版本](https://github.com/GravityPoet/Open-LLM-OCR/releases/latest) 的资产列表选择对应包。仓库根目录中的 `.bobplugin` 是开发构建产物，版本更新时会变化，不作为长期下载入口。

精简包是可选的独立服务入口；原版也能调用微软和 Mistral。Bob 第三方设置不支持动态折叠，因此原版将连接项靠前、高级项靠后，精简包只保留对应供应商字段。旧版服务无需删除；升级前保留原有地址、模型和密钥。

## 当前服务与设置布局

Bob 的供应商菜单和设置表单按同一顺序排列：① 视觉大模型 API、② Roboflow、③ 微软 Document Intelligence、④ Mistral OCR、⑤ 本地服务、⑥ LlamaParse，最后是通用超时。服务的自定义名称和已有选择保留。旧微软、Mistral 服务未填写新连接时仍读取原地址和密钥；改用新连接时请在对应组内填写，不要跨组混用。

## 配置

标准插件已隐藏百度官方异步 OCR 配置；旧版本的百度异步配置仍由运行代码兼容读取，但新服务列表不再显示该入口。


### 微软 Document Intelligence

1. 选择“微软 Document Intelligence”，或安装 Azure 精简包。
2. Endpoint 填 **Document Intelligence / Form Recognizer 资源**的地址，例如 `https://example.cognitiveservices.azure.com/`。
3. Key 填同一资源的 KEY1 或 KEY2 中的一把，不需要同时填写，也不需要区域字段。
4. 点击“验证”。插件发送 `base64Source`，收到 202 后轮询同源 `Operation-Location`，成功后解析 `analyzeResult.pages[].lines`。

Computer Vision、Translator 与 Document Intelligence 是不同 API。Key 看起来相似也不能混用。401 请先核对资源类型和 Endpoint，不要反复换图片。

### Mistral

- 选择“Mistral OCR”或安装精简包。
- 接口地址：`https://api.mistral.ai/v1`；填写该平台 API Key。
- 默认 `mistral-ocr-latest`；截至 2026-10-25 指向 OCR 4.1，也可固定 `mistral-ocr-4-1`。
- 使用原生 `/ocr` 接口。图片发送到配置的 Mistral 服务；不发送 Chat 请求或温度参数。

### Roboflow OCR

选择“Roboflow OCR”，保留默认 **GLM-OCR**，填入你的 **Private API Key** 即可。选择其他内置模型时继续使用同一把 Key，不需要填写模型供应商的 Key。

| 模型选项 | 调用路径 | 说明 |
| --- | --- | --- |
| GLM-OCR（默认） | `/infer/lmm` | 专用 OCR 任务 |
| PP-OCR Small / Tiny / Medium | `/ocr/pp-ocr` | 三种模型大小，分别发送对应版本参数 |
| Qwen3-VL 2B | `/infer/lmm` | 通用视觉模型逐字提取 |
| Qwen3.5 0.8B / 2B / 4B | `/infer/lmm/<model>` | 按模型专用路径调用；4B 的一次实测明显较慢 |
| 自定义模型 / Workflow | `/<workspace>/workflows/<id>` | 仅此项需要填写下方 Workflow ID；沿用项目工作区 |

内置模型直接调用 Roboflow 原生接口，以 Bearer 方式认证；Workflow 按官方契约在请求体发送 `api_key`。图片始终为当前截图的 Base64，结果自动提取。旧 Workflow ID 仍保留；升级后若继续使用工作流，请选择“自定义模型 / Workflow”。选择具体模型后，下方保留的自定义值不会覆盖选择。

如果 Workflow 的 `model` 步骤返回 HTTP 403，即使 Private API Key 有效、可读取工作区，也可能是内部模型授权被拒绝。实测 Roboflow 的 OpenAI 代理会在工作区不满足套餐要求时返回 “Roboflow-managed OpenAI API keys are only available to workspaces on a paid plan”。拥有赠送 credits 不等于已开放这个托管模型通道。可在 Roboflow 的 Workflow 编辑器为模型步骤配置自己的 OpenAI Key，或使用符合平台要求的付费工作区。插件不自动改变计费方式，也不自动重试此类失败。

### LlamaParse

1. 从 [Llama Cloud](https://cloud.llamaindex.ai/) 获取 API Key。优惠码只在平台兑换，不是 API Key。不要把密钥写进脚本、截图或问题报告。
2. 在「OCR → 服务」和「翻译 → 服务 → 文本识别」中，分别检查要用的服务；选择 LlamaParse，填入第 ⑥ 组的新密钥。原图翻译还需单独选中该 OCR 服务。验证将发送内置样图，可能消耗额度。
3. [档位](https://developers.llamaindex.ai/llamaparse/parse/guides/tiers/)：`fast` 简单文本、`cost_effective` 日常、`agentic` 多栏表格、`agentic_plus` 复杂文档。PDF 仅在宿主传入 PDF 数据时生效，默认最多前 50 页（1–200）。耗时长时可调高总超时；本地取消不代表云端撤销计费。

上传到 `api.cloud.llamaindex.ai`。默认每次重新解析；启用「允许复用」后，48 小时内相同文件和配置可复用，仍需上传。**关闭复用不意味着零留存**。按[官方留存说明](https://developers.llamaindex.ai/llamaparse/general/data_retention/)，Parse 原文件保留 48 小时，任务结果期限未公布。敏感材料优先用本地服务。插件不会迁移旧平台历史文件或余额。

### 视觉大模型

- 选择“视觉大模型 API”，填写 Base URL、API Key 和支持图像的模型名。
- 协议选择 Chat、Responses、Gemini 或 Claude；完整接口地址优先。
- 在内置指令的快速或均衡模式下，指定的 OpenRouter / Fireworks DeepSeek V4.1 Flash 1017 路线保留原调优。OpenRouter Haiku 5.5 Chat 仅快速模式关闭思考，均衡用 `low`；[Ember 1.1](https://dev.meta.ai/docs/reasoning) 不支持关闭，始终遵守上述适配规则。
- 默认指令按阅读顺序逐字转录，不翻译、纠错、润色或补全；保留符号、代码缩进和段落，表格按行使用制表符分列。相似符号仍可能误识别，提示词不保证逐字符准确。
- 历史默认识别指令自动升级；真正的自定义指令保留。PaddleOCR-VL 默认仍发送官方 `OCR:`，自定义 Table / Formula 等任务提示不被替换。
- 空白结果按 Bob 接口返回“未识别到文字”，不会生成空字符串引号或说明文字。Roboflow 自定义 Workflow 的内部提示词由其工作流模型步骤配置。
- Bob OCR 结果接口一次完成，不提供翻译插件那样的逐字刷新。网络流式接收不能冒充 Bob OCR 流式展示。

### 本地与百度

- [本地服务配置](docs/local-server.md)：默认 `http://127.0.0.1:50000/ocr`。
- [VPS / Mac mini 远程部署](docs/vps-remote-ocr.md)：保留原有端口可通过 `PORT` 显式指定。
- [Docker 部署](docs/docker.md)：默认只映射宿主回环端口，模型挂载为只读。
- [百度异步与 Relay](docs/baidu-async-relay.md)：保留原服务配置；不跨供应商自动回退上传图片。
- [协议、验收与限制](docs/protocols.md) · [GitHub issue 审核](docs/issue-review.md)

## 开发

Node.js 20+、Python 3.10+；插件开发检查不需要安装 npm 依赖。Paddle 模型推理的依赖见服务端文档。

```bash
npm run check
npm test
npm run build
npm run verify
swift tests/jscore-smoke.swift .  # macOS JavaScriptCore
```

`main.js` 只暴露 Bob 入口；`lib/` 按配置、生命周期、图片、结果与服务商分工。归档可重复构建，`--check` 比对源码与包字节。测试不使用真实凭据；`scripts/live-smoke.cjs` 只有在显式从 stdin 提供配置后才发送合成图片。

## English

Version 0.7.5 places Vision API first, followed by Roboflow, Microsoft, Mistral, Local and LlamaParse in both the menu and form. OpenRouter faithful mode keeps hard line breaks inside each block and separates blocks at blank rows. It does not invent bounding boxes. Existing custom prompts and saved service selections remain independent.

Upgrading from OpenDocRouter to LlamaParse v2 requires a **new Llama Cloud API key**; old credentials and endpoints are never forwarded. The default tier is `cost_effective`. Source uploads are retained for 48 hours; disabling cache does not guarantee deletion of results. The vision speed control now follows model capabilities; Ember 1.1 never receives a reasoning-disable flag. No automatic tier escalation or re-upload.

Version 0.6.8 defaults visual OCR to faithful rows. Reading mode asks the model to join soft wraps; structured mode sends one paragraph per row and splits regions at blank lines, without coordinates. With stock prompts on OpenRouter Haiku 5.5 Chat, balanced requests low effort, fast disables thinking and favors low latency, and quality keeps the provider default. No extra inference call. Real-world speed and layout depend on the provider and Bob.

Version 0.6.2 converts complete OpenDocRouter HTML tables to tab-separated text in their original position before splitting lines. It removes generated code fences while preserving indentation, tabs, comments, and literal HTML inside code. Multiple tables and surrounding paragraphs keep their order. This is a local response-formatting fix: models, credentials, request parameters, billing, and inference-call counts are unchanged. Similar-character recognition errors can still occur upstream.

Version 0.6.1 isolates Azure Document Intelligence and Mistral native OCR from unrelated vision-prompt, image-detail, and protocol settings; the form labels distinguish shared cloud connection fields from vision-only controls.

Version 0.6.1 restores observable PP-OCR indentation from the coordinates already returned with the same response, without extra inference calls or character replacement. Invalid geometry falls back to the original result. Default transcription instructions are prefilled and editable, while custom instructions remain intact. Roboflow retains one entry, one Private API Key, and GLM-OCR as its default.

On the same two synthetic images with three trials each, PP-OCR Medium preserved code indentation in 3/3 trials, up from 0/3, with median total latency around 1.88 seconds versus 1.96 seconds. GLM-OCR remained around 3.40 seconds versus 3.25 seconds. Full-page character equality ignoring whitespace remains 3/6 for both models. Similar-glyph recognition errors remain in GLM's upstream output; prompt, structured-extraction, and blank-margin experiments did not produce a reliable improvement and were not promoted. Network and upstream load affect timings.


Version 0.6.0 keeps one Roboflow entry and one Private API Key. The model menu defaults to GLM-OCR and also supports PP-OCR Small/Tiny/Medium, Qwen3-VL 2B, and Qwen3.5 0.8B/2B/4B through their native endpoints. Custom Workflows remain an option in the same menu. Base64 screenshots and output extraction are automatic; no companion app is required. Legacy Workflow IDs remain stored; after upgrading, choose Custom Workflow to keep using one. The new menu defaults to GLM-OCR.

For the default transcription instruction, the verified OpenRouter and Fireworks DeepSeek V4.1 Flash 1017 routes disable optional reasoning without changing image detail or output limits. Custom instructions retain provider reasoning defaults.

The general vision prompt now asks for verbatim transcription, preserves punctuation and indentation, prohibits correction and invented content, and separates table columns with tabs. Old stock prompts upgrade automatically; custom instructions remain intact. Dedicated OCR tasks retain their own request formats. Similar-looking characters may still be misread; these instructions do not guarantee exact transcription. Roboflow-managed provider models can still require an eligible plan or a provider key in the Workflow editor; the plugin never changes billing or retries inference automatically.

Validation performs actual OCR on a bundled synthetic sample. Requests share one deadline, report truncation and failure explicitly, and preserve whitespace, code and long text. PaddleOCR-VL uses its documented image-first task prompt. The local server now defaults to port 50000, decodes in memory and rejects busy work; the optional Baidu relay validates destinations and redirects, bounds response size and omits signed URLs from logs.

Use the matching resource type and key for Azure; Computer Vision and Document Intelligence are not interchangeable. Cloud calls may incur provider charges. Mistral uses `/v1/ocr`, not Chat Completions. OCR in Bob completes once; it does not expose translation-style incremental rendering. Always install from the [latest GitHub Release](https://github.com/GravityPoet/Open-LLM-OCR/releases/latest); root packages are development outputs, and Bob's appcast is updated with each public release.

## License

[MIT](LICENSE). Existing contributor attribution is preserved.
