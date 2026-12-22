use anyhow::Result;

use super::powershell::{execute, parse_boolean_output};

pub fn defender_enabled() -> Result<bool> {
    let output = execute("(Get-MpComputerStatus).RealTimeProtectionEnabled")?;
    parse_boolean_output(&output, "Microsoft Defender real-time protection")
}
