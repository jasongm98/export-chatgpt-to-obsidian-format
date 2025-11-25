# export-chatgpt-to-obsidian-format

Tools to turn the ChatGPT export ZIP into an Obsidian vault, organized by projects, with full/incremental exports, indexes, and bundled Obsidian themes/snippets.

> This project is localized (EN/ES/FR). Set `LOCALE=en|es|fr` (or choose it in the CLI) to change the UI/output language.

## Requirements

* Node.js 18+ (ESM)
* `npm install` (includes ESLint)

## Structure

* `src/` main scripts:

  * `export_chats.js` → full export. Archives the previous export, rebuilds the Home/projects/chat indexes, and prev/next navigation.
  * `export_chats_incremental.js` → adds only new prompts; no archiving.
  * `projects_setup.js` → create/update `config/project_map.json`.
  * `inspect_chat*.js` → inspection helpers.
* `config/project_map.json` → project/subproject/subsub assignments (local only; not versioned).
* `data/` → input (**ChatGPT ZIP only**, contains conversations.json + assets); `index.js` guides and renames the input with date/slug.
* `export/` → Obsidian output; `archive/` stores previous full exports.
* `src/templates/obsidian/` → theme, plugins, minimal `workspace.json` (opens `Home.md`).
* `src/templates/Changelog.md` → changelog template (copied if missing).

## First run

1. Drop the ChatGPT export ZIP (with `conversations.json` and assets) into `./data/`, or provide its path when prompted.
2. `npm install`
3. `npm start` and choose:

   * Input ZIP (unzipped under `data/` with timestamp)
   * Export folder (default `./export`)
   * `config/project_map.json` path (local). If missing, the export proceeds and chats land in `unassigned`.

## Quick use

```bash
npm install
npm start              # interactive menu
# or:
npm run export         # full
npm run export:inc     # incremental
```

Notes:

* Env overrides: `CHAT_SOURCE`, `EXPORT_DIR`, `PROJECT_MAP`, `ASSET_DIR`, `LOCALE`.
* Full: archives previous export, copies `src/templates/obsidian` into `.obsidian`, rebuilds Home/indexes.
* Incremental: no archive, adds new prompts, updates chat index if needed, and does **not** touch `.obsidian`.
* The changelog accumulates in `export/Changelog.md` for both full and incremental exports.

## Scripts & params

* `npm run export` → full export. Optional: `CHAT_SOURCE`, `EXPORT_DIR`, `PROJECT_MAP`, `ASSET_DIR`, `LOCALE`.
* `npm run export:inc` → incremental. Same vars; no archive, no `.obsidian` copy.
* `npm run projects` → generate/edit `config/project_map.json` (assign chats to project/sub/subsub).
* `npm run inspect -- <chatId> [user_message_id] [assistant_message_id]` → show a chat or a specific user/assistant pair.
* `npm start` → interactive menu (input ZIP, export dir, project map, action).

## i18n

* Supported: EN, ES, FR. Fallback: EN.
* Set `LOCALE=es|fr` or pick it in the CLI.
* Affects markdown headings/nav/index text and CLI prompts.

## Projects & assignments

* Use `npm run projects` (or menu option 3) to edit `config/project_map.json` if absent.
* The map is local and not versioned; if missing, chats go to `unassigned`.
* **Keep the map up to date before incremental exports**: any `chat_id` not in the map will go to `unassigned` and won’t appear under project/subproject indexes.
* Home, project, and subproject indexes (and frontmatter tags) use this map for navigation and filtering in Obsidian.

## Lint

```bash
npm run lint
npm run lint:fix
```

## Future ideas

* Add a small web form: upload a ChatGPT ZIP, choose locale, get back an Obsidian-ready ZIP.
* Optionally expose the processor as a CLI-usable API (for integrations/CI).
* Configurable templates/themes per locale.

## Author

Jason Gerard Gass Martinez
