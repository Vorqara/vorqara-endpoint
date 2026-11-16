use anyhow::Result;

use crate::api::client::ApiClient;
use crate::models::heartbeat::HeartbeatPayload;

pub async fn send_heartbeat(
    api: &ApiClient,
    endpoint_id: &str,
    jwt: &str,
    payload: &HeartbeatPayload,
) -> Result<()> {
    api.post_authorized_no_response(
        &format!("/endpoints/{}/heartbeat", endpoint_id),
        jwt,
        payload,
    )
    .await?;

    Ok(())
}
