use anyhow::Result;
use serde::Serialize;

use super::client::ApiClient;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CommandResultRequest {
    pub success: bool,
    #[serde(skip_serializing_if = "is_false")]
    pub unsupported: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub output: Option<serde_json::Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub exit_code: Option<i32>,
}

fn is_false(value: &bool) -> bool {
    !value
}

pub async fn submit_command_result(
    api: &ApiClient,
    jwt: &str,
    command_id: &str,
    success: bool,
    unsupported: bool,
    output: Option<serde_json::Value>,
    error: Option<String>,
    exit_code: Option<i32>,
) -> Result<()> {
    let endpoint = format!("/endpoint-commands/{}/result", command_id);
    let request = CommandResultRequest {
        success,
        unsupported,
        output,
        error,
        exit_code,
    };

    api.post_authorized::<CommandResultRequest, serde_json::Value>(&endpoint, jwt, &request)
        .await?;

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::CommandResultRequest;

    #[test]
    fn unsupported_result_is_not_success_shaped() {
        let body = serde_json::to_value(CommandResultRequest {
            success: false,
            unsupported: true,
            output: Some(serde_json::json!({"status": "UNSUPPORTED"})),
            error: Some("NOT_IMPLEMENTED: unsupported".to_string()),
            exit_code: None,
        })
        .unwrap();

        assert_eq!(body["success"], false);
        assert_eq!(body["unsupported"], true);
        assert_eq!(body["output"]["status"], "UNSUPPORTED");
        assert!(body.get("exitCode").is_none());
    }
}
