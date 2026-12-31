"""Check static HTML links and fragments. Run python3 _tests/check_links.py."""
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urljoin, urlsplit

ROOT = Path(__file__).resolve().parents[1]


class Page(HTMLParser):
    def __init__(self, path):
        super().__init__()
        self.ids = set()
        self.links = []
        self.feed(path.read_text(encoding="utf-8"))
        self.close()

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        if values.get("id"):
            self.ids.add(values["id"])
        for attr in ("href", "src"):
            if values.get(attr):
                self.links.append((self.getpos()[0], values[attr]))


def main():
    pages = {
        file.relative_to(ROOT).as_posix(): Page(file)
        for file in ROOT.rglob("*.html")
        if not {"node_modules", ".git", ".venv"} & set(file.parts)
    }
    errors = []
    for path, page in pages.items():
        for line, link in page.links:
            url = urlsplit(urljoin("/" + path, link))
            if url.scheme or url.netloc:
                continue
            target = unquote(url.path).lstrip("/")
            if (ROOT / target).is_dir():
                target = (target.rstrip("/") + "/index.html").lstrip("/")
            if not (ROOT / target).is_file():
                errors.append(f"{path}:{line} — файл не найден {link}")
            elif url.fragment and target in pages and unquote(url.fragment) not in pages[target].ids:
                errors.append(f"{path}:{line} — якорь не найден {link}")
    if errors:
        raise SystemExit("\n".join(errors))
    print(f"Проверено страниц — {len(pages)}. Локальные ссылки и якоря найдены.")


if __name__ == "__main__":
    main()
