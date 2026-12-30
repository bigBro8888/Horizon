# One-shot production setup for content push API.
# Prerequisites: wrangler logged in (npx wrangler login)
# Reads API key from .secrets/content_api_key.txt (never prints it).

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

$keyFile = Join-Path $Root ".secrets\content_api_key.txt"
if (-not (Test-Path $keyFile)) {
  throw "Missing $keyFile — generate a key first."
}
$key = (Get-Content $keyFile -Raw).Trim()
if ($key.Length -lt 24) {
  throw "CONTENT_API_KEY in $keyFile looks too short."
}

$example = Join-Path $Root "wrangler.toml.example"
$toml = Join-Path $Root "wrangler.toml"
if (-not (Test-Path $toml)) {
  if (-not (Test-Path $example)) { throw "Missing wrangler.toml.example" }
  Copy-Item $example $toml
  Write-Host "Created wrangler.toml from example."
  Write-Host "EDIT wrangler.toml: replace database_id with the real D1 Database ID from Cloudflare, then re-run this script."
  exit 2
}

$tomlText = Get-Content $toml -Raw
if ($tomlText -match "替换|REPLACE|changeme|将这里") {
  Write-Host "wrangler.toml still has a placeholder database_id. Fill in the real D1 ID and re-run."
  exit 2
}

Write-Host "Applying D1 migrations to nowai-admin (remote)..."
npx --yes wrangler d1 migrations apply nowai-admin --remote
if ($LASTEXITCODE -ne 0) { throw "D1 migration failed" }

Write-Host "Setting Cloudflare Pages secret CONTENT_API_KEY (value not printed)..."
$key | npx --yes wrangler pages secret put CONTENT_API_KEY --project-name=horizon
if ($LASTEXITCODE -ne 0) { throw "Failed to set CONTENT_API_KEY on Cloudflare Pages" }

Write-Host "Done."
Write-Host "Next: set the SAME key as GitHub Actions secret CONTENT_API_KEY (Settings → Secrets)."
Write-Host "Then redeploy Pages if secrets do not take effect immediately."
Write-Host "Smoke: GET https://nowainews.com/api/push"
