#!/usr/bin/env python3
"""Push this project directory to a public GitHub repo via Git Trees API."""
import base64, json, os, sys, urllib.request, urllib.error
sys.path.insert(0, "/opt/muse/skills/custom-connector-setup/bin")
from dynamic_credentials import add_surrogate_to_request, read_json_response

API = "https://api.github.com"
CONNECTOR = "custom.github-pat"
REPO = "virtual-star-agency"
DESC = "虚拟明星经纪平台 — AI 演员资产与虚拟明星设计工作台（短剧/广告/音乐/IP）"
COMMIT_MSG = sys.argv[1] if len(sys.argv) > 1 else "虚拟明星经纪平台：产品设计、工作台架构、竞品盘点与路线图"

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        raise RuntimeError("redirect refused")

def call(method, path, body=None):
    req = urllib.request.Request(API + path, method=method)
    req.add_header("Accept", "application/vnd.github+json")
    req.add_header("X-GitHub-Api-Version", "2022-11-28")
    data = None
    if body is not None:
        data = json.dumps(body).encode()
        req.add_header("Content-Type", "application/json")
    add_surrogate_to_request(req, CONNECTOR, allowed_hosts=["api.github.com"])
    try:
        with urllib.request.build_opener(NoRedirect()).open(req, data=data, timeout=60) as r:
            return r.status, read_json_response(r)
    except urllib.error.HTTPError as e:
        try:
            payload = json.loads(e.read().decode() or "{}")
        except Exception:
            payload = {}
        return e.code, payload

def main():
    root = os.path.dirname(os.path.abspath(__file__))
    status, me = call("GET", "/user")
    if status != 200:
        print(json.dumps({"ok": False, "step": "verify_user", "status": status, "error": me.get("message")}, ensure_ascii=False)); return 1
    owner = me["login"]
    status, repo = call("GET", f"/repos/{owner}/{REPO}")
    created = False
    if status == 404:
        status, repo = call("POST", "/user/repos", {
            "name": REPO, "private": False, "description": DESC, "auto_init": False})
        created = status == 201
        if not created:
            print(json.dumps({"ok": False, "step": "create_repo", "status": status, "error": repo.get("message")}, ensure_ascii=False)); return 1
    elif status != 200:
        print(json.dumps({"ok": False, "step": "get_repo", "status": status, "error": repo.get("message")}, ensure_ascii=False)); return 1
    # ensure public + description
    call("PATCH", f"/repos/{owner}/{REPO}", {"private": False, "description": DESC,
         "topics": ["ai-actor", "virtual-star", "character-design", "ai-short-drama", "actor-asset"]})
    status, ref0 = call("GET", f"/repos/{owner}/{REPO}/git/ref/heads/main")
    if status != 200:
        s2, seed = call("PUT", f"/repos/{owner}/{REPO}/contents/.gitkeep", {
            "message": "init", "content": base64.b64encode(b"").decode()})
        if s2 not in (200, 201):
            print(json.dumps({"ok": False, "step": "seed", "status": s2, "error": seed.get("message")}, ensure_ascii=False)); return 1
    files = []
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in dirnames if d not in (".git", "node_modules", "__pycache__")]
        for fn in filenames:
            full = os.path.join(dirpath, fn)
            files.append((os.path.relpath(full, root), full))
    files.sort()
    tree = []
    for rel, full in files:
        with open(full, "rb") as f:
            content = base64.b64encode(f.read()).decode()
        status, blob = call("POST", f"/repos/{owner}/{REPO}/git/blobs",
                            {"content": content, "encoding": "base64"})
        if status != 201:
            print(json.dumps({"ok": False, "step": "blob", "file": rel, "status": status, "error": blob.get("message")}, ensure_ascii=False)); return 1
        tree.append({"path": rel, "mode": "100644", "type": "blob", "sha": blob["sha"]})
    parents = []
    status, ref = call("GET", f"/repos/{owner}/{REPO}/git/ref/heads/main")
    if status == 200:
        parents = [ref["object"]["sha"]]
    status, tree_obj = call("POST", f"/repos/{owner}/{REPO}/git/trees", {"tree": tree})
    if status != 201:
        print(json.dumps({"ok": False, "step": "tree", "status": status, "error": tree_obj.get("message")}, ensure_ascii=False)); return 1
    status, commit = call("POST", f"/repos/{owner}/{REPO}/git/commits", {
        "message": COMMIT_MSG, "tree": tree_obj["sha"], "parents": parents})
    if status != 201:
        print(json.dumps({"ok": False, "step": "commit", "status": status, "error": commit.get("message")}, ensure_ascii=False)); return 1
    if parents:
        status, ref = call("PATCH", f"/repos/{owner}/{REPO}/git/refs/heads/main",
                           {"sha": commit["sha"], "force": False})
    else:
        status, ref = call("POST", f"/repos/{owner}/{REPO}/git/refs",
                           {"ref": "refs/heads/main", "sha": commit["sha"]})
    if status not in (200, 201):
        print(json.dumps({"ok": False, "step": "ref", "status": status, "error": ref.get("message")}, ensure_ascii=False)); return 1
    status, repo2 = call("GET", f"/repos/{owner}/{REPO}")
    status, contents = call("GET", f"/repos/{owner}/{REPO}/contents")
    names = [c["name"] for c in contents] if status == 200 and isinstance(contents, list) else []
    print(json.dumps({"ok": True, "owner": owner, "repo": REPO, "created": created,
                      "private": repo2.get("private"), "html_url": repo2.get("html_url"),
                      "commit": commit["sha"], "files": [r for r, _ in files],
                      "root_contents": names}, ensure_ascii=False))
    return 0

if __name__ == "__main__":
    sys.exit(main())
