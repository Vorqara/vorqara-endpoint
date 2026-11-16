use crate::device::{network, os};
use crate::models::endpoint::EndpointRegistration;
use crate::windows::powershell::execute;
use uuid::Uuid;

pub fn serial_number() -> Option<String> {
    if let Ok(sn) = execute("(Get-CimInstance -ClassName Win32_BIOS).SerialNumber") {
        let trimmed = sn.trim();
        if !trimmed.is_empty() && trimmed != "0" && trimmed.to_lowercase() != "to be filled by o.e.m." {
            return Some(trimmed.to_string());
        }
    }
    Some(Uuid::new_v4().to_string())
}

pub fn collect_device_info() -> EndpointRegistration {
    EndpointRegistration {
        hostname: os::hostname(),
        device_name: Some(os::hostname()),
        operating_system: os::os_name(),
        os_version: os::os_version(),
        agent_version: Some(env!("CARGO_PKG_VERSION").to_string()),
        serial_number: serial_number(),
        ip_address: network::ip_address(),
        mac_address: network::mac_address(),
        username: os::username(),
        status: "ONLINE".to_string(),
    }
}
