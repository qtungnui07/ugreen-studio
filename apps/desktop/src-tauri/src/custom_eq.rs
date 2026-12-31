use std::fs;

const HEADER: &str = "# UGREEN Studio custom EQ\r\n";

fn config(values: [f64; 11]) -> Result<String, String> {
    if values.iter().any(|v| !v.is_finite() || v.abs() > 12.) || values[0] > 0. {
        return Err("Invalid EQ gain".into());
    }
    let mut text = format!("{HEADER}Preamp: {} dB\r\n", values[0]);
    for (i, hz) in [31, 63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000].iter().enumerate() {
        text.push_str(&format!("Filter {}: ON PK Fc {hz} Hz Gain {} dB Q 1.414\r\n", i+1, values[i+1]));
    }
    Ok(text)
}

#[tauri::command]
pub fn windows_eq(values: Option<[f64; 11]>, disable: bool) -> Result<String, String> {
    let root = std::env::var_os("ProgramFiles").ok_or("Windows only")?;
    let dir = std::path::PathBuf::from(root).join("EqualizerAPO/config");
    let main = fs::read_to_string(dir.join("config.txt"))
        .map_err(|_| "Equalizer APO config not found in Program Files. Install APO and select your playback device first.")?;
    let path = dir.join("UGREEN-Studio.txt");
    let previous = match fs::read_to_string(&path) {
        Ok(text) if text.starts_with(HEADER) => text,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => String::new(),
        _ => return Err("Cannot access the profile or it belongs to another app.".into()),
    };
    let text = if disable { HEADER.to_owned() } else if let Some(v) = values { config(v)? } else { previous.clone() };
    if text != previous {
        fs::write(&path, &text).map_err(|e| format!("Cannot write APO profile: {e}"))?;
    }
    if !main.lines().any(|line| line.trim().eq_ignore_ascii_case("Include: UGREEN-Studio.txt")) {
        return Ok("Setup: Apply once, then add ‘Include: UGREEN-Studio.txt’ in APO config.txt under your chosen device and recheck.".into());
    }
    Ok(if text.contains("Preamp:") { "APO profile linked. Device routing unverified. Bypass preview to avoid double EQ." } else { "APO linked · Studio filters off" }.into())
}

#[test]
fn profile_limits_and_bands() {
    let mut v = [0.; 11];
    v[0] = -4.;
    v[10] = 3.5;
    let text = config(v).unwrap();
    assert_eq!(text.matches("ON PK").count(), 10);
    assert!(text.contains("16000 Hz Gain 3.5 dB"));
    v[1] = 13.;
    assert!(config(v).is_err());
}
