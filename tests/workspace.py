"""Local end-to-end checks for the primary workspace. Set PLOOFY_PORT to match server.js."""
from pathlib import Path
from subprocess import check_output
import os
from playwright.sync_api import sync_playwright, expect

URL = "http://127.0.0.1:" + os.environ.get("PLOOFY_PORT", "4173") + "/"
errors, external = [], []


def restrict(route):
    if route.request.url.startswith(URL):
        route.continue_()
    else:
        external.append(route.request.url)
        route.abort()


def download(page, action):
    with page.expect_download(timeout=30000) as pending:
        action()
    assert pending.value.suggested_filename == "ploofy-drive-report.txt"
    return Path(pending.value.path()).read_text(encoding="utf-8")


def ready(page):
    page.goto(URL+"workspace.html")
    expect(page.locator("#title")).to_have_text("Possible motor stall", timeout=30000)
    expect(page.locator("#iso")).to_be_enabled(timeout=30000)
    expect(page.locator("#scene canvas")).to_be_visible()


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=pw.chromium.executable_path,
                                  args=["--enable-unsafe-swiftshader"])
    page = browser.new_page(viewport={"width":1440,"height":900},device_scale_factor=1,reduced_motion="reduce")
    page.on("pageerror",lambda error:errors.append(str(error)))
    page.route("**/*",restrict)
    ready(page)
    get=page.locator
    expect(get("#ex")).to_have_text("6.95 m")
    expect(get("#ob")).to_have_text("4.85 m")
    expect(get("#confirmed")).to_have_text("6.6 s")
    expect(get("#position-gap")).to_have_text("+2.10 m")
    # Actual reports, including content equality to the offline CLI.
    stall=check_output(["node","report.js","samples/motor-stall.json"],text=True)
    assert download(page,lambda:get("#save-report").click())==stall
    screenshot_dir=os.environ.get("PLOOFY_SCREENSHOTS")
    if screenshot_dir:
        out=Path(screenshot_dir);out.mkdir(exist_ok=True)
        get("h1").click()
        page.wait_for_timeout(350)
        page.screenshot(path=str(out/"Ploofy-after-1440.png"))
    get("#top").click()
    expect(get("#top")).to_have_attribute("aria-pressed","true")
    get("#iso").click()
    expect(get("#iso")).to_have_attribute("aria-pressed","true")
    get("#events button").first.click()
    expect(get("#seek")).to_have_value("60")
    get("#seek").press("ArrowRight")
    expect(get("#seek")).to_have_value("61")
    get("#reset").click()
    expect(get("#seek")).to_have_value("0")
    get("#speed").select_option("2")
    get("#play").click()
    expect(get("#seek")).not_to_have_value("0",timeout=15000)
    get("#play").click()
    expect(get("#play")).to_have_attribute("aria-label","Play")
    get("#chart").click(position={"x":34,"y":35})
    expect(get("#seek")).to_have_value("0")
    get('[data-run="normal"]').click()
    expect(get("#title")).to_have_text("No alerts detected")
    get('[data-run="missing-encoder"]').click()
    expect(get("#title")).to_have_text("Missing encoder data")
    expect(get("#ob")).to_have_text("Unknown")
    expect(get("#v")).to_have_text("Missing")
    get("#file").set_input_files("samples/motor-stall.json")
    expect(get("#run-title")).to_have_text("motor-stall.json")
    get("#file").set_input_files({"name":"bad.json","mimeType":"application/json","buffer":b"{}"})
    expect(get("#error")).to_contain_text("Cannot load")
    assert download(page,lambda:get("#save-report").click())==stall
    # Native simulator actually generates a new log at the selected onset/duration.
    get("#fault").select_option("missing-encoder");get("#fault-start").select_option("3");get("#fault-length").select_option("2")
    get("#sim-form button").click()
    expect(get("#title")).to_have_text("Missing encoder data")
    expect(get("#onset")).to_have_text("3.0 s")
    expect(get("#offset")).to_have_text("4.9 s")
    get("#play").click()
    get("#reset").click()
    # External events must remain those supplied, not a second built-in analysis.
    page.evaluate("""async () => {
      const log=await (await fetch('./samples/motor-stall.json')).json()
      const {analyze}=await import('./src/analyze.js')
      const result=analyze(log);result.events=[]
      ploofy.loadLog(log,{result,label:'External result test'})
    }""")
    expect(get("#badge")).to_have_text("0 alerts")
    expect(get("#title")).to_have_text("No alerts reported")
    text=download(page,lambda:get("#save-report").click())
    assert "External result" in text and "Alert windows: 0" in text
    get("h1").click();assert "External result" in download(page,lambda:page.keyboard.press("r"))
    get('[data-run="motor-stall"]').click()
    get("#speed").select_option("1")
    get("#fault").select_option("motor-stall");get("#fault-start").select_option("6");get("#fault-length").select_option("4")
    expect(get("#title")).to_have_text("Possible motor stall")
    for width in (320,390,768,1280,1440):
        page.set_viewport_size({"width":width,"height":900 if width>=768 else 844})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"),width
        assert get("#chart").bounding_box()["width"]>180
        if width==390 and screenshot_dir:
            get("h1").click()
            page.wait_for_timeout(350)
            page.screenshot(path=str(out/"Ploofy-after-mobile.png"))
            page.screenshot(path=str(out/"Ploofy-after-mobile-full.png"),full_page=True)
    # Existing immersive view and classic route remain available.
    get('a[href="film.html"]').click()
    page.wait_for_url(URL+"film.html")
    expect(get("#world")).to_be_visible()
    get("#workspace-link").click()
    page.wait_for_url(URL+"workspace.html")
    get('a[href="classic.html"]').click()
    page.wait_for_url(URL+"classic.html")
    expect(get("#title")).to_have_text("Possible motor stall",timeout=30000)
    get("a.brand").click()
    # The home page is the 3D intro; with reduced motion it goes straight to the workstation.
    page.wait_for_url(URL+"workspace.html")
    expect(get("#title")).to_have_text("Possible motor stall",timeout=30000)
    assert not errors and not external,(errors,external)
    browser.close()

    browser=pw.chromium.launch(executable_path=pw.chromium.executable_path,args=["--disable-webgl"])
    page=browser.new_page()
    page.route("**/*",restrict)
    page.on("pageerror",lambda error:errors.append(str(error)))
    # Without WebGL the intro is skipped and the workstation opens with its 2D view.
    page.goto(URL)
    page.wait_for_url(URL+"workspace.html")
    expect(page.locator("#fallback-track")).to_be_visible()
    expect(page.locator("#title")).to_have_text("Possible motor stall",timeout=30000)
    expect(page.locator("#iso")).to_be_disabled()
    assert download(page,lambda:page.locator("#save-report").click())==stall
    assert not errors and not external,(errors,external)
    browser.close()
print("Workspace end-to-end: 3D and 2D fallback, reports, actual imports, replay, plot scrub, camera, simulator, external output and 5 viewport widths passed; local requests only.")
