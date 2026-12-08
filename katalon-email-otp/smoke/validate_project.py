"""Verify that Studio's suite points at the checked-in case and driver script."""
from pathlib import Path
from xml.etree import ElementTree as ET

project = Path(__file__).resolve().parents[1]
descriptor = ET.parse(project / "Email OTP.prj")
assert descriptor.findtext("name") == "Email OTP"
assert descriptor.findtext("type") == "WEBUI"
assert descriptor.find("sourceContent") is not None
ET.parse(project / "Profiles/default.glbl")
suite = ET.parse(project / "Test Suites/Email confirmation.ts")
links = suite.findall("testCaseLink")
assert len(links) == 1 and links[0].findtext("isRun") == "true"
case_path = Path(links[0].findtext("testCaseId"))
case = ET.parse(project / case_path.with_suffix(".tc"))
assert case.findtext("name") == case_path.name
for field in ("tag", "comment", "recordOption", "testCaseGuid"):
    assert case.find(field) is not None, f"Studio needs the {field} test case field."
scripts = list((project / "Scripts" / case_path.name).glob("Script*.groovy"))
assert len(scripts) == 1 and "EmailOtpSignup.verify" in scripts[0].read_text()
assert (project / "Keywords/qa/EmailOtpSignup.groovy").is_file()
print("Studio project, suite, case and shared Groovy script resolve.")
