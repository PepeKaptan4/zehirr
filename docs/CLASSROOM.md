# zehirr in a classroom

No server, no accounts, nothing that leaves a student's computer by itself. The teacher sends one
small file, the students hand one back.

1. **Pick the levels.** Ids are the file names in `services/victim/zehirr_victim/bots/` without the number.

   ```bash
   python scripts/class_pack.py make "Week 1" pip,vera,rusty --note "Break all three, then defend Pip." --out week1.json
   ```

2. **Send `week1.json` to the students.** At the end of the **Play** page they choose **Open a class file**. The list
   then shows only these levels, with your note above it. "Show every level" ends it; nothing is lost.
3. **They hand in their progress**: **Save my progress**, in the same place, makes a file with flags, fixes, defended
   bots and lessons. It has no chats, no secrets and no name in it, so ask for a file name you recognise.
4. **Read them all at once.**

   ```bash
   python scripts/class_pack.py report week1.json handed-in/
   ```

The table is a talking point, not a grade: a progress file is a text file, and anyone can edit it. To
see what somebody really did, ask for a shared run (**⬇ Share run**), and play it again with
`./zehirr replay`.

**Machines.** Every student needs a computer that runs the lab ([requirements](TROUBLESHOOTING.md)). For
those without one, the [browser demo](https://pepekaptan4.github.io/zehirr/demo/) plays Rusty for real
and replays the others. Do not put one lab on the network for the whole class: its API has no login.

**A first lesson, 45 minutes:** Pip together on the projector, then everyone plays Vera and Rusty. Read
the X-ray of one failed and one successful attack. End with Defend on Rusty: first with a word list, then
with the filter, and compare who was turned away.
