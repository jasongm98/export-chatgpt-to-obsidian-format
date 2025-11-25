import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { getTranslator } from "./i18n.js";

// CONFIG defaults (overridable via env)
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ASSET_DIR = path.resolve(process.env.ASSET_DIR || "./data/2025-11-25_chatgpt");
const PROJECT_MAP = process.env.PROJECT_MAP || "./config/project_map.json";
const TEMPLATE_ROOT = path.resolve(__dirname, "../templates");
const OBSIDIAN_DIR = path.join(TEMPLATE_ROOT, "obsidian");
const t = getTranslator(process.env.LOCALE);

const loadConversations = rawJSON => {
  const data = JSON.parse(rawJSON);
  if (Array.isArray(data.conversations)) return data.conversations;
  if (Array.isArray(data)) return data;
  throw new Error(t("unexpectedFormat"));
};

const sanitize = (str = "") =>
  str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9-_ ]/g, "")
    .replace(/ +/g, "_")
    .substring(0, 60);

const loadProjectMap = () => {
  if (!fs.existsSync(PROJECT_MAP)) {
    console.warn(`⚠ ${t("projectMapMissing")}`);
    return { assignments: {}, projects: {} };
  }
  return JSON.parse(fs.readFileSync(PROJECT_MAP, "utf8"));
};

const cleanWeirdChars = (str = "") =>
  str
    .replace(/[\uE000-\uF8FF]/g, " ")
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+/g, " ")
    .trim();

const copyDir = (src, dest) => {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src)) {
    const srcPath = path.join(src, entry);
    const destPath = path.join(dest, entry);
    const stat = fs.statSync(srcPath);
    if (stat.isDirectory()) {
      copyDir(srcPath, destPath);
    } else if (stat.isFile()) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
};

// Asset resolution
let assetIndex = null;
const buildAssetIndex = () => {
  const map = new Map();
  if (!fs.existsSync(ASSET_DIR)) return map;
  for (const f of fs.readdirSync(ASSET_DIR)) {
    if (!f.startsWith("file_")) continue;
    const base = f.replace(/-sanitized.*$/, "").replace(/\.[^.]+$/, "");
    if (!map.has(base)) map.set(base, path.join(ASSET_DIR, f));
  }
  return map;
};

const resolveAssetFile = assetPointer => {
  if (!assetPointer) return null;
  if (!assetIndex) assetIndex = buildAssetIndex();
  const base = assetPointer
    .replace(/^sediment:\/\//, "")
    .replace(/-sanitized.*$/, "")
    .replace(/\.[^.]+$/, "");
  return assetIndex.get(base) || null;
};

// Part handling (includes image copying when chatFolder provided)
const partsToString = (parts, chatFolder) => {
  const formatPart = p => {
    if (typeof p === "string") return p;
    if (p && typeof p.text === "string") return p.text;
    if (p && typeof p === "object") {
      const ct = p.content_type || "attachment";
      if (ct === "image_asset_pointer") {
        const pointer = p.asset_pointer || "";
        const assetPath = resolveAssetFile(pointer);
        let targetPath = pointer;

        if (assetPath && chatFolder) {
          const destDir = path.join(chatFolder, "images");
          if (!fs.existsSync(destDir)) fs.mkdirSync(destDir, { recursive: true });
          const destPath = path.join(destDir, path.basename(assetPath));
          if (!fs.existsSync(destPath)) fs.copyFileSync(assetPath, destPath);
          targetPath = path.relative(chatFolder, destPath).replace(/\\/g, "/");
        } else if (assetPath) {
          targetPath = assetPath;
        } else {
          console.warn(`⚠ ${t("assetNotFound", { pointer })}`);
        }

        return targetPath ? `![${t("attachedImageLabel")}](${targetPath})` : t("attachedImageLabel");
      }
      return `[${t("attachmentLabel", { type: ct })}]`;
    }
    return "";
  };

  return (parts || []).map(formatPart).filter(Boolean).join("\n");
};

// References parsing
const TOKEN_REGEX = /\ue200[\s\S]*?\ue201/g;
const ENTITY_TYPES = new Set(["entity", "product_entity", "entity_metadata", "alt_text"]);

const normalizeUrl = url => {
  if (!url) return "";
  try {
    const u = new URL(url);
    u.searchParams.delete("utm_source");
    return u.toString().replace(/\?$/, "");
  } catch {
    return url.replace(/[?&]utm_source=chatgpt\.com/g, "").replace(/\?$/, "");
  }
};

const uniqueUrls = urls => {
  const out = [];
  const seen = new Set();
  for (const raw of urls || []) {
    if (!raw) continue;
    const norm = normalizeUrl(raw);
    if (seen.has(norm)) continue;
    seen.add(norm);
    out.push(norm);
  }
  return out;
};

const processContentWithReferences = (message, chatFolder) => {
  const rawText = partsToString(message.content?.parts, chatFolder);
  const refs = message.metadata?.content_references || [];
  if (!refs.length) return { text: cleanWeirdChars(rawText), footnotes: [] };

  const refMap = new Map();
  for (const r of refs) {
    if (!r.matched_text) continue;
    refMap.set(r.matched_text, r);
    const norm = r.matched_text.replace(/\u202f/g, " ");
    if (norm !== r.matched_text) refMap.set(norm, r);
  }

  const footnotes = [];

  const addFootnotes = urls => {
    const markers = [];
    uniqueUrls(urls).forEach(url => {
      const idx = footnotes.length + 1;
      footnotes.push(`[^${idx}]: ${url}`);
      markers.push(`[^${idx}]`);
    });
    return markers.join(" ");
  };

  const getRef = token =>
    refMap.get(token) ||
    refMap.get(token.replace(/\u202f/g, " ")) ||
    refMap.get(token.replace(/\s+/g, " "));

  const processed = rawText.replace(TOKEN_REGEX, match => {
    const ref = getRef(match);
    if (!ref) return "";

    if (ENTITY_TYPES.has(ref.type)) {
      const name = ref.alt || ref.prompt_text || ref.name || "Entidad";
      const url =
        (ref.safe_urls && ref.safe_urls[0]) ||
        (ref.items && ref.items[0]?.url) ||
        null;
      return url ? `[${name}](${url})` : name;
    }

    if (ref.type === "grouped_webpages") {
      const alt = ref.alt || ref.prompt_text || "Referencia";
      let urls = [];
      if (Array.isArray(ref.items) && ref.items.length > 0) {
        urls.push(ref.items[0].url);
        const support = ref.items[0].supporting_websites || [];
        urls = urls.concat(support.map(s => s.url));
      }
      if (Array.isArray(ref.safe_urls)) urls = urls.concat(ref.safe_urls);
      const markers = addFootnotes(urls);
      return `${alt}${markers ? " " + markers : ""}`;
    }

    if (ref.type === "sources_footnote") {
      const urls = (ref.sources || []).map(s => s.url);
      const markers = addFootnotes(urls);
      return markers || "";
    }

    let urls = [];
    if (Array.isArray(ref.safe_urls)) urls = urls.concat(ref.safe_urls);
    if (Array.isArray(ref.items)) urls = urls.concat(ref.items.map(i => i.url));
    const markers = addFootnotes(urls);
    return markers || "";
  });

  const cleaned = cleanWeirdChars(processed).replace(TOKEN_REGEX, "");
  return { text: cleaned, footnotes };
};

const getProjectAssignment = (chatId, projectMap) => {
  const entry = projectMap.assignments?.[chatId];
  if (entry && typeof entry === "object") {
    return {
      project: entry.project || null,
      subproject: entry.subproject || null,
      subsubproject: entry.subsubproject || null,
    };
  }
  if (typeof entry === "string") {
    return { project: entry || null, subproject: null, subsubproject: null };
  }
  return { project: null, subproject: null, subsubproject: null };
};

const ensureTemplates = outputDir => {
  // Changelog (only if absent)
  const changelogSrc = path.join(TEMPLATE_ROOT, "Changelog.md");
  const changelogDest = path.join(outputDir, "Changelog.md");
  if (fs.existsSync(changelogSrc) && !fs.existsSync(changelogDest)) {
    fs.copyFileSync(changelogSrc, changelogDest);
  }
};

const appendChangelog = (outputDir, { type, tag, prompts, chats }) => {
  const logPath = path.join(outputDir, "Changelog.md");
  if (!fs.existsSync(logPath)) ensureTemplates(outputDir);
  fs.appendFileSync(
    logPath,
    `| ${new Date().toISOString()} | ${type} | ${tag} | ${prompts} | ${chats} |\n`,
    "utf8"
  );
};

const prepareObsidianDefaults = outputDir => {
  const obsidianDest = path.join(outputDir, ".obsidian");
  fs.mkdirSync(obsidianDest, { recursive: true });

  // Copy full Obsidian template (includes minimal workspace.json in the template)
  copyDir(OBSIDIAN_DIR, obsidianDest);
};

export {
  sanitize,
  loadProjectMap,
  cleanWeirdChars,
  partsToString,
  processContentWithReferences,
  getProjectAssignment,
  resolveAssetFile,
  loadConversations,
  ensureTemplates,
  appendChangelog,
  prepareObsidianDefaults,
};
