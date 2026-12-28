# Staging-Only Migration 0015 Runner (DO NOT USE WITH PRODUCTION gaevrblykunymdothkoi)
param(
  [string]$EnvFile = ".env.staging.local",
  [switch]$DryRun
)

$ErrorActionPreference = "Stop"
$ProdRef = "gaevrblykunymdothkoi"

if (-not (Test-Path $EnvFile)) {
  throw "Missing $EnvFile. Copy .env.staging.example to $EnvFile and set disposable staging credentials."
}

$envMap = @{}
Get-Content $EnvFile | ForEach-Object {
  if ($_ -match '^\s*([A-Za-z0-9_]+)\s*=\s*(.*)$') {
    $envMap[$matches[1]] = $matches[2].Trim()
  }
}

$ref = $envMap["STAGING_SUPABASE_PROJECT_REF"]
$url = $envMap["STAGING_SUPABASE_URL"]
$dbUrl = $envMap["STAGING_DB_URL"]

if (-not $ref -or -not $url -or -not $dbUrl) {
  throw "STAGING_SUPABASE_PROJECT_REF, STAGING_SUPABASE_URL, and STAGING_DB_URL must be set in $EnvFile."
}

if ($ref -eq $ProdRef -or $url -match $ProdRef -or $dbUrl -match $ProdRef) {
  throw "SAFETY ABORT: Production project reference ($ProdRef) detected in staging config!"
}

if (Test-Path "supabase\.temp\project-ref") {
  $linkedRef = (Get-Content "supabase\.temp\project-ref" -Raw).Trim()
  if ($linkedRef -eq $ProdRef) {
    Write-Warning "Note: supabase/.temp/project-ref is linked to production ($ProdRef). This script uses explicit --db-url and does NOT use --linked."
  }
}

Write-Host "Staging precheck passed for disposable ref: $ref"
if ($DryRun) {
  Write-Host "DryRun enabled. No SQL executed."
  exit 0
}

Write-Host "Ready to apply baseline 0001-0014 and 0015_dynamic_storefront_foundation_final.sql via explicit --db-url (staging only)."
