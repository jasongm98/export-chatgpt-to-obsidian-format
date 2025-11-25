# export-chatgpt-to-obsidian-format

Outils pour convertir le ZIP d’export ChatGPT en vault Obsidian organisé par projets, avec export complet/incrémental, index, thème et snippets inclus.

> Localisation disponible (EN/ES/FR). Choisissez l’option dans le CLI ou réglez `LOCALE=fr`.

## Prérequis
- Node.js 18+ (ESM)
- `npm install` (inclut ESLint)

## Structure
- `src/` scripts principaux :
  - `export_chats.js` → export complet (archive l’ancien, régénère Home/index et navigation prev/next).
  - `export_chats_incremental.js` → ajoute seulement les nouveaux prompts ; pas d’archive.
  - `projects_setup.js` → crée/met à jour `config/project_map.json`.
  - `inspect_chat*.js` → outils d’inspection.
- `config/project_map.json` → affectations projet/sous/sous-sous (local, non versionné).
- `data/` → entrée (**ZIP ChatGPT uniquement**, avec conversations.json + assets) ; `index.js` guide et renomme avec date/slug.
- `export/` → sortie Obsidian ; `archive/` stocke les exports complets précédents.
- `src/templates/obsidian/` → thème, plugins, `workspace.json` minimal (ouvre `Home.md`).
- `src/templates/Changelog.md` → template de changelog (copié si absent).

## Première utilisation
1. Place le ZIP d’export ChatGPT dans `./data/` ou fournis son chemin via le menu.
2. `npm install`
3. `npm start` et choisis :
   - le ZIP d’entrée (décompressé dans `data/` avec timestamp)
   - le dossier d’export (par défaut `./export`)
   - le chemin `config/project_map.json` (local). S’il n’existe pas, les chats vont dans `unassigned`.

## Utilisation rapide
```bash
npm install
npm start              # menu interactif
# ou :
npm run export         # full
npm run export:inc     # incrémental
```

Notes :
- Vars : `CHAT_SOURCE`, `EXPORT_DIR`, `PROJECT_MAP`, `ASSET_DIR`, `LOCALE`.
- Full : archive l’export précédent, copie `src/templates/obsidian` dans `.obsidian`, régénère Home/index.
- Incrémental : pas d’archive, ajoute les nouveaux prompts, met à jour l’index du chat si besoin, ne touche pas `.obsidian`.
- Changelog accumulé dans `export/Changelog.md` en full et incrémental.

## Scripts & paramètres
- `npm run export` → export complet. Optionnels : `CHAT_SOURCE`, `EXPORT_DIR`, `PROJECT_MAP`, `ASSET_DIR`, `LOCALE`.
- `npm run export:inc` → incrémental (mêmes vars ; pas d’archive, pas de copie `.obsidian`).
- `npm run projects` → génère/édite `config/project_map.json` (affectation projet/sous/sous-sous).
- `npm run inspect -- <chatId> [user_message_id] [assistant_message_id]` → affiche un chat ou un couple user/assistant.
- `npm start` → menu interactif (ZIP entrée, export, project_map, action).

## i18n
- Support : EN, ES, FR (fallback EN).
- Utilise `LOCALE=es|fr` ou choisis dans le CLI.
- Affecte les textes des markdown (sections, navigation, index) et les prompts du CLI.

## Projets & affectations
- Utilise `npm run projects` (option 3) pour éditer `config/project_map.json`.
- Le map est local, non versionné ; s’il manque, les chats vont dans `unassigned`.
- **Mets à jour le map avant chaque incrémental** pour que les nouveaux chat_id apparaissent dans les projets et index.

## Lint
```bash
npm run lint
npm run lint:fix
```

## Idées futures
- Ajouter un petit formulaire web : téléverser le ZIP ChatGPT, choisir la langue et récupérer un ZIP prêt pour Obsidian.
- (Optionnel) Exposer le processeur comme API/CLI pour intégrations ou CI.
- Templates/thèmes configurables par langue.

## Auteur
Jason Gerard Gass Martinez
