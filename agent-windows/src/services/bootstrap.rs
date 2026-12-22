use anyhow::Result;

use crate::api::client::ApiClient;
use crate::api::enrollment::enroll_endpoint;
use crate::config::config::AgentConfig;
use crate::device::hardware::collect_device_info;
use crate::storage::identity::{
    AgentIdentity, load_identity, load_pending_enrollment, remove_pending_enrollment,
    save_identity, save_pending_enrollment,
};

pub async fn bootstrap(api: &ApiClient, config: &AgentConfig) -> Result<AgentIdentity> {
    if let Some(identity) = load_identity(&config.identity_path)? {
        log::info!("Loaded endpoint identity: {}", identity.endpoint_id);
        return Ok(identity);
    }

    let pending_path = config.identity_path.with_extension("enrollment.dpapi");
    let (operation_id, enrollment_token) = match load_pending_enrollment(&pending_path)? {
        Some((operation_id, stored_token)) => {
            if let Some(configured_token) = config.enrollment_token.as_deref() {
                if !configured_token.trim().is_empty() && configured_token.trim() != stored_token {
                    anyhow::bail!(
                        "Configured enrollment token differs from the protected pending enrollment."
                    );
                }
            }
            (operation_id, stored_token)
        }
        None => {
            let enrollment_token = config
                .enrollment_token
                .as_deref()
                .map(str::trim)
                .filter(|token| !token.is_empty())
                .ok_or_else(|| {
                    anyhow::anyhow!(
                        "No endpoint identity is stored. Set VORQARA_ENROLLMENT_TOKEN to enroll this device."
                    )
                })?
                .to_string();
            let operation_id = uuid::Uuid::new_v4().to_string();
            save_pending_enrollment(&pending_path, &operation_id, &enrollment_token)?;
            (operation_id, enrollment_token)
        }
    };

    log::info!("Collecting device metadata for enrollment...");
    let device_info = collect_device_info();
    let enrollment = enroll_endpoint(api, &operation_id, &enrollment_token, &device_info)
        .await
        .map_err(|error| {
            anyhow::anyhow!(
                "Enrollment failed; the outcome may be unknown. Check endpoint inventory before retrying. ({})",
                crate::logger::logger::redact_secrets(&error.to_string())
            )
        })?;

    if enrollment.endpoint_id.trim().is_empty()
        || enrollment.organization_id.trim().is_empty()
        || enrollment.device_secret.trim().is_empty()
        || enrollment.operation_id != operation_id
    {
        anyhow::bail!("Enrollment response omitted required endpoint credentials.");
    }

    let identity = AgentIdentity {
        endpoint_id: enrollment.endpoint_id,
        organization_id: enrollment.organization_id,
        device_secret: enrollment.device_secret,
        pending_rotation_operation_id: None,
        pending_rotation_secret: None,
    };

    save_identity(&config.identity_path, &identity)?;
    remove_pending_enrollment(&pending_path)?;
    log::info!("Endpoint enrollment completed: {}", identity.endpoint_id);
    Ok(identity)
}

#[cfg(test)]
mod tests {
    use super::bootstrap;
    use crate::api::client::ApiClient;
    use crate::config::config::AgentConfig;
    use crate::storage::identity::{AgentIdentity, save_identity};
    use std::path::PathBuf;

    fn config(identity_path: PathBuf, enrollment_token: Option<String>) -> AgentConfig {
        AgentConfig {
            api_url: "https://127.0.0.1:3000/api".to_string(),
            allow_insecure_http: false,
            enrollment_token,
            identity_path,
            heartbeat_interval_secs: 30,
            health_interval_secs: 60,
            command_interval_secs: 10,
            secret_rotation_interval_secs: 43_200,
        }
    }

    #[tokio::test]
    async fn startup_without_identity_or_enrollment_token_fails_closed() {
        let path = std::env::temp_dir().join(format!(
            "vorqara_missing_enrollment_{}.dpapi",
            uuid::Uuid::new_v4()
        ));
        let api = ApiClient::new("https://127.0.0.1:3000/api", false).unwrap();
        let agent_config = config(PathBuf::from(&path), None);

        assert!(bootstrap(&api, &agent_config).await.is_err());
        assert!(!path.exists());
    }

    #[tokio::test]
    async fn startup_reuses_existing_dpapi_identity_without_enrollment() {
        let directory = std::env::temp_dir().join(format!(
            "vorqara_existing_identity_{}",
            uuid::Uuid::new_v4()
        ));
        std::fs::create_dir_all(&directory).unwrap();
        let path = directory.join("identity.dpapi");
        let identity = AgentIdentity {
            endpoint_id: "endpoint-existing".to_string(),
            organization_id: "organization-existing".to_string(),
            device_secret: "vorq_devsec_existing_secret".to_string(),
            pending_rotation_operation_id: None,
            pending_rotation_secret: None,
        };
        save_identity(&path, &identity).unwrap();

        let api = ApiClient::new("https://127.0.0.1:3000/api", false).unwrap();
        let agent_config = config(path, None);
        let loaded = bootstrap(&api, &agent_config).await.unwrap();

        assert_eq!(loaded.endpoint_id, identity.endpoint_id);
        assert_eq!(loaded.organization_id, identity.organization_id);
        assert_eq!(loaded.device_secret, identity.device_secret);
        std::fs::remove_dir_all(directory).unwrap();
    }
}
