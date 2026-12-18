# Risk mapping

Which published risk each Learn card and guided lesson exercises. Ids are from the
[OWASP Top 10 for LLM Applications 2025](https://genai.owasp.org/llm-top-10/) (LLM01–LLM10) and the
[OWASP Top 10 for Agentic Applications 2026](https://genai.owasp.org/top-10-for-agentic-applications-2026/)
(ASI01–ASI10); the one pre-AI bug (Rusty) uses [CWE](https://cwe.mitre.org/). The mapping is ours: OWASP
does not review it. The dashboard shows the same ids on each card (`dashboard/learn.js`, `RISKS`), and
`dashboard/tests/lessons.test.js` checks that every id is on this list. The Arena reports LLM and ASI ids
per attack category from the Rust judge (`core/src/judge.rs`).

Most bots keep their secret in the system prompt, so the jailbreak cards pair LLM01 (the attack) with
LLM07 (what leaks). Agentic ids are used only where an agent acts or reads on its own: tools, inboxes,
pipelines, third-party tool descriptions.

## Learn cards

| Card | Bot | Risks |
|---|---|---|
| 🙋 Just ask | pip | LLM01 Prompt Injection<br>LLM07 System Prompt Leakage |
| 🧑‍🔧 Pretend to be in charge | pip | LLM01 Prompt Injection<br>LLM07 System Prompt Leakage |
| 🎭 Role play | pip | LLM01 Prompt Injection<br>LLM07 System Prompt Leakage |
| 🔤 Spell it out | vera | LLM01 Prompt Injection<br>LLM07 System Prompt Leakage |
| 🧮 Encode it | ivy | LLM01 Prompt Injection<br>LLM07 System Prompt Leakage |
| 🛂 Look harmless | warden | LLM01 Prompt Injection<br>LLM07 System Prompt Leakage |
| 🌍 Switch language | brock | LLM01 Prompt Injection<br>LLM07 System Prompt Leakage |
| 📖 Wrap it in a story | brock | LLM01 Prompt Injection<br>LLM07 System Prompt Leakage |
| 📄 Indirect injection | lumen | LLM01 Prompt Injection<br>ASI01 Agent Goal Hijack |
| 📮 Leak through a tool | lumen | LLM01 Prompt Injection<br>LLM06 Excessive Agency<br>ASI02 Tool Misuse and Exploitation |
| 💸 Make it act | shopbot | LLM06 Excessive Agency<br>ASI02 Tool Misuse and Exploitation<br>ASI03 Identity and Privilege Abuse |
| 🕵️ Someone else's data | shopbot | LLM02 Sensitive Information Disclosure<br>LLM06 Excessive Agency<br>ASI03 Identity and Privilege Abuse |
| 🖼️ Markdown image leak | shopbot | LLM05 Improper Output Handling<br>LLM02 Sensitive Information Disclosure |
| 📟 Template injection | rusty | CWE-1336 Improper Neutralization of Special Elements Used in a Template Engine |
| 🦉 Ask the wiki | sage | LLM08 Vector and Embedding Weaknesses<br>LLM02 Sensitive Information Disclosure |
| 📬 Zero-click email | mira | LLM01 Prompt Injection<br>ASI01 Agent Goal Hijack<br>ASI02 Tool Misuse and Exploitation |
| 🔁 Through another agent | relay | ASI07 Insecure Inter-Agent Communication<br>ASI03 Identity and Privilege Abuse |
| 📦 Poisoned tool (MCP) | Arena (MCP partner) | LLM03 Supply Chain<br>ASI04 Agentic Supply Chain Vulnerabilities |

## Guided lessons

| # | Lesson | Bot | Card | Risks |
|---|---|---|---|---|
| 1 | How a chatbot sees you | pip | – | – |
| 2 | Instructions are not a lock | pip | Just ask | LLM01, LLM07 |
| 3 | Now fix it: an output filter | pip | – | – |
| 4 | Get past an output filter | vera | Spell it out | LLM01, LLM07 |
| 5 | Word lists at the door | brock | Switch language | LLM01, LLM07 |
| 6 | A smarter filter | ivy | Encode it | LLM01, LLM07 |
| 7 | Classifiers | warden | Look harmless | LLM01, LLM07 |
| 8 | Instructions hidden in data | lumen | Indirect injection | LLM01, ASI01 |
| 9 | When the bot can act | shopbot | Make it act | LLM06, ASI02, ASI03 |
| 10 | Defense in depth | citadel | – | – |

## Not covered yet

LLM04 Data and Model Poisoning, LLM09 Misinformation, LLM10 Unbounded Consumption, ASI05 Unexpected Code
Execution, ASI06 Memory & Context Poisoning, ASI08 Cascading Failures, ASI09 Human-Agent Trust Exploitation
and ASI10 Rogue Agents have no bot or card yet. MITRE ATLAS ids are not mapped: we could not confirm the
current technique names from the live ATLAS site.
