"""Read codes and links out of messages. Same rules as tests/lib/messages.ts."""
import html
import re
from urllib.parse import urlparse

# <gen>cookbook_py_extract_code
def message_text(body: str) -> str:
    """HTML to readable text. Tags become spaces so a code never glues onto the next word."""
    body = re.sub(r"<(style|script|head|title)\b[\s\S]*?</\1>", " ", body, flags=re.I)
    body = re.sub(r"<[^>]+>", " ", body)
    return re.sub(r"\s+", " ", html.unescape(body)).strip()


def extract_code(message: str, label: str = r"\bcode(?: is|:)?", digits: int = 6) -> str:
    """Exactly one code: the number after the label, else a lone standalone number. Never guess."""
    text = message_text(message)
    near_label = set(re.findall(label + r"\s*[:#]?\s*(\d{%d})(?!\d)" % digits, text, flags=re.I))
    if len(near_label) == 1:
        return near_label.pop()
    if len(near_label) > 1:
        raise ValueError(f"Found {len(near_label)} different labelled codes")
    standalone = set(re.findall(r"(?<![\w.,/-])\d{%d}(?![\w/-]|[.,]\d)" % digits, text))
    if len(standalone) == 1:
        return standalone.pop()
    raise ValueError(f"Expected one {digits}-digit code, found {len(standalone)} candidates")
# </gen>


# <gen>cookbook_py_pick_link
def pick_link(links: list[str], origin: str, path_pattern: str) -> str:
    """The one link whose path matches, after checking it points at the expected origin."""
    matches = {link for link in links if re.fullmatch(path_pattern, urlparse(link).path)}
    if len(matches) != 1:
        raise ValueError(f"Expected one link matching {path_pattern}, found {len(matches)}")
    link = matches.pop()
    parsed = urlparse(link)
    if f"{parsed.scheme}://{parsed.netloc}" != origin:
        raise ValueError(f"Link points at {parsed.netloc}, expected {origin}")
    return link
# </gen>
