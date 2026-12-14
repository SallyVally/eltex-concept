"""Refresh the article index used by the local Eltex website."""

import argparse
import json
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlsplit
from urllib.request import Request, urlopen


SOURCE = "https://eltexcm.ru/fast-catalog.html"
INDEX = Path(__file__).with_name("source-catalog.js")
REQUIRED_ARTICLES = {"MES2300-24P_AC", "MES2300-24P_DC", "WEP-30L", "RSM10PDAC1"}


class ArticleIndex(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.current = None
        self.entries = {}
        self.titles = {}

    def handle_starttag(self, tag, attributes):
        if tag != "a":
            return
        attrs = dict(attributes)
        href = urljoin(SOURCE, attrs.get("href") or "")
        url = urlsplit(href)
        classes = (attrs.get("class") or "").split()
        if (url.hostname != "eltexcm.ru" or url.scheme != "https" or not url.path.startswith("/catalog/")):
            return
        if "articul" in classes:
            self.current = (href, [], "sku")
        elif "name" in classes:
            self.current = (href, [], "title")

    def handle_data(self, data):
        if self.current is not None:
            self.current[1].append(data)

    def handle_endtag(self, tag):
        if tag != "a" or self.current is None:
            return
        href, pieces, kind = self.current
        self.current = None
        value = " ".join("".join(pieces).split())
        if not value:
            return
        if kind == "title":
            self.titles.setdefault(href, value)
        else:
            self.entries.setdefault((value, href), None)


def main():
    cli = argparse.ArgumentParser(description="Update the bundled catalogue from eltexcm.ru.")
    cli.add_argument("--dry-run", action="store_true", help="Report changes without writing the index.")
    cli.add_argument("--html", type=Path, help="Read a saved copy of the public catalogue.")
    args = cli.parse_args()
    existing = json.loads(INDEX.read_text(encoding="utf-8-sig").split("=", 1)[1].strip().rstrip(";"))
    if args.html:
        page = args.html.read_text(encoding="utf-8-sig")
    else:
        request = Request(SOURCE, headers={"User-Agent": "Eltex Catalog Importer/1.0"})
        with urlopen(request, timeout=30) as response:
            page = response.read().decode(response.headers.get_content_charset() or "utf-8")

    index = ArticleIndex()
    index.feed(page)
    current = list(index.entries)
    old_articles = {sku: url for sku, url, *_ in existing}
    new_articles = dict(current)
    missing = REQUIRED_ARTICLES - new_articles.keys()
    if missing or len(new_articles) < max(500, len(old_articles) * .8):
        raise SystemExit(f"Catalogue rejected: {len(new_articles)} entries. Missing core SKUs: {sorted(missing)}.")

    added = new_articles.keys() - old_articles.keys()
    removed = old_articles.keys() - new_articles.keys()
    updated = sum(url != old_articles.get(sku, url) for sku, url in new_articles.items())
    print(f"{len(new_articles)} articles, {len(added)} added, {len(removed)} removed, {updated} URL changes.")
    if not args.dry_run:
        detailed = [[sku, url, index.titles[url]] if url in index.titles else [sku, url] for sku, url in current]
        staged = INDEX.with_suffix(".tmp")
        staged.write_text("const sourceCatalog = " + json.dumps(detailed, ensure_ascii=False, indent=1) + ";\n",
                          encoding="utf-8")
        staged.replace(INDEX)


if __name__ == "__main__":
    main()
