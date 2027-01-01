//! Connection lifecycle, serialized command execution and confirmed state
//! synchronization for the UGREEN HiTune Max5c (HP203).
//!
//! Rules enforced here (see `docs/architecture.md`):
//! * No state is reported as changed until the headphones confirmed it via a
//!   fresh status read (command `0x04`).
//! * Only one control operation runs at a time; concurrent callers receive a
//!   `busy` error instead of interleaving frames.
//! * A lost link moves the connection to `Reconnecting` (when auto-reconnect is
//!   enabled) with exponential backoff, and every feature is re-synchronized
//!   after the link is restored.
//! * The simulator path is always flagged `mock: true`; it is never presented
//!   as real hardware.

use bluetooth_core::mock::{mock_device, MockTransport};
use bluetooth_core::{
    connect_platform, discover_platform_devices, ControlTransport, TransportError,
};
use hp203_protocol::{
    get_devices, get_status, get_version, parse_device_entry, parse_firmware, parse_status,
    set_anc, set_eq, set_game_mode, set_spatial_audio, to_dual_link_device, Frame, FrameDecoder,
    ResponseFrame, CMD_ANC, CMD_DEVICES, CMD_EQ, CMD_GAME_MODE, CMD_SPATIAL_AUDIO, CMD_STATUS,
    CMD_VERSION, PROTOCOL_VERSION, RFCOMM_CHANNEL,
};
use shared_models::{
    AncMode, AppError, ConnectionPhase, ConnectionStatus, DeviceInfo, DeviceSnapshot, DeviceState,
    DiagnosticEvent, DiscoveredDevice, DualLinkDevice, DualLinkState, EqPreset, FeatureStatus,
    FeatureSupport, MOCK_ADDRESS,
};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::thread::JoinHandle;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

pub const MODEL_LABEL: &str = "UGREEN HiTune Max5c";
pub const HARDWARE_ID: &str = "HP203";

/// Per-request wait for the headphones' reply.
const REQUEST_TIMEOUT: Duration = Duration::from_millis(2500);
/// Granularity of the receive loop while waiting for a frame.
const RECV_SLICE: Duration = Duration::from_millis(200);
/// How long to wait for the session lock before reporting `busy`.
const LOCK_WAIT: Duration = Duration::from_secs(4);
/// Background state poll interval while connected (button changes, battery).
const POLL_INTERVAL: Duration = Duration::from_secs(5);
/// Supervisor tick.
const TICK: Duration = Duration::from_millis(200);
/// Maximum diagnostics kept in the snapshot.
const MAX_DIAGNOSTICS: usize = 80;
const MAX_BACKOFF_SHIFT: u32 = 5;
const MAX_BACKOFF_SECS: u64 = 30;

/// Local app preferences (not device settings). Persisted as JSON next to the
/// app config so reconnection preference survives restarts.
#[derive(Debug, Clone, Serialize, Deserialize)]
struct StoredPreferences {
    #[serde(default = "default_auto_reconnect", rename = "autoReconnect")]
    auto_reconnect: bool,
}

fn default_auto_reconnect() -> bool {
    true
}

impl Default for StoredPreferences {
    fn default() -> Self {
        Self { auto_reconnect: true }
    }
}

fn load_preferences(path: Option<&PathBuf>) -> StoredPreferences {
    let Some(path) = path else {
        return StoredPreferences::default();
    };
    std::fs::read_to_string(path)
        .ok()
        .and_then(|text| serde_json::from_str::<StoredPreferences>(&text).ok())
        .unwrap_or_default()
}

fn save_preferences(path: Option<&PathBuf>, prefs: &StoredPreferences) {
    let Some(path) = path else { return };
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    if let Ok(text) = serde_json::to_string_pretty(prefs) {
        let _ = std::fs::write(path, text);
    }
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn diag(level: &str, message: impl Into<String>) -> DiagnosticEvent {
    DiagnosticEvent {
        timestamp_ms: now_ms(),
        level: level.to_string(),
        message: message.into(),
    }
}

fn push_diag(snapshot: &mut DeviceSnapshot, event: DiagnosticEvent) {
    snapshot.diagnostics.push(event);
    let overflow = snapshot.diagnostics.len().saturating_sub(MAX_DIAGNOSTICS);
    if overflow > 0 {
        snapshot.diagnostics.drain(..overflow);
    }
}

fn transport_error(err: TransportError) -> AppError {
    AppError::new(err.code(), err.to_string())
}

fn backoff_secs(attempt: u32) -> u64 {
    (1u64 << attempt.saturating_sub(1).min(MAX_BACKOFF_SHIFT)).min(MAX_BACKOFF_SECS)
}

#[derive(Debug, Clone)]
struct Target {
    address: String,
    name: Option<String>,
    mock: bool,
}

#[derive(Debug)]
enum ExchangeError {
    Timeout(String),
    Transport(TransportError),
    Protocol(String),
}

impl ExchangeError {
    fn describe(&self) -> String {
        match self {
            ExchangeError::Timeout(message) => message.clone(),
            ExchangeError::Transport(err) => err.to_string(),
            ExchangeError::Protocol(message) => message.clone(),
        }
    }

    fn into_app(self) -> AppError {
        match self {
            ExchangeError::Timeout(message) => AppError::new("timeout", message),
            ExchangeError::Transport(err) => transport_error(err),
            ExchangeError::Protocol(message) => AppError::new("protocol_error", message),
        }
    }

    /// Transport-level failures (reset, closed, timeout of the socket) mean
    /// the link is no longer usable and trigger reconnect handling.
    fn is_link_loss(&self) -> bool {
        matches!(self, ExchangeError::Transport(_))
    }
}

impl From<TransportError> for ExchangeError {
    fn from(err: TransportError) -> Self {
        ExchangeError::Transport(err)
    }
}

struct Session {
    transport: Box<dyn ControlTransport>,
    decoder: FrameDecoder,
    notes: Vec<String>,
}

impl Session {
    fn new(transport: Box<dyn ControlTransport>) -> Self {
        Self {
            transport,
            decoder: FrameDecoder::new(),
            notes: Vec::new(),
        }
    }

    fn note(&mut self, message: impl Into<String>) {
        self.notes.push(message.into());
    }

    fn take_notes(&mut self) -> Vec<String> {
        std::mem::take(&mut self.notes)
    }

    /// Wait until the next complete frame arrives or `deadline` passes.
    fn wait_frame(&mut self, deadline: Instant) -> Result<Option<Frame>, ExchangeError> {
        loop {
            if let Some(frame) = self.decoder.next_frame() {
                return Ok(Some(frame));
            }
            let now = Instant::now();
            if now >= deadline {
                return Ok(None);
            }
            let slice = (deadline - now).min(RECV_SLICE);
            match self.transport.recv(slice)? {
                Some(bytes) => self.decoder.push(&bytes),
                None => {
                    // Drop prefix junk that can never start a header so noise
                    // cannot grow the buffer without bound.
                    self.decoder.trim_junk();
                    if Instant::now() >= deadline {
                        return Ok(None);
                    }
                }
            }
        }
    }

    /// Send one request and wait for the response carrying the same command
    /// id. Notification frames seen meanwhile are logged, never treated as the
    /// reply to the request.
    fn exchange(&mut self, frame: &[u8], expected: u8) -> Result<ResponseFrame, ExchangeError> {
        self.transport.send(frame)?;
        let deadline = Instant::now() + REQUEST_TIMEOUT;
        loop {
            match self.wait_frame(deadline)? {
                None => {
                    return Err(ExchangeError::Timeout(format!(
                        "the headphones did not answer command 0x{expected:02X} within {} ms",
                        REQUEST_TIMEOUT.as_millis()
                    )));
                }
                Some(Frame::Notification(note)) => {
                    self.note(format!(
                        "notification kind=0x{:02X} cmd=0x{:02X} payload={:02X?}",
                        note.kind, note.command, note.payload
                    ));
                }
                Some(Frame::Response(response)) => {
                    if response.command == expected {
                        return Ok(response);
                    }
                    self.note(format!(
                        "ignored response for 0x{:02X} while waiting for 0x{expected:02X}",
                        response.command
                    ));
                }
            }
        }
    }
}

fn read_status(session: &mut Session) -> Result<DeviceState, ExchangeError> {
    let response = session.exchange(&get_status(), CMD_STATUS)?;
    if !response.is_ok() {
        return Err(ExchangeError::Protocol(format!(
            "status request rejected (status 0x{:02X})",
            response.status
        )));
    }
    if !response.crc_valid {
        session.note("status response checksum did not validate; payload shown as received");
    }
    parse_status(&response.payload).map_err(|err| ExchangeError::Protocol(err.to_string()))
}

/// Read the multi-frame connected-device list (command `0x0D`).
fn read_devices(session: &mut Session) -> Result<Option<Vec<DualLinkDevice>>, ExchangeError> {
    let response = session.exchange(&get_devices(), CMD_DEVICES)?;
    if !response.is_ok() {
        return Ok(None);
    }
    let mut entries: Vec<DualLinkDevice> = Vec::new();
    let mut total: usize;
    let mut current = Some(response);
    let deadline = Instant::now() + Duration::from_millis(800);
    while let Some(frame) = current.take() {
        let index = frame.payload.get(1).copied().unwrap_or(0);
        if !frame.crc_valid {
            // Observed on every real device-list frame: the two trailing
            // bytes do not validate as a CRC (see docs/protocol-research.md).
            session.note(format!(
                "device-list frame index {index}: 2-byte trailer is not a valid CRC; entry parsed from payload"
            ));
        }
        if let Ok(entry) = parse_device_entry(&frame.payload) {
            total = entry.total as usize;
            entries.push(to_dual_link_device(entry));
        } else {
            break;
        }
        if total == 0 || entries.len() >= total {
            break;
        }
        match session.wait_frame(deadline)? {
            Some(Frame::Response(next)) if next.command == CMD_DEVICES => current = Some(next),
            Some(Frame::Notification(note)) => {
                session.note(format!(
                    "notification during device list: kind=0x{:02X} cmd=0x{:02X}",
                    note.kind, note.command
                ));
                break;
            }
            Some(Frame::Response(other)) => {
                session.note(format!(
                    "unexpected response 0x{:02X} while reading device list",
                    other.command
                ));
                break;
            }
            None => break,
        }
    }
    if entries.is_empty() {
        Ok(None)
    } else {
        Ok(Some(entries))
    }
}

#[derive(Default)]
struct ReconnectState {
    attempts: u32,
    next_attempt_at: Option<Instant>,
}

struct Inner {
    snapshot: Mutex<DeviceSnapshot>,
    /// `Some` while a control channel is open. Holding the mutex (blocking,
    /// bounded by [`LOCK_WAIT`]) serializes every control operation.
    session: Mutex<Option<Session>>,
    /// Last device the user connected to; kept for automatic reconnection.
    target: Mutex<Option<Target>>,
    auto_reconnect: AtomicBool,
    wired_audio: AtomicBool,
    prefs_path: Option<PathBuf>,
    cancel_scan: AtomicBool,
    shutdown: AtomicBool,
    refresh_wanted: AtomicBool,
    last_refresh: Mutex<Option<Instant>>,
    reconnect: Mutex<ReconnectState>,
    on_change: Arc<dyn Fn(DeviceSnapshot) + Send + Sync>,
}

impl Inner {
    fn emit(&self) {
        if let Ok(snapshot) = self.snapshot.lock() {
            (self.on_change)(snapshot.clone());
        }
    }

    fn with_snapshot<R>(&self, f: impl FnOnce(&mut DeviceSnapshot) -> R) -> R {
        let mut guard = self.snapshot.lock().unwrap_or_else(|e| e.into_inner());
        f(&mut guard)
    }

    fn phase(&self) -> ConnectionPhase {
        self.snapshot
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .connection
            .phase
    }

    fn add_diagnostic(&self, level: &str, message: impl Into<String>) {
        self.with_snapshot(|snapshot| push_diag(snapshot, diag(level, message)));
    }

    fn flush_notes(&self, notes: Vec<String>) {
        if notes.is_empty() {
            return;
        }
        self.with_snapshot(|snapshot| {
            for note in notes {
                push_diag(snapshot, diag("info", note));
            }
        });
    }

    fn lock_session(&self) -> Result<MutexGuard<'_, Option<Session>>, AppError> {
        let deadline = Instant::now() + LOCK_WAIT;
        loop {
            match self.session.try_lock() {
                Ok(guard) => return Ok(guard),
                Err(std::sync::TryLockError::Poisoned(p)) => return Ok(p.into_inner()),
                Err(std::sync::TryLockError::WouldBlock) => {
                    if Instant::now() >= deadline {
                        return Err(AppError::new(
                            "busy",
                            "Another control operation is still in progress. Try again in a moment.",
                        ));
                    }
                    std::thread::sleep(Duration::from_millis(10));
                }
            }
        }
    }

    fn attach_and_sync(&self, target: &Target, reconnecting: bool) -> Result<(), AppError> {
        // Wait for any in-flight user operation to finish.
        let mut guard = self.lock_session()?;
        if guard.is_some() {
            return Err(AppError::new("already_connected", "A device is already connected."));
        }

        let transport: Box<dyn ControlTransport> = if target.mock {
            Box::new(MockTransport::new())
        } else {
            match connect_platform(&target.address, RFCOMM_CHANNEL) {
                Ok(transport) => transport,
                Err(err) => {
                    drop(guard);
                    let app_err = transport_error(err);
                    self.fail_attach(target, &app_err, reconnecting);
                    return Err(app_err);
                }
            }
        };

        let mut session = Session::new(transport);
        let handshake = handshake(&mut session, target);
        let notes = session.take_notes();

        match handshake {
            Ok((info, state, devices)) => {
                *guard = Some(session);
                drop(guard);
                *self.target.lock().unwrap_or_else(|e| e.into_inner()) = Some(target.clone());
                *self.last_refresh.lock().unwrap_or_else(|e| e.into_inner()) = Some(Instant::now());
                self.refresh_wanted.store(false, Ordering::SeqCst);
                {
                    let mut reconnect = self.reconnect.lock().unwrap_or_else(|e| e.into_inner());
                    reconnect.attempts = 0;
                    reconnect.next_attempt_at = None;
                }
                self.with_snapshot(|snapshot| {
                    snapshot.connection = ConnectionStatus {
                        phase: ConnectionPhase::Connected,
                        address: Some(target.address.clone()),
                        name: target.name.clone(),
                        mock: target.mock,
                        last_error: None,
                        reconnect_attempt: 0,
                        auto_reconnect: self.auto_reconnect.load(Ordering::SeqCst),
                    };
                    snapshot.device = Some(info);
                    snapshot.state = Some(state.clone());
                    snapshot.dual_link = Some(DualLinkState {
                        enabled: state.audio.dual_link_enabled,
                        devices: devices.unwrap_or_default(),
                    });
                    for note in notes {
                        push_diag(snapshot, diag("info", note));
                    }
                    push_diag(
                        snapshot,
                        diag(
                            "info",
                            format!(
                                "State synchronized: battery {}%, ANC {}, EQ {}",
                                state
                                    .battery
                                    .level
                                    .map(|l| l.to_string())
                                    .unwrap_or_else(|| "unknown".into()),
                                state.anc_mode.label(),
                                state.eq_preset.label()
                            ),
                        ),
                    );
                });
                self.emit();
                Ok(())
            }
            Err(err) => {
                // `session` (and its transport) is dropped here.
                drop(session);
                drop(guard);
                self.flush_notes(notes);
                let app_err = AppError::new("handshake_failed", err.describe());
                self.fail_attach(target, &app_err, reconnecting);
                Err(app_err)
            }
        }
    }

    fn fail_attach(&self, target: &Target, err: &AppError, reconnecting: bool) {
        self.with_snapshot(|snapshot| {
            snapshot.connection.last_error = Some(err.message.clone());
            snapshot.device = None;
            snapshot.state = None;
            snapshot.dual_link = None;
            push_diag(snapshot, diag("error", format!("Connection failed: {}", err.message)));
        });
        // Without a previous successful target there is nothing to return to.
        let had_link = reconnecting && self.target.lock().map(|t| t.is_some()).unwrap_or(false);
        if had_link && self.schedule_reconnect() {
            return;
        }
        *self.target.lock().unwrap_or_else(|e| e.into_inner()) = Some(target.clone());
        self.with_snapshot(|snapshot| {
            snapshot.connection.phase = ConnectionPhase::Error;
            snapshot.connection.address = Some(target.address.clone());
            snapshot.connection.name = target.name.clone();
            snapshot.connection.mock = target.mock;
            snapshot.connection.reconnect_attempt = 0;
            snapshot.connection.auto_reconnect = self.auto_reconnect.load(Ordering::SeqCst);
        });
        self.emit();
    }

    /// Schedule the next reconnect attempt. Returns `false` when
    /// auto-reconnect is disabled or there is no target to reconnect to.
    fn schedule_reconnect(&self) -> bool {
        let auto = self.auto_reconnect.load(Ordering::SeqCst);
        let target = self.target.lock().unwrap_or_else(|e| e.into_inner()).clone();
        let Some(target) = target else {
            return false;
        };
        if !auto {
            self.with_snapshot(|snapshot| {
                snapshot.connection.phase = ConnectionPhase::Error;
                snapshot.connection.auto_reconnect = false;
                snapshot.connection.reconnect_attempt = 0;
            });
            self.emit();
            return false;
        }
        let mut reconnect = self.reconnect.lock().unwrap_or_else(|e| e.into_inner());
        reconnect.attempts = reconnect.attempts.saturating_add(1);
        let attempts = reconnect.attempts;
        let delay = backoff_secs(attempts);
        reconnect.next_attempt_at = Some(Instant::now() + Duration::from_secs(delay));
        drop(reconnect);
        self.with_snapshot(|snapshot| {
            snapshot.connection.phase = ConnectionPhase::Reconnecting;
            snapshot.connection.reconnect_attempt = attempts;
            snapshot.connection.auto_reconnect = true;
            snapshot.connection.address = Some(target.address.clone());
            snapshot.connection.name = target.name.clone();
            snapshot.connection.mock = target.mock;
            push_diag(
                snapshot,
                diag(
                    "warn",
                    format!("Reconnect attempt {attempts} scheduled in {delay} s"),
                ),
            );
        });
        self.emit();
        true
    }

    fn close_session(&self, reason: &str) {
        if let Ok(mut guard) = self.session.lock() {
            if guard.take().is_some() {
                self.add_diagnostic("info", format!("Control channel closed: {reason}"));
            }
        }
    }

    /// Called after the transport failed and the session lock has been
    /// released. Drops the dead session and starts the reconnect schedule.
    fn handle_link_loss(&self, message: String) {
        if let Ok(mut guard) = self.session.lock() {
            guard.take();
        }
        *self.last_refresh.lock().unwrap_or_else(|e| e.into_inner()) = None;
        self.with_snapshot(|snapshot| {
            snapshot.connection.last_error = Some(message.clone());
            snapshot.device = None;
            snapshot.state = None;
            snapshot.dual_link = None;
        });
        self.add_diagnostic("warn", format!("Connection lost: {message}"));
        if !self.schedule_reconnect() {
            self.with_snapshot(|snapshot| {
                snapshot.connection.phase = ConnectionPhase::Error;
            });
            self.emit();
        }
    }

    fn apply_state(&self, state: DeviceState) {
        let mut changed = false;
        self.with_snapshot(|snapshot| {
            let dual_enabled = state.audio.dual_link_enabled;
            if snapshot.state.as_ref() != Some(&state) {
                snapshot.state = Some(state.clone());
                changed = true;
            }
            if let Some(dual) = snapshot.dual_link.as_mut() {
                if dual.enabled != dual_enabled {
                    dual.enabled = dual_enabled;
                    changed = true;
                }
            }
        });
        if changed {
            self.emit();
        }
    }

    /// Send a state-changing command, then confirm it with a fresh status read.
    /// The UI only ever sees the value the headphones reported back.
    fn apply_command(
        &self,
        label: &str,
        frame: Vec<u8>,
        expected_cmd: u8,
        verify: impl Fn(&DeviceState) -> Result<(), String>,
    ) -> Result<DeviceState, AppError> {
        let mut guard = self.lock_session()?;
        let Some(session) = guard.as_mut() else {
            return Err(AppError::not_connected());
        };

        let ack = match session.exchange(&frame, expected_cmd) {
            Ok(response) => response,
            Err(err) => {
                let notes = session.take_notes();
                drop(guard);
                self.flush_notes(notes);
                if err.is_link_loss() {
                    self.handle_link_loss(err.describe());
                }
                return Err(err.into_app());
            }
        };
        if !ack.is_ok() {
            let notes = session.take_notes();
            drop(guard);
            self.flush_notes(notes);
            self.add_diagnostic(
                "warn",
                format!(
                    "{label}: headphones rejected the command (status 0x{:02X})",
                    ack.status
                ),
            );
            return Err(AppError::new(
                "command_rejected",
                format!("The headphones rejected the {label} command; the state was not changed."),
            ));
        }

        let confirmed = read_status(session);
        let notes = session.take_notes();
        drop(guard);
        self.flush_notes(notes);

        match confirmed {
            Ok(state) => {
                self.apply_state(state.clone());
                match verify(&state) {
                    Ok(()) => {
                        self.add_diagnostic("info", format!("{label}: confirmed by the headphones"));
                        Ok(state)
                    }
                    Err(detail) => Err(AppError::new(
                        "not_confirmed",
                        format!("{label} was acknowledged but the headphones report: {detail}"),
                    )),
                }
            }
            Err(err) => {
                if err.is_link_loss() {
                    self.handle_link_loss(err.describe());
                }
                Err(err.into_app())
            }
        }
    }

    fn refresh(&self) -> Result<DeviceState, AppError> {
        let mut guard = self.lock_session()?;
        let Some(session) = guard.as_mut() else {
            return Err(AppError::not_connected());
        };
        let result = read_status(session);
        let notes = session.take_notes();
        drop(guard);
        self.flush_notes(notes);
        match result {
            Ok(state) => {
                *self.last_refresh.lock().unwrap_or_else(|e| e.into_inner()) = Some(Instant::now());
                self.apply_state(state.clone());
                Ok(state)
            }
            Err(err) => {
                let message = err.describe();
                let link_loss = err.is_link_loss();
                let app_err = err.into_app();
                if link_loss {
                    self.handle_link_loss(message);
                }
                Err(app_err)
            }
        }
    }

    fn supervisor_tick(&self) {
        // 1) Periodic / requested state refresh.
        let mut link_loss: Option<String> = None;
        if let Ok(mut guard) = self.session.try_lock() {
            if let Some(session) = guard.as_mut() {
                let due = {
                    let wanted = self.refresh_wanted.swap(false, Ordering::SeqCst);
                    let elapsed = self
                        .last_refresh
                        .lock()
                        .ok()
                        .and_then(|t| *t)
                        .map(|t| t.elapsed() >= POLL_INTERVAL)
                        .unwrap_or(false);
                    wanted || elapsed
                };
                if due {
                    match read_status(session) {
                        Ok(state) => {
                            *self.last_refresh.lock().unwrap_or_else(|e| e.into_inner()) =
                                Some(Instant::now());
                            let notes = session.take_notes();
                            drop(guard);
                            self.flush_notes(notes);
                            self.apply_state(state);
                            return;
                        }
                        Err(ExchangeError::Transport(err)) => {
                            link_loss = Some(err.to_string());
                            guard.take();
                        }
                        Err(err) => {
                            let notes = session.take_notes();
                            drop(guard);
                            self.flush_notes(notes);
                            self.add_diagnostic(
                                "warn",
                                format!("Periodic status read failed: {}", err.describe()),
                            );
                        }
                    }
                }
            }
        }
        if let Some(message) = link_loss {
            self.handle_link_loss(message);
            return;
        }

        // Pause retries during wired playback without changing saved preferences.
        if self.wired_audio.load(Ordering::SeqCst) { return; }
        // 2) Reconnect path.
        if self.phase() == ConnectionPhase::Reconnecting {
            let due = {
                let reconnect = self.reconnect.lock().unwrap_or_else(|e| e.into_inner());
                reconnect
                    .next_attempt_at
                    .map(|t| Instant::now() >= t)
                    .unwrap_or(false)
            };
            if due {
                let target = self.target.lock().unwrap_or_else(|e| e.into_inner()).clone();
                let free = self.session.try_lock().map(|g| g.is_none()).unwrap_or(false);
                if let (Some(target), true) = (target, free) {
                    {
                        let mut reconnect =
                            self.reconnect.lock().unwrap_or_else(|e| e.into_inner());
                        reconnect.next_attempt_at = None;
                    }
                    let _ = self.attach_and_sync(&target, true);
                }
            }
        }
    }
}

/// Version handshake + initial state + device list.
fn handshake(
    session: &mut Session,
    target: &Target,
) -> Result<(DeviceInfo, DeviceState, Option<Vec<DualLinkDevice>>), ExchangeError> {
    let version = session.exchange(&get_version(), CMD_VERSION)?;
    let firmware = if version.is_ok() {
        parse_firmware(&version.payload)
    } else {
        session.note(format!(
            "version request rejected (status 0x{:02X})",
            version.status
        ));
        hp203_protocol::FirmwareReport {
            raw: Vec::new(),
            candidate: None,
        }
    };
    let state = read_status(session)?;
    let devices = match read_devices(session) {
        Ok(list) => list,
        Err(err) if err.is_link_loss() => return Err(err),
        Err(err) => {
            session.note(format!("device list unavailable: {}", err.describe()));
            None
        }
    };
    let info = DeviceInfo {
        model: MODEL_LABEL.to_string(),
        hardware_id: HARDWARE_ID.to_string(),
        address: target.address.clone(),
        firmware_version: firmware.candidate,
        firmware_raw: firmware.raw,
        protocol_version: PROTOCOL_VERSION.to_string(),
        transport: if target.mock {
            "Simulator · UG1 framing (not real hardware)".to_string()
        } else {
            "Bluetooth Classic · RFCOMM channel 1 (SPP)".to_string()
        },
        mock: target.mock,
        connected_since_ms: Some(now_ms()),
    };
    Ok((info, state, devices))
}

/// Public handle used by the desktop shell.
pub struct DeviceManager {
    inner: Arc<Inner>,
    supervisor: Mutex<Option<JoinHandle<()>>>,
}

impl DeviceManager {
    pub fn set_wired_audio(&self, present: bool) {
        self.inner.wired_audio.store(present, Ordering::SeqCst);
    }

    /// Create the manager and start its background supervisor thread.
    pub fn new(on_change: Arc<dyn Fn(DeviceSnapshot) + Send + Sync>) -> Arc<Self> {
        Self::with_preferences(on_change, None)
    }

    /// Like [`DeviceManager::new`], but persists local app preferences
    /// (currently only the auto-reconnect flag) at `prefs_path`.
    pub fn with_preferences(
        on_change: Arc<dyn Fn(DeviceSnapshot) + Send + Sync>,
        prefs_path: Option<PathBuf>,
    ) -> Arc<Self> {
        let prefs = load_preferences(prefs_path.as_ref());
        let inner = Arc::new(Inner {
            snapshot: Mutex::new(DeviceSnapshot {
                connection: ConnectionStatus {
                    phase: ConnectionPhase::Disconnected,
                    address: None,
                    name: None,
                    mock: false,
                    last_error: None,
                    reconnect_attempt: 0,
                    auto_reconnect: prefs.auto_reconnect,
                },
                device: None,
                state: None,
                dual_link: None,
                features: feature_matrix(),
                diagnostics: Vec::new(),
            }),
            session: Mutex::new(None),
            target: Mutex::new(None),
            auto_reconnect: AtomicBool::new(prefs.auto_reconnect),
            wired_audio: AtomicBool::new(false),
            prefs_path,
            cancel_scan: AtomicBool::new(false),
            shutdown: AtomicBool::new(false),
            refresh_wanted: AtomicBool::new(false),
            last_refresh: Mutex::new(None),
            reconnect: Mutex::new(ReconnectState::default()),
            on_change,
        });
        let manager = Arc::new(Self {
            inner: inner.clone(),
            supervisor: Mutex::new(None),
        });
        let handle = std::thread::Builder::new()
            .name("ugreen-supervisor".into())
            .spawn(move || {
                while !inner.shutdown.load(Ordering::SeqCst) {
                    inner.supervisor_tick();
                    std::thread::sleep(TICK);
                }
            })
            .ok();
        *manager.supervisor.lock().unwrap_or_else(|e| e.into_inner()) = handle;
        manager
    }

    /// Stop background work. Called when the app exits.
    pub fn shutdown(&self) {
        self.inner.shutdown.store(true, Ordering::SeqCst);
    }

    pub fn snapshot(&self) -> DeviceSnapshot {
        self.inner
            .snapshot
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .clone()
    }

    /// Discover HiTune Max5c devices. The simulator entry is only included
    /// when the caller asks for it, and is flagged `mock: true`.
    pub fn scan(&self, include_simulator: bool) -> Result<Vec<DiscoveredDevice>, AppError> {
        self.inner.cancel_scan.store(false, Ordering::SeqCst);
        let mut devices = match discover_platform_devices(&self.inner.cancel_scan) {
            Ok(list) => list,
            Err(err) => {
                let app_err = transport_error(err);
                self.inner
                    .add_diagnostic("error", format!("Scan failed: {}", app_err.message));
                if include_simulator {
                    return Ok(vec![mock_device()]);
                }
                return Err(app_err);
            }
        };
        if include_simulator {
            devices.push(mock_device());
        }
        self.inner.add_diagnostic(
            "info",
            format!(
                "Scan finished: {} paired/known HiTune device(s) found{}",
                devices.iter().filter(|d| !d.mock).count(),
                if include_simulator { " + simulator" } else { "" }
            ),
        );
        Ok(devices)
    }

    /// Ask a running scan to stop as soon as possible.
    pub fn stop_scan(&self) {
        self.inner.cancel_scan.store(true, Ordering::SeqCst);
    }

    /// Connect to the device at `address` (or the simulator), synchronize all
    /// state and only then report `Connected`.
    pub fn connect(&self, address: &str, name: Option<String>) -> Result<(), AppError> {
        let mock = address == MOCK_ADDRESS;
        if !mock && hp203_protocol::parse_mac(address).is_err() {
            return Err(AppError::new(
                "invalid_address",
                format!("'{address}' is not a valid Bluetooth address."),
            ));
        }
        // Replace any existing session first.
        self.inner.close_session("connecting to another device");
        *self.inner.reconnect.lock().unwrap_or_else(|e| e.into_inner()) = ReconnectState::default();
        *self.inner.target.lock().unwrap_or_else(|e| e.into_inner()) = None;

        let target = Target {
            address: address.to_string(),
            name: name.or_else(|| {
                if mock {
                    Some("HiTune Max5c (Simulator)".to_string())
                } else {
                    None
                }
            }),
            mock,
        };

        self.inner.with_snapshot(|snapshot| {
            snapshot.connection = ConnectionStatus {
                phase: ConnectionPhase::Connecting,
                address: Some(target.address.clone()),
                name: target.name.clone(),
                mock,
                last_error: None,
                reconnect_attempt: 0,
                auto_reconnect: self.inner.auto_reconnect.load(Ordering::SeqCst),
            };
            snapshot.device = None;
            snapshot.state = None;
            snapshot.dual_link = None;
            push_diag(
                snapshot,
                diag(
                    "info",
                    format!(
                        "Opening {} for {} ({})",
                        if mock { "simulator" } else { "RFCOMM channel 1" },
                        target.address,
                        target.name.as_deref().unwrap_or("unnamed")
                    ),
                ),
            );
        });
        self.inner.emit();
        self.inner.attach_and_sync(&target, false)
    }

    /// Close the control channel at the user's request. Auto-reconnect stops.
    pub fn disconnect(&self) -> Result<(), AppError> {
        {
            let mut reconnect = self.inner.reconnect.lock().unwrap_or_else(|e| e.into_inner());
            reconnect.attempts = 0;
            reconnect.next_attempt_at = None;
        }
        *self.inner.target.lock().unwrap_or_else(|e| e.into_inner()) = None;
        self.inner.close_session("disconnected by user");
        self.inner.with_snapshot(|snapshot| {
            snapshot.connection = ConnectionStatus {
                phase: ConnectionPhase::Disconnected,
                address: None,
                name: None,
                mock: false,
                last_error: None,
                reconnect_attempt: 0,
                auto_reconnect: self.inner.auto_reconnect.load(Ordering::SeqCst),
            };
            snapshot.device = None;
            snapshot.state = None;
            snapshot.dual_link = None;
            push_diag(snapshot, diag("info", "Disconnected by user"));
        });
        self.inner.emit();
        Ok(())
    }

    /// Re-read the full device status. Returns the confirmed state.
    pub fn refresh(&self) -> Result<DeviceState, AppError> {
        self.inner.refresh()
    }

    pub fn set_anc(&self, mode: AncMode) -> Result<DeviceState, AppError> {
        let frame =
            set_anc(mode).map_err(|err| AppError::new("unsupported_mode", err.to_string()))?;
        self.inner.apply_command("ANC", frame, CMD_ANC, |state| {
            if state.anc_mode == mode {
                Ok(())
            } else {
                Err(format!(
                    "ANC is {} instead of {}",
                    state.anc_mode.label(),
                    mode.label()
                ))
            }
        })
    }

    pub fn set_eq(&self, preset: EqPreset) -> Result<DeviceState, AppError> {
        let frame =
            set_eq(preset).map_err(|err| AppError::new("unsupported_mode", err.to_string()))?;
        self.inner.apply_command("EQ preset", frame, CMD_EQ, |state| {
            if state.eq_preset == preset {
                Ok(())
            } else {
                Err(format!(
                    "EQ is {} instead of {}",
                    state.eq_preset.label(),
                    preset.label()
                ))
            }
        })
    }

    pub fn set_game_mode(&self, enabled: bool) -> Result<DeviceState, AppError> {
        self.inner
            .apply_command("Game Mode", set_game_mode(enabled), CMD_GAME_MODE, |state| {
                if state.audio.game_mode == enabled {
                    Ok(())
                } else {
                    Err(format!(
                        "Game Mode is {} instead of {enabled}",
                        state.audio.game_mode
                    ))
                }
            })
    }

    pub fn set_spatial_audio(&self, enabled: bool) -> Result<DeviceState, AppError> {
        self.inner.apply_command(
            "Spatial Audio",
            set_spatial_audio(enabled),
            CMD_SPATIAL_AUDIO,
            |state| {
                if state.audio.spatial_audio == enabled {
                    Ok(())
                } else {
                    Err(format!(
                        "Spatial Audio is {} instead of {enabled}",
                        state.audio.spatial_audio
                    ))
                }
            },
        )
    }

    pub fn set_auto_reconnect(&self, enabled: bool) {
        self.inner.auto_reconnect.store(enabled, Ordering::SeqCst);
        save_preferences(
            self.inner.prefs_path.as_ref(),
            &StoredPreferences { auto_reconnect: enabled },
        );
        self.inner.with_snapshot(|snapshot| {
            snapshot.connection.auto_reconnect = enabled;
        });
        if !enabled {
            let mut reconnect = self.inner.reconnect.lock().unwrap_or_else(|e| e.into_inner());
            reconnect.next_attempt_at = None;
            reconnect.attempts = 0;
        }
        self.inner.emit();
    }
}

impl Drop for DeviceManager {
    fn drop(&mut self) {
        self.shutdown();
        if let Some(handle) = self.supervisor.lock().unwrap_or_else(|e| e.into_inner()).take() {
            let _ = handle.join();
        }
    }
}

/// Verified feature matrix shown in the UI and in `docs/protocol-research.md`.
pub fn feature_matrix() -> Vec<FeatureSupport> {
    let entry = |id: &str, name: &str, status: FeatureStatus, detail: &str, control_exposed: bool| {
        FeatureSupport {
            id: id.to_string(),
            name: name.to_string(),
            status,
            detail: detail.to_string(),
            control_exposed,
        }
    };
    vec![
        entry("battery", "Battery level", FeatureStatus::Verified,
              "Status byte 0 of the 22-byte response to command 0x04; matches the level Windows shows for the live HP203.", true),
        entry("charging", "Charging state", FeatureStatus::Unsupported,
              "No charging flag is present in the captured 22-byte status layout.", false),
        entry("anc", "Noise control (ANC / Transparency)", FeatureStatus::Verified,
              "Status byte 3; Off, Transparency, Adaptive, Deep, Medium and Light via command 0x09, each confirmed by a fresh status read on HP203 hardware.", true),
        entry("eq", "Equalizer presets", FeatureStatus::Verified,
              "Status byte 4; eight presets via command 0x05, confirmed by a fresh status read on HP203 hardware. Custom EQ is not exposed by the protocol.", true),
        entry("game_mode", "Game Mode", FeatureStatus::Verified,
              "Status byte 6; toggled via command 0x08 and confirmed by a fresh status read on HP203 hardware.", true),
        entry("spatial_audio", "Spatial Audio", FeatureStatus::Verified,
              "Status byte 20; toggled via command 0x12 and confirmed by a fresh status read on HP203 hardware. The audible effect itself was not measured.", true),
        entry("hi_res", "Hi-Res / LDAC decoding flag", FeatureStatus::PartiallyVerified,
              "Status byte 7 is a headset-side Hi-Res / high-quality decoding flag and is displayed read-only. LDAC codec negotiation is done by the operating system, not by this app.", true),
        entry("dual_link", "Dual connection (multipoint)", FeatureStatus::Verified,
              "Read: status byte 5 plus the 0x0D device list (total, index, name, MAC; the frame-final 2 bytes are an opaque, non-CRC trailer). The toggle is intentionally not exposed so the other connected device is never dropped unexpectedly.", true),
        entry("firmware", "Firmware information", FeatureStatus::PartiallyVerified,
              "Command 0x01 returned 00 05 07 00 00 00; candidate 5.7.0 is shown as unconfirmed because the field layout is not documented.", true),
        entry("custom_eq", "Custom equalizer", FeatureStatus::Unsupported,
              "Not present in any verified source; not implemented.", false),
        entry("firmware_update", "Firmware update", FeatureStatus::Unknown,
              "Update protocol is unknown. Flashing is intentionally not implemented.", false),
    ]
}

#[cfg(test)]
mod tests {
    use super::*;

    fn manager() -> Arc<DeviceManager> {
        DeviceManager::new(Arc::new(|_| {}))
    }

    #[test]
    fn simulator_connect_synchronizes_state() {
        let mgr = manager();
        mgr.connect(MOCK_ADDRESS, None).expect("connect simulator");
        let snap = mgr.snapshot();
        assert_eq!(snap.connection.phase, ConnectionPhase::Connected);
        assert!(snap.connection.mock);
        let state = snap.state.expect("state");
        assert_eq!(state.battery.level, Some(40));
        assert_eq!(state.anc_mode, AncMode::Deep);
        assert_eq!(state.eq_preset, EqPreset::Classic);
        assert!(state.audio.game_mode);
        let info = snap.device.expect("device info");
        assert_eq!(info.hardware_id, "HP203");
        assert_eq!(info.firmware_version.as_deref(), Some("5.7.0"));
        let dual = snap.dual_link.expect("dual link");
        assert_eq!(dual.devices.len(), 2);
        assert!(dual.enabled);
        mgr.disconnect().expect("disconnect");
        assert_eq!(mgr.snapshot().connection.phase, ConnectionPhase::Disconnected);
    }

    #[test]
    fn setters_are_confirmed_by_status_readback() {
        let mgr = manager();
        mgr.connect(MOCK_ADDRESS, None).unwrap();
        let state = mgr.set_anc(AncMode::Adaptive).unwrap();
        assert_eq!(state.anc_mode, AncMode::Adaptive);
        assert_eq!(mgr.snapshot().state.unwrap().anc_mode, AncMode::Adaptive);

        let state = mgr.set_eq(EqPreset::Bass).unwrap();
        assert_eq!(state.eq_preset, EqPreset::Bass);
        assert_eq!(mgr.snapshot().state.unwrap().eq_preset, EqPreset::Bass);

        let state = mgr.set_game_mode(false).unwrap();
        assert!(!state.audio.game_mode);
        let state = mgr.set_spatial_audio(true).unwrap();
        assert!(state.audio.spatial_audio);
        mgr.disconnect().unwrap();
    }

    #[test]
    fn commands_fail_without_connection() {
        let mgr = manager();
        let err = mgr.set_anc(AncMode::Deep).unwrap_err();
        assert_eq!(err.code, "not_connected");
        assert_eq!(mgr.refresh().unwrap_err().code, "not_connected");
    }

    #[test]
    fn simulator_rejects_unencodable_modes_before_sending() {
        let mgr = manager();
        mgr.connect(MOCK_ADDRESS, None).unwrap();
        let err = mgr.set_anc(AncMode::Unknown).unwrap_err();
        assert_eq!(err.code, "unsupported_mode");
        let err = mgr.set_eq(EqPreset::Unknown).unwrap_err();
        assert_eq!(err.code, "unsupported_mode");
        mgr.disconnect().unwrap();
    }

    #[test]
    fn snapshot_contains_feature_matrix() {
        let mgr = manager();
        let ids: Vec<String> = mgr.snapshot().features.iter().map(|f| f.id.clone()).collect();
        assert!(ids.contains(&"battery".to_string()));
        assert!(ids.contains(&"anc".to_string()));
        assert!(ids.contains(&"eq".to_string()));
        assert!(mgr.snapshot().connection.auto_reconnect);
    }

    #[test]
    fn backoff_is_bounded() {
        assert_eq!(backoff_secs(1), 1);
        assert_eq!(backoff_secs(2), 2);
        assert_eq!(backoff_secs(3), 4);
        assert_eq!(backoff_secs(6), 30);
        assert_eq!(backoff_secs(30), 30);
    }

    #[test]
    fn concurrent_setters_are_serialized_and_both_confirmed() {
        let mgr = manager();
        mgr.connect(MOCK_ADDRESS, None).unwrap();
        let a = Arc::clone(&mgr);
        let b = Arc::clone(&mgr);
        let first = std::thread::spawn(move || a.set_anc(AncMode::Adaptive));
        let second = std::thread::spawn(move || b.set_eq(EqPreset::Rock));
        let anc = first.join().expect("ANC thread panicked");
        let eq = second.join().expect("EQ thread panicked");
        // Each operation is serialized by the session lock; neither is lost.
        anc.expect("ANC set should confirm");
        eq.expect("EQ set should confirm");
        let state = mgr.snapshot().state.expect("state after concurrent setters");
        assert_eq!(state.anc_mode, AncMode::Adaptive);
        assert_eq!(state.eq_preset, EqPreset::Rock);
        mgr.disconnect().unwrap();
    }

    #[test]
    fn feature_matrix_matches_verified_research() {
        let features = feature_matrix();
        let find = |id: &str| {
            features
                .iter()
                .find(|f| f.id == id)
                .unwrap_or_else(|| panic!("missing {id}"))
        };
        assert_eq!(find("spatial_audio").status, FeatureStatus::Verified);
        assert_eq!(find("dual_link").status, FeatureStatus::Verified);
        assert_eq!(find("charging").status, FeatureStatus::Unsupported);
        assert_eq!(find("custom_eq").status, FeatureStatus::Unsupported);
        assert_eq!(find("firmware_update").status, FeatureStatus::Unknown);
        assert!(find("dual_link").control_exposed, "dual-link status is shown read-only");
        assert!(!find("firmware_update").control_exposed);
        assert!(!find("custom_eq").control_exposed);
    }
}
