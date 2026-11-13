# Operator-only localhost restore drill. Never points at production.
[CmdletBinding()]
param(
  [Parameter(Mandatory=$true)][string]$BackupFile,
  [Parameter(Mandatory=$true)][string]$BackupSha256,
  [Parameter(Mandatory=$true)][ValidatePattern('^koshiyam_restore_[a-z0-9_]{4,40}$')][string]$TargetDatabase
)
$ErrorActionPreference = 'Stop'
if ($env:PGHOST -notin @('127.0.0.1','localhost','::1')) {
  throw 'Restore requires PGHOST=localhost. Remote targets are prohibited.'
}
if ($env:PGPORT -ne '5432') { throw 'Restore requires local port 5432.' }
$file = [IO.Path]::GetFullPath($BackupFile)
if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { throw 'Backup not found.' }
if ($BackupSha256 -notmatch '^[a-fA-F0-9]{64}$') { throw 'Invalid SHA-256.' }
if ((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -ne $BackupSha256) {
  throw 'Backup checksum mismatch. Restore forbidden.'
}
$restore = Get-Command pg_restore -ErrorAction Stop
$psql = Get-Command psql -ErrorAction Stop
if ((& $restore.Source --version | Out-String) -notmatch 'PostgreSQL\)\s+17\.') {
  throw 'PostgreSQL 17 pg_restore required.'
}
# Target must be pre-created by operator and contain no application tables.
$tables = & $psql.Source -X -A -t -v ON_ERROR_STOP=1 -h 127.0.0.1 -p 5432 -d $TargetDatabase -c "SELECT count(*) FROM pg_tables WHERE schemaname NOT IN ('pg_catalog','information_schema');"
if ($LASTEXITCODE -ne 0 -or ($tables | Out-String).Trim() -ne '0') {
  throw 'Local restore target must exist and contain no application tables.'
}
& $restore.Source --exit-on-error --single-transaction --no-owner --no-privileges -h 127.0.0.1 -p 5432 -d $TargetDatabase $file
if ($LASTEXITCODE -ne 0) { throw "Restore failed. Discard test DB (exit $LASTEXITCODE)." }
Write-Host 'Restore to isolated local DB completed; Supabase-specific auth/RLS parity remains to be tested.'
