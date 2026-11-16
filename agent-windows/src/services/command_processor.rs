use anyhow::Result;

use crate::api::{
    client::ApiClient,
    command_results::submit_command_result,
    commands::{get_pending_commands, mark_command_running},
};

use crate::commands::executor::execute_command;

pub async fn process_pending_commands(
    api: &ApiClient,
    endpoint_id: &str,
    jwt: &str,
) -> Result<()> {
    let commands = get_pending_commands(
        api,
        endpoint_id,
        jwt,
    )
    .await?;

    if commands.is_empty() {
        return Ok(());
    }

    log::info!("Received {} pending command(s).", commands.len());

    for command in commands {
        log::info!("Executing command: {}", command.command);

        // Mark command running in backend
        if let Err(e) = mark_command_running(api, &command.id, jwt).await {
            log::warn!("Failed to mark command {} running: {}", command.id, e);
        }

        let result = execute_command(&command).await;

        match result {
            Ok(output) => {
                submit_command_result(
                    api,
                    jwt,
                    &command.id,
                    true,
                    Some(output),
                    None,
                    Some(0),
                )
                .await?;
                log::info!("Command {} completed successfully.", command.id);
            }

            Err(error) => {
                let err_msg = error.to_string();
                log::error!("Command {} execution failed: {}", command.id, err_msg);
                submit_command_result(
                    api,
                    jwt,
                    &command.id,
                    false,
                    None,
                    Some(err_msg),
                    Some(1),
                )
                .await?;
            }
        }
    }

    Ok(())
}
