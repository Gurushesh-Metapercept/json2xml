#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");

// Set your input JSON file path here
const INPUT_JSON_PATH = path.join(process.cwd(), "./titanic-parquet.json");

function escapeXml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function isPlainObject(value) {
  return Object.prototype.toString.call(value) === "[object Object]";
}

function toXml(value, tagName, indent) {
  const indentStr = indent || "";
  const nextIndent = indentStr + "  ";

  if (value === null || value === undefined) {
    return `${indentStr}<${tagName}/>`;
  }

  if (Array.isArray(value)) {
    return value.map((item) => toXml(item, tagName, indentStr)).join("\n");
  }

  switch (typeof value) {
    case "string":
    case "number":
    case "boolean":
      return `${indentStr}<${tagName}>${escapeXml(value)}</${tagName}>`;
    default:
      break;
  }

  if (isPlainObject(value)) {
    const entries = Object.entries(value);
    if (entries.length === 0) {
      return `${indentStr}<${tagName}/>`;
    }

    const inner = entries
      .map(([key, val]) => toXml(val, key, nextIndent))
      .join("\n");
    return `${indentStr}<${tagName}>\n${inner}\n${indentStr}</${tagName}>`;
  }

  return `${indentStr}<${tagName}>${escapeXml(String(value))}</${tagName}>`;
}

function convertJsonToXml(json, rootName, metadataXml) {
  const root = rootName || "root";
  const metaPart = metadataXml ? `${metadataXml}\n` : "";

  if (Array.isArray(json)) {
    const body = json.map((item) => toXml(item, "item", "  ")).join("\n");
    const inner = metaPart ? `${metaPart}${body}` : body;
    return `<${root}>\n${inner}\n</${root}>`;
  }
  if (isPlainObject(json)) {
    const body = Object.entries(json)
      .map(([key, val]) => toXml(val, key, "  "))
      .join("\n");
    const inner = metaPart ? `${metaPart}${body}` : body;
    return `<${root}>\n${inner}\n</${root}>`;
  }
  // Primitive: wrap with root and include metadata, then a value node
  const valueNode = toXml(json, "value", "  ");
  const inner = metaPart ? `${metaPart}${valueNode}` : valueNode;
  return `<${root}>\n${inner}\n</${root}>`;
}

function buildMetadataXml(meta) {
  // Determine if any metadata is provided
  const hasAny = Object.values(meta).some((v) => v !== null && v !== undefined);
  if (!hasAny) return "";

  const parts = [];
  if (meta.author) parts.push(toXml(meta.author, "author", "  "));
  if (meta.created_at) parts.push(toXml(meta.created_at, "created_at", "  "));
  if (meta.modified_at)
    parts.push(toXml(meta.modified_at, "modified_at", "  "));
  if (meta.source_uri) parts.push(toXml(meta.source_uri, "source_uri", "  "));
  if (meta.doc_type) parts.push(toXml(meta.doc_type, "doc_type", "  "));
  if (meta.schema) parts.push(toXml(meta.schema, "schema", "  "));
  if (meta.language) parts.push(toXml(meta.language, "language", "  "));
  if (meta.mime) parts.push(toXml(meta.mime, "mime", "  "));
  if (meta.checksum) {
    const attr = meta.checksum_algo
      ? ` algorithm="${escapeXml(meta.checksum_algo)}"`
      : "";
    parts.push(`  <checksum${attr}>${escapeXml(meta.checksum)}</checksum>`);
  }
  if (meta.simhash) parts.push(toXml(meta.simhash, "simhash", "  "));
  if (meta.tenant_id) parts.push(toXml(meta.tenant_id, "tenant_id", "  "));
  if (meta.rights) parts.push(toXml(meta.rights, "rights", "  "));
  if (meta.pii_flags && Array.isArray(meta.pii_flags) && meta.pii_flags.length > 0) {
    parts.push(toXml(meta.pii_flags, "pii_flag", "  "));
  }
  if (meta.is_latest !== undefined) parts.push(toXml(meta.is_latest, "is_latest", "  "));
  if (meta.tags && Array.isArray(meta.tags) && meta.tags.length > 0) {
    parts.push(toXml(meta.tags, "tag", "  "));
  }

  const inner = parts.join("\n");
  return `<metadata>\n${inner}\n</metadata>`;
}

function simpleMain() {
  try {
    const inputPath = INPUT_JSON_PATH;

    if (!fs.existsSync(inputPath)) {
      console.error(`File not found: ${inputPath}`);
      process.exitCode = 1;
      return;
    }

    const outPath = convertJsonFileToXml(inputPath, { root: "root" });
    console.log(`Wrote XML to ${outPath}`);
  } catch (err) {
    console.error("Conversion failed:", err.message);
    process.exitCode = 1;
  }
}

if (require.main === module) {
  simpleMain();
}

function detectLanguage(text) {
  const patterns = {
    en: /\b(the|and|or|but|in|on|at|to|for|of|with|by)\b/gi,
    es: /\b(el|la|los|las|y|o|pero|en|con|de|por|para)\b/gi,
    fr: /\b(le|la|les|et|ou|mais|dans|sur|avec|de|par|pour)\b/gi,
    de: /\b(der|die|das|und|oder|aber|in|auf|mit|von|durch|für)\b/gi
  };
  
  let maxCount = 0;
  let detectedLang = "en";
  
  for (const [lang, pattern] of Object.entries(patterns)) {
    const matches = text.match(pattern);
    const count = matches ? matches.length : 0;
    if (count > maxCount) {
      maxCount = count;
      detectedLang = lang;
    }
  }
  
  return detectedLang;
}

function extractTextFromJson(obj) {
  let text = "";
  if (typeof obj === "string") {
    text += obj + " ";
  } else if (Array.isArray(obj)) {
    obj.forEach(item => text += extractTextFromJson(item));
  } else if (isPlainObject(obj)) {
    Object.values(obj).forEach(val => text += extractTextFromJson(val));
  }
  return text;
}

function getDefaultMetadata() {
  const now = new Date().toISOString();
  return {
    author: "John Doe",
    created_at: now,
    modified_at: now,
    source_uri: "",
    doc_type: "pdf",
    schema: "CCM-1.0",
    language: "en",
    mime: "application/pdf",
    checksum: "",
    checksum_algo: "sha256",
    simhash: "",
    tenant_id: "tenant-001",
    rights: "internal",
    pii_flags: [],
    is_latest: true,
    tags: []
  };
}

function convertJsonFileToXml(inputPath, options) {
  const opts = options || {};
  const absoluteInput = path.resolve(inputPath);
  const raw = fs.readFileSync(absoluteInput, "utf8");
  const jsonData = JSON.parse(raw);

  const rootName = opts.root || "root";

  const defaults = getDefaultMetadata();
  const textContent = extractTextFromJson(jsonData);
  const detectedLang = detectLanguage(textContent);
  
  const meta = Object.assign({}, defaults, { language: detectedLang }, opts.metadata || {});
  const metadataXml = buildMetadataXml(meta);
  const xml = convertJsonToXml(jsonData, rootName, metadataXml);

  const outputPath =
    opts.outputPath || absoluteInput.replace(/\.[^.]+$/, "") + ".xml";
  fs.writeFileSync(outputPath, xml, "utf8");
  return outputPath;
}

module.exports = { convertJsonToXml, convertJsonFileToXml };
