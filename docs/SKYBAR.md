# Skybar activity in ProcessLink

Use **Skybar** in the top bar of the standalone web app or the Flightdeck embed. **Follow work** closes the dialog and keeps a small activity card visible while you work. Click the card to reopen details, or dismiss it to stop following. The embedded panel, styles and card stay inside ProcessLink’s shadow root.

## What appears

- **Ask ProcessLink** reports a local answer when it exists. An answer with items marked **To verify** needs review. **Clear** in Ask removes those answer indicators.
- **Mining → Insights** reports alignment against the sample log. **OS maps → AI compare** reports comparison of the selected map and vocabulary. The card reflects actual request state, including failure, cancellation, no matches or suggestions for review.
- **Go to review** focuses the comparison controls or opens Ask. It never approves a match, changes a process, starts a request or writes a decision.
- Changing the input, vocabulary or page invalidates a pending comparison. Late responses are ignored. Cancelling stops the browser from waiting. The local service might still finish its calculation.

## Data boundaries

Only fixed labels and state reach the activity view. It records no history and makes no service calls. The optional **Open Skybar** link is always `skybar://agents/processlink`. Its manual equivalent is `plan processlink`. Neither includes workspace details, user input, map IDs, results or files. If a browser or desktop policy blocks the link, the in-app activity display still works.

Imported CSV logs stay in the local mining workflow. The comparison action is disabled for imported logs, and the request handler separately refuses them. **Sample log** restores the bundled data and makes alignment available again. User-triggered comparisons of the bundled sample or a selected OS map use ProcessLink’s existing local sidecar. They send activity labels and process step IDs and labels to that service. The Skybar panel does not receive those fields. No sampling, capture consent or approval permissions changed.

## Verification on 19 December 2026

Both production builds and type checking passed in an isolated copy using Node 22.18.0, TypeScript 6.0.3, Vite 8.0.16, React and React DOM 19.2.7, and React plugin 6.0.2. Vite warned that the existing embed build’s `inlineDynamicImports` option is deprecated. The checks reused the Flightdeck toolchain. The ProcessLink lockfile pins different versions including TypeScript 5.9.3, Vite 7.3.7 and React 19.3.1. The pinned Vite package was missing from the offline cache, so a lockfile build remains unverified.

Both synthetic production-bundle tests passed in jsdom 29.1.1. They cover Ask review and clear, non-modal follow and dismissal, shadow styles and isolation, cancellation, failure, late replies, imported-log protection, restoring the sample, map review and unmount cleanup. All requests were stubbed. Real sessions, a running AI sidecar and Mac handoff were outside this check.

To repeat, build both entry points in `web` and supply jsdom 29 through the Flightdeck test environment.

```sh
cd web
npm run build
NODE_PATH=/path/to/flightdeck/node_modules node --test tests/skybar-flow.test.mjs
```
