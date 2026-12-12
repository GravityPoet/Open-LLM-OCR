var MAX_CHARACTERS = 1000000,
  MAX_LINES = 20000;
function text(value) {
  return typeof value === "string"
    ? normalizeTableMarkup(value).replace(/\r\n?/g, "\n")
    : "";
}
function stripTags(value) {
  return String(value || "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/?(?:p|div|section|article|thead|tbody|tfoot)\b[^<>]*>/gi, "\n")
    .replace(/<\/?(?:b|i|span|a|strong|em|sup|sub|code|small|u|s|colgroup|col)\b[^<>]*>/gi, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">");
}
// Only convert a complete grid. If the structure is ambiguous, keeping the
// literal source is preferable to silently throwing away unmatched words.
function htmlGrid(table) {
  var rows = [], cells, cellTag, start, match, cursor = 0;
  var tags = /<\/?(table|tr|td|th|caption)\b[^<>]*>/gi;
  while ((match = tags.exec(table))) {
    var name = match[1].toLowerCase(), close = match[0][1] === "/";
    if (!cellTag && stripTags(table.slice(cursor, match.index)).trim()) return null;
    cursor = tags.lastIndex;
    if (name === "table") {
      if (cells || cellTag || (close ? cursor !== table.length : match.index !== 0)) return null;
    } else if (name === "tr") {
      if (cellTag || (close ? !cells || !cells.length : cells)) return null;
      if (close) { rows.push(cells.join("\t")); cells = null; }
      else cells = [];
    } else {
      if (name === "caption" ? !!cells : !cells) return null;
      if (!close) {
        if (cellTag) return null;
        cellTag = name;
        start = cursor;
      } else {
        if (name !== cellTag) return null;
        var cell = stripTags(table.slice(start, match.index)).replace(/\s+/g, " ").trim();
        (cells || rows).push(cell);
        cellTag = null;
      }
    }
  }
  return rows.length && !cells && !cellTag ? rows.join("\n") : null;
}
function inlineTables(source) {
  var opening = /<table\b[^<>]*>/gi, closing = /<\/table\s*>/gi;
  var cursor = 0, converted = "", match;
  while ((match = opening.exec(source))) {
    closing.lastIndex = opening.lastIndex;
    if (!closing.exec(source)) break;
    var end = closing.lastIndex;
    opening.lastIndex = end;
    var prefix = source.slice(cursor, match.index);
    var table = source.slice(match.index, end);
    var rowPrefix = prefix.slice(prefix.lastIndexOf("\n") + 1);
    var grid = /^(?: {4}|\t)|`|["'=]\s*$/.test(rowPrefix) || table.indexOf("`") >= 0 ? null : htmlGrid(table);
    if (grid !== null && /^ {1,3}$/.test(rowPrefix)) prefix = prefix.slice(0, -rowPrefix.length);
    converted += prefix;
    if (grid === null) converted += table;
    else {
      if (converted && converted.slice(-1) !== "\n") converted += "\n";
      converted += grid;
      if (end < source.length && source[end] !== "\n") converted += "\n";
    }
    cursor = end;
  }
  return converted + source.slice(cursor);
}
function pipeCells(line) {
  if (!line || line.indexOf("|") < 0 || /^(?: {4}|\t)|`|\\\|/.test(line)) return [];
  return line.trim().replace(/^\||\|$/g, "").split("|").map(function (v) { return v.trim(); });
}
function separator(row, width) {
  var rule = pipeCells(row);
  return rule.length === width && rule.every(function (cell) { return /^:?-{3,}:?$/.test(cell); });
}
function normalizeTableMarkup(value, visual) {
  var source = String(value || "");
  if (!/<table\b|\|/i.test(source) && !(visual && /<br\s*\/?>/i.test(source))) return source;
  var output = [], prose = [], fence;
  function flush() {
    if (!prose.length) return;
    var rows = inlineTables(prose.join("\n")).split("\n");
    for (var i = 0; i < rows.length; i++) {
      var line = rows[i], header = pipeCells(line);
      if (header.length < 2 || !separator(rows[i + 1], header.length)) {
        // A repeated break between labels can be generated formatting. Avoid
        // rewriting lone HTML examples, quoted strings and indented code.
        if (visual && !/^(?: {4}|\t)|[`"'=]/.test(line) && /<br\s*\/?>/i.test(line)) {
          var labels = line.split(/<br\s*\/?>/i);
          if (labels.length >= 3 && labels[0].trim() && labels[labels.length - 1].trim()) line = labels.join("\n");
        }
        output.push(line);
        continue;
      }
      var bordered = /^\s*\|/.test(rows[i]);
      output.push(header.join("\t"));
      i++;
      while (i + 1 < rows.length && bordered === /^\s*\|/.test(rows[i + 1])) {
        var cells = pipeCells(rows[i + 1]);
        if (cells.length !== header.length || separator(rows[i + 2], cells.length)) break;
        if (!bordered && /^(?:\$ |> |cat |grep |find |ls |echo |printf |curl |sed |awk )/.test(rows[i + 1])) break;
        output.push(cells.join("\t"));
        i++;
      }
    }
    prose = [];
  }
  source.replace(/\r\n?/g, "\n").split("\n").forEach(function (line) {
    var token = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      if (token && token[1][0] === fence[0] && token[1].length >= fence.length && !token[2].trim()) fence = null;
    } else if (token) {
      flush();
      fence = token[1];
    } else { prose.push(line); return; }
    output.push(line);
  });
  flush();
  return output.join("\n");
}
function lines(value) {
  return text(value).split("\n").map(function (v) { return { text: v }; });
}
function documentLines(value, literal) {
  var source = typeof value === "string" ? value.replace(/\r\n?|[\u0085\u2028\u2029]/g, "\n") : "";
  if (source.length > MAX_CHARACTERS + MAX_LINES || source.split("\n", MAX_LINES + 1).length > MAX_LINES)
    throw new Error("识别结果过大，请分区域识别。");
  // The document has already been parsed with full fence/table context.
  // Never parse a literal code line a second time in build().
  var rows = (literal ? source : normalizeTableMarkup(source, true)).split("\n", MAX_LINES + 1);
  if (rows.length > MAX_LINES) throw new Error("识别结果过大，请分区域识别。");
  return rows.map(function (v) { return { text: v, plainText: true }; });
}
function textRows(value) {
  if (value && Array.isArray(value.texts)) return value.texts;
  if (!value || !Array.isArray(value.regionInfos)) return [];
  var rows = [];
  value.regionInfos.forEach(function (region) {
    (region && region.paragraphInfos || []).forEach(function (paragraph) {
      (paragraph && paragraph.texts || []).forEach(function (row) {
        if (row && typeof row.text === "string") rows.push(row);
      });
    });
  });
  return rows;
}
function box(polygon, width, height) {
  if (
    !Array.isArray(polygon) ||
    (polygon.length !== 4 && polygon.length !== 8) ||
    !(width > 0 && height > 0)
  )
    return undefined;
  var p =
    polygon.length === 8
      ? [
          { x: polygon[0], y: polygon[1] },
          { x: polygon[2], y: polygon[3] },
          { x: polygon[4], y: polygon[5] },
          { x: polygon[6], y: polygon[7] },
        ]
      : polygon.map(function (v) {
          return Array.isArray(v) ? { x: v[0], y: v[1] } : v;
        });
  if (
    p.some(function (v) {
      return (
        !v ||
        typeof v.x !== "number" ||
        typeof v.y !== "number" ||
        !isFinite(v.x) ||
        !isFinite(v.y)
      );
    })
  )
    return undefined;
  return {
    points: p.map(function (v) {
      return {
        x: Math.max(0, Math.min(1, v.x / width)),
        y: Math.max(0, Math.min(1, v.y / height)),
      };
    }),
  };
}
function rectangle(left, top, right, bottom, width, height) {
  if ([left, top, right, bottom, width, height].some(function (v) {
    return typeof v !== "number" || !isFinite(v);
  }) || width <= 0 || height <= 0 || left < 0 || top < 0 ||
      right <= left || bottom <= top || right > width || bottom > height)
    return undefined;
  return box([left, top, right, top, right, bottom, left, bottom], width, height);
}
function build(items, query) {
  if (!Array.isArray(items)) throw new Error("OCR 返回结构无效。");
  var count = 0,
    hasText = false;
  var cleaned = items.map(function (item) {
    var v = item && item.plainText === true
      ? (typeof item.text === "string" ? item.text.replace(/\r\n?/g, "\n") : "")
      : text(item && item.text);
    count += v.length;
    if (v.trim()) hasText = true;
    var t = { text: v };
    if (item && item.boundingBox) t.boundingBox = item.boundingBox;
    return t;
  });
  if (count > MAX_CHARACTERS || items.length > MAX_LINES)
    throw new Error("识别结果过大，已停止；请分区域识别，避免丢失正文。");
  if (!hasText) {
    var e = new Error("未识别到文字，请检查截图区域或换一张更清晰的图片。");
    e.serviceError = { type: "notFound", message: e.message };
    throw e;
  }
  var first = 0;
  while (first < cleaned.length && !cleaned[first].text.trim()) first++;
  if (first) cleaned = cleaned.slice(first);
  while (cleaned.length && !cleaned[cleaned.length - 1].text.trim())
    cleaned.pop();
  var result = { texts: cleaned };
  var from =
    query.from && query.from !== "auto" ? query.from : query.detectFrom;
  if (from && from !== "auto") result.from = from;
  return result;
}
function local(data, query) {
  var p = data;
  for (var i = 0; i < 4; i++) {
    if (!p || typeof p !== "object") break;
    if ((p.errorCode && p.errorCode !== 0) || (p.code && p.code !== 0))
      throw new Error(p.errorMsg || p.msg || "OCR 服务返回错误。");
    if (Array.isArray(p.ocrResults) || Array.isArray(p.ocr_results)) break;
    p = p.result || p.data;
  }
  var pages = p && (p.ocrResults || p.ocr_results);
  if (!Array.isArray(pages))
    throw new Error("本地 OCR 服务返回结构不符合预期。");
  var items = [];
  pages.forEach(function (page) {
    var v = page.prunedResult || page.pruned_result || page.res || page;
    var texts = v.rec_texts;
    var polygons = v.rec_polys || v.dt_polys;
    if (!Array.isArray(texts)) throw new Error("OCR 页缺少文本行。");
    texts.forEach(function (t, i) {
      if (typeof t !== "string") throw new Error("OCR 文本行格式无效。");
      var line = { text: t };
      var b =
        pages.length === 1 &&
        polygons &&
        box(polygons[i], query.pixelWidth, query.pixelHeight);
      if (b) line.boundingBox = b;
      items.push(line);
    });
  });
  return items;
}
module.exports = {
  lines: lines,
  documentLines: documentLines,
  textRows: textRows,
  box: box,
  rectangle: rectangle,
  build: build,
  local: local,
  normalizeTableMarkup: normalizeTableMarkup,
};
