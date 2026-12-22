use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentLoginRequest {
    pub endpoint_id: String,
    pub device_secret: String,
    pub agent_version: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentLoginResponse {
    pub access_token: String,
}
