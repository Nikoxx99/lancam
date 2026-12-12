"""Check the published guides offline, including links used in AI answers."""

import json
import re
from html.parser import HTMLParser
from urllib.parse import unquote, urljoin, urlsplit
from xml.etree import ElementTree

from build import (
    APP_STORE,
    APP_VERSION,
    BASE,
    COPY,
    INSTALLER,
    ISSUES,
    OUT,
    PLUGIN_VERSION,
    REPO,
    ROOT,
    ZIP,
)


class Page(HTMLParser):
    def __init__(self, source):
        super().__init__()
        self.ids = set()
        self.links = []
        self.badges = []
        self.href = None
        self.alternates = {}
        self.footer_links = []
        self.in_footer = False
        self.switches = []
        self.canonical = []
        self.feed(source)

    def handle_starttag(self, tag, attrs):
        data = dict(attrs)
        if "id" in data:
            assert data["id"] not in self.ids, data["id"]
            self.ids.add(data["id"])
        if tag == "link" and data.get("rel") == "alternate":
            self.alternates[data["hreflang"]] = data["href"]
        if tag == "link" and data.get("rel") == "canonical":
            self.canonical.append(data["href"])
        if tag == "footer":
            self.in_footer = True
        if tag == "a":
            self.href = data.get("href")
        if tag == "img" and data.get("src") == "app-store.svg":
            self.badges.append((self.href, data["alt"]))
        if tag == "a" and self.in_footer:
            self.footer_links.append(data["href"])
        if tag == "a" and "hreflang" in data:
            self.switches.append((data["hreflang"], data["href"]))
        for key in ("href", "src"):
            if key in data:
                self.links.append(data[key])

    def handle_endtag(self, tag):
        if tag == "a":
            self.href = None
        if tag == "footer":
            self.in_footer = False


def read(path):
    return path.read_text(encoding="utf-8")


def check():
    assert json.loads(read(ROOT / "app/app.json"))["expo"]["version"] == APP_VERSION
    assert f"project(lancam VERSION {PLUGIN_VERSION} " in read(
        ROOT / "obs-plugin/CMakeLists.txt"
    )
    routes = ("", "privacy/", "support/")
    urls = {
        BASE + c["path"] + route: (lang, route)
        for lang, c in COPY.items()
        for route in routes
    }
    sitemap = ElementTree.parse(OUT / "sitemap.xml").findall("{*}url")
    entries = {entry.findtext("{*}loc"): entry for entry in sitemap}
    assert len(sitemap) == len(urls) and entries.keys() == urls.keys()
    pages = {}
    links = set()
    for url, (lang, route) in urls.items():
        c = COPY[lang]
        home = BASE + c["path"]
        source = read(OUT / c["path"] / route / "index.html")
        page = pages[url] = Page(source)
        assert f'<html lang="{lang}">' in source
        alternates = {
            "en": BASE + route,
            "es": BASE + "es/" + route,
            "x-default": BASE + route,
        }
        assert page.canonical == [url] and page.alternates == alternates, url
        assert {
            link.attrib["hreflang"]: link.attrib["href"]
            for link in entries[url].findall("{http://www.w3.org/1999/xhtml}link")
            if link.attrib.get("rel") == "alternate"
        } == alternates, url
        other = "es" if lang == "en" else "en"
        assert [(code, urljoin(url, href)) for code, href in page.switches] == [
            (other, alternates[other]),
            (other, alternates[other]),
        ], url
        assert {home + "privacy/", home + "support/"}.issubset(
            urljoin(url, link) for link in page.footer_links
        ), url
        links.update(urljoin(url, link) for link in page.links)
        graph = json.loads(
            source.split('<script type="application/ld+json">')[1].split("</script>")[0]
        )["@graph"]
        webpage = next(item for item in graph if item.get("@id") == url)
        assert webpage["url"] == url and webpage["inLanguage"] == lang
        content = c[route] if route else c
        assert webpage["name"] == content["title"]
        assert webpage["description"] == content["description"]
        if route:
            assert graph == [webpage] and ISSUES in page.links
            assert "contact" in page.ids and "hasPart" not in webpage
            if route == "support/":
                assert APP_STORE in page.links, url
                assert webpage["@type"] == "ContactPage"
                assert webpage["mainEntity"]["url"] == ISSUES
                assert {home + "#setup", home + "#faq"}.issubset(
                    urljoin(url, link) for link in page.links
                )
            else:
                assert webpage["@type"] == "WebPage"
            continue
        assert {INSTALLER, ZIP}.issubset(page.links)
        assert page.badges == [(APP_STORE, c["app_store"])], url
        assert page.links.count(APP_STORE) >= 2 and "TestFlight" not in source, url
        app = next(item for item in graph if item.get("@id") == BASE + "#ios")
        assert app["downloadUrl"] == APP_STORE, url
        assert webpage["hasPart"]["@id"] == url + "#setup"
        product = next(item for item in graph if item.get("@id") == BASE + "#plugin")
        assert set(product["downloadUrl"]) == {INSTALLER, ZIP}
        links.update(step["url"] for item in graph for step in item.get("step", []))
    for path in [
        OUT / "llms.txt",
        OUT / "llms-full.txt",
        *ROOT.glob("README*.md"),
        *ROOT.glob("obs-plugin/README*.md"),
        ROOT / "desktop/README.md",
    ]:
        base = f"{REPO}/blob/main/{path.relative_to(ROOT).as_posix()}"
        content = read(path)
        if path.parent in (ROOT, ROOT / "obs-plugin"):
            assert f"app-store.svg)]({APP_STORE})" in content, path
        elif path.parent == OUT:
            assert APP_STORE in content and "TestFlight" not in content, path
        links.update(
            urljoin(base, href) for href in re.findall(r"\]\(([^)\s]+)\)", content)
        )
    for href in sorted(links):
        link = urlsplit(href)
        url = link._replace(query="", fragment="").geturl()
        anchor = unquote(link.fragment)
        if url in pages:
            assert not anchor or anchor in pages[url].ids, href
        elif url.startswith(BASE):
            assert (OUT / url.removeprefix(BASE)).is_file(), href
        elif url.startswith(REPO + "/blob/main/"):
            path = ROOT / url.removeprefix(REPO + "/blob/main/")
            assert path.exists(), href
            if anchor and path.suffix == ".md":
                headings = re.findall(r"^#+ (.+)$", read(path), re.MULTILINE)
                assert anchor in {
                    re.sub(r"[^\w -]", "", h.lower()).replace(" ", "-")
                    for h in headings
                }, href
    print(f"Verified {len(pages)} pages in both locales and {len(links)} references")


if __name__ == "__main__":
    check()
