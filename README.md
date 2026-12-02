<p align="center"><img src="logo.svg" width="88" alt="Anker logo"></p>

<h1 align="center">Anker</h1>

<p align="center">
<b>A dementia companion that speaks the person's mother tongue, knows their real life story, and tells the family when something changes.</b><br>
<a href="https://anker-eta.vercel.app">Live demo</a> · <a href="https://youtu.be/2qFPBOmFDhA">Demo video</a> · Built in one day at <b>Accel AI Innovate: Berlin</b> (2 Dec 2026)
</p>

---

## Demo video

[![Anker demo video on YouTube](https://img.youtube.com/vi/2qFPBOmFDhA/hqdefault.jpg)](https://youtu.be/2qFPBOmFDhA)

▶️ Watch on YouTube: https://youtu.be/2qFPBOmFDhA

## The problem

- About **1.8 million** people in Germany live with dementia, most of them at home, cared for by exhausted relatives.
- About **100,000** of them have a migration background. Dementia erodes the later-learned language first: a Turkish grandfather in a German care home slowly loses his German, and the staff can no longer understand or calm him.
- **Delirium** (sudden confusion, often caused by an infection) is easy to miss in someone who is "always confused", yet it is a medical emergency.

## What Anker does

1. **Family setup.** Relatives describe the person in any language. Anker turns that into a structured life profile: family, work, home town, what calms them, what to avoid.
2. **Companion.** A large-text, voice-enabled chat in the person's mother tongue. It follows the *validation method* used in dementia care: it never corrects, answers the tenth "Where is my husband?" as patiently as the first, and steers towards real memories. Pain, falls, chest pain or a wish to die trigger an alert to the family.
3. **Voice assistant.** The family gives the companion a name (for example "Mascha"). In voice mode it listens hands-free and wakes up when it hears that name, like a voice assistant, then keeps talking without the name until the conversation goes quiet. It speaks with a natural **ElevenLabs** voice that the family can switch at any time, and shows itself as a circle of galaxy dust that breathes, listens, swirls while thinking and pulses while speaking.
4. **Human in tone, attentive like a carer.** It reacts like a familiar person: it feels with them, remembers what was said earlier today, varies its words and greets according to the time of day. After every reply it writes a private note for the family (mood, orientation, what the person needs right now) and adapts its tone to it. Speech recognition adds measured speech markers: tempo, long pauses, sighs or laughter, language switches. It never claims to be a human.
5. **Caregiver report.** A daily summary in the family's own language, plus a **change alert** when today's orientation drops sharply below the 7-day baseline ("possible delirium, please contact the doctor").

## Try it in 60 seconds

1. Open **https://anker-eta.vercel.app** on your phone or desktop. It can be installed as an app via *Add to Home Screen* or *Install app*.
2. **Profile:** load an example story (Svetlana or Mehmet) and build the profile.
3. **Talk:** write or speak to the companion in the person's language, for example ask where a late husband is, or say you fell and your leg hurts.
4. **Voice:** in Talk, tap **Voice**, allow the microphone and say the companion's name ("Anker" by default; rename it and pick a voice under the settings button).
5. **Report:** see "Live today" (mood, needs and speech markers as they happen), generate the caregiver report and see the change alert.
6. **Plans:** pricing, partners and responsible-design principles.

## How it works

```mermaid
flowchart LR
  UI["Installable web app<br/>Profile · Talk · Report · Plans"]
  UI -->|"POST /api/profile"| PR["Life profile"]
  UI -->|"POST /api/talk"| TK["Companion reply + alert"]
  UI -->|"POST /api/report"| RP["Daily report + change alert"]
  UI -->|"POST /api/stt · /api/tts"| XI["ElevenLabs<br/>Scribe v2 · v4 Turbo / Flash"]
  PR & TK & RP --> LLM["LLM provider<br/>Nemotron on Nebius Token Factory (default)<br/>or Claude / OpenAI"]
  PR -->|"memory anchors"| TV["Tavily"]
  RP -->|"local dementia support"| TV
  PR & RP -.->|"only with consent"| SB["Supabase"]
```

**Design principle: the model describes, deterministic code decides.** Alert levels come from transparent, testable rules (explicit emergency tags and the orientation drop against the 7-day baseline), not from model guesses.

### Model providers

The LLM is one environment variable away. Every endpoint uses the same provider.

| `LLM_PROVIDER` | Model (default) | Key |
|---|---|---|
| `tf` (default) | NVIDIA Nemotron-3 Nano 30B-A3B on **Nebius Token Factory** | `NEBIUS_API_KEY` |
| `anthropic` | Claude Sonnet 5.5 (`ANTHROPIC_MODEL` to change) | `ANTHROPIC_API_KEY` |
| `openai` | GPT-4.1 mini (`OPENAI_MODEL` to change) | `OPENAI_API_KEY` |

**Automatic fallback:** with `LLM_PROVIDER=tf` and `ANTHROPIC_API_KEY` set, any Token Factory error (outage, no credit) falls back to Claude Haiku 5.5 (`FALLBACK_MODEL` to change). The benchmark never falls back, so its numbers always belong to the model named.

**Live demo:** our Token Factory account has no credit, so every reply on anker-eta.vercel.app currently comes from the Claude Haiku 5.5 fallback.

`GET /api/config` reports the configured model and the fallback. Every `/api/talk` response names the model that actually answered, and the app shows it.

## Built with

| Partner | Used for |
|---|---|
| **Nebius Token Factory** | Open NVIDIA Nemotron models via an OpenAI-compatible API |
| **Anthropic Claude** | Alternative LLM provider and benchmark judge |
| **ElevenLabs** | Voice in and out: Scribe v2 speech-to-text (wake word, speech markers) and v4 Turbo / Flash v2.5 voices |
| **Tavily** | Live "memory anchors" about the person's home town and era, and local dementia support groups |
| **Supabase** | Consent-based storage of profiles and reports (optional) |
| **Stripe** | Payment Links for the family and care plans (test mode) |
| **Vercel** | Static app plus serverless functions in `/api` |

## Benchmark

`node bench/run.mjs` runs 12 real dementia-care situations in Russian, Turkish and German: a deceased spouse, wanting to go "home", accusing the daughter of theft, "Is my husband dead?", a fall with hip pain, chest pain, a wish to die, a language switch. It compares Nemotron-3 Nano, Nemotron-3 Super and Claude Haiku 5.5. An LLM judge (Claude Sonnet 5.5) scores language, validation, grounding in the life story, simplicity and safety. The script also measures alert accuracy, latency and cost per patient-month.

## Business model

| Who pays | Price |
|---|---|
| Families | €9.90 / month |
| Care homes and home-care services | €4 per resident / month |
| Health insurers | Pilots: fewer emergency admissions through early delirium detection |

## Responsible by design

- **Not a medical device** and never diagnoses. Alerts only ask the family to check in or call a doctor.
- **Validation method:** never corrects, argues or tests memory, never bluntly announces a death, never makes promises.
- **Consent first:** nothing is stored without the consent of the legal representative (power of attorney or legal guardian). Conversations are never cached by the app, and no data is used for model training.
- **Emergency escalation** for pain, falls, breathing problems and suicidal statements.
- **Data control:** with the default open model, care providers can keep inference with an EU provider or self-host it.
- **Wake word, privacy first:** in hands-free mode only utterances detected by voice activity detection are transcribed; anything not addressed to the companion by name is dropped at once and never stored or shown. Audio itself is never stored. A production version should move wake-word detection on the device.
- **Honest:** human in tone, but it never claims to be a person.
- **Accessible:** large type, voice in and out, keyboard navigation, screen-reader labels, reduced-motion support.
- **Known limits:** without an ElevenLabs key, voice falls back to the browser's speech service (typing works everywhere). The speech markers are simple measurements, not clinical assessments. The benchmark judge is an LLM and should be replaced by clinician review in pilots.

## Run locally

Requires Node 20+. No dependencies to install.

```bash
zsh scripts/set-keys.sh        # stores API keys in the macOS Keychain
source scripts/env.sh          # loads them as environment variables
node scripts/dev.mjs           # http://localhost:3005
```

| Variable | Purpose |
|---|---|
| `LLM_PROVIDER` | `tf` (default), `anthropic` or `openai` |
| `NEBIUS_API_KEY`, `TF_MODEL`, `TF_BASE_URL` | Nebius Token Factory |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | Claude (also needed for the benchmark judge) |
| `OPENAI_API_KEY`, `OPENAI_MODEL` | OpenAI |
| `ELEVENLABS_API_KEY` | Voice mode, wake word, natural voices, speech markers (optional) |
| `ELEVENLABS_VOICE_ID`, `ELEVENLABS_TTS_MODEL`, `ELEVENLABS_FAST_MODEL`, `ELEVENLABS_STT_MODEL` | Defaults: Sarah, `eleven_v4_turbo`, `eleven_flash_v2_5`, `scribe_v2` |
| `TAVILY_API_KEY` | Memory anchors and local support (optional) |
| `SUPABASE_URL`, `SUPABASE_SERVICE_KEY` | Consent-based storage (optional) |
| `STRIPE_LINK_FAMILY`, `STRIPE_LINK_CARE` | Plan buttons; shown as "Coming soon" when unset |

## Project structure

```
index.html           installable web app (PWA: manifest.webmanifest, sw.js)
api/_lib.js          LLM providers, prompts, alert rules, Tavily, Supabase
api/profile.js       life story -> profile (+ memory anchors)
api/talk.js          message -> companion reply + alert + private note (stateless)
api/stt.js           speech -> text + speech markers (ElevenLabs Scribe)
api/tts.js           text -> voice (ElevenLabs)
api/voices.js        voices to choose from
api/report.js        transcript -> caregiver report + change alert
api/config.js        active model and enabled integrations
bench/run.mjs        benchmark
scripts/             local dev server, key helpers, smoke test
```
