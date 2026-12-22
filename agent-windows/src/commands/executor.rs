use anyhow::{Result, bail};
use serde_json::{Value, json};

use crate::api::commands::EndpointCommand;
use crate::windows::powershell;

use super::process_list::list_processes;
use super::system_info::get_system_information;

fn is_protected_process(name: &str) -> bool {
    matches!(
        name.to_ascii_lowercase().as_str(),
        "system"
            | "registry"
            | "smss.exe"
            | "csrss.exe"
            | "wininit.exe"
            | "services.exe"
            | "lsass.exe"
            | "winlogon.exe"
            | "svchost.exe"
            | "msmpeng.exe"
            | "nissrv.exe"
            | "senseir.exe"
            | "sensece.exe"
            | "mssense.exe"
            | "securityhealthservice.exe"
            | "securityhealthsystray.exe"
            | "wdnisvc.exe"
    )
}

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
            if pid == std::process::id() as u64 {
                bail!("The Vorqara Endpoint Agent process cannot terminate itself.");
            }

            let target = list_processes()
                .into_iter()
                .find(|process| process.pid == pid as u32)
                .ok_or_else(|| {
                    anyhow::anyhow!("Process {pid} no longer exists or is not visible.")
                })?;
            if is_protected_process(&target.name) {
                bail!(
                    "Termination of protected Windows process '{}' is blocked.",
                    target.name
                );
            }

            let output = std::process::Command::new("taskkill")
                .args(["/PID", &pid.to_string(), "/F"])
                .output()?;
            if !output.status.success() {
                let detail = String::from_utf8_lossy(&output.stderr).trim().to_string();
                bail!("Windows refused to terminate process {pid}: {detail}");
            }

            Ok(json!({
                "pid": pid,
                "processName": target.name,
                "terminated": true,
                "exitCode": 0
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

    #[test]
    fn protected_windows_processes_are_never_eligible_for_termination() {
        assert!(super::is_protected_process("lsass.exe"));
        assert!(super::is_protected_process("MsMpEng.exe"));
        assert!(!super::is_protected_process("notepad.exe"));
    }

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
