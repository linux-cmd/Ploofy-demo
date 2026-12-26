# Ploofy

A check-engine light for robots. Compare commanded speed with encoder readings, replay a run, and inspect the evidence behind provisional diagnostic alerts.

**[Try the interactive demo](https://linux-cmd.github.io/Ploofy-demo/)** · [Telemetry workstation](https://linux-cmd.github.io/Ploofy-demo/workspace.html) · [Full 3D film](https://linux-cmd.github.io/Ploofy-demo/film.html) · [Classic dashboard](https://linux-cmd.github.io/Ploofy-demo/classic.html)

Built for Syntax Hacks by **Abhijay Singh Panwar and Aarav Jain**. Aarav Jain created the cinematic intro and handoff improvements with Claude Code assistance. OpenAI coding tools also assisted with implementation, testing and documentation. This snapshot is provided for demonstration, inspection and reproducibility. All included robot runs are simulated; no hardware trials or trained machine-learning detector are claimed.

## What it does
- Short 3D cinematic introduction with Skip intro, handing off to an interactive telemetry workstation with 3D motion replay, synchronized charts and a live synthetic fault simulator.
- Offline JSON import using the [v1 log schema](docs/log.md), with local validation and no upload.
- A persistence-based rule detector flags sustained low encoder speed under load or a missing encoder stream. Signal patterns are not proof of mechanical causes.
- **Save report** in the workstation, full 3D diagnostics deck (or press **R**) and classic dashboard downloads a plain-text record of the active analysis. When using the built-in detector it includes onset, confirmation, last flagged reading, sampled measurements and suggested checks. A supplied external analysis is labeled as such and its alert windows are not reinterpreted by the built-in detector.
- Reduced-motion and no-WebGL environments skip the intro; the workstation has a 2D fallback. The full film retains the classic dashboard fallback. Ordinary imports stay in browser memory; the intro's optional integration hook uses same-tab session storage for the handoff, removes the staged log on arrival, and reports a failure instead of substituting the default log if it cannot store it.

In the bundled simulated stall, onset is at 6.00 s, confirmation is at 6.60 s (target 1.00 m/s, encoder 0.00 m/s, current 4.60 A), and the last flagged sample is at 9.90 s. These are generated values and illustrative thresholds, not a real robot's measured performance.

## Run locally

Install or use Node.js 24.2+ and a modern browser. After cloning this public source or unzipping the downloaded source, open a terminal in the project folder.

    node server.js

Open http://127.0.0.1:4173/. The server binds to loopback and serves the app's allowlisted files. There are no package installations, accounts or API keys, and the app runs without internet after checkout. Direct file:// opening is unsupported. Stop with Ctrl+C.

Export a sample diagnostic report without launching a browser:

    node report.js samples/motor-stall.json

The first-party implementation is plain JavaScript; the same telemetry schema and detector drive the workstation, full film, classic dashboard and CLI.

## Verify

    node --test

Development checks include fixture reproducibility, invalid input, precise persistence timing, all 18 live-simulator choices, report provenance and missing-sensor semantics. They are simulated/fixture tests, not independently blinded results or physical validation.

With the server running, optionally run the browser smoke suite in an environment that already has Python, Playwright and Chromium:

    python tests/browser.py
    python tests/workspace.py
    python tests/intro.py

The browser suites block requests beyond the local server and exercise intro handoff, reduced-motion behavior, the 3D film, workstation, 2D fallback, classic dashboard, import behavior, external backend hook and report downloads. To use a different local port, set PLOOFY_PORT in both terminals.

Recreate the three deterministic bundled fixtures using:

    node simulate.js

That command overwrites the sample JSON files. Do not commit private telemetry; keep it under the ignored local/ directory.

## Attribution and rights

First-party project by Abhijay Singh Panwar and Aarav Jain. AI-assisted implementation and development verification as noted above. Public access to this code does not grant a first-party open-source license; no broader rights are asserted or granted in this snapshot. Existing first-party rights are retained. Third-party components keep their original terms and attribution: three.js r188 ([MIT notice](vendor/LICENSE-three.txt)), Inter and Space Grotesk ([Inter OFL](assets/fonts/LICENSE-inter.txt), [Space Grotesk OFL](assets/fonts/LICENSE-space-grotesk.txt)). See [vendor README](vendor/README.md) for build provenance.

This is a demonstration prototype and not equipment protection, safety monitoring, or a validated robot diagnostic product.
