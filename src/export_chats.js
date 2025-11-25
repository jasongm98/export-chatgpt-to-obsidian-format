import fs from "fs";
import path from "path";
import {
  sanitize,
  loadProjectMap,
  processContentWithReferences,
  getProjectAssignment,
  loadConversations,
  ensureTemplates,
  appendChangelog,
  prepareObsidianDefaults,
} from "./lib/export_utils.js";
import { getTranslator } from "./lib/i18n.js";

// CONFIG (puedes sobrescribir con variables de entorno)
const inputFile = process.env.CHAT_SOURCE || "./data/2025-11-25_chatgpt/conversations.json";
const outputDir = process.env.EXPORT_DIR || "./export/";
const uploadTagFull = "upload/INIT_v1";
const t = getTranslator(process.env.LOCALE);

if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true });

const raw = fs.readFileSync(inputFile, "utf8");
const conversations = loadConversations(raw);
const projectMap = loadProjectMap();

console.log(`✔ ${t("detectedChats")}:`, conversations.length);

let homeGroups = {};
const projectNodes = {};
const homePath = path.join(outputDir, "Home.md");
const relPath = (from, to) => path.relative(path.dirname(from), to).replace(/\\/g, "/");
let totalPrompts = 0;

for (const chat of conversations) {
  const chatId = chat.id;
  const title = sanitize(chat.title || t("untitledChat"));

  console.log(`- ${t("processingChat", { id: chatId, title })}`);

  const assignment = getProjectAssignment(chatId, projectMap);
  const projectName = assignment.project || null;
  const subprojectName = assignment.subproject;
  const subsubprojectName = assignment.subsubproject;
  const projectSlug = projectName ? sanitize(projectName) : "unassigned";
  const subprojectSlug = subprojectName ? sanitize(subprojectName) : null;
  const subsubprojectSlug = subsubprojectName ? sanitize(subsubprojectName) : null;

  let chatFolder = path.join(outputDir, projectSlug);
  if (subprojectSlug) chatFolder = path.join(chatFolder, subprojectSlug);
  if (subsubprojectSlug) chatFolder = path.join(chatFolder, subsubprojectSlug);
  chatFolder = path.join(chatFolder, title);

  if (!fs.existsSync(chatFolder)) fs.mkdirSync(chatFolder, { recursive: true });

  const projKey = projectName || "_unassigned_";
  const projPath = path.join(outputDir, projectSlug);
  if (!projectNodes[projKey]) {
    projectNodes[projKey] = { name: projectName || "_unassigned_", path: projPath, sub: {}, chats: [] };
  }

  let subNode = null;
  if (subprojectName) {
    if (!projectNodes[projKey].sub[subprojectName]) {
      const subPath = path.join(projPath, subprojectSlug);
      projectNodes[projKey].sub[subprojectName] = { name: subprojectName, path: subPath, sub: {}, chats: [] };
    }
    subNode = projectNodes[projKey].sub[subprojectName];
  }

  let subSubNode = null;
  if (subsubprojectName && subNode) {
    if (!subNode.sub[subsubprojectName]) {
      const subSubPath = path.join(subNode.path, subsubprojectSlug);
      subNode.sub[subsubprojectName] = { name: subsubprojectName, path: subSubPath, sub: {}, chats: [] };
    }
    subSubNode = subNode.sub[subsubprojectName];
  }

  const messages = Object.values(chat.mapping)
    .filter(m => m.message?.author && m.message?.content)
    .sort((a, b) => (a.message.create_time || 0) - (b.message.create_time || 0))
    .map(m => {
      const processed = processContentWithReferences(m.message, chatFolder);
      return {
        id: m.id,
        role: m.message.author.role,
        timestamp: m.message.create_time ? new Date(m.message.create_time * 1000).toISOString() : null,
        text: processed.text,
        footnotes: processed.footnotes,
        parts: m.message.content?.parts || [],
      };
    });

  const pairs = [];
  let lastUser = null;
  for (const msg of messages) {
    if (msg.role === "user") lastUser = msg;
    else if (msg.role === "assistant" && lastUser) {
      pairs.push({ user: lastUser, assistant: msg });
      lastUser = null;
    }
  }

  const subKey = subprojectName || "_default";
  const subSubKey = subsubprojectName || "_default";
  if (!homeGroups[projKey]) homeGroups[projKey] = {};
  if (!homeGroups[projKey][subKey]) homeGroups[projKey][subKey] = {};
  if (!homeGroups[projKey][subKey][subSubKey]) homeGroups[projKey][subKey][subSubKey] = [];
  const partsPath = [projectSlug, subprojectSlug, subsubprojectSlug, title].filter(Boolean);
  const folderPath = partsPath.length ? partsPath.join("/") : title;
  homeGroups[projKey][subKey][subSubKey].push({ title, chatTitle: chat.title, folderPath });
  totalPrompts += pairs.length;

  const chatIndexPath = path.join(chatFolder, "index.md");
  const relToProj = path.relative(projectNodes[projKey].path, chatIndexPath).replace(/\\/g, "/");
  projectNodes[projKey].chats.push({ title: chat.title, rel: relToProj });
  if (subNode) {
    const relToSub = path.relative(subNode.path, chatIndexPath).replace(/\\/g, "/");
    subNode.chats.push({ title: chat.title, rel: relToSub });
  }
  if (subSubNode) {
    const relToSubSub = path.relative(subSubNode.path, chatIndexPath).replace(/\\/g, "/");
    subSubNode.chats.push({ title: chat.title, rel: relToSubSub });
  }

  const chat_title_original = chat.title;
  const chat_title_history = [chat.title];
  const chat_title_latest = chat.title;

  const makeSnippet = (idx, userParts) => {
    const defaultBase = `${t("attachedImagePrefix")}${String(idx + 1).padStart(3, "0")}`;
    const parts = userParts || [];
    const stringPart = parts.find(p => typeof p === "string" && p.trim().length > 0);
    if (stringPart) return sanitize(stringPart.slice(0, 40)) || defaultBase;
    const objTextPart = parts.find(p => p && typeof p === "object" && typeof p.text === "string" && p.text.trim().length > 0);
    if (objTextPart) return sanitize(objTextPart.text.slice(0, 40)) || defaultBase;
    return defaultBase;
  };

  const projectTag = projectSlug;
  const subprojectTag = subprojectSlug;
  const subsubprojectTag = subsubprojectSlug;

  const tagLines = [
    "  - chatgpt",
    projectTag ? `  - project/${projectTag}` : null,
    projectTag && subprojectTag ? `  - project/${projectTag}/${subprojectTag}` : null,
    projectTag && subprojectTag && subsubprojectTag ? `  - project/${projectTag}/${subprojectTag}/${subsubprojectTag}` : null,
    `  - ${sanitize(chat_title_original)}`,
  ].filter(Boolean).join("\n");

  let indexMD = `---
chat_id: "${chatId}"
project: "${projectName}"
subproject: "${subprojectName || ""}"
subsubproject: "${subsubprojectName || ""}"
tags:
${tagLines}
---

# ${chat.title}

${t("projectLabel")}: **${projectName}**
${subprojectName ? `${t("subprojectLabel")}: **${subprojectName}**\n` : ""}
${subsubprojectName ? `${t("subsubprojectLabel")}: **${subsubprojectName}**\n` : ""}

${t("totalPrompts")}: **${pairs.length}**

## ${t("messagesHeading")}

`;

  // Precalcular nombres de archivo para poder enlazar anterior/siguiente
  const promptFiles = pairs.map((p, idx) => {
    const n = String(idx + 1).padStart(3, "0");
    const snippet = makeSnippet(idx, p.user.parts);
    const fileName = `${n}_${snippet}.md`;
    return { p, fileName, snippet, idx };
  });

  // Generar archivos de prompts
  promptFiles.forEach(({ p, fileName, snippet, idx }) => {
    indexMD += `- ${uploadTagFull} · [[${fileName}|${String(idx + 1).padStart(3, "0")} – ${snippet}]]\n`;

    const allFootnotes = [...p.user.footnotes, ...p.assistant.footnotes];
    const prevFile = promptFiles[idx - 1]?.fileName;
    const nextFile = promptFiles[idx + 1]?.fileName;

    const md = `---
title: "${snippet}"
chat_id: "${chatId}"
project: "${projectName}"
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

upload_timestamp: "${new Date().toISOString()}"
upload_tag: "upload/INIT_v1"

tags:
${[
  "  - chatgpt",
  projectTag ? `  - project/${projectTag}` : null,
  projectTag && subprojectTag ? `  - project/${projectTag}/${subprojectTag}` : null,
  projectTag && subprojectTag && subsubprojectTag ? `  - project/${projectTag}/${subprojectTag}/${subsubprojectTag}` : null,
  `  - ${sanitize(chat_title_original)}`,
  "  - upload/INIT_v1",
].filter(Boolean).join("\n")}
---

# 🟦 ${t("promptHeading")}

${p.user.text}

# 🟩 ${t("responseHeading")}

${p.assistant.text}

${
  allFootnotes.length
    ? `\n## ${t("referencesHeading")}\n${allFootnotes.join("\n")}\n`
    : ""
}

---

${prevFile ? `[[${prevFile}|⟵ ${t("previous")}]] | ` : ""}[[index|${t("backToIndex")}]]${nextFile ? ` | [[${nextFile}|${t("next")} ⟶]]` : ""}
`;

    fs.writeFileSync(path.join(chatFolder, fileName), md, "utf8");
  });

  fs.writeFileSync(path.join(chatFolder, "index.md"), indexMD, "utf8");
}

// Build Home.md grouped by project/subproject with indentation and links
let homeContent = `# 📚 ${t("homeTitle")}\n\n`;

const projectSort = (a, b) => {
  if (a === "_unassigned_" && b !== "_unassigned_") return 1;
  if (b === "_unassigned_" && a !== "_unassigned_") return -1;
  return (a || "").localeCompare(b || "");
};

const orderedProjects = Object.keys(homeGroups).sort(projectSort);

for (const projectName of orderedProjects) {
  const projNode = projectNodes[projectName];
  const projIndexPath = path.join(projNode.path, "index.md");
  const projLabel = projectName === "_unassigned_" ? "_unassigned_" : projectName;
  const projLink = `[[${relPath(homePath, projIndexPath)}|${projLabel}]]`;
  homeContent += `- **${projLink}**\n`;

  const subs = homeGroups[projectName];
  const subKeys = Object.keys(subs).sort((a, b) => (a || "").localeCompare(b || ""));

  for (const subKey of subKeys) {
    if (subKey === "_default") continue;
    const subNode = projNode?.sub?.[subKey];
    const subIndexPath = subNode ? path.join(subNode.path, "index.md") : null;
    const subLink = subIndexPath ? `[[${relPath(homePath, subIndexPath)}|${subKey}]]` : subKey;
    homeContent += `  - ${subLink}\n`;

    const subSubs = subs[subKey];
    const subSubKeys = Object.keys(subSubs).sort((a, b) => (a || "").localeCompare(b || ""));

    for (const subSubKey of subSubKeys) {
      if (subSubKey === "_default") continue;
      const subSubNode = subNode?.sub?.[subSubKey];
      const subSubIndexPath = subSubNode ? path.join(subSubNode.path, "index.md") : null;
      const subSubLink = subSubIndexPath ? `[[${relPath(homePath, subSubIndexPath)}|${subSubKey}]]` : subSubKey;
      homeContent += `    - ${subSubLink}\n`;
    }
  }

  homeContent += "\n";
}

// Write indexes per project/sub/subsub
function writeNodeIndex(node, options = {}) {
  const { level = "project", parentPath = null, projectName = "", subprojectName = "", subsubprojectName = "" } = options;
  const indexPath = path.join(node.path, "index.md");
  if (!fs.existsSync(node.path)) fs.mkdirSync(node.path, { recursive: true });

  const title = level === "project"
    ? (projectName || "Unassigned")
    : level === "subproject"
      ? `${projectName} / ${subprojectName}`
      : `${projectName} / ${subprojectName} / ${subsubprojectName}`;

  const links = [];
  links.push(`- [[${relPath(node.path, homePath)}|Home]]`);
  if (parentPath) links.push(`- [[${relPath(node.path, parentPath)}|Up]]`);

  const subEntries = [];
  const subKeys = Object.keys(node.sub).sort((a, b) => (a || "").localeCompare(b || ""));
  for (const sk of subKeys) {
    const child = node.sub[sk];
    const childLabel = child.name || sk;
    const childIndexRel = relPath(node.path, path.join(child.path, "index.md"));
    subEntries.push(`  - [[${childIndexRel}|${childLabel}]]`);

    // Recursion
    if (level === "project") {
      writeNodeIndex(child, {
        level: "subproject",
        parentPath: indexPath,
        projectName,
        subprojectName: childLabel
      });
    } else if (level === "subproject") {
      writeNodeIndex(child, {
        level: "subsubproject",
        parentPath: indexPath,
        projectName,
        subprojectName,
        subsubprojectName: childLabel
      });
    }
  }

  const chatLines = node.chats
    .sort((a, b) => a.title.localeCompare(b.title))
    .map(c => `- [[${c.rel}|${c.title}]]`);

  const frontmatter = `---
title: "${title}"
level: "${level}"
project: "${projectName || ""}"
subproject: "${subprojectName || ""}"
subsubproject: "${subsubprojectName || ""}"
---
`;

  let body = `# ${title}\n\n${links.join("\n")}\n\n`;
  if (subEntries.length) {
    body += `## ${t("subprojectsHeading")}\n` + subEntries.join("\n") + "\n\n";
  }
  if (chatLines.length) {
    body += "## Chats\n" + chatLines.join("\n") + "\n\n";
  }

  fs.writeFileSync(indexPath, frontmatter + "\n" + body, "utf8");
}

// Projects
const projKeysOrdered = Object.keys(projectNodes).sort((a, b) => {
  if (a === "_unassigned_" && b !== "_unassigned_") return 1;
  if (b === "_unassigned_" && a !== "_unassigned_") return -1;
  return (a || "").localeCompare(b || "");
});

for (const pk of projKeysOrdered) {
  const node = projectNodes[pk];
  const projName = pk === "_unassigned_" ? "" : node.name;
  writeNodeIndex(node, { level: "project", parentPath: null, projectName: projName });
}

// Guardar Home.md final
fs.writeFileSync(path.join(outputDir, "Home.md"), homeContent, "utf8");
// Prepare Obsidian config and minimal workspace with Home opened
prepareObsidianDefaults(outputDir);
ensureTemplates(outputDir);
appendChangelog(outputDir, { type: "full", tag: "upload/full", prompts: totalPrompts, chats: conversations.length });

console.log(`✔ ${t("exportDoneFull")}`);
