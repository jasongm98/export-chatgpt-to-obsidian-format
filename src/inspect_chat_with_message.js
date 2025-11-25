import fs from "fs";
import { loadConversations } from "./lib/export_utils.js";
import { getTranslator } from "./lib/i18n.js";

const conversationsFile = process.env.CHAT_SOURCE || "./data/2025-11-25_chatgpt/conversations.json";
const t = getTranslator(process.env.LOCALE);

const [,, chatId, userMsgId, assistantMsgId] = process.argv;
if (!chatId) {
  console.log(t("usageInspectMsgOptional"));
  process.exit(1);
}

const raw = fs.readFileSync(conversationsFile, "utf8");
const conversations = loadConversations(raw);
const chat = conversations.find(c => c.id === chatId);

if (!chat) {
  console.error(`❌ ${t("chatNotFound")} ${chatId}`);
  process.exit(1);
}

const mapping = chat.mapping || {};
const findMessage = id => (mapping[id] ? mapping[id].message || null : null);

if (!userMsgId || !assistantMsgId) {
  console.log(JSON.stringify(chat, null, 2));
  process.exit(0);
}

const userMessage = findMessage(userMsgId);
const assistantMessage = findMessage(assistantMsgId);

console.log("\n=============================================");
console.log(`${t("chatIdLabel")}:`, chatId);
console.log("=============================================\n");

if (!userMessage) {
  console.error(`❌ ${t("userMsgNotFound")} ${userMsgId}`);
} else {
  console.log(`=== 🟦 ${t("userMessage")} ===\n`);
  console.log(JSON.stringify(userMessage, null, 2));
}

if (!assistantMessage) {
  console.error(`\n❌ ${t("assistantMsgNotFound")} ${assistantMsgId}`);
} else {
  console.log(`\n=== 🟩 ${t("assistantMessage")} ===\n`);
  console.log(JSON.stringify(assistantMessage, null, 2));
}

console.log("\n=============================================");
console.log(`✔ ${t("finished")}`);
console.log("=============================================\n");
