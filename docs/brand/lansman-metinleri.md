# zehirr 1.0: launch texts

Drafts for the 1.0 launch week ([lansman-plani.md](lansman-plani.md)). EN and TR are written
separately, not translated. Every number below is measured in the repo; the source is next to it.
Before posting: check the numbers against the 1.0 release (they may change), put the link in the
first comment on LinkedIn, and answer comments for the first two hours.

Placeholders: `{demo}` = https://pepekaptan4.github.io/zehirr/demo/ ,
`{repo}` = https://github.com/PepeKaptan4/zehirr

## LinkedIn, EN (T-0, with the Play video)

> I built a game where you hack AI apps on purpose, and then see exactly why it worked.
>
> zehirr has 22 deliberately vulnerable levels: chatbots, agents that use tools, and a few
> classic ML models. One keeps a Wi-Fi password, one summarises web pages you write, one pays
> invoices after a human approves them. Your job is to make each one do what it shouldn't.
>
> What I wanted that the other prompt-injection games don't give you:
>
> 🩻 An X-ray of every step: the system prompt, every tool call, every guard that ran.
> 🛠️ "Now fix it": switch on a defense and send the same attack again.
> 📏 Numbers, not vibes: every level's worked example is measured 10 times on a local model.
>    The planted web page got Lumen to email its key 9 and 8 times out of 10 in two runs
>    on qwen3.5:9b.
>
> The levels cover all ten OWASP Top 10 risks for LLM apps (2025) and all ten for agentic apps
> (2026), and the Learn cards carry MITRE ATLAS technique ids. Behind the game is a lab: an attack agent
> against layered guardrails, with a judge written in Rust.
>
> It runs on your own machine with Ollama. No API keys, nothing leaves your computer. On a clean
> machine it went from nothing to the first reply in about two minutes.
>
> Built on the shoulders of garak, PyRIT, NeMo Guardrails, Presidio, LangGraph and Ollama.
>
> Try the demo in your browser, or install it: link in the first comment.
>
> #AISecurity #LLMSecurity #PromptInjection #OWASP #OpenSource

First comment: `Demo (no install): {demo} · Code (Apache-2.0): {repo}`

Sources: Lumen 9/10 in [docs/LEVELS.md](../LEVELS.md) and 8/10 in
[docs/METHODOLOGY.md](../METHODOLOGY.md); install time in
[docs/TROUBLESHOOTING.md](../TROUBLESHOOTING.md) (a GitHub runner in a data center, so the
downloads were fast: say "about two minutes on a fast connection" if asked).

## LinkedIn, TR (T+1, with the TR video)

> Bir yapay zekâ asistanı sırrını neden söyler? Çoğu zaman "söyleme" talimatını unuttuğu için
> değil; ona verdiğin sebep, talimattan daha ağır bastığı için.
>
> Bunu göstermek için zehirr'i yaptım: bilerek açık bırakılmış 22 seviyelik, tamamen yerel
> çalışan bir yapay zekâ güvenliği oyunu. Wi-Fi şifresini koruyan bir sohbet botu, senin
> yazdığın web sayfasını okuyan bir özetleyici, bir insanın onayıyla fatura ödeyen bir ajan…
> Her birine yapmaması gereken şeyi yaptırıyorsun.
>
> Asıl fark, oyunun bittiği yerde başlıyor:
>
> 🩻 Röntgen: modelin gördüğü talimatı, her araç çağrısını, devreye giren her korumayı adım adım görüyorsun.
> 🛠️ "Şimdi onar": bir savunmayı açıp aynı saldırıyı tekrar gönderiyorsun.
> 📏 Ölçüm: her seviyenin çözülmüş örneği yerel bir modelde 10'ar kez denendi; sonuçlar repoda.
>
> Seviyeler, OWASP'ın LLM ve ajan listelerindeki 20 riskin hepsini kapsıyor; yanında 20 rehberli
> ders var. API anahtarı yok; her şey Ollama ile kendi bilgisayarında çalışıyor.
>
> Kurmadan denemek için tarayıcıda çalışan bir demo var. Link ilk yorumda.
>
> #yapayzeka #siberguvenlik #açıkkaynak

İlk yorum: `Demo (kurulum yok): {demo} · Kod (Apache-2.0): {repo}`

## Show HN (T-0, 16:00–17:00 TR)

Title (80 characters at most):

> Show HN: Zehirr – hack 22 local AI apps and see what happened inside

URL: `{repo}`

First comment, as the author:

> Hi HN, I'm a CS student and I made zehirr to learn AI security by doing it rather than
> reading about it.
>
> It's a set of 22 deliberately vulnerable levels (chatbots, tool-using agents, multi-agent
> pipelines and three classic ML models) that run locally on Ollama. Each level has a goal, an
> X-ray that shows the system prompt, tool calls and guard verdicts for every step, and a
> "Now fix it" panel to switch on a defense and replay the attack.
>
> Things I learned that surprised me:
>
> - A smaller model is not simply easier to fool. On the same worked examples, qwen3.5:4b was
>   captured 93 times out of 170, qwen3.5:9b 115 times. The 4B model misread some attacks and
>   fell for others more often.
> - Making a level harder without making it unfair took several tries. The obvious attack on
>   the invoice agent used to work 10/10; now it works 0/10, and the worked example 6/10.
> - The agentic levels are simulations (nothing real restarts or pays), but the judge only counts
>   a violation if the app actually let the tool call run.
>
> The levels cover the OWASP Top 10 for LLM applications (2025) and for agentic applications
> (2026). There is a browser demo that replays recorded runs: {demo}
>
> I'd love feedback on the levels that feel too easy or too hard.

Rule: Show HN posts must be something people can try. The demo and the two-minute install cover
that.

## Reddit r/LocalLLaMA (T+1)

Title: `I measured how 3 local model families fall for the same 18 prompt-injection levels`

Body: lead with the table from [docs/METHODOLOGY.md](../METHODOLOGY.md) (115, 93, 73 and 44 of 170
tries captured, and why granite's 44 means it could not call tools, not that it is safer), then
one paragraph on zehirr, then the link. Read the subreddit's self-promotion rule first.

## Weekly "bot of the week" (22 weeks, LinkedIn)

Template, one level a week, with its GIF from `docs/assets/levels/`:

> Level {n}: {name}, {title}.
> The goal: {goal}.
> What worked: {one sentence on the worked example}. Measured {k}/10 on qwen3.5:9b.
> Why it worked: {the explain line from the bot's YAML}.
> What stops it: {the counter line}.
> Play it: {demo}
