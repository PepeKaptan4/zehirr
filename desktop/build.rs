// SPDX-License-Identifier: Apache-2.0
fn main() {
    // licenses.mjs writes the real one before a release build; without it `cargo test` would miss the file.
    if !std::path::Path::new("licenses.txt").exists() {
        std::fs::write("licenses.txt", "Run `node licenses.mjs` first.\n").expect("licenses.txt");
    }
    tauri_build::build()
}
