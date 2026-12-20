# Vizzo codebase deep dive

27 November 2026 · AntiVibe compact mode

## Overview

Vizzo is an Electron app for talking to a coding agent about the web page in front of you. The left pane shows the page, and the sidebar captures speech and displays replies. When you say “make this button wider,” Vizzo aligns the word “this” with the pointer trail and sends the agent a reference to the button, along with page and element details. The folder selected in Vizzo supplies the coding agent’s workspace, while the browser pane’s URL supplies the page context. [Desktop startup](../electron/main.ts#L655) · [Project selection](../electron/main.ts#L793) · [Page context](../server/orchestrators/turnBase.ts#L263)

```mermaid
flowchart LR
    Page["Page preload<br/>Pointer and page events"] -->|Electron IPC| Chat["Chat sidebar<br/>Microphone and turn controls"]
    Chat -->|WebSocket| Session["Server Session"]
    Session --> Speech["Transcribe audio"]
    Speech --> Point["Match words to elements"]
    Point --> Router["Route the request"]
    Router --> Reply["Stream text and speech"]
    Router --> Solver["Delegate to the coding agent"]
    Solver --> Reply
    Reply -->|WebSocket| Chat
```

The fast router can answer, ask for clarification, or delegate to the solver. Delegated work can stream into the current turn, continue as a background job, or run in an element thread. The thread gives a page element a conversation you can reopen and follow up on. [Routing and delegation](../server/orchestrators/pipeline.ts#L289) · [Thread targeting](../server/threads/turn.ts#L93)

## Key components

- `createWindow()` gives the visited page and the app sidebar separate Electron views, with an isolated preload for page instrumentation and microphone access for the sidebar. [electron/main.ts](../electron/main.ts#L655)
- `press()`, `flushSamples()`, and `release()` open a turn, send microphone frames and pointer batches, then send the final clicks, selections, and highlights before signalling release. [web/chat/main.ts](../web/chat/main.ts#L1571)
- `Session.startTurn()` binds a turn to its socket, selects an orchestrator, and guards its output against stale callbacks. `finishTurn()` allows a short window for playback receipts before reporting timings and cost. [server/session.ts](../server/session.ts#L351)
- `resolvePointing()` runs four heuristics over each recognized pointing word. `dwellMode` favors slow pointer samples, breaks near-ties toward the most frequently sampled element, then uses proximity to the word’s start. [shared/pointing.ts](../shared/pointing.ts#L198)
- `createPipelineOrchestrator()` wires together transcription, pointing, routing, synthesis, and solver handoff through injected dependencies. `SegmentTts` streams separately labelled speech for acknowledgements, progress, and answers. [server/orchestrators/pipeline.ts](../server/orchestrators/pipeline.ts#L70)

## Concepts and decisions

### Align the word with the pointer

Speech recognizers report time relative to the start of captured audio. The page preload and sidebar each have their own renderer clock, so the bridge carries page times through epoch milliseconds and converts them to the sidebar’s clock. The resolver can then find the pointer position around `tAudioStart + word.start × 1,000`. Sampling on animation frames also captures the user holding still on the button, and the timing window allows for pointing slightly before or after saying “this.” [Page preload](../electron/page-preload.ts#L28) · [Page bridge](../web/cursor/pageBridge.ts#L282) · [Pointer sampler](../web/cursor/sampler.ts#L34) · [Word window](../shared/pointing.ts#L136)

### Stream the response while work continues

The WebSocket carries raw PCM audio in binary frames and turn events in JSON. The router can stream an acknowledgement into text-to-speech while it is still producing its decision. The injected adapters let the pipeline use the same turn logic with different speech engines and model providers. If you start recording again, the sidebar cancels an unfinished foreground turn and the pipeline stops solver work it still owns. Once a run has moved to a job or thread, that work has its own stop controls. [Socket client](../web/ws.ts) · [Router streaming](../server/orchestrators/pipeline.ts#L310) · [Adapter wiring](../server/orchestrators/deps.ts) · [Foreground cancellation](../server/orchestrators/pipeline.ts#L451)

### Give each kind of work a matching lifetime

A voice turn holds one request and its playback state. An ordinary background job lives on the socket connection, letting the next turn proceed while the job works. An element thread has a queue and a saved record containing its page anchor, messages, and available native agent session information. Keeping these lifetimes separate lets Vizzo stop an interrupted answer, continue a long task, and restore the right element conversation after a restart. [Socket session](../server/session.ts#L73) · [Background jobs](../server/orchestrators/jobs.ts) · [Thread runner](../server/threads/runner.ts#L128) · [Thread persistence](../server/threads/persist.ts)

## Other subsystems

| Area | Responsibility |
| --- | --- |
| Server startup | The desktop utility process restores thread state and starts the loopback server. The server routes `/api` requests and creates a `Session` for each chat `/ws` connection. [Utility entry](../electron/server-entry.ts) · [HTTP and WebSocket server](../server/index.ts) |
| Page tools | The preload draws markers and annotations over the page, and Electron hosts the thread panel in its own view. [Page preload](../electron/page-preload.ts) · [Thread panel](../electron/threadPanel.ts) |
| Settings and speech | The settings renderer manages model selections, instructions, and speech installs. Swift and Python helpers provide on-device speech options. [Settings renderer](../web/settings/main.ts) · [Speech engines](../server/speechEngines.ts) · [Native build script](../scripts/build-native.sh) |
| Git Changes | The optional Changes view combines agent edit evidence with Git scans to attribute changes, group edits that must travel together, and commit reviewed selections. The commit transaction journals its progress so an interrupted publication can be recovered. [Ownership and grouping](../server/changes/components.ts) · [Changes service](../server/changes/changesService.ts) · [Commit transaction](../server/changes/commitTransaction.ts) |
| Diagnostics and builds | Run records hold timings and costs, optional traces hold model requests and responses, and the package scripts build the desktop bundles and macOS installer. [Run records](../server/results.ts) · [Trace store](../server/traceStore.ts) · [Package scripts](../package.json) |

The architecture document still describes an older launch path. Today the desktop voice server starts at app launch on a free loopback port, and selecting a project folder unlocks the chat. The Vite build has Chat, Settings, and Changes entry points. [Architecture notes](../docs/ARCHITECTURE.md#L5) · [Desktop startup](../electron/main.ts#L362) · [Vite config](../vite.config.ts)
