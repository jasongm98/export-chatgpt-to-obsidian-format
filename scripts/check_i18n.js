#!/usr/bin/env node
import fs from "fs";
import path from "path";
import vm from "vm";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const I18N_PATH = path.join(ROOT, "src/lib/i18n.js");
const SHOULD_SORT = process.argv.includes("--sort") || process.argv.includes("-s");

const IGNORE_DIRS = new Set(["node_modules", ".git", "archive", "export", "not-to-version"]);
const KEY_REGEX = /\bt\(\s*['"]([^'"]+)['"]/g;

const loadDicts = () => {
  const raw = fs.readFileSync(I18N_PATH, "utf8");
  // Strip the export so DICTS is available in the VM context.
  const sanitized = raw.replace(/export\s+\{[^}]*\};?/g, "");
  const context = { process };
  vm.createContext(context);
  vm.runInContext(`${sanitized}\n;globalThis.DICTS = DICTS;`, context, { filename: "i18n.js" });
  if (!context.DICTS) throw new Error("DICTS not found in i18n.js");
  return context.DICTS;
};

const collectUsedKeys = () => {
  const files = [];
  const walk = dir => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (IGNORE_DIRS.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile() && entry.name.endsWith(".js")) {
        files.push(full);
      }
    }
  };
  walk(ROOT);

  const used = new Set();
  for (const file of files) {
    const text = fs.readFileSync(file, "utf8");
    let match;
    while ((match = KEY_REGEX.exec(text))) {
      used.add(match[1]);
    }
  }
  return used;
};

const sortDictKeys = dicts => {
  const sorted = {};
  for (const lang of Object.keys(dicts)) {
    sorted[lang] = {};
    for (const key of Object.keys(dicts[lang]).sort()) {
      sorted[lang][key] = dicts[lang][key];
    }
  }
  return sorted;
};

const serializeDicts = dicts => {
  const langOrder = Object.keys(dicts);
  const lines = ["const DICTS = {"];
  for (const lang of langOrder) {
    lines.push(`  ${lang}: {`);
    for (const key of Object.keys(dicts[lang])) {
      lines.push(`    ${key}: ${JSON.stringify(dicts[lang][key])},`);
    }
    lines.push("  },");
  }
  lines.push("};");
  return lines.join("\n");
};

const rewriteI18n = dicts => {
  const raw = fs.readFileSync(I18N_PATH, "utf8");
  const start = raw.indexOf("const DICTS");
  if (start === -1) throw new Error("Could not find DICTS definition");

  // Find end of DICTS block and its trailing semicolon.
  let braceDepth = 0;
  let end = -1;
  for (let i = raw.indexOf("{", start); i < raw.length; i++) {
    const ch = raw[i];
    if (ch === "{") braceDepth++;
    else if (ch === "}") {
      braceDepth--;
      if (braceDepth === 0) {
        end = i;
        break;
      }
    }
  }
  if (end === -1) throw new Error("Could not find end of DICTS block");

  const semicolon = raw.indexOf(";", end);
  if (semicolon === -1) throw new Error("Could not find semicolon after DICTS block");

  const before = raw.slice(0, start);
  const after = raw.slice(semicolon + 1);
  const next = `${before}${serializeDicts(dicts)}${after}`;

  fs.writeFileSync(I18N_PATH, next, "utf8");
};

const printList = (label, list) => {
  if (!list.length) {
    console.log(`${label}: none`);
    return;
  }
  console.log(`${label} (${list.length}):`);
  list.forEach(k => console.log(` - ${k}`));
};

const main = () => {
  const dicts = loadDicts();
  const baseKeys = new Set(Object.keys(dicts.en || {}));
  if (!baseKeys.size) {
    throw new Error("No base keys found under DICTS.en");
  }

  const usedKeys = collectUsedKeys();
  const missingInDicts = [...usedKeys].filter(k => !baseKeys.has(k)).sort();
  const unusedKeys = [...baseKeys].filter(k => !usedKeys.has(k)).sort();

  console.log("=== Translation check ===");
  printList("Missing in dictionaries", missingInDicts);
  printList("Unused dictionary keys", unusedKeys);

  for (const [lang, entries] of Object.entries(dicts)) {
    const keys = new Set(Object.keys(entries));
    const missing = [...baseKeys].filter(k => !keys.has(k)).sort();
    printList(`Missing in ${lang}`, missing);
  }

  if (SHOULD_SORT) {
    const sorted = sortDictKeys(dicts);
    rewriteI18n(sorted);
    console.log(`\nKeys sorted alphabetically and written to ${I18N_PATH}`);
  }
};

main();
