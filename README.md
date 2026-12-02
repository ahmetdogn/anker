<p align="center"><img src="logo.svg" width="88" alt="Anker logo"></p>

# Anker

**A dementia companion that speaks the person's mother tongue, knows their real life story, and tells the family when something changes.**

Live: https://anker-eta.vercel.app · Built at Accel AI Innovate: Berlin (2 Dec 2026)

## Why
- ~1.8 million people in Germany live with dementia, most of them at home with relatives.
- ~100,000 of them have a migration background. Dementia erodes the later-learned language first, so care staff and the person stop understanding each other.
- Delirium (sudden confusion, often from infection) is easy to miss in people who are "always confused", yet it is a medical emergency.

## What it does
1. **Family setup:** relatives describe the person in any language; NVIDIA Nemotron builds a structured life profile.
2. **Companion:** large-text, voice-enabled chat in the person's mother tongue, following the *validation method* (never corrects, answers repeated questions patiently, steers towards real memories). Pain, falls, chest pain or wishes to die trigger an alert.
3. **Caregiver report:** daily summary in the family's language plus a **change alert** when today's orientation drops sharply below the 7-day baseline (possible delirium, so contact the doctor).

## Stack
| Part | Tech |
|---|---|
| LLM | **NVIDIA Nemotron-3 Nano 30B-A3B** on **Nebius Token Factory** (OpenAI-compatible API) |
| Live context | **Tavily**: memory anchors about home town/era, local dementia support |
| Storage | **Supabase**: consent-based profiles and reports (optional) |
| Billing | **Stripe** Payment Links (test mode) |
| Hosting | **Vercel**: static page + serverless functions in `/api` |
| Benchmark judge | Claude (offline only) |

Design principle: **the model describes, deterministic code decides.** Alert levels come from transparent rules, not model guesses.

## Run locally
```bash
zsh scripts/set-keys.sh        # stores API keys in the macOS Keychain
source scripts/env.sh          # loads them as env vars
node scripts/dev.mjs           # http://localhost:3005
```
Env vars: `NEBIUS_API_KEY` (required), `TF_MODEL`, `TAVILY_API_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `STRIPE_LINK_FAMILY`, `STRIPE_LINK_CARE`, `ANTHROPIC_API_KEY` (benchmark only).

## Benchmark
`node bench/run.mjs` runs 12 dementia-care situations (Russian, Turkish, German) against Nemotron-3 Nano, Nemotron-3 Super and a closed baseline. An LLM judge scores language, validation, grounding, simplicity and safety; the script also measures alert accuracy, latency and cost per patient-month.

## Responsible design
Not a medical device, never diagnoses · validation method by design · consent of the legal representative before anything is stored · emergency escalation · open model, self-hostable for care providers · accessible UI (large type, voice, keyboard, screen-reader labels).
