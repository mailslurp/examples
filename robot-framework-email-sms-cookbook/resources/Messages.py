"""Read codes and links out of messages. Pure Python, no network: the unit suite in unit/ tests it.

The same rules as the Playwright, Selenium and WebdriverIO cookbooks: prefer the number after a
label, accept one standalone number, and refuse to guess when a message is ambiguous.
"""
import html
import re
from urllib.parse import urlparse

from robot.api.deco import keyword

ROBOT_AUTO_KEYWORDS = False


# <gen>rf_message_text
@keyword("Message Text")
def message_text(body: str) -> str:
    """HTML to readable text. Tags become spaces, so a code never runs into the next word."""
    body = re.sub(r"<(style|script|head|title)\b[\s\S]*?</\1>", " ", body or "", flags=re.I)
    body = re.sub(r"<[^>]+>", " ", body)
    return re.sub(r"\s+", " ", html.unescape(body)).strip()
# </gen>


# <gen>rf_extract_code
@keyword("Extract Code")
def extract_code(message: str, label: str = r"code(?: is|:)?", digits: int = 6) -> str:
    """Exactly one code: the number after ``label`` (a regular expression), else one standalone
    number of the right length. Fails rather than guesses when the message is ambiguous."""
    text = message_text(message)
    labelled = set(re.findall(rf"(?i){label}\s*[:#]?\s*(\d{{{digits}}})(?!\d)", text))
    if len(labelled) == 1:
        return labelled.pop()
    if len(labelled) > 1:
        raise AssertionError(f"Found {len(labelled)} different labelled codes: {', '.join(sorted(labelled))}")
    standalone = set(re.findall(rf"(?<![\w.,/-])\d{{{digits}}}(?![\w/-]|[.,]\d)", text))
    if len(standalone) == 1:
        return standalone.pop()
    raise AssertionError(f"Expected one {digits}-digit code, found {len(standalone)} unlabelled candidates")
# </gen>


# <gen>rf_pick_link
@keyword("Pick Link")
def pick_link(links: list[str], origin: str, path: str) -> str:
    """The one link whose path matches ``path`` (a regular expression), refused unless it points
    at ``origin``. Duplicates (a button and its plain-text copy) count once."""
    matches = list(dict.fromkeys(link for link in links if re.search(path, urlparse(link).path)))
    if len(matches) != 1:
        raise AssertionError(f"Expected one link matching {path}, found {len(matches)}")
    link = urlparse(matches[0])
    if f"{link.scheme}://{link.netloc}" != origin.rstrip("/"):
        raise AssertionError(f"Link points at {link.scheme}://{link.netloc}, expected {origin}")
    return matches[0]
# </gen>
