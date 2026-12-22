use sysinfo::System;

use super::hostname::get_hostname;

pub fn hostname() -> String {
    get_hostname()
}

pub fn os_name() -> String {
    "WINDOWS".to_string()
}

pub fn os_version() -> Option<String> {
    System::long_os_version()
}

pub fn username() -> Option<String> {
    std::env::var("USERNAME")
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}
