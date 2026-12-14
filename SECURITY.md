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
