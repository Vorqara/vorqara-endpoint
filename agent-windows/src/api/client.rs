use anyhow::Result;
use reqwest::{Client, redirect::Policy};
use serde::{Serialize, de::DeserializeOwned};
use std::time::Duration;

use crate::config::config::normalize_api_url;

#[derive(Clone)]
pub struct ApiClient {
    client: Client,
    base_url: String,
}

impl ApiClient {
    pub fn new(base_url: &str, allow_insecure_http: bool) -> Result<Self> {
        let normalized = normalize_api_url(base_url, allow_insecure_http)?;
        let client = Client::builder()
            .redirect(Policy::none())
            .https_only(!allow_insecure_http)
            .connect_timeout(Duration::from_secs(10))
            .timeout(Duration::from_secs(30))
            .build()?;

        Ok(Self {
            client,
            base_url: normalized,
        })
    }

    pub async fn post<T, R>(&self, endpoint: &str, body: &T) -> Result<R>
    where
        T: Serialize,
        R: DeserializeOwned,
    {
        let url = format!("{}{}", self.base_url, endpoint);
        let response = self
            .client
            .post(&url)
            .json(body)
            .send()
            .await?
            .error_for_status()?;

        Ok(response.json::<R>().await?)
    }

    pub async fn get_authorized<R>(&self, endpoint: &str, token: &str) -> Result<R>
    where
        R: DeserializeOwned,
    {
        let url = format!("{}{}", self.base_url, endpoint);
        let response = self
            .client
            .get(&url)
            .bearer_auth(token)
            .send()
            .await?
            .error_for_status()?;

        Ok(response.json::<R>().await?)
    }

    pub async fn post_authorized<T, R>(&self, endpoint: &str, token: &str, body: &T) -> Result<R>
    where
        T: Serialize,
        R: DeserializeOwned,
    {
        let url = format!("{}{}", self.base_url, endpoint);
        let response = self
            .client
            .post(&url)
            .bearer_auth(token)
            .json(body)
            .send()
            .await?
            .error_for_status()?;

        Ok(response.json::<R>().await?)
    }

    pub async fn post_authorized_no_response<T>(
        &self,
        endpoint: &str,
        token: &str,
        body: &T,
    ) -> Result<()>
    where
        T: Serialize,
    {
        let url = format!("{}{}", self.base_url, endpoint);
        self.client
            .post(&url)
            .bearer_auth(token)
            .json(body)
            .send()
            .await?
            .error_for_status()?;

        Ok(())
    }

    pub async fn patch_authorized_no_response(&self, endpoint: &str, token: &str) -> Result<()> {
        let url = format!("{}{}", self.base_url, endpoint);
        self.client
            .patch(&url)
            .bearer_auth(token)
            .send()
            .await?
            .error_for_status()?;

        Ok(())
    }
}

pub fn is_network_error(error: &anyhow::Error) -> bool {
    error
        .downcast_ref::<reqwest::Error>()
        .map(|request_error| request_error.is_connect() || request_error.is_timeout())
        .unwrap_or(false)
}

pub fn is_authentication_error(error: &anyhow::Error) -> bool {
    error
        .downcast_ref::<reqwest::Error>()
        .and_then(reqwest::Error::status)
        .map(|status| {
            status == reqwest::StatusCode::UNAUTHORIZED || status == reqwest::StatusCode::FORBIDDEN
        })
        .unwrap_or(false)
}
