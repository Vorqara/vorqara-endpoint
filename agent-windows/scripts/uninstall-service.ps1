$ErrorActionPreference = 'Stop'
$serviceName = 'VorqaraEndpointAgent'
$principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Run this uninstaller from an elevated PowerShell session.' }
$service = Get-Service -Name $serviceName -ErrorAction SilentlyContinue
if ($service) {
    if ($service.Status -ne 'Stopped') {
        Stop-Service -Name $serviceName -Force
        (Get-Service -Name $serviceName).WaitForStatus('Stopped', [TimeSpan]::FromSeconds(30))
    }
    & "$env:SystemRoot\System32\sc.exe" delete $serviceName | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Windows could not remove the Vorqara Endpoint Agent service.' }
}
$programData = [Environment]::GetFolderPath('CommonApplicationData')
$configPath = Join-Path (Join-Path $programData 'Vorqara\Endpoint') 'agent.env'
if (Test-Path -LiteralPath $configPath) { Remove-Item -LiteralPath $configPath -Force }
Write-Host 'Vorqara Endpoint Agent service removed. The encrypted endpoint identity was preserved.'

$installDirectory = Join-Path $env:ProgramFiles 'Vorqara\Endpoint'
if (Test-Path -LiteralPath $installDirectory) {
    Remove-Item -LiteralPath $installDirectory -Recurse -Force
}
