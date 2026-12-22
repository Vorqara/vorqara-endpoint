use anyhow::{Context, Result, anyhow};

use crate::services::agent_engine::AgentEngine;

const SERVICE_NAME: &str = "VorqaraEndpointAgent";

#[cfg(windows)]
use std::ffi::c_void;
#[cfg(windows)]
use std::ptr::null_mut;
#[cfg(windows)]
use std::sync::atomic::{AtomicBool, AtomicPtr, Ordering};
#[cfg(windows)]
use std::time::Duration;
#[cfg(windows)]
use windows_sys::Win32::Foundation::{ERROR_CALL_NOT_IMPLEMENTED, GetLastError, NO_ERROR};
#[cfg(windows)]
use windows_sys::Win32::System::Services::{
    RegisterServiceCtrlHandlerExW, SERVICE_ACCEPT_SHUTDOWN, SERVICE_ACCEPT_STOP,
    SERVICE_CONTROL_INTERROGATE, SERVICE_CONTROL_SHUTDOWN, SERVICE_CONTROL_STOP, SERVICE_RUNNING,
    SERVICE_START_PENDING, SERVICE_STATUS, SERVICE_STATUS_HANDLE, SERVICE_STOP_PENDING,
    SERVICE_STOPPED, SERVICE_TABLE_ENTRYW, SERVICE_WIN32_OWN_PROCESS, SetServiceStatus,
    StartServiceCtrlDispatcherW,
};

#[cfg(windows)]
static STOP_REQUESTED: AtomicBool = AtomicBool::new(false);
#[cfg(windows)]
static STATUS_HANDLE: AtomicPtr<c_void> = AtomicPtr::new(null_mut());

/// Starts through the Windows Service Control Manager when installed as a service.
/// When launched interactively, it falls back to the same agent in console mode.
#[cfg(windows)]
pub fn run() -> Result<()> {
    let mut service_name = SERVICE_NAME
        .encode_utf16()
        .chain(std::iter::once(0))
        .collect::<Vec<_>>();
    let service_table = [
        SERVICE_TABLE_ENTRYW {
            lpServiceName: service_name.as_mut_ptr(),
            lpServiceProc: Some(service_main),
        },
        SERVICE_TABLE_ENTRYW {
            lpServiceName: null_mut(),
            lpServiceProc: None,
        },
    ];

    let connected = unsafe { StartServiceCtrlDispatcherW(service_table.as_ptr()) };
    if connected != 0 {
        return Ok(());
    }

    let error = unsafe { GetLastError() };
    if error == 1063 {
        return run_console();
    }

    Err(anyhow!(
        "Windows Service Control Manager connection failed: {}",
        std::io::Error::from_raw_os_error(error as i32)
    ))
}

#[cfg(not(windows))]
pub fn run() -> Result<()> {
    run_console()
}

fn run_console() -> Result<()> {
    let runtime = tokio::runtime::Builder::new_multi_thread()
        .enable_all()
        .build()
        .context("Failed to create the Vorqara agent runtime.")?;
    runtime.block_on(crate::services::runtime::start_agent())
}

#[cfg(windows)]
unsafe extern "system" fn service_main(_argc: u32, _argv: *mut *mut u16) {
    STOP_REQUESTED.store(false, Ordering::Release);
    let mut service_name = SERVICE_NAME
        .encode_utf16()
        .chain(std::iter::once(0))
        .collect::<Vec<_>>();
    let handle = unsafe {
        RegisterServiceCtrlHandlerExW(
            service_name.as_mut_ptr(),
            Some(service_control_handler),
            null_mut(),
        )
    };
    if handle.is_null() {
        log::error!("Could not register the Vorqara Windows service control handler.");
        return;
    }
    STATUS_HANDLE.store(handle, Ordering::Release);
    report_service_status(SERVICE_START_PENDING, 0, NO_ERROR, 1, 30_000);

    let runtime = match tokio::runtime::Builder::new_multi_thread()
        .enable_all()
        .build()
    {
        Ok(runtime) => runtime,
        Err(error) => {
            log::error!("Could not create the agent runtime: {error}");
            report_service_status(SERVICE_STOPPED, 0, 1, 0, 0);
            return;
        }
    };

    report_service_status(
        SERVICE_RUNNING,
        SERVICE_ACCEPT_STOP | SERVICE_ACCEPT_SHUTDOWN,
        NO_ERROR,
        0,
        0,
    );

    match runtime.block_on(AgentEngine::run_with_shutdown(wait_for_stop())) {
        Ok(()) => report_service_status(SERVICE_STOPPED, 0, NO_ERROR, 0, 0),
        Err(error) => {
            log::error!("Vorqara Windows service stopped after an agent failure: {error:#}");
            report_service_status(SERVICE_STOPPED, 0, 1, 0, 0);
        }
    }
}

#[cfg(windows)]
unsafe extern "system" fn service_control_handler(
    control: u32,
    _event_type: u32,
    _event_data: *mut c_void,
    _context: *mut c_void,
) -> u32 {
    match control {
        SERVICE_CONTROL_STOP | SERVICE_CONTROL_SHUTDOWN => {
            STOP_REQUESTED.store(true, Ordering::Release);
            report_service_status(SERVICE_STOP_PENDING, 0, NO_ERROR, 1, 30_000);
            NO_ERROR
        }
        SERVICE_CONTROL_INTERROGATE => NO_ERROR,
        _ => ERROR_CALL_NOT_IMPLEMENTED,
    }
}

#[cfg(windows)]
fn report_service_status(
    current_state: u32,
    controls_accepted: u32,
    exit_code: u32,
    checkpoint: u32,
    wait_hint: u32,
) {
    let handle: SERVICE_STATUS_HANDLE = STATUS_HANDLE.load(Ordering::Acquire);
    if handle.is_null() {
        return;
    }

    let status = SERVICE_STATUS {
        dwServiceType: SERVICE_WIN32_OWN_PROCESS,
        dwCurrentState: current_state,
        dwControlsAccepted: controls_accepted,
        dwWin32ExitCode: exit_code,
        dwServiceSpecificExitCode: 0,
        dwCheckPoint: checkpoint,
        dwWaitHint: wait_hint,
    };
    if unsafe { SetServiceStatus(handle, &status) } == 0 {
        let error = unsafe { GetLastError() };
        log::error!("Could not update Windows service status (Win32 error {error}).");
    }
}

#[cfg(windows)]
async fn wait_for_stop() {
    while !STOP_REQUESTED.load(Ordering::Acquire) {
        tokio::time::sleep(Duration::from_millis(250)).await;
    }
}
