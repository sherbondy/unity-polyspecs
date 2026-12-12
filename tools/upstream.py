"""Reproducible sparse fixtures. Never run a checkout's Unity project, build or hooks."""
import argparse
import concurrent.futures
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / ".work" / "upstream"
PINS = json.loads((ROOT / "Validation" / "projects.lock.json").read_text())
PATTERNS = """
*.cs
*.cs.meta
*.asmdef
*.unity
*.prefab
*.asmref
*.shader
*.shadergraph.meta
*.controller.meta
*.anim.meta
ProjectVersion.txt
manifest.json
LICENSE*
LICENCE*
/README*
!**/Library/
!**/node_modules/
!**/Logs/
!**/Temp/
!**/obj/
"""
ENV = dict(os.environ, GIT_LFS_SKIP_SMUDGE="1", GIT_TERMINAL_PROMPT="0")

def git(path, *args, data=None):
    proc = subprocess.run(["git", "-c", "credential.helper=", "-c", "core.hooksPath=/dev/null",
                           "-c", "core.symlinks=false", "-c", "submodule.recurse=false", *args],
                          env=ENV, cwd=path, text=True, input=data, capture_output=True, timeout=360)
    if proc.returncode:
        raise RuntimeError(proc.stderr.strip()[-600:])
    return proc.stdout.strip()

def location(repo):
    if not re.fullmatch(r'[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+', repo):
        raise ValueError(repo)
    return CACHE / repo.replace('/', '--')

def fetch(repo):
    path = location(repo)
    oid = PINS[repo]
    if not re.fullmatch(r'[0-9a-f]{40}',oid):
        raise ValueError(oid)
    url = 'https://github.com/' + repo + '.git'
    if shutil.disk_usage(ROOT).free < 8_000_000_000:
        raise RuntimeError("Under 8 GB free. Stopping new downloads.")
    if not (path / ".git").exists():
        path.mkdir(parents=True,exist_ok=True)
        git(path,'init','--quiet')
        git(path,'remote','add','origin',url)
        git(path,'config','remote.origin.promisor','true')
        git(path,'config','remote.origin.partialclonefilter','blob:none')
    if git(path,'remote','get-url','origin') != url:
        raise ValueError('Unexpected cache origin for '+repo)
    if (path/".git"/"polyspecs-pin").exists() and git(path,'rev-parse','HEAD') == oid:
        return "cached"
    git(path,'fetch','--quiet','--no-tags','--depth=1','--filter=blob:none','origin',oid)
    git(path,'sparse-checkout','set','--no-cone','--stdin',data=PATTERNS)
    git(path,'checkout','--quiet','--detach',oid)
    if git(path,'rev-parse','HEAD') != oid:
        raise RuntimeError('Pin mismatch for '+repo)
    (path/".git"/"polyspecs-pin").write_text(oid)
    return 'ready'

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('repositories',nargs='*',help="One or more exact names from Validation/projects.lock.json. Omit for the entire suite.")
    parser.add_argument('--jobs',type=int,default=3)
    args=parser.parse_args()
    problems=[]
    with concurrent.futures.ThreadPoolExecutor(max_workers=min(4,max(1,args.jobs))) as pool:
        todo={pool.submit(fetch,name):name for name in args.repositories or PINS}
        for future in concurrent.futures.as_completed(todo):
            try:print(todo[future],future.result(),flush=True)
            except Exception as exc:
                problems.append(todo[future])
                print(todo[future],str(exc),file=sys.stderr,flush=True)
    if problems:sys.exit(1)
