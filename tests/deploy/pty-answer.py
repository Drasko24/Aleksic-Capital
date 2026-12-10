#!/usr/bin/env python3
"""Pokreće komandu u pseudo-terminalu i odgovara na upite redom (create-owner traži TTY).

  python3 pty-answer.py 'Email: =a@b.c' 'Lozinka: =tajna' -- docker compose exec app node scripts/create-owner.mjs

Svaki argument prije `--` je `upit=odgovor`; odgovor se šalje kad se upit pojavi u izlazu. Odgovori se ne ispisuju.
Izlazni kod je kod komande; izlaz komande ide na stdout (upiti uključeni, odgovori ne).
"""
import os, pty, select, sys, time

args = sys.argv[1:]
split = args.index('--')
prompts = [a.split('=', 1) for a in args[:split]]
cmd = args[split + 1:]

pid, fd = pty.fork()
if pid == 0:
    os.execvp(cmd[0], cmd)

buf = b''
deadline = time.time() + 120
idx = 0
out = b''
while True:
    if time.time() > deadline:
        os.kill(pid, 9)
        sys.stderr.write('pty-answer: istekao rok\n')
        sys.exit(124)
    r, _, _ = select.select([fd], [], [], 1)
    if fd in r:
        try:
            chunk = os.read(fd, 4096)
        except OSError:
            break
        if not chunk:
            break
        buf += chunk
        out += chunk
        if idx < len(prompts) and prompts[idx][0].encode() in buf:
            os.write(fd, (prompts[idx][1] + '\n').encode())
            buf = b''
            idx += 1
_, status = os.waitpid(pid, 0)
sys.stdout.write(out.decode(errors='replace').replace('\r', ''))
sys.exit(os.waitstatus_to_exitcode(status))
