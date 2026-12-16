var result = require("./result.js"), format = require("./special.js");
var API = "https://api.cloud.llamaindex.ai/api/v2/parse";

// v2 boxes are in page points, not image pixels or normalized coordinates.
// A single Bob overlay cannot represent disjoint columns or multiple pages.
function position(page, boxes) {
  if (!Array.isArray(boxes) || boxes.length !== 1) return;
  var b = boxes[0];
  if (!b || (b.r != null && b.r !== 0) ||
      ![b.x, b.y, b.w, b.h].every(Number.isFinite)) return;
  return result.rectangle(b.x, b.y, b.x + b.w, b.y + b.h, page.page_width, page.page_height);
}

function markdown(value) {
  if (value.length > 1020000 || value.split("\n", 20001).length > 20000)
    throw new Error("识别结果过大，请分区域识别。");
  return format.markdownLines(format.sanitizeVisualDescriptions(value));
}

function itemText(item) {
  if (item.type === "code" && typeof item.value === "string") return item.value;
  if (item.type === "table" && Array.isArray(item.rows) && item.rows.length) {
    return item.rows.map(function (row) {
      if (!Array.isArray(row) || !row.every(function (cell) {
        return cell === null || typeof cell === "string" || Number.isFinite(cell);
      })) throw new Error("LlamaParse 表格单元格无效。");
      return row.join("\t");
    }).join("\n");
  }
  var plain = item.type === "link" ? item.text : item.value;
  // `value` is plain, not Markdown: never strip literal #, __ or ** here.
  if (typeof plain === "string" && plain) return format.sanitizeVisualDescriptions(plain);
  if (plain === "" && !item.md) return "";
  var md = item.md || item.html;
  if (typeof md !== "string") throw new Error("LlamaParse 缺少可读取的文字块。");
  return markdown(md).map(function (row) { return row.text; }).join("\n");
}

function parse(data) {
  var pages = [], rows = [], count = 0;
  // The two views are alternatives, never two sets of text to concatenate.
  ["items", "markdown"].forEach(function (kind) {
    if (data[kind] == null) return;
    var list = data[kind].pages;
    if (!Array.isArray(list)) throw new Error("LlamaParse 页面列表无效。");
    list.forEach(function (page) {
      var n = page && page.page_number;
      if (!Number.isInteger(n) || n < 1 || n > 200) throw new Error("LlamaParse 页码无效。");
      if (page.success === false || page.error) throw new Error("LlamaParse 第 " + n + " 页解析失败，未返回残缺结果。");
      var pair = pages[n - 1] || (pages[n - 1] = {});
      if (pair[kind]) throw new Error("LlamaParse 返回重复页码。");
      pair[kind] = page;
    });
  });
  if (!pages.length) throw new Error("LlamaParse 任务已完成，但缺少页面结果。");
  function visit(items, page, depth) {
    if (depth > 16) throw new Error("LlamaParse 页面嵌套过深。");
    items.forEach(function (item) {
      if (++count > 20000) throw new Error("识别结果过大，请分区域识别。");
      if (!item || typeof item.type !== "string") throw new Error("LlamaParse 文字块无效。");
      if (item.type === "image" || item.type === "figure" || item.merged_into_page) return;
      if (Array.isArray(item.items) && item.items.length) {
        visit(item.items, page, depth + 1);
        return;
      }
      var text = itemText(item);
      if (!text.trim() && !(item.type === "text" && item.value === "")) return;
      var row = { text: text, plainText: true };
      if (pages.length === 1) row.boundingBox = position(page, item.bbox);
      rows.push(row);
    });
  }
  for (var i = 0; i < pages.length; i++) {
    var pair = pages[i];
    if (!pair) throw new Error("LlamaParse 结果缺页，请检查文档。");
    if (i) rows.push({ text: "" });
    if (pair.items && Array.isArray(pair.items.items) && pair.items.items.length) {
      visit(pair.items.items, pair.items, 0);
    } else if (pair.markdown && typeof pair.markdown.markdown === "string") {
      var p = pair.markdown;
      var source = [p.header, p.markdown, p.footer].filter(function (t) { return typeof t === "string" && t; }).join("\n");
      markdown(source).forEach(function (row) { rows.push(row); });
    } else if (!pair.items || !Array.isArray(pair.items.items)) {
      throw new Error("LlamaParse 缺少页面正文。");
    }
    if (rows.length > 20000) throw new Error("识别结果过大，请分区域识别。");
  }
  return rows;
}

// Llama Cloud uses `detail`, including validation arrays. Never include the
// rejected `input`, body, response headers or signed download links in Bob.
function cloudError(error, resp, creating) {
  var status = error.addition && error.addition.statusCode;
  var body = resp && resp.data;
  if (body == null && resp) body = resp.rawData;
  if (body && typeof body.toUTF8 === "function") body = body.toUTF8();
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch (_) { body = null; }
  }
  var detail = body && (body.detail || body.message || (body.error && body.error.message));
  if (Array.isArray(detail)) detail = detail[0];
  if (detail && typeof detail === "object") detail = detail.msg || detail.message;
  var message = "LlamaParse " + (creating ? "上传" : "查询") + "失败";
  if (status) message += "（HTTP " + status + "）";
  if (status === 401 || status === 403) message += "，请检查新密钥与项目权限";
  if (status === 402) message += "，请检查额度和项目限制";
  if (status === 429) message += "，请检查请求频率和配额";
  if (typeof detail === "string" && detail.trim()) {
    message += "：" + detail.replace(/https?:\/\/\S+|Bearer\s+\S+|(?:llx|sk)-[\w-]+|[\w+/=-]{32,}/gi, "[已隐藏]")
      .replace(/[\x00-\x1f]+/g, " ").trim();
  }
  error.message = message;
  return error;
}

function multipartBody(configuration, image, mime, kind) {
  // Bob's files+body adapter omitted ordinary fields on the live 1.22 host
  // even though its JS request object looked correct. Build the multipart
  // envelope as raw $data so the required configuration field is on the wire.
  var boundary = "----BobLlamaParseV2-" + Date.now().toString(16) + "-" +
    Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
  var head = $data.fromUTF8(
    "--" + boundary + "\r\n" +
    "Content-Disposition: form-data; name=\"configuration\"\r\n\r\n" +
    configuration + "\r\n" +
    "--" + boundary + "\r\n" +
    "Content-Disposition: form-data; name=\"file\"; filename=\"capture." + kind + "\"\r\n" +
    "Content-Type: " + mime + "\r\n\r\n"
  );
  var tail = $data.fromUTF8("\r\n--" + boundary + "--\r\n");
  head.appendData(image);
  head.appendData(tail);
  return { body: head, contentType: "multipart/form-data; boundary=" + boundary };
}

function run(ctx, c, query, meta) {
  var header = { Authorization: "Bearer " + c.key };
  var configuration = { tier: c.tier, version: "latest", disable_cache: !c.reuse };
  // Only trust an explicit source language. Bob's detectFrom can describe a
  // previous selection; forcing it in auto mode would bias mixed screenshots.
  if (query.from && query.from !== "auto") {
    var lang = query.from === "zh-Hans" ? "ch_sim" : query.from === "zh-Hant" ? "ch_tra" : query.from;
    configuration.processing_options = { ocr_parameters: { languages: lang === "en" ? [lang] : [lang, "en"] } };
  }
  if (meta.kind === "pdf") configuration.page_ranges = { max_pages: c.maxPages };
  var id, delay = 0.35;
  function poll() {
    ctx.request({ method: "GET", url: API + "/" + id + "?expand=items,markdown", header: header }, receive);
  }
  function receive(resp) {
    var error = ctx.error(resp);
    if (error) { ctx.done({ error: cloudError(error, resp, !id) }); return; }
    var data = resp.data, creating = !id, job = creating ? data : data && data.job;
    if (!job || typeof job.id !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(job.id) ||
        (!creating && job.id !== id)) throw new Error("LlamaParse 任务编号无效或不匹配。");
    id = job.id;
    if (job.status === "FAILED" || job.status === "CANCELLED")
      throw new Error(job.status === "FAILED" ? "LlamaParse 解析失败，请检查文件和可用额度。" : "LlamaParse 任务已取消。");
    if (job.status === "COMPLETED") {
      if (creating) poll(); // Creation returns job metadata only, even for a fast completion.
      else ctx.done({ result: result.build(parse(data), query) });
      return;
    }
    if (job.status !== "PENDING" && job.status !== "RUNNING") throw new Error("LlamaParse 任务状态无效。");
    ctx.schedule(delay, poll);
    delay = Math.min(2, delay * 1.5);
  }
  var multipart = multipartBody(JSON.stringify(configuration), query.image, meta.mime, meta.kind);
  // Submit exactly once. The shared deadline/cancellation bounds all later
  // reads, never a new upload. Raw $data avoids the host's broken mixed-form
  // serialization while retaining the image bytes without Base64 expansion.
  ctx.request({
    method: "POST", url: API + "/upload",
    header: { Authorization: header.Authorization, "Content-Type": multipart.contentType },
    body: multipart.body,
  }, receive);
}
module.exports = { run: run, parse: parse };
