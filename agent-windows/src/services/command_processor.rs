use anyhow::Result;

use crate::api::{
    client::ApiClient,
    command_results::{CommandResultRequest, submit_command_result},
    commands::{get_pending_commands, mark_command_running},
};

use crate::commands::executor::execute_command;

pub async fn process_pending_commands(api: &ApiClient, endpoint_id: &str, jwt: &str) -> Result<()> {
    let commands = get_pending_commands(api, endpoint_id, jwt).await?;

    if commands.is_empty() {
        return Ok(());
    }

    log::info!("Received {} pending command(s).", commands.len());

    for command in commands {
        log::info!("Executing command: {}", command.command);

        // Mark command running in backend
        mark_command_running(api, &command.id, jwt).await?;

        let result = execute_command(&command).await;

        match result {
            Ok(output) => {
                let request = CommandResultRequest {
                    success: true,
                    unsupported: false,
                    output: Some(output),
                    error: None,
                    exit_code: Some(0),
                };
                submit_command_result(api, jwt, &command.id, &request).await?;
                log::info!("Command {} completed successfully.", command.id);
            }

            Err(error) => {
                let err_msg = error.to_string();
                let unsupported = err_msg.starts_with("NOT_IMPLEMENTED:");
                log::error!("Command {} execution failed: {}", command.id, err_msg);
                let output = unsupported.then(|| serde_json::json!({"status": "UNSUPPORTED"}));
                let request = CommandResultRequest {
                    success: false,
                    unsupported,
                    output,
                    error: Some(err_msg),
                    exit_code: if unsupported { None } else { Some(1) },
                };
                submit_command_result(api, jwt, &command.id, &request).await?;
            }
        }
    }

    Ok(())
}
