//! Real daemon and HTTP regression coverage for follower readiness deadlines.

use std::fs;
use std::io;
use std::net::TcpListener as StdTcpListener;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use reqwest::Client;
use serde_json::Value;
use tokio::io::AsyncReadExt;
use tokio::net::TcpListener;
use tokio::task::JoinHandle;

struct TemporaryDirectory(PathBuf);

impl TemporaryDirectory {
    fn new() -> Self {
        let path = std::env::temp_dir().join(format!(
            "tomei-network-readiness-{}-{}",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir(&path).unwrap();
        Self(path)
    }
}

impl Drop for TemporaryDirectory {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

struct Node {
    name: String,
    url: String,
    child: Child,
}

fn daemon_binary() -> PathBuf {
    // Cargo places integration tests in <profile>/deps and the daemon beside
    // deps. Resolve at runtime: cached artifacts may move from /work to another
    // container mount, leaving CARGO_BIN_EXE's compile-time path invalid.
    let test_binary = std::env::current_exe().expect("locate running integration test");
    let profile_directory = test_binary
        .parent()
        .and_then(Path::parent)
        .expect("integration test must be inside a Cargo profile's deps directory");
    profile_directory.join(format!("tomei-chain{}", std::env::consts::EXE_SUFFIX))
}

impl Node {
    async fn start(
        directory: &Path,
        name: &str,
        settings: &[(&str, String)],
        client: &Client,
    ) -> Self {
        let reservation = StdTcpListener::bind("127.0.0.1:0").unwrap();
        let address = reservation.local_addr().unwrap();
        let url = format!("http://{address}");
        let binary = daemon_binary();
        let mut command = Command::new(&binary);
        // Inherited configuration must never direct a test daemon at live data.
        for (key, _) in std::env::vars_os() {
            if key.to_string_lossy().starts_with("TOMEI_") {
                command.env_remove(key);
            }
        }
        for key in [
            "HTTP_PROXY",
            "HTTPS_PROXY",
            "ALL_PROXY",
            "http_proxy",
            "https_proxy",
            "all_proxy",
        ] {
            command.env_remove(key);
        }
        command
            .current_dir(directory)
            .env("TOMEI_DATA_DIR", directory.join(name))
            .env("TOMEI_ADDR", address.to_string())
            .env("TOMEI_MANTIS_ADDR", "off")
            .env("TOMEI_PUBLIC_URL", &url)
            .env("TOMEI_BLOCK_INTERVAL_MS", "100")
            .env("TOMEI_SYNC_INTERVAL_MS", "250")
            .envs(settings.iter().map(|(key, value)| (*key, value)))
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        drop(reservation);
        let mut node = Self {
            name: name.to_owned(),
            url,
            child: command.spawn().unwrap_or_else(|error| {
                panic!("failed to start {name} with {}: {error}", binary.display())
            }),
        };
        let deadline = Instant::now() + Duration::from_secs(30);
        loop {
            assert!(
                node.child.try_wait().unwrap().is_none(),
                "{} exited before serving HTTP",
                node.name
            );
            if matches!(node.get(client, "/health").await, Ok((200, _))) {
                return node;
            }
            assert!(Instant::now() < deadline, "{} did not start", node.name);
            tokio::time::sleep(Duration::from_millis(100)).await;
        }
    }

    async fn get(&self, client: &Client, path: &str) -> Result<(u16, Value), reqwest::Error> {
        let response = client.get(format!("{}{path}", self.url)).send().await?;
        let status = response.status().as_u16();
        Ok((status, response.json().await?))
    }

    async fn ready(&self, client: &Client) -> Value {
        let (status, body) = self.get(client, "/ready").await.unwrap();
        assert_eq!(status, 200, "{} readiness: {body}", self.name);
        assert_eq!(body["ready"], true, "{} readiness: {body}", self.name);
        body
    }

    async fn wait_until_ready(&self, client: &Client) -> Value {
        let deadline = Instant::now() + Duration::from_secs(30);
        loop {
            let (status, body) = self.get(client, "/ready").await.unwrap();
            if status == 200 {
                assert_eq!(body["ready"], true);
                return body;
            }
            assert!(
                Instant::now() < deadline,
                "{} did not synchronize",
                self.name
            );
            tokio::time::sleep(Duration::from_millis(100)).await;
        }
    }

    fn stop(&mut self) -> io::Result<()> {
        if self.child.try_wait()?.is_none() {
            self.child.kill()?;
        }
        self.child.wait()?;
        Ok(())
    }
}

impl Drop for Node {
    fn drop(&mut self) {
        // Reap only this test's child process, including on assertion failures.
        let _ = self.stop();
    }
}

struct UnresponsivePeer {
    url: String,
    requests: Arc<AtomicUsize>,
    task: JoinHandle<()>,
}

impl UnresponsivePeer {
    async fn start() -> Self {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("http://{}", listener.local_addr().unwrap());
        let requests = Arc::new(AtomicUsize::new(0));
        let observed = requests.clone();
        let task = tokio::spawn(async move {
            let mut connections = Vec::new();
            loop {
                let (mut stream, _) = listener.accept().await.unwrap();
                let mut request = [0; 4096];
                if stream.read(&mut request).await.unwrap() > 0 {
                    observed.fetch_add(1, Ordering::SeqCst);
                }
                // Keep the socket open without an HTTP response, forcing the
                // daemon's real 20-second peer request timeout to expire.
                connections.push(stream);
            }
        });
        Self {
            url,
            requests,
            task,
        }
    }
}

impl Drop for UnresponsivePeer {
    fn drop(&mut self) {
        self.task.abort();
    }
}

async fn follower_settings(authority: &Node, client: &Client) -> Vec<(&'static str, String)> {
    let (status, identity) = authority.get(client, "/network/info").await.unwrap();
    assert_eq!(status, 200);
    vec![
        ("TOMEI_NODE_ROLE", "follower".into()),
        (
            "TOMEI_AUTHORITY_PUBLIC_KEY",
            identity["authority_public_key"].as_str().unwrap().into(),
        ),
        (
            "TOMEI_CHAIN_ID",
            identity["chain_id"].as_str().unwrap().into(),
        ),
        ("TOMEI_PEERS", authority.url.clone()),
    ]
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn network_readiness_survives_slow_poll_and_failed_peer_but_expires_when_stale() {
    let directory = TemporaryDirectory::new();
    let client = Client::builder()
        .no_proxy()
        .timeout(Duration::from_secs(4))
        .build()
        .unwrap();
    let authority = Node::start(
        &directory.0,
        "authority",
        &[("TOMEI_NODE_ROLE", "authority".into())],
        &client,
    )
    .await;
    let mut stale_authority = Node::start(
        &directory.0,
        "stale-authority",
        &[("TOMEI_NODE_ROLE", "authority".into())],
        &client,
    )
    .await;
    let stale_settings = follower_settings(&stale_authority, &client).await;
    let stale = Node::start(&directory.0, "stale-follower", &stale_settings, &client).await;
    stale.wait_until_ready(&client).await;

    let failed_peer = UnresponsivePeer::start().await;
    let mut slow_settings = follower_settings(&authority, &client).await;
    slow_settings.retain(|(key, _)| *key != "TOMEI_PEERS");
    slow_settings.extend([
        (
            "TOMEI_PEERS",
            format!("{},{}", authority.url, failed_peer.url),
        ),
        ("TOMEI_SYNC_INTERVAL_MS", "60000".into()),
    ]);
    let slow = Node::start(&directory.0, "slow-follower", &slow_settings, &client).await;
    let initial = slow.wait_until_ready(&client).await;
    let last_success = initial["sync"]["last_success_ms"].as_u64().unwrap();
    let requested_deadline = Instant::now() + Duration::from_secs(5);
    while failed_peer.requests.load(Ordering::SeqCst) == 0 {
        assert!(
            Instant::now() < requested_deadline,
            "follower did not request the unresponsive peer"
        );
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
    stale.ready(&client).await;
    stale_authority.stop().unwrap();

    // Continuous real HTTP checks cover the old 60-second failure boundary.
    // The healthy peer cannot refresh success until the 20-second timeout and
    // the configured 60-second sleep have both elapsed.
    let deadline = Instant::now() + Duration::from_secs(70);
    loop {
        let body = slow.ready(&client).await;
        assert_eq!(body["sync"]["last_success_ms"], last_success);
        let now_ms = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_millis();
        if now_ms.saturating_sub(u128::from(last_success)) >= 65_000 {
            break;
        }
        assert!(
            Instant::now() < deadline,
            "readiness deadline was not reached"
        );
        tokio::time::sleep(Duration::from_millis(100)).await;
    }

    let stale_deadline = Instant::now() + Duration::from_secs(20);
    loop {
        slow.ready(&client).await;
        let (status, body) = stale.get(&client, "/ready").await.unwrap();
        if status == 503 {
            assert_eq!(body["ready"], false);
            assert_eq!(body["sync"]["halted"], false);
            break;
        }
        assert!(
            Instant::now() < stale_deadline,
            "disconnected follower stayed ready"
        );
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
    assert_eq!(stale.get(&client, "/health").await.unwrap().0, 200);
    println!(
        "PASS: 60-second polling stays ready through a failed peer; stale follower is unready"
    );

    let next_sync_deadline = Instant::now() + Duration::from_secs(30);
    loop {
        let body = slow.ready(&client).await;
        if body["sync"]["last_success_ms"].as_u64().unwrap() > last_success {
            break;
        }
        assert!(
            Instant::now() < next_sync_deadline,
            "follower did not resume synchronization after its timeout and polling interval"
        );
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
    println!("PASS: synchronization resumes after the failed-peer timeout and poll interval");
}
