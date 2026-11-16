use anyhow::Result;
use serde::{Deserialize, Serialize};

use super::client::ApiClient;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EndpointCommand {
    pub id: String,
    pub command: String,
    pub payload: Option<serde_json::Value>,
}

pub async fn get_pending_commands(
    api: &ApiClient,
    endpoint_id: &str,
    jwt: &str,
) -> Result<Vec<EndpointCommand>> {
    let endpoint = format!("/endpoint-commands/{}/pending", endpoint_id);
    let response = api
        .get_authorized::<Vec<EndpointCommand>>(&endpoint, jwt)
        .await?;

    Ok(response)
}

pub async fn mark_command_running(
    api: &ApiClient,
    command_id: &str,
    jwt: &str,
) -> Result<()> {
    let endpoint = format!("/endpoint-commands/{}/running", command_id);
    api.patch_authorized_no_response(&endpoint, jwt).await
}
