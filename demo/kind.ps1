param(
  [string]$Kind = 'kind',
  [string]$Kubeconfig = (Join-Path $PSScriptRoot 'kubeconfig')
)

$ErrorActionPreference = 'Stop'
$cluster = 'headlamp-otel-demo'
$context = "kind-$cluster"

function Invoke-DemoCommand {
  param([string]$Program, [string[]]$Arguments)
  & $Program @Arguments
  if ($LASTEXITCODE -ne 0) {
    throw "$Program failed with exit code $LASTEXITCODE"
  }
}

function Invoke-DemoKubectl {
  Invoke-DemoCommand kubectl (@('--kubeconfig', $Kubeconfig, '--context', $context) + $args)
}

$clusters = Invoke-DemoCommand $Kind @('get', 'clusters')
if ($clusters -contains $cluster) {
  Invoke-DemoCommand $Kind @('export', 'kubeconfig', '--name', $cluster, '--kubeconfig', $Kubeconfig)
} else {
  Invoke-DemoCommand $Kind @('create', 'cluster', '--name', $cluster, '--kubeconfig', $Kubeconfig, '--wait', '180s')
}

Invoke-DemoKubectl apply -f 'https://github.com/cert-manager/cert-manager/releases/download/v1.19.1/cert-manager.yaml'
Invoke-DemoKubectl -n cert-manager rollout status deployment/cert-manager-webhook --timeout=180s
Invoke-DemoKubectl apply -f 'https://github.com/open-telemetry/opentelemetry-operator/releases/download/v0.164.0/opentelemetry-operator.yaml'
Invoke-DemoKubectl -n opentelemetry-operator-system rollout status deployment/opentelemetry-operator-controller-manager --timeout=240s
Invoke-DemoKubectl wait --for=condition=Established crd/opentelemetrycollectors.opentelemetry.io crd/instrumentations.opentelemetry.io crd/targetallocators.opentelemetry.io --timeout=120s

function Install-DemoManifest {
  param([string]$Name)

  $manifest = Join-Path $PSScriptRoot $Name
  for ($attempt = 1; $attempt -le 12; $attempt++) {
    try {
      Invoke-DemoKubectl apply -f $manifest
      return
    } catch {
      if ($attempt -eq 12) { throw }
      Start-Sleep -Seconds 5
    }
  }
}

Install-DemoManifest resources.yaml
Install-DemoManifest workload.yaml
Install-DemoManifest incidents.yaml
Install-DemoManifest reader.yaml

Invoke-DemoKubectl -n otel-demo rollout status deployment/demo-collector --timeout=240s
Invoke-DemoKubectl -n otel-demo rollout status deployment/instrumented --timeout=240s
Invoke-DemoKubectl -n otel-demo get 'opentelemetrycollectors,instrumentations,targetallocators,pods'
Invoke-DemoKubectl -n otel-demo wait '--for=jsonpath={.status.scale.statusReplicas}=1/1' opentelemetrycollector/demo --timeout=120s

function Test-DemoInjection {
  $pods = Invoke-DemoKubectl -n otel-demo get pods -l app=instrumented -o json | ConvertFrom-Json
  foreach ($pod in $pods.items) {
    if (!$pod.metadata.deletionTimestamp -and (
      $pod.spec.initContainers.name -match 'opentelemetry-auto-instrumentation'
    )) { return $true }
  }
  return $false
}

if (!(Test-DemoInjection)) {
  Invoke-DemoKubectl -n otel-demo rollout restart deployment/instrumented
  Invoke-DemoKubectl -n otel-demo rollout status deployment/instrumented --timeout=240s
  if (!(Test-DemoInjection)) { throw 'Expected an injected Python init container' }
}

$allocators = Invoke-DemoKubectl -n otel-demo get targetallocators -o name
if (!$allocators) { throw 'Expected a standalone TargetAllocator created by the Operator' }

Invoke-DemoKubectl -n otel-demo-incidents wait --for=condition=Ready pod/broken-port pod/missing-injection pod/no-ready-backends --timeout=180s
$incidentPods = Invoke-DemoKubectl -n otel-demo-incidents get pods -o json | ConvertFrom-Json
foreach ($pod in $incidentPods.items) {
  $injected = [bool]($pod.spec.initContainers.name -match '^opentelemetry-auto-instrumentation')
  switch ($pod.metadata.name) {
    'missing-injection' { if ($injected) { throw 'Expected missing-injection to have no Python init container' } }
    { $_ -in 'broken-port', 'no-ready-backends' } {
      if (!$injected) { throw "Expected an injected Python init container on $_" }
    }
  }
}
$collectorService = Invoke-DemoKubectl -n otel-demo get service/demo-collector -o json | ConvertFrom-Json
if ($collectorService.spec.ports.port -contains 9999) { throw 'Expected demo-collector to have no port 9999' }
$emptySlices = Invoke-DemoKubectl -n otel-demo-incidents get endpointslices -l kubernetes.io/service-name=empty-collector -o json | ConvertFrom-Json
if ($emptySlices.items.endpoints.addresses) { throw 'Expected empty-collector to have no backend addresses' }

function Test-DemoReaderPermission {
  param([string]$Answer, [string[]]$Operation)
  $identity = 'system:serviceaccount:otel-demo:otel-demo-reader'
  $result = & kubectl --kubeconfig $Kubeconfig --context $context auth can-i @Operation --as $identity
  if ($result -ne $Answer) { throw "Expected $Answer for demo reader operation $Operation" }
}

Test-DemoReaderPermission no @('get', 'secrets', '-n', 'otel-demo')
Test-DemoReaderPermission no @('create', 'pods', '-n', 'otel-demo')
Test-DemoReaderPermission no @('patch', 'opentelemetrycollectors.opentelemetry.io', '-n', 'otel-demo')
Test-DemoReaderPermission yes @('list', 'endpointslices.discovery.k8s.io', '--all-namespaces')
Test-DemoReaderPermission yes @('watch', 'opentelemetrycollectors.opentelemetry.io', '--all-namespaces')

Write-Output "Demo kubeconfig: $Kubeconfig"
