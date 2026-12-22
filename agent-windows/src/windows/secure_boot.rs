use anyhow::Result;

use super::powershell::{execute, parse_boolean_output};

pub fn secure_boot_enabled() -> Result<bool> {
    let output = execute("Confirm-SecureBootUEFI")?;
    parse_boolean_output(&output, "UEFI Secure Boot")
}
