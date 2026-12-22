mod api;
mod commands;
mod config;
mod device;
mod logger;
mod models;
mod services;
mod storage;
mod windows;

use anyhow::{Context, Result};
use std::path::PathBuf;

fn main() -> Result<()> {
    dotenvy::dotenv().ok();

    if let Some(program_data) = std::env::var_os("ProgramData") {
        let service_config = PathBuf::from(program_data)
            .join("Vorqara")
            .join("Endpoint")
            .join("agent.env");
        if service_config.exists() {
            dotenvy::from_path(&service_config)
                .context("Failed to load the protected Vorqara service configuration.")?;
        }
    }

    logger::logger::init_logger();
    windows::service::run()
}
