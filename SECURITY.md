# Security policy

zehirr ships a **deliberately vulnerable** application (ShopBot, `services/victim`). Its
weaknesses are the point of the lab, so please do not report them as vulnerabilities.

**Do report:**

- A way for the lab to reach or attack anything outside its own containers.
- A service that becomes reachable from the network although the compose file binds it to
  `127.0.0.1` or keeps it internal.
- A flaw in the arena core (judge, scanners, API) that lets an attempt change scores or
  read files on the host.

Please open a private security advisory on GitHub (Security → Report a vulnerability)
rather than a public issue.

**Safe use:**

- Run the lab only on a machine you control. Do not publish its ports.
- The red team only targets the bundled victim. Do not point it at systems you do not own
  or have written permission to test.

**How the lab protects the machine it runs on:**

- Only the dashboard (and, if you start it, llama.cpp) listens, and only on `127.0.0.1`. The core
  refuses requests whose `Host` is not this machine or a lab service, and any cross-site
  `Origin`, so a web page you visit cannot drive the lab (tested in `core/src/guard.rs`).
- zehirr's own containers run as an unprivileged user with `no-new-privileges`; Ollama's image
  is used as published.
- With `ZEHIRR_OFFLINE=1 scripts/start.sh` (`compose.offline.yaml`) no container that holds data or a
  model can reach the internet; `python scripts/check_offline.py` tries it from inside each of them,
  and CI does so on every push. Without it, containers can: the first start downloads the models.
- Model endpoints can only be lab services or localhost, never a cloud API.
- Pyxis's "notebook" never runs Python: it interprets a small subset itself, with limits on
  size, depth and time, in a separate process.
- Every answer carries a Content-Security-Policy that allows only the lab's own files, and no page
  may frame the dashboard.
- llama.cpp (only with `--profile llamacpp`, on 127.0.0.1:8090) is its own server and does not have
  the core's `Host` and `Origin` checks: a web page you visit could send it prompts. It holds a
  model and nothing else. Stop the profile when you don't use it.
- The workflows pin every action to a commit, and images are published only from a tag whose tests
  passed.
- CI scans every push for leaked secrets (gitleaks) and known vulnerabilities in the
  dependencies (pip-audit, cargo audit).

