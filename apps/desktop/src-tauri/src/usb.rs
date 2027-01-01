#[tauri::command]
pub(super) async fn max5c_usb(_state: tauri::State<'_, super::AppState>) -> Result<Option<String>, String> {
    #[cfg(windows)]
    {
        let output = tauri::async_runtime::spawn_blocking(detect)
            .await
            .map_err(|e| e.to_string())??;
        _state.manager.set_wired_audio(output.is_some());
        Ok(output)
    }
    #[cfg(not(windows))]
    Ok(None)
}

#[cfg(windows)]
fn detect() -> Result<Option<String>, String> {
    use cpal::traits::{DeviceTrait, HostTrait};
    #[link(name = "Cfgmgr32")]
    extern "system" {
        fn CM_Get_Device_ID_List_SizeW(size: *mut u32, filter: *const u16, flags: u32) -> u32;
        fn CM_Get_Device_ID_ListW(filter: *const u16, ids: *mut u16, len: u32, flags: u32) -> u32;
    }
    const FLAGS: u32 = 0x100 | 1; // PRESENT | FILTER_ENUMERATOR
    let usb = [85u16, 83, 66, 0];
    let mut size = 0;
    // SAFETY: filter is NUL-terminated. Both buffers live through their respective
    // calls, and the list length is in UTF-16 units. Hotplug races retry next scan.
    if unsafe { CM_Get_Device_ID_List_SizeW(&mut size, usb.as_ptr(), FLAGS) } != 0 || size == 0 {
        return Err("Cannot enumerate USB devices".into());
    }
    let mut ids = vec![0u16; size as usize];
    if unsafe { CM_Get_Device_ID_ListW(usb.as_ptr(), ids.as_mut_ptr(), size, FLAGS) } != 0 {
        return Err("Cannot read USB device list".into());
    }
    if !ids.split(|&ch| ch == 0).any(|id| {
        String::from_utf16_lossy(id).to_ascii_uppercase()
            .starts_with(r"USB\VID_3654&PID_4A55&MI_00\")
    }) {
        return Ok(None);
    }
    let output = cpal::default_host().default_output_device().and_then(|d| d.name().ok());
    Ok(Some(output.unwrap_or_else(|| "Unavailable".into())))
}

#[cfg(all(test, windows))]
#[test]
fn inspect_usb_audio() {
    println!("Max5c USB / default playback: {:?}", detect().unwrap());
}
