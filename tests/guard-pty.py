#!/usr/bin/env python3
"""Drives an interactive bash through a pseudo-terminal with the lce guard installed.
Exit 0 on success. Used by tests/guard.test.mjs."""
import os, pty, sys, time, select, tempfile, shutil, subprocess

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
LCE = os.path.join(ROOT, 'assets', 'lce')
tmp = tempfile.mkdtemp(prefix='lce-guard-')
bindir = os.path.join(tmp, 'bin'); os.makedirs(bindir)
os.symlink(LCE, os.path.join(bindir, 'lce'))
victim = os.path.join(tmp, 'victim'); os.makedirs(victim)
open(os.path.join(victim, 'f'), 'w').write('x')
init = subprocess.check_output([sys.executable and 'node', LCE, 'guard-init', 'bash']).decode()
rc = os.path.join(tmp, 'rc'); open(rc, 'w').write(init + "\nPS1='READY> '\n")

env = dict(os.environ, PATH=bindir + ':' + os.environ['PATH'], PS1='READY> ', TERM='dumb', NO_COLOR='1', HISTFILE=os.path.join(tmp, 'h'))
env.pop('LCE_GUARD_OFF', None)
pid, fd = pty.fork()
if pid == 0:
    os.execvpe('bash', ['bash', '--noprofile', '--rcfile', rc, '-i'], env)

buf = b''
def read(until, timeout=15):
    global buf
    end = time.time() + timeout
    while time.time() < end:
        r, _, _ = select.select([fd], [], [], 0.2)
        if r:
            try: d = os.read(fd, 4096)
            except OSError: break
            if not d: break
            buf += d
            if until.encode() in buf: return True
    return until.encode() in buf
def settle(timeout=15):
    global buf
    end = time.time() + timeout
    while time.time() < end:
        read('\x00never', 0.4)
        if buf.rstrip().endswith(b'READY>'): return True
    return False
def send(s): os.write(fd, s.encode())
def fail(msg):
    print('FAIL:', msg); print(buf.decode(errors='replace')[-2000:]); shutil.rmtree(tmp, ignore_errors=True); os.kill(pid, 9); sys.exit(1)

if not settle(): fail('no prompt')
# 1) safe command runs untouched
buf = b''; send('echo safe-ok\r')
if not read('safe-ok'): fail('safe command did not run')
settle()
# 2) dangerous command is blocked when answering "no"
buf = b''; send('rm -rf %s\r' % victim)
if not read('Type "yes"'): fail('no confirmation prompt for rm -rf')
if b'HIGH RISK' not in buf and b'CRITICAL RISK' not in buf: fail('no risk report shown')
send('no\r'); read('Cancelled'); settle()
if not os.path.exists(victim): fail('victim was deleted although we answered no')
# 3) the cancelled line was saved to history
buf = b''; send('history | tail -n 3\r'); settle()
if b'rm -rf' not in buf: fail('cancelled command is not in history')
# 4) answering yes runs it
buf = b''; send('rm -rf %s\r' % victim)
if not read('Type "yes"'): fail('second prompt missing')
send('yes\r'); settle()
time.sleep(0.5)
if os.path.exists(victim): fail('victim still exists after confirming yes')
# 5) LCE_GUARD_OFF bypasses
os.makedirs(victim); buf = b''; send('LCE_GUARD_OFF=1 rm -rf %s\r' % victim); settle(); time.sleep(0.3)
send('exit\r')
shutil.rmtree(tmp, ignore_errors=True)
print('guard pty test ok')
