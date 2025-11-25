# export-chatgpt-to-obsidian-format

Herramientas para convertir el ZIP de export de ChatGPT en un vault de Obsidian, organizado por proyectos, con exportación completa/incremental, índices y tema/snippets incluidos.

> Localización disponible (EN/ES/FR). Ajusta `LOCALE=es` o elige el idioma en el CLI.

## Requisitos
- Node.js 18+ (ESM)
- `npm install` (incluye ESLint)

## Estructura
- `src/` scripts principales:
  - `export_chats.js` → export completo (archiva el anterior, regenera Home/índices y navegación prev/next).
  - `export_chats_incremental.js` → añade solo prompts nuevos; no archiva.
  - `projects_setup.js` → crea/actualiza `config/project_map.json`.
  - `inspect_chat*.js` → utilidades de inspección.
- `config/project_map.json` → asignación proyecto/sub/subsub (local, no versionado).
- `data/` → entrada (**solo ZIP original de ChatGPT**, con conversations.json y assets); `index.js` guía y renombra con fecha/slug.
- `export/` → salida Obsidian; `archive/` guarda exports completos previos.
- `src/templates/obsidian/` → tema, plugins y `workspace.json` mínimo (abre `Home.md`).
- `src/templates/Changelog.md` → plantilla de changelog (se copia si falta).

## Primer uso
1. Coloca el ZIP de ChatGPT en `./data/` o pasa la ruta cuando lo pida el menú.
2. `npm install`
3. `npm start` y selecciona:
   - ZIP de entrada (se descomprime en `data/` con timestamp)
   - Carpeta de export (por defecto `./export`)
   - Ruta a `config/project_map.json` (local). Si no existe, exporta en `unassigned`.

## Uso rápido
```bash
npm install
npm start              # menú interactivo
# o:
npm run export         # full
npm run export:inc     # incremental
```

Notas:
- Variables: `CHAT_SOURCE`, `EXPORT_DIR`, `PROJECT_MAP`, `ASSET_DIR`, `LOCALE`.
- Full: archiva export previo, copia `src/templates/obsidian` a `.obsidian`, regenera Home/índices.
- Incremental: no archiva, solo añade nuevos prompts, actualiza índice de chat si cambia, no toca `.obsidian`.
- Changelog se acumula en `export/Changelog.md` en full e incremental.

## Scripts y parámetros
- `npm run export` → full export. Opcionales: `CHAT_SOURCE`, `EXPORT_DIR`, `PROJECT_MAP`, `ASSET_DIR`, `LOCALE`.
- `npm run export:inc` → incremental (mismas vars; no archive, no copia `.obsidian`).
- `npm run projects` → genera/edita `config/project_map.json` (asignación proyecto/sub/subsub).
- `npm run inspect -- <chatId> [user_message_id] [assistant_message_id]` → muestra un chat o un par user/assistant.
- `npm start` → menú interactivo (ZIP entrada, export, project_map, acción).

## Idioma (i18n)
- Soportados: EN, ES, FR (fallback EN).
- Usa `LOCALE=es|fr` o elige en el CLI.
- Afecta a textos en markdown (secciones, navegación, índices) y prompts del CLI.

## Proyectos y asignaciones
- Usa `npm run projects` (opción 3 del menú) para editar `config/project_map.json`.
- El mapa es local y no se versiona; si falta, los chats van a `unassigned`.
- **Actualiza el mapa antes de cada incremental** para que los nuevos chat_id entren en sus proyectos y aparezcan en los índices.

## Lint
```bash
npm run lint
npm run lint:fix
```

## Ideas futuras
- Añadir un formulario web: subir ZIP de ChatGPT, elegir idioma y devolver ZIP listo para Obsidian.
- (Opcional) Exponer el procesador como API/CLI para integraciones o CI.
- Plantillas/tema configurables por idioma.

## Autor
Jason Gerard Gass Martinez
