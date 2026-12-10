#!/bin/bash
# Commits and pushes a checkpoint: refreshes azahar.patch and the copy of win-scripts in the repo.
#   usage: checkpoint.sh <file with the commit message>
set -e
R=/c/Users/lutra/git/baselines/gaemboy-3ds-web
cd $R/third_party/azahar-full
git ls-files --others --exclude-standard src | xargs -r git add -N 2>/dev/null
git diff --ignore-submodules=all > ../../azahar-web/patches/azahar.patch 2>/dev/null
cd $R
MSYS_NO_PATHCONV=1 robocopy 'C:\Users\lutra\git\baselines\win-scripts' 'C:\Users\lutra\git\baselines\gaemboy-3ds-web\win-scripts' /MIR /XD lan-cert reports node_modules /XF '*.log' '*.output' .mark > /dev/null || [ $? -lt 8 ]
git add -A azahar-web win-scripts server docs README.md FORK-NOTES.md .gitignore .dockerignore
git status --short
git diff --cached --name-only | grep -iE 'lan-cert|reports/|\.log$|\.3ds$|\.pem$|\.key$' && { echo 'refusing: private file staged'; exit 1; }
git commit -q -F "$1"
git push -q github master:main
git log --oneline -1
