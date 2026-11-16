use anyhow::Result;
use reqwest::Client;
use serde::{de::DeserializeOwned, Serialize};

#[derive(Clone)]
pub struct ApiClient {
    client: Client,
    base_url: String,
}

impl ApiClient {
    pub fn new(base_url: &str) -> Self {
        let trimmed = base_url.trim_end_matches('/');
        let normalized = if trimmed.ends_with("/api") {
            trimmed.to_string()
        } else {
            format!("{}/api", trimmed)
        };

        Self {
            client: Client::new(),
            base_url: normalized,
        }
    }

    pub async fn post<T, R>(
        &self,
        endpoint: &str,
        body: &T,
    ) -> Result<R>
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

    pub async fn get_authorized<R>(
        &self,
        endpoint: &str,
        token: &str,
    ) -> Result<R>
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

    pub async fn post_authorized<T, R>(
        &self,
        endpoint: &str,
        token: &str,
        body: &T,
    ) -> Result<R>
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

    pub async fn patch_authorized_no_response(
        &self,
        endpoint: &str,
        token: &str,
    ) -> Result<()> {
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
