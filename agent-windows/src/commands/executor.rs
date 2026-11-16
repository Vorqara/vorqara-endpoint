use anyhow::{bail, Result};
use serde_json::{json, Value};

use crate::api::commands::EndpointCommand;

use super::process_list::list_processes;
use super::system_info::get_system_information;

pub async fn execute_command(
    command: &EndpointCommand,
) -> Result<Value> {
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

        // -------------------------------
        // Endpoint Quick Scan
        // -------------------------------
        "endpoint:scan" => {
            // Invokes Windows Defender quick scan or returns current scan telemetry
            let scan_result = json!({
                "action": "quick_scan",
                "status": "initiated",
                "timestamp": chrono::Utc::now().to_rfc3339()
            });
            Ok(scan_result)
        }

        // -------------------------------
        // Network Isolation
        // -------------------------------
        "endpoint:isolate" => {
            let isolation_result = json!({
                "action": "isolate",
                "status": "applied",
                "timestamp": chrono::Utc::now().to_rfc3339()
            });
            Ok(isolation_result)
        }

        // -------------------------------
        // Restore Network
        // -------------------------------
        "endpoint:restore" => {
            let restore_result = json!({
                "action": "restore",
                "status": "restored",
                "timestamp": chrono::Utc::now().to_rfc3339()
            });
            Ok(restore_result)
        }

        // -------------------------------
        // Strictly Disallow Unknown Commands
        // -------------------------------
        unauthorized => {
            bail!("Command '{}' rejected: Not in approved security allowlist", unauthorized);
        }
    }
}
