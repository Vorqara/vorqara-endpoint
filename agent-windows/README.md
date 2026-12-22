# Vorqara Windows Endpoint Agent

The initial beta agent targets supported Windows endpoints. It can run interactively for enrollment and testing, or as the native Windows service **VorqaraEndpointAgent**.

## Build

From this directory:

\`\`\`powershell
cargo build --release
\`\`\`

The executable is located at target\release\agent-windows.exe.

## Enroll an endpoint

Run an elevated PowerShell session so the identity is written to the standard machine-wide location and receives the LocalSystem ACL required by the service. Set the API URL and provide the one-time enrollment token without saving it to a file:

\`\`\`powershell
$env:VORQARA_API_URL = 'https://YOUR-API-HOST/api'
$secureToken = Read-Host 'Enrollment token' -AsSecureString
$tokenPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureToken)
try {
    $env:VORQARA_ENROLLMENT_TOKEN = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($tokenPointer)
    .\target\release\agent-windows.exe
} finally {
    Remove-Item Env:VORQARA_ENROLLMENT_TOKEN -ErrorAction SilentlyContinue
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($tokenPointer)
    $secureToken.Dispose()
}
\`\`\`

Wait for the agent to report successful authentication, then stop the interactive process with Ctrl+C. Confirm that C:\ProgramData\Vorqara\Endpoint\identity.dpapi exists. The enrollment token is not needed after the identity has been saved.

## Install the Windows service

From an elevated PowerShell session, run:

\`\`\`powershell
.\scripts\install-service.ps1 -BinaryPath .\target\release\agent-windows.exe -ApiUrl 'https://YOUR-API-HOST/api'
\`\`\`

The installer requires an existing encrypted endpoint identity. It creates a protected agent.env containing only the API URL, copies the executable into a protected Program Files directory, grants standard users read/execute but not write access, installs the service under LocalSystem, configures automatic startup and restart-on-failure, and starts the service. The DPAPI identity is machine-protected and its file ACL grants LocalSystem and Administrators access.

The executable detects Service Control Manager startup and reports service status. When launched manually, it falls back to console mode. Stop and shutdown requests are passed to the async workers so they can exit cleanly.

Check the service with:

\`\`\`powershell
Get-Service VorqaraEndpointAgent
\`\`\`

## Uninstall

\`\`\`powershell
.\scripts\uninstall-service.ps1
\`\`\`

Uninstallation removes the service and its API URL configuration but deliberately preserves identity.dpapi. Credential deletion or endpoint retirement must be handled through the platform's authenticated lifecycle controls.

## Operational notes

- Do not store enrollment tokens in the service configuration or source control.
- The service runs as LocalSystem so it can access the machine-protected DPAPI identity and collect the required Windows security posture.
- Defender, firewall, BitLocker, TPM and Secure Boot values are reported as unknown when the operating system does not return an explicit supported state.
- Network connectivity reports whether a non-loopback adapter is operational; it does not claim Internet reachability. Pending restart is inferred from Windows servicing and registry signals. If either collector cannot obtain reliable data, the state remains unknown.
