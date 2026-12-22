use anyhow::{Result, anyhow};

use super::powershell::execute;

pub fn firewall_enabled() -> Result<bool> {
    let output = execute("(Get-NetFirewallProfile | Select-Object -ExpandProperty Enabled)")?;
    let states = output
        .lines()
        .map(str::trim)
        .filter(|line| !line.is_empty())
        .collect::<Vec<_>>();

    if states.len() != 3 {
        return Err(anyhow!(
            "Windows Firewall returned {} profile states; expected Domain, Private, and Public.",
            states.len()
        ));
    }

    let mut all_enabled = true;
    for state in states {
        if state.eq_ignore_ascii_case("False") {
            all_enabled = false;
        } else if !state.eq_ignore_ascii_case("True") {
            return Err(anyhow!(
                "Windows Firewall returned an unrecognised profile state."
            ));
        }
    }

    Ok(all_enabled)
}
