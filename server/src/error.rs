use std::fmt;

/// Errors that stop the server from starting or running.
#[derive(Debug)]
pub enum Error {
    /// An environment variable holds a value the server cannot use.
    Config {
        name: &'static str,
        value: String,
        reason: &'static str,
    },
    /// Binding the listener or serving failed.
    Io(std::io::Error),
}

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Error::Config { name, value, reason } => write!(f, "invalid {name}={value:?}: {reason}"),
            Error::Io(error) => write!(f, "{error}"),
        }
    }
}

impl std::error::Error for Error {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Error::Io(error) => Some(error),
            Error::Config { .. } => None,
        }
    }
}

impl From<std::io::Error> for Error {
    fn from(error: std::io::Error) -> Self {
        Error::Io(error)
    }
}
