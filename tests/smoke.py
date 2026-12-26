"""Playwright preview smoke. Uses an empty Supabase config and never writes live data.

Run: python3 -m pip install playwright && python3 -m playwright install chromium
     python3 tests/smoke.py
Set DRAFTLY_TEST_URL to use an already running local static server.
"""
import os
import subprocess
import time
from pathlib import Path
from urllib.request import urlopen
from playwright.sync_api import expect, sync_playwright

ROOT=Path(__file__).resolve().parents[1]
BASE=os.getenv("DRAFTLY_TEST_URL","http://127.0.0.1:4173/")
SERVER=None
if not os.getenv("DRAFTLY_TEST_URL"):
    SERVER=subprocess.Popen(["node","server.mjs"],cwd=ROOT,env={**os.environ,"PORT":"4173"},stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    for _ in range(100):
        try:
            with urlopen(BASE,timeout=1): break
        except Exception:
            if SERVER.poll() is not None: raise RuntimeError("Local Draftly server exited before startup")
            time.sleep(.1)
    else: raise RuntimeError("Local Draftly server did not start")

try:
    with sync_playwright() as p:
        launch={"headless":True}
        if os.getenv("CHROMIUM_PATH"): launch["executable_path"]=os.environ["CHROMIUM_PATH"]
        browser=p.chromium.launch(**launch)
        page=browser.new_page(viewport={"width":1440,"height":1000})
        errors=[]
        page.on("pageerror",lambda err:errors.append(str(err)))
        page.on("console",lambda msg:errors.append(msg.text) if msg.type=="error" else None)
        # The committed config targets a real project. Replace it only inside this
        # browser context so tests stay in preview mode and make no Supabase writes.
        page.route("**/config.js",lambda route:route.fulfill(status=200,content_type="text/javascript",body="window.DRAFTLY_CONFIG = {};"))

        page.goto(BASE)
        page.get_by_role("heading",name="Ideas deserve to be heard.").wait_for()
        expect(page.locator(".story-card")).to_have_count(4)
        page.get_by_role("link",name="Explore stories",exact=True).click()
        page.get_by_role("heading",name="Explore stories").wait_for()
        page.locator(".topicbar").first.get_by_role("link",name="Technology",exact=True).click()
        page.get_by_role("link",name="What building things teaches us",exact=True).first.wait_for()
        expect(page.locator(".story-card")).to_have_count(1)
        page.locator(".story-title").first.click()
        page.get_by_role("heading",name="What building things teaches us").wait_for()
        assert page.title()=="What building things teaches us · Draftly"
        assert page.locator("meta[property='og:title']").get_attribute("content")=="What building things teaches us · Draftly"
        assert page.locator(".prose").get_by_role("heading",name="Start small").is_visible()
        page.get_by_role("button",name="Toggle appearance").click()
        assert page.locator("html").get_attribute("data-theme")=="dark"
        page.get_by_role("button",name="Toggle appearance").click()
        page.locator("#header-search input").fill("design")
        page.locator("#header-search input").press("Enter")
        page.get_by_role("heading",name="Search Draftly").wait_for()
        expect(page.locator(".story-card")).to_have_count(1)
        page.goto(BASE+"#/signin")
        page.get_by_role("heading",name="Welcome back.").wait_for()
        assert page.locator("#auth-form button").is_disabled()
        page.goto(BASE+"#/profile?id=demo-maya")
        page.get_by_role("heading",name="Maya Chen").wait_for()
        page.goto(BASE+"#/dashboard")
        page.get_by_role("heading",name="My stories").wait_for()
        page.goto(BASE+"#/editor")
        page.get_by_role("heading",name="Start writing").wait_for()
        assert page.get_by_role("link",name="Connect Supabase").is_visible()
        page.goto(BASE+"#/unknown-route")
        page.get_by_role("heading",name="Page not found").wait_for()
        page.set_viewport_size({"width":390,"height":844});page.goto(BASE)
        page.get_by_role("link",name="Search").click();page.get_by_role("heading",name="Search Draftly").wait_for()
        page.goto(BASE);page.get_by_role("link",name="Following").click();page.get_by_role("heading",name="Following").wait_for()

        for width in (320,360,375,390,430,768,1024,1440,1920):
            page.set_viewport_size({"width":width,"height":900})
            for path,heading in (("","Ideas deserve to be heard."),("#/discover","Explore stories"),("#/article?id=demo-2","What building things teaches us"),("#/signin","Welcome back."),("#/signup","Join Draftly"),("#/profile?id=demo-maya","Maya Chen"),("#/dashboard","My stories"),("#/editor","Start writing"),("#/search","Search Draftly"),("#/notifications","Notifications"),("#/bookmarks","Reading list")):
                page.goto(BASE+path)
                page.get_by_role("heading",name=heading).wait_for()
                actual=page.evaluate("document.documentElement.scrollWidth")
                if actual>width:
                    overflowing=page.evaluate("""() => [...document.querySelectorAll('*')].map(element => {const rect=element.getBoundingClientRect();return {tag:element.tagName,className:String(element.className),left:Math.round(rect.left),right:Math.round(rect.right),width:Math.round(rect.width),scrollWidth:element.scrollWidth,overflowX:getComputedStyle(element).overflowX}}).filter(item => item.right>innerWidth+1 || item.left < -1)""")
                    # A chip may extend outside the viewport inside the intentionally
                    # scrollable topic rail. Keep those descendants visible in the
                    # diagnostics while identifying actual page-level overflow.
                    page_overflow=[item for item in overflowing if not item["className"] or "chip" not in item["className"]]
                    assert actual<=width,f"Horizontal overflow on {path or 'home'} at {width}px: {actual}px; overflowing elements: {page_overflow}"

        artifacts=ROOT/"test-results";artifacts.mkdir(exist_ok=True)
        page.set_viewport_size({"width":1440,"height":1000});page.goto(BASE);page.get_by_role("heading",name="Ideas deserve to be heard.").wait_for()
        page.screenshot(path=str(artifacts/"desktop.png"),full_page=True)
        page.set_viewport_size({"width":390,"height":844});page.goto(BASE);page.get_by_role("heading",name="Ideas deserve to be heard.").wait_for()
        page.screenshot(path=str(artifacts/"mobile.png"),full_page=True)
        assert not errors,errors
        browser.close()
    print("Preview browser checks passed at all nine viewport widths. Live draft persistence is not tested without an isolated Supabase project.")
finally:
    if SERVER:
        SERVER.terminate()
        try: SERVER.wait(timeout=5)
        except subprocess.TimeoutExpired: SERVER.kill()
