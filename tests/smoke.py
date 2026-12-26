"""Optional browser smoke: python -m pip install playwright; playwright install chromium.
Run the local server first. Set DRAFTLY_TEST_URL and CHROMIUM_PATH if needed."""
import os
from playwright.sync_api import sync_playwright
ROOT=os.getenv("DRAFTLY_TEST_URL","http://localhost:3000")
with sync_playwright() as p:
    launch={"headless":True}
    if os.getenv("CHROMIUM_PATH"): launch["executable_path"]=os.environ["CHROMIUM_PATH"]
    browser=p.chromium.launch(**launch)
    page=browser.new_page(viewport={"width":1440,"height":1000})
    errors=[]
    page.on("pageerror",lambda err:errors.append(str(err)))
    page.goto(ROOT)
    page.get_by_role("heading",name="Ideas deserve to be heard.").wait_for()
    assert page.locator(".story-card").count()==4
    page.get_by_role("link",name="Explore stories",exact=True).click()
    page.get_by_role("heading",name="Explore stories").wait_for()
    page.locator(".topicbar").first.get_by_role("link",name="Technology",exact=True).click()
    page.get_by_role("link",name="What building things teaches us",exact=True).first.wait_for()
    assert page.locator(".story-card").count()==1
    page.locator(".story-title").first.click()
    page.get_by_role("heading",name="What building things teaches us").wait_for()
    assert page.locator(".prose").get_by_role("heading",name="Start small").is_visible()
    page.get_by_role("button",name="Toggle appearance").click()
    assert page.locator("html").get_attribute("data-theme")=="dark"
    page.get_by_role("button",name="Toggle appearance").click()
    page.locator("#header-search input").fill("design")
    page.locator("#header-search input").press("Enter")
    page.get_by_role("heading",name="Search Draftly").wait_for()
    assert page.locator(".story-card").count()>=1
    page.get_by_role("link",name="Sign in",exact=True).first.click()
    page.get_by_role("heading",name="Welcome back.").wait_for()
    assert page.locator("#auth-form button").is_disabled()
    page.get_by_role("link",name="Setup guide").click()
    page.get_by_role("heading",name="Connect your workspace").wait_for()
    page.get_by_role("link",name="My stories",exact=True).count()
    page.goto(ROOT+"#/editor")
    page.get_by_role("heading",name="Start writing").wait_for()
    assert page.get_by_role("link",name="Connect Supabase").is_visible()
    page.goto(ROOT)
    page.get_by_role("heading",name="Ideas deserve to be heard.").wait_for()
    if os.getenv("DRAFTLY_SCREENSHOT"): page.screenshot(path=os.environ["DRAFTLY_SCREENSHOT"],full_page=True)
    for width in (320,375,390,430,768,1024,1440,1920):
        page.set_viewport_size({"width":width,"height":900})
        for path in ("", "#/discover", "#/article?id=demo-2"):
            page.goto(ROOT+path)
            page.wait_for_load_state("domcontentloaded")
            if path == "":
                page.get_by_role("heading",name="Ideas deserve to be heard.").wait_for()
            elif path == "#/discover":
                page.get_by_role("heading",name="Explore stories").wait_for()
            else:
                page.get_by_role("heading",name="What building things teaches us").wait_for()
            actual=page.evaluate("document.documentElement.scrollWidth")
            assert actual <= width, f"Horizontal overflow at {width}px on {path or 'home'}: {actual}px"
    if os.getenv("DRAFTLY_MOBILE_SCREENSHOT"):
        page.set_viewport_size({"width":390,"height":844})
        page.goto(ROOT)
        page.get_by_role("heading",name="Ideas deserve to be heard.").wait_for()
        page.screenshot(path=os.environ["DRAFTLY_MOBILE_SCREENSHOT"],full_page=True)
    assert not errors, errors
    browser.close()
print("Browser preview smoke checks passed (desktop and mobile).")
