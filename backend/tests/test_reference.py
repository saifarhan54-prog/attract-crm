"""The handoff reference must cover every HTTP operation, including bonus routes."""

import json
import re
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from app import auth
from app.main import app


def test_reference_examples_cover_live_contract():
    schema = auth.documented_schema(app)
    catalog = json.loads(Path(auth.__file__).with_name("examples.json").read_text(encoding="utf8"))
    operations = {
        f"{method.upper()} {path}": spec
        for path, methods in schema["paths"].items()
        for method, spec in methods.items()
    }
    assert catalog.keys() == operations.keys()
    for key, spec in operations.items():
        example = spec["x-example"]
        method, path = key.split()
        url = urlsplit(example["url"])
        assert re.fullmatch(re.sub(r"{[^}]+}", "[^/]+", path), url.path), key
        assert example["response"] is not None, key
        assert str(example["status"]) in spec["responses"], key
        headers = {k.lower() for k in example.get("headers", {})}
        for parameter in spec.get("parameters", []):
            if not parameter.get("required"):
                continue
            if parameter["in"] == "query":
                assert parameter["name"] in parse_qs(url.query), key
            if parameter["in"] == "header":
                assert parameter["name"].lower() in headers, key
        if path.endswith(("/session", "/login")):
            assert example["response"]["csrf"] == "<session-csrf>"
        if path.endswith("/login"):
            assert example["body"]["password"] == "<redacted>"
        if path.endswith("/integrations/keys"):
            assert example["response"]["key"] == "<redacted>"
        if "/external/" in path:
            assert "x-api-key" in headers and "cookie" not in headers, key
        if method == "GET":
            assert "body" not in example, key
        if "requestBody" in spec:
            content = spec["requestBody"]["content"]
            assert example["headers"]["Content-Type"] in content, key
            body = content[example["headers"]["Content-Type"]]["schema"]
            if "$ref" in body:
                body = schema["components"]["schemas"][body["$ref"].split("/")[-1]]
            assert set(body.get("required", [])) <= example["body"].keys(), key
            if "properties" in body:
                assert example["body"].keys() <= body["properties"].keys(), key
