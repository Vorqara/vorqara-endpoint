use anyhow::Result;
use serde::{Deserialize, Serialize};

use super::client::ApiClient;
use crate::models::agent_login::{
    AgentLoginRequest as LoginRequest, AgentLoginResponse as LoginResponse,
};

pub async fn authenticate_agent(
    api: &ApiClient,
    endpoint_id: &str,
    device_secret: &str,
    agent_version: &str,
) -> Result<LoginResponse> {
    let request = LoginRequest {
        endpoint_id: endpoint_id.to_string(),
        device_secret: device_secret.to_string(),
        agent_version: agent_version.to_string(),
    };

    api.post::<LoginRequest, LoginResponse>("/agent-auth/login", &request)
        .await
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RotateSecretRequest {
    operation_id: String,
    current_device_secret: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RotateSecretResponse {
    pub endpoint_id: String,
    pub operation_id: String,
    pub device_secret: String,
    pub expires_at: String,
}

pub async fn rotate_device_secret(
    api: &ApiClient,
    access_token: &str,
    operation_id: &str,
    current_device_secret: &str,
) -> Result<RotateSecretResponse> {
    let request = RotateSecretRequest {
        operation_id: operation_id.to_string(),
        current_device_secret: current_device_secret.to_string(),
    };

    api.post_authorized::<RotateSecretRequest, RotateSecretResponse>(
        "/agent-auth/rotate-secret",
        access_token,
        &request,
    )
    .await
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct RecoverSecretRequest {
    endpoint_id: String,
    operation_id: String,
    current_device_secret: String,
}

pub async fn recover_device_secret(
    api: &ApiClient,
    endpoint_id: &str,
    operation_id: &str,
    current_device_secret: &str,
) -> Result<RotateSecretResponse> {
    let request = RecoverSecretRequest {
        endpoint_id: endpoint_id.to_string(),
        operation_id: operation_id.to_string(),
        current_device_secret: current_device_secret.to_string(),
    };
    api.post::<RecoverSecretRequest, RotateSecretResponse>(
        "/agent-auth/rotate-secret/recover",
        &request,
    )
    .await
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct CompleteRotationRequest {
    operation_id: String,
}

#[derive(Deserialize)]
struct CompleteRotationResponse {
    completed: bool,
}

pub async fn complete_device_secret_rotation(
    api: &ApiClient,
    access_token: &str,
    operation_id: &str,
) -> Result<()> {
    let response: CompleteRotationResponse = api
        .post_authorized(
            "/agent-auth/rotate-secret/complete",
            access_token,
            &CompleteRotationRequest {
                operation_id: operation_id.to_string(),
            },
        )
        .await?;
    if !response.completed {
        anyhow::bail!("Backend did not acknowledge credential rotation.");
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::{RotateSecretRequest, RotateSecretResponse};
    use crate::models::agent_login::{
        AgentLoginRequest as LoginRequest, AgentLoginResponse as LoginResponse,
    };

    #[test]
    fn login_serializes_and_deserializes_the_backend_contract() {
        let request = LoginRequest {
            endpoint_id: "endpoint-1".to_string(),
            device_secret: "device-secret".to_string(),
            agent_version: "0.1.0".to_string(),
        };
        let value = serde_json::to_value(request).unwrap();
        assert_eq!(value["endpointId"], "endpoint-1");
        assert_eq!(value["deviceSecret"], "device-secret");
        assert!(value.get("registrationKey").is_none());

        let response: LoginResponse = serde_json::from_value(serde_json::json!({
            "accessToken": "ephemeral-access-token"
        }))
        .unwrap();
        assert_eq!(response.access_token, "ephemeral-access-token");
    }

    #[test]
    fn secret_rotation_matches_the_backend_request_and_response() {
        let request = serde_json::to_value(RotateSecretRequest {
            operation_id: "operation-1".to_string(),
            current_device_secret: "current-secret".to_string(),
        })
        .unwrap();
        assert_eq!(request["operationId"], "operation-1");
        assert_eq!(request["currentDeviceSecret"], "current-secret");

        let response: RotateSecretResponse = serde_json::from_value(serde_json::json!({
            "endpointId": "endpoint-1",
            "deviceSecret": "replacement-secret",
            "operationId": "operation-1",
            "expiresAt": "2026-01-01T00:00:00.000Z"
        }))
        .unwrap();
        assert_eq!(response.endpoint_id, "endpoint-1");
        assert_eq!(response.operation_id, "operation-1");
        assert_eq!(response.device_secret, "replacement-secret");
    }
}
