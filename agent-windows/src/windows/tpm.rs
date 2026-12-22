use anyhow::Result;

use super::powershell::{execute, parse_boolean_output};

pub fn tpm_enabled() -> Result<bool> {
    let output = execute(
        "$tpm = Get-Tpm; if ($tpm.TpmPresent -and $tpm.TpmEnabled) { 'True' } else { 'False' }",
    )?;
    parse_boolean_output(&output, "TPM presence and enabled state")
}
