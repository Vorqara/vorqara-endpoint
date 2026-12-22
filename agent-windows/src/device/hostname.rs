pub fn get_hostname() -> String {
    if let Ok(os_str) = hostname::get() {
        let candidate = os_str.to_string_lossy().trim().to_string();
        if !candidate.is_empty() {
            return candidate;
        }
    }

    if let Ok(env_host) = std::env::var("COMPUTERNAME") {
        let candidate = env_host.trim().to_string();
        if !candidate.is_empty() {
            return candidate;
        }
    }

    "UNKNOWN-WINDOWS-HOST".to_string()
}

#[cfg(test)]
mod tests {
    use super::get_hostname;

    #[test]
    fn returns_non_empty_hostname() {
        let name = get_hostname();
        assert!(!name.trim().is_empty());
    }
}
