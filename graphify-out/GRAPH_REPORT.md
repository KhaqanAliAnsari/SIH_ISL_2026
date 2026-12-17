# Graph Report - SIH_ISL_2026  (2026-12-17)

## Corpus Check
- 80 files · ~153,639 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 329 file(s) not represented in the graph (top: .npy 300, .xml 10, (none) 4)
- WARNING: 329 of 438 files seen (75%) have no supported extractor and are missing from this graph entirely. It may look complete while representing only part of the codebase.

## Summary
- 1309 nodes · 1911 edges · 93 communities (45 shown, 48 thin omitted)
- Extraction: 95% EXTRACTED · 5% INFERRED · 0% AMBIGUOUS · INFERRED: 89 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `1252e206`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- EmscriptenEH
- EmscriptenEH
- readdir
- readdir
- mem0-memory/package.json
- update_config.cjs
- vision_wasm_internal.js
- App.tsx
- index.ts
- vision_wasm_nosimd_internal.js
- extract_holistic_features
- SIH ISL 2026 — Performance Overhaul: Needs To Be Done
- compilerOptions
- SIH 2026 - Master Q&A & Architectural Deep Dive
- ModuleFactory
- dependencies
- VideoPanel.tsx
- vision_wasm_module_internal.js
- abort
- package.json
- dtwWorker.ts
- abort
- ExceptionInfo
- scripts
- SignKYC — Bank Official Console
- ExceptionInfo
- bundle-models.mjs
- Obsidian Flavored Markdown Skill
- Common Workflows
- ExampleInstrumentedTest.java
- abort
- abort
- createWasm
- vercel.json
- MainActivity.java
- makeEntry
- instantiateArrayBuffer
- makeEntry
- makeEntry
- FastDTW
- 106-dim Feature Vector
- ISL DTW README
- MediaPipe Holistic
- Customer Side Modal
- ref_path
- init
- run
- makeBlendState
- makeVertexAttributes
- run
- makeBlendState
- makeVertexAttributes
- init
- run
- makeBlendState
- makeVertexAttributes
- getFullscreenElement
- makeColorAttachments
- makeColorAttachments
- getFullscreenElement
- makeColorAttachments
- syncfs
- syncfs
- @capacitor/cli
- convertReturnValue
- custom_emscripten_dbgn
- ExitStatus
- fromWireType
- makeDepthStencilState
- registerType
- convertReturnValue
- custom_emscripten_dbgn
- doCallback
- fullscreenChange
- makeDepthStencilState
- registerType
- convertReturnValue
- custom_emscripten_dbgn
- ExitStatus
- fromWireType
- makeDepthStencilState
- registerType
- build-apk.sh

## God Nodes (most connected - your core abstractions)
1. `ModuleFactory()` - 125 edges
2. `App()` - 25 edges
3. `VideoPanel()` - 23 edges
4. `react` - 20 edges
5. `quick-liquid` - 19 edges
6. `LiquidModal()` - 17 edges
7. `lucide-react` - 17 edges
8. `GeminiKeyPool` - 16 edges
9. `compilerOptions` - 16 edges
10. `ExceptionInfo` - 13 edges

## Surprising Connections (you probably didn't know these)
- `Q: Free tier APIs fail all the time during live demos. How did you handle Gemini rate limits (429s)?` --references--> `GeminiKeyPool`  [INFERRED]
  Q&A.md → api/geminiPool.ts
- `D2. Parallel model + template loading` --references--> `toggleWebcam()`  [INFERRED]
  needsTOBedone.md → src/components/VideoPanel.tsx
- `Obsidian CLI Skill` --conceptually_related_to--> `Obsidian Flavored Markdown Skill`  [INFERRED]
  .agents/skills/obsidian-cli/SKILL.md → .agents/skills/obsidian-markdown/SKILL.md
- `App()` --calls--> `VideoPanel()`  [EXTRACTED]
  src/App.tsx → src/components/VideoPanel.tsx
- `TemplateRecorderModal()` --calls--> `LiquidModal()`  [EXTRACTED]
  src/components/TemplateRecorderModal.tsx → src/components/LiquidModal.tsx

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **AI Recognition Pipeline** — readme_videopanel, needtodone_sentenceengine, needtodone_gemini_api [EXTRACTED 0.90]
- **Obsidian Ecosystem Skills** — agents_skills_json_canvas_skill, agents_skills_obsidian_cli_skill, agents_skills_obsidian_markdown_skill [EXTRACTED 0.90]
- **KYC Workflow Loop** — readme_videopanel, readme_aiassistpanel, readme_kycprogressstrip, needtodone_auditmodal [EXTRACTED 0.95]

## Communities (93 total, 48 thin omitted)

### Community 4 - "mem0-memory/package.json"
Cohesion: 0.19
Nodes (12): dependencies, dotenv@^17.4.2, mem0ai@^3.1.6, @modelcontextprotocol/sdk@^1.4.1, description, dotenv, mem0ai, main (+4 more)

### Community 5 - "update_config.cjs"
Cohesion: 0.29
Nodes (5): config, configPath, fs, os, path

### Community 20 - "App.tsx"
Cohesion: 0.05
Nodes (70): lucide-react, quick-liquid, react, App(), handleSelectDemoState(), handleTriggerLiveness(), AppView, AIAssistPanel() (+62 more)

### Community 23 - "index.ts"
Cohesion: 0.13
Nodes (11): buildPhraseCacheKey(), CacheEntry, geminiPool, GenerateOptions, KeyState, app, TEMPLATES_DIR, express@^4.21.2 (+3 more)

### Community 28 - "extract_holistic_features"
Cohesion: 0.12
Nodes (15): compute_dtw_distance(), load_templates(), run_pipeline(), draw_overlay(), main(), draw_overlay(), main(), parse_args() (+7 more)

### Community 41 - "SIH ISL 2026 — Performance Overhaul: Needs To Be Done"
Cohesion: 0.08
Nodes (24): A1. Fix camera resolution in browser/web mode, A2. Switch to `pose_landmarker_lite` everywhere, A3. Decouple pose detection rate from hand detection rate, A4. Remove 20% debug log sampling in dtwWorker, ✅ Already Done (Do NOT Touch), B1. Create `src/lib/visionWorker.ts`, B2. Create `src/lib/visionEngine.ts`, B3. Modify `src/lib/holisticLandmarker.ts` (+16 more)

### Community 42 - "compilerOptions"
Cohesion: 0.12
Nodes (16): compilerOptions, allowImportingTsExtensions, allowJs, experimentalDecorators, isolatedModules, jsx, lib, module (+8 more)

### Community 45 - "SIH 2026 - Master Q&A & Architectural Deep Dive"
Cohesion: 0.06
Nodes (24): GeminiKeyPool, LRUCache, 1. The Machine Learning Models & Tech Stack, 2. System Architecture & The "Graphify" View, 3. The Sentence State Machine (`sentenceEngine.ts`), 4. The DTW Engine & Computer Vision, 5. The 4-Tier API Resilience Strategy (`geminiPool.ts`), 6. Security & RBI Compliance (V-CIP) (+16 more)

### Community 48 - "dependencies"
Cohesion: 0.08
Nodes (26): dependencies, @capacitor/android@^8.5.0, @capacitor/camera@^8.2.3, @capacitor/core@^8.5.0, @capacitor/haptics@^8.0.2, @capacitor/splash-screen@^8.0.2, @capacitor/status-bar@^8.0.3, dotenv@^17.2.3 (+18 more)

### Community 61 - "VideoPanel.tsx"
Cohesion: 0.06
Nodes (58): @capacitor/core, @mediapipe/tasks-vision, LiquidPopoverPanel(), LiquidPopoverPanelProps, resampleRecordedFrames(), TemplateRecorderModal(), handleStart(), saveTemplate() (+50 more)

### Community 66 - "abort"
Cohesion: 0.18
Nodes (12): assignWasmExports(), createWasm(), receiveInstance(), receiveInstantiationResult(), findWasmBinary(), getBinarySync(), getWasmBinary(), getWasmImports() (+4 more)

### Community 67 - "package.json"
Cohesion: 0.14
Nodes (19): devDependencies, autoprefixer@^10.4.21, esbuild@^0.25.0, tailwindcss@^4.1.14, tsx@^4.21.0, @types/express@^4.17.21, @types/node@^22.14.0, typescript@~5.8.2 (+11 more)

### Community 74 - "dtwWorker.ts"
Cohesion: 0.07
Nodes (47): BufferedFrame, buildResampledWindow(), createEmptyCanonical(), dtwCurrRow, dtwDistance(), dtwPrevRow, fetchTemplateBuffer(), fillSnapshot() (+39 more)

### Community 75 - "abort"
Cohesion: 0.18
Nodes (12): assignWasmExports(), createWasm(), receiveInstance(), receiveInstantiationResult(), findWasmBinary(), getBinarySync(), getWasmBinary(), getWasmImports() (+4 more)

### Community 82 - "scripts"
Cohesion: 0.17
Nodes (12): scripts, apk:debug, apk:release, build, build:web, bundle-models, cap:open, cap:sync (+4 more)

### Community 85 - "SignKYC — Bank Official Console"
Cohesion: 0.22
Nodes (10): Audit Modal, Gemini API, Sentence Engine, Supabase, AI Assist Panel, Indian Sign Language (ISL), KYC Progress Strip, SignKYC — Bank Official Console (+2 more)

### Community 90 - "bundle-models.mjs"
Cohesion: 0.13
Nodes (13): __dirname, MEMORY_FILE, server, transport, __dirname, downloadFile(), ensureDir(), main() (+5 more)

### Community 94 - "Obsidian Flavored Markdown Skill"
Cohesion: 0.25
Nodes (7): JSON Canvas Examples, JSON Canvas Skill, Obsidian CLI Skill, Callouts Reference, Embeds Reference, Properties Reference, Obsidian Flavored Markdown Skill

### Community 102 - "Common Workflows"
Cohesion: 0.18
Nodes (10): 1. Repository Inspection, 2. Branch & Workspace Management, 3. Staging and Committing, 4. Handling Stashes and Work in Progress, 5. Syncing and Rebasing, 6. Conflict Resolution Protocol, Common Workflows, Core Guidelines (+2 more)

### Community 111 - "abort"
Cohesion: 0.20
Nodes (7): abort(), assert(), createLazyFile(), stream_ops, forceLoadFile(), getMouseWheelDelta(), readFile()

### Community 113 - "abort"
Cohesion: 0.20
Nodes (7): abort(), assert(), createLazyFile(), stream_ops, forceLoadFile(), getMouseWheelDelta(), readFile()

### Community 114 - "createWasm"
Cohesion: 0.29
Nodes (8): assignWasmExports(), createWasm(), receiveInstance(), receiveInstantiationResult(), findWasmBinary(), getWasmImports(), locateFile(), updateMemoryViews()

### Community 126 - "vercel.json"
Cohesion: 0.29
Nodes (6): includeFiles, functions, api/**/*.ts, headers, rewrites, version

### Community 129 - "makeEntry"
Cohesion: 0.33
Nodes (6): makeBufferEntry(), makeEntries(), makeEntry(), makeSamplerEntry(), makeStorageTextureEntry(), makeTextureEntry()

### Community 131 - "instantiateArrayBuffer"
Cohesion: 0.33
Nodes (6): abort(), assert(), getBinarySync(), getWasmBinary(), instantiateArrayBuffer(), instantiateAsync()

### Community 133 - "makeEntry"
Cohesion: 0.33
Nodes (6): makeBufferEntry(), makeEntries(), makeEntry(), makeSamplerEntry(), makeStorageTextureEntry(), makeTextureEntry()

### Community 135 - "makeEntry"
Cohesion: 0.33
Nodes (6): makeBufferEntry(), makeEntries(), makeEntry(), makeSamplerEntry(), makeStorageTextureEntry(), makeTextureEntry()

### Community 172 - "ref_path"
Cohesion: 0.25
Nodes (6): @tailwindcss/vite@^4.1.14, vite@^6.2.3, @vitejs/plugin-react@^5.0.4, @tailwindcss/vite, vite, @vitejs/plugin-react

### Community 177 - "run"
Cohesion: 0.40
Nodes (5): initRuntime(), postRun(), preRun(), run(), doRun()

### Community 179 - "makeBlendState"
Cohesion: 0.40
Nodes (5): makeBlendComponent(), makeBlendState(), makeColorState(), makeColorStates(), makeFragmentState()

### Community 180 - "makeVertexAttributes"
Cohesion: 0.40
Nodes (5): makeVertexAttribute(), makeVertexAttributes(), makeVertexBuffer(), makeVertexBuffers(), makeVertexState()

### Community 212 - "run"
Cohesion: 0.40
Nodes (5): initRuntime(), postRun(), preRun(), run(), doRun()

### Community 233 - "makeBlendState"
Cohesion: 0.40
Nodes (5): makeBlendComponent(), makeBlendState(), makeColorState(), makeColorStates(), makeFragmentState()

### Community 245 - "makeVertexAttributes"
Cohesion: 0.40
Nodes (5): makeVertexAttribute(), makeVertexAttributes(), makeVertexBuffer(), makeVertexBuffers(), makeVertexState()

### Community 247 - "run"
Cohesion: 0.40
Nodes (5): initRuntime(), postRun(), preRun(), run(), doRun()

### Community 248 - "makeBlendState"
Cohesion: 0.40
Nodes (5): makeBlendComponent(), makeBlendState(), makeColorState(), makeColorStates(), makeFragmentState()

### Community 249 - "makeVertexAttributes"
Cohesion: 0.40
Nodes (5): makeVertexAttribute(), makeVertexAttributes(), makeVertexBuffer(), makeVertexBuffers(), makeVertexState()

### Community 251 - "getFullscreenElement"
Cohesion: 0.50
Nodes (4): getFullscreenElement(), requestFullscreen(), fullscreenChange(), updateCanvasDimensions()

### Community 253 - "makeColorAttachments"
Cohesion: 0.50
Nodes (4): makeColorAttachment(), makeColorAttachments(), makeDepthStencilAttachment(), makeRenderPassDescriptor()

### Community 254 - "makeColorAttachments"
Cohesion: 0.50
Nodes (4): makeColorAttachment(), makeColorAttachments(), makeDepthStencilAttachment(), makeRenderPassDescriptor()

### Community 255 - "getFullscreenElement"
Cohesion: 0.50
Nodes (4): getFullscreenElement(), requestFullscreen(), fullscreenChange(), updateCanvasDimensions()

### Community 257 - "makeColorAttachments"
Cohesion: 0.50
Nodes (4): makeColorAttachment(), makeColorAttachments(), makeDepthStencilAttachment(), makeRenderPassDescriptor()

### Community 260 - "syncfs"
Cohesion: 1.00
Nodes (3): syncfs(), doCallback(), done()

### Community 262 - "syncfs"
Cohesion: 1.00
Nodes (3): syncfs(), doCallback(), done()

### Community 265 - "@capacitor/cli"
Cohesion: 0.50
Nodes (3): config, @capacitor/cli@^8.5.0, @capacitor/cli

## Knowledge Gaps
- **19 isolated node(s):** `RFC-2279`, `RFC-3629`, `RFC-2279`, `RFC-3629`, `RFC-2279` (+14 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 752 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **48 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `LRUCache` connect `SIH 2026 - Master Q&A & Architectural Deep Dive` to `index.ts`?**
  _High betweenness centrality (0.366) - this node is a cross-community bridge._
- **Are the 62 inferred relationships involving `ModuleFactory()` (e.g. with `__asyncjs__mediapipe_map_buffer_jspi()` and `BeginGlQueryTiming()`) actually correct?**
  _`ModuleFactory()` has 62 INFERRED edges - model-reasoned connections that need verification._
- **What connects `RFC-2279`, `RFC-3629`, `RFC-2279` to the rest of the system?**
  _19 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `vision_wasm_internal.js` be split into smaller, more focused modules?**
  _Cohesion score 0.009389671361502348 - nodes in this community are weakly interconnected._
- **Why does `@google/genai` connect `index.ts` to `package.json`?**
  _High betweenness centrality (0.293) - this node is a cross-community bridge._
- **Should `App.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.05319355464958261 - nodes in this community are weakly interconnected._
- **Why does `ModuleFactory()` connect `ModuleFactory` to `instantiateArrayBuffer`, `makeEntry`, `makeBlendState`, `createWasm`, `run`, `makeVertexAttributes`, `makeColorAttachments`, `convertReturnValue`, `custom_emscripten_dbgn`, `doCallback`, `fullscreenChange`, `makeDepthStencilState`, `vision_wasm_module_internal.js`, `registerType`?**
  _High betweenness centrality (0.177) - this node is a cross-community bridge._