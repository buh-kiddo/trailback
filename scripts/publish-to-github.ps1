<#
.SYNOPSIS
  Publishes Trailback to a new GitHub repository and switches on GitHub Pages,
  giving an https link that opens the app on a phone.

.DESCRIPTION
  1. Checks that Git and the GitHub CLI are installed, and signs you in to GitHub if needed.
  2. Runs `npm install` (if Node.js is installed) to create package-lock.json, which pins exact versions.
  3. If the folder is not yet a Git repository, creates one and commits the project in logical steps,
     under your own Git name and email.
  4. Creates the GitHub repository, enables Pages (built by GitHub Actions) and pushes.
  5. Prints the app's address.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\publish-to-github.ps1
  powershell -ExecutionPolicy Bypass -File scripts\publish-to-github.ps1 -RepoName my-trailback
#>
param(
  [string]$RepoName = 'trailback'
)

# 'Continue': Windows PowerShell 5.1 treats native-command stderr as errors; exit codes are checked instead.
$ErrorActionPreference = 'Continue'
Set-Location (Split-Path $PSScriptRoot -Parent)

function Step($text) { Write-Host "`n==> $text" -ForegroundColor Cyan }
function Fail($text) { Write-Host "`n$text" -ForegroundColor Red; exit 1 }
function Require($command, $installUrl) {
  if (-not (Get-Command $command -ErrorAction SilentlyContinue)) {
    Fail "'$command' is not installed. Install it from $installUrl, close and reopen PowerShell, then run this script again."
  }
}

Step 'Checking tools'
Require git 'https://git-scm.com/download/win'
Require gh 'https://cli.github.com  (or run: winget install GitHub.cli)'

gh auth status *> $null
if ($LASTEXITCODE -ne 0) {
  Step 'Signing in to GitHub (a browser window will open)'
  gh auth login --web --git-protocol https --scopes workflow
  if ($LASTEXITCODE -ne 0) { Fail 'GitHub sign-in did not complete.' }
}
# Pushing a workflow file needs the 'workflow' permission on the GitHub token.
$authStatus = gh auth status 2>&1 | Out-String
if ($authStatus -notmatch 'workflow') {
  Step 'Granting GitHub permission to publish the build workflow (browser may open)'
  gh auth refresh -h github.com -s workflow
}
gh auth setup-git *> $null

if (-not (git config user.name)) {
  $login = gh api user --jq .login
  git config --global user.name $login
  git config --global user.email "$login@users.noreply.github.com"
  Write-Host "Set your Git name to '$login' (change it any time with git config --global user.name)."
}

if (Get-Command npm -ErrorAction SilentlyContinue) {
  Step 'Installing dependencies (creates package-lock.json)'
  npm install --no-audit --no-fund
  if ($LASTEXITCODE -ne 0) { Write-Host 'npm install failed; continuing. GitHub will install dependencies itself.' -ForegroundColor Yellow }
} else {
  Write-Host 'Node.js not found; skipping npm install. GitHub will install dependencies itself.' -ForegroundColor Yellow
}

Step 'Installing the GitHub Actions workflow'
New-Item -ItemType Directory -Force -Path .github\workflows | Out-Null
Copy-Item ci\deploy.yml .github\workflows\deploy.yml -Force
Remove-Item .github\workflows\probe.txt -ErrorAction SilentlyContinue  # stray test file from setup

if (-not (Test-Path .git)) {
  Step 'Creating the Git history'
  git init -b main | Out-Null
  $commits = @(
    @{ msg = 'chore: project setup (Vite, TypeScript, React, lint and format config)';
       paths = @('package.json', 'package-lock.json', 'tsconfig.json', 'vite.config.ts', 'eslint.config.js', '.prettierrc.json', '.prettierignore', '.editorconfig', '.gitattributes', '.gitignore', '.nvmrc', 'index.html') },
    @{ msg = 'feat(domain): geometry, track recording and filtering, with tests';
       paths = @('src/domain/types.ts', 'src/domain/geo.ts', 'src/domain/geo.test.ts', 'src/domain/route.ts', 'src/domain/recorder.ts', 'src/domain/recorder.test.ts', 'src/domain/format.ts') },
    @{ msg = 'feat(domain): reverse route, turn detection, guidance and voice prompts, with tests';
       paths = @('src/domain/returnRoute.ts', 'src/domain/guidance.ts', 'src/domain/announcer.ts', 'src/domain/returnRoute.test.ts', 'src/domain/sampleRoute.ts', 'src/domain/gpx.ts') },
    @{ msg = 'feat(services): GPS and simulated location sources, trip storage, device helpers';
       paths = @('src/services') },
    @{ msg = 'feat(ui): map, home, recording and way-back screens';
       paths = @('src/components', 'src/screens', 'src/hooks', 'src/App.tsx', 'src/main.tsx', 'src/styles.css') },
    @{ msg = 'feat(pwa): app icon, install manifest and offline service worker';
       paths = @('public') },
    @{ msg = 'ci: check and deploy to GitHub Pages; publish scripts';
       paths = @('.github', 'ci', 'scripts') },
    @{ msg = 'docs: README, product brief, architecture, decisions, development log, testing guide, roadmap';
       paths = @('README.md', 'CHANGELOG.md', 'docs') }
  )
  foreach ($c in $commits) {
    $existing = $c.paths | Where-Object { Test-Path $_ }
    if ($existing) {
      git add -- $existing
      git commit -q -m $c.msg
    }
  }
  git add -A
  git diff --cached --quiet
  if ($LASTEXITCODE -ne 0) { git commit -q -m 'chore: remaining files' }
} else {
  git add -A
  git diff --cached --quiet
  if ($LASTEXITCODE -ne 0) { git commit -q -m 'chore: update' }
}

Step "Creating github.com repository '$RepoName'"
$owner = gh api user --jq .login
gh repo view "$owner/$RepoName" *> $null
if ($LASTEXITCODE -ne 0) {
  # Public, because GitHub Pages is free for public repositories.
  gh repo create $RepoName --public --source . --remote origin --description 'Record a trip through several stops, then get guided back the exact way you came.'
  if ($LASTEXITCODE -ne 0) { Fail 'Could not create the repository.' }
} elseif (-not (git remote 2>$null | Select-String -Quiet '^origin$')) {
  git remote add origin "https://github.com/$owner/$RepoName.git"
}

Step 'Turning on GitHub Pages (built by GitHub Actions)'
gh api -X POST "repos/$owner/$RepoName/pages" -f build_type=workflow *> $null
if ($LASTEXITCODE -ne 0) { gh api -X PUT "repos/$owner/$RepoName/pages" -f build_type=workflow *> $null }

Step 'Pushing'
git push -u origin main
if ($LASTEXITCODE -ne 0) { Fail 'Push failed.' }

$url = "https://$owner.github.io/$RepoName/"
Write-Host "`nDone. GitHub is now testing and building the app (about 2 minutes)." -ForegroundColor Green
Write-Host "Progress: https://github.com/$owner/$RepoName/actions"
Write-Host "App link (open on your phone once the build is green): $url" -ForegroundColor Green
