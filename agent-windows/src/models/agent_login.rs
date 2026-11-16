use serde::{Deserialize, Serialize};

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentLoginRequest {
    pub registration_key: String,
    pub hostname: String,
    pub operating_system: String,
    pub agent_version: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentLoginResponse {
    pub access_token: String,
    pub token_type: Option<String>,
    pub expires_in: Option<String>,
}
