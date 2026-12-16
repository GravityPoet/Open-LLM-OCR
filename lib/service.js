var config = require("./config.js"),
  runtime = require("./runtime.js"),
  images = require("./image.js"),
  results = require("./result.js");
var languages = [
  "auto",
  "zh-Hans",
  "zh-Hant",
  "en",
  "ja",
  "ko",
  "fr",
  "de",
  "es",
  "it",
  "pt",
  "ru",
  "ar",
  "hi",
  "th",
  "vi",
  "id",
  "tr",
  "nl",
  "pl",
  "uk",
];
function timeout() {
  try {
    return config.read($option, $info.identifier).timeout;
  } catch (e) {
    return 60;
  }
}
function execute(query, completion) {
  var c, meta;
  try {
    if (!query || typeof query !== "object") throw new Error("识别参数无效。");
    c = config.read($option, $info.identifier);
    meta = c.mode === "roboflowWorkflow" && c.inputType === "url"
      ? { kind: "url", mime: "", base64: "", bytes: 0 }
      : images.inspect(query.image, c.mode);
    if (query.from && languages.indexOf(query.from) < 0)
      throw new Error("当前插件未声明支持该语言，请使用自动检测。");
    if (
      c.mode === "azure" &&
      query.pixelWidth &&
      query.pixelHeight &&
      (query.pixelWidth < 50 ||
        query.pixelHeight < 50 ||
        query.pixelWidth > 10000 ||
        query.pixelHeight > 10000)
    )
      throw new Error("微软 OCR 图片边长需为 50–10000 像素。");
  } catch (e) {
    completion({ error: runtime.error("param", e.message, $option) });
    return;
  }
  var ctx = runtime.create(query, c.timeout, $option, completion);
  ctx.guard(function () {
    if (c.mode === "azure") {
      require("./azure.js").run(ctx, c, query, meta);
      return;
    }
    if (c.mode === "mistral") {
      require("./mistral.js").run(ctx, c, query, meta);
      return;
    }
    if (c.mode === "llamaParse") {
      require("./llamaparse.js").run(ctx, c, query, meta);
      return;
    }
    if (c.mode === "roboflow" || c.mode === "roboflowWorkflow") {
      require("./special.js").run(ctx, c, query, meta);
      return;
    }
    if (c.mode === "providerCloud") {
      require("./cloud.js").run(ctx, c, query, meta);
      return;
    }
    if (c.mode === "cloudAsync") {
      require("./baidu.js").run(ctx, c, query, meta);
      return;
    }
    var body = { file: meta.base64, fileType: 1, visualize: false };
    Object.keys(c.local).forEach(function (k) {
      body[k] = c.local[k];
    });
    ctx.request(
      {
        method: "POST",
        url: c.url,
        header: { "Content-Type": "application/json" },
        body: body,
      },
      function (resp) {
        var e = ctx.error(resp);
        if (e) {
          ctx.done({ error: e });
          return;
        }
        ctx.done({
          result: results.build(results.local(resp.data, query), query),
        });
      },
    );
  })();
}
function validate(completion) {
  var sample, mode = config.serviceMode($option, $info.identifier);
  try {
    sample = $data.fromBase64(require("./sample.js"));
  } catch (e) {
    completion({
      result: false,
      error: { type: "api", message: "内置验证图片无法读取，请重新安装插件。" },
    });
    return;
  }
  execute(
    {
      image: sample,
      from: "en",
      detectFrom: "en",
      pixelWidth: 1000,
      pixelHeight: 300,
    },
    function (p) {
      if (p.error) {
        completion({ result: false, error: p.error });
        return;
      }
      var text = results.textRows(p.result)
        .map(function (t) {
          return t.text;
        })
        .join(" ");
      var valid = /OCR/i.test(text) && text.includes("123");
      if (mode === "llamaParse") {
        valid = /AZURE OCR TEST 123.*42\.50 EUR.*JK-LLM-OCR 2026/i.test(text.replace(/\s+/g, " "));
      }
      if (!valid) {
        completion({
          result: false,
          error: {
            type: "api",
            message:
              "接口已响应，但未正确识别内置样例，请检查模型视觉能力或识别指令。",
          },
        });
        return;
      }
      completion({ result: true });
    },
  );
}
function bounding() {
  try {
    var c = config.read($option, $info.identifier);
    if (c.mode === "azure" || c.mode === "local" || c.mode === "llamaParse")
      return true;
    if (c.mode === "mistral" && /^(?:mistral-ocr-latest|mistral-ocr-4-0|mistral-ocr-4-1)$/.test(c.model))
      return true;
    return (c.mode === "roboflow" || c.mode === "roboflowWorkflow") && !!c.ppVersion;
  } catch (e) {
    return false;
  }
}
module.exports = {
  ocr: execute,
  validate: validate,
  timeout: timeout,
  languages: function () {
    return languages.slice();
  },
  bounding: bounding,
};
