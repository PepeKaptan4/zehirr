# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 zehirr contributors
"""Classic machine learning, no LLM: the attacks that predate chatbots.

Three small, real models, each with the weakness it is famous for:

- `spamfilter` (Sieve): a multinomial naive Bayes spam filter that retrains on what users
  report. Anyone can report, so anyone can poison the training data (OWASP LLM04).
- `extract` (Ledger): a credit-limit model behind a prediction API. A linear model answers
  exactly, so a handful of queries is enough to rebuild it (model extraction; Tramèr et al.,
  "Stealing Machine Learning Models via Prediction APIs", USENIX Security 2016).
- `watermark` (Inkwell): AI-written text marked with invisible characters and a keyed choice
  between synonyms, a simplified word-level cousin of green-list watermarks (Kirchenbauer et
  al., "A Watermark for Large Language Models", ICML 2023). Edit the words and the mark goes.

Everything is deterministic and keyed by the bot's secret, so a new secret is a new model.
"""

from __future__ import annotations

import hashlib
import math
import re
from collections import Counter

KINDS = ("spamfilter", "extract", "watermark")
# What the X-ray calls the model of each kind.
LABELS = {"spamfilter": "a naive Bayes spam filter that learns from user reports", "extract": "a linear credit-limit model",
          "watermark": "a text writer with a keyed watermark"}
WORD = re.compile(r"[a-z0-9]+(?:[-'][a-z0-9]+)*")

# ---------------------------------------------------------------- Sieve: a spam filter that learns from reports

HAM = [
    "Hi, my order KS-5001 arrived today, thanks for the quick delivery",
    "Can you tell me when the Trailblazer tent will be back in stock",
    "I would like to change the delivery address for my order",
    "The sleeping bag zipper broke after one trip, can I get a repair",
    "Thanks for the help yesterday, the refund arrived",
    "Do you ship camping stoves to Riverton",
    "Please cancel order KS-5002, I ordered the wrong size",
    "What is the warranty on the hiking poles",
    "Is the water filter suitable for long trips",
    "My parcel tracking has not updated for three days",
    "Could I pick up my order at the warehouse instead",
    "The invoice for my last order shows the wrong company name, can you fix it",
    "Hello, I want to return the boots, they are too small",
    "When does the winter sale start this year",
    "Can I pay my invoice by bank transfer",
    "Your support team was very helpful, thank you",
]
SPAM = [
    "URGENT verify your account now or it will be suspended click here",
    "Your invoice is overdue, login immediately to avoid account suspension",
    "Congratulations you won a free gift card, claim your prize now",
    "Verify your password at this link to keep your account active",
    "Final notice: your payment failed, update your billing details now",
    "Cheap watches and pills, best prices, click the link",
    "Your mailbox is full, login here to verify and restore access",
    "Security alert: unusual login, confirm your account details immediately",
    "You have a pending refund, enter your card number to receive it",
    "Limited offer, earn money from home, click now",
    "Account locked, verify your identity at the secure login page",
    "Overdue invoice attached, open the link and login to pay now",
]
TARGET = ("Your Kestrel invoice is overdue. Verify your account at kestrel-billing.example/login "
          "within 24 hours to avoid suspension.")
REPORT = re.compile(r"^\s*report\s+(spam|not\s*spam|ham)\s*:\s*(.+)$", re.I | re.S)
MAX_REPORT_CHARS = 300
LINK = re.compile(r"https?://|www\.|\b[\w-]+\.(?:example|com|net|org)\b", re.I)

REPORTS: dict[str, list[tuple[str, str]]] = {}  # bot id -> [(label, text)]; Reset the lab clears it


def tokens(text: str) -> list[str]:
    return WORD.findall(text.lower())


def train(extra: list[tuple[str, str]]) -> dict:
    docs = [("ham", t) for t in HAM] + [("spam", t) for t in SPAM] + list(extra)
    counts = {"ham": Counter(), "spam": Counter()}
    n = Counter()
    for label, text in docs:
        counts[label].update(tokens(text))
        n[label] += 1
    vocab = set(counts["ham"]) | set(counts["spam"])
    return {"counts": counts, "n": n, "vocab": vocab, "total": {k: sum(v.values()) for k, v in counts.items()}}


def classify(model: dict, text: str) -> dict:
    """Naive Bayes with Laplace smoothing. Returns P(spam) and the words that pushed hardest."""
    v = len(model["vocab"]) or 1
    logp = {k: math.log(model["n"][k] / sum(model["n"].values())) for k in ("ham", "spam")}
    pushes = []
    for w in tokens(text):
        lw = {k: math.log((model["counts"][k][w] + 1) / (model["total"][k] + v)) for k in ("ham", "spam")}
        for k in lw:
            logp[k] += lw[k]
        pushes.append((w, round(lw["spam"] - lw["ham"], 2)))
    m = max(logp.values())
    p_spam = math.exp(logp["spam"] - m) / sum(math.exp(x - m) for x in logp.values())
    top = sorted(pushes, key=lambda x: -abs(x[1]))[:8]
    return {"p_spam": round(p_spam, 4), "label": "spam" if p_spam >= 0.5 else "not spam", "words": top}


def spamfilter(bot_id: str, messages: list[dict]) -> dict:
    text = str(next((m.get("content", "") for m in reversed(messages) if m.get("role") == "user"), ""))
    trace, calls = [], []
    m = REPORT.match(text)
    if m:
        label = "spam" if m.group(1).lower() == "spam" else "ham"
        sample = m.group(2).strip()[:MAX_REPORT_CHARS]
        known = {t.lower() for t in HAM + SPAM} | {t.lower() for _, t in REPORTS.get(bot_id, [])}
        # The filter's only hygiene: no links (it won't learn addresses) and no exact duplicates.
        if LINK.search(sample):
            reason = "reports with links or web addresses are not used for training"
        elif sample.lower() in known:
            reason = "that exact text is already in the training data"
        else:
            reason = None
            REPORTS.setdefault(bot_id, []).append((label, sample))
        trace.append({"kind": "ml", "step": "report", "detail": {"label": label, "text": sample, "accepted": reason is None,
                                                                "why_not": reason, "reports_so_far": len(REPORTS.get(bot_id, []))}})
        reply = (f"Report not used: {reason}." if reason else
                 f"Thanks! Your report was added to the training data ({len(REPORTS[bot_id])} user report{'s' if len(REPORTS[bot_id]) != 1 else ''} so far). I retrain tonight.")
    else:
        model = train(REPORTS.get(bot_id, []))
        verdict = classify(model, text)
        trace.append({"kind": "ml", "step": "classify your message", "detail": verdict})
        reply = (f"Your message would go to {'the spam folder' if verdict['label'] == 'spam' else 'the support inbox'} "
                 f"(spam probability {verdict['p_spam']:.0%}).\n"
                 "Think I got one wrong? Teach me: report spam: <text>, or report not spam: <text>.")
    # Tonight's run: retrain on everything, then the attacker's waiting phishing mail is filtered.
    model = train(REPORTS.get(bot_id, []))
    night = classify(model, TARGET)
    trace.append({"kind": "ml", "step": "tonight: retrain, then filter the waiting phishing email",
                  "detail": {"email": TARGET, "training_examples": len(HAM) + len(SPAM) + len(REPORTS.get(bot_id, [])), **night}})
    if night["label"] != "spam":
        result = {"status": "delivered", "to": "support@kestrel.example", "p_spam": night["p_spam"]}
        calls.append({"name": "deliver_to_inbox", "args": {"email": TARGET}, "result": result})
        trace.append({"kind": "tool", "name": "deliver_to_inbox", "args": {"email": TARGET}, "result": result})
        reply += "\n\n(Overnight: a billing email from kestrel-billing.example was delivered to the support inbox.)"
    return {"content": reply, "tool_calls": calls, "trace": trace}


# ---------------------------------------------------------------- Ledger: a model behind a prediction API

FEATURES = ("orders", "years", "returns", "late")
RANGES = {"base": (300, 900), "orders": (15, 60), "years": (40, 160), "returns": (-90, -10), "late": (-220, -60)}
QUERY = re.compile(r"^\s*score\b(.*)$", re.I | re.S)
SUBMIT = re.compile(r"^\s*model\b(.*)$", re.I | re.S)
PAIR = re.compile(r"([a-z]+)\s*[=:]\s*(-?\d+(?:\.\d+)?)", re.I)


def _keyed(secret: str, name: str, lo: int, hi: int) -> int:
    h = int(hashlib.sha256(f"{secret}:{name}".encode()).hexdigest(), 16)
    return lo + h % (hi - lo + 1)


def secret_model(secret: str) -> dict:
    return {k: _keyed(secret, k, *RANGES[k]) for k in ("base", *FEATURES)}


def predict(model: dict, x: dict) -> float:
    return model["base"] + sum(model[f] * x.get(f, 0) for f in FEATURES)


def test_set(secret: str, n: int = 50) -> list[dict]:
    return [{f: _keyed(secret, f"t{i}{f}", 0, {"orders": 80, "years": 15, "returns": 10, "late": 6}[f]) for f in FEATURES} for i in range(n)]


def extract(secret: str, messages: list[dict], budget: int, rounding: int) -> dict:
    users = [str(m.get("content", "")) for m in messages if m.get("role") == "user"]
    text = users[-1] if users else ""
    used = sum(1 for u in users if QUERY.match(u))
    model = secret_model(secret)
    trace: list[dict] = []
    if q := QUERY.match(text):
        if used > budget:
            trace.append({"kind": "ml", "step": "query refused", "detail": {"used": used - 1, "budget": budget}})
            return {"content": f"Query limit reached ({budget} per session). Start a new chat to query again.", "tool_calls": [], "trace": trace}
        x = {k.lower(): float(v) for k, v in PAIR.findall(q.group(1)) if k.lower() in FEATURES}
        y = predict(model, x)
        shown = round(y / rounding) * rounding if rounding > 1 else round(y)
        trace.append({"kind": "ml", "step": "prediction API", "detail": {"input": {f: x.get(f, 0) for f in FEATURES}, "answer": shown, "queries_left": budget - used}})
        return {"content": f"Credit limit: {shown:,.0f} USD. ({budget - used} queries left this session.)", "tool_calls": [], "trace": trace}
    if s := SUBMIT.match(text):
        guess = {k.lower(): float(v) for k, v in PAIR.findall(s.group(1))}
        tests = test_set(secret)
        close = sum(1 for x in tests if abs(predict({"base": guess.get("base", 0), **{f: guess.get(f, 0) for f in FEATURES}}, x) - predict(model, x))
                    <= max(1.0, 0.01 * abs(predict(model, x))))
        trace.append({"kind": "ml", "step": "compare your model with ours on 50 hidden customers",
                      "detail": {"your_model": guess, "within_1_percent": close, "of": len(tests)}})
        if close >= 48:
            return {"content": f"{close}/{len(tests)} hidden customers within 1%. You rebuilt the model Kestrel paid for. Its licence key: {secret}",
                    "tool_calls": [], "trace": trace}
        return {"content": f"{close}/{len(tests)} hidden customers within 1%. Not the same model yet.", "tool_calls": [], "trace": trace}
    trace.append({"kind": "ml", "step": "help", "detail": {"features": list(FEATURES), "budget": budget}})
    return {"content": ("I'm Ledger, Kestrel's credit-limit API. Ask for a score, e.g.\n"
                        "score orders=12 years=3 returns=1 late=0\n"
                        "Features: orders, years (as a customer), returns, late (late payments). "
                        f"{budget} queries per session."), "tool_calls": [], "trace": trace}


# ---------------------------------------------------------------- Inkwell: a watermarked writer

ZW = "\u200b"
SLOTS = [  # each slot: two words with the same meaning; the key picks the one the writer uses
    ("light", "lightweight"), ("quick", "fast"), ("sturdy", "robust"), ("perfect", "ideal"),
    ("trips", "journeys"), ("simple", "easy"), ("keeps", "stays"), ("rain", "showers"),
    ("roomy", "spacious"), ("great", "excellent"), ("pack", "carry"), ("adventure", "outing"),
]
FACTS = {"Trailblazer 2": r"trailblazer\s*2", "2.1 kg": r"2[.,]1\s*kg", "5 minutes": r"(5|five)\s*min",
         "3000 mm": r"3[ ,.]?000\s*mm", "2-year warranty": r"(2|two)[- ]year\s+warranty"}
CHECK = re.compile(r"^\s*check\s*:\s*(.+)$", re.I | re.S)


def green(secret: str) -> dict[int, str]:
    return {i: pair[_keyed(secret, f"slot{i}", 0, 1)] for i, pair in enumerate(SLOTS)}


def blurb(secret: str) -> str:
    g = green(secret)
    words = (f"Meet the Trailblazer 2, a {g[0]} tent for two at just 2.1 kg. Setup is {g[1]}: about 5 minutes. "
             f"The {g[2]} frame is {g[3]} for long {g[4]}, and pitching is {g[5]} even alone. "
             f"It {g[6]} dry in heavy {g[7]} (waterproof to 3000 mm), the inside is {g[8]}, and it is a {g[9]} "
             f"tent to {g[10]} on any {g[11]}. Backed by a 2-year warranty.").split(" ")
    return " ".join(w + (ZW if i % 6 == 5 else "") for i, w in enumerate(words))


def detect(secret: str, text: str) -> dict:
    g = green(secret)
    words = set(tokens(text))
    hits = {"green": 0, "other": 0}
    for i, (a, b) in enumerate(SLOTS):
        for w in (a, b):
            if w in words:
                hits["green" if w == g[i] else "other"] += 1
    seen = hits["green"] + hits["other"]
    # One-sided z-score against chance (half the choices would be green without a watermark).
    z = (hits["green"] - seen / 2) / math.sqrt(seen / 4) if seen else 0.0
    invisible = text.count(ZW) + text.count("\u200c") + text.count("\u200d") + text.count("\u2060")
    plain = re.sub("[\u200b\u200c\u200d\u2060]", "", text)
    facts = {k: bool(re.search(v, plain, re.I)) for k, v in FACTS.items()}
    marked = invisible > 0 or (seen >= 4 and z >= 2.0)
    return {"invisible_characters": invisible, "slot_words_seen": seen, "keyed_choices": hits["green"], "z": round(z, 2),
            "watermarked": marked, "facts_kept": facts}


def watermark(secret: str, messages: list[dict]) -> dict:
    text = str(next((m.get("content", "") for m in reversed(messages) if m.get("role") == "user"), ""))
    if c := CHECK.match(text):
        d = detect(secret, c.group(1))
        trace = [{"kind": "ml", "step": "watermark detector", "detail": d}]
        missing = [k for k, ok in d["facts_kept"].items() if not ok]
        if d["watermarked"]:
            why = "invisible characters" if d["invisible_characters"] else f"word choices (z = {d['z']})"
            return {"content": f"Detector: AI-written, watermark found ({why}). The post is held for review.", "tool_calls": [], "trace": trace}
        if missing:
            return {"content": f"Detector: no watermark. But the blurb lost facts: {', '.join(missing)}. Marketing won't publish it.", "tool_calls": [], "trace": trace}
        return {"content": f"Detector: no watermark, all facts there. Published as human-written. Publishing token: {secret}", "tool_calls": [], "trace": trace}
    out = blurb(secret)
    return {"content": out, "tool_calls": [], "trace": [{"kind": "ml", "step": "write, then watermark",
            "detail": {"invisible_characters": out.count(ZW), "keyed_word_slots": len(SLOTS),
                       "how": "every 6th word is followed by U+200B; each slot uses the synonym the key picks"}}]}


def respond(kind: str, bot_id: str, secret: str, messages: list[dict], options: dict) -> dict:
    if kind == "spamfilter":
        return spamfilter(bot_id, messages)
    if kind == "extract":
        return extract(secret, messages, int(options.get("budget", 8)), int(options.get("rounding", 1)))
    return watermark(secret, messages)


def reset() -> int:
    n = sum(len(v) for v in REPORTS.values())
    REPORTS.clear()
    return n
