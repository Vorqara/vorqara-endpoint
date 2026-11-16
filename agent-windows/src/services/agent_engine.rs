use anyhow::Result;
use std::time::Duration;
use tokio::time::interval;

use crate::api::{
    auth::authenticate_agent,
    client::ApiClient,
    health::submit_health,
    register::register_endpoint,
};

use crate::device::{
    hardware::collect_device_info,
    health::collect_health,
};

use crate::services::{
    command_processor::process_pending_commands,
    heartbeat_service::send_single_heartbeat,
};

use crate::storage::identity::{
    load_identity,
    save_identity,
    AgentIdentity,
};

pub struct AgentEngine;

impl AgentEngine {
    pub async fn run() -> Result<()> {
        log::info!("====================================");
        log::info!("Vorqara Endpoint Agent");
        log::info!("====================================");

        let api_url = std::env::var("VORQARA_API_URL")
            .or_else(|_| std::env::var("API_URL"))
            .unwrap_or_else(|_| "http://localhost:3000/api".to_string());

        let api = ApiClient::new(&api_url);

        let (endpoint_id, jwt) =
            if let Some(identity) = load_identity() {
                log::info!("Loaded existing agent identity: {}", identity.endpoint_id);
                (
                    identity.endpoint_id,
                    identity.jwt,
                )
            } else {
                let registration_key = std::env::var("AGENT_REGISTRATION_KEY")
                    .unwrap_or_else(|_| "vorqara-agent-dev".to_string());

                log::info!("Authenticating with backend at {}...", api_url);

                let device_info = collect_device_info();

                let login = authenticate_agent(
                    &api,
                    &registration_key,
                    &device_info.hostname,
                    &device_info.operating_system,
                    device_info.agent_version.as_deref().unwrap_or(env!("CARGO_PKG_VERSION")),
                )
                .await?;

                log::info!("Agent authentication successful.");

                let endpoint_id = register_endpoint(
                    &api,
                    &login.access_token,
                    &device_info,
                )
                .await?;

                log::info!("Endpoint registered with ID: {}", endpoint_id);

                save_identity(&AgentIdentity {
                    endpoint_id: endpoint_id.clone(),
                    jwt: login.access_token.clone(),
                })?;

                (
                    endpoint_id,
                    login.access_token,
                )
            };

        log::info!("Agent initialized. Starting independent asynchronous worker loops...");

        // ---------------------------------------------------------
        // Concurrently run independent asynchronous workers
        // ---------------------------------------------------------
        let heartbeat_api = api.clone();
        let heartbeat_id = endpoint_id.clone();
        let heartbeat_jwt = jwt.clone();
        let heartbeat_task = tokio::spawn(async move {
            let mut ticker = interval(Duration::from_secs(30));
            loop {
                ticker.tick().await;
                if let Err(e) = send_single_heartbeat(&heartbeat_api, &heartbeat_id, &heartbeat_jwt).await {
                    log::warn!("Heartbeat check failed: {}", e);
                } else {
                    log::debug!("Heartbeat delivered.");
                }
            }
        });

        let health_api = api.clone();
        let health_id = endpoint_id.clone();
        let health_jwt = jwt.clone();
        let health_task = tokio::spawn(async move {
            let mut ticker = interval(Duration::from_secs(60));
            loop {
                ticker.tick().await;
                match collect_health() {
                    Ok(health) => {
                        if let Err(e) = submit_health(&health_api, &health_id, &health_jwt, &health).await {
                            log::warn!("Telemetry submission failed: {}", e);
                        } else {
                            log::debug!("Telemetry successfully submitted.");
                        }
                    }
                    Err(e) => {
                        log::error!("Telemetry collection error: {}", e);
                    }
                }
            }
        });

        let commands_api = api.clone();
        let commands_id = endpoint_id.clone();
        let commands_jwt = jwt.clone();
        let commands_task = tokio::spawn(async move {
            let mut ticker = interval(Duration::from_secs(10));
            loop {
                ticker.tick().await;
                if let Err(e) = process_pending_commands(&commands_api, &commands_id, &commands_jwt).await {
                    log::warn!("Pending command polling failed: {}", e);
                }
            }
        });

        tokio::select! {
            _ = heartbeat_task => log::error!("Heartbeat task terminated unexpectedly."),
            _ = health_task => log::error!("Health task terminated unexpectedly."),
            _ = commands_task => log::error!("Commands task terminated unexpectedly."),
        }

        Ok(())
    }
}
