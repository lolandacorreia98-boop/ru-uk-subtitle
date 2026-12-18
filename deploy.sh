#!/usr/bin/env bash
# 用法：先 gh auth login，再 ./deploy.sh <GitHub账号> [仓库名]
set -euo pipefail
OWNER="${1:?用法: ./deploy.sh <GitHub账号> [仓库名]}"
REPO="${2:-ru-uk-subtitle-site}"
WEBM_DIR="${WEBM_DIR:-$HOME/workspace/resource-library/media/webm}"
cd "$(dirname "$0")"
sed -i.bak "s#OWNER/REPO#$OWNER/$REPO#" assets/js/config.js && rm -f assets/js/config.js.bak
[ -d .git ] || git init -b main
git add -A && git commit -m "俄乌字幕站 GitHub 版" || true
gh repo create "$OWNER/$REPO" --public --source=. --remote=origin --push 2>/dev/null || git push -u origin main
# 开启 Pages（main 分支根目录）
gh api -X POST "repos/$OWNER/$REPO/pages" -f "source[branch]=main" -f "source[path]=/" 2>/dev/null || true
# WebM 分两个 Release 上传（断点续传：已存在的跳过）
python3 - "$OWNER/$REPO" "$WEBM_DIR" <<'PY'
import json, subprocess, sys, pathlib
repo, webm = sys.argv[1], pathlib.Path(sys.argv[2])
man = json.load(open("webm-manifest.json"))
for tag, names in man["releases"].items():
    subprocess.run(["gh","release","create",tag,"--repo",repo,"--title",tag,"--notes","透明动画 WebM"], check=False)
    have = subprocess.run(["gh","release","view",tag,"--repo",repo,"--json","assets","-q",".assets[].name"],
                          capture_output=True, text=True).stdout.split()
    todo = [str(webm/n) for n in names if n not in set(have)]
    print(tag, "待传", len(todo), "/", len(names))
    for i in range(0, len(todo), 50):
        subprocess.run(["gh","release","upload",tag,"--repo",repo,"--clobber"]+todo[i:i+50], check=True)
PY
echo "站点地址（Pages 生效约需1分钟）: https://$OWNER.github.io/$REPO/"
