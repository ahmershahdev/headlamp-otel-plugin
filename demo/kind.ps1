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

$resources = Join-Path $PSScriptRoot 'resources.yaml'
for ($attempt = 1; $attempt -le 12; $attempt++) {
  try {
    Invoke-DemoKubectl apply -f $resources
    break
  } catch {
    if ($attempt -eq 12) { throw }
    Start-Sleep -Seconds 5
  }
}

Invoke-DemoKubectl -n otel-demo rollout status deployment/demo-collector --timeout=240s
Invoke-DemoKubectl -n otel-demo rollout status deployment/instrumented --timeout=240s
Invoke-DemoKubectl -n otel-demo get opentelemetrycollectors,instrumentations,targetallocators,pods
Invoke-DemoKubectl -n otel-demo wait '--for=jsonpath={.status.scale.statusReplicas}=1/1' opentelemetrycollector/demo --timeout=120s

$injected = Invoke-DemoKubectl -n otel-demo get pod -l app=instrumented -o 'jsonpath={.items[0].spec.initContainers[*].name}'
if ($injected -notmatch 'opentelemetry-auto-instrumentation') { throw 'Expected an injected Python init container' }

$allocators = Invoke-DemoKubectl -n otel-demo get targetallocators -o name
if (!$allocators) { throw 'Expected a standalone TargetAllocator created by the Operator' }

Write-Output "Demo kubeconfig: $Kubeconfig"
