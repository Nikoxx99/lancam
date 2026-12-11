"""Check the published guides offline, including links used in AI answers."""

import json
import re
from html.parser import HTMLParser
from urllib.parse import unquote, urljoin, urlsplit
from xml.etree import ElementTree

from build import (
    APP_VERSION,
    BASE,
    COPY,
    INSTALLER,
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
        self.alternates = {}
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
        for key in ("href", "src"):
            if key in data:
                self.links.append(data[key])


def read(path):
    return path.read_text(encoding="utf-8")


def check():
    assert json.loads(read(ROOT / "app/app.json"))["expo"]["version"] == APP_VERSION
    assert f"project(lancam VERSION {PLUGIN_VERSION} " in read(
        ROOT / "obs-plugin/CMakeLists.txt"
    )
    urls = {lang: BASE + c["path"] for lang, c in COPY.items()}
    sitemap = ElementTree.parse(OUT / "sitemap.xml")
    assert {loc.text for loc in sitemap.findall(".//{*}loc")} == set(urls.values())
    pages = {}
    links = set()
    for lang, url in urls.items():
        source = read(OUT / COPY[lang]["path"] / "index.html")
        page = pages[url] = Page(source)
        assert f'<html lang="{lang}">' in source
        assert page.canonical == [url] and page.alternates == {
            **urls,
            "x-default": BASE,
        }
        assert {INSTALLER, ZIP}.issubset(page.links)
        links.update(urljoin(url, link) for link in page.links)
        graph = json.loads(
            source.split('<script type="application/ld+json">')[1].split("</script>")[0]
        )["@graph"]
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
        links.update(
            urljoin(base, href) for href in re.findall(r"\]\(([^)\s]+)\)", read(path))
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
    print(f"Verified both locales and {len(links)} guide references")


if __name__ == "__main__":
    check()
