use anyhow::{Context, Result, anyhow, bail};
use serde::{Deserialize, Serialize};
use std::fmt;
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::Path;

const IDENTITY_MAGIC: &[u8; 8] = b"VORQDP1\0";
const ENROLLMENT_MAGIC: &[u8; 8] = b"VORENP1\0";
const DPAPI_ENTROPY: &[u8] = b"VorqaraEndpointIdentityStoreV1";

#[derive(Clone, Serialize, Deserialize)]
pub struct AgentIdentity {
    pub endpoint_id: String,
    pub organization_id: String,
    pub device_secret: String,
    #[serde(default)]
    pub pending_rotation_operation_id: Option<String>,
    #[serde(default)]
    pub pending_rotation_secret: Option<String>,
}

#[derive(Serialize, Deserialize)]
struct PendingEnrollmentOperation {
    operation_id: String,
    enrollment_token: String,
}

pub fn save_pending_enrollment(
    path: &Path,
    operation_id: &str,
    enrollment_token: &str,
) -> Result<()> {
    if operation_id.trim().is_empty() || enrollment_token.trim().is_empty() {
        bail!("Cannot persist an incomplete enrollment operation.");
    }
    let mut payload = serde_json::to_vec(&PendingEnrollmentOperation {
        operation_id: operation_id.to_string(),
        enrollment_token: enrollment_token.to_string(),
    })?;
    let encrypted = dpapi_protect(&payload);
    zeroize_bytes(&mut payload);
    let protected = encrypted?;
    save_protected_document(path, ENROLLMENT_MAGIC, &protected)
}

pub fn load_pending_enrollment(path: &Path) -> Result<Option<(String, String)>> {
    if !path.exists() {
        return Ok(None);
    }
    let raw = fs::read(path)
        .with_context(|| format!("Failed to read enrollment operation '{}'", path.display()))?;
    if raw.len() <= ENROLLMENT_MAGIC.len() || &raw[..ENROLLMENT_MAGIC.len()] != ENROLLMENT_MAGIC {
        bail!("Enrollment operation store is corrupted or unsupported.");
    }
    let mut plaintext = dpapi_unprotect(&raw[ENROLLMENT_MAGIC.len()..])
        .context("Failed to decrypt enrollment operation via Windows DPAPI.")?;
    let parsed = serde_json::from_slice::<PendingEnrollmentOperation>(&plaintext);
    zeroize_bytes(&mut plaintext);
    let operation = parsed.context("Enrollment operation payload is malformed.")?;
    if operation.operation_id.trim().is_empty() || operation.enrollment_token.trim().is_empty() {
        bail!("Enrollment operation store is missing required fields.");
    }
    Ok(Some((operation.operation_id, operation.enrollment_token)))
}

pub fn remove_pending_enrollment(path: &Path) -> Result<()> {
    if path.exists() {
        fs::remove_file(path).with_context(|| {
            format!(
                "Failed to remove completed enrollment operation '{}'",
                path.display()
            )
        })?;
    }
    Ok(())
}

impl fmt::Debug for AgentIdentity {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("AgentIdentity")
            .field("endpoint_id", &self.endpoint_id)
            .field("organization_id", &self.organization_id)
            .field("device_secret", &"[REDACTED]")
            .finish()
    }
}

/// Saves endpoint identity and device secret encrypted at rest via Windows DPAPI.
/// Refuses to fall back to plaintext persistence under any circumstance.
pub fn save_identity(path: &Path, identity: &AgentIdentity) -> Result<()> {
    if identity.endpoint_id.trim().is_empty()
        || identity.organization_id.trim().is_empty()
        || identity.device_secret.trim().is_empty()
    {
        bail!("Cannot persist incomplete endpoint identity.");
    }

    if let Some(parent) = path.parent() {
        if !parent.as_os_str().is_empty() {
            fs::create_dir_all(parent).with_context(|| {
                format!(
                    "Failed to create credential directory '{}'",
                    parent.display()
                )
            })?;
        }
    }

    let mut json_bytes = serde_json::to_vec(identity)?;
    let encrypted = dpapi_protect(&json_bytes);
    zeroize_bytes(&mut json_bytes);
    let protected = encrypted?;

    save_protected_document(path, IDENTITY_MAGIC, &protected)
}

fn save_protected_document(path: &Path, magic: &[u8; 8], protected: &[u8]) -> Result<()> {
    if let Some(parent) = path.parent() {
        if !parent.as_os_str().is_empty() {
            fs::create_dir_all(parent).with_context(|| {
                format!(
                    "Failed to create credential directory '{}'",
                    parent.display()
                )
            })?;
        }
    }

    let mut envelope = Vec::with_capacity(magic.len() + protected.len());
    envelope.extend_from_slice(magic);
    envelope.extend_from_slice(protected);

    let file_name = path
        .file_name()
        .context("Credential path does not include a file name.")?
        .to_string_lossy();
    let tmp_path = path.with_file_name(format!("{}.{}.tmp", file_name, uuid::Uuid::new_v4()));
    let mut tmp_file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&tmp_path)
        .with_context(|| {
            format!(
                "Failed to create temporary credential store '{}'",
                tmp_path.display()
            )
        })?;

    if let Err(error) = restrict_file_acls(&tmp_path) {
        drop(tmp_file);
        return Err(remove_temporary_file(&tmp_path, error));
    }

    if let Err(error) = tmp_file
        .write_all(&envelope)
        .and_then(|_| tmp_file.sync_all())
    {
        drop(tmp_file);
        return Err(remove_temporary_file(
            &tmp_path,
            anyhow!(error).context("Failed to write temporary credential store."),
        ));
    }
    drop(tmp_file);

    if let Err(error) = fs::rename(&tmp_path, path) {
        return Err(remove_temporary_file(
            &tmp_path,
            anyhow!(error).context(format!(
                "Failed to atomically replace credential store '{}'",
                path.display()
            )),
        ));
    }

    Ok(())
}

/// Loads and decrypts the endpoint identity via Windows DPAPI.
/// Returns `Ok(None)` if no identity file exists yet, and `Err` if the file
/// exists but is corrupted, tampered, or cannot be decrypted.
pub fn load_identity(path: &Path) -> Result<Option<AgentIdentity>> {
    if !path.exists() {
        return Ok(None);
    }

    let raw = fs::read(path)
        .with_context(|| format!("Failed to read DPAPI credential store '{}'", path.display()))?;

    if raw.len() <= IDENTITY_MAGIC.len() || &raw[..IDENTITY_MAGIC.len()] != IDENTITY_MAGIC {
        bail!("Credential store is corrupted or uses an unsupported non-DPAPI format.");
    }

    let ciphertext = &raw[IDENTITY_MAGIC.len()..];
    let mut plaintext = dpapi_unprotect(ciphertext)
        .context("Failed to decrypt agent credentials via Windows DPAPI.")?;

    let parsed = serde_json::from_slice::<AgentIdentity>(&plaintext);
    zeroize_bytes(&mut plaintext);
    let parsed = parsed.context("Decrypted credential store payload is malformed.")?;

    if parsed.endpoint_id.trim().is_empty()
        || parsed.organization_id.trim().is_empty()
        || parsed.device_secret.trim().is_empty()
    {
        bail!("Loaded credential store is missing required identity fields.");
    }

    Ok(Some(parsed))
}

fn zeroize_bytes(buf: &mut [u8]) {
    for b in buf.iter_mut() {
        unsafe {
            std::ptr::write_volatile(b, 0);
        }
    }
}

#[cfg(windows)]
fn restrict_file_acls(path: &Path) -> Result<()> {
    let path_str = path.to_string_lossy();
    let username = std::env::var("USERNAME")
        .context("The current Windows account is unavailable for credential ACLs.")?;
    let username = username.trim();
    if username.is_empty() {
        bail!("The current Windows account is empty; refusing to store endpoint credentials.");
    }
    let user_grant = format!("{}:F", username);
    let output = std::process::Command::new("icacls")
        .args([
            path_str.as_ref(),
            "/inheritance:r",
            "/grant:r",
            "*S-1-5-18:F",
            "/grant:r",
            "*S-1-5-32-544:F",
            "/grant:r",
            &user_grant,
        ])
        .output();
    let output = output.context("Failed to run icacls for credential storage.")?;
    if !output.status.success() {
        bail!(
            "icacls could not restrict credential file access: {}",
            String::from_utf8_lossy(&output.stderr).trim()
        );
    }

    Ok(())
}

#[cfg(not(windows))]
fn restrict_file_acls(_path: &Path) -> Result<()> {
    Ok(())
}

fn remove_temporary_file(path: &Path, error: anyhow::Error) -> anyhow::Error {
    match fs::remove_file(path) {
        Ok(()) => error,
        Err(cleanup_error) => error.context(format!(
            "Failed to remove temporary credential store '{}': {}",
            path.display(),
            cleanup_error
        )),
    }
}

#[cfg(windows)]
fn dpapi_protect(plaintext: &[u8]) -> Result<Vec<u8>> {
    use std::ptr::{null, null_mut};
    use windows_sys::Win32::Foundation::LocalFree;
    use windows_sys::Win32::Security::Cryptography::{
        CRYPT_INTEGER_BLOB, CRYPTPROTECT_LOCAL_MACHINE, CRYPTPROTECT_UI_FORBIDDEN, CryptProtectData,
    };

    let data_in = CRYPT_INTEGER_BLOB {
        cbData: u32::try_from(plaintext.len()).context("Credential payload too large")?,
        pbData: plaintext.as_ptr() as *mut u8,
    };
    let entropy = CRYPT_INTEGER_BLOB {
        cbData: u32::try_from(DPAPI_ENTROPY.len())?,
        pbData: DPAPI_ENTROPY.as_ptr() as *mut u8,
    };
    let mut data_out = CRYPT_INTEGER_BLOB {
        cbData: 0,
        pbData: null_mut(),
    };

    let flags = CRYPTPROTECT_UI_FORBIDDEN | CRYPTPROTECT_LOCAL_MACHINE;
    let ok = unsafe {
        CryptProtectData(
            &data_in,
            null(),
            &entropy,
            null_mut(),
            null_mut(),
            flags,
            &mut data_out,
        )
    };

    if ok == 0 || data_out.pbData.is_null() {
        return Err(anyhow!(
            "Windows DPAPI CryptProtectData failed (Win32 error: {})",
            std::io::Error::last_os_error()
        ));
    }

    let encrypted =
        unsafe { std::slice::from_raw_parts(data_out.pbData, data_out.cbData as usize).to_vec() };

    unsafe {
        LocalFree(data_out.pbData as _);
    }

    Ok(encrypted)
}

#[cfg(windows)]
fn dpapi_unprotect(ciphertext: &[u8]) -> Result<Vec<u8>> {
    use std::ptr::null_mut;
    use windows_sys::Win32::Foundation::LocalFree;
    use windows_sys::Win32::Security::Cryptography::{
        CRYPT_INTEGER_BLOB, CRYPTPROTECT_UI_FORBIDDEN, CryptUnprotectData,
    };

    let data_in = CRYPT_INTEGER_BLOB {
        cbData: u32::try_from(ciphertext.len()).context("Ciphertext too large")?,
        pbData: ciphertext.as_ptr() as *mut u8,
    };
    let entropy = CRYPT_INTEGER_BLOB {
        cbData: u32::try_from(DPAPI_ENTROPY.len())?,
        pbData: DPAPI_ENTROPY.as_ptr() as *mut u8,
    };
    let mut data_out = CRYPT_INTEGER_BLOB {
        cbData: 0,
        pbData: null_mut(),
    };

    let ok = unsafe {
        CryptUnprotectData(
            &data_in,
            null_mut(),
            &entropy,
            null_mut(),
            null_mut(),
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut data_out,
        )
    };

    if ok == 0 || data_out.pbData.is_null() {
        return Err(anyhow!(
            "Windows DPAPI CryptUnprotectData failed (Win32 error: {})",
            std::io::Error::last_os_error()
        ));
    }

    let plaintext = unsafe {
        let slice = std::slice::from_raw_parts(data_out.pbData, data_out.cbData as usize);
        let vec = slice.to_vec();
        zeroize_bytes(std::slice::from_raw_parts_mut(
            data_out.pbData,
            data_out.cbData as usize,
        ));
        vec
    };

    unsafe {
        LocalFree(data_out.pbData as _);
    }

    Ok(plaintext)
}

#[cfg(not(windows))]
fn dpapi_protect(_plaintext: &[u8]) -> Result<Vec<u8>> {
    bail!("Windows DPAPI is only available on Windows hosts.");
}

#[cfg(not(windows))]
fn dpapi_unprotect(_ciphertext: &[u8]) -> Result<Vec<u8>> {
    bail!("Windows DPAPI is only available on Windows hosts.");
}

#[cfg(all(test, windows))]
mod tests {
    use super::{
        AgentIdentity, load_identity, load_pending_enrollment, remove_pending_enrollment,
        save_identity, save_pending_enrollment,
    };
    use uuid::Uuid;

    #[test]
    fn dpapi_protects_and_roundtrips_identity_without_plaintext_leakage() {
        let dir = std::env::temp_dir().join(format!("vorqara_dpapi_test_{}", Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("identity.dpapi");

        let identity = AgentIdentity {
            endpoint_id: "ep-test-123".to_string(),
            organization_id: "org-test-456".to_string(),
            device_secret: "vorq_devsec_secretvalue_never_plaintext".to_string(),
            pending_rotation_operation_id: None,
            pending_rotation_secret: None,
        };

        save_identity(&path, &identity).unwrap();
        let replacement = AgentIdentity {
            endpoint_id: identity.endpoint_id.clone(),
            organization_id: identity.organization_id.clone(),
            device_secret: "vorq_devsec_replacement_secret".to_string(),
            pending_rotation_operation_id: None,
            pending_rotation_secret: None,
        };
        save_identity(&path, &replacement).unwrap();

        let disk_bytes = std::fs::read(&path).unwrap();
        let disk_lossy = String::from_utf8_lossy(&disk_bytes);
        assert!(!disk_lossy.contains("vorq_devsec_secretvalue_never_plaintext"));
        assert!(!disk_lossy.contains("vorq_devsec_replacement_secret"));
        assert!(!disk_lossy.contains("ep-test-123"));

        let loaded = load_identity(&path).unwrap().expect("Identity should load");
        assert_eq!(loaded.endpoint_id, replacement.endpoint_id);
        assert_eq!(loaded.organization_id, replacement.organization_id);
        assert_eq!(loaded.device_secret, replacement.device_secret);

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn corrupted_credential_store_returns_error_not_plaintext_fallback() {
        let dir = std::env::temp_dir().join(format!("vorqara_dpapi_corrupt_{}", Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("identity.dpapi");

        std::fs::write(&path, br#"{"endpointId":"fake","jwt":"plaintext"}"#).unwrap();
        assert!(load_identity(&path).is_err());

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn pending_enrollment_operation_and_token_are_dpapi_protected() {
        let dir = std::env::temp_dir().join(format!("vorqara_enrollment_op_{}", Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("enrollment.dpapi");
        let operation_id = Uuid::new_v4().to_string();

        let enrollment_token = format!("vorq_enroll_{}", "a".repeat(64));
        save_pending_enrollment(&path, &operation_id, &enrollment_token).unwrap();
        let bytes = std::fs::read(&path).unwrap();
        assert!(!String::from_utf8_lossy(&bytes).contains(&operation_id));
        assert!(!String::from_utf8_lossy(&bytes).contains(&enrollment_token));
        let loaded = load_pending_enrollment(&path).unwrap();
        assert_eq!(
            loaded
                .as_ref()
                .map(|(operation, token)| (operation.as_str(), token.as_str())),
            Some((operation_id.as_str(), enrollment_token.as_str()))
        );
        remove_pending_enrollment(&path).unwrap();
        assert_eq!(load_pending_enrollment(&path).unwrap(), None);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn incomplete_identity_is_not_reported_as_persisted() {
        let path = std::env::temp_dir().join(format!("vorqara_invalid_{}.dpapi", Uuid::new_v4()));
        let identity = AgentIdentity {
            endpoint_id: String::new(),
            organization_id: "org".to_string(),
            device_secret: "secret".to_string(),
            pending_rotation_operation_id: None,
            pending_rotation_secret: None,
        };
        assert!(save_identity(&path, &identity).is_err());
        assert!(!path.exists());
    }

    #[test]
    fn credential_file_replacement_failure_is_reported() {
        let dir = std::env::temp_dir().join(format!("vorqara_dpapi_fail_{}", Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("identity.dpapi");
        std::fs::create_dir(&path).unwrap();
        let identity = AgentIdentity {
            endpoint_id: "endpoint".to_string(),
            organization_id: "organization".to_string(),
            device_secret: "secret".to_string(),
            pending_rotation_operation_id: Some(Uuid::new_v4().to_string()),
            pending_rotation_secret: Some("replacement".to_string()),
        };

        assert!(save_identity(&path, &identity).is_err());
        assert!(path.is_dir());
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
