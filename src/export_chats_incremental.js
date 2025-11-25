import fs from "fs";
import path from "path";
import {
  sanitize,
  loadProjectMap,
  getProjectAssignment,
  processContentWithReferences,
  loadConversations,
  appendChangelog,
} from "./lib/export_utils.js";
import { getTranslator } from "./lib/i18n.js";

// CONFIG (overridable via env)
const inputFile = process.env.CHAT_SOURCE || "./data/2025-11-25_chatgpt/conversations.json";
const outputDir = process.env.EXPORT_DIR || "./export/";
const projectMap = loadProjectMap();
const t = getTranslator(process.env.LOCALE);

// Helpers
const loadFrontmatter = md => {
  const match = md.match(/^---\s*([\s\S]*?)\s*---/);
  if (!match) return {};
  const yaml = match[1].trim();
  const obj = {};
  yaml.split("\n").forEach(line => {
    const m = line.match(/^([^:]+):\s*(.+)$/);
    if (!m) return;
    const key = m[1].trim();
    let val = m[2].trim();
    if (val.startsWith("[") && val.endsWith("]")) {
      try { obj[key] = JSON.parse(val); } catch { obj[key] = val; }
      return;
    }
    if (val.startsWith('"') && val.endsWith('"')) {
      obj[key] = val.slice(1, -1);
      return;
    }
    obj[key] = val;
  });
  return obj;
};

const ensureArray = x => {
  if (!x) return [];
  if (Array.isArray(x)) return x;
  return [x];
};

const walkMarkdownFiles = dir => {
  const files = [];
  if (!fs.existsSync(dir)) return files;
  for (const entry of fs.readdirSync(dir)) {
    const full = path.join(dir, entry);
    const stat = fs.statSync(full);
    if (stat.isDirectory()) {
      files.push(...walkMarkdownFiles(full));
    } else if (stat.isFile() && entry.endsWith(".md") && entry !== "Home.md") {
      files.push(full);
    }
  }
  return files;
};

// Load existing vault info
const existing = {};
const chatTitleHistory = {};
const chatTitleOriginal = {};
const chatTitleLatest = {};
const chatFolderById = {};
const promptUploadTag = {};

const scanVault = () => {
  const files = walkMarkdownFiles(outputDir);
  for (const file of files) {
    if (file.endsWith("index.md")) continue;
    const raw = fs.readFileSync(file, "utf8");
    const fm = loadFrontmatter(raw);
    if (!fm.chat_id || !fm.user_message_id) continue;
    const cid = fm.chat_id;
    const uid = fm.user_message_id;
    if (!existing[cid]) existing[cid] = {};
    existing[cid][uid] = true;
    chatFolderById[cid] = path.dirname(file);
    if (!promptUploadTag[cid]) promptUploadTag[cid] = {};
    if (fm.upload_tag) promptUploadTag[cid][uid] = fm.upload_tag;
    if (fm.chat_title_original) chatTitleOriginal[cid] = fm.chat_title_original;
    if (fm.chat_title_latest) chatTitleLatest[cid] = fm.chat_title_latest;
    const arr = ensureArray(fm.chat_title_history);
    if (!chatTitleHistory[cid]) chatTitleHistory[cid] = [];
    for (const t of arr) if (t && !chatTitleHistory[cid].includes(t)) chatTitleHistory[cid].push(t);
  }
};

scanVault();

// Upload tag calculation
const getUploadTag = () => {
  const today = new Date().toISOString().slice(0, 10);
  const prefix = `upload/${today}_v`;
  let maxV = 0;
  const files = walkMarkdownFiles(outputDir);
  for (const f of files) {
    const raw = fs.readFileSync(f, "utf8");
    const fm = loadFrontmatter(raw);
    if (fm.upload_tag && fm.upload_tag.startsWith(prefix)) {
      const v = parseInt(fm.upload_tag.replace(prefix, ""));
      if (!isNaN(v) && v > maxV) maxV = v;
    }
  }
  return `${prefix}${maxV + 1}`;
};

const uploadTag = getUploadTag();
const uploadTimestamp = new Date().toISOString();

// Load conversations
const raw = fs.readFileSync(inputFile, "utf8");
const conversations = loadConversations(raw);

let newPrompts = 0;
const chatsTouched = new Set();

for (const chat of conversations) {
  const chatId = chat.id;
  const assign = getProjectAssignment(chatId, projectMap);
  const projectName = assign.project || null;
  const subprojectName = assign.subproject;
  const subsubprojectName = assign.subsubproject;
  const projectSlug = projectName ? sanitize(projectName) : "unassigned";
  const subprojectSlug = subprojectName ? sanitize(subprojectName) : null;
  const subsubprojectSlug = subsubprojectName ? sanitize(subsubprojectName) : null;

  const latestTitle = chat.title || t("untitledChat");

  let chatFolder = chatFolderById[chatId];
  if (!chatFolder) {
    const folderName = sanitize(latestTitle);
    chatFolder = path.join(outputDir, projectSlug);
    if (subprojectSlug) chatFolder = path.join(chatFolder, subprojectSlug);
    if (subsubprojectSlug) chatFolder = path.join(chatFolder, subsubprojectSlug);
    chatFolder = path.join(chatFolder, folderName);
    fs.mkdirSync(chatFolder, { recursive: true });
    chatFolderById[chatId] = chatFolder;
    chatTitleOriginal[chatId] = latestTitle;
    chatTitleHistory[chatId] = [latestTitle];
    chatTitleLatest[chatId] = latestTitle;
  } else {
    if (!chatTitleHistory[chatId]) chatTitleHistory[chatId] = [];
    if (!chatTitleHistory[chatId].includes(latestTitle)) chatTitleHistory[chatId].push(latestTitle);
    chatTitleLatest[chatId] = latestTitle;
  }

  const messages = Object.values(chat.mapping)
    .filter(m => m.message && m.message.author && m.message.content)
    .sort((a, b) => (a.message.create_time || 0) - (b.message.create_time || 0))
    .map(m => ({
      id: m.id,
      role: m.message.author.role,
      timestamp: m.message.create_time ? new Date(m.message.create_time * 1000).toISOString() : null,
      processed: processContentWithReferences(m.message, chatFolder),
    }));

  const pairs = [];
  let lastUser = null;
  for (const msg of messages) {
    if (msg.role === "user") lastUser = msg;
    else if (msg.role === "assistant" && lastUser) {
      pairs.push({ user: lastUser, assistant: msg });
      lastUser = null;
    }
  }

  pairs.forEach((p, idx) => {
    const uid = p.user.id;
    if (existing[chatId]?.[uid]) return; // already exported

    const n = String(idx + 1).padStart(3, "0");
    const snippetBase = p.user.processed.text.split("\n").find(Boolean) || "";
    const snippet = sanitize(snippetBase.slice(0, 40)) || `prompt_${n}`;
    const fileName = `${n}_${snippet}.md`;
    const prevFile = idx > 0 ? `${String(idx).padStart(3, "0")}_${sanitize((pairs[idx - 1].user.processed.text.split("\n").find(Boolean) || "").slice(0, 40)) || `prompt_${String(idx).padStart(3, "0")}`}.md` : null;
    const nextFile = idx < pairs.length - 1 ? `${String(idx + 2).padStart(3, "0")}_${sanitize((pairs[idx + 1].user.processed.text.split("\n").find(Boolean) || "").slice(0, 40)) || `prompt_${String(idx + 2).padStart(3, "0")}`}.md` : null;

    const chat_title_original = chatTitleOriginal[chatId] || chat.title;
    const chat_title_latest = chatTitleLatest[chatId] || chat.title;
    const chat_title_history = chatTitleHistory[chatId] || [chat.title];

    const allFootnotes = [...p.user.processed.footnotes, ...p.assistant.processed.footnotes];

    const md = `---
title: "${snippet}"
chat_id: "${chatId}"
project: "${projectName || ""}"
subproject: "${subprojectName || ""}"
subsubproject: "${subsubprojectName || ""}"

chat_title_original: "${chat_title_original}"
chat_title_latest: "${chat_title_latest}"
chat_title_history: ${JSON.stringify(chat_title_history)}

prompt_index: ${idx + 1}

user_message_id: "${p.user.id}"
assistant_message_id: "${p.assistant.id}"

prompt_timestamp: "${p.user.timestamp}"
response_timestamp: "${p.assistant.timestamp}"

upload_timestamp: "${uploadTimestamp}"
upload_tag: "${uploadTag}"

tags:
  - chatgpt
  - ${uploadTag}
  - upload/incremental
${projectName ? `  - project/${sanitize(projectName)}` : ""}
${projectName && subprojectName ? `  - project/${sanitize(projectName)}/${sanitize(subprojectName)}` : ""}
${projectName && subprojectName && subsubprojectName ? `  - project/${sanitize(projectName)}/${sanitize(subprojectName)}/${sanitize(subsubprojectName)}` : ""}
---

# 🟦 ${t("promptHeading")}

${p.user.processed.text}

# 🟩 ${t("responseHeading")}

${p.assistant.processed.text}

${allFootnotes.length ? `\n## ${t("referencesHeading")}\n${allFootnotes.join("\n")}\n` : ""}

---

${prevFile ? `[[${prevFile}|⟵ ${t("previous")}]] | ` : ""}[[index|${t("backToIndex")}]]${nextFile ? ` | [[${nextFile}|${t("next")} ⟶]]` : ""}
`;

    fs.writeFileSync(path.join(chatFolder, fileName), md, "utf8");
    if (!existing[chatId]) existing[chatId] = {};
    existing[chatId][uid] = true;
    if (!promptUploadTag[chatId]) promptUploadTag[chatId] = {};
    promptUploadTag[chatId][uid] = uploadTag;
    newPrompts++;
    chatsTouched.add(chatId);
  });

  // Rebuild index.md with new pairs count
  const chat_title_original = chatTitleOriginal[chatId] || chat.title;

  const indexLines = pairs.map((p, idx) => {
    const n = String(idx + 1).padStart(3, "0");
    const snippetBase = p.user.processed.text.split("\n").find(Boolean) || "";
    const snippet = sanitize(snippetBase.slice(0, 40)) || `prompt_${n}`;
    const fileName = `${n}_${snippet}.md`;
    const tagForPrompt = promptUploadTag[chatId]?.[p.user.id] || uploadTag;
    return `- ${tagForPrompt} · [[${fileName}|${n} – ${snippet}]]`;
  }).join("\n");

  const indexMD = `---
chat_id: "${chatId}"
project: "${projectName || ""}"
subproject: "${subprojectName || ""}"
subsubproject: "${subsubprojectName || ""}"
tags:
  - chatgpt
${projectName ? `  - project/${sanitize(projectName)}` : ""}
${projectName && subprojectName ? `  - project/${sanitize(projectName)}/${sanitize(subprojectName)}` : ""}
${projectName && subprojectName && subsubprojectName ? `  - project/${sanitize(projectName)}/${sanitize(subprojectName)}/${sanitize(subsubprojectName)}` : ""}
  - ${sanitize(chat_title_original)}
---

# ${chat.title}

${t("projectLabel")}: **${projectName || "unassigned"}**
${subprojectName ? `${t("subprojectLabel")}: **${subprojectName}**` : ""}
${subsubprojectName ? `\n${t("subsubprojectLabel")}: **${subsubprojectName}**` : ""}

${t("totalPrompts")}: **${pairs.length}**

## ${t("messagesHeading")}

${indexLines}
`;

  const indexPath = path.join(chatFolder, "index.md");
  const prevIndex = fs.existsSync(indexPath) ? fs.readFileSync(indexPath, "utf8") : "";
  if (prevIndex.trim() !== indexMD.trim()) {
    fs.writeFileSync(indexPath, indexMD, "utf8");
  }
}

// Append update log for Obsidian
if (newPrompts > 0) {
  appendChangelog(outputDir, {
    type: "incremental",
    tag: uploadTag,
    prompts: newPrompts,
    chats: chatsTouched.size,
  });
}

console.log(`✔ ${t("exportDoneInc", { count: newPrompts })}`);
