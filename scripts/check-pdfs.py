import json
import os
import re
import subprocess
import sys
import unicodedata
from xml.etree import ElementTree

from pypdf import PdfReader


def normalize(value):
    text = unicodedata.normalize("NFKC", str(value)).casefold()
    text = " ".join(text.split())
    text = re.sub(r"(?<=\w)-\s+(?=\w)", "-", text)
    return re.sub(r"\s*,\s*", ",", text)


def text_and_metadata(entry):
    pdf = PdfReader(entry["path"])
    text = "\n".join(page.extract_text() for page in pdf.pages)
    metadata = [str(value) for value in pdf.metadata.values()]
    xmp = pdf.trailer["/Root"].get("/Metadata")
    if xmp is not None:
        xmp_bytes = xmp.get_object().get_data()
        metadata.extend(ElementTree.fromstring(xmp_bytes).itertext())
    if pdf.metadata.title != entry["report"]["title"]:
        raise ValueError("PDF title metadata differs from the preview report")
    return text, metadata


def verify_text(entry, identifiers):
    raw_text, metadata = text_and_metadata(entry)
    text = normalize(raw_text)
    report = entry["report"]
    expected = ["How this score was calculated", report["countingRulesText"]]
    expected.extend(component["name"] for component in report["components"][:5])
    if len(report["components"]) > 5:
        expected.append(f'and {len(report["components"]) - 5} more')

    if report["scoreSource"] == "total":
        expected.extend(["override", str(report["overridesUsed"])])

    if report["targetEnabled"]:
        expected.extend([
            report["successRateText"],
            report["targetScoreText"],
            report["resultText"],
        ])
    else:
        expected.append("Class statistics")
        expected.extend(
            f'{report["classStats"][stat]} / {report["pointsBasis"]}'
            for stat in ("mean", "median", "high", "low")
        )
        for forbidden in ("Target score", "Class success rate", "Success rate against target"):
            if normalize(forbidden) in text:
                raise ValueError(f'target-off report unexpectedly contains "{forbidden}"')
        if re.search(r"(?<!\w)result(?!\w)", text):
            raise ValueError('target-off report unexpectedly contains a "Result" column')
        if re.search(r"(?<!\w)(?:not met|met)(?!\w)", text):
            raise ValueError("target-off report unexpectedly contains a met/not-met value")

    for row in report["rows"]:
        fields = [row["label"]]
        if report["showSection"] and row["section"] is not None:
            fields.append(row["section"])
        fields.extend([row["score"], row["percent"]])
        if report["targetEnabled"]:
            fields.append("Met" if row["met"] else "Not met")
        expected.append(" ".join(fields))

    missing = [value for value in expected if normalize(value) not in text]
    if missing:
        raise ValueError(f"preview text values were missing from the extracted PDF: {missing!r}")

    if report["anonymized"]:
        for label, values in (("page text", [raw_text]), ("metadata", metadata), ("filename", [entry["filename"]])):
            if any(identifiers.search(normalize(value)) for value in values):
                raise ValueError(f"a synthetic student identifier was found in {label}")


def verify_conformance(pdfs):
    command = [os.environ.get("VERAPDF", "verapdf"), "--flavour", "ua1", "--format", "xml"]
    result = subprocess.run(command + [entry["path"] for entry in pdfs], capture_output=True, timeout=150)
    report = ElementTree.fromstring(result.stdout)
    jobs = {
        os.path.basename(job.findtext("item/name", "")): job
        for job in report.findall(".//job")
    }
    expected = {os.path.basename(entry["path"]) for entry in pdfs}
    if set(jobs) != expected:
        raise ValueError(f"veraPDF did not validate the expected files: {sorted(expected - set(jobs))}")
    for entry in pdfs:
        job = jobs[os.path.basename(entry["path"])]
        validation = job.find("validationReport")
        if validation is None or validation.get("isCompliant") != "true":
            rules = [] if validation is None else [
                f'{rule.get("clause")}/{rule.get("testNumber")} {rule.findtext("description", "")}'.strip()
                for rule in validation.findall(".//rule")
                if rule.get("status") == "failed"
            ]
            print(f'{entry["id"]}: PDF/UA-1 failed', file=sys.stderr)
            for rule in rules:
                print(f"  {rule}", file=sys.stderr)
            continue
        print(f'{entry["id"]}: PDF/UA-1 passed')
    conforming = sum(job.find("validationReport[@isCompliant='true']") is not None for job in jobs.values())
    if conforming != len(pdfs) or result.returncode != 0:
        raise ValueError(f"{conforming}/{len(pdfs)} PDFs passed PDF/UA-1")


def main():
    data = json.load(sys.stdin)
    pdfs = data["pdfs"]
    identities = sorted({normalize(value) for value in data["identities"]}, key=len, reverse=True)
    if not pdfs or not identities:
        raise ValueError("Audit requires synthetic PDF and identity inputs")
    identifiers = re.compile(r"(?<![^\W_])(?:" + "|".join(map(re.escape, identities)) + r")(?![^\W_])")
    failures = []
    for entry in pdfs:
        try:
            verify_text(entry, identifiers)
        except ValueError as error:
            failures.append(f'{entry["id"]}: {error}')
    if not failures:
        anonymous = sum(entry["report"]["anonymized"] for entry in pdfs)
        print(f"All {len(pdfs)} PDFs matched their previews. All {anonymous} anonymized PDFs passed the identifier audit.", flush=True)
    if data["validateUa"]:
        try:
            verify_conformance(pdfs)
        except (OSError, ValueError, ElementTree.ParseError, subprocess.TimeoutExpired) as error:
            failures.append(f"veraPDF: {error}")
    if failures:
        sys.exit("\n".join(failures))
    if data["validateUa"]:
        print(f"All {len(pdfs)} PDFs passed PDF/UA-1.")


if __name__ == "__main__":
    main()
