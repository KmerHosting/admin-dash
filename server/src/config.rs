//! Runtime configuration, read from the environment with the names the Next.js standalone server
//! used (`PORT`, `HOSTNAME`), so an existing service definition keeps working.
//!
//! The Supabase URL and publishable key (`NEXT_PUBLIC_SUPABASE_URL`,
//! `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`) are not read here: as with Next.js they are build-time
//! values compiled into the interface by `bun run build`.
use crate::Error;

pub const DEFAULT_PORT: u16 = 3000;
pub const DEFAULT_HOSTNAME: &str = "0.0.0.0";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Config {
    /// Address or host name to listen on (`HOSTNAME`, default `0.0.0.0`).
    pub hostname: String,
    /// TCP port (`PORT`, default 3000).
    pub port: u16,
}

impl Config {
    /// Reads the configuration from the process environment.
    pub fn from_env() -> Result<Self, Error> {
        Self::from_lookup(|name| std::env::var(name).ok())
    }

    /// Reads the configuration through `lookup`, which returns a variable's value if it is set.
    pub fn from_lookup(lookup: impl Fn(&str) -> Option<String>) -> Result<Self, Error> {
        let hostname = lookup("HOSTNAME")
            .map(|value| value.trim().to_string())
            .filter(|value| !value.is_empty());
        let port = match lookup("PORT")
            .map(|value| value.trim().to_string())
            .filter(|value| !value.is_empty())
        {
            None => DEFAULT_PORT,
            Some(value) => value.parse::<u16>().map_err(|_| Error::Config {
                name: "PORT",
                value: value.clone(),
                reason: "expected a TCP port number (0-65535)",
            })?,
        };
        Ok(Self {
            hostname: hostname.unwrap_or_else(|| DEFAULT_HOSTNAME.to_string()),
            port,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn lookup<'a>(pairs: &'a [(&'a str, &'a str)]) -> impl Fn(&str) -> Option<String> + 'a {
        move |name| pairs.iter().find(|(key, _)| *key == name).map(|(_, value)| value.to_string())
    }

    #[test]
    fn defaults_match_next_standalone() {
        let config = Config::from_lookup(lookup(&[])).unwrap();
        assert_eq!(
            config,
            Config {
                hostname: "0.0.0.0".into(),
                port: 3000
            }
        );
    }

    #[test]
    fn reads_port_and_hostname() {
        let config = Config::from_lookup(lookup(&[("PORT", "3100"), ("HOSTNAME", "127.0.0.1")])).unwrap();
        assert_eq!(
            config,
            Config {
                hostname: "127.0.0.1".into(),
                port: 3100
            }
        );
    }

    #[test]
    fn empty_values_fall_back_to_defaults() {
        let config = Config::from_lookup(lookup(&[("PORT", " "), ("HOSTNAME", "")])).unwrap();
        assert_eq!(
            config,
            Config {
                hostname: "0.0.0.0".into(),
                port: 3000
            }
        );
    }

    #[test]
    fn rejects_an_invalid_port() {
        let error = Config::from_lookup(lookup(&[("PORT", "http")])).unwrap_err();
        assert!(error.to_string().contains("PORT"));
        assert!(Config::from_lookup(lookup(&[("PORT", "70000")])).is_err());
    }
}
