//! Launch-at-login support through the per-user Run key.

#[cfg(target_os = "windows")]
const RUN_KEY: &str = r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run";
#[cfg(target_os = "windows")]
const VALUE_NAME: &str = "Recordly";

#[cfg(target_os = "windows")]
pub fn is_enabled() -> bool {
    std::process::Command::new("reg")
        .args(["query", RUN_KEY, "/v", VALUE_NAME])
        .output()
        .map(|output| output.status.success())
        .unwrap_or(false)
}

#[cfg(target_os = "windows")]
pub fn set_enabled(enabled: bool) -> Result<bool, String> {
    let status = if enabled {
        let executable = std::env::current_exe()
            .map_err(|error| format!("Could not resolve the Recordly executable: {error}"))?;
        std::process::Command::new("reg")
            .args([
                "add",
                RUN_KEY,
                "/v",
                VALUE_NAME,
                "/t",
                "REG_SZ",
                "/d",
                &format!("\"{}\"", executable.display()),
                "/f",
            ])
            .status()
    } else {
        std::process::Command::new("reg")
            .args(["delete", RUN_KEY, "/v", VALUE_NAME, "/f"])
            .status()
    };
    match status {
        Ok(status) if status.success() || !enabled => Ok(enabled),
        Ok(status) => Err(format!("The Run key command exited with {status}")),
        Err(error) => Err(format!("Could not update the Run key: {error}")),
    }
}

#[cfg(not(target_os = "windows"))]
pub fn is_enabled() -> bool {
    false
}

#[cfg(not(target_os = "windows"))]
pub fn set_enabled(_enabled: bool) -> Result<bool, String> {
    Err("Launch at login is only implemented on Windows".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reading_the_current_state_never_fails() {
        let _ = is_enabled();
    }
}
