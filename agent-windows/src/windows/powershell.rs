use anyhow::{Result, anyhow};

use std::process::Command;

pub fn parse_boolean_output(output: &str, source: &str) -> Result<bool> {
    let value = output.trim();
    if value.eq_ignore_ascii_case("True") {
        Ok(true)
    } else if value.eq_ignore_ascii_case("False") {
        Ok(false)
    } else {
        Err(anyhow!("{source} returned an unknown state."))
    }
}

pub fn execute(script: &str) -> Result<String> {
    let output = Command::new("powershell")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-Command",
            script,
        ])
        .output()?;

    if !output.status.success() {
        let error = String::from_utf8_lossy(&output.stderr).to_string();

        return Err(anyhow!(error));
    }

    Ok(String::from_utf8_lossy(&output.stdout).trim().to_string())
}

#[cfg(test)]
mod tests {
    use super::parse_boolean_output;

    #[test]
    fn parses_only_explicit_boolean_states() {
        assert!(parse_boolean_output(" True\\r\\n", "test").unwrap());
        assert!(!parse_boolean_output("False", "test").unwrap());
        assert!(parse_boolean_output("", "test").is_err());
        assert!(parse_boolean_output("unknown", "test").is_err());
    }
}
