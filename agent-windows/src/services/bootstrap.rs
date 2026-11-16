use anyhow::Result;

use crate::api::auth::authenticate_agent;
use crate::api::client::ApiClient;
use crate::api::register::register_endpoint;

use crate::device::hardware::collect_device_info;

use crate::storage::identity::{
    load_identity,
    save_identity,
    AgentIdentity,
};

pub async fn bootstrap(api: &ApiClient) -> Result<AgentIdentity> {
    // Already registered?
    if let Some(identity) = load_identity() {
        log::info!("Existing identity loaded: {}", identity.endpoint_id);
        return Ok(identity);
    }

    log::info!("Collecting device inventory for bootstrap...");
    let endpoint = collect_device_info();

    let registration_key = std::env::var("AGENT_REGISTRATION_KEY")
        .unwrap_or_else(|_| "vorqara-agent-dev".to_string());

    log::info!("Authenticating agent with backend...");
    let login = authenticate_agent(
        api,
        &registration_key,
        &endpoint.hostname,
        &endpoint.operating_system,
        endpoint.agent_version.as_deref().unwrap_or(env!("CARGO_PKG_VERSION")),
    )
    .await?;

    log::info!("Authentication successful. Registering endpoint...");

    let endpoint_id = register_endpoint(
        api,
        &login.access_token,
        &endpoint,
    )
    .await?;

    let identity = AgentIdentity {
        endpoint_id: endpoint_id.clone(),
        jwt: login.access_token,
    };

    save_identity(&identity)?;

    log::info!("Agent registration complete. Assigned Endpoint ID: {}", endpoint_id);

    Ok(identity)
}
