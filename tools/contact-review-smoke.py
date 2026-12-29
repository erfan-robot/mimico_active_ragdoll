"""Optional RAG-25 rendered-browser check. Build first: deno task build:web.
Run from the root with Python Playwright and --browser /path/to/chromium.
Uses only the local static export; no upload, external network or runtime dependency.
"""
import argparse
import functools
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import threading
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("--browser")
parser.add_argument("--screenshot-dir", type=Path)
args = parser.parse_args()
root = Path("dist/web").resolve()
assert (root / "replay.html").is_file()
server = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(SimpleHTTPRequestHandler, directory=root))
threading.Thread(target=server.serve_forever, daemon=True).start()
origin = f"http://127.0.0.1:{server.server_port}"
errors, external, failures = [], [], []
try:
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=args.browser, args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
        context = browser.new_context(viewport={"width":1280,"height":920})
        def route_request(route):
            if route.request.url.startswith((origin+"/", "data:", "blob:")):
                route.continue_()
            else:
                external.append(route.request.url)
                route.abort()
        context.route("**/*", route_request)
        page = context.new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("requestfailed", lambda r: failures.append(r.url))
        page.on("response", lambda r: failures.append(f"{r.status} {r.url}") if r.status >= 400 else None)
        page.goto(origin+"/replay.html", wait_until="domcontentloaded")
        page.locator("#status").filter(has_text="Havok bereit").wait_for(timeout=90000)
        def seek(n):
            page.locator("#tick").evaluate("(e,n)=>{e.value=String(n);e.dispatchEvent(new Event('change',{bubbles:true}))}", n)
            page.wait_for_function("n=>document.querySelector('#clock').textContent===n+' Physiktakte'", arg=n)
        def sample():
            output = {key:page.locator("#"+key).inner_text() for key in ("clock","cueInfo","contactInfo","diagnosticA","diagnosticB")}
            assert all("NaN" not in value and "Infinity" not in value for value in output.values())
            assert "Havok bereit" in page.locator("#status").inner_text()
            return output
        def screenshot(name):
            if args.screenshot_dir:
                args.screenshot_dir.mkdir(parents=True, exist_ok=True)
                page.locator("#canvas").screenshot(path=args.screenshot_dir / (name+".png"))
        results = []
        for fixture, ticks, cues, contact in (("sparring",240,2,True),("recovery",120,1,True),("separated",180,0,False)):
            page.locator("#fixture").select_option(fixture)
            for run in range(2):
                page.locator("#reset").click()
                assert page.locator("#clock").inner_text()=="0 Physiktakte"
                if fixture == "recovery":
                    seek(60)
                    mid = sample()
                    assert mid["cueInfo"].startswith("1 / 1") and "torso" in mid["diagnosticB"]
                    if run == 0: screenshot("recovery-mid")
                seek(ticks)
                result = sample()
                assert result["cueInfo"].startswith(f"{cues} / {cues}")
                assert (int(result["contactInfo"].split()[0]) > 0) == contact
                results.append({"fixture":fixture,"run":run+1,**result})
                if run == 0: screenshot(fixture+"-end")
        page.locator("#fixture").select_option("sparring")
        seek(145)
        for profile in ("grounded","playful","softArms"):
            page.locator("#replayProfile").select_option(profile)
            page.locator("#peerContact").uncheck()
            assert sample()["contactInfo"].startswith("0 ·")
            page.locator("#peerContact").check()
            assert int(sample()["contactInfo"].split()[0]) > 0
            assert page.locator("#tick").input_value()=="145"
            screenshot("profile-"+profile)
        page.locator("#sourceView").check()
        page.locator("#wristView").check()
        page.locator("#step").click()
        assert page.locator("#clock").inner_text()=="146 Physiktakte"
        screenshot("overlays")
        page.goto(origin+"/duet.html", wait_until="domcontentloaded")
        page.locator("#status").filter(has_text="Havok bereit").wait_for(timeout=90000)
        assert page.locator("#preset").input_value()=="interaction"
        page.locator("#preset").select_option("onhit")
        page.locator("#hitActor").select_option("B")
        page.locator("#triggerHit").click()
        assert "Treffer an B" in page.locator("#hitMessage").inner_text()
        screenshot("fight-onhit")
        page.locator("#reset").click()
        page.locator("#preset").select_option("interaction")
        screenshot("fight-reset")
        assert not errors and not external and not failures, (errors,external,failures)
        print(json.dumps({"browser":browser.version,"fixtures":results,"profiles":["grounded","playful","softArms"],"contactToggle":True,"overlaysAndStep":True,"fightManualOnHitBAndReset":True,"external":0,"errors":0},ensure_ascii=False))
        browser.close()
finally:
    server.shutdown()
    server.server_close()
