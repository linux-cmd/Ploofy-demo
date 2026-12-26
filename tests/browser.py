"""Optional browser smoke test. Start node server.js in another terminal first.

Checks the 3D film (index.html) and the classic dashboard (classic.html), which is also the
fallback when WebGL is unavailable. All requests must stay on localhost."""
import os
from pathlib import Path
from subprocess import check_output
from playwright.sync_api import sync_playwright, expect

URL = "http://127.0.0.1:" + os.environ.get("PLOOFY_PORT", "4173") + "/"
errors = []
external = []


def wait(page, expr, timeout=30000):
    """Poll a JS expression. The page's CSP blocks wait_for_function's string evaluation."""
    for _ in range(timeout // 100):
        if errors:
            raise AssertionError('Browser errors: ' + '; '.join(errors))
        if page.evaluate(expr):
            return
        page.wait_for_timeout(100)
    raise AssertionError("Timed out waiting for " + expr)


def local_only(route):
    if route.request.url.startswith(URL):
        route.continue_()
    else:
        external.append(route.request.url)
        route.abort()


def download(page, action):
    with page.expect_download(timeout=30000) as pending:
        action()
    file = pending.value
    assert file.suggested_filename == "ploofy-drive-report.txt"
    return Path(file.path()).read_text(encoding="utf-8")


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=pw.chromium.executable_path, args=["--enable-unsafe-swiftshader"])
    page = browser.new_page()
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.route("**/*", local_only)

    # The film: its original canvas and a native workspace exit.
    page.goto(URL + "film.html")
    wait(page, "!!window.ploofy")
    visible = page.evaluate("""[...document.body.querySelectorAll('*')].filter(e => {
        const r = e.getBoundingClientRect(), s = getComputedStyle(e)
        return r.width > 2 && r.height > 2 && s.visibility !== 'hidden' && s.display !== 'none'
    }).map(e => e.id || e.tagName)""")
    assert visible == ["workspace-link", "world"], visible
    assert page.evaluate("ploofy.act") == 0
    page.evaluate("ploofy.goAct(2)")
    expect(page.locator("#live")).to_contain_text("Catch a stall")
    page.keyboard.press("ArrowRight")
    assert page.evaluate("ploofy.act") == 3
    page.evaluate("ploofy.goAct(4)")
    # Click a 3D button, the Missing encoder run on the deck, once the camera has arrived.
    for _ in range(20):
        page.wait_for_timeout(1000)
        target = next(b for b in page.evaluate("ploofy.buttons()") if b["label"] == "Missing encoder")
        page.mouse.click(target["x"], target["y"])
        page.wait_for_timeout(500)
        if page.evaluate("ploofy.state.run === 'missing-encoder'"):
            break
    wait(page, "ploofy.state.run === 'missing-encoder'")
    assert page.evaluate("ploofy.filmPaused")
    page.keyboard.press("2")
    wait(page, "ploofy.state.run === 'motor-stall'")
    page.keyboard.press("l")
    page.set_input_files("#file", {"name": "bad.json", "mimeType": "application/json", "buffer": b"{}"})
    expect(page.locator("#live")).to_contain_text("Cannot load")
    page.set_input_files("#file", "samples/normal.json")
    expect(page.locator("#live")).to_contain_text("normal.json")
    normal_report = check_output(["node", "report.js", "samples/normal.json"], text=True)
    assert download(page, lambda: page.keyboard.press("r")) == normal_report
    # An external analysis of the stall sample may report no events. The report must match the screen.
    page.evaluate("""async () => {
      const log = await (await fetch('./samples/motor-stall.json')).json();
      const {analyze} = await import('./src/analyze.js');
      const result = analyze(log); result.events = [];
      ploofy.loadLog(log, {result});
    }""")
    target = next(b for b in page.evaluate("ploofy.buttons()") if b["label"] == "Save report")
    external_report = download(page, lambda: page.mouse.click(target["x"], target["y"]))
    assert "External result" in external_report and "Alert windows: 0" in external_report
    for width in (320, 390, 768, 1280):
        page.set_viewport_size({"width": width, "height": 840})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")

    # Classic dashboard.
    page.set_viewport_size({"width": 1280, "height": 840})
    page.goto(URL + "classic.html")
    get = page.locator
    expect(get("#title")).to_have_text("Possible motor stall")
    expect(get("#detail")).to_contain_text("600 ms")
    expect(get("#ob")).to_have_text("4.85 m")
    expect(get("#target")).to_have_text("1.00 m/s")
    get("#events button").click()
    expect(get("#seek")).to_have_value("60")
    get("#seek").press("ArrowRight")
    expect(get("#seek")).to_have_value("61")
    get("#reset").click()
    expect(get("#seek")).to_have_value("0")
    get("#speed").select_option("2")
    get("#play").click()
    expect(get("#seek")).not_to_have_value("0")
    get("#play").click()
    expect(get("#play")).to_have_attribute("aria-label", "Play")
    get("#chart").click(position={"x": 32, "y": 35})
    expect(get("#seek")).to_have_value("0")
    get('[data-run="normal"]').click()
    expect(get("#title")).to_have_text("No alerts detected")
    get('[data-run="missing-encoder"]').click()
    expect(get("#title")).to_have_text("Missing encoder data")
    expect(get("#detail")).to_contain_text("400 ms")
    get("#seek").press("End")
    expect(get("#ob")).to_have_text("Unknown")
    expect(get("#v")).to_have_text("0.00")
    for width in (320, 390, 768, 1280):
        page.set_viewport_size({"width": width, "height": 840})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert get("#chart").bounding_box()["width"] > 180
    get("#file").set_input_files("samples/motor-stall.json")
    expect(get("#source")).to_contain_text("Simulated · motor-stall.json")
    get("#file").set_input_files({"name": "bad.json", "mimeType": "application/json", "buffer": b"{}"})
    expect(get("#error")).to_contain_text("Cannot load")
    expect(get("#title")).to_have_text("Possible motor stall")
    stall_report = check_output(["node", "report.js", "samples/motor-stall.json"], text=True)
    assert download(page, lambda: get("#save-report").click()) == stall_report
    assert not errors and not external, (errors, external)
    browser.close()
    print("Browser checks passed with localhost only.")
