use std::io::Write;

/// Redacts sensitive Vorqara credentials and bearer tokens from log messages.
pub fn redact_secrets(message: &str) -> String {
    let mut output = String::with_capacity(message.len());
    let mut chars = message.char_indices().peekable();

    while let Some((idx, _)) = chars.peek().copied() {
        let rest = &message[idx..];
        if rest.starts_with("vorq_enroll_") || rest.starts_with("vorq_devsec_") {
            let prefix_len = 12; // "vorq_enroll_" or "vorq_devsec_"
            output.push_str(&rest[..prefix_len]);
            output.push_str("[REDACTED]");
            let mut end = prefix_len;
            for (rel_idx, ch) in rest[prefix_len..].char_indices() {
                if ch.is_ascii_alphanumeric() || ch == '_' || ch == '-' {
                    end = prefix_len + rel_idx + ch.len_utf8();
                } else {
                    break;
                }
            }
            while let Some(&(c_idx, _)) = chars.peek() {
                if c_idx < idx + end {
                    chars.next();
                } else {
                    break;
                }
            }
            continue;
        }

        if rest.starts_with("Bearer ") {
            output.push_str("Bearer [REDACTED]");
            let stripped = rest.strip_prefix("Bearer ").unwrap_or("");
            let mut end = 7;
            for (rel_idx, ch) in stripped.char_indices() {
                if ch.is_ascii_alphanumeric() || ch == '.' || ch == '_' || ch == '-' {
                    end = 7 + rel_idx + ch.len_utf8();
                } else {
                    break;
                }
            }
            while let Some(&(c_idx, _)) = chars.peek() {
                if c_idx < idx + end {
                    chars.next();
                } else {
                    break;
                }
            }
            continue;
        }

        if let Some((_, ch)) = chars.next() {
            output.push(ch);
        }
    }

    output
}

pub fn init_logger() {
    let env = env_logger::Env::default().default_filter_or("info");
    let _ = env_logger::Builder::from_env(env)
        .format(|buf, record| {
            let timestamp = chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Secs, true);
            let sanitized = redact_secrets(&record.args().to_string());
            writeln!(
                buf,
                "[{} {} {}] {}",
                timestamp,
                record.level(),
                record.target(),
                sanitized
            )
        })
        .try_init();
}

#[cfg(test)]
mod tests {
    use super::redact_secrets;

    #[test]
    fn redacts_enrollment_tokens_device_secrets_and_bearer_jwts() {
        let sample = "token=vorq_enroll_abcdef123456 secret=vorq_devsec_99887766 auth=\"Bearer eyJhbGciOi.payload.sig\" done";
        let redacted = redact_secrets(sample);
        assert!(!redacted.contains("abcdef123456"));
        assert!(!redacted.contains("99887766"));
        assert!(!redacted.contains("eyJhbGciOi"));
        assert!(redacted.contains("vorq_enroll_[REDACTED]"));
        assert!(redacted.contains("vorq_devsec_[REDACTED]"));
        assert!(redacted.contains("Bearer [REDACTED]"));
    }
}
