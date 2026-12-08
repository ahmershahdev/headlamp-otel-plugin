param(
  [string]$Kind = 'kind',
  [ValidateRange(1024, 65535)]
  [int]$Port = 4466,
  [switch]$ReadOnly
)

$ErrorActionPreference = 'Stop'
$cluster = 'headlamp-otel-demo'
$container = "$cluster-ui"
$root = Split-Path $PSScriptRoot
$bundle = Join-Path $root 'dist/main.js'
if (!(Test-Path -LiteralPath $bundle)) {
  throw 'Run npm run build before starting Headlamp.'
}

$internalConfig = & $Kind get kubeconfig --name $cluster --internal
if ($LASTEXITCODE -ne 0 -or !$internalConfig) {
  throw 'Run demo/kind.ps1 before starting Headlamp.'
}

$preview = Join-Path $PSScriptRoot '.headlamp'
$plugin = Join-Path $preview 'plugins/headlamp-otel-plugin'
New-Item -ItemType Directory -Force -Path $plugin | Out-Null
Copy-Item -LiteralPath $bundle, (Join-Path $root 'package.json') -Destination $plugin
$config = Join-Path $preview 'config'
if ($ReadOnly) {
  $source = Join-Path $PSScriptRoot 'kubeconfig'
  $context = "kind-$cluster"
  $original = & kubectl --kubeconfig $source --context $context config view --minify --flatten --raw -o json | ConvertFrom-Json
  if ($LASTEXITCODE -ne 0 -or !$original) { throw 'Could not read the demo kubeconfig.' }
  $match = $internalConfig | Select-String '^\s*server:\s*(https://\S+)\s*$' | Select-Object -First 1
  if (!$match) { throw 'Could not resolve the internal demo API address.' }
  $token = & kubectl --kubeconfig $source --context $context -n otel-demo create token otel-demo-reader --duration=1h
  if ($LASTEXITCODE -ne 0 -or !$token) { throw 'Could not issue a short-lived demo reader token.' }

  $readerConfig = @{
    apiVersion = 'v1'
    kind = 'Config'
    'current-context' = $context
    clusters = @(@{
      name = $context
      cluster = @{
        server = $match.Matches[0].Groups[1].Value
        'certificate-authority-data' = $original.clusters[0].cluster.'certificate-authority-data'
      }
    })
    contexts = @(@{name = $context; context = @{cluster = $context; user = 'otel-demo-reader'}})
    users = @(@{name = 'otel-demo-reader'; user = @{token = $token.Trim()}})
  }
  [IO.File]::WriteAllText($config, (ConvertTo-Json -InputObject $readerConfig -Depth 10))
} else {
  [IO.File]::WriteAllLines($config, [string[]]$internalConfig)
}

$plugins = Join-Path $preview 'plugins'
$id = docker run --detach --rm --name $container --network kind `
  --publish "127.0.0.1:${Port}:4466" `
  --mount "type=bind,source=$plugins,target=/headlamp/plugins,readonly" `
  --mount "type=bind,source=$config,target=/demo/kubeconfig,readonly" `
  'ghcr.io/headlamp-k8s/headlamp:v0.46.0' `
  -kubeconfig /demo/kubeconfig -watch-plugins-changes=false
if ($LASTEXITCODE -ne 0 -or !$id) { throw 'Headlamp could not start.' }

$url = "http://127.0.0.1:$Port"
for ($attempt = 1; $attempt -le 30; $attempt++) {
  try {
    $response = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 2
    if ($response.StatusCode -eq 200) {
      Write-Output "$url/c/kind-$cluster/opentelemetry/collectors"
      return
    }
  } catch {
    Start-Sleep -Seconds 2
  }
}
docker logs $container
throw 'Headlamp did not serve its frontend.'
