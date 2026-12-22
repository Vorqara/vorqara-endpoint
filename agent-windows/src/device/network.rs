use local_ip_address::local_ip;
use mac_address::get_mac_address;

use crate::windows::powershell::{execute, parse_boolean_output};

pub fn ip_address() -> Option<String> {
    local_ip().ok().map(|ip| ip.to_string())
}

pub fn mac_address() -> Option<String> {
    get_mac_address().ok().flatten().map(|mac| mac.to_string())
}

pub fn network_connected() -> anyhow::Result<bool> {
    let output = execute(
        "$adapter = Get-NetAdapter | Where-Object { $_.Status -eq 'Up' -and $_.InterfaceDescription -notmatch 'Loopback' } | Select-Object -First 1; if ($null -ne $adapter) { 'True' } else { 'False' }",
    )?;
    parse_boolean_output(&output, "Network adapter link state")
}
