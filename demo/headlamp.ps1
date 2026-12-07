param(
  [string]$Kind = 'kind',
  [ValidateRange(1024, 65535)]
  [int]$Port = 4466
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
[IO.File]::WriteAllLines($config, [string[]]$internalConfig)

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
