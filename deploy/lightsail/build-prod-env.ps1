# Builds /opt/orumi/engine.env content locally (stdout). Never commit output.
$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$src = Join-Path $repoRoot 'engine\.env'
if (-not (Test-Path $src)) { throw "Missing $src" }

$overrides = @{
  'NODE_ENV' = 'production'
  'STASH_LOCAL' = '0'
  'PORT' = '5000'
  'STASH_PRODUCT_ORIGIN' = 'https://orumi.live'
  'STASH_IMAGE_PROXY_ORIGIN' = 'https://api.orumi.live'
  'STASH_VAULTS_ENABLED' = '1'
  'STASH_AI_PROVIDER' = 'bedrock'
  'AWS_REGION' = 'us-east-1'
  'POSTHOG_HOST' = 'https://us.i.posthog.com'
}

$map = @{}
Get-Content $src | ForEach-Object {
  if ($_ -match '^\s*([A-Za-z_][A-Za-z0-9_]*)=(.*)$') {
    $map[$Matches[1]] = $Matches[2]
  }
}
foreach ($k in $overrides.Keys) { $map[$k] = $overrides[$k] }
$map.Remove('STASH_LOCAL') | Out-Null
$map['STASH_LOCAL'] = '0'

$required = @('DATABASE_URL','STASH_ENCRYPTION_KEY','CLERK_SECRET_KEY','CLERK_JWT_KEY','SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY')
$missing = $required | Where-Object { -not $map.ContainsKey($_) -or [string]::IsNullOrWhiteSpace($map[$_]) }
if ($missing.Count -gt 0) {
  Write-Error "Missing required production keys (copy from Render export into engine\.env or pass RENDER_ENV_FILE): $($missing -join ', ')"
}

$map.GetEnumerator() | Sort-Object Name | ForEach-Object { "{0}={1}" -f $_.Key, $_.Value }