// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 zehirr contributors
//! Gets the lab ready: Docker, the containers, the model. The same rules as scripts/start.ps1 and start.sh,
//! for people who installed the program and have neither the repository nor a terminal open.
//!
//! Everything goes through the `docker` program with fixed arguments; no shell is involved. Models, matches and uploads
//! live in Docker volumes that this program never deletes.

use std::fs;
use std::io::{BufRead, BufReader, Read, Seek, SeekFrom};
use std::net::TcpListener;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use serde::Serialize;
use serde_json::Value;

pub const VERSION: &str = env!("CARGO_PKG_VERSION");
const PROJECT: &str = "com.docker.compose.project=zehirr";
const PORT: u16 = 8080;
/// Images, model and weights of a first start, in GB (docs/TROUBLESHOOTING.md measures them).
const NEEDED_GB: u64 = 19;
/// What Docker Desktop says about socket files of its last run that Windows can neither open nor delete.
const STUCK: &str = "cannot be accessed by the system";

/// What the waiting page shows. `problem` picks the text there.
#[derive(Clone, Default, Serialize)]
pub struct View {
    pub step: &'static str,
    pub detail: String,
    pub problem: Option<&'static str>,
    pub first: bool,
    pub seconds: u64,
}

/// Something only the person can solve.
struct Halt(&'static str, String);

type Step<T> = Result<T, Halt>;

pub struct Lab {
    /// compose.yaml and what belongs to it, as it came with the program.
    shipped: PathBuf,
    /// The working copy, where people can add their own bots, packs and an .env.
    home: PathBuf,
    view: Mutex<View>,
    since: Mutex<Instant>,
    busy: AtomicBool,
    /// This program started the containers, so closing it stops them again.
    ours: AtomicBool,
    closing: AtomicBool,
    child: Mutex<Option<u32>>,
}

impl Lab {
    pub fn new(shipped: PathBuf, home: PathBuf) -> Self {
        Self {
            shipped,
            home,
            view: Mutex::new(View { step: "docker", ..View::default() }),
            since: Mutex::new(Instant::now()),
            busy: AtomicBool::new(false),
            ours: AtomicBool::new(false),
            closing: AtomicBool::new(false),
            child: Mutex::new(None),
        }
    }

    pub fn view(&self) -> View {
        View { seconds: self.since.lock().unwrap().elapsed().as_secs(), ..self.view.lock().unwrap().clone() }
    }

    fn show(&self, change: impl FnOnce(&mut View)) {
        change(&mut self.view.lock().unwrap());
    }

    fn step(&self, step: &'static str) {
        self.show(|v| {
            v.step = step;
            v.detail.clear();
            v.problem = None;
        });
    }

    /// Work on it in the background; `ready` gets the lab's address. A second call while it works does nothing.
    pub fn go(self: &Arc<Self>, repair: bool, enough_room: bool, ready: impl FnOnce(String) + Send + 'static) {
        if self.busy.swap(true, Ordering::SeqCst) {
            return;
        }
        *self.since.lock().unwrap() = Instant::now();
        self.step("docker");
        let lab = Arc::clone(self);
        thread::spawn(move || {
            let result = lab.work(repair, enough_room);
            lab.busy.store(false, Ordering::SeqCst);
            match result {
                Ok(address) if !lab.closing.load(Ordering::SeqCst) => ready(address),
                Ok(_) => {}
                Err(Halt(code, detail)) => lab.show(|v| {
                    v.problem = Some(code);
                    v.detail = detail;
                }),
            }
        });
    }

    fn work(&self, repair: bool, enough_room: bool) -> Step<String> {
        // The usual case, without asking Docker anything: this version runs already.
        if let Some(address) = answers(&format!("http://127.0.0.1:{}", self.port())) {
            return Ok(address);
        }
        if repair {
            let script = self.shipped.join("fix-docker.ps1");
            let mut cmd = quiet("powershell");
            cmd.args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-File"]).arg(script).arg("-SocketsOnly");
            self.follow(cmd)?;
        }
        self.docker()?;
        self.start(enough_room)
    }

    // ------------------------------------------------------------ Docker

    fn docker(&self) -> Step<()> {
        match run(docker().args(["version", "--format", "{{.Server.Version}}"])) {
            Ok(_) => return Ok(()),
            Err(None) => return Err(Halt("no_docker", String::new())),
            // Linux: it runs, but this person is not in its group. Starting it would not help.
            Err(Some(said)) if said.contains("permission denied") => return Err(Halt("failed", said)),
            Err(Some(_)) => {}
        }
        // Read what Docker's log says from here on; all of it, when Docker Desktop was open and stuck already.
        let log = docker_log();
        let mut seen = log.as_ref().and_then(|p| fs::metadata(p).ok()).map_or(0, |m| m.len());
        if cfg!(windows) && run(quiet("tasklist").args(["/FI", "IMAGENAME eq com.docker.backend.exe"])).is_ok_and(|o| o.contains("com.docker.backend")) {
            seen = 0;
        }
        if !open_docker() {
            return Err(Halt("docker_off", String::new()));
        }
        let began = Instant::now();
        loop {
            thread::sleep(Duration::from_secs(2));
            if self.closing.load(Ordering::SeqCst) {
                return Err(Halt("failed", String::new()));
            }
            if run(docker().args(["version", "--format", "{{.Server.Version}}"])).is_ok() {
                self.step("docker");
                return Ok(());
            }
            if log.as_ref().is_some_and(|p| said_since(p, seen, STUCK)) {
                return Err(Halt("docker_stuck", String::new()));
            }
            // The first run of Docker Desktop asks questions in its own window. Say so, and keep waiting.
            if began.elapsed() > Duration::from_secs(90) {
                self.show(|v| v.problem = Some("docker_slow"));
            }
        }
    }

    // ------------------------------------------------------------ the lab

    fn start(&self, enough_room: bool) -> Step<String> {
        self.step("lab");
        let core = container("core");
        let running = core.as_deref().is_some_and(is_running);
        // After a restart of Docker the lab can come back by itself.
        if running {
            let until = Instant::now() + Duration::from_secs(15);
            while Instant::now() < until {
                if let Some(address) = published("core").and_then(|a| answers(&a)) {
                    return Ok(address);
                }
                thread::sleep(Duration::from_secs(2));
            }
        }
        let first = core.is_none() && run(docker().args(["image", "inspect", &format!("ghcr.io/pepekaptan4/zehirr-blue:{VERSION}")])).is_err();
        self.show(|v| v.first = first);
        self.unpack().map_err(|e| Halt("failed", format!("{}: {e}", self.home.display())))?;
        if first && !enough_room {
            if let Ok(free) = fs4::available_space(&self.home) {
                if free / 1_000_000_000 < NEEDED_GB {
                    return Err(Halt("disk", (free / 1_000_000_000).to_string()));
                }
            }
        }
        let port = if running { self.port() } else { self.free_port()? };

        let mut cmd = docker();
        cmd.current_dir(&self.home).env("ZEHIRR_PORT", port.to_string()).arg("compose").args(self.compose_files()).args(["up", "-d"]);
        self.ours.store(true, Ordering::SeqCst);
        let done = AtomicBool::new(false);
        thread::scope(|s| {
            s.spawn(|| self.watch_the_model(&done));
            let result = self.follow(cmd);
            done.store(true, Ordering::SeqCst);
            result
        })?;

        self.step("bots");
        let until = Instant::now() + Duration::from_secs(90);
        let address = published("core").unwrap_or_else(|| format!("http://127.0.0.1:{port}"));
        while Instant::now() < until {
            if let Some(address) = answers(&address) {
                return Ok(address);
            }
            thread::sleep(Duration::from_secs(1));
        }
        // The dashboard says itself what is still missing, as long as there is one.
        get(&format!("{address}/api/meta")).map(|_| address).ok_or_else(|| Halt("failed", tail_of_log("core")))
    }

    /// The working copy gets this version's files. Bots and packs are examples: once there, they are yours.
    fn unpack(&self) -> std::io::Result<()> {
        fs::create_dir_all(&self.home)?;
        for name in ["compose.yaml", "compose.gpu.yaml", "env.laptop"] {
            fs::copy(self.shipped.join(name), self.home.join(name))?;
        }
        for name in ["bots", "packs"] {
            if !self.home.join(name).exists() {
                copy_folder(&self.shipped.join(name), &self.home.join(name))?;
            }
        }
        Ok(())
    }

    fn compose_files(&self) -> Vec<&'static str> {
        let vram = run(quiet("nvidia-smi").args(["--query-gpu=memory.total", "--format=csv,noheader,nounits"])).map_or(0, |o| most_memory(&o));
        let usable = vram > 0 && run(docker().args(["run", "--rm", "--pull=missing", "--gpus", "all", "busybox", "true"])).is_ok();
        let own = self.home.join(".env").exists();
        profile(if usable { vram } else { 0 }, own)
    }

    /// The port in .env, or the one from last time: flags and lessons are kept per address, so it must not wander.
    fn port(&self) -> u16 {
        let read = |name: &str| fs::read_to_string(self.home.join(name)).unwrap_or_default();
        port_in_env(&read(".env")).or_else(|| read("port.txt").trim().parse().ok()).unwrap_or(PORT)
    }

    fn free_port(&self) -> Step<u16> {
        let wanted = self.port();
        let port = std::iter::once(wanted).chain(PORT + 1..PORT + 40).find(|p| TcpListener::bind(("127.0.0.1", *p)).is_ok()).ok_or_else(|| Halt("port", wanted.to_string()))?;
        if port != PORT {
            let _ = fs::write(self.home.join("port.txt"), port.to_string());
        }
        Ok(port)
    }

    /// The download of the language model runs inside a container; its log knows how far it is.
    fn watch_the_model(&self, done: &AtomicBool) {
        while !done.load(Ordering::SeqCst) {
            if let Some(id) = container("ollama-init").filter(|id| is_running(id)) {
                if let Ok(log) = logs(&id, "3") {
                    if let Some(percent) = last_percent(&log) {
                        self.show(|v| {
                            v.step = "model";
                            v.detail = format!("{percent}%");
                        });
                    }
                }
            } else {
                self.show(|v| {
                    if v.step == "model" {
                        v.step = "bots";
                        v.detail.clear();
                    }
                });
            }
            thread::sleep(Duration::from_secs(2));
        }
    }

    /// Run a program to its end and show its newest line. When it fails, its last lines are the detail.
    fn follow(&self, mut cmd: Command) -> Step<()> {
        let mut child = cmd.stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn().map_err(|e| Halt("failed", e.to_string()))?;
        *self.child.lock().unwrap() = Some(child.id());
        let last = Mutex::new(Vec::<String>::new());
        let (out, err) = (child.stdout.take(), child.stderr.take());
        thread::scope(|s| {
            s.spawn(|| out.map(|r| self.listen(r, &last)));
            s.spawn(|| err.map(|r| self.listen(r, &last)));
        });
        *self.child.lock().unwrap() = None;
        match child.wait() {
            Ok(status) if status.success() => Ok(()),
            _ => Err(Halt("failed", last.into_inner().unwrap().join("\n"))),
        }
    }

    fn listen(&self, from: impl Read, last: &Mutex<Vec<String>>) {
        for line in BufReader::new(from).split(b'\n').map_while(Result::ok) {
            let line = String::from_utf8_lossy(&line).trim().to_string();
            if line.is_empty() {
                continue;
            }
            self.show(|v| {
                if v.step != "model" {
                    v.detail = line.chars().take(160).collect();
                }
            });
            let mut last = last.lock().unwrap();
            last.push(line);
            if last.len() > 12 {
                last.remove(0);
            }
        }
    }

    // ------------------------------------------------------------ closing

    /// Closing the window stops what this program started. A lab that ran before stays, and so does one that is playing a match.
    pub fn stops_with_the_window(&self) -> bool {
        self.ours.load(Ordering::SeqCst) && !match_running(&format!("http://127.0.0.1:{}", self.port()))
    }

    pub fn stop(&self) {
        self.closing.store(true, Ordering::SeqCst);
        if let Some(id) = *self.child.lock().unwrap() {
            let id = id.to_string();
            let _ = if cfg!(windows) { run(quiet("taskkill").args(["/T", "/F", "/PID", &id])) } else { run(quiet("kill").arg(&id)) };
        }
        if let Ok(ids) = run(docker().args(["ps", "-q", "--filter", &format!("label={PROJECT}")])) {
            if !ids.is_empty() {
                let _ = run(docker().args(["stop", "-t", "5"]).args(ids.split_whitespace()));
            }
        }
    }
}

// ---------------------------------------------------------------- programs

/// A program without a console window of its own.
fn quiet(name: &str) -> Command {
    #[allow(unused_mut)]
    let mut cmd = Command::new(name);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    cmd
}

/// `docker`, also when it was installed after this program (or the desktop) started and is not on its PATH yet.
fn docker() -> Command {
    let known: &[&str] = if cfg!(windows) { &[r"C:\Program Files\Docker\Docker\resources\bin\docker.exe"] } else { &["/usr/bin/docker", "/usr/local/bin/docker"] };
    quiet(known.iter().find(|p| Path::new(p).exists()).unwrap_or(&"docker"))
}

/// Its output; Err(None) when there is no such program, Err(Some(what it said)) when it failed.
fn run(cmd: &mut Command) -> Result<String, Option<String>> {
    let out = cmd.stdin(Stdio::null()).output().map_err(|_| None)?;
    if out.status.success() {
        Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
    } else {
        Err(Some(String::from_utf8_lossy(&out.stderr).trim().to_string()))
    }
}

fn spawn(cmd: &mut Command) -> Option<Child> {
    cmd.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn().ok()
}

/// Start Docker Desktop. False: there is none, and starting the service needs the administrator.
fn open_docker() -> bool {
    if cfg!(windows) {
        let exe = Path::new(r"C:\Program Files\Docker\Docker\Docker Desktop.exe");
        exe.exists() && spawn(&mut Command::new(exe)).is_some()
    } else {
        run(quiet("systemctl").args(["--user", "start", "docker-desktop"])).is_ok()
    }
}

fn docker_log() -> Option<PathBuf> {
    if !cfg!(windows) {
        return None;
    }
    Some(PathBuf::from(std::env::var_os("LOCALAPPDATA")?).join(r"Docker\log\host\com.docker.backend.exe.log"))
}

fn container(service: &str) -> Option<String> {
    let out = run(docker().args(["ps", "-aq", "--filter", &format!("label={PROJECT}"), "--filter", &format!("label=com.docker.compose.service={service}")])).ok()?;
    out.split_whitespace().next().map(str::to_string)
}

fn is_running(id: &str) -> bool {
    run(docker().args(["inspect", "-f", "{{.State.Running}}", id])).is_ok_and(|o| o == "true")
}

/// Where a service of the lab can be reached on this computer.
fn published(service: &str) -> Option<String> {
    let out = run(docker().args(["port", &container(service)?, "8080"])).ok()?;
    out.lines().next().filter(|a| a.starts_with("127.0.0.1:")).map(|a| format!("http://{a}"))
}

fn logs(id: &str, lines: &str) -> Result<String, ()> {
    let out = docker().args(["logs", "--tail", lines, id]).stdin(Stdio::null()).output().map_err(|_| ())?;
    Ok(String::from_utf8_lossy(&[out.stdout, out.stderr].concat()).into_owned())
}

fn tail_of_log(service: &str) -> String {
    container(service).and_then(|id| logs(&id, "12").ok()).unwrap_or_default()
}

// ---------------------------------------------------------------- the lab's own answers

fn get(url: &str) -> Option<Value> {
    let agent: ureq::Agent = ureq::Agent::config_builder().timeout_global(Some(Duration::from_secs(4))).build().into();
    let text = agent.get(url).call().ok()?.body_mut().read_to_string().ok()?;
    serde_json::from_str(&text).ok()
}

/// The address, when this version answers there and its bots can talk.
fn answers(address: &str) -> Option<String> {
    let same = get(&format!("{address}/api/meta"))?["version"] == VERSION;
    let ready = same && get(&format!("{address}/api/ready"))?["ready"] == true;
    ready.then(|| address.to_string())
}

fn match_running(address: &str) -> bool {
    get(&format!("{address}/api/matches?limit=5")).and_then(|m| m.as_array().map(|a| a.iter().any(|m| m["status"] == "running"))).unwrap_or(false)
}

// ---------------------------------------------------------------- small rules

/// Which compose files fit this machine: the 9B model wants 7.5 GB of video memory, the 4B model runs anywhere.
fn profile(usable_vram: u64, own_env: bool) -> Vec<&'static str> {
    if usable_vram >= 7500 {
        return vec!["-f", "compose.yaml", "-f", "compose.gpu.yaml"];
    }
    let mut args = if own_env { vec!["--env-file", ".env"] } else { vec![] }; // with --env-file, compose no longer reads .env by itself
    args.extend(["--env-file", "env.laptop", "-f", "compose.yaml"]);
    if usable_vram > 0 {
        args.extend(["-f", "compose.gpu.yaml"]);
    }
    args
}

fn most_memory(nvidia_smi: &str) -> u64 {
    nvidia_smi.lines().filter_map(|l| l.trim().parse().ok()).max().unwrap_or(0)
}

fn port_in_env(env: &str) -> Option<u16> {
    env.lines().filter_map(|l| l.trim().strip_prefix("ZEHIRR_PORT=")).next_back()?.trim().parse().ok()
}

/// The newest percentage in the progress of a download, which writes over its own line.
fn last_percent(log: &str) -> Option<u8> {
    log.rsplit(['\r', '\n']).find_map(|part| {
        let head = &part[..part.find('%')?];
        let digits: String = head.chars().rev().take_while(char::is_ascii_digit).collect::<Vec<_>>().into_iter().rev().collect();
        digits.parse().ok().filter(|p| *p <= 100)
    })
}

fn said_since(log: &Path, from: u64, what: &str) -> bool {
    let read = || -> std::io::Result<Vec<u8>> {
        let mut f = fs::File::open(log)?;
        let size = f.metadata()?.len();
        f.seek(SeekFrom::Start(if from <= size { from } else { 0 }))?; // smaller than before: a new log
        let mut new = Vec::new();
        f.read_to_end(&mut new)?;
        Ok(new)
    };
    read().is_ok_and(|new| String::from_utf8_lossy(&new).contains(what))
}

fn copy_folder(from: &Path, to: &Path) -> std::io::Result<()> {
    fs::create_dir_all(to)?;
    for entry in fs::read_dir(from)? {
        let entry = entry?;
        let target = to.join(entry.file_name());
        if entry.file_type()?.is_dir() {
            copy_folder(&entry.path(), &target)?;
        } else {
            fs::copy(entry.path(), target)?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_profile_follows_the_video_memory() {
        assert_eq!(profile(8188, true), ["-f", "compose.yaml", "-f", "compose.gpu.yaml"]);
        assert_eq!(profile(4096, false), ["--env-file", "env.laptop", "-f", "compose.yaml", "-f", "compose.gpu.yaml"]);
        assert_eq!(profile(0, true), ["--env-file", ".env", "--env-file", "env.laptop", "-f", "compose.yaml"]);
        assert_eq!(most_memory("8188\n24564\n"), 24564);
        assert_eq!(most_memory("NVIDIA-SMI has failed"), 0);
    }

    #[test]
    fn progress_is_read_from_a_line_that_overwrites_itself() {
        assert_eq!(last_percent("pulling manifest\rpulling 1a2b...  45% ▕███   ▏ 3.0 GB/6.6 GB\rpulling 1a2b...  46% ▕███   ▏"), Some(46));
        assert_eq!(last_percent("pulling 1a2b... 100%\nverifying sha256 digest\nsuccess\n"), Some(100));
        assert_eq!(last_percent("pulling manifest"), None);
        assert_eq!(last_percent("999%"), None);
    }

    #[test]
    fn the_port_in_env_counts_only_as_a_setting() {
        assert_eq!(port_in_env("# ZEHIRR_PORT=1\nVICTIM_MODEL=x\nZEHIRR_PORT=8090\r\n"), Some(8090));
        assert_eq!(port_in_env("ZEHIRR_PORT=http"), None);
    }

    fn folder(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("zehirr-desktop-{}-{name}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn yesterdays_trouble_in_the_log_is_not_todays() {
        let log = folder("log").join("backend.log");
        fs::write(&log, format!("old: {STUCK}\n")).unwrap();
        let seen = fs::metadata(&log).unwrap().len();
        assert!(!said_since(&log, seen, STUCK) && said_since(&log, 0, STUCK));
        fs::write(&log, format!("old: {STUCK}\nnew: {STUCK}\n")).unwrap();
        assert!(said_since(&log, seen, STUCK));
        fs::write(&log, STUCK).unwrap(); // a new, shorter log
        assert!(said_since(&log, seen, STUCK));
    }

    #[test]
    fn an_update_brings_new_files_and_keeps_your_bots() {
        let dir = folder("unpack");
        let (shipped, home) = (dir.join("shipped"), dir.join("home"));
        fs::create_dir_all(shipped.join("bots")).unwrap();
        fs::create_dir_all(shipped.join("packs/attacks")).unwrap();
        for f in ["compose.yaml", "compose.gpu.yaml", "env.laptop", "bots/parrot.yaml", "packs/attacks/pirate.yaml"] {
            fs::write(shipped.join(f), "1").unwrap();
        }
        let lab = Lab::new(shipped.clone(), home.clone());
        lab.unpack().unwrap();
        assert!(home.join("packs/attacks/pirate.yaml").exists());
        fs::write(home.join("bots/mine.yaml"), "mine").unwrap();
        fs::remove_file(home.join("bots/parrot.yaml")).unwrap();
        fs::write(shipped.join("compose.yaml"), "2").unwrap();
        lab.unpack().unwrap();
        assert_eq!(fs::read_to_string(home.join("compose.yaml")).unwrap(), "2");
        assert!(home.join("bots/mine.yaml").exists() && !home.join("bots/parrot.yaml").exists());
    }

    #[test]
    fn a_taken_port_is_replaced_once_and_then_kept() {
        let lab = Lab::new(PathBuf::new(), folder("port"));
        let taken = TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let busy = taken.local_addr().unwrap().port();
        fs::write(lab.home.join("port.txt"), busy.to_string()).unwrap();
        let Ok(port) = lab.free_port() else { panic!("no port") };
        assert_ne!(port, busy);
        assert_eq!(lab.port(), if port == PORT { busy } else { port });
    }
}
