"""Read codes and links out of messages. The same rules as the Java Messages class."""
import html
import re
from urllib.parse import urlparse


# <gen>selenium_py_extract_code
def message_text(body: str) -> str:
    """HTML to readable text. Tags become spaces so a code never runs into the next word."""
    body = re.sub(r"<(style|script|head|title)\b[\s\S]*?</\1>", " ", body, flags=re.I)
    body = re.sub(r"<[^>]+>", " ", body)
    return re.sub(r"\s+", " ", html.unescape(body)).strip()


def extract_code(message: str, label: str, digits: int = 6) -> str:
    """Exactly one code: the number after the label, else one standalone number. Never a guess."""
    text = message_text(message)
    labelled = set(re.findall(rf"(?i){label}\s*[:#]?\s*(\d{{{digits}}})(?!\d)", text))
    if len(labelled) == 1:
        return labelled.pop()
    standalone = set(re.findall(rf"(?<![\w.,/-])\d{{{digits}}}(?![\w/-]|[.,]\d)", text))
    if len(standalone) == 1:
        return standalone.pop()
    raise ValueError(f"Expected one {digits}-digit code, found {len(labelled) or len(standalone)} candidates")
# </gen>


# <gen>selenium_py_pick_link
def pick_link(links: list[str], expected_origin: str, path_pattern: str) -> str:
    """The one link whose path matches, refused unless it points at the expected origin."""
    matches = {link for link in links if re.search(path_pattern, urlparse(link).path)}  # a set drops duplicates
    if len(matches) != 1:
        raise ValueError(f"Expected one link matching {path_pattern}, found {len(matches)}")
    link = matches.pop()
    parsed = urlparse(link)
    if f"{parsed.scheme}://{parsed.netloc}" != expected_origin:
        raise ValueError(f"Link points at {parsed.scheme}://{parsed.netloc}, expected {expected_origin}")
    return link
# </gen>
