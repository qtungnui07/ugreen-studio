#[tauri::command]
pub fn output_bands() -> Vec<f32> {
    #[cfg(windows)]
    return playback::read().to_vec();
    #[cfg(not(windows))]
    vec![0.; 24]
}

#[cfg(windows)]
mod playback {
    use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
    use rustfft::{num_complex::Complex32, FftPlanner};
    use std::sync::{Mutex, Once};
    use std::time::{Duration, Instant};

    const N: usize = 2048;
    type Bands = [f32; 24];
    static FRAME: Mutex<Option<(Instant, Bands)>> = Mutex::new(None);
    static REQUEST: Mutex<Option<Instant>> = Mutex::new(None);
    static START: Once = Once::new();

    pub fn read() -> Bands {
        *REQUEST.lock().unwrap() = Some(Instant::now());
        START.call_once(|| { std::thread::spawn(worker); });
        FRAME.lock().unwrap().filter(|(at,_)| at.elapsed().as_millis() < 110)
            .map_or([0.;24], |(_,bands)| bands)
    }

    fn worker() {
        let host = cpal::default_host();
        loop {
            if REQUEST.lock().unwrap().is_some_and(|at| at.elapsed().as_secs() < 1) {
                if let Some(device) = host.default_output_device() {
                    let name = device.name().ok();
                    let (tx, rx) = std::sync::mpsc::channel();
                    if let Some(stream) = open(&device,tx) {
                        while rx.recv_timeout(Duration::from_millis(650)).is_err_and(|e| e == std::sync::mpsc::RecvTimeoutError::Timeout) {
                            if REQUEST.lock().unwrap().is_none_or(|at| at.elapsed().as_secs() >= 1)
                                || host.default_output_device().and_then(|d| d.name().ok()) != name { break; }
                        }
                        drop(stream);
                        continue;
                    }
                }
            }
            std::thread::sleep(Duration::from_millis(500));
        }
    }

    // WASAPI opens a render endpoint as loopback. Never select an input device.
    fn open(device: &cpal::Device, tx: std::sync::mpsc::Sender<()>) -> Option<cpal::Stream> {
        let format = device.default_output_config().ok()?;
        if format.sample_format() != cpal::SampleFormat::F32 { return None; }
        let rate = format.sample_rate().0 as f32;
        let channels = format.channels() as usize;
        let mut analyze = analyzer(rate);
        let mut samples = [0.; N];
        let mut count = 0;
        let stream = device.build_input_stream(&format.config(), move |data: &[f32], _| {
            for frame in data.chunks_exact(channels) {
                samples[count] = frame.iter().sum::<f32>() / channels as f32;
                count += 1;
                if count == N {
                    let bands = analyze(&samples);
                    if let Ok(mut out) = FRAME.try_lock() { *out = Some((Instant::now(),bands)); }
                    count = 0;
                }
            }
        }, move |_| { let _ = tx.send(()); }, None).ok()?;
        stream.play().ok()?;
        Some(stream)
    }

    fn analyzer(rate: f32) -> impl FnMut(&[f32; N]) -> Bands {
        let fft = FftPlanner::new().plan_fft_forward(N);
        let mut buf = vec![Complex32::default(); N];
        let mut scratch = vec![Complex32::default(); fft.get_inplace_scratch_len()];
        let window = std::array::from_fn::<_, N, _>(|i| 0.5 - 0.5*(std::f32::consts::TAU*i as f32/N as f32).cos());
        let edges = std::array::from_fn::<_,25,_>(|i| ((35. * 500_f32.powf(i as f32/24.) * N as f32/rate).round() as usize).clamp(1,N/2));
        move |input| {
            for i in 0..N { buf[i] = Complex32::new(input[i]*window[i],0.); }
            fft.process_with_scratch(&mut buf,&mut scratch);
            std::array::from_fn(|i| {
                let end = edges[i+1].max(edges[i]+1);
                let power = buf[edges[i]..end].iter().map(|v| v.norm_sqr()).sum::<f32>() * 16. / (N*N) as f32;
                ((10.*power.log10()+64.)/60.).clamp(0.,1.)
            })
        }
    }

    #[test]
    fn silence_and_tones() {
        let mut analyze = analyzer(48000.);
        for hz in [94., 1000., 8000.] {
            let bands = analyze(&std::array::from_fn(|i| (std::f32::consts::TAU*hz*i as f32/48000.).sin()*0.3));
            assert!(bands[(24.*(hz/35.).log(500.)) as usize] > 0.7);
            assert_eq!(analyze(&[0.;N]),[0.;24]);
        }
    }
}
