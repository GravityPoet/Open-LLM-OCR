var urls = require("./url.js"),
  result = require("./result.js");
function prepare(c, image, meta) {
  var u = urls.parse(c.url),
    p = c.protocol;
  var inferred = /\/responses$/.test(u.path)
    ? "responses"
    : /\/messages$/.test(u.path)
      ? "anthropic"
      : /:generateContent$/.test(u.path)
        ? "gemini"
        : /\/chat\/completions$/.test(u.path)
          ? "chat"
          : null;
  if (inferred) p = inferred;
  else if (p === "auto") p = "chat";
  if (["chat", "responses", "gemini", "anthropic"].indexOf(p) < 0)
    throw new Error("请选择有效的模型接口协议。");
  var image64 = meta.base64,
    dataUrl = "data:" + meta.mime + ";base64," + image64;
  var header = {
      "Content-Type": "application/json",
      Authorization: "Bearer " + c.key,
    },
    body,
    url;
  var instruction = c.prompt;
  var tune = c.stockPrompt && c.speed !== "quality";
  var ember = /(?:^|\/)(?:muse[-_])?ember[-_]?1\.1(?::free)?$/i.test(c.model);
  var router = u.origin.replace(/:443$/, "") === "https://openrouter.ai" &&
    /^\/api\/v1(?:\/chat\/completions)?$/.test(u.path);
  var taskText = c.routerRows ? 'OCR → lines；空行用空字符串。' :
    c.routerFaithful ? "OCR" : "Extract all visible text from this image.";
  if (p === "chat") {
    url = urls.endpoint(c.url, "/chat/completions");
    body = {
      model: c.model,
      stream: false,
      messages: [
        { role: "system", content: instruction },
        {
          role: "user",
          content: [
            { type: "text", text: taskText },
            {
              type: "image_url",
              image_url: { url: dataUrl, detail: c.detail },
            },
          ],
        },
      ],
    };
    if (c.routerRows) {
      body.response_format = {
        type: "json_schema",
        json_schema: {
          name: "ocr_rows", strict: true,
          schema: { type: "object", additionalProperties: false, required: ["lines"],
            properties: { lines: { type: "array", items: { type: "string" } } } },
        },
      };
    }
    // PaddleOCR-VL is a task-specific recognizer, not a general chat model.
    if (/(?:^|\/)paddleocr-vl(?:-|$)/i.test(c.model)) {
      var task = c.stockPrompt ? "OCR:" : instruction;
      body.temperature = 0;
      body.messages = [
        {
          role: "user",
          content: [
            { type: "image_url", image_url: { url: dataUrl } },
            { type: "text", text: task },
          ],
        },
      ];
    } else if (tune) {
      // Ember cannot disable reasoning. Only request latency routing on
      // OpenRouter, never forward that option to a compatible gateway.
      if (ember) {
        if (router) {
          body.reasoning = { effort: "low" };
          if (c.routerFaithful) {
            // Chat only: suppress the unused trace, not the reasoning pass.
            body.reasoning.exclude = true;
            body.temperature = 0;
          }
          if (c.speed === "fast") body.provider = { sort: "latency" };
        } else body.reasoning_effort = "low";
      } else if (router && c.model === "anthropic/claude-haiku-5.5") {
        body.reasoning = c.speed === "fast" ? { enabled: false } : { effort: "low" };
        if (c.speed === "fast") body.provider = { sort: "latency" };
      } else if (router && c.model === "deepseek/deepseek-v4.1-flash-1017")
        body.reasoning = { enabled: false };
      else if (u.host === "api.fireworks.ai" && c.model === "accounts/fireworks/models/deepseek-v4p1-flash-1017")
        body.reasoning_effort = "none";
    }
  } else if (p === "responses") {
    url = urls.endpoint(c.url, "/responses");
    body = {
      model: c.model,
      stream: false,
      store: false,
      instructions: instruction,
      input: [
        {
          role: "user",
          content: [
            {
              type: "input_text",
              text: taskText,
            },
            { type: "input_image", image_url: dataUrl, detail: c.detail },
          ],
        },
      ],
    };
    if (tune && ember) body.reasoning = { effort: "low" };
  } else if (p === "gemini") {
    if (!inferred) {
      if (!u.path) u.path = "/v1beta";
      u.path +=
        "/models/" +
        encodeURIComponent(c.model.replace(/^models\//, "")) +
        ":generateContent";
    }
    url = u.origin + u.path + u.query;
    if (u.host === "generativelanguage.googleapis.com") {
      delete header.Authorization;
      header["x-goog-api-key"] = c.key;
    }
    body = {
      systemInstruction: { parts: [{ text: instruction }] },
      contents: [
        {
          role: "user",
          parts: [
            { text: "Extract all visible text." },
            { inlineData: { mimeType: meta.mime, data: image64 } },
          ],
        },
      ],
    };
  } else {
    url = urls.endpoint(c.url, "/messages");
    delete header.Authorization;
    header["x-api-key"] = c.key;
    header["anthropic-version"] = "2026-10-21";
    body = {
      model: c.model,
      max_tokens: 8192,
      system: instruction,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: "Extract all visible text." },
            {
              type: "image",
              source: { type: "base64", media_type: meta.mime, data: image64 },
            },
          ],
        },
      ],
    };
  }
  if (!c.key) {
    delete header.Authorization;
    delete header["x-api-key"];
  }
  return { method: "POST", url: url, header: header, body: body };
}
function content(parts) {
  if (typeof parts === "string") return parts;
  if (!Array.isArray(parts)) return "";
  // Independent typed text blocks are not streaming deltas. Respect existing
  // line separators, while retaining legacy plain string fragments verbatim.
  var chunks = [], previousBlock = false;
  parts.forEach(function (part) {
    var block = part && (part.type === "text" || part.type === "output_text");
    var value = block ? part.text : part;
    if (typeof value !== "string" || !value) return;
    if (block && previousBlock && !/[\r\n\u0085\u2028\u2029]$/.test(chunks[chunks.length - 1]) &&
        !/^[\r\n\u0085\u2028\u2029]/.test(value)) chunks.push("\n");
    chunks.push(value);
    previousBlock = block;
  });
  return chunks.join("");
}
function parse(data, c) {
  if (!data || typeof data !== "object")
    throw new Error("模型 OCR 响应不是 JSON 对象。");
  if (data.error) throw new Error(data.error.message || "模型返回错误。");
  if (data.status && data.status !== "completed")
    throw new Error("模型 OCR 尚未完成或已截断。");
  var choice = data.choices && data.choices[0],
    candidate = data.candidates && data.candidates[0];
  if (choice && /^(?:length|max_tokens|content_filter|safety|recitation)$/i.test(choice.native_finish_reason || ""))
    throw new Error("模型 OCR 被截断或过滤，未返回完整文字。");
  var reason =
    (choice && choice.finish_reason) ||
    (candidate && candidate.finishReason) ||
    data.stop_reason;
  if (
    reason &&
    ["stop", "STOP", "end_turn", "stop_sequence"].indexOf(reason) < 0
  )
    throw new Error(
      "模型 OCR 未正常完成（" + reason + "），请缩小图片后重试。",
    );
  if (
    (choice && choice.message && choice.message.refusal) ||
    (data.promptFeedback && data.promptFeedback.blockReason)
  )
    throw new Error("模型拒绝识别此图片。");
  var text = "";
  if (choice)
    text =
      content(choice.message && choice.message.content) || choice.text || "";
  else if (Array.isArray(data.content)) text = content(data.content);
  else if (candidate)
    text = ((candidate.content && candidate.content.parts) || [])
      .filter(function (p) {
        return !p.thought;
      })
      .map(function (p) {
        return p.text || "";
      })
      .join("");
  else if (typeof data.output_text === "string") text = data.output_text;
  else if (Array.isArray(data.output))
    text = data.output
      .filter(function (x) {
        return x.type === "message";
      })
      .map(function (x) {
        if (
          (x.content || []).some(function (p) {
            return p.type === "refusal";
          })
        )
          throw new Error("模型拒绝识别此图片。");
        return content(x.content);
      })
      .join("\n");
  else if (typeof data.result === "string") text = data.result;
  if (c && c.routerRows) {
    // Treat the transcript as literal data. Do not interpret source Markdown,
    // code, or HTML a second time. A malformed payload must not become OCR.
    if (!text || !text.trim()) return [];
    if (text.length > 6400000) throw new Error("识别结果过大，请分区域识别。");
    var wire;
    try { wire = JSON.parse(text); } catch (_) { throw new Error("OpenRouter 未返回完整的逐行结果。"); }
    if (!wire || !Array.isArray(wire.lines) || wire.lines.length > 20000 ||
        !wire.lines.every(function (line) { return typeof line === "string"; }))
      throw new Error("OpenRouter 逐行结果无效，未重复发送图片。");
    return result.documentLines(wire.lines.join("\n"), true);
  }
  return result.documentLines(text, c && !c.stockPrompt);
}
function run(ctx, c, q, meta) {
  ctx.request(prepare(c, q.image, meta), function (resp) {
    var e = ctx.error(resp);
    if (e) {
      ctx.done({ error: e });
      return;
    }
    var output = result.build(parse(resp.data, c), q);
    if (c.routerFaithful && output.texts.length > 1) {
      // Bob 1.22 reflows flat results, but inserts an empty line between
      // paragraphs. Keep hard breaks inside a structured block; only an
      // actual blank row starts another block. Preserve further empty rows.
      var blocks = [], lines = [];
      output.texts.forEach(function (row) {
        if (!row.text.trim() && lines.length && lines[lines.length - 1].trim()) {
          blocks.push(lines);
          lines = [];
        } else lines.push(row.text);
      });
      if (lines.length) blocks.push(lines);
      output.regionInfos = blocks.map(function (block) {
        return { paragraphInfos: [{ texts: [{ text: block.join("\n") }] }] };
      });
      delete output.texts;
    } else if (c.layoutMode === "structured") {
      // Explicit structured mode keeps its original one-paragraph-per-row policy.
      var region;
      output.regionInfos = [];
      output.texts.forEach(function (row) {
        if (!row.text.trim()) { region = null; return; }
        if (!region) {
          region = { paragraphInfos: [] };
          output.regionInfos.push(region);
        }
        region.paragraphInfos.push({ texts: [row] });
      });
      delete output.texts;
    }
    ctx.done({ result: output });
  });
}
module.exports = { run: run, prepare: prepare, parse: parse };
