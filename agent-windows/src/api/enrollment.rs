use anyhow::Result;
use serde::{Deserialize, Serialize};

use super::client::ApiClient;
use crate::models::endpoint::EndpointRegistration;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct EnrollmentRequest {
    operation_id: String,
    enrollment_token: String,
    hostname: String,
    operating_system: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    os_version: Option<String>,
    agent_version: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    mac_address: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    serial_number: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    username: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EnrollmentResponse {
    pub operation_id: String,
    pub endpoint_id: String,
    pub organization_id: String,
    pub device_secret: String,
}

pub async fn enroll_endpoint(
    api: &ApiClient,
    operation_id: &str,
    enrollment_token: &str,
    endpoint: &EndpointRegistration,
) -> Result<EnrollmentResponse> {
    let request = EnrollmentRequest {
        operation_id: operation_id.to_string(),
        enrollment_token: enrollment_token.to_string(),
        hostname: endpoint.hostname.clone(),
        operating_system: endpoint.operating_system.clone(),
        os_version: endpoint.os_version.clone(),
        agent_version: endpoint
            .agent_version
            .clone()
            .unwrap_or_else(|| env!("CARGO_PKG_VERSION").to_string()),
        mac_address: endpoint.mac_address.clone(),
        serial_number: endpoint.serial_number.clone(),
        username: endpoint.username.clone(),
    };

    api.post::<EnrollmentRequest, EnrollmentResponse>("/agent/enroll", &request)
        .await
}

#[cfg(test)]
mod tests {
    use super::EnrollmentResponse;

    #[test]
    fn enrollment_request_matches_backend_fields() {
        let value = serde_json::to_value(enroll_request_for_test()).unwrap();
        assert_eq!(value["enrollmentToken"], "enrollment-token");
        assert_eq!(value["operationId"], "operation-id");
        assert_eq!(value["operatingSystem"], "WINDOWS");
        assert!(value.get("os").is_none());
        assert!(value.get("deviceName").is_none());
        assert!(value.get("status").is_none());
    }

    #[test]
    fn enrollment_response_contains_server_bound_identity_and_secret() {
        let response: EnrollmentResponse = serde_json::from_value(serde_json::json!({
            "endpointId": "endpoint-1",
            "organizationId": "organization-1",
            "deviceSecret": "issued-secret",
            "operationId": "operation-id"
        }))
        .unwrap();
        assert_eq!(response.endpoint_id, "endpoint-1");
        assert_eq!(response.operation_id, "operation-id");
        assert_eq!(response.organization_id, "organization-1");
        assert_eq!(response.device_secret, "issued-secret");
    }

    fn enroll_request_for_test() -> super::EnrollmentRequest {
        use crate::models::endpoint::EndpointRegistration;

        let endpoint = EndpointRegistration {
            hostname: "WIN-01".to_string(),
            device_name: Some("not-sent".to_string()),
            operating_system: "WINDOWS".to_string(),
            os_version: Some("Windows 11".to_string()),
            agent_version: Some("0.1.0".to_string()),
            serial_number: None,
            ip_address: None,
            mac_address: None,
            username: Some("operator".to_string()),
            status: "ONLINE".to_string(),
        };

        super::EnrollmentRequest {
            operation_id: "operation-id".to_string(),
            enrollment_token: "enrollment-token".to_string(),
            hostname: endpoint.hostname,
            operating_system: endpoint.operating_system,
            os_version: endpoint.os_version,
            agent_version: endpoint.agent_version.unwrap(),
            mac_address: endpoint.mac_address,
            serial_number: endpoint.serial_number,
            username: endpoint.username,
        }
    }
}
