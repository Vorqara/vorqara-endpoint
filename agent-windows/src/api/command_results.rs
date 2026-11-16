use anyhow::Result;
use serde::Serialize;

use super::client::ApiClient;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CommandResultRequest {
    pub success: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub output: Option<serde_json::Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub exit_code: Option<i32>,
}

pub async fn submit_command_result(
    api: &ApiClient,
    jwt: &str,
    command_id: &str,
    success: bool,
    output: Option<serde_json::Value>,
    error: Option<String>,
    exit_code: Option<i32>,
) -> Result<()> {
    let endpoint = format!("/endpoint-commands/{}/result", command_id);
    let request = CommandResultRequest {
        success,
        output,
        error,
        exit_code,
    };

    api.post_authorized::<CommandResultRequest, serde_json::Value>(
        &endpoint,
        jwt,
        &request,
    )
    .await?;

    Ok(())
}
