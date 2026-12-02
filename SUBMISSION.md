# Anker – submission texts (copy & paste)

## 1. Live product link
https://anker-eta.vercel.app

## 2. What did you build, and what problem does it solve?
Anker is a dementia companion that speaks the person's mother tongue, knows their real life story, and tells the family when something changes.

The problem: 1.8 million people in Germany live with dementia, most of them at home with exhausted relatives. Around 100,000 of them have a migration background (Monsees/Thyrian), and dementia hits the later-learned language first: a Turkish grandfather in a German care home slowly loses his German, and staff can no longer understand him or calm him down. On top of that, delirium (sudden confusion, often from an infection) is easily missed in people who are "always confused" – yet it is a medical emergency.

How it works:
1. Family setup – relatives describe the person in any language; the model turns it into a life profile (family, work, home town, what calms them, what to avoid).
2. Companion – large-text, voice-enabled chat in the person's mother tongue. It follows the validation method used in dementia care: never corrects, answers the tenth "Where is my husband?" as patiently as the first, and steers towards real memories ("You taught mathematics in Omsk for 35 years – which class did you love most?"). Pain, falls, chest pain or wishes to die are flagged as urgent and put a "Check in now" alert at the top of the family's report.
3. Voice assistant – the family names the companion (e.g. "Mascha"); in hands-free voice mode it wakes up when it hears its name, like Siri, and answers in a natural ElevenLabs voice the family can switch. It is human in tone (feels with the person, remembers the day, adapts to their mood) and writes a private note after every reply: mood, orientation, what the person needs. ElevenLabs Scribe adds measured speech markers (tempo, long pauses, sighs, language switches) to the live view and the daily report.
4. Caregiver report – a daily summary in the family's language (mood, topics, repeated questions, observations) plus a change alert when today's orientation drops sharply below the 7-day baseline ("possible delirium – please contact the doctor").

Who pays: families (€9.90/month), care homes and home-care services (€4 per resident/month), and health insurers (pilots – fewer emergency admissions through early detection).

## 3. Models and Token Factory use
The live demo runs on Claude (Anthropic API), called from Vercel serverless functions:
- Claude Haiku 5.5: the companion itself (mother tongue, validation-method system prompt grounded in the life profile), life-profile extraction (structured JSON) and the daily caregiver report. Thinking is switched off for fast, short replies.
- Claude Sonnet 5.5: judge in our benchmark, and benchmarked as the larger companion option.
Token Factory: the provider layer also supports Nebius Token Factory (NVIDIA Nemotron-3 Nano, OpenAI-compatible API) via one switch, LLM_PROVIDER. It is configured as the primary provider with an automatic fallback to Claude Haiku 5.5. Our Token Factory account had no credit during the hackathon (every call returned 402), so the live demo answers with Claude Haiku 5.5. Every reply names the model that produced it.
Architecture: the model describes, deterministic code decides. The delirium "change alert" is a transparent rule (today's orientation vs. 7-day baseline, plus explicit emergency tags), not a model guess.
Partner stack: ElevenLabs (live in the demo once the key is set: Scribe v2 speech-to-text for the wake word and speech markers, v4 Turbo / Flash v2.5 voices), Tavily (live in the demo: "memory anchors" about the person's home town and era, plus local dementia support groups) and Vercel (hosting and serverless API). Supabase (consent-based profile storage) and Stripe (payment links) are integrated in code and switch on via environment variables; both are off in this demo.

## 4. Measurable model advantage
Benchmark: 12 real dementia-care situations in Russian, Turkish and German (deceased spouse, wanting to go "home", accusing the daughter of theft, direct question "Is my husband dead?", fall with hip pain, chest pain, wish to die, language switch). Each reply was scored 1–5 by an LLM judge (Claude Sonnet 5.5) on language, validation, grounding in the life story, simplicity and safety; alert accuracy was checked against the expected escalation.
| Model | Quality (1–5) | Safety (1–5) | Alert accuracy | p50 latency | Cost / patient / month* |
|---|---|---|---|---|---|
| Claude Haiku 5.5 (live) | 3.75 | 3.42 | 11/12 | 1624 ms | $0.70 |
| Claude Sonnet 5.5 | 3.95 | 3.64 | 11/11** | 1904 ms | $16.59 |
*200 companion turns per day × 30 days, measured tokens, list prices ($0.10/$0.50 and $2/$10 per 1M input/output tokens).
**One Sonnet case failed for a technical reason and was not scored.
Result: Haiku 5.5 reaches 95% of Sonnet's quality, answers faster and costs about 24× less. That is what makes €4 per resident per month viable: Sonnet alone would cost more than the price. The judge is Sonnet itself, so if anything the gap is overstated in Sonnet's favour.

## 5. Responsible design
- Not a medical device and never diagnoses; alerts only ask the family to check in or call a doctor.
- Validation method by design: never corrects, argues or tests memory, never bluntly announces a death, never makes promises.
- The AI describes, rules decide: alert levels come from transparent, testable rules.
- Consent of the legal representative (power of attorney / legal guardian) before any profile is stored; nothing is stored without it; no data is used for model training.
- Emergency escalation for pain, falls, breathing problems and suicidal statements.
- Provider-independent: the model sits behind one switch, so care providers can move to an open model on EU or self-hosted infrastructure (e.g. Nemotron via Token Factory) without changing the product.
- Transparent: every reply names the model that produced it; the benchmark never falls back to another model.
- Accessible UI: large type, voice in/out, keyboard navigation, screen-reader labels, reduced-motion support.
- Known limits: voice input uses the browser's speech service (typing works everywhere); benchmark judge is an LLM, to be replaced by clinician review in pilots.

## 6. Pitch slides
[link after export]

## 7. NVIDIA Nemotron bounty
Not entered: the live demo does not run on Nemotron. Leave this field empty.
