import fs from "fs";
import readline from "readline";
import { loadConversations } from "./lib/export_utils.js";
import { getTranslator } from "./lib/i18n.js";

// ==== CONFIG ====
const conversationsFile = process.env.CHAT_SOURCE || "./data/2025-11-25_chatgpt/conversations.json";
const projectMapFile = "./config/project_map.json";
const t = getTranslator(process.env.LOCALE);

function ask(question) {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });
  return new Promise(resolve =>
    rl.question(question, ans => {
      rl.close();
      resolve(ans.trim());
    })
  );
}

function ensureProjectMap() {
  if (!fs.existsSync(projectMapFile)) {
    fs.writeFileSync(
      projectMapFile,
      JSON.stringify({ projects: {}, assignments: {} }, null, 2)
    );
  }
}

// Normalize project structure to support nested subprojects
function normalizeProjectMap(map) {
  const normalizeNode = node => {
    if (Array.isArray(node)) return { chats: node, subprojects: {} };
    return {
      chats: node?.chats || [],
      subprojects: Object.fromEntries(
        Object.entries(node?.subprojects || {}).map(([k, v]) => [k, normalizeNode(v)])
      )
    };
  };

  const normalized = { projects: {}, assignments: map.assignments || {} };
  for (const [proj, val] of Object.entries(map.projects || {})) {
    normalized.projects[proj] = normalizeNode(val);
  }
  return normalized;
}

function formatDate(epochSeconds) {
  if (!epochSeconds) return t("unknownDate");
  const d = new Date(epochSeconds * 1000);
  return d.toISOString().replace("T", " ").slice(0, 16);
}

const selectFromList = async (label, items, allowNew = false) => {
  if (items.length > 0) {
    console.log(`\n${label}:`);
    items.forEach((p, i) => console.log(` ${i + 1}) ${p}`));
  } else {
    console.log(`\n(${label}: ${t("noneOptionShort")})`);
  }
  if (allowNew) console.log(` n) ${t("createNewOption")}`);
  console.log(` 0) ${t("noneOptionShort")}\n`);

  const ans = await ask(`> ${t("selectionPrompt")}: `);
  if (ans.toLowerCase() === "n" && allowNew) {
    const name = await ask(`${t("newNamePrompt")}: `);
    return { create: name || null };
  }
  if (ans === "0" || ans === "") return { none: true };
  const idx = parseInt(ans);
  if (!isNaN(idx) && items[idx - 1]) return { value: items[idx - 1] };
  return { invalid: true };
};

async function main() {
  console.log(`\n=== ${t("projectSetupTitle")} ===\n`);

  ensureProjectMap();
  let projectMap = JSON.parse(fs.readFileSync(projectMapFile, "utf8"));
  projectMap = normalizeProjectMap(projectMap);

  // Step 1: Load existing projects
  const existingProjects = Object.keys(projectMap.projects);

  if (existingProjects.length > 0) {
    console.log(t("existingProjects"));
    existingProjects.forEach(p => console.log(" - " + p));
    console.log();
  } else {
    console.log(`${t("noProjects")}\n`);
  }

  // Step 2: Ask to add new projects
  const addMore = await ask(t("addProjectsQuestion"));

  if (addMore.toLowerCase().startsWith("y")) {
    console.log(`\n${t("newProjectsIntro")}\n`);

    while (true) {
      const p = await ask(t("newProjectPrompt"));
      if (!p) break;

      if (!projectMap.projects[p]) {
        projectMap.projects[p] = { chats: [], subprojects: {} };
        console.log(`✔ ${t("projectAdded", { name: p })}`);
      } else {
        console.log(t("projectExists"));
      }
    }
  }

  const projectList = Object.keys(projectMap.projects);

  if (projectList.length === 0) {
    console.log(`❌ ${t("noProjectsDefined")}`);
    process.exit(1);
  }

  // Step 3: Read conversations.json
  const raw = fs.readFileSync(conversationsFile, "utf8");
  const chats = loadConversations(raw);

  console.log(`\n✔ ${t("conversationsDetected")}: ${chats.length}\n`);

  // Step 4: Assign projects/subprojects/subsubprojects only to new chats
  let index = 1;
  for (const chat of chats) {
    const cid = chat.id;
    const title = chat.title || t("untitledChat");
    const date = formatDate(chat.create_time);

    // Skip if already assigned
    if (projectMap.assignments[cid]) {
      const asg = projectMap.assignments[cid];
      const parts = [];
      if (typeof asg === "string") parts.push(asg);
      else {
        parts.push(asg.project || "unassigned");
        if (asg.subproject) parts.push(asg.subproject);
        if (asg.subsubproject) parts.push(asg.subsubproject);
      }
      console.log(`✓ ${t("chatAlreadyAssigned", { title, path: parts.join(" / ") })}`);
      continue;
    }

    console.log("------------------------------------------------");
    console.log(t("chatNumber", { num: index }));
    console.log(`${t("titleLabel")}: ${title}`);
    console.log(`${t("createdAt")}: ${date}`);
    console.log(`${t("idLabel")}: ${cid}\n`);
    console.log(`${t("whichProject")}\n`);

    projectList.forEach((proj, i) => {
      console.log(` ${i + 1}) ${proj}`);
    });
    console.log(` 0) ${t("noneOption")}\n`);

    const num = parseInt(await ask(`> ${t("selectionPrompt")}: `));

    let selectedProject = null;
    if (num === 0) {
      selectedProject = null; // unassigned
      console.log(`→ ${t("noProjectSelected")}`);
    } else {
      selectedProject = projectList[num - 1];
      if (!selectedProject) {
        console.log(`❌ ${t("invalidChoice")}`);
        index++;
        continue;
      }
    }

    let selectedSub = null;
    let selectedSubSub = null;

    if (selectedProject) {
      // Subprojects level 1
      const subMap = projectMap.projects[selectedProject].subprojects || {};
      const subKeys = Object.keys(subMap);
      const subSel = await selectFromList(t("subprojectsAvailable"), subKeys, true);
      if (subSel.invalid) {
        console.log(`❌ ${t("invalidChoice")}`);
        index++;
        continue;
      }
      if (subSel.create) {
        selectedSub = subSel.create;
        subMap[selectedSub] = { chats: [], subprojects: {} };
      } else if (subSel.value) {
        selectedSub = subSel.value;
      }

      // Sub-subprojects level 2
      if (selectedSub) {
        const subSubMap = subMap[selectedSub].subprojects || {};
        const subSubKeys = Object.keys(subSubMap);
        const subSubSel = await selectFromList(t("subsubprojectsAvailable"), subSubKeys, true);
        if (subSubSel.invalid) {
          console.log(`❌ ${t("invalidChoice")}`);
          index++;
          continue;
        }
        if (subSubSel.create) {
          selectedSubSub = subSubSel.create;
          subSubMap[selectedSubSub] = { chats: [], subprojects: {} };
        } else if (subSubSel.value) {
          selectedSubSub = subSubSel.value;
        }
        projectMap.projects[selectedProject].subprojects[selectedSub].subprojects = subSubMap;
      }

      projectMap.projects[selectedProject].subprojects = subMap;
    }

    // Save assignment
    if (selectedProject) {
      projectMap.assignments[cid] = {
        project: selectedProject,
        subproject: selectedSub || null,
        subsubproject: selectedSubSub || null
      };
      projectMap.projects[selectedProject].chats.push(cid);
      if (selectedSub) {
        projectMap.projects[selectedProject].subprojects[selectedSub].chats.push(cid);
        if (selectedSubSub) {
          projectMap.projects[selectedProject].subprojects[selectedSub].subprojects[selectedSubSub].chats.push(cid);
        }
      }
      const pathParts = [selectedProject, selectedSub, selectedSubSub].filter(Boolean).join(" / ");
      console.log(`✔ ${t("assignedTo", { path: pathParts })}`);
    } else {
      projectMap.assignments[cid] = { project: "unassigned", subproject: null, subsubproject: null };
      console.log(`✔ ${t("assignedUnassigned")}`);
    }

    index++;
  }

  // Step 5: Save final JSON
  fs.writeFileSync(projectMapFile, JSON.stringify(projectMap, null, 2));

  console.log("\n============================");
  console.log(`✔ ${t("projectMapUpdated")}`);
  console.log("============================\n");
}

main();
