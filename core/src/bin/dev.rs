//! The local server for development: it gives out the files of the site and answers `/core` with the native core.
//! The published site has no server; it uses the same code as WebAssembly.
//!
//!     cargo run --bin dev            in the folder core, then open http://localhost:8080/3d/
//!     cargo run --bin dev -- 9000    another port
//!     cargo run --bin dev -- lan     also for phones and computers in the same home network
//!
//! Without `lan` it answers only this computer. With it, only devices with a private address.

use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Component, Path, PathBuf};
use std::time::Instant;

fn main() -> std::io::Result<()> {
    let port: u16 = std::env::args().skip(1).find_map(|p| p.parse().ok()).unwrap_or(8080);
    let lan = std::env::args().skip(1).any(|a| a == "lan");
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).parent().unwrap().to_path_buf();
    let l = TcpListener::bind((if lan { "0.0.0.0" } else { "127.0.0.1" }, port))?;
    println!("http://localhost:{port}/3d/  with the native core, {} build", if cfg!(debug_assertions) { "debug" } else { "release" });
    for s in l.incoming().flatten() {
        let root = root.clone();
        std::thread::spawn(move || {
            if let Err(e) = serve(s, &root) {
                eprintln!("{e}");
            }
        });
    }
    Ok(())
}

/// One connection. It stays open for the next jobs: over WiFi a new one costs several trips before it is up to speed.
fn serve(s: TcpStream, root: &Path) -> std::io::Result<()> {
    s.set_nodelay(true)?;
    s.set_read_timeout(Some(std::time::Duration::from_secs(120)))?;
    let mut r = BufReader::new(s.try_clone()?);
    loop {
        let mut line = String::new();
        match r.read_line(&mut line) {
            Ok(n) if n > 0 => answer(&s, &mut r, &line, root)?,
            _ => return Ok(()), // closed, or quiet for long
        }
    }
}

fn answer(s: &TcpStream, r: &mut BufReader<TcpStream>, line: &str, root: &Path) -> std::io::Result<()> {
    let mut it = line.split_whitespace();
    let (method, target) = (it.next().unwrap_or("").to_string(), it.next().unwrap_or("/").to_string());
    let (mut len, mut host, mut last) = (0usize, String::new(), String::new());
    loop {
        let mut h = String::new();
        if r.read_line(&mut h)? == 0 || h.trim().is_empty() {
            break;
        }
        if let Some((k, v)) = h.split_once(':') {
            match k.to_ascii_lowercase().as_str() {
                "content-length" => len = v.trim().parse().unwrap_or(0),
                "host" => host = v.trim().to_string(),
                "x-last" => last = v.trim().chars().filter(|c| !c.is_control()).take(100).collect(),
                _ => {}
            }
        }
    }
    let name = host.rsplit_once(':').map_or(host.as_str(), |h| h.0);
    // only plain addresses, so that no web page elsewhere can reach this server through a name of its own
    let near = |ip: std::net::Ipv4Addr| ip.is_loopback() || ip.is_private();
    let from = matches!(s.peer_addr()?.ip(), std::net::IpAddr::V4(ip) if near(ip));
    if !from || !(name == "localhost" || name.parse().is_ok_and(near)) {
        send(s, "403 Forbidden", "text/plain", b"Only for this home network")?;
        return s.shutdown(std::net::Shutdown::Both);
    }
    let path = target.split(['?', '#']).next().unwrap_or("/");
    if path == "/core" {
        if method != "POST" {
            return send(s, "200 OK", "text/plain", b"native");
        }
        if len > 256 << 20 {
            send(s, "413 Content Too Large", "text/plain", b"Too large")?;
            return s.shutdown(std::net::Shutdown::Both);
        }
        let mut job = vec![0; len];
        r.read_exact(&mut job)?;
        let t = Instant::now();
        let a = voronoi_core::run(&job);
        let ms = t.elapsed().as_secs_f64() * 1e3;
        println!("{}: job of {len} bytes, answer of {} bytes, {ms:.1} ms. The one before: {last}", s.peer_addr()?.ip(), a.len());
        return send(s, "200 OK", &format!("application/octet-stream\r\nX-Core-Ms: {ms:.1}"), &a);
    }
    let mut f: PathBuf = root.join(path.trim_start_matches('/').replace("%20", " "));
    let safe = Path::new(path.trim_start_matches('/')).components().all(|c| matches!(c, Component::Normal(n) if !n.to_string_lossy().starts_with('.')));
    if f.is_dir() {
        if !path.ends_with('/') {
            write!(&mut &*s, "HTTP/1.1 302 Found\r\nLocation: {path}/\r\nContent-Length: 0\r\n\r\n")?;
            return Ok(());
        }
        f = f.join("index.html");
    }
    match std::fs::read(&f) {
        Ok(b) if safe => {
            let kind = match f.extension().and_then(|e| e.to_str()).unwrap_or("") {
                "html" => "text/html; charset=utf-8",
                "js" | "mjs" => "text/javascript; charset=utf-8",
                "css" => "text/css; charset=utf-8",
                "json" => "application/json",
                "svg" => "image/svg+xml",
                "wasm" => "application/wasm",
                "png" => "image/png",
                "jpg" => "image/jpeg",
                "ico" => "image/x-icon",
                _ => "application/octet-stream",
            };
            send(s, "200 OK", kind, &b)
        }
        _ => send(s, "404 Not Found", "text/plain", b"Not found"),
    }
}
fn send(mut s: &TcpStream, status: &str, kind: &str, body: &[u8]) -> std::io::Result<()> {
    write!(s, "HTTP/1.1 {status}\r\nContent-Type: {kind}\r\nContent-Length: {}\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\n\r\n", body.len())?;
    s.write_all(body)?;
    s.flush()
}
