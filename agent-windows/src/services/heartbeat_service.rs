use anyhow::Result;

use crate::api::client::ApiClient;
use crate::api::heartbeat::send_heartbeat;
use crate::device::{network, os};
use crate::models::heartbeat::HeartbeatPayload;

pub fn collect_heartbeat_payload() -> HeartbeatPayload {
    HeartbeatPayload {
        ip_address: network::ip_address(),
        username: os::username(),
        agent_version: Some(env!("CARGO_PKG_VERSION").to_string()),
    }
}

pub async fn send_single_heartbeat(api: &ApiClient, endpoint_id: &str, jwt: &str) -> Result<()> {
    let payload = collect_heartbeat_payload();
    send_heartbeat(api, endpoint_id, jwt, &payload).await
}

