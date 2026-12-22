use anyhow::{Result, anyhow};

use super::powershell::execute;

pub fn bitlocker_enabled() -> Result<bool> {
    let output = execute("(Get-BitLockerVolume -MountPoint $env:SystemDrive).ProtectionStatus")?;
    match output.trim() {
        "1" => Ok(true),
        "0" => Ok(false),
        _ => Err(anyhow!("BitLocker returned an unknown protection state.")),
    }
}
