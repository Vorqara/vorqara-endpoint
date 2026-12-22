use anyhow::{Context, Result, bail};
use reqwest::Url;
use std::fmt;
use std::net::IpAddr;
use std::path::PathBuf;

pub const DEFAULT_API_URL: &str = "http://localhost:3000/api";
pub const DEFAULT_HEARTBEAT_INTERVAL_SECS: u64 = 30;
pub const DEFAULT_HEALTH_INTERVAL_SECS: u64 = 60;
pub const DEFAULT_COMMAND_INTERVAL_SECS: u64 = 10;
pub const DEFAULT_SECRET_ROTATION_INTERVAL_SECS: u64 = 12 * 60 * 60;

#[derive(Clone)]
pub struct AgentConfig {
    pub api_url: String,
    pub allow_insecure_http: bool,
    pub enrollment_token: Option<String>,
    pub identity_path: PathBuf,
    pub heartbeat_interval_secs: u64,
    pub health_interval_secs: u64,
    pub command_interval_secs: u64,
    pub secret_rotation_interval_secs: u64,
}

impl fmt::Debug for AgentConfig {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("AgentConfig")
            .field("api_url", &self.api_url)
            .field("allow_insecure_http", &self.allow_insecure_http)
            .field(
                "enrollment_token",
                &self.enrollment_token.as_ref().map(|_| "[REDACTED]"),
            )
            .field("identity_path", &self.identity_path)
            .field("heartbeat_interval_secs", &self.heartbeat_interval_secs)
            .field("health_interval_secs", &self.health_interval_secs)
            .field("command_interval_secs", &self.command_interval_secs)
            .field(
                "secret_rotation_interval_secs",
                &self.secret_rotation_interval_secs,
            )
            .finish()
    }
}

impl AgentConfig {
    pub fn load(enrollment_token_override: Option<String>) -> Result<Self> {
        let allow_insecure_http = std::env::var("VORQARA_ALLOW_INSECURE_HTTP")
            .map(|value| value.trim().eq_ignore_ascii_case("true"))
            .unwrap_or(false);
        let raw_api_url = std::env::var("VORQARA_API_URL")
            .ok()
            .or_else(|| std::env::var("API_URL").ok())
            .or_else(|| allow_insecure_http.then(|| DEFAULT_API_URL.to_string()))
            .ok_or_else(|| {
                anyhow::anyhow!(
                    "VORQARA_API_URL must be configured; HTTP requires explicit local-development opt-in."
                )
            })?;

        let api_url = normalize_api_url(&raw_api_url, allow_insecure_http)?;

        let enrollment_token = enrollment_token_override
            .or_else(|| std::env::var("VORQARA_ENROLLMENT_TOKEN").ok())
            .or_else(|| std::env::var("AGENT_ENROLLMENT_TOKEN").ok())
            .map(|t| t.trim().to_string())
            .filter(|t| !t.is_empty());

        let identity_path = resolve_identity_path();

        let heartbeat_interval_secs = parse_env_u64(
            "VORQARA_HEARTBEAT_INTERVAL_SECS",
            DEFAULT_HEARTBEAT_INTERVAL_SECS,
            5,
        );
        let health_interval_secs = parse_env_u64(
            "VORQARA_HEALTH_INTERVAL_SECS",
            DEFAULT_HEALTH_INTERVAL_SECS,
            10,
        );
        let command_interval_secs = parse_env_u64(
            "VORQARA_COMMAND_INTERVAL_SECS",
            DEFAULT_COMMAND_INTERVAL_SECS,
            3,
        );
        let secret_rotation_interval_secs = parse_env_u64(
            "VORQARA_SECRET_ROTATION_INTERVAL_SECS",
            DEFAULT_SECRET_ROTATION_INTERVAL_SECS,
            60,
        );

        Ok(Self {
            api_url,
            allow_insecure_http,
            enrollment_token,
            identity_path,
            heartbeat_interval_secs,
            health_interval_secs,
            command_interval_secs,
            secret_rotation_interval_secs,
        })
    }

    /// Extracts the backend host/IP component from `api_url` for firewall allow-rules
    /// during network isolation.
    #[cfg(test)]
    pub fn api_host(&self) -> Option<String> {
        let without_scheme = self
            .api_url
            .strip_prefix("https://")
            .or_else(|| self.api_url.strip_prefix("http://"))?;

        let authority = without_scheme.split('/').next()?;
        let host = if authority.starts_with('[') {
            authority
                .split(']')
                .next()
                .map(|h| h.trim_start_matches('['))
        } else {
            authority.split(':').next()
        }?;

        let trimmed = host.trim();
        if trimmed.is_empty() {
            None
        } else {
            Some(trimmed.to_string())
        }
    }
}

pub fn normalize_api_url(raw: &str, allow_insecure_http: bool) -> Result<String> {
    let trimmed = raw.trim().trim_end_matches('/');
    let parsed = Url::parse(trimmed).context("VORQARA_API_URL is not a valid URL")?;

    if !parsed.username().is_empty() || parsed.password().is_some() {
        bail!("VORQARA_API_URL must not contain credentials.");
    }
    if parsed.query().is_some() || parsed.fragment().is_some() {
        bail!("VORQARA_API_URL must not contain a query or fragment.");
    }

    match parsed.scheme() {
        "https" => {}
        "http"
            if allow_insecure_http && parsed.host_str().map(is_loopback_host).unwrap_or(false) => {}
        "http" => {
            bail!(
                "HTTP is allowed only for loopback development when VORQARA_ALLOW_INSECURE_HTTP=true."
            );
        }
        _ => bail!("VORQARA_API_URL must use HTTPS."),
    }

    if trimmed.ends_with("/api") {
        Ok(trimmed.to_string())
    } else {
        Ok(format!("{}/api", trimmed))
    }
}

fn is_loopback_host(host: &str) -> bool {
    host.eq_ignore_ascii_case("localhost")
        || host
            .parse::<IpAddr>()
            .map(|address| address.is_loopback())
            .unwrap_or(false)
}

fn parse_env_u64(key: &str, default: u64, min_val: u64) -> u64 {
    std::env::var(key)
        .ok()
        .and_then(|v| v.trim().parse::<u64>().ok())
        .map(|v| v.max(min_val))
        .unwrap_or(default)
}

pub fn resolve_identity_path() -> PathBuf {
    if let Ok(explicit) = std::env::var("VORQARA_IDENTITY_PATH") {
        let trimmed = explicit.trim();
        if !trimmed.is_empty() {
            return PathBuf::from(trimmed);
        }
    }

    if let Ok(program_data) = std::env::var("ProgramData") {
        let candidate_dir = PathBuf::from(program_data).join("Vorqara").join("Endpoint");
        if ensure_writable_dir(&candidate_dir) {
            return candidate_dir.join("identity.dpapi");
        }
    }

    if let Ok(local_app_data) = std::env::var("LOCALAPPDATA") {
        let candidate_dir = PathBuf::from(local_app_data)
            .join("Vorqara")
            .join("Endpoint");
        if ensure_writable_dir(&candidate_dir) {
            return candidate_dir.join("identity.dpapi");
        }
    }

    PathBuf::from("vorqara_identity.dpapi")
}

fn ensure_writable_dir(dir: &PathBuf) -> bool {
    if std::fs::create_dir_all(dir).is_err() {
        return false;
    }
    let probe = dir.join(".vorqara_write_probe");
    if std::fs::write(&probe, b"").is_ok() {
        let _ = std::fs::remove_file(&probe);
        true
    } else {
        false
    }
}

#[cfg(test)]
mod tests {
    use super::{AgentConfig, normalize_api_url};
    use std::path::PathBuf;

    #[test]
    fn normalizes_api_base_url_with_api_prefix() {
        assert_eq!(
            normalize_api_url("https://api.vorqara.com", false).unwrap(),
            "https://api.vorqara.com/api"
        );
        assert_eq!(
            normalize_api_url("http://localhost:3000/api/", true).unwrap(),
            "http://localhost:3000/api"
        );
        assert!(normalize_api_url("http://localhost:3000", false).is_err());
        assert!(normalize_api_url("http://192.0.2.1:3000", true).is_err());
        assert!(normalize_api_url("ftp://invalid.local", false).is_err());
        assert!(normalize_api_url("https://user:pass@example.com", false).is_err());
    }

    #[test]
    fn redacts_enrollment_token_in_debug_output() {
        let cfg = AgentConfig {
            api_url: "https://api.vorqara.com/api".to_string(),
            allow_insecure_http: false,
            enrollment_token: Some("vorq_enroll_supersecretvalue".to_string()),
            identity_path: PathBuf::from("identity.dpapi"),
            heartbeat_interval_secs: 30,
            health_interval_secs: 60,
            command_interval_secs: 10,
            secret_rotation_interval_secs: 43200,
        };
        let debug_str = format!("{:?}", cfg);
        assert!(!debug_str.contains("supersecretvalue"));
        assert!(debug_str.contains("[REDACTED]"));
        assert_eq!(cfg.api_host().as_deref(), Some("api.vorqara.com"));
    }
}
