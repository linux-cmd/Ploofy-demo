"""Local checks for the home page: the 3D intro hands off into the workstation. Set PLOOFY_PORT to match server.js."""
import json, os
from playwright.sync_api import sync_playwright, expect

URL = "http://127.0.0.1:" + os.environ.get("PLOOFY_PORT", "4173") + "/"
errors, external = [], []


def restrict(route):
    if route.request.url.startswith(URL):
        route.continue_()
    else:
        external.append(route.request.url)
        route.abort()


def intro(page):
    page.goto(URL)
    for _ in range(300):
        if page.evaluate("() => !!window.ploofy?.goAct"):
            return
        page.wait_for_timeout(100)
    raise AssertionError("intro did not start")


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=pw.chromium.executable_path, args=["--enable-unsafe-swiftshader"])
    page = browser.new_page(viewport={"width": 390, "height": 844})
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.route("**/*", restrict)
    # The story chapters play, then the last one hands off to the workstation.
    intro(page)
    page.evaluate("ploofy.goAct(3)")
    page.wait_for_timeout(500)
    assert page.url == URL, page.url
    page.evaluate("ploofy.goAct(4)")
    page.wait_for_url(URL + "workspace.html", timeout=5000)
    expect(page.locator("#title")).to_have_text("Possible motor stall", timeout=30000)
    # Skip intro goes straight there.
    intro(page)
    page.locator("#workspace-link").click()
    page.wait_for_url(URL + "workspace.html", timeout=5000)
    # A log given to the intro's backend hook is replayed in the workstation.
    intro(page)
    log = json.load(open(os.path.join(os.path.dirname(__file__), "..", "samples", "missing-encoder.json"), encoding="utf-8"))
    page.evaluate("l => ploofy.loadLog(l, {label: 'Model test'})", log)
    page.wait_for_url(URL + "workspace.html", timeout=5000)
    expect(page.locator("#run-title")).to_have_text("Model test", timeout=30000)
    expect(page.locator("#title")).to_have_text("Missing encoder data", timeout=30000)
    # If browser storage fails, do not navigate to an unrelated default run.
    intro(page)
    page.evaluate("() => { Storage.prototype.setItem = () => { throw new DOMException('Test quota failure', 'QuotaExceededError') } }")
    dialogs = []
    def reject_transfer(dialog):
        dialogs.append(dialog.message)
        dialog.dismiss()
    page.on("dialog", reject_transfer)
    assert page.evaluate("log => ploofy.loadLog(log, {label:'Blocked storage test'})", log) is False
    page.wait_for_timeout(1000)
    assert page.url == URL and dialogs and "Could not transfer this log" in dialogs[0], (page.url, dialogs)
    assert not errors and not external, (errors, external)
    browser.close()

    # Reduced motion skips the intro.
    browser = pw.chromium.launch(executable_path=pw.chromium.executable_path, args=["--enable-unsafe-swiftshader"])
    page = browser.new_page(viewport={"width": 1280, "height": 800}, reduced_motion="reduce")
    page.route("**/*", restrict)
    page.goto(URL)
    page.wait_for_url(URL + "workspace.html", timeout=5000)
    assert not errors and not external, (errors, external)
    browser.close()
print("Intro checks: chapter hand-off, Skip intro, backend hook hand-off and reduced motion passed; local requests only.")
