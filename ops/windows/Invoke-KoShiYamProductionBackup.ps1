# Manual, operator-only production logical backup. No upload, migration, or production DDL.
# Requires PostgreSQL 17 client tools and encrypted private output storage.
# Read README before running; do not paste database credentials into chat.
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)][string]$OutputDirectory
)
$ErrorActionPreference = 'Stop'
$project = 'vrmcostsvticqtyqycky'
$expectedHost = "db.$project.supabase.co"
if ($env:PGHOST -ne $expectedHost) {
  throw "Refusing backup: PGHOST must be the exact KoShiYam production direct database host."
}
if ($env:PGSSLMODE -ne 'verify-full') {
  throw 'Refusing backup: PGSSLMODE must be verify-full with a trusted CA certificate.'
}
foreach ($key in @('PGUSER', 'PGDATABASE', 'PGPORT')) {
  if (-not [Environment]::GetEnvironmentVariable($key)) {
    throw "Missing PostgreSQL connection variable: $key"
  }
}
if ($env:PGDATABASE -ne 'postgres') {
  throw 'Refusing backup: PGDATABASE must be postgres.'
}
$pgDump = Get-Command pg_dump -ErrorAction Stop
$versionText = (& $pgDump.Source --version | Out-String)
if ($versionText -notmatch 'PostgreSQL\)\s+17\.') {
  throw 'PostgreSQL 17 pg_dump required for the 17.x production database.'
}
$dest = [IO.Path]::GetFullPath($OutputDirectory)
if (-not (Test-Path -LiteralPath $dest -PathType Container)) {
  throw 'Destination directory must already exist on owner-verified encrypted private storage.'
}
$repo = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
if ($dest.TrimEnd('\', '/') -eq $repo.TrimEnd('\', '/') -or
    $dest.StartsWith($repo.TrimEnd('\', '/') + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
  throw 'Refusing to write sensitive backup inside the repository.'
}
$timestamp = [DateTime]::UtcNow.ToString('yyyyMMddTHHmmssZ')
$archive = Join-Path $dest "koshiyam-prod-$timestamp.dump"
$receipt = Join-Path $dest "koshiyam-prod-$timestamp.receipt.json"
if (Test-Path -LiteralPath $archive) { throw 'Archive already exists; never overwrite a backup.' }
try {
  # pg_dump inherits PG* variables from this process. Credentials are not arguments.
  & $pgDump.Source -Fc --no-owner --no-privileges --file=$archive
  if ($LASTEXITCODE -ne 0) { throw "pg_dump failed (exit code $LASTEXITCODE)." }
  $file = Get-Item -LiteralPath $archive
  if ($file.Length -lt 1024) { throw 'Backup is unexpectedly small.' }
  $digest = (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant()
  # Local integrity only. A successful dump is NOT evidence that restore will work.
  [ordered]@{
    project_id = $project
    captured_at = [DateTime]::UtcNow.ToString('o')
    path = $file.FullName
    bytes = $file.Length
    sha256 = $digest
    tool = $versionText.Trim()
    encrypted_storage_verified = $false
    actual_restore_verified = $false
    production_migrations_approved = $false
  } | ConvertTo-Json | Set-Content -LiteralPath $receipt -Encoding utf8 -NoNewline
  Write-Host "Backup written to private local path: $archive"
  Write-Host "Receipt (not approval): $receipt"
  Write-Host 'Before any migration, operator MUST verify encryption and independently restore this backup.'
} catch {
  if (Test-Path -LiteralPath $archive) {
    Remove-Item -LiteralPath $archive -Force
  }
  throw
}
