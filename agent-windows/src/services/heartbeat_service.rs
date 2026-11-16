use anyhow::Result;
use tokio::time::{sleep, Duration};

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

pub async fn send_single_heartbeat(
    api: &ApiClient,
    endpoint_id: &str,
    jwt: &str,
) -> Result<()> {
    let payload = collect_heartbeat_payload();
    send_heartbeat(api, endpoint_id, jwt, &payload).await
}

pub async fn run_heartbeat_loop(
    api: ApiClient,
    endpoint_id: String,
    jwt: String,
    interval_secs: u64,
) {
    let mut interval = tokio::time::interval(Duration::from_secs(interval_secs));
    loop {
        interval.tick().await;

        match send_single_heartbeat(&api, &endpoint_id, &jwt).await {
            Ok(_) => {
                log::debug!("Heartbeat sent successfully.");
            }
            Err(err) => {
                log::warn!("Heartbeat failed: {}", err);
            }
        }
    }
}
