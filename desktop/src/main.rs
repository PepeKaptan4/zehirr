// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: 2026 zehirr contributors
//! zehirr as a desktop program. The window first shows a page that comes with the program (ui/) while the lab gets
//! ready (lab.rs), then the lab's own dashboard. Only the first page can call the commands below; the dashboard is a
//! web page like any other here and gets no way into the program.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod lab;

use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;

use lab::{Lab, View};
use tauri::webview::{Color, NewWindowResponse, WebviewWindowBuilder};
use tauri::{AppHandle, Manager, State, Url, WebviewUrl, WindowEvent};
use tauri_plugin_opener::OpenerExt;

const DOCKER_PAGE: &str = "https://docs.docker.com/get-started/get-docker/";

struct Desktop {
    lab: Arc<Lab>,
    /// The lab's address, once it answered.
    address: Mutex<Option<Url>>,
    windows: AtomicUsize,
    stopping: AtomicBool,
    again: AtomicBool,
}

#[tauri::command]
fn view(desktop: State<Desktop>) -> View {
    desktop.lab.view()
}

#[tauri::command]
fn retry(app: AppHandle, repair: bool, enough_room: bool) {
    get_ready(&app, repair, enough_room);
}

#[tauri::command]
fn get_docker(app: AppHandle) {
    let _ = app.opener().open_url(DOCKER_PAGE, None::<&str>);
}

fn get_ready(app: &AppHandle, repair: bool, enough_room: bool) {
    let handle = app.clone();
    app.state::<Desktop>().lab.go(repair, enough_room, move |address| {
        let Ok(url) = Url::parse(&address) else { return };
        *handle.state::<Desktop>().address.lock().unwrap() = Some(url.clone());
        if let Some(window) = handle.get_webview_window("main") {
            let _ = window.navigate(url);
        }
    });
}

/// Pages that belong in this window: the one that came with the program, and the lab.
fn is_ours(app: &AppHandle, url: &Url) -> bool {
    let shipped = url.scheme() == "tauri" || url.host_str() == Some("tauri.localhost");
    shipped || url.as_str() == "about:blank" || app.state::<Desktop>().address.lock().unwrap().as_ref().is_some_and(|lab| lab.origin() == url.origin())
}

/// Everything else goes to the person's own browser, and only when it is a web page.
fn elsewhere(app: &AppHandle, url: &Url) {
    if matches!(url.scheme(), "https" | "http") {
        let _ = app.opener().open_url(url.as_str(), None::<&str>);
    }
}

/// The first window and the ones the dashboard opens (a match report) follow the same rules.
fn open_window(app: &AppHandle, label: &str, page: WebviewUrl) -> tauri::Result<()> {
    let (stay, new) = (app.clone(), app.clone());
    let mut builder = WebviewWindowBuilder::new(app, label, page)
        .title("zehirr")
        .inner_size(1280.0, 860.0)
        .min_inner_size(420.0, 560.0)
        .background_color(Color(27, 29, 33, 255))
        .on_navigation(move |url| {
            let ours = is_ours(&stay, url);
            if !ours {
                elsewhere(&stay, url);
            }
            ours
        })
        .on_new_window(move |url, _| {
            if is_ours(&new, &url) {
                // Not from inside this event: on Windows, making a window here waits for itself.
                let app = new.clone();
                thread::spawn(move || {
                    let n = app.state::<Desktop>().windows.fetch_add(1, Ordering::SeqCst);
                    if let Err(e) = open_window(&app, &format!("page-{n}"), WebviewUrl::External(url.clone())) {
                        eprintln!("no window of our own for {url}: {e}");
                        elsewhere(&app, &url);
                    }
                });
            } else {
                elsewhere(&new, &url);
            }
            NewWindowResponse::Deny
        });
    if label != "main" {
        builder = builder.inner_size(1000.0, 820.0).on_document_title_changed(|window, title| {
            let _ = window.set_title(&title);
        });
    }
    #[cfg(target_os = "linux")]
    {
        // WebKitGTK drops a download that nobody takes. Windows shows its own download panel.
        let to = app.path().download_dir().ok();
        builder = builder.on_download(move |_, event| {
            if let (tauri::webview::DownloadEvent::Requested { destination, .. }, Some(to)) = (event, &to) {
                if let Some(name) = destination.file_name().map(|n| n.to_owned()) {
                    *destination = to.join(name);
                }
            }
            true
        });
    }
    let window = builder.build()?;
    #[cfg(windows)]
    {
        // No line at the bottom with the address under the mouse: it means nothing in a program.
        let _ = window.with_webview(|view| unsafe {
            if let Ok(settings) = view.controller().CoreWebView2().and_then(|w| w.Settings()) {
                let _ = settings.SetIsStatusBarEnabled(false);
            }
        });
    }
    #[cfg(not(windows))]
    let _ = window;
    Ok(())
}

fn close(app: &AppHandle) {
    let desktop = app.state::<Desktop>();
    if desktop.stopping.swap(true, Ordering::SeqCst) {
        return;
    }
    if !desktop.lab.stops_with_the_window() {
        app.exit(0);
        return;
    }
    // Gone at once for the person; the containers take a few seconds to stop.
    for window in app.webview_windows().values() {
        let _ = window.hide();
    }
    let app = app.clone();
    thread::spawn(move || {
        let desktop = app.state::<Desktop>();
        desktop.lab.stop();
        if desktop.again.load(Ordering::SeqCst) {
            app.restart();
        }
        app.exit(0);
    });
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            // A second start shows the window that is open. While the lab is being stopped there is none: then open again after that.
            let desktop = app.state::<Desktop>();
            if desktop.stopping.load(Ordering::SeqCst) {
                desktop.again.store(true, Ordering::SeqCst);
            } else if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_window_state::Builder::default().with_denylist(&[]).with_filter(|label| label == "main").build())
        // Without its own script for links: that one asks the program, which the dashboard may not. on_new_window handles them.
        .plugin(tauri_plugin_opener::Builder::new().open_js_links_on_click(false).build())
        .invoke_handler(tauri::generate_handler![view, retry, get_docker])
        .setup(|app| {
            let (shipped, home) = (app.path().resource_dir()?.join("lab"), app.path().app_local_data_dir()?.join("lab"));
            app.manage(Desktop { lab: Arc::new(Lab::new(shipped, home)), address: Mutex::new(None), windows: AtomicUsize::new(1), stopping: AtomicBool::new(false), again: AtomicBool::new(false) });
            open_window(app.handle(), "main", WebviewUrl::App("index.html".into()))?;
            get_ready(app.handle(), false, false);
            Ok(())
        })
        .on_window_event(|window, event| {
            if let (WindowEvent::CloseRequested { api, .. }, "main") = (event, window.label()) {
                api.prevent_close();
                // Asks the lab whether a match is running, so not on the thread that draws.
                let app = window.app_handle().clone();
                thread::spawn(move || close(&app));
            }
        })
        .run(tauri::generate_context!())
        .expect("zehirr could not open its window");
}
