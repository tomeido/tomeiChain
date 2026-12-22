"""Drive the packaged Linux app with WebKitGTK. Use a temporary profile and node."""
import inspect
import json
import os
from pathlib import Path
import secrets
import shutil
import socket
import subprocess
import tempfile
import time
import urllib.request

from selenium import webdriver
from selenium.webdriver.webkitgtk.options import Options
from selenium.webdriver.webkitgtk.service import Service
from selenium.webdriver.support.ui import WebDriverWait


def run(temp, net):
    password = secrets.token_hex(16)
    options = Options()
    options._caps.pop("browserName", None)  # Tauri supplies its own application name.
    options.binary_location = str(Path(os.getenv("WALLET_BIN", "src-tauri/target/release/tomei-wallet")).resolve())
    executable = shutil.which("WebKitWebDriver")
    if not executable:
        raise RuntimeError("Install webkit2gtk-driver before testing")
    # DriverFinder in recent Selenium expects an absolute driver path, even
    # for WebKitGTK. Debian 12 still uses the older constructor.
    if "service" in inspect.signature(webdriver.WebKitGTK).parameters:
        driver = webdriver.WebKitGTK(options=options, service=Service(executable_path=executable))
    else:
        driver = webdriver.WebKitGTK(options=options, executable_path=executable)
    try:
        execute = driver.execute_script

        def ready(selector):
            WebDriverWait(driver, 15).until(lambda d: d.find_elements("css selector", selector))

        def fill(selector, value):
            ready(selector)
            execute("document.querySelector(arguments[0]).value=arguments[1]", selector, value)

        def click(selector):
            ready(selector)
            execute("document.querySelector(arguments[0]).click()", selector)

        fill("#password", password)
        fill("#confirm", password)
        click(".primary")
        ready(".backup")
        owner = execute("return document.querySelector('.identity code').textContent")
        assert owner.startswith("tomei1")
        file = next((temp / "data").rglob("wallet.json"))
        contents = file.read_text()
        assert file.stat().st_mode & 0o077 == 0
        assert owner not in contents and password not in contents
        assert json.loads(contents)["format"] == "tomei.wallet.v1"
        click(".nav-item:nth-child(5)")
        fill("#node-url", net["url"])
        fill("#chain-id", net["chain_id"])
        click(".group > form .primary")
        WebDriverWait(driver, 15).until(lambda d: "사용자 노드" in d.find_element("id", "network").text)
        click(".nav-item:nth-child(2)")
        fill("#recipient", owner)
        fill("#content", "Linux 앱 전송 실험")
        click(".primary")
        fill("#sign-password", password)
        fill("#write-token", net["token"])
        click(".primary")
        ready(".evidence .success")
        assert "검증 완료" in driver.find_element("css selector", ".success").text
        click(".toolbar button")
        ready("#password")
        assert not driver.find_elements("id", "confirm")
        driver.refresh()
        fill("#password", password)
        click(".primary")
        ready(".ledger .row")
        assert execute("return document.querySelector('.identity code').textContent") == owner
        click(".section-heading button")
        ready(".row .verified")
        print("PASS: Linux WebKitGTK app, private file, local submission, receipt, reload and unlock")
    except Exception:
        print(execute("return Array.from(document.querySelectorAll('h1,.error,.pending-record .hint')).map(n=>n.textContent)"))
        raise
    finally:
        driver.quit()


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="wallet-desktop-") as tmp:
        root = Path(tmp)
        os.environ.update(TAURI_WEBVIEW_AUTOMATION="true", XDG_DATA_HOME=str(root / "data"),
                          XDG_CONFIG_HOME=str(root / "config"), XDG_CACHE_HOME=str(root / "cache"))
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            addr = "127.0.0.1:" + str(sock.getsockname()[1])
        env = {k: v for k, v in os.environ.items() if not k.startswith("TOMEI_")}
        token = secrets.token_hex(16)
        env.update(TOMEI_NODE_ROLE="authority", TOMEI_ADDR=addr, TOMEI_DATA_DIR=str(root / "node"),
                   TOMEI_MANTIS_ADDR="off", TOMEI_WRITE_TOKEN=token, TOMEI_BLOCK_INTERVAL_MS="300")
        process = subprocess.Popen([os.getenv("TOMEI_BIN", "../target/debug/tomei-chain")],
                                   env=env, stdout=subprocess.DEVNULL)
        try:
            url = "http://" + addr
            for _ in range(100):
                try:
                    with urllib.request.urlopen(url + "/network/info", timeout=1) as info:
                        chain_id = json.load(info)["chain_id"]
                    break
                except OSError:
                    time.sleep(0.1)
            else:
                raise RuntimeError("Wallet test node did not start")
            run(root, {"url": url, "chain_id": chain_id, "token": token})
        finally:
            process.terminate()
            process.wait(timeout=10)
