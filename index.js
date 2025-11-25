import fs from "fs";
import path from "path";
import { spawnSync } from "child_process";
import readline from "readline";
import { getTranslator } from "./src/lib/i18n.js";

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const ask = q => new Promise(res => rl.question(q, ans => res(ans.trim())));

let t = getTranslator("en");

const dataDir = "./data";
const timestampSlug = () => {
  const d = new Date();
  return d.toISOString().slice(0, 16).replace(/[:T]/g, "-");
};
const slugify = str =>
  (str || "input")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9-_]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 50);
const uniqueTargetDir = base => {
  const rootName = `${timestampSlug()}_${slugify(base)}`;
  let candidate = path.join(dataDir, rootName);
  let i = 1;
  while (fs.existsSync(candidate)) {
    candidate = path.join(dataDir, `${rootName}_${i++}`);
  }
  return candidate;
};

const ensureZipPath = async (promptText) => {
  const ans = await ask(promptText);
  const p = ans.trim();
  if (!p.endsWith(".zip")) {
    console.log(`❌ ${t("zipOnlyError")}`);
    return null;
  }
  return p;
};

const unzipIfNeeded = (entryPath) => {
  if (!entryPath.endsWith(".zip")) return entryPath;
  const base = path.basename(entryPath, ".zip");
  const dest = uniqueTargetDir(base);
  if (!fs.existsSync(dest)) fs.mkdirSync(dest, { recursive: true });
  console.log(`\n${t("unzipBegin", { entry: entryPath, dest })}`);
  const res = spawnSync("unzip", ["-o", entryPath, "-d", dest], { stdio: "inherit" });
  if (res.status !== 0) {
    console.error(`❌ ${t("unzipFail")}`);
    return entryPath;
  }
  return dest;
};

const chooseInputDir = async () => {
  if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

  const entries = fs.readdirSync(dataDir).filter(d => d.endsWith(".zip")).sort().reverse();
  if (!entries.length) {
    let manual = null;
    while (!manual) {
      manual = await ensureZipPath(t("inputZipPrompt"));
    }
    return unzipIfNeeded(manual);
  }

  entries.sort().reverse();
  console.log(`\n${t("entriesTitle")}`);
  entries.forEach((d, i) => console.log(` ${i + 1}) ${d}`));
  console.log(` 0) ${t("manualZipOption")}`);
  const choice = parseInt(await ask(`> ${t("selectionPrompt")}: `), 10);
  if (choice === 0) {
    let manual = null;
    while (!manual) {
      manual = await ensureZipPath(t("inputZipPromptShort"));
    }
    return unzipIfNeeded(manual);
  }
  const entry = entries[choice - 1];
  if (!entry) {
    console.log(t("invalidSelection"));
    return unzipIfNeeded(path.join(dataDir, entries[0]));
  }
  const fullPath = path.join(dataDir, entry);
  return unzipIfNeeded(fullPath);
};

const archiveExportDir = dir => {
  const absDir = path.resolve(dir);
  if (!fs.existsSync(absDir)) return;
  const entries = fs.readdirSync(absDir);
  if (!entries.length) return;
  const archiveRoot = path.resolve("./archive");
  if (!fs.existsSync(archiveRoot)) fs.mkdirSync(archiveRoot, { recursive: true });
  const base = path.basename(absDir);
  const stamp = timestampSlug();
  let dest = path.join(archiveRoot, `${base}_${stamp}`);
  let i = 1;
  while (fs.existsSync(dest)) dest = path.join(archiveRoot, `${base}_${stamp}_${i++}`);
  console.log(`\n${t("archiveNotice", { from: absDir, to: dest })}`);
  fs.renameSync(absDir, dest);
  fs.mkdirSync(absDir, { recursive: true });
};

const chooseAction = async () => {
  console.log(`\n${t("actionPrompt")}`);
  console.log(` 1) ${t("optionExportFull")}`);
  console.log(` 2) ${t("optionExportInc")}`);
  console.log(` 3) ${t("optionProjects")}`);
  console.log(` 4) ${t("optionInspect")}`);
  const n = parseInt(await ask(`> ${t("selectionPrompt")}: `), 10);
  if (n >= 1 && n <= 4) return n;
  console.log(t("invalidChoice"));
  return chooseAction();
};

const runScript = (scriptPath, args, env) => {
  const res = spawnSync("node", [scriptPath, ...args], { stdio: "inherit", env: { ...process.env, ...env } });
  if (res.error) {
    console.error(res.error);
  }

  if (res.status && res.status !== 0) {
    console.error(`Script ${scriptPath} exited with code ${res.status}`);
  }
};

const main = async () => {
  const localeInput = (await ask(t("localePrompt"))).toLowerCase();
  const locale = ["en", "es", "fr"].includes(localeInput) ? localeInput : "en";
  t = getTranslator(locale);

  const inputDir = await chooseInputDir();
  const exportDir = (await ask(t("exportFolderPrompt"))) || "./export";
  const projectMap = (await ask(t("projectMapPrompt"))) || "./config/project_map.json";

  const action = await chooseAction();

  const env = {
    CHAT_SOURCE: path.join(inputDir, "conversations.json"),
    ASSET_DIR: inputDir,
    EXPORT_DIR: exportDir,
    PROJECT_MAP: projectMap,
    LOCALE: locale,
  };

  if (action === 1) archiveExportDir(exportDir);

  switch (action) {
    case 1:
      runScript("./src/export_chats.js", [], env);
      break;
    case 2:
      runScript("./src/export_chats_incremental.js", [], env);
      break;
    case 3:
      runScript("./src/projects_setup.js", [], env);
      break;
    case 4: {
      const chatId = await ask(t("chatPrompt"));
      const userMsgId = await ask(t("userMsgPrompt"));
      const assistantMsgId = await ask(t("assistantMsgPrompt"));
      if (!chatId) break;
      const args = [chatId];
      if (userMsgId) args.push(userMsgId);
      if (assistantMsgId) args.push(assistantMsgId);
      runScript("./src/inspect_chat_with_message.js", args, env);
      break;
    }
    default:
      break;
  }

  rl.close();
};

main().catch(err => {
  console.error(err);
  rl.close();
  process.exit(1);
});
