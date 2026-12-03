use std::fmt;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum CoreError {
    /// The backend exists but has not been ported yet.
    NotImplemented(&'static str),
    /// The request is valid but the platform refused it.
    Unsupported(String),
    /// The caller supplied an invalid configuration.
    InvalidConfig(String),
    /// A backend failed while running.
    Backend(String),
}

impl fmt::Display for CoreError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::NotImplemented(feature) => {
                write!(formatter, "{feature} is not implemented yet")
            }
            Self::Unsupported(reason) => write!(formatter, "unsupported: {reason}"),
            Self::InvalidConfig(reason) => write!(formatter, "invalid config: {reason}"),
            Self::Backend(reason) => write!(formatter, "backend failure: {reason}"),
        }
    }
}

impl std::error::Error for CoreError {}

pub type CoreResult<T> = Result<T, CoreError>;
