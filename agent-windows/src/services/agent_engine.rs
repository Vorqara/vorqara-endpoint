use anyhow::{Context, Result};
use std::future::Future;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;
use tokio::sync::RwLock;
use tokio::task::JoinError;
use tokio::time::{interval, sleep};

use crate::api::auth::{
    authenticate_agent, complete_device_secret_rotation, recover_device_secret,
    rotate_device_secret,
};
use crate::api::client::{ApiClient, is_authentication_error, is_network_error};
use crate::api::health::submit_health;
use crate::config::config::AgentConfig;
use crate::device::health::collect_health;
use crate::services::bootstrap::bootstrap;
use crate::services::command_processor::process_pending_commands;
use crate::services::heartbeat_service::send_single_heartbeat;
use crate::storage::identity::{AgentIdentity, save_identity};

struct AgentSession {
    identity: AgentIdentity,
    access_token: String,
}

pub struct AgentEngine;

impl AgentEngine {
    pub async fn run() -> Result<()> {
        Self::run_with_shutdown(std::future::pending::<()>()).await
    }

    pub async fn run_with_shutdown<F>(shutdown: F) -> Result<()>
    where
        F: Future<Output = ()>,
    {
        tokio::pin!(shutdown);

        log::info!("====================================");
        log::info!("Vorqara Endpoint Agent");
        log::info!("====================================");

        let (config, api, identity, access_token) = tokio::select! {
            _ = &mut shutdown => return Ok(()),
            result = async {
                let config = AgentConfig::load(None)?;
                let api = ApiClient::new(&config.api_url, config.allow_insecure_http)?;
                let mut identity = bootstrap(&api, &config).await?;
                let access_token = if identity.pending_rotation_operation_id.is_some() {
                    resume_pending_rotation(&api, &config.identity_path, &mut identity).await?
                } else {
                    authenticate_with_retry(&api, &identity.endpoint_id, &identity.device_secret).await?
                };
                Ok::<_, anyhow::Error>((config, api, identity, access_token))
            } => result?,
        };
        let session = Arc::new(RwLock::new(AgentSession {
            identity,
            access_token,
        }));

        log::info!("Agent authenticated. Starting service workers.");

        let heartbeat_task = tokio::spawn(run_heartbeat_worker(
            api.clone(),
            Arc::clone(&session),
            config.heartbeat_interval_secs,
        ));
        let health_task = tokio::spawn(run_health_worker(
            api.clone(),
            Arc::clone(&session),
            config.health_interval_secs,
        ));
        let commands_task = tokio::spawn(run_command_worker(
            api.clone(),
            Arc::clone(&session),
            config.command_interval_secs,
        ));
        let rotation_task = tokio::spawn(run_rotation_worker(
            api,
            session,
            config.identity_path,
            config.secret_rotation_interval_secs,
        ));

        tokio::select! {
            _ = &mut shutdown => Ok(()),
            result = heartbeat_task => worker_exit_result(result, "heartbeat"),
            result = health_task => worker_exit_result(result, "health telemetry"),
            result = commands_task => worker_exit_result(result, "command polling"),
            result = rotation_task => worker_exit_result(result, "credential rotation"),
        }
    }
}

async fn refresh_access_token(api: &ApiClient, session: &Arc<RwLock<AgentSession>>) -> Result<()> {
    let (endpoint_id, device_secret, previous_token) = {
        let current = session.read().await;
        (
            current.identity.endpoint_id.clone(),
            current.identity.device_secret.clone(),
            current.access_token.clone(),
        )
    };

    let replacement = authenticate_with_retry(api, &endpoint_id, &device_secret).await?;
    let mut current = session.write().await;
    if current.access_token == previous_token {
        current.access_token = replacement;
    }
    Ok(())
}

async fn authenticate_with_retry(
    api: &ApiClient,
    endpoint_id: &str,
    device_secret: &str,
) -> Result<String> {
    let mut delay = Duration::from_secs(2);
    for attempt in 1..=5 {
        match authenticate_agent(api, endpoint_id, device_secret, env!("CARGO_PKG_VERSION")).await {
            Ok(response) if !response.access_token.trim().is_empty() => {
                return Ok(response.access_token);
            }
            Ok(_) => anyhow::bail!("Agent authentication response omitted the access token."),
            Err(error) if is_network_error(&error) && attempt < 5 => {
                log::warn!(
                    "Temporary network failure during agent authentication; retrying attempt {}/5.",
                    attempt + 1
                );
                sleep(delay).await;
                delay = (delay * 2).min(Duration::from_secs(30));
            }
            Err(error) => {
                return Err(error).context(
                    "Agent authentication failed. Verify network access and endpoint credentials.",
                );
            }
        }
    }
    unreachable!("authentication retry loop always returns")
}

async fn run_heartbeat_worker(
    api: ApiClient,
    session: Arc<RwLock<AgentSession>>,
    interval_secs: u64,
) -> Result<()> {
    let mut ticker = interval(Duration::from_secs(interval_secs));
    ticker.tick().await;
    loop {
        ticker.tick().await;
        let current = session.read().await;
        if let Err(error) =
            send_single_heartbeat(&api, &current.identity.endpoint_id, &current.access_token).await
        {
            if is_authentication_error(&error) {
                drop(current);
                refresh_access_token(&api, &session).await?;
                log::info!("Agent access token refreshed after an authentication rejection.");
                continue;
            }
            log::warn!(
                "Heartbeat delivery failed: {}",
                crate::logger::logger::redact_secrets(&error.to_string())
            );
        } else {
            log::debug!("Heartbeat delivered.");
        }
    }
}

async fn run_health_worker(
    api: ApiClient,
    session: Arc<RwLock<AgentSession>>,
    interval_secs: u64,
) -> Result<()> {
    let mut ticker = interval(Duration::from_secs(interval_secs));
    ticker.tick().await;
    loop {
        ticker.tick().await;
        let health = match collect_health() {
            Ok(health) => health,
            Err(error) => {
                log::warn!(
                    "Health collection failed: {}",
                    crate::logger::logger::redact_secrets(&error.to_string())
                );
                continue;
            }
        };
        let current = session.read().await;
        if let Err(error) = submit_health(
            &api,
            &current.identity.endpoint_id,
            &current.access_token,
            &health,
        )
        .await
        {
            if is_authentication_error(&error) {
                drop(current);
                refresh_access_token(&api, &session).await?;
                log::info!("Agent access token refreshed after an authentication rejection.");
                continue;
            }
            log::warn!(
                "Health telemetry submission failed: {}",
                crate::logger::logger::redact_secrets(&error.to_string())
            );
        } else {
            log::debug!("Health telemetry submitted.");
        }
    }
}

async fn run_command_worker(
    api: ApiClient,
    session: Arc<RwLock<AgentSession>>,
    interval_secs: u64,
) -> Result<()> {
    let mut ticker = interval(Duration::from_secs(interval_secs));
    ticker.tick().await;
    loop {
        ticker.tick().await;
        let current = session.read().await;
        if let Err(error) =
            process_pending_commands(&api, &current.identity.endpoint_id, &current.access_token)
                .await
        {
            if is_authentication_error(&error) {
                drop(current);
                refresh_access_token(&api, &session).await?;
                log::info!("Agent access token refreshed after an authentication rejection.");
                continue;
            }
            log::warn!(
                "Pending command processing failed: {}",
                crate::logger::logger::redact_secrets(&error.to_string())
            );
        }
    }
}

async fn run_rotation_worker(
    api: ApiClient,
    session: Arc<RwLock<AgentSession>>,
    identity_path: PathBuf,
    interval_secs: u64,
) -> Result<()> {
    let mut ticker = interval(Duration::from_secs(interval_secs));
    ticker.tick().await;
    loop {
        ticker.tick().await;
        let mut current = session.write().await;
        let operation_id = uuid::Uuid::new_v4().to_string();
        current.identity.pending_rotation_operation_id = Some(operation_id.clone());
        current.identity.pending_rotation_secret = None;
        save_identity(&identity_path, &current.identity)
            .context("Rotation operation could not be stored securely.")?;

        let replacement = match rotate_device_secret(
            &api,
            &current.access_token,
            &operation_id,
            &current.identity.device_secret,
        )
        .await
        {
            Ok(response) => response,
            Err(rotation_error) => match recover_device_secret(
                &api,
                &current.identity.endpoint_id,
                &operation_id,
                &current.identity.device_secret,
            )
            .await
            {
                Ok(response) => response,
                Err(recovery_error) => {
                    return Err(recovery_error).context(format!(
                        "Credential rotation outcome is unresolved; persisted operation will be recovered on restart (initial request: {}).",
                        crate::logger::logger::redact_secrets(&rotation_error.to_string())
                    ));
                }
            },
        };
        current.access_token = persist_and_complete_rotation(
            &api,
            &identity_path,
            &mut current.identity,
            &operation_id,
            replacement,
        )
        .await?;
        log::info!("Device secret rotation and endpoint re-authentication completed.");
    }
}

async fn resume_pending_rotation(
    api: &ApiClient,
    identity_path: &std::path::Path,
    identity: &mut AgentIdentity,
) -> Result<String> {
    let operation_id = identity
        .pending_rotation_operation_id
        .clone()
        .context("Pending credential rotation is missing its operation identifier.")?;

    if let Some(replacement_secret) = identity.pending_rotation_secret.clone() {
        match authenticate_with_retry(api, &identity.endpoint_id, &replacement_secret).await {
            Ok(access_token) => {
                complete_device_secret_rotation(api, &access_token, &operation_id).await?;
                identity.device_secret = replacement_secret;
                identity.pending_rotation_operation_id = None;
                identity.pending_rotation_secret = None;
                save_identity(identity_path, identity)?;
                return Ok(access_token);
            }
            Err(error) if is_network_error(&error) => return Err(error),
            Err(_) => {}
        }
    }

    match recover_device_secret(
        api,
        &identity.endpoint_id,
        &operation_id,
        &identity.device_secret,
    )
    .await
    {
        Ok(replacement) => {
            return persist_and_complete_rotation(
                api,
                identity_path,
                identity,
                &operation_id,
                replacement,
            )
            .await;
        }
        Err(recovery_error) => {
            let old_token =
                authenticate_with_retry(api, &identity.endpoint_id, &identity.device_secret)
                    .await
                    .context(format!(
                        "Pending credential rotation recovery failed: {}",
                        crate::logger::logger::redact_secrets(&recovery_error.to_string())
                    ))?;
            identity.pending_rotation_operation_id = None;
            identity.pending_rotation_secret = None;
            save_identity(identity_path, identity)?;
            Ok(old_token)
        }
    }
}

async fn persist_and_complete_rotation(
    api: &ApiClient,
    identity_path: &std::path::Path,
    identity: &mut AgentIdentity,
    operation_id: &str,
    replacement: crate::api::auth::RotateSecretResponse,
) -> Result<String> {
    if replacement.endpoint_id != identity.endpoint_id
        || replacement.operation_id != operation_id
        || replacement.device_secret.trim().is_empty()
    {
        anyhow::bail!("Credential rotation returned an invalid endpoint identity.");
    }
    let expires_at = chrono::DateTime::parse_from_rfc3339(&replacement.expires_at)
        .context("Credential rotation returned an invalid recovery expiry.")?;
    if expires_at <= chrono::Utc::now() {
        anyhow::bail!("Credential rotation recovery has already expired.");
    }

    identity.pending_rotation_operation_id = Some(operation_id.to_string());
    identity.pending_rotation_secret = Some(replacement.device_secret.clone());
    save_identity(identity_path, identity)
        .context("Replacement credential could not be stored securely.")?;

    let access_token =
        authenticate_with_retry(api, &identity.endpoint_id, &replacement.device_secret)
            .await
            .context("Re-authentication with the rotated device secret failed.")?;
    complete_device_secret_rotation(api, &access_token, operation_id)
        .await
        .context("Backend did not acknowledge durable credential persistence.")?;

    identity.device_secret = replacement.device_secret;
    identity.pending_rotation_operation_id = None;
    identity.pending_rotation_secret = None;
    save_identity(identity_path, identity)
        .context("Final credential identity could not be stored securely.")?;
    Ok(access_token)
}

fn worker_exit_result(
    result: std::result::Result<Result<()>, JoinError>,
    worker: &str,
) -> Result<()> {
    match result {
        Ok(Ok(())) => anyhow::bail!("The {worker} worker exited unexpectedly."),
        Ok(Err(error)) => Err(error).with_context(|| format!("The {worker} worker failed")),
        Err(error) => Err(error)
            .with_context(|| format!("The {worker} worker task panicked or was cancelled")),
    }
}
