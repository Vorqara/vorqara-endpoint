use anyhow::Result;
use serde::{Deserialize, Serialize};

use sysinfo::{Disks, System};

use crate::windows::{
    bitlocker::bitlocker_enabled, defender::defender_enabled, firewall::firewall_enabled,
    secure_boot::secure_boot_enabled, tpm::tpm_enabled,
};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemHealth {
    pub cpu_usage: f64,

    pub memory_usage: f64,

    pub disk_usage: f64,

    pub uptime_seconds: u64,

    pub defender_enabled: Option<bool>,

    pub firewall_enabled: Option<bool>,

    #[serde(rename = "bitLockerEnabled")]
    pub bitlocker_enabled: Option<bool>,

    pub secure_boot_enabled: Option<bool>,

    pub tpm_enabled: Option<bool>,

    pub agent_running: bool,

    pub network_connected: Option<bool>,

    pub pending_restart: Option<bool>,
}

pub fn collect_health() -> Result<SystemHealth> {
    let mut system = System::new_all();

    system.refresh_all();

    let cpu_usage = system.global_cpu_usage() as f64;

    let total_memory = system.total_memory() as f64;

    let used_memory = system.used_memory() as f64;

    let memory_usage = if total_memory > 0.0 {
        (used_memory / total_memory) * 100.0
    } else {
        0.0
    };

    let disks = Disks::new_with_refreshed_list();

    let mut total_space: u64 = 0;
    let mut available_space: u64 = 0;

    for disk in disks.list() {
        total_space += disk.total_space();
        available_space += disk.available_space();
    }

    let used_space = total_space.saturating_sub(available_space);

    let disk_usage = if total_space > 0 {
        (used_space as f64 / total_space as f64) * 100.0
    } else {
        0.0
    };

    let uptime_seconds = System::uptime();

    Ok(SystemHealth {
        cpu_usage,

        memory_usage,

        disk_usage,

        uptime_seconds,

        defender_enabled: defender_enabled().ok(),

        firewall_enabled: firewall_enabled().ok(),

        bitlocker_enabled: bitlocker_enabled().ok(),

        secure_boot_enabled: secure_boot_enabled().ok(),

        tpm_enabled: tpm_enabled().ok(),

        agent_running: true,

        // Not yet collected reliably on every supported Windows build. Unknown is not healthy.
        network_connected: None,

        // Pending-restart detection is not implemented; report unknown rather than false.
        pending_restart: None,
    })
}

#[cfg(all(test, windows))]
mod tests {
    use super::collect_health;

    #[test]
    fn native_windows_health_collection_returns_typed_values() {
        let health = collect_health().expect("native health collection should execute");
        assert!(health.cpu_usage >= 0.0 && health.cpu_usage <= 100.0);
        assert!(health.memory_usage >= 0.0 && health.memory_usage <= 100.0);
        assert!(health.disk_usage >= 0.0 && health.disk_usage <= 100.0);
    }
}
