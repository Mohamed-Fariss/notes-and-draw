# Builds the app and publishes it to https://notes-and-draw.github.io/
# Requires Node.js, git and the GitHub CLI, signed in with `gh auth login`.

$ErrorActionPreference = "Stop"

$siteRepo = "notes-and-draw/notes-and-draw.github.io"
$root = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$siteDir = Join-Path ([System.IO.Path]::GetTempPath()) ("notes-and-draw-site-" + [guid]::NewGuid())

function Invoke-Native {
    param([string]$Command, [string[]]$Arguments)
    & $Command @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "$Command failed with exit code $LASTEXITCODE"
    }
}

Push-Location $root
try {
    Write-Host "==> Building..."
    Invoke-Native "npm" @("run", "build")

    $login = Invoke-Native "gh" @("api", "user", "--jq", ".login")
    $userId = Invoke-Native "gh" @("api", "user", "--jq", ".id")
    $source = Invoke-Native "git" @("rev-parse", "--short", "HEAD")

    Write-Host "==> Publishing to $siteRepo..."
    $auth = @("-c", "credential.helper=", "-c", "credential.helper=!gh auth git-credential")
    Invoke-Native "git" ($auth + @("clone", "--quiet", "https://github.com/$siteRepo.git", $siteDir))

    # Replace the published files with the new build
    Get-ChildItem -LiteralPath $siteDir -Force |
        Where-Object { $_.Name -ne ".git" } |
        Remove-Item -Recurse -Force
    Copy-Item -Path (Join-Path $root "dist\*") -Destination $siteDir -Recurse

    Set-Location $siteDir
    Invoke-Native "git" @("add", "--all")
    if (-not (Invoke-Native "git" @("status", "--porcelain"))) {
        Write-Host "==> Nothing changed, the site is already up to date."
        return
    }
    $author = @("-c", "user.name=$login", "-c", "user.email=$userId+$login@users.noreply.github.com")
    Invoke-Native "git" ($author + @("commit", "--quiet", "-m", "Deploy $source"))
    Invoke-Native "git" ($auth + @("push", "--quiet", "origin", "HEAD:main"))
    Write-Host "==> Done. The site updates in about a minute."
} finally {
    Pop-Location
    if (Test-Path -LiteralPath $siteDir) {
        Remove-Item -LiteralPath $siteDir -Recurse -Force
    }
}
