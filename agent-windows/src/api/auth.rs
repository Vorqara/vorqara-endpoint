use anyhow::Result;
use serde::{Deserialize, Serialize};

use super::client::ApiClient;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoginRequest {
    pub registration_key: String,
    pub hostname: String,
    pub operating_system: String,
    pub agent_version: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LoginResponse {
    pub access_token: String,
    pub token_type: Option<String>,
    pub expires_in: Option<String>,
}

pub async fn authenticate_agent(
    api: &ApiClient,
    registration_key: &str,
    hostname: &str,
    operating_system: &str,
    agent_version: &str,
) -> Result<LoginResponse> {
    let request = LoginRequest {
        registration_key: registration_key.to_string(),
        hostname: hostname.to_string(),
        operating_system: operating_system.to_string(),
        agent_version: agent_version.to_string(),
    };

    let response = api
        .post::<LoginRequest, LoginResponse>(
            "/agent-auth/login",
            &request,
        )
        .await?;

    Ok(response)
}
