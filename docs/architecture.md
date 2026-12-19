# 0.4.0 架构与维护

`main.js` 暴露 Bob 入口；`lib/service.js` 校验配置、选择适配器、收口结果。`config.js` 保留旧配置键，专用包仅切换默认服务身份。`runtime.js` 为每次调用独立持有截止时间、定时器、取消订阅和唯一完成状态；`url.js` 保留代理路径/query，并限制服务端返回的轮询或结果地址。

`azure.js`、`mistral.js`、`cloud.js`、`baidu.js` 分别实现协议；`special.js` 提供统一 Roboflow OCR 入口，并兼容旧 GLM-OCR 与自定义 Workflow；`result.js` 负责阅读顺序、空白保留、归一化坐标与结果上限。达到上限返回明确错误，不以截断正文冒充完整结果。普通调用只加载所选适配器。

统一 Roboflow OCR 通过 Bob 设置读取一个模型或 Workflow ID 和共用 API Key；填 `glm-ocr` 时使用托管模型的 `/infer/lmm` 协议，其他名称使用固定工作区的 Workflow 协议。Workflow 请求体使用 `api_key` 与 `inputs.image`；始终发送 Base64 当前截图并自动提取输出文字。旧 GLM-OCR 配置仍可读取。独立 Python 示例同样只从 `ROBOFLOW_API_KEY` 环境变量读取密钥。

`image.js` 只进行一次 Base64 转换，计算字节数和文件签名，将编码复用于请求。实机诊断证实本机 Bob 的 `$data` 有转换方法但没有数值 `.length`；不得把 Node 测试替身的长度属性当作所有 Bob 构建的契约。此路径有独立回归。

代码不记录密钥、截图或完整响应。测试/性能数据使用合成图片；不将账户参数放进发布资产。核心插件不依赖 Node、Python、浏览器或独立 App；Node 与 Python 只用于开发/可选本地服务。

## 验证与打包

- `npm run verify`：语法、版本、配置选项、Node 和 Python 回归、归档与源码一致性。
- `swift tests/jscore-smoke.swift .`：在 macOS JavaScriptCore 中执行适配器和回调夹具，不冒充 Bob GUI 或真实服务验收。
- `python3 scripts/build.py`：确定性 ZIP，只包含运行时白名单；标准、Azure、Mistral 包使用不同 identifier。
- 新候选安装前记录源码与包 SHA，保存旧插件归档和必要配置快照；配置与数据不提交仓库。
- 保留原标准插件名称与 identifier。可选精简包无自动更新源，避免被标准包覆盖。

## 已修复的问题与验收限制

- 验证按钮此前只请求模型列表；现在实际识别内置图片并检查文字。
- 默认端口不一致、长文本截断、前后空白/标签丢失、重复或迟到回调、错误完成状态、带 query 的端点被拼错、服务商字段混用、普通文本框误渲染成密码框均有对应修复。
- PaddleOCR-VL 使用通用聊天提示会生成错误文本；仅对已知模型和旧/新默认提示应用官方 `OCR:` 模板，自定义任务提示保留。
- Azure 初始 401 由资源类型和 API 不匹配引起；本次资源是 Document Intelligence，用其 Read 接口后成功。
- Mistral 真实识别遇到 429；用户取消在线验收。限流原因未被证明是余额，不作该因果断言。
- 最终额外在线/GUI 验收按用户要求停止。源码、打包、安装一致性和离线检查照常；不把此前中间候选的 GUI 结果记作最终通过。
- 本机无运行中的 Paddle 模型服务、无 Docker CLI；本次未部署远端服务。Docker/完整模型推理需在对应目标环境验收。


## OCR 设置布局（0.7.3）

Bob 的 [静态选项](https://bobtranslate.com/plugin/quickstart/info.html) 按视觉大模型、Roboflow、微软、Mistral、本地、LlamaParse 连续分组。新建标准服务默认视觉大模型，地址和模型只作占位，不会向默认第三方发送截图。旧的 `cloudBaseUrl` 与 `cloudApiKey` 按原配对读取；微软和 Mistral 增加各自的专用连接。只要填写了专用地址或密钥就不混用旧连接。精简包保留原来的标识和配置键。


服务名称使用 Bob `isKeyOption` 的动态默认名称映射，手动改名会保留。`openDocRouter` 仅为已持久化的菜单值和精简包后缀，运行时解析为 `llamaParse`，旧密钥不参与鉴权。`haikuSpeed` 仅作存储键，实际由当前模型与协议选择参数。


标准 manifest 已隐藏百度官方异步 OCR 入口，运行代码保留 cloudAsync 旧配置兼容读取。
