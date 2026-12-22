use anyhow::Result;

use super::powershell::{execute, parse_boolean_output};

pub fn pending_restart() -> Result<bool> {
    let script = r#"
$pending = (Test-Path -LiteralPath 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Component Based Servicing\RebootPending') -or
           (Test-Path -LiteralPath 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\WindowsUpdate\Auto Update\RebootRequired')

$sessionManagerPath = 'HKLM:\SYSTEM\CurrentControlSet\Control\Session Manager'
if (Test-Path -LiteralPath $sessionManagerPath) {
    $sessionManager = Get-ItemProperty -LiteralPath $sessionManagerPath -ErrorAction Stop
    $renameOperations = @($sessionManager.PendingFileRenameOperations | Where-Object { -not [string]::IsNullOrWhiteSpace($_) })
    $renameOperations2 = @($sessionManager.PendingFileRenameOperations2 | Where-Object { -not [string]::IsNullOrWhiteSpace($_) })
    if ($renameOperations.Count -gt 0 -or $renameOperations2.Count -gt 0) {
        $pending = $true
    }
}

$volatilePath = 'HKLM:\SOFTWARE\Microsoft\Updates'
if (Test-Path -LiteralPath $volatilePath) {
    $volatile = Get-ItemProperty -LiteralPath $volatilePath -Name UpdateExeVolatile -ErrorAction SilentlyContinue
    if ($null -ne $volatile -and $null -ne $volatile.UpdateExeVolatile -and [int]$volatile.UpdateExeVolatile -ne 0) {
        $pending = $true
    }
}

$activeName = (Get-ItemProperty -LiteralPath 'HKLM:\SYSTEM\CurrentControlSet\Control\ComputerName\ActiveComputerName' -Name ComputerName -ErrorAction Stop).ComputerName
$currentName = (Get-ItemProperty -LiteralPath 'HKLM:\SYSTEM\CurrentControlSet\Control\ComputerName\ComputerName' -Name ComputerName -ErrorAction Stop).ComputerName
if ($activeName -ne $currentName) {
    $pending = $true
}

if ($pending) { 'True' } else { 'False' }
"#;

    let output = execute(script)?;
    parse_boolean_output(&output, "Windows pending-restart registry signals")
}
