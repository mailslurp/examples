"""Offline checks for the code and link helpers. No browser, no API key."""
import pytest

from messages import extract_code, message_text, pick_link

ORIGIN = "http://localhost:4330"


def test_takes_the_labelled_code_among_other_numbers():
    body = "<p>Your verification code is <strong>482913</strong>. It expires in 10 minutes.</p><p>Order 123456</p>"
    assert extract_code(body, "verification code is") == "482913"


def test_tags_become_spaces_so_a_code_never_joins_the_next_word():
    assert message_text("<td>482913</td><td>Expires</td>") == "482913 Expires"


def test_refuses_to_guess_between_two_unlabelled_codes():
    with pytest.raises(ValueError):
        extract_code("<p>111111</p><p>222222</p>", "verification code is")


def test_ignores_dates_prices_and_order_numbers():
    body = "Paid $120,000.00 on 2026/12/22 for NW-123456. Use 654321 to continue."
    assert extract_code(body, "verification code is") == "654321"


def test_picks_the_verify_link_among_duplicates():
    links = [f"{ORIGIN}/", f"{ORIGIN}/api/auth/magic-link/verify?token=abc", f"{ORIGIN}/api/auth/magic-link/verify?token=abc", f"{ORIGIN}/help"]
    assert pick_link(links, ORIGIN, r"/api/auth/magic-link/verify") == f"{ORIGIN}/api/auth/magic-link/verify?token=abc"


def test_refuses_a_link_to_another_host():
    with pytest.raises(ValueError, match="Link points at https://evil.example, expected"):
        pick_link(["https://evil.example/api/auth/magic-link/verify?token=abc"], ORIGIN, r"/api/auth/magic-link/verify")
