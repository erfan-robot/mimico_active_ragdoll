"""Optional actual Chromium smoke against deno task build:web.
Requires Python Playwright (tested 1.62); no additional runtime dependency.
Run from the repo root, with --browser /path/to/chrome-headless-shell.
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
parser.add_argument("--screenshot")
args = parser.parse_args()
root = Path("dist/web").resolve()
assert (root / "replay.html").is_file()
server = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(SimpleHTTPRequestHandler, directory=root))
threading.Thread(target=server.serve_forever, daemon=True).start()
origin = f"http://127.0.0.1:{server.server_port}"
external, errors, bad, requests = [], [], [], []
try:
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=args.browser, args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"])
        context = browser.new_context(viewport={"width":1280,"height":920})
        def route_request(route):
            url=route.request.url
            if url.startswith(origin + "/"):
                route.continue_()
            elif url.startswith(("data:","blob:")):
                route.continue_()
            else:
                external.append(url)
                route.abort()
        context.route("**/*",route_request)
        page = context.new_page()
        page.on("pageerror", lambda e:errors.append(str(e)))
        page.on("requestfailed", lambda req:bad.append(req.url))
        page.on("response", lambda r:bad.append(f"{r.status} {r.url}") if r.status>=400 else requests.append(r.url))
        page.goto(origin+"/replay.html",wait_until="domcontentloaded")
        page.locator("#status").filter(has_text="Havok bereit").wait_for(timeout=90000)
        page.wait_for_load_state("networkidle")
        initial_requests=len(requests)
        file=page.locator("#replayFile"); actor=page.locator("#poseActor")
        tick=page.locator("#tick"); fixture=page.locator("#fixture")
        def seek(n):
            tick.evaluate("(e,n)=>{e.value=String(n);e.dispatchEvent(new Event('change',{bubbles:true}));}", n)
            page.wait_for_function("(n)=>document.querySelector('#clock').textContent===n+' Physiktakte'",arg=n)
        def upload(path):
            file.set_input_files(path)
        def reject(payload, label):
            before=fixture.input_value(),tick.input_value(),page.locator("#clock").inner_text()
            file.set_input_files(payload)
            page.locator("#importInfo").filter(has_text="Import abgelehnt").wait_for(timeout=10000)
            assert before==(fixture.input_value(),tick.input_value(),page.locator("#clock").inner_text()),label
        def glove_meshes():
            return page.evaluate("BABYLON.EngineStore.LastCreatedScene.meshes.filter(m=>m.name.includes(' padded ')).map(m=>({name:m.name,enabled:m.isEnabled(),parent:m.parent.name}))")
        assert page.locator("#replayGloves").is_checked()
        gloves=glove_meshes()
        assert len(gloves)==4 and all(g["enabled"] and "boxing glove" in g["parent"] for g in gloves)
        seek(240)
        page.locator("#replayGloves").uncheck()
        assert tick.input_value()=="240" and not glove_meshes()
        baseline=page.locator("#contactInfo").inner_text()
        assert int(baseline.split()[0])>0
        page.locator("#replayProfile").select_option("playful")
        assert tick.input_value()=="240"
        page.locator("#wristView").check();page.locator("#sourceView").check()
        assert "Havok" in page.locator("#diagnosticA").inner_text()
        page.locator("#peerContact").uncheck()
        assert page.locator("#contactInfo").inner_text().startswith("0 ·")
        assert tick.input_value()=="240"
        page.locator("#replayProfile").select_option("softArms")
        assert tick.input_value()=="240"
        page.locator("#replayProfile").select_option("grounded")
        page.locator("#peerContact").check()
        assert int(page.locator("#contactInfo").inner_text().split()[0])>0
        page.locator("#replayGloves").check()
        assert tick.input_value()=="240" and len(glove_meshes())==4
        page.locator("#skinView").uncheck()
        assert all(not g["enabled"] for g in glove_meshes())
        page.locator("#skinView").check()
        assert all(g["enabled"] for g in glove_meshes())
        seek(13)
        page.locator("#replaySpeed").select_option(".25")
        page.locator("#step").click()
        assert tick.input_value()=="14"
        page.locator("#replaySpeed").select_option("1")
        seek(13)
        reject("examples/walk.replay.json","unassigned")
        reject({"name":"bad.json","mimeType":"application/json","buffer":b"{broken"},"malformed")
        reject({"name":"big.json","mimeType":"application/json","buffer":b"x"*(12*1024*1024+1)},"oversized")
        data=json.loads(Path("examples/interaction/sparring.json").read_text())
        data["cues"].append(data["cues"][0])
        reject({"name":"duplicate.json","mimeType":"application/json","buffer":json.dumps(data).encode()},"duplicate cue")
        malicious=json.loads(Path("examples/interaction/recovery.json").read_text())
        malicious["url"]="https://invalid.example/do-not-fetch"
        reject({"name":"url.json","mimeType":"application/json","buffer":json.dumps(malicious).encode()},"external URL")
        upload("examples/interaction/recovery.json")
        page.locator("#importInfo").filter(has_text="Szenario importiert").wait_for()
        assert tick.get_attribute("max")=="120" and fixture.input_value()=="local"
        seek(60)
        # Real pose imports independently tagged for A and B.
        for who in ("A","B"):
            actor.select_option(who)
            upload("examples/walk.replay.json")
            page.locator("#importInfo").filter(has_text=f"Pose importiert · Actor {who}").wait_for()
            assert tick.get_attribute("max")=="63" and tick.input_value()=="0"
            seek(33)
            reject({"name":"wrong.json","mimeType":"application/json","buffer":json.dumps({"format":"scriptfighter.pose-replay/v1","tickRate":60,"joints":[],"frames":[]}).encode()},"wrong rig")
            page.locator("#step").click()
            page.wait_for_function("document.querySelector('#tick').value==='34'")
            page.locator("#replaySpeed").select_option(".25")
            page.locator("#play").click()
            page.wait_for_function("Number(document.querySelector('#tick').value)>34")
            # Pause only if still running; a slow automation client may
            # reach the end before the second command. Never restart it.
            page.locator("#play").evaluate("(e)=>{if(e.textContent.includes('Pause'))e.click()}")
            assert page.locator("#play").inner_text()=="▶ Abspielen"
            page.locator("#replaySpeed").select_option("1")
            seek(63);seek(12)
            page.locator("#reset").click()
            assert tick.input_value()=="0" and page.locator("#clock").inner_text()=="0 Physiktakte"
            seek(33)
        # A stale async file completion must not replace a user's new fixture.
        page.evaluate("""() => {const old=File.prototype.text;File.prototype.text=async function(){if(this.name==='slow.json')await new Promise(r=>setTimeout(r,500));return old.call(this)}}""")
        file.set_input_files({"name":"slow.json","mimeType":"application/json","buffer":Path("examples/walk.replay.json").read_bytes()})
        fixture.select_option("separated")
        page.wait_for_timeout(800)
        assert fixture.input_value()=="separated" and tick.get_attribute("max")=="180"
        actor.select_option("B");upload("examples/walk.replay.json")
        page.locator("#importInfo").filter(has_text="Pose importiert · Actor B").wait_for()
        seek(33)
        page.locator("#sourceView").check()
        if args.screenshot:page.screenshot(path=args.screenshot)
        assert not external and not bad and not errors,(external,bad,errors)
        assert len(requests)==initial_requests,(initial_requests,len(requests))
        print(json.dumps({"interactionTicks":120,"poseTicks":63,"assignments":["A","B"],"rejected":["unassigned","malformed","oversized","duplicate cue","wrong rig","external URL"],"staleImportIgnored":True,"requests":len(requests),"importRequests":len(requests)-initial_requests,"external":0,"errors":0}))
        browser.close()
finally:
    server.shutdown()
    server.server_close()
