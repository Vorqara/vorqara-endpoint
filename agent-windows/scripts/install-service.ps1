param(
    [Parameter(Mandatory = $true)]
    [string]$BinaryPath,
    [Parameter(Mandatory = $true)]
    [string]$ApiUrl
)

$ErrorActionPreference = 'Stop'
$serviceName = 'VorqaraEndpointAgent'
$principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    throw 'Run this installer from an elevated PowerShell session.'
}

$resolvedBinary = (Resolve-Path -LiteralPath $BinaryPath).Path
if (-not (Test-Path -LiteralPath $resolvedBinary -PathType Leaf)) {
    throw "Agent executable not found: $BinaryPath"
}

try {
    $apiUri = [System.Uri]::new($ApiUrl)
} catch {
    throw 'ApiUrl must be an absolute HTTPS URL.'
}
if (-not $apiUri.IsAbsoluteUri -or $apiUri.Scheme -ne 'https' -or $apiUri.UserInfo -or $apiUri.Query -or $apiUri.Fragment) {
    throw 'ApiUrl must use HTTPS and must not contain credentials, a query, or a fragment.'
}

$programData = [Environment]::GetFolderPath('CommonApplicationData')
$endpointDirectory = Join-Path $programData 'Vorqara\Endpoint'
$identityPath = Join-Path $endpointDirectory 'identity.dpapi'
if (-not (Test-Path -LiteralPath $identityPath -PathType Leaf)) {
    throw "No enrolled endpoint identity was found at $identityPath. Enroll the agent interactively as an administrator before installing the service."
}
if (Get-Service -Name $serviceName -ErrorAction SilentlyContinue) {
    throw "The $serviceName service already exists. Remove it with uninstall-service.ps1 before reinstalling."
}

New-Item -ItemType Directory -Path $endpointDirectory -Force | Out-Null
& "$env:SystemRoot\System32\icacls.exe" $endpointDirectory /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-32-545:(OI)(CI)RX' | Out-Null
if ($LASTEXITCODE -ne 0) {
    throw 'Could not secure the endpoint data directory.'
}

$configPath = Join-Path $endpointDirectory 'agent.env'
$apiValue = $apiUri.AbsoluteUri.TrimEnd('/')
Set-Content -LiteralPath $configPath -Value "VORQARA_API_URL=$apiValue" -Encoding ascii
& "$env:SystemRoot\System32\icacls.exe" $configPath /inheritance:r /grant:r '*S-1-5-18:F' '*S-1-5-32-544:F' | Out-Null
if ($LASTEXITCODE -ne 0) {
    throw 'Could not restrict the service configuration file to LocalSystem and local Administrators.'
}

$installDirectory = Join-Path $env:ProgramFiles 'Vorqara\Endpoint'
New-Item -ItemType Directory -Path $installDirectory -Force | Out-Null
& "$env:SystemRoot\System32\icacls.exe" $installDirectory /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-32-545:(OI)(CI)RX' | Out-Null
if ($LASTEXITCODE -ne 0) {
    throw 'Could not secure the service installation directory against modification by standard users.'
}

$installedBinary = Join-Path $installDirectory 'agent-windows.exe'
if ($resolvedBinary -ne $installedBinary) {
    Copy-Item -LiteralPath $resolvedBinary -Destination $installedBinary -Force
}
& "$env:SystemRoot\System32\icacls.exe" $installedBinary /inheritance:r /grant:r '*S-1-5-18:F' '*S-1-5-32-544:F' '*S-1-5-32-545:RX' | Out-Null
if ($LASTEXITCODE -ne 0) {
    throw 'Could not restrict write access to the installed agent executable.'
}

$binaryCommand = '"' + $installedBinary + '"'
New-Service -Name $serviceName -DisplayName 'Vorqara Endpoint Agent' -BinaryPathName $binaryCommand -StartupType Automatic -Description 'Vorqara Windows endpoint security agent.' | Out-Null
& "$env:SystemRoot\System32\sc.exe" failure $serviceName reset= 86400 actions= restart/5000/restart/5000/restart/5000 | Out-Null
if ($LASTEXITCODE -ne 0) {
    throw 'Could not configure automatic service recovery.'
}
& "$env:SystemRoot\System32\sc.exe" failureflag $serviceName 1 | Out-Null
if ($LASTEXITCODE -ne 0) {
    throw 'Could not enable service recovery for non-zero exits.'
}

Start-Service -Name $serviceName
(Get-Service -Name $serviceName).WaitForStatus('Running', [TimeSpan]::FromSeconds(30))
Write-Host 'Vorqara Endpoint Agent service installed and running.'
Write-Host 'The service uses LocalSystem. The executable and API URL configuration are protected from standard-user modification; the enrollment token is not stored.'
