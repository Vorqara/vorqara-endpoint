use anyhow::{Result, bail};
use serde_json::{Value, json};

use crate::api::commands::EndpointCommand;
use crate::windows::powershell;

use super::process_list::list_processes;
use super::system_info::get_system_information;

pub async fn execute_command(command: &EndpointCommand) -> Result<Value> {
    match command.command.as_str() {
        // -------------------------------
        // System Information
        // -------------------------------
        "GET_SYSTEM_INFO" => {
            let result = get_system_information()?;
            Ok(json!(result))
        }

        // -------------------------------
        // Running Processes
        // -------------------------------
        "process.list" => {
            let processes = list_processes();
            Ok(json!(processes))
        }

        "process.terminate" => {
            let pid = command
                .payload
                .as_ref()
                .and_then(|payload| payload.get("pid"))
                .and_then(|pid| pid.as_u64())
                .ok_or_else(|| {
                    anyhow::anyhow!("process.terminate requires a positive integer pid")
                })?;

            if pid == 0 || pid > u32::MAX as u64 {
                bail!("process.terminate requires a valid 32-bit process id");
            }

            let output = std::process::Command::new("taskkill")
                .args(["/PID", &pid.to_string(), "/T", "/F"])
                .output()?;

            Ok(json!({
                "pid": pid,
                "terminated": output.status.success(),
                "exitCode": output.status.code(),
                "stdout": String::from_utf8_lossy(&output.stdout).trim(),
                "stderr": String::from_utf8_lossy(&output.stderr).trim()
            }))
        }

        "powershell.run" => {
            let operation = command
                .payload
                .as_ref()
                .and_then(|payload| payload.get("operation"))
                .and_then(|operation| operation.as_str())
                .ok_or_else(|| {
                    anyhow::anyhow!("powershell.run requires an allowlisted operation")
                })?;

            let script = match operation {
                "GET_WINDOWS_VERSION" => "[System.Environment]::OSVersion.VersionString",
                "GET_LAST_BOOT_TIME" => {
                    "(Get-CimInstance Win32_OperatingSystem).LastBootUpTime.ToString('o')"
                }
                "GET_MP_COMPUTER_STATUS" => {
                    "(Get-MpComputerStatus | Select-Object AMServiceEnabled,AntivirusEnabled,AntispywareEnabled,RealTimeProtectionEnabled,BehaviorMonitorEnabled,OnAccessProtectionEnabled,IoavProtectionEnabled,NISEnabled,AntivirusSignatureLastUpdated,AntispywareSignatureLastUpdated | ConvertTo-Json -Compress)"
                }
                _ => bail!(
                    "NOT_IMPLEMENTED: PowerShell operation '{}' is not allowlisted",
                    operation
                ),
            };

            let output = powershell::execute(script)?;
            Ok(json!({
                "operation": operation,
                "output": output
            }))
        }

        // -------------------------------
        // Strictly Disallow Unknown Commands
        // -------------------------------
        unauthorized => {
            bail!(
                "NOT_IMPLEMENTED: command '{}' is unsupported by this agent",
                unauthorized
            );
        }
    }
}

#[cfg(test)]
mod tests {
    use super::execute_command;
    use crate::api::commands::EndpointCommand;

    #[tokio::test]
    async fn remediation_commands_are_explicitly_unsupported() {
        let command = EndpointCommand {
            id: "cmd-1".to_string(),
            command: "endpoint:isolate".to_string(),
            payload: None,
        };
        let error = execute_command(&command).await.unwrap_err();
        assert!(error.to_string().starts_with("NOT_IMPLEMENTED:"));
    }

    #[tokio::test]
    async fn arbitrary_powershell_operations_are_rejected() {
        let command = EndpointCommand {
            id: "cmd-2".to_string(),
            command: "powershell.run".to_string(),
            payload: Some(serde_json::json!({
                "operation": "REMOVE_FILE",
                "script": "Remove-Item C:\\temp\\data"
            })),
        };
        let error = execute_command(&command).await.unwrap_err();
        assert!(error.to_string().contains("is not allowlisted"));
    }

    #[tokio::test]
    async fn process_termination_requires_a_pid() {
        let command = EndpointCommand {
            id: "cmd-3".to_string(),
            command: "process.terminate".to_string(),
            payload: None,
        };
        let error = execute_command(&command).await.unwrap_err();
        assert!(error.to_string().contains("positive integer pid"));
    }
}
