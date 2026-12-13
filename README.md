# CREATE OS — مهمة | أَنتِج OS

Arabic-first, zero-form, post-AI educational operating system built with React 19, TypeScript, Vite, Tailwind CSS v4, and Google Gemini 3.x Flash (`@google/genai`).

## Core Architecture

1. **Layer 1 — Master System Instruction** ([`src/services/prompts.ts`](./src/services/prompts.ts)): Immutable educational domain lock, anti-gaming / prompt-injection firewall, Arabic-first natural language standard, and anti-school ethos.
2. **Layer 2 — MISSION Program Orchestrator (`/admin`)** ([`src/pages/AdminOrchestrator.tsx`](./src/pages/AdminOrchestrator.tsx)): Turns natural conversational prompts, voice input (`ar-JO` / `en-US`), and uploaded logos/PDFs/notes into branded programs, dynamic member vibe skins, and pedagogically balanced quests while auditing the 5 MISSION pillars.
3. **Layer 3 — Adaptive Mastery Tutor (`/`)** ([`src/pages/MemberDashboard.tsx`](./src/pages/MemberDashboard.tsx)): Opens with a stark single-button ignition (`ابدأ` / `START`), welcomes the learner live via Gemini, adapts continuously to learner pace (`blazing` | `steady` | `needs_guidance`), resists shortcuts, and awards tokens across Levels `L1`–`LC`.

## Quick Start

```bash
npm install
GEMINI_API_KEY="your_gemini_api_key" npm run dev
```

For static/client-only deployments (such as Google AI Studio), set `VITE_GEMINI_API_KEY` (or `process.env.API_KEY`).

## Scripts

- `npm run dev` — Start Vite development server (with `/api/gemini` server bridge)
- `npm run lint` — Run `oxlint`
- `npm run build` — Run `tsc -b && vite build`
